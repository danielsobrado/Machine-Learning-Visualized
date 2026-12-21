import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConditionalLab, buildJointTable, colliderLab, conditionalIndependenceLab, conditionalMetrics, expectedCounts, iconAllocation, montyHall, prevalenceSweep, sequentialTesting } from './conditionalModel.js';
import { DEFAULT_SCENARIO } from './conditionalConfig.js';

const close = (actual, expected, tolerance = 1e-12) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);

test('joint table sums to one', () => {
  const table = buildJointTable(DEFAULT_SCENARIO);
  close(table.both + table.conditionOnly + table.eventOnly + table.neither, 1);
});

test('conditionals recover configured probabilities', () => {
  const metrics = conditionalMetrics(DEFAULT_SCENARIO);
  close(metrics.eventGivenCondition, DEFAULT_SCENARIO.eventGivenCondition);
  close(metrics.eventGivenNotCondition, DEFAULT_SCENARIO.eventGivenNotCondition);
});

test('law of total probability reconstructs event prevalence', () => {
  const metrics = conditionalMetrics(DEFAULT_SCENARIO);
  close(metrics.totalProbabilityReconstruction, metrics.eventRate);
});

test('Bayes rule reconstructs reverse conditional', () => {
  const metrics = conditionalMetrics(DEFAULT_SCENARIO);
  close(metrics.bayesReconstruction, metrics.conditionGivenEvent);
});

test('equal conditional rates imply independence', () => {
  const metrics = conditionalMetrics({
    ...DEFAULT_SCENARIO,
    eventGivenCondition: 0.4,
    eventGivenNotCondition: 0.4,
  });
  assert.equal(metrics.independent, true);
  close(metrics.both, metrics.eventRate * metrics.conditionRate);
});

test('P(A|B) and P(B|A) are generally different', () => {
  const metrics = conditionalMetrics(DEFAULT_SCENARIO);
  assert.ok(Math.abs(metrics.eventGivenCondition - metrics.conditionGivenEvent) > 0.05);
});

test('a rarer condition lowers P(B|A) when conditional rates stay fixed', () => {
  const common = conditionalMetrics({
    ...DEFAULT_SCENARIO,
    conditionRate: 0.5,
    eventGivenCondition: 0.9,
    eventGivenNotCondition: 0.1,
  });
  const rare = conditionalMetrics({
    ...DEFAULT_SCENARIO,
    conditionRate: 0.05,
    eventGivenCondition: 0.9,
    eventGivenNotCondition: 0.1,
  });
  assert.ok(rare.conditionGivenEvent < common.conditionGivenEvent);
});

test('expected count table preserves the requested population', () => {
  const counts = expectedCounts(DEFAULT_SCENARIO);
  close(counts.both + counts.conditionOnly + counts.eventOnly + counts.neither, DEFAULT_SCENARIO.population, 1e-9);
});

test('build lab reports association magnitude from conditional contrast', () => {
  const lab = buildConditionalLab(DEFAULT_SCENARIO);
  close(lab.associationStrength, Math.abs(DEFAULT_SCENARIO.eventGivenCondition - DEFAULT_SCENARIO.eventGivenNotCondition));
});

test('conditioning on a probability-zero event is undefined, not zero', () => {
  const metrics = conditionalMetrics({ ...DEFAULT_SCENARIO, conditionRate: 0 });
  assert.equal(metrics.eventGivenCondition, null);
  assert.equal(metrics.conditionalGap, null);
  assert.equal(metrics.bayesReconstruction, null);
  // Independence is about the joint and stays checkable for degenerate B.
  assert.equal(metrics.independent, true);
  close(metrics.eventGivenNotCondition, DEFAULT_SCENARIO.eventGivenNotCondition);
});

test('all four conditionals are consistent with the joint (chain rule)', () => {
  const m = conditionalMetrics(DEFAULT_SCENARIO);
  close(m.eventGivenCondition * m.conditionRate, m.both);
  close(m.conditionGivenEvent * m.eventRate, m.both);
  close(m.eventGivenNotCondition * (1 - m.conditionRate), m.eventOnly);
  close(m.conditionGivenNotEvent * (1 - m.eventRate), m.conditionOnly);
});

test('icon allocation sums exactly and tracks the joint', () => {
  const table = buildJointTable(DEFAULT_SCENARIO);
  const icons = iconAllocation(table, 100);
  assert.equal(icons.both + icons.conditionOnly + icons.eventOnly + icons.neither, 100);
  for (const cell of ['both', 'conditionOnly', 'eventOnly', 'neither']) {
    assert.ok(Math.abs(icons[cell] / 100 - table[cell]) <= 0.01, cell);
  }
});

test('PPV collapses at low prevalence with a fixed test', () => {
  const sweep = prevalenceSweep({ sensitivity: 0.99, falsePositiveRate: 0.05, prevalences: [0.001, 0.01, 0.5] });
  close(sweep[1].ppv, 1 / 6, 1e-9);
  assert.ok(sweep[0].ppv < 0.02);
  assert.ok(sweep[2].ppv > 0.95);
  assert.ok(sweep[0].npv > 0.999);
});

test('collider conditioning creates negative dependence from independence', () => {
  const or = colliderLab({ pX: 0.5, pY: 0.5, strength: 1 });
  close(or.unconditionalCorrelation, 0);
  close(or.conditionalCorrelation, -0.5);
  close(or.pXGivenY0C, 1);
  close(or.pXGivenY1C, 0.5);
  const coin = colliderLab({ pX: 0.3, pY: 0.4, strength: 0 });
  close(coin.conditionalCorrelation, 0, 1e-12);
  const half = colliderLab({ pX: 0.5, pY: 0.5, strength: 0.5 });
  assert.ok(half.conditionalCorrelation < 0 && half.conditionalCorrelation > -0.5);
});

test('conditional independence: dependent marginally, independent given Z', () => {
  const lab = conditionalIndependenceLab({ pZ: 0.5, high: 0.9 });
  close(lab.joint11, 0.41);
  close(lab.productOfMarginals, 0.25);
  close(lab.marginalCorrelation, 0.64);
  close(lab.givenZ1.gap, 0);
  close(lab.givenZ0.gap, 0);
  close(lab.pXGivenY1, 0.82);
});

test('sequential testing: duplicate adds nothing, independence multiplies', () => {
  const base = { prevalence: 0.01, sensitivity: 0.99, falsePositiveRate: 0.05 };
  const independent = sequentialTesting({ ...base, rho: 0 });
  const half = sequentialTesting({ ...base, rho: 0.5 });
  const duplicate = sequentialTesting({ ...base, rho: 1 });
  close(independent.afterOnePositive, 1 / 6, 1e-9);
  close(independent.afterTwoPositives, independent.naiveTwoPositives);
  assert.ok(independent.afterTwoPositives > 0.79);
  close(duplicate.afterTwoPositives, duplicate.afterOnePositive);
  assert.ok(half.afterTwoPositives > duplicate.afterTwoPositives);
  assert.ok(half.afterTwoPositives < independent.naiveTwoPositives);
});

test('Monty Hall enumeration gives 1/3 stay, 2/3 switch', () => {
  const monty = montyHall();
  close(monty.stay, 1 / 3);
  close(monty.switchWin, 2 / 3);
  close(monty.total, 1);
});

test('invalid probabilities are rejected', () => {
  assert.throws(() => colliderLab({ pX: 1.2, pY: 0.5, strength: 1 }), RangeError);
  assert.throws(() => sequentialTesting({ prevalence: 0.01, sensitivity: 0.99, falsePositiveRate: 0.05, rho: -0.1 }), RangeError);
});
