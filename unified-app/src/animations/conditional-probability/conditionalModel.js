function requireProbability(value, name) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError(`${name} must be in [0, 1]`);
}

// Conditioning on a probability-zero event is undefined, not zero.
// Return null so the page can say so instead of printing a fake 0%.
function conditional(numerator, denominator) {
  return denominator === 0 ? null : numerator / denominator;
}

export function buildJointTable({ conditionRate, eventGivenCondition, eventGivenNotCondition }) {
  requireProbability(conditionRate, 'conditionRate');
  requireProbability(eventGivenCondition, 'eventGivenCondition');
  requireProbability(eventGivenNotCondition, 'eventGivenNotCondition');

  const both = conditionRate * eventGivenCondition;
  const conditionOnly = conditionRate * (1 - eventGivenCondition);
  const eventOnly = (1 - conditionRate) * eventGivenNotCondition;
  const neither = (1 - conditionRate) * (1 - eventGivenNotCondition);
  const eventRate = both + eventOnly;

  return { both, conditionOnly, eventOnly, neither, eventRate, conditionRate };
}

export function conditionalMetrics(scenario) {
  const table = buildJointTable(scenario);
  const eventGivenCondition = conditional(table.both, table.conditionRate);
  const conditionGivenEvent = conditional(table.both, table.eventRate);
  const eventGivenNotCondition = conditional(table.eventOnly, 1 - table.conditionRate);
  const conditionGivenNotEvent = conditional(table.conditionOnly, 1 - table.eventRate);
  const independentJoint = table.eventRate * table.conditionRate;
  const independenceGap = table.both - independentJoint;
  const conditionalGap = eventGivenCondition === null || eventGivenNotCondition === null
    ? null
    : eventGivenCondition - eventGivenNotCondition;
  let riskRatio = null;
  if (eventGivenCondition !== null && eventGivenNotCondition !== null) {
    riskRatio = eventGivenNotCondition === 0
      ? (eventGivenCondition === 0 ? null : Number.POSITIVE_INFINITY)
      : eventGivenCondition / eventGivenNotCondition;
  }

  return {
    ...table,
    eventGivenCondition,
    conditionGivenEvent,
    eventGivenNotCondition,
    conditionGivenNotEvent,
    independentJoint,
    independenceGap,
    conditionalGap,
    riskRatio,
    // Independence is a statement about the joint, so it stays checkable
    // even when a conditional is undefined (degenerate B).
    independent: Math.abs(independenceGap) < 1e-12,
    bayesReconstruction: eventGivenCondition === null
      ? null
      : conditional(eventGivenCondition * table.conditionRate, table.eventRate),
    totalProbabilityReconstruction:
      scenario.eventGivenCondition * table.conditionRate
      + scenario.eventGivenNotCondition * (1 - table.conditionRate),
  };
}

export function expectedCounts(scenario) {
  if (!Number.isInteger(scenario.population) || scenario.population <= 0) throw new RangeError('population must be positive');
  const metrics = conditionalMetrics(scenario);
  return {
    both: metrics.both * scenario.population,
    conditionOnly: metrics.conditionOnly * scenario.population,
    eventOnly: metrics.eventOnly * scenario.population,
    neither: metrics.neither * scenario.population,
    eventTotal: metrics.eventRate * scenario.population,
    conditionTotal: metrics.conditionRate * scenario.population,
  };
}

// Largest-remainder allocation so an icon array of `total` dots sums exactly.
export function iconAllocation(table, total = 100) {
  if (!Number.isInteger(total) || total <= 0) throw new RangeError('total must be a positive integer');
  const cells = ['both', 'conditionOnly', 'eventOnly', 'neither'];
  const exact = cells.map((cell) => table[cell] * total);
  const counts = exact.map(Math.floor);
  let remaining = total - counts.reduce((sum, value) => sum + value, 0);
  const order = exact
    .map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction);
  for (const { index } of order) {
    if (remaining <= 0) break;
    counts[index] += 1;
    remaining -= 1;
  }
  return Object.fromEntries(cells.map((cell, index) => [cell, counts[index]]));
}

// Read the same table as a test: B = condition present, A = positive result.
// Sensitivity = P(A|B), false-positive rate = P(A|not B); PPV = P(B|A)
// moves with prevalence even when the test itself does not change.
export function prevalenceSweep({ sensitivity, falsePositiveRate, prevalences }) {
  requireProbability(sensitivity, 'sensitivity');
  requireProbability(falsePositiveRate, 'falsePositiveRate');
  return prevalences.map((prevalence) => {
    requireProbability(prevalence, 'prevalence');
    const truePositive = sensitivity * prevalence;
    const falsePositive = falsePositiveRate * (1 - prevalence);
    const trueNegative = (1 - falsePositiveRate) * (1 - prevalence);
    const falseNegative = (1 - sensitivity) * prevalence;
    return {
      prevalence,
      ppv: conditional(truePositive, truePositive + falsePositive),
      npv: conditional(trueNegative, trueNegative + falseNegative),
    };
  });
}

function binaryCorrelation(joint11, pX, pY) {
  const varianceX = pX * (1 - pX);
  const varianceY = pY * (1 - pY);
  if (varianceX === 0 || varianceY === 0) return null;
  return (joint11 - pX * pY) / Math.sqrt(varianceX * varianceY);
}

