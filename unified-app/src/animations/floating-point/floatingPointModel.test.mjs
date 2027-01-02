import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accumulationExample, buildFloatingPointLab, cancellationExample,
  dynamicScaleTrace, formatInfo, gapRows, logSumExp, lossScalingExample,
  roundToFormat, softmaxExample, sumInFormat, ulpAt, varianceExample,
} from './floatingPointModel.js';

const close = (a, b, tol) => Math.abs(a - b) <= tol;

test('format constants: epsilon, range, exact integers', () => {
  const fp16 = formatInfo('fp16');
  assert.equal(fp16.epsilon, 2 ** -10);
  assert.equal(fp16.maxFinite, 65504);
  assert.equal(fp16.minNormal, 2 ** -14);
  assert.equal(fp16.minSubnormal, 2 ** -24);
  assert.equal(fp16.exactIntegerLimit, 2048);
  const bf16 = formatInfo('bf16');
  assert.equal(bf16.epsilon, 2 ** -7);
  assert.equal(bf16.exactIntegerLimit, 256);
  assert.ok(close(bf16.maxFinite, 3.3895313892515355e38, 1e23));
  const fp32 = formatInfo('fp32');
  assert.equal(fp32.epsilon, 2 ** -23);
  assert.equal(fp32.exactIntegerLimit, 16777216);
  assert.equal(formatInfo('fp64').epsilon, Number.EPSILON);
  assert.equal(formatInfo('fp64').exactIntegerLimit, 2 ** 53);
  // bf16 keeps fp32 exponent range; fp16 does not.
  assert.equal(bf16.emax, fp32.emax);
  assert.ok(fp16.expOverflowAt < 12 && bf16.expOverflowAt > 88);
});

test('spacing grows with magnitude; relative spacing is epsilon', () => {
  assert.equal(ulpAt(1, 'fp16'), 2 ** -10);
  assert.equal(ulpAt(1000, 'fp16'), 0.5);
  assert.equal(ulpAt(1000, 'bf16'), 4);
  assert.equal(ulpAt(1000, 'fp32'), 2 ** -14);
  assert.equal(ulpAt(1024, 'fp16'), 1);
  assert.equal(ulpAt(1024, 'bf16'), 8);
  assert.equal(ulpAt(1024, 'fp32'), 2 ** -13);
  assert.equal(ulpAt(0, 'fp16'), 2 ** -24);
  for (const id of ['fp16', 'bf16', 'fp32']) {
    const { rows } = gapRows(10, 0);
    const row = rows.find((r) => r.id === id);
    assert.equal(row.relativeSpacing, formatInfo(id).epsilon);
  }
  const shipped = gapRows(10, 0);
  assert.equal(shipped.rows.find((r) => r.id === 'bf16').incrementSurvives, false);
  assert.equal(shipped.rows.find((r) => r.id === 'fp16').incrementKept, 1);
});

test('rounding: ties to even, subnormals, overflow reported as Infinity', () => {
  assert.equal(roundToFormat(1 + 2 ** -8, 'bf16'), 1); // tie, even side down
  assert.equal(roundToFormat(1 + 3 * 2 ** -8, 'bf16'), 1 + 2 ** -6); // tie, even up
  assert.equal(roundToFormat(2 ** -25, 'fp16'), 0); // half of min subnormal, to even zero
  assert.equal(roundToFormat(3 * 2 ** -25, 'fp16'), 2 ** -23);
  assert.equal(roundToFormat(65504, 'fp16'), 65504);
  assert.equal(roundToFormat(65520, 'fp16'), Infinity);
  assert.equal(roundToFormat(-70000, 'fp16'), -Infinity);
  assert.equal(roundToFormat(1e39, 'bf16'), Infinity);
  assert.ok(Number.isFinite(roundToFormat(1e38, 'bf16')));
  for (const x of [0.1, 123456.789, -0.001, 1e8, 3.141592653589793]) {
    assert.equal(roundToFormat(x, 'fp32'), Math.fround(x));
  }
  // Every integer up to the limit is exact; limit + 1 is not (fp32).
  assert.equal(roundToFormat(16777216, 'fp32'), 16777216);
  assert.equal(roundToFormat(16777217, 'fp32'), 16777216);
  assert.equal(roundToFormat(257, 'bf16'), 256);
});

test('summation: naive loses every 1, Kahan/pairwise/sorted are exact', () => {
  const lab = buildFloatingPointLab();
  const byMethod = Object.fromEntries(lab.summation.methods.map((m) => [m.method, m]));
  assert.equal(lab.summation.exact, 16778216);
  assert.equal(lab.summation.spacingAtBig, 2);
  assert.equal(byMethod.naive.result, 16777216);
  assert.equal(byMethod.naive.error, -1000);
  assert.equal(byMethod.kahan.error, 0);
  assert.equal(byMethod.pairwise.error, 0);
  assert.equal(byMethod.sorted.error, 0);
  const fp64Values = [1e16, ...Array(10).fill(1), -1e16];
  assert.equal(sumInFormat(fp64Values, 'fp64', 'naive'), 0);
  assert.equal(sumInFormat(fp64Values, 'fp64', 'kahan'), 10);
});

