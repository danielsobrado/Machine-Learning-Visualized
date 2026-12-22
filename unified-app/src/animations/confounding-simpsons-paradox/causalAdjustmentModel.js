function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ADJUSTMENT_DEFAULTS = Object.freeze({
  overlapFloor: 0.18,
  simulationSize: 400,
  prevalenceGap: 0.2,
  unmeasuredOutcomeEffect: 0.2,
});

export const ADJUSTMENT_LIMITS = Object.freeze({
  overlapFloor: { min: 0.01, max: 0.5, step: 0.01 },
  simulationSize: { min: 100, max: 2000, step: 100 },
  prevalenceGap: { min: -0.5, max: 0.5, step: 0.02 },
  unmeasuredOutcomeEffect: { min: -0.6, max: 0.6, step: 0.02 },
});

/**
 * Three exact structural toys. The same statistical move — stratify/standardize
 * on Z — has a different causal meaning in each row because Z's role differs.
 */
export function buildAdjustmentRoleLab({ effect = 0.08 } = {}) {
  if (!Number.isFinite(effect)) throw new RangeError('effect must be finite');

  // Confounder: C affects treatment and baseline outcome; constant effect.
  const confounder = (() => {
    const shareHigh = 0.5;
    const eHigh = 0.82;
    const eLow = 0.18;
    const baseHigh = 0.34;
    const baseLow = 0.72;
    const pTreated = shareHigh * eHigh + (1 - shareHigh) * eLow;
    const treatedMean = (shareHigh * eHigh * (baseHigh + effect)
      + (1 - shareHigh) * eLow * (baseLow + effect)) / pTreated;
    const controlMean = (shareHigh * (1 - eHigh) * baseHigh
      + (1 - shareHigh) * (1 - eLow) * baseLow) / (1 - pTreated);
    return {
      id: 'confounder',
      role: 'Confounder',
      graph: 'Z → T, Z → Y, T → Y',
      crude: treatedMean - controlMean,
      adjusted: effect,
      truth: effect,
      verdict: 'Adjust for Z: standardization removes composition bias.',
    };
  })();

  // Mediator: T is randomized; M carries part of the effect. Holding M fixed
  // estimates the controlled direct effect, not the total effect.
  const mediator = (() => {
    const pMediatorTreated = 0.8;
    const pMediatorControl = 0.2;
    const mediatorEffect = 0.3;
    const indirect = mediatorEffect * (pMediatorTreated - pMediatorControl);
    const total = effect + indirect;
    return {
      id: 'mediator',
      role: 'Mediator',
      graph: 'T → Z → Y, T → Y',
      crude: total,
      adjusted: effect,
      truth: total,
      direct: effect,
      indirect,
      verdict: 'Do not adjust for total effect; adjusting changes the estimand to direct effect.',
    };
  })();

  // Collider/selection: T and U are independent, both make selection S likely,
  // and Y is driven by U. There is no T effect. Conditioning on S=1 creates one.
  const collider = (() => {
    const pSelectedNeither = 0.1;
    const pSelectedEither = 0.9;
    const selected = {};
    for (const t of [0, 1]) {
      for (const u of [0, 1]) {
        selected[`${t}${u}`] = 0.25 * (t === 0 && u === 0 ? pSelectedNeither : pSelectedEither);
      }
    }
    const meanSelected = (t) => selected[`${t}1`] / (selected[`${t}0`] + selected[`${t}1`]);
    return {
      id: 'collider',
      role: 'Collider / selection',
      graph: 'T → Z ← U → Y',
      crude: 0,
      adjusted: meanSelected(1) - meanSelected(0),
      truth: 0,
      selectedControlMean: meanSelected(0),
      selectedTreatedMean: meanSelected(1),
      verdict: 'Do not condition on Z: selection creates a spurious association.',
    };
  })();

  return { rows: [confounder, mediator, collider] };
}

function summarizeEstimates(values, truth) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  const mse = values.reduce((sum, value) => sum + (value - truth) ** 2, 0) / values.length;
  return { mean, bias: mean - truth, sd: Math.sqrt(variance), rmse: Math.sqrt(mse) };
}

/**
 * Positivity/overlap lab. High-risk units are treated with probability
 * 1-floor and low-risk units with probability floor. Exact IPW weight
 * accounting is paired with a seeded estimator simulation on identical
 * potential outcomes; the randomized arm reassigns treatment independently.
 */
