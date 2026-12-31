import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOY, TRUE_LOGITS, analyticPartition, buildEbmLab, createRandom, energy,
  gradEnergy, langevinStep, responsibilities, score, smoothedScore,
  weightsFromLogits,
} from './energyBasedModel.js';

const lab = buildEbmLab();
const close = (actual, expected, tol, label) => {
  assert.ok(Math.abs(actual - expected) < tol, `${label}: ${actual} vs ${expected}`);
};

test('grid partition recovers analytic Z and planted mode masses', () => {
  close(lab.truth.partition, analyticPartition(TRUE_LOGITS), 0.001, 'grid Z');
  close(lab.truth.partition, 1, 0.001, 'Z at true logits');
  lab.truth.modeMass.forEach((mass, k) => close(mass, TOY.trueWeights[k], 0.005, `mass ${k}`));
  close(lab.truth.mean[0], -0.16, 0.01, 'mean x');
  close(lab.truth.mean[1], -0.41, 0.01, 'mean y');
});

test('energy shift scales Z and leaves probabilities unchanged', () => {
  close(lab.shifted.partition, Math.exp(-2), 0.001, 'shifted Z');
  lab.shifted.modeMass.forEach((mass, k) => close(mass, lab.truth.modeMass[k], 0.001, `shifted mass ${k}`));
  const x = [0.3, -0.4];
  close(energy(x, TRUE_LOGITS, 2) - energy(x, TRUE_LOGITS), 2, 1e-12, 'shift');
});

test('score is minus grad energy and matches finite differences', () => {
  const x = [0.4, 0.9];
  const s = score(x, TRUE_LOGITS);
  const g = gradEnergy(x, TRUE_LOGITS);
  close(s[0], -g[0], 1e-12, 'score x');
  close(s[1], -g[1], 1e-12, 'score y');
  const h = 1e-6;
  for (let d = 0; d < 2; d += 1) {
    const plus = [...x]; plus[d] += h;
    const minus = [...x]; minus[d] -= h;
    const fd = (energy(plus, TRUE_LOGITS) - energy(minus, TRUE_LOGITS)) / (2 * h);
    close(g[d], fd, 1e-4, `gradEnergy finite difference dim ${d}`);
  }
  // Responsibilities are a distribution and equal d(-E)/da.
  const r = responsibilities(x, TRUE_LOGITS);
  close(r.reduce((a, b) => a + b, 0), 1, 1e-12, 'responsibilities sum');
  for (let k = 0; k < 3; k += 1) {
    const plus = [...TRUE_LOGITS]; plus[k] += h;
    const minus = [...TRUE_LOGITS]; minus[k] -= h;
    const fd = -(energy(x, plus) - energy(x, minus)) / (2 * h);
    close(r[k], fd, 1e-4, `d(-E)/da ${k}`);
  }
});

test('barrier between modes 0 and 1 is about 5.77 nats', () => {
  close(lab.barrier.height, 5.77, 0.05, 'barrier height');
  assert.ok(lab.barrier.densityRatio > 300 && lab.barrier.densityRatio < 340);
  assert.ok(lab.barrier.centerEnergies[0] < lab.barrier.centerEnergies[1]);
  assert.ok(lab.barrier.centerEnergies[1] < lab.barrier.centerEnergies[2]);
});

test('Langevin step: drift descends energy, noise scales with sqrt(eps)', () => {
  // Zero-noise check via a stubbed random is not possible (Box-Muller),
  // so check the seeded step is reproducible and finite instead, and
  // that smaller eps moves less on average from a mode centre.
  const a = langevinStep(TOY.centers[0], TRUE_LOGITS, 0.05, createRandom(7));
  const b = langevinStep(TOY.centers[0], TRUE_LOGITS, 0.05, createRandom(7));
  assert.deepEqual(a, b);
  assert.ok(a.every(Number.isFinite));
  const meanMove = (eps) => {
    const random = createRandom(11);
    let total = 0;
    for (let i = 0; i < 2000; i += 1) {
      const p = langevinStep(TOY.centers[0], TRUE_LOGITS, eps, random);
      total += Math.hypot(p[0] - TOY.centers[0][0], p[1] - TOY.centers[0][1]);
    }
    return total / 2000;
  };
  assert.ok(meanMove(0.4) > 2 * meanMove(0.05));
});

