import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advancedComposition, amplifiedEpsilon, anonymisationAudit, basicComposition,
  buildDpLab, clipValue, createRandom, dpsgdClipSweep, dpsgdEpsilonApprox,
  gaussianSigma, laplaceCdf, laplaceMaxLogRatio, laplacePdf, laplaceSample,
  laplaceScale, laplaceSd, laplaceTv, membershipSuccess,
  noisyDifferencingSuccess, normalCdf, randomizedResponseEpsilon,
  randomizedResponseEstimate, randomizedResponseSd, rdpAccountant,
  rdpGaussian, rdpToEpsilon, roundedDifferencingSuccess, sensitivityCount,
  sensitivityMean, sensitivitySum,
} from './dpModel.js';

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);

test('sensitivity: count 1, mean range/n, unbounded sum is infinite', () => {
  assert.equal(sensitivityCount(), 1);
  close(sensitivityMean(100, 200), 0.5);
  close(sensitivityMean(100, 20), 5);
  assert.equal(sensitivitySum(), Infinity);
  assert.equal(sensitivitySum(100), 100);
  assert.equal(clipValue(150, 0, 100), 100);
  assert.throws(() => sensitivityMean(100, 0), RangeError);
  assert.throws(() => clipValue(1, 5, 4), RangeError);
});

test('Laplace density ratio is bounded by e^epsilon exactly, and tight', () => {
  for (const epsilon of [0.1, 0.5, 1, 2]) {
    const b = laplaceScale(1, epsilon);
    close(laplaceMaxLogRatio(72, 73, b), epsilon, 1e-12);
    // No output beats the bound; far-right outputs attain it.
    for (const x of [40, 60, 72.5, 73, 90, 200]) {
      const ratio = laplacePdf(x, 73, b) / laplacePdf(x, 72, b);
      assert.ok(ratio <= Math.exp(epsilon) * (1 + 1e-12), `eps ${epsilon} x ${x} ratio ${ratio}`);
    }
    close(laplacePdf(200, 73, b) / laplacePdf(200, 72, b), Math.exp(epsilon), 1e-9);
  }
});

test('Laplace CDF, sd and total variation identities', () => {
  close(laplaceCdf(72, 72, 1), 0.5);
  close(laplaceCdf(73, 72, 1), 1 - 0.5 * Math.exp(-1));
  close(laplaceSd(1), Math.SQRT2);
  close(laplaceTv(1, 1), 1 - Math.exp(-0.5));
  close(laplaceTv(0, 1), 0);
  assert.throws(() => laplaceScale(1, 0), RangeError);
  assert.throws(() => laplaceSample(() => 0, 0, 1), RangeError);
});

test('seeded Laplace draws have the claimed spread', () => {
  const random = createRandom(42);
  const draws = Array.from({ length: 40000 }, () => laplaceSample(random, 0, 2));
  const m = draws.reduce((s, x) => s + x, 0) / draws.length;
  const sd = Math.sqrt(draws.reduce((s, x) => s + (x - m) ** 2, 0) / draws.length);
  assert.ok(Math.abs(m) < 0.06, `mean ${m}`);
  assert.ok(Math.abs(sd - laplaceSd(2)) < 0.08, `sd ${sd}`);
});

test('Gaussian sigma formula and its epsilon<1 domain guard', () => {
  close(gaussianSigma(1, 0.5, 1e-5), Math.sqrt(2 * Math.log(1.25e5)) / 0.5);
  assert.throws(() => gaussianSigma(1, 1, 1e-5), RangeError);
  assert.throws(() => gaussianSigma(1, 2, 1e-5), RangeError);
  close(normalCdf(0), 0.5, 1e-7);
  close(normalCdf(1.959964), 0.975, 1e-6);
});

test('composition: basic sums, advanced beats it at small per-query epsilon', () => {
  close(basicComposition([0.1, 0.2, 0.3]), 0.6);
  assert.throws(() => basicComposition([]), RangeError);
  const advanced = advancedComposition(0.1, 100, 5e-6, 5e-8);
  close(advanced.delta, 1e-5, 1e-15);
  assert.ok(advanced.epsilon < 10 && advanced.epsilon > 5, `advanced ${advanced.epsilon}`);
  // At large per-query epsilon advanced composition can lose; the
  // formula must not hide that.
  assert.ok(advancedComposition(0.57, 100, 5e-6).epsilon > 57);
});

