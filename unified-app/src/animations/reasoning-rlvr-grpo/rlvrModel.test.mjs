import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRlvrLab, clipGradientActive, clippedSurrogate, expectedAbsAdvantage, groupAdvantages, klEstimators, passAtK, standardizedBinaryRewards, trainToyPolicy, usefulBinaryGroupProbability } from './rlvrModel.js';
import { RLVR_PRESETS, TOY_STRATEGIES } from './rlvrConfig.js';

test('binary group advantages are centered when rewards vary', () => { const result = standardizedBinaryRewards([1, 0, 1, 0]); assert.ok(Math.abs(result.advantages.reduce((sum, value) => sum + value, 0)) < 1e-12); });
test('all-identical verifier rewards give zero relative signal', () => assert.deepEqual(standardizedBinaryRewards([1, 1, 1, 1]).advantages, [0, 0, 0, 0]));
test('pass@k follows the independent-sampling identity', () => { assert.ok(Math.abs(passAtK(0.25, 4) - (1 - 0.75 ** 4)) < 1e-12); assert.equal(passAtK(0, 8), 0); assert.equal(passAtK(1, 8), 1); });
test('useful binary group probability excludes all-pass and all-fail groups', () => { const p = 0.25; const g = 4; assert.ok(Math.abs(usefulBinaryGroupProbability(p, g) - (1 - p ** g - (1 - p) ** g)) < 1e-12); assert.equal(usefulBinaryGroupProbability(0, g), 0); assert.equal(usefulBinaryGroupProbability(1, g), 0); });
test('perfect verifier aligns all nonzero training directions with correctness', () => { const preset = RLVR_PRESETS.find((item) => item.id === 'perfect'); const lab = buildRlvrLab({ candidates: preset.candidates, independentSuccessProbability: 0.25, samplesK: 8, groupSize: 8 }); assert.equal(lab.signalAlignment, 1); assert.equal(lab.falsePositiveCount, 0); assert.equal(lab.falseNegativeCount, 0); });
test('false positive verifier can reinforce an actually wrong answer', () => { const preset = RLVR_PRESETS.find((item) => item.id === 'false-positive'); const lab = buildRlvrLab({ candidates: preset.candidates, independentSuccessProbability: 0.25, samplesK: 8, groupSize: 8 }); assert.equal(lab.falsePositiveCount, 1); assert.ok(lab.signalAlignment < 1); assert.ok(lab.rows.some((row) => !row.correct && row.advantage > 0)); });
test('all-pass group exposes zero gradient signal', () => { const preset = RLVR_PRESETS.find((item) => item.id === 'all-pass'); const lab = buildRlvrLab({ candidates: preset.candidates, independentSuccessProbability: 0.25, samplesK: 8, groupSize: 8 }); assert.equal(lab.usefulSignal, false); assert.equal(lab.signalAlignment, null); });

test('group advantages mean zero; all-equal rewards give zero', () => {
  const { advantages } = groupAdvantages([1, 0, 0, 1, 0]);
  assert.ok(Math.abs(advantages.reduce((a, b) => a + b, 0)) < 1e-12);
  assert.deepEqual(groupAdvantages([1, 1, 1]).advantages, [0, 0, 0]);
  assert.deepEqual(groupAdvantages([0, 0]).advantages, [0, 0]);
});
test('Dr GRPO (no std) advantages are smaller and scale with contrast', () => {
  const std = groupAdvantages([1, 0, 0, 0]).advantages;
  const dr = groupAdvantages([1, 0, 0, 0], { normalizeByStd: false }).advantages;
  assert.ok(Math.abs(dr[0] - 0.75) < 1e-12);
  assert.ok(std[0] > dr[0]);
});
test('clipped surrogate caps improvement direction only', () => {
  assert.equal(clippedSurrogate(1.5, 2, 0.2), 1.2 * 2);
  assert.equal(clippedSurrogate(0.5, 2, 0.2), 0.5 * 2);
  assert.equal(clippedSurrogate(0.5, -2, 0.2), 0.8 * -2);
  assert.equal(clipGradientActive(1.5, 1, 0.2), false);
  assert.equal(clipGradientActive(0.5, -1, 0.2), false);
  assert.equal(clipGradientActive(1.1, 1, 0.2), true);
});
test('k3 KL estimator is nonnegative, k1 can be negative', () => {
  for (const r of [0.1, 0.5, 1, 2, 3]) assert.ok(klEstimators(r).k3 >= -1e-12);
  assert.ok(klEstimators(2).k1 < 0);
  assert.equal(klEstimators(1).k3, 0);
});
test('verifier training improves true pass rate; proxy training hacks it down', () => {
  const verifier = trainToyPolicy({ strategies: TOY_STRATEGIES, epochs: 4, learningRate: 0.6 });
  const proxy = trainToyPolicy({ strategies: TOY_STRATEGIES, epochs: 4, learningRate: 0.6, rewardMode: 'proxy' });
  assert.ok(verifier.final.truePassRate > 0.5);
  assert.ok(proxy.final.truePassRate < proxy.history[0].truePassRate);
  assert.ok(proxy.final.policy[3] > 0.9);
  assert.ok(proxy.final.proxyRate > 0.85);
});
test('larger groups have fewer zero-signal groups; seeded determinism', () => {
  const small = trainToyPolicy({ strategies: TOY_STRATEGIES, groupSize: 4 });
  const large = trainToyPolicy({ strategies: TOY_STRATEGIES, groupSize: 32 });
  assert.ok(large.zeroSignalFraction < small.zeroSignalFraction);
  const again = trainToyPolicy({ strategies: TOY_STRATEGIES, groupSize: 4 });
  assert.equal(again.final.truePassRate, small.final.truePassRate);
});
test('KL beta keeps policy closer to reference', () => {
  const free = trainToyPolicy({ strategies: TOY_STRATEGIES, epochs: 4, learningRate: 0.6 });
  const anchored = trainToyPolicy({ strategies: TOY_STRATEGIES, epochs: 4, learningRate: 0.6, klBeta: 0.2 });
  assert.ok(anchored.final.klToReference < free.final.klToReference);
});
test('expected |advantage| peaks at intermediate difficulty', () => {
  assert.ok(expectedAbsAdvantage(0.5, 8) > expectedAbsAdvantage(0.05, 8));
  assert.ok(Math.abs(expectedAbsAdvantage(0.25, 8) - expectedAbsAdvantage(0.75, 8)) < 1e-12);
  assert.equal(expectedAbsAdvantage(0, 8), 0);
  assert.equal(expectedAbsAdvantage(1, 8), 0);
});