export function buildOverlapLab({
  overlapFloor = ADJUSTMENT_DEFAULTS.overlapFloor,
  simulationSize = ADJUSTMENT_DEFAULTS.simulationSize,
  effect = 0.08,
  baselineGap = 0.38,
  repetitions = 500,
  seed = 20261222,
} = {}) {
  if (!(overlapFloor > 0 && overlapFloor <= 0.5)) throw new RangeError('overlapFloor must be in (0, 0.5]');
  if (!Number.isInteger(simulationSize) || simulationSize < 20) throw new RangeError('simulationSize must be an integer >= 20');
  if (!Number.isInteger(repetitions) || repetitions < 1) throw new RangeError('repetitions must be a positive integer');

  const eHigh = 1 - overlapFloor;
  const eLow = overlapFloor;
  const baseLow = 0.72;
  const baseHigh = clamp(baseLow - baselineGap, 0.02, 0.98);
  const maxWeight = 1 / overlapFloor;
  // Normalized Hajek weights are w/2 in this balanced design.
  const expectedSquaredWeight = 0.5 * (eHigh / eHigh ** 2 + (1 - eHigh) / (1 - eHigh) ** 2)
    + 0.5 * (eLow / eLow ** 2 + (1 - eLow) / (1 - eLow) ** 2);
  const effectiveSampleFraction = 4 / expectedSquaredWeight;
  const expectedSmallestCell = simulationSize * 0.5 * overlapFloor;

  const random = mulberry32(seed);
  const estimates = { crude: [], standardized: [], ipw: [], randomized: [] };
  let emptyCellRepetitions = 0;

  for (let rep = 0; rep < repetitions; rep += 1) {
    const cells = {
      highTreated: { n: 0, y: 0 }, highControl: { n: 0, y: 0 },
      lowTreated: { n: 0, y: 0 }, lowControl: { n: 0, y: 0 },
    };
    let treatedN = 0; let treatedY = 0; let controlN = 0; let controlY = 0;
    let ipwTreatedNumerator = 0; let ipwTreatedDenominator = 0;
    let ipwControlNumerator = 0; let ipwControlDenominator = 0;
    let randomizedTreatedN = 0; let randomizedTreatedY = 0;
    let randomizedControlN = 0; let randomizedControlY = 0;

    for (let i = 0; i < simulationSize; i += 1) {
      const high = random() < 0.5;
      const baseline = high ? baseHigh : baseLow;
      const outcomeDraw = random();
      const y0 = outcomeDraw < baseline ? 1 : 0;
      const y1 = outcomeDraw < clamp(baseline + effect, 0, 1) ? 1 : 0;
      const propensity = high ? eHigh : eLow;
      const treated = random() < propensity;
      const y = treated ? y1 : y0;
      const cell = cells[`${high ? 'high' : 'low'}${treated ? 'Treated' : 'Control'}`];
      cell.n += 1; cell.y += y;
      if (treated) {
        treatedN += 1; treatedY += y;
        const weight = 1 / propensity;
        ipwTreatedNumerator += weight * y;
        ipwTreatedDenominator += weight;
      } else {
        controlN += 1; controlY += y;
        const weight = 1 / (1 - propensity);
        ipwControlNumerator += weight * y;
        ipwControlDenominator += weight;
      }
      const randomizedTreated = random() < 0.5;
      if (randomizedTreated) {
        randomizedTreatedN += 1; randomizedTreatedY += y1;
      } else {
        randomizedControlN += 1; randomizedControlY += y0;
      }
    }

    estimates.crude.push(treatedY / treatedN - controlY / controlN);
    estimates.ipw.push(
      ipwTreatedNumerator / ipwTreatedDenominator
      - ipwControlNumerator / ipwControlDenominator,
    );
    estimates.randomized.push(
      randomizedTreatedY / randomizedTreatedN
      - randomizedControlY / randomizedControlN,
    );
    if (Object.values(cells).some((cell) => cell.n === 0)) {
      emptyCellRepetitions += 1;
      // A transparent fallback for the simulation summary only: use the crude
      // estimate and count how often standardization was not even defined.
      estimates.standardized.push(estimates.crude[estimates.crude.length - 1]);
    } else {
      estimates.standardized.push(0.5 * (
        cells.highTreated.y / cells.highTreated.n - cells.highControl.y / cells.highControl.n
        + cells.lowTreated.y / cells.lowTreated.n - cells.lowControl.y / cells.lowControl.n
      ));
    }
  }

  return {
    eHigh,
    eLow,
    maxWeight,
    effectiveSampleFraction,
    effectiveSampleSize: simulationSize * effectiveSampleFraction,
    expectedSmallestCell,
    emptyCellRate: emptyCellRepetitions / repetitions,
    repetitions,
    simulationSize,
    estimators: {
      crude: summarizeEstimates(estimates.crude, effect),
      standardized: summarizeEstimates(estimates.standardized, effect),
      ipw: summarizeEstimates(estimates.ipw, effect),
      randomized: summarizeEstimates(estimates.randomized, effect),
    },
  };
}

/**
 * Additive binary-unmeasured-confounder sensitivity. If U differs in
 * prevalence by delta between arms and shifts Y by gamma (no interaction),
 * omitted-variable bias is delta*gamma.
 */
export function buildSensitivityLab({
  adjustedEffect,
  prevalenceGap = ADJUSTMENT_DEFAULTS.prevalenceGap,
  unmeasuredOutcomeEffect = ADJUSTMENT_DEFAULTS.unmeasuredOutcomeEffect,
} = {}) {
  if (![adjustedEffect, prevalenceGap, unmeasuredOutcomeEffect].every(Number.isFinite)) {
    throw new RangeError('sensitivity inputs must be finite');
  }
  const bias = prevalenceGap * unmeasuredOutcomeEffect;
  const correctedEffect = adjustedEffect - bias;
  const tippingOutcomeEffect = prevalenceGap === 0 ? null : adjustedEffect / prevalenceGap;
  const tippingPrevalenceGap = unmeasuredOutcomeEffect === 0 ? null : adjustedEffect / unmeasuredOutcomeEffect;
  const grid = [0.05, 0.1, 0.2, 0.3, 0.5].map((gap) => ({
    prevalenceGap: gap,
    outcomeEffectNeeded: adjustedEffect / gap,
  }));
  return {
    adjustedEffect,
    prevalenceGap,
    unmeasuredOutcomeEffect,
    bias,
    correctedEffect,
    explainsAway: Math.sign(correctedEffect) !== Math.sign(adjustedEffect) || correctedEffect === 0,
    tippingOutcomeEffect,
    tippingPrevalenceGap,
    grid,
  };
}