test('RDP: exact Gaussian rho, conversion, accountant ordering', () => {
  close(rdpGaussian(2, 1, 10), 2 / 200);
  close(rdpToEpsilon(0.5, 3, 1e-5), 0.5 + Math.log(1e5) / 2);
  const lab = buildDpLab();
  assert.ok(lab.accountants.rdp.epsilon < lab.accountants.advanced.epsilon);
  assert.ok(lab.accountants.advanced.epsilon < lab.accountants.basic);
  close(lab.accountants.basic, 10, 1e-9);
  assert.ok(lab.accountants.rdp.epsilon > 0.7 && lab.accountants.rdp.epsilon < 1);
  const more = rdpAccountant({ steps: 200, sensitivity: 1, sigma: lab.accountants.sigma, delta: 1e-5 });
  assert.ok(more.epsilon > lab.accountants.rdp.epsilon);
  assert.throws(() => rdpGaussian(1, 1, 10), RangeError);
});

test('amplification by subsampling shrinks epsilon, q=1 is identity', () => {
  close(amplifiedEpsilon(1, 1), 1);
  close(amplifiedEpsilon(1, 0.1), Math.log(1 + 0.1 * (Math.E - 1)));
  assert.ok(amplifiedEpsilon(1, 0.01) < 0.02);
  assert.equal(amplifiedEpsilon(1, 0), 0);
  assert.throws(() => amplifiedEpsilon(1, 1.5), RangeError);
});

test('membership success is exact and tends to a coin flip', () => {
  close(membershipSuccess(1), 1 - 0.5 * Math.exp(-0.5));
  assert.ok(membershipSuccess(0.1) > 0.5 && membershipSuccess(0.1) < 0.53);
  assert.ok(membershipSuccess(4) > 0.93);
});

test('differencing: exact 1, rounding leaks, DP noise defeats it', () => {
  close(roundedDifferencingSuccess(5), 0.6);
  close(roundedDifferencingSuccess(10), 0.55);
  const noisy1 = noisyDifferencingSuccess({ totalEpsilon: 1 });
  const noisy02 = noisyDifferencingSuccess({ totalEpsilon: 0.2 });
  assert.ok(noisy1 > 0.52 && noisy1 < 0.6, `noisy eps1 ${noisy1}`);
  assert.ok(noisy02 > 0.48 && noisy02 < 0.54, `noisy eps0.2 ${noisy02}`);
});

test('naive anonymisation leaves unique and homogeneous records', () => {
  const audit = anonymisationAudit();
  assert.ok(audit.uniqueShare > 0, `unique ${audit.uniqueShare}`);
  assert.ok(audit.smallGroupShare > 0.1, `small ${audit.smallGroupShare}`);
  assert.ok(audit.homogeneousShare > 0.2, `homogeneous ${audit.homogeneousShare}`);
});

test('randomised response: epsilon, unbiased estimate, sd blow-up', () => {
  close(randomizedResponseEpsilon(0.75), Math.log(3));
  close(randomizedResponseEstimate(0.65, 0.75), 0.8);
  assert.ok(randomizedResponseSd(0.6, 1000) > 5 * randomizedResponseSd(0.9, 1000));
  assert.throws(() => randomizedResponseEstimate(0.5, 0.5), RangeError);
  assert.throws(() => randomizedResponseSd(0.5, 1000), RangeError);
});

test('DP-SGD clip sweep has an interior optimum; accounting is labelled', () => {
  const sweep = dpsgdClipSweep();
  const best = sweep.reduce((a, row) => (row.mse < a.mse ? row : a));
  assert.ok(best.clip > sweep[0].clip && best.clip < sweep[sweep.length - 1].clip,
    `best clip ${best.clip}`);
  assert.ok(sweep[0].biasSq > best.biasSq);
  assert.ok(sweep[sweep.length - 1].noiseVar > best.noiseVar);
  const approx = dpsgdEpsilonApprox({ steps: 1000, lot: 256, dataset: 25600, z: 1 });
  assert.equal(approx.simplified, true);
  close(approx.q, 0.01);
  assert.ok(approx.epsilon > 1.2 && approx.epsilon < 2, `eps ${approx.epsilon}`);
  const longer = dpsgdEpsilonApprox({ steps: 5000, lot: 256, dataset: 25600, z: 1 });
  assert.ok(longer.epsilon > approx.epsilon);
});