test('catastrophic cancellation: naive root difference is exactly zero', () => {
  const c = cancellationExample(1e8);
  assert.equal(c.naive, 0);
  assert.equal(c.naiveRelativeError, -1);
  assert.ok(close(c.exact, 4.9999999875e-5, 1e-15));
  assert.ok(Math.abs(c.stableRelativeError) < 1e-7);
  const smaller = cancellationExample(1e6);
  assert.ok(smaller.naive > 0 && smaller.naive < smaller.exact);
});

test('variance: naive formula goes negative, two-pass and Welford exact', () => {
  const v = varianceExample(1e6);
  assert.equal(v.exact, 8.25);
  assert.equal(v.naive, -131072);
  assert.equal(v.twoPass, 8.25);
  assert.equal(v.welford, 8.25);
  const small = varianceExample(1e4);
  assert.equal(small.naive, 8);
  assert.equal(small.twoPass, 8.25);
  assert.equal(varianceExample(0).naive, 8.25);
});

test('stable softmax and log-sum-exp survive overflow and underflow', () => {
  const s = softmaxExample([1000, 999, 998]);
  assert.equal(s.naiveFinite, false);
  assert.ok(s.rawExps.every((v) => v === Infinity));
  assert.ok(close(s.stable[0], 0.6652409557748218, 1e-15));
  assert.ok(close(s.stable.reduce((a, b) => a + b, 0), 1, 1e-15));
  assert.ok(close(s.logSumExp, 1000.4076059644444, 1e-12));
  assert.ok(close(s.crossEntropyTarget0, 0.4076059644444, 1e-12));
  const under = softmaxExample([-1000, -999, -998]);
  assert.ok(under.rawExps.every((v) => v === 0));
  assert.equal(under.naiveFinite, false);
  assert.ok(close(under.stable[2], s.stable[0], 1e-15));
  assert.ok(close(logSumExp([0, 0]), Math.log(2), 1e-15));
  // Shift invariance of the stable computation.
  const shifted = softmaxExample([2, 1, 0]);
  s.stable.forEach((p, i) => assert.ok(close(p, shifted.stable[i], 1e-15)));
});

test('loss scaling rescues subnormal gradients and can overflow', () => {
  const ls = lossScalingExample([2e-7, -2e-8, 1e-3], 8192);
  assert.equal(ls.zeroedUnscaled, 1);
  assert.ok(Object.is(ls.rows[1].unscaled, -0)); // underflows to signed zero
  assert.ok(Math.abs(ls.rows[0].unscaledRelativeError) > 0.1);
  assert.ok(Math.abs(ls.rows[0].recoveredRelativeError) < 1e-4);
  assert.ok(Math.abs(ls.rows[1].recoveredRelativeError) < 1e-3);
  assert.equal(ls.overflowedScaled, 0);
  assert.ok(close(ls.largestSafeGradient, 7.99609375, 1e-12));
  const over = lossScalingExample([10], 8192);
  assert.equal(over.overflowedScaled, 1);
  assert.equal(over.rows[0].scaledStored, Infinity);
});

test('dynamic loss scale halves on overflow, doubles after clean streak', () => {
  const trace = buildFloatingPointLab().dynamicScale;
  assert.equal(trace.skippedSteps, 1);
  assert.equal(trace.steps[3].nextScale, 16384);
  assert.equal(trace.steps[4].overflow, true);
  assert.equal(trace.steps[4].skipped, true);
  assert.equal(trace.steps[4].nextScale, 8192);
  assert.equal(trace.finalScale, 16384);
  const calm = dynamicScaleTrace([0.001, 0.001], 1024, 2);
  assert.equal(calm.finalScale, 2048);
});

test('accumulation: bf16 weight never moves, fp32 master does', () => {
  const a = accumulationExample();
  assert.equal(a.bf16, 1);
  assert.ok(close(a.fp32, 0.9, 1e-5));
  assert.ok(close(a.fp16, 0.90234375, 1e-12));
  assert.equal(a.spacingAtOne.bf16, 0.0078125);
});

test('decimal and associativity surprises are computed, not asserted', () => {
  const lab = buildFloatingPointLab();
  assert.equal(lab.decimalSurprise.equalsPointThree, false);
  assert.ok(lab.decimalSurprise.sum > 0.3);
  assert.equal(lab.decimalSurprise.associativity.groupedLeft, 0);
  assert.equal(lab.decimalSurprise.associativity.groupedRight, 1);
});

test('invalid inputs throw RangeError instead of silent caps', () => {
  assert.throws(() => formatInfo('fp8'), RangeError);
  assert.throws(() => ulpAt(Infinity, 'fp32'), RangeError);
  assert.throws(() => roundToFormat(NaN, 'fp16'), RangeError);
  assert.throws(() => gapRows(1.5, 0), RangeError);
  assert.throws(() => sumInFormat([], 'fp32'), RangeError);
  assert.throws(() => sumInFormat([1], 'fp32', 'magic'), RangeError);
  assert.throws(() => cancellationExample(0), RangeError);
  assert.throws(() => varianceExample(-1), RangeError);
  assert.throws(() => logSumExp([]), RangeError);
  assert.throws(() => lossScalingExample([1], 0), RangeError);
  assert.throws(() => dynamicScaleTrace([0.1], 1024, 0), RangeError);
  assert.throws(() => accumulationExample(-0.001, 0), RangeError);
});
