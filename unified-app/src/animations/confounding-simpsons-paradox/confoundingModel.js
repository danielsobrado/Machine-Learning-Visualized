function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function safeRate(successes, total) {
  return total === 0 ? null : successes / total;
}

function normalizeScenario(scenario) {
  return {
    highRiskShare: 0.5,
    lowBaseline: 0.72,
    effectGap: 0,
    targetHighShare: scenario.highRiskShare ?? 0.5,
    ...scenario,
  };
}

function structuralParameters(scenario) {
  const input = normalizeScenario(scenario);
  const lowControlRate = clamp(input.lowBaseline, 0.01, 0.99);
  const highControlRate = clamp(lowControlRate - input.baselineGap, 0.01, 0.99);
  const highEffect = input.withinLift + input.effectGap / 2;
  const lowEffect = input.withinLift - input.effectGap / 2;
  return {
    input,
    highTreatProbability: clamp(0.5 + input.assignmentBias, 0.01, 0.99),
    lowTreatProbability: clamp(0.5 - input.assignmentBias, 0.01, 0.99),
    lowControlRate,
    highControlRate,
    highTreatedRate: clamp(highControlRate + highEffect, 0, 1),
    lowTreatedRate: clamp(lowControlRate + lowEffect, 0, 1),
  };
}

function makeCell(segment, treated, n, probability) {
  const successes = Math.round(n * clamp(probability, 0, 1));
  return {
    segment,
    treated,
    n,
    successes,
    failures: n - successes,
    rate: safeRate(successes, n),
    expectedRate: clamp(probability, 0, 1),
  };
}

export function buildStratifiedCounts(scenario) {
  const { input, ...params } = structuralParameters(scenario);
  const highTotal = Math.round(input.sampleSize * input.highRiskShare);
  const lowTotal = input.sampleSize - highTotal;
  const highTreated = Math.round(highTotal * params.highTreatProbability);
  const lowTreated = Math.round(lowTotal * params.lowTreatProbability);

  return [
    makeCell('High risk', true, highTreated, params.highTreatedRate),
    makeCell('High risk', false, highTotal - highTreated, params.highControlRate),
    makeCell('Low risk', true, lowTreated, params.lowTreatedRate),
    makeCell('Low risk', false, lowTotal - lowTreated, params.lowControlRate),
  ];
}

function summarizeArm(cells, treated) {
  const selected = cells.filter((cell) => cell.treated === treated);
  const n = selected.reduce((sum, cell) => sum + cell.n, 0);
  const successes = selected.reduce((sum, cell) => sum + cell.successes, 0);
  return { n, successes, rate: safeRate(successes, n) };
}

export function buildConfoundingLab(scenario) {
  const { input, ...params } = structuralParameters(scenario);
  const cells = buildStratifiedCounts(input);
  const treatment = summarizeArm(cells, true);
  const control = summarizeArm(cells, false);
  const highCells = cells.filter((cell) => cell.segment === 'High risk');
  const lowCells = cells.filter((cell) => cell.segment === 'Low risk');
  const highTreated = highCells.find((cell) => cell.treated);
  const highControl = highCells.find((cell) => !cell.treated);
  const lowTreated = lowCells.find((cell) => cell.treated);
  const lowControl = lowCells.find((cell) => !cell.treated);

  // Headline effects use exact structural probabilities, not rounded counts.
  // The displayed cells are a finite allocation of those probabilities.
  const highEffect = params.highTreatedRate - params.highControlRate;
  const lowEffect = params.lowTreatedRate - params.lowControlRate;
  const populationEffect = input.highRiskShare * highEffect
    + (1 - input.highRiskShare) * lowEffect;
  const adjustedEffect = input.targetHighShare * highEffect
    + (1 - input.targetHighShare) * lowEffect;

  const pTreated = input.highRiskShare * params.highTreatProbability
    + (1 - input.highRiskShare) * params.lowTreatProbability;
  const treatedHighShare = input.highRiskShare * params.highTreatProbability / pTreated;
  const controlHighShare = input.highRiskShare * (1 - params.highTreatProbability) / (1 - pTreated);
  const exactTreatmentRate = treatedHighShare * params.highTreatedRate
    + (1 - treatedHighShare) * params.lowTreatedRate;
  const exactControlRate = controlHighShare * params.highControlRate
    + (1 - controlHighShare) * params.lowControlRate;
  const naiveEffect = exactTreatmentRate - exactControlRate;

  // Exact decomposition relative to the chosen target mix. The first term is
  // the target-population effect; the remaining terms are the price of letting
  // each arm bring its own stratum weights.
  const treatedCompositionTerm = (treatedHighShare - input.targetHighShare) * params.highTreatedRate
    + ((1 - treatedHighShare) - (1 - input.targetHighShare)) * params.lowTreatedRate;
  const controlCompositionTerm = (controlHighShare - input.targetHighShare) * params.highControlRate
    + ((1 - controlHighShare) - (1 - input.targetHighShare)) * params.lowControlRate;
  const compositionBias = treatedCompositionTerm - controlCompositionTerm;

  const sameWithinSign = Math.sign(highEffect) !== 0
    && Math.sign(highEffect) === Math.sign(lowEffect);
  const reversal = sameWithinSign && Math.sign(naiveEffect) === -Math.sign(highEffect);

  return {
    scenario: input,
    cells,
    treatment,
    control,
    exactTreatmentRate,
    exactControlRate,
    strata: {
      high: { effect: highEffect, treated: highTreated, control: highControl },
      low: { effect: lowEffect, treated: lowTreated, control: lowControl },
    },
    metrics: {
      naiveEffect,
      adjustedEffect,
      populationEffect,
      targetEffect: adjustedEffect,
      reversal,
      treatedHighShare,
      controlHighShare,
      mixGap: treatedHighShare - controlHighShare,
      confoundingBias: naiveEffect - adjustedEffect,
      compositionBias,
      decompositionResidual: naiveEffect - adjustedEffect - compositionBias,
      highTreatProbability: params.highTreatProbability,
      lowTreatProbability: params.lowTreatProbability,
      positivityFloor: Math.min(
        params.highTreatProbability,
        1 - params.highTreatProbability,
        params.lowTreatProbability,
        1 - params.lowTreatProbability,
      ),
    },
  };
}
