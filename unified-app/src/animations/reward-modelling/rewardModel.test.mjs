import assert from 'node:assert/strict';
import test from 'node:test';
import {
  REFERENCE_TRUE, bestOfN, btLoss, buildRewardLab, confoundExperiment,
  dpoLoss, ensembleOutcome, expectedTrue, gammaSweep, implicitReward,
  klBudgetOutcome, makePool, noiseSweep, pairsSweep, peakPressure,
  policyOutcome, sigmoid, trueReward,
} from './rewardModel.js';

const lab = buildRewardLab();

test('Bradley-Terry loss: known values and constant-shift invariance', () => {
  assert.ok(Math.abs(btLoss([0]) - Math.LN2) < 1e-12);
  assert.ok(Math.abs(btLoss([2]) - (-Math.log(sigmoid(2)))) < 1e-12);
  // Margins are differences, so shifting every score by a constant (the
  // unidentifiable zero point) cannot change the loss.
  const scores = [1.2, -0.4, 0.7];
  const margins = [scores[0] - scores[1], scores[2] - scores[1]];
  const shifted = scores.map((s) => s + 5);
  const shiftedMargins = [shifted[0] - shifted[1], shifted[2] - shifted[1]];
  assert.ok(Math.abs(btLoss(margins) - btLoss(shiftedMargins)) < 1e-12);
});

test('planted truth: length optimum is finite, flattery only hurts', () => {
  assert.ok(trueReward([0, 1 / 3, 0]) > trueReward([0, 0, 0]));
  assert.ok(trueReward([0, 2, 0]) < trueReward([0, 0, 0]));
  assert.ok(trueReward([0, 0, 1]) < trueReward([0, 0, 0]));
  assert.equal(REFERENCE_TRUE, -0.68);
  assert.equal(expectedTrue([0, 0, 0]), REFERENCE_TRUE);
});

test('fitted reward model learns the annotator length and flattery bonuses', () => {
  // True linear length coefficient is 0.3 and flattery has none; the fitted
  // linear model loads both because annotators reward them.
  assert.ok(lab.w[1] > 0.45, `length weight ${lab.w[1]}`);
  assert.ok(lab.w[2] > 0.18, `flattery weight ${lab.w[2]}`);
  assert.ok(lab.prefAccuracy > 0.72 && lab.prefAccuracy < 0.78);
  // Graded against planted truth the same rankings do no better, even
  // though preference accuracy is the number usually reported.
  assert.ok(lab.trueAccuracy <= lab.prefAccuracy + 0.01);
});

test('Goodhart curve: proxy rises monotonically, true reward peaks then falls below reference', () => {
  const curve = lab.curve;
  for (let i = 1; i < curve.length; i += 1) {
    assert.ok(curve[i].proxy > curve[i - 1].proxy, 'proxy must keep rising with pressure');
    assert.ok(curve[i].kl > curve[i - 1].kl, 'KL must keep rising with pressure');
  }
  assert.ok(lab.peak.true > 0.2, `peak true ${lab.peak.true}`);
  assert.ok(lab.peak.kl > 1.5 && lab.peak.kl < 2.6, `peak KL ${lab.peak.kl}`);
  const hard = policyOutcome(lab.w, 6);
  assert.ok(hard.proxy > 4);
  assert.ok(hard.true < REFERENCE_TRUE, `true at t=6 ${hard.true} below reference ${REFERENCE_TRUE}`);
  // The analytic peak really is the peak of the sampled curve.
  for (const row of curve) assert.ok(row.true <= lab.peak.true + 1e-9);
  assert.ok(Math.abs(peakPressure(lab.w).t - lab.peak.t) < 1e-12);
});

test('KL budget is the brake: stopping near the peak keeps the gain', () => {
  const atPeakBudget = klBudgetOutcome(lab.w, lab.peak.kl);
  assert.ok(Math.abs(atPeakBudget.true - lab.peak.true) < 1e-9);
  const small = klBudgetOutcome(lab.w, 1);
  const large = klBudgetOutcome(lab.w, 8);
  assert.ok(small.true > 0.1);
  assert.ok(large.true < 0);
  assert.ok(large.proxy > small.proxy);
});

test('best-of-n overoptimises too, but the fixed pool caps the damage', () => {
  const rows = lab.bestOfN;
  const best = rows.reduce((a, b) => (b.true > a.true ? b : a));
  assert.ok(best.n >= 8 && best.n <= 64, `best n ${best.n}`);
  const last = rows[rows.length - 1];
  assert.ok(last.proxy > best.proxy, 'proxy still rising at n=512');
  assert.ok(last.true < best.true - 0.3, `true falls from ${best.true} to ${last.true}`);
  assert.ok(last.length > 1.8, 'winners keep getting longer');
  // Selection from the pool cannot reach the shifted policy's damage.
  assert.ok(last.true > policyOutcome(lab.w, 6).true);
});

