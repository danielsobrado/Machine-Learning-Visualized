import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOY, adapt, basis, buildMetaLab, createRandom, gradient, hessian,
  innerStep, metaGradient, metricGradient, nearestPrototype, predict,
  prototypes, reptileUpdate, sampleEpisode, sampleTask, trueTheta,
  weightedDistance,
} from './metaLearningModel.js';

const lab = buildMetaLab();
const close = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

test('basis spans the task family exactly', () => {
  for (const [amplitude, phase] of [[2, 0.7], [5, Math.PI], [0.1, 0]]) {
    const theta = trueTheta(amplitude, phase);
    for (const x of [-5, -1.3, 0, 2.9, 5]) {
      assert.ok(close(predict(theta, x), amplitude * Math.sin(x + phase), 1e-12));
    }
  }
  assert.equal(basis(0).length, 6);
});

test('inner step is exactly theta - alpha * support gradient', () => {
  const rng = createRandom(7);
  const task = sampleTask(rng);
  const theta = [0.3, -0.2, 0.1, 0, 0.05, -0.1];
  const stepped = innerStep(theta, task.support, 0.25);
  const grad = gradient(theta, task.support);
  stepped.forEach((v, j) => assert.ok(close(v, theta[j] - 0.25 * grad[j], 1e-12)));
  // Zero inner rate and zero steps are identities.
  assert.deepEqual(innerStep(theta, task.support, 0), theta);
  assert.deepEqual(adapt(theta, task.support, 0), theta);
});

test('gradient and Hessian match finite differences', () => {
  const rng = createRandom(11);
  const task = sampleTask(rng);
  const theta = [0.4, 1.1, -0.2, 0.3, 0, 0.2];
  const loss = (t) => task.support.reduce(
    (sum, p) => sum + (predict(t, p.x) - p.y) ** 2, 0,
  ) / task.support.length;
  const grad = gradient(theta, task.support);
  const hess = hessian(task.support);
  for (let j = 0; j < 6; j += 1) {
    const eps = 1e-6;
    const plus = theta.map((t, k) => t + (k === j ? eps : 0));
    const minus = theta.map((t, k) => t - (k === j ? eps : 0));
    assert.ok(close(grad[j], (loss(plus) - loss(minus)) / (2 * eps), 1e-6));
    const gradPlus = gradient(plus, task.support);
    const gradMinus = gradient(minus, task.support);
    for (let i = 0; i < 6; i += 1) {
      assert.ok(close(hess[i][j], (gradPlus[i] - gradMinus[i]) / (2 * eps), 1e-5));
    }
  }
});

test('exact MAML meta-gradient matches finite differences through the inner step', () => {
  const rng = createRandom(13);
  const task = sampleTask(rng);
  const theta = [0.1, 1.4, 0, 0, 0, 0];
  const queryLoss = (t) => {
    const adapted = adapt(t, task.support, 1);
    return task.query.reduce(
      (sum, p) => sum + (predict(adapted, p.x) - p.y) ** 2, 0,
    ) / task.query.length;
  };
  const exact = metaGradient(theta, task, { secondOrder: true });
  for (let j = 0; j < 6; j += 1) {
    const eps = 1e-6;
    const plus = theta.map((t, k) => t + (k === j ? eps : 0));
    const minus = theta.map((t, k) => t - (k === j ? eps : 0));
    assert.ok(close(exact[j], (queryLoss(plus) - queryLoss(minus)) / (2 * eps), 1e-5));
  }
  // FOMAML drops the Jacobian: it is the query gradient at the adapted
  // point, and it genuinely differs from the exact gradient here.
  const approx = metaGradient(theta, task, { secondOrder: false });
  const adapted = adapt(theta, task.support, 1);
  assert.deepEqual(approx, gradient(adapted, task.query));
  const diff = Math.sqrt(exact.reduce((s, g, j) => s + (g - approx[j]) ** 2, 0));
  assert.ok(diff > 0.01);
});

test('reptile moves toward the adapted parameters and nowhere else', () => {
  const rng = createRandom(17);
  const task = sampleTask(rng);
  const theta = new Array(6).fill(0);
  const moved = reptileUpdate(theta, task, { beta: 1 });
  assert.deepEqual(moved, adapt(theta, task.support, 1));
  assert.deepEqual(reptileUpdate(theta, task, { beta: 0 }), theta);
});

test('scalar-rate methods land on the pooled mean; learned rates are the win', () => {
  const { methods } = lab;
  // Headline measured finding at shipped settings: MAML, FOMAML,
  // Reptile and pooled joint training agree to within noise after
  // 5 inner steps, all beating the zero init.
  for (const name of ['pooled', 'maml', 'fomaml', 'reptile']) {
    assert.ok(Math.abs(methods[name].heldOut[5].trueMse - methods.pooled.heldOut[5].trueMse) < 0.01);
    assert.ok(methods[name].heldOut[5].trueMse < methods.zero.heldOut[5].trueMse);
  }
  // Per-coordinate inner rates: large on sin/cos, near zero elsewhere,
  // and an order-of-magnitude better adapted error.
  const { rates } = methods.mamlRates;
  assert.ok(rates[0] > 0.7 && rates[1] > 0.7);
  assert.ok(rates.slice(2).every((r) => r < 0.05));
  assert.ok(methods.mamlRates.heldOut[1].trueMse < methods.maml.heldOut[5].trueMse);
  assert.ok(methods.mamlRates.heldOut[5].trueMse < 0.05);
});