// Berkson's paradox by exact enumeration. X and Y are independent causes;
// C is a common effect. strength interpolates P(C=1|x,y) between a fair
// coin (0: C carries no information) and the pure OR gate (1: admitted if
// talented OR lucky). Conditioning on C=1 makes the causes negatively
// dependent: if Y is absent, X probably explains the admission.
export function colliderLab({ pX, pY, strength }) {
  requireProbability(pX, 'pX');
  requireProbability(pY, 'pY');
  requireProbability(strength, 'strength');
  const cells = [];
  for (const x of [0, 1]) {
    for (const y of [0, 1]) {
      const prior = (x ? pX : 1 - pX) * (y ? pY : 1 - pY);
      const pC = strength * (x || y ? 1 : 0) + (1 - strength) * 0.5;
      cells.push({ x, y, prior, jointWithC: prior * pC });
    }
  }
  const pC = cells.reduce((sum, cell) => sum + cell.jointWithC, 0);
  const givenC = cells.map((cell) => ({ ...cell, posterior: conditional(cell.jointWithC, pC) }));
  const cellAt = (x, y) => givenC.find((cell) => cell.x === x && cell.y === y).posterior;
  const pXGivenC = cellAt(1, 0) + cellAt(1, 1);
  const pYGivenC = cellAt(0, 1) + cellAt(1, 1);
  return {
    pC,
    cells: givenC,
    unconditionalCorrelation: binaryCorrelation(pX * pY, pX, pY),
    conditionalCorrelation: binaryCorrelation(cellAt(1, 1), pXGivenC, pYGivenC),
    pXGivenY1C: conditional(cellAt(1, 1), cellAt(0, 1) + cellAt(1, 1)),
    pXGivenY0C: conditional(cellAt(1, 0), cellAt(0, 0) + cellAt(1, 0)),
    pXGivenC,
    pYGivenC,
  };
}

// The mirror image: X and Y are dependent marginally only because both
// track a shared stratum Z. Given Z they are exactly independent.
// Conditioning can remove dependence as well as create it.
export function conditionalIndependenceLab({ pZ, high }) {
  requireProbability(pZ, 'pZ');
  requireProbability(high, 'high');
  const low = 1 - high;
  const marginalX = pZ * high + (1 - pZ) * low;
  const joint11 = pZ * high * high + (1 - pZ) * low * low;
  return {
    marginalX,
    joint11,
    productOfMarginals: marginalX * marginalX,
    marginalGap: joint11 - marginalX * marginalX,
    marginalCorrelation: binaryCorrelation(joint11, marginalX, marginalX),
    givenZ1: { joint11: high * high, product: high * high, gap: 0 },
    givenZ0: { joint11: low * low, product: low * low, gap: 0 },
    pXGivenY1: conditional(joint11, marginalX),
  };
}

// Two positive tests. rho is the chance the second test simply copies the
// first (shared sample, same assay flaw); otherwise it redraws independently
// given the true state. rho = 0 is conditional independence, the assumption
// behind multiplying likelihood ratios; rho = 1 adds no information at all.
export function sequentialTesting({ prevalence, sensitivity, falsePositiveRate, rho }) {
  requireProbability(prevalence, 'prevalence');
  requireProbability(sensitivity, 'sensitivity');
  requireProbability(falsePositiveRate, 'falsePositiveRate');
  requireProbability(rho, 'rho');
  const posterior = (jointGivenCondition, jointGivenNot) => conditional(
    prevalence * jointGivenCondition,
    prevalence * jointGivenCondition + (1 - prevalence) * jointGivenNot,
  );
  const bothGivenCondition = rho * sensitivity + (1 - rho) * sensitivity * sensitivity;
  const bothGivenNot = rho * falsePositiveRate + (1 - rho) * falsePositiveRate * falsePositiveRate;
  return {
    afterOnePositive: posterior(sensitivity, falsePositiveRate),
    afterTwoPositives: posterior(bothGivenCondition, bothGivenNot),
    naiveTwoPositives: posterior(sensitivity * sensitivity, falsePositiveRate * falsePositiveRate),
    bothGivenCondition,
    bothGivenNot,
  };
}

// Monty Hall by enumeration over car door x pick, host constrained to open
// a goat door that is not the pick (splitting evenly when both qualify).
export function montyHall() {
  let stay = 0;
  let switchWin = 0;
  let total = 0;
  for (let car = 0; car < 3; car += 1) {
    for (let pick = 0; pick < 3; pick += 1) {
      const hostOptions = [0, 1, 2].filter((door) => door !== car && door !== pick);
      for (const host of hostOptions) {
        const weight = (1 / 9) / hostOptions.length;
        const switchDoor = [0, 1, 2].find((door) => door !== pick && door !== host);
        total += weight;
        if (pick === car) stay += weight;
        if (switchDoor === car) switchWin += weight;
      }
    }
  }
  return { stay, switchWin, total };
}

export function buildConditionalLab(scenario) {
  const metrics = conditionalMetrics(scenario);
  const counts = expectedCounts(scenario);
  return {
    metrics,
    counts,
    icons: iconAllocation(metrics, 100),
    directionAsymmetry: metrics.eventGivenCondition === null || metrics.conditionGivenEvent === null
      ? null
      : metrics.eventGivenCondition - metrics.conditionGivenEvent,
    associationStrength: metrics.conditionalGap === null ? null : Math.abs(metrics.conditionalGap),
  };
}