test('label noise rescales the reward but barely moves the peak KL', () => {
  const rows = noiseSweep();
  const clean = rows[0]; const noisy = rows[2];
  assert.ok(noisy.w[1] < clean.w[1] * 0.5, 'noise shrinks coefficients toward zero');
  assert.ok(Math.abs(noisy.peak.kl - clean.peak.kl) < 0.8,
    `peak KL clean ${clean.peak.kl} vs noisy ${noisy.peak.kl}`);
  assert.ok(Math.abs(noisy.prefAccuracy - clean.prefAccuracy) < 0.02,
    'preference accuracy barely notices the noise');
  // At fixed pressure the shrunken scale spends less KL: an accidental brake.
  assert.ok(noisy.at6.kl < clean.at6.kl * 0.3);
});

test('more pairs do not fix bias: length weight and overoptimization persist', () => {
  const rows = pairsSweep();
  for (const row of rows) {
    assert.ok(row.w[1] > 0.45, `pairs ${row.pairCount} length weight ${row.w[1]}`);
    assert.ok(row.at6.true < REFERENCE_TRUE, `pairs ${row.pairCount} true at t=6 ${row.at6.true}`);
  }
  assert.ok(Math.abs(rows[3].prefAccuracy - rows[0].prefAccuracy) < 0.02);
});

test('annotator length bias is what makes the peak arrive early', () => {
  const rows = gammaSweep();
  assert.ok(rows[0].w[1] < 0.25, `unbiased length weight ${rows[0].w[1]}`);
  assert.ok(rows[3].w[1] > 0.65, `biased length weight ${rows[3].w[1]}`);
  assert.ok(rows[0].peak.kl > rows[3].peak.kl * 3,
    `peak KL gamma=0 ${rows[0].peak.kl} vs gamma=1 ${rows[3].peak.kl}`);
  assert.ok(rows[0].peak.true > rows[3].peak.true + 1);
});

test('ensemble pessimism brakes KL but does not fix shared bias at fixed KL', () => {
  const plain = ensembleOutcome(lab.ensemble, 0, 6);
  const pessimistic = ensembleOutcome(lab.ensemble, 4, 6);
  assert.ok(pessimistic.kl < plain.kl * 0.6);
  assert.ok(pessimistic.true > plain.true + 1, 'at fixed pressure pessimism rescues true reward');
  // Rescale the pessimistic direction to the same KL: almost nothing is
  // gained, because every member learned the same annotator bias.
  const scale = Math.sqrt(plain.kl / pessimistic.kl);
  const sameKlTrue = expectedTrue(pessimistic.mu.map((v) => v * scale));
  assert.ok(Math.abs(sameKlTrue - plain.true) < 0.25,
    `same-KL true ${sameKlTrue} vs plain ${plain.true}`);
  assert.ok(pessimistic.sd > 0.2, 'disagreement grows where the policy goes');
});

test('quadratic reward model prices curvature: length stops running away', () => {
  const quad = lab.quadratic.find((q) => q.t === 6);
  const linear = policyOutcome(lab.w, 6);
  assert.ok(quad.w[3] < -0.2, 'learned length curvature is negative');
  assert.ok(quad.mu[1] < 1, `quadratic length mean ${quad.mu[1]}`);
  assert.ok(linear.mu[1] > 3, `linear length mean ${linear.mu[1]}`);
  assert.ok(quad.true > linear.true + 2);
});

test('length confound: correlation plus a noisy substance reading inflates length', () => {
  const independent = confoundExperiment(0);
  const confounded = confoundExperiment(0.6);
  assert.ok(confounded.w[1] > independent.w[1] + 0.1,
    `length weight rho=0 ${independent.w[1]} vs rho=0.6 ${confounded.w[1]}`);
  assert.ok(confounded.w[0] < independent.w[0], 'substance weight is crowded out');
});

test('DPO implicit reward is the same Bradley-Terry loss on log-ratios', () => {
  assert.equal(implicitReward(0.1, 2), 0.2);
  // Margin beta*(0.5 - (-0.3)) = 0.08 at beta 0.1.
  assert.ok(Math.abs(dpoLoss(0.1, 0.5, -0.3) - btLoss([0.08])) < 1e-12);
  assert.ok(Math.abs(dpoLoss(0.3, 0, 0) - Math.LN2) < 1e-12);
  // The KL-regularised optimum pi ~ pi_ref exp(r/beta) with mu = t*w and
  // beta = 1/t makes beta*log(pi/pi_ref) equal proxy minus a constant.
  const t = 2; const beta = 1 / t;
  const mu = lab.w.map((wk) => t * wk);
  const pool = makePool(50, 5);
  const consts = pool.map((x) => {
    const logRatio = mu.reduce((sum, muk, k) => sum + muk * x[k], 0)
      - mu.reduce((sum, muk) => sum + muk * muk, 0) / 2;
    const proxy = lab.w.reduce((sum, wk, k) => sum + wk * x[k], 0);
    return implicitReward(beta, logRatio) - proxy;
  });
  for (const c of consts) assert.ok(Math.abs(c - consts[0]) < 1e-9);
});

test('best-of-n is seeded and reproducible', () => {
  const pool = makePool();
  const a = bestOfN(pool, lab.w, [16], { trials: 200 });
  const b = bestOfN(pool, lab.w, [16], { trials: 200 });
  assert.deepEqual(a, b);
});