test('task shift is negative transfer for inits, but learned rates recover', () => {
  const { methods } = lab;
  // Phase shifted to [pi, 2pi]: every meta-trained init starts far
  // worse than zero and scalar-rate adaptation never catches up.
  assert.ok(methods.maml.shifted[0].trueMse > methods.zero.shifted[0].trueMse + 2);
  assert.ok(methods.maml.shifted[5].trueMse > methods.zero.shifted[5].trueMse);
  assert.ok(methods.pooled.shifted[5].trueMse > methods.zero.shifted[5].trueMse);
  // The learned per-coordinate rates transfer even though the init
  // does not: after 5 steps the shifted error is back near in-distribution.
  assert.ok(methods.mamlRates.shifted[5].trueMse < 0.05);
});

test('support/query leakage inflates the reported number', () => {
  const { leakage, proto } = lab;
  assert.ok(leakage.leakedQuery < leakage.honestQuery / 2);
  // Regression leakage also sees more data, so its true error improves
  // too: the defect is the invalid estimate, not a worse model.
  assert.ok(leakage.leakedTrue < leakage.honestTrue);
  // Classification leakage is the dramatic one at 1 shot.
  assert.ok(proto[1].leaked > proto[1].proto + 0.3);
  assert.ok(proto[5].leaked > proto[5].proto);
});

test('prototypes: 1-shot identity equals 1-NN, learned metric suppresses nuisance', () => {
  const { proto } = lab;
  assert.ok(close(proto[1].proto, proto[1].oneNn, 1e-12));
  assert.ok(proto[5].proto > proto[5].oneNn);
  assert.ok(proto[1].learned > proto[1].proto + 0.3);
  assert.ok(proto[5].learned > 0.95);
  assert.ok(proto.shifted.learned > proto.shifted.proto + 0.25);
  const weights = proto.metricWeights;
  assert.ok(weights[0] > 1 && weights[1] > 1);
  assert.ok(weights.slice(2).every((w) => w < 0.1));
});

test('prototype classification and metric gradient identities', () => {
  const rng = createRandom(19);
  const episode = sampleEpisode(rng, { shots: 5 });
  const protos = prototypes(episode.support);
  assert.equal(protos.length, TOY.ways);
  // A prototype classifies as itself under any positive weights.
  protos.forEach((proto, c) => {
    assert.equal(nearestPrototype(proto, protos), c);
    assert.equal(weightedDistance(proto, proto), 0);
  });
  // Empty class has no prototype and is never predicted.
  const partial = prototypes(episode.support.filter((s) => s.label !== 2));
  assert.equal(partial[2], null);
  assert.notEqual(nearestPrototype(episode.query[0].point, partial), 2);
  // Metric gradient matches finite differences of episodic cross-entropy.
  const weights = [1.2, 0.8, 0.5, 0.4, 0.3, 0.2];
  const loss = (w) => {
    let total = 0;
    for (const q of episode.query) {
      const logits = protos.map((proto) => -weightedDistance(q.point, proto, w));
      const max = Math.max(...logits);
      const logSumExp = max + Math.log(logits.reduce((s, l) => s + Math.exp(l - max), 0));
      total += logSumExp - logits[q.label];
    }
    return total / episode.query.length;
  };
  const grad = metricGradient(weights, [episode]);
  for (let d = 0; d < weights.length; d += 1) {
    const eps = 1e-6;
    const plus = weights.map((w, k) => w + (k === d ? eps : 0));
    const minus = weights.map((w, k) => w - (k === d ? eps : 0));
    assert.ok(close(grad[d], (loss(plus) - loss(minus)) / (2 * eps), 1e-5));
  }
});

test('oracle adaptation fits support noise and worsens true error', () => {
  assert.ok(lab.oracle[0].trueMse < 1e-9);
  assert.ok(lab.oracle[5].trueMse > lab.oracle[0].trueMse);
  assert.ok(lab.oracle[0].queryMse < lab.methods.mamlRates.heldOut[5].queryMse);
});

test('FOMAML gradient gap is real but outcome-neutral here', () => {
  assert.ok(lab.gradientGap.relDiff > 0.15);
  assert.ok(lab.gradientGap.cosine > 0.95);
  assert.ok(Math.abs(
    lab.methods.maml.heldOut[5].trueMse - lab.methods.fomaml.heldOut[5].trueMse,
  ) < 0.01);
});