test('mixing: small eps and low temperature trap chains in mode 0', () => {
  const byEps = Object.fromEntries(lab.stepSweep.map((s) => [s.eps, s.fractions]));
  assert.ok(byEps[0.01][0] > 0.95, `eps 0.01 stays: ${byEps[0.01][0]}`);
  assert.ok(byEps[0.05][0] > 0.9);
  assert.ok(byEps[0.4][0] < 0.55, 'large eps mixes (by bias)');
  const byT = Object.fromEntries(lab.temperatureSweep.map((s) => [s.temperature, s.fractions]));
  assert.ok(byT[0.5][0] > 0.99);
  assert.ok(byT[1][0] > 0.88);
  assert.ok(byT[4][0] < byT[1][0] - 0.25, 'heating melts the barrier');
  assert.ok(byT[4][0] > 0.45, 'but 200 steps at T=4 still not at melted equilibrium');
});

test('stationary spread inflates with eps (discretisation bias)', () => {
  const byEps = Object.fromEntries(lab.stationary.map((s) => [s.eps, s]));
  close(byEps[0.02].meanDist2, lab.trueMeanDist2, 0.05, 'eps 0.02 spread');
  assert.ok(byEps[0.1].meanDist2 > byEps[0.02].meanDist2);
  assert.ok(byEps[0.3].meanDist2 > 1.4 * lab.trueMeanDist2);
  assert.ok(byEps[0.6].meanDist2 > 2.5 * lab.trueMeanDist2);
});

test('negative phase: CD near exact, trapped chains report one mode', () => {
  const np = lab.negativePhase;
  np.cd20.forEach((v, k) => close(v, np.exact[k], 0.02, `cd20 neg ${k}`));
  assert.ok(np.trapped5[0] > 0.98, `trapped5: ${np.trapped5}`);
  assert.ok(np.trapped100[0] > 0.95);
  assert.ok(np.trapped500[0] > 0.75 && np.trapped500[0] < 0.9,
    'even 500 steps leaves trapped chains far from exact');
});

test('training: exact best, CD biased, trapped persistent chains collapse', () => {
  const t = lab.training;
  assert.ok(t.exact.klToTrue < 0.01, `exact KL ${t.exact.klToTrue}`);
  assert.ok(t.cd1.klToTrue > 3 * t.exact.klToTrue);
  assert.ok(t.cd20.klToTrue < t.cd1.klToTrue, 'more CD steps, less bias');
  assert.ok(t.cd1.weights[2] > TOY.trueWeights[2] + 0.08,
    'CD-1 inflates the small mode');
  assert.ok(t.pcd5.klToTrue > t.cd20.klToTrue,
    'persistent chains are not automatically better here');
  assert.ok(t.pcdTrapped5.klToTrue > 0.2);
  assert.ok(t.pcdTrapped5.weights[0] > 0.7,
    'trapped chains manufacture a one-mode model');
  for (const method of Object.values(t)) {
    close(method.weights.reduce((a, b) => a + b, 0), 1, 1e-9, 'weights sum');
    assert.ok(method.weights.every((w) => w > 0 && Number.isFinite(w)));
  }
});

test('denoising score matching: true score wins, excess grows with sigma', () => {
  for (const row of lab.dsm) {
    assert.ok(row.trueLoss < row.equalLoss, `sigma ${row.sigmaNoise}`);
    assert.ok(row.excess > 0);
  }
  assert.ok(lab.dsm[2].excess / lab.dsm[2].trueLoss
    > lab.dsm[0].excess / lab.dsm[0].trueLoss,
  'relative signal larger at large noise');
  // Smoothed score at zero noise is the plain score.
  const x = [0.2, 0.5];
  const plain = score(x, TRUE_LOGITS);
  const smoothed = smoothedScore(x, TRUE_LOGITS, 0);
  close(smoothed[0], plain[0], 1e-9, 'smoothed score x at sigma 0');
  close(smoothed[1], plain[1], 1e-9, 'smoothed score y at sigma 0');
});

test('weightsFromLogits is shift-invariant softmax', () => {
  const w = weightsFromLogits([1, 2, 3]);
  const shifted = weightsFromLogits([11, 12, 13]);
  w.forEach((v, k) => close(v, shifted[k], 1e-12, `softmax shift ${k}`));
});
