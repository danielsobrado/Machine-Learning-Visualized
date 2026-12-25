import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import {
  aggregateStats,
  blurTradeoff,
  elboFor,
  evaluateVae,
  gradientEstimators,
  inferenceGap,
  initParams,
  iwaeBound,
  klPerDim,
  makeData,
  modelLogLik,
  objectiveAndGradient,
  planLatent,
  trainVae,
} from './vaeModel.js';

const data = makeData();
const trained = trainVae({ data, beta: 1, sigmaX: 0.5, latentDim: 4 });
const metrics = evaluateVae(trained.params, data, data.test, { sigmaX: 0.5 });

function momentsOf(points) {
  const mean = Array(6).fill(0);
  points.forEach(({ x }) => x.forEach((v, i) => { mean[i] += v / points.length; }));
  const second = Array.from({ length: 6 }, () => Array(6).fill(0));
  points.forEach(({ x }) => {
    for (let i = 0; i < 6; i += 1) {
      for (let j = 0; j < 6; j += 1) second[i][j] += (x[i] * x[j]) / points.length;
    }
  });
  return { mean, second };
}

test('ELBO identity: log p(x) = ELBO + KL(q || true posterior), exactly', () => {
  for (const beta of [0, 1, 4]) {
    const { params } = trainVae({ data, beta, sigmaX: 0.5, latentDim: 4 });
    data.test.slice(0, 25).forEach(({ x }) => {
      const elbo = elboFor(params, x, { sigmaX: 0.5 }).elbo;
      const logLik = modelLogLik(params, x, { sigmaX: 0.5 });
      const gap = inferenceGap(params, x, { sigmaX: 0.5 });
      assert.ok(gap >= -1e-9, `gap ${gap}`);
      assert.ok(Math.abs(logLik - elbo - gap) < 1e-9,
        `beta ${beta}: ${logLik} vs ${elbo} + ${gap}`);
    });
  }
});

test('analytic objective gradient matches finite differences', () => {
  const mom = momentsOf(data.train);
  const params = initParams(4, 5);
  const { objective, grad } = objectiveAndGradient(params, mom, { beta: 0.7, sigmaX: 0.5 });
  // Objective equals the per-example average up to the stated constant.
  let direct = 0;
  data.train.forEach(({ x }) => {
    const e = elboFor(params, x, { sigmaX: 0.5 });
    direct += (e.recon - 0.7 * e.kl) / data.train.length;
  });
  const constant = -(6 / 2) * Math.log(2 * Math.PI * 0.25);
  assert.ok(Math.abs(objective - (direct - constant)) < 1e-9);
  const eps = 1e-6;
  const check = (get, set, analytic) => {
    const plus = structuredClone(params);
    set(plus, get(plus) + eps);
    const minus = structuredClone(params);
    set(minus, get(minus) - eps);
    const numeric = (objectiveAndGradient(plus, mom, { beta: 0.7, sigmaX: 0.5 }).objective
      - objectiveAndGradient(minus, mom, { beta: 0.7, sigmaX: 0.5 }).objective) / (2 * eps);
    assert.ok(Math.abs(numeric - analytic) < 1e-5, `${numeric} vs ${analytic}`);
  };
  check((p) => p.A[1][2], (p, v) => { p.A[1][2] = v; }, grad.A[1][2]);
  check((p) => p.W[3][1], (p, v) => { p.W[3][1] = v; }, grad.W[3][1]);
  check((p) => p.c[2], (p, v) => { p.c[2] = v; }, grad.c[2]);
  check((p) => p.b[4], (p, v) => { p.b[4] = v; }, grad.b[4]);
  check((p) => p.logS[1], (p, v) => { p.logS[1] = v; }, grad.logS[1]);
});

test('KL per dimension is zero only at the prior', () => {
  const params = initParams(4, 5);
  params.A = params.A.map((row) => row.map(() => 0));
  params.c = params.c.map(() => 0);
  params.logS = params.logS.map(() => 0);
  klPerDim(params, data.test[0].x).forEach((value) => assert.equal(value, 0));
  params.c[0] = 1;
  assert.ok(Math.abs(klPerDim(params, data.test[0].x)[0] - 0.5) < 1e-12);
});

test('beta sweep: rate falls, exactly two units active at beta = 1, collapse at large sigma', () => {
  const sweep = [0, 0.5, 1, 2, 4, 8].map((beta) => {
    const run = trainVae({ data, beta, sigmaX: 0.5, latentDim: 4 });
    return { beta, ...evaluateVae(run.params, data, data.test, { sigmaX: 0.5 }) };
  });
  for (let i = 1; i < sweep.length; i += 1) {
    assert.ok(sweep[i].rate < sweep[i - 1].rate,
      `rate ${sweep[i - 1].rate} -> ${sweep[i].rate}`);
    assert.ok(sweep[i].reconMse >= sweep[i - 1].reconMse - 1e-9);
  }
  const atOne = sweep.find((row) => row.beta === 1);
  assert.equal(atOne.activeUnits, 2);
  assert.ok(atOne.gap < 0.01, `gap at beta=1: ${atOne.gap}`);
  assert.ok(sweep[0].rate > 10, `beta=0 rate ${sweep[0].rate}`);
  assert.ok(sweep[0].logLik < atOne.logLik, 'free rate hurts held-out likelihood');
  const collapsed = trainVae({ data, beta: 1, sigmaX: 2, latentDim: 4 });
  const collapsedMetrics = evaluateVae(collapsed.params, data, data.test, { sigmaX: 2 });
  assert.equal(collapsedMetrics.activeUnits, 0);
  assert.ok(collapsedMetrics.rate < 0.01);
});

test('decoder noise is a hidden beta', () => {
  const smallSigma = trainVae({ data, beta: 1, sigmaX: 0.25, latentDim: 4 });
  const smallBeta = trainVae({ data, beta: 0.25, sigmaX: 0.5, latentDim: 4 });
  const a = evaluateVae(smallSigma.params, data, data.test, { sigmaX: 0.25 });
  const b = evaluateVae(smallBeta.params, data, data.test, { sigmaX: 0.5 });
  assert.ok(Math.abs(a.rate - b.rate) < 0.05, `${a.rate} vs ${b.rate}`);
});

test('prior holes: prior draws decode implausibly far more than aggregate draws', () => {
  const agg = aggregateStats(trained.params, data, data.test.slice(0, 256));
  assert.ok(agg.priorHoleShare > 0.35, `prior holes ${agg.priorHoleShare}`);
  assert.ok(agg.aggHoleShare < 0.2, `aggregate holes ${agg.aggHoleShare}`);
  assert.ok(agg.aggKl > 0.3 && agg.aggKl < metrics.rate,
    `aggKl ${agg.aggKl} vs rate ${metrics.rate}`);
  const free = trainVae({ data, beta: 0, sigmaX: 0.5, latentDim: 2 });
  const freeAgg = aggregateStats(free.params, data, data.test.slice(0, 256));
  assert.ok(freeAgg.priorHoleShare > agg.priorHoleShare,
    'beta = 0 breaks prior sampling further');
});

test('reparameterisation gradient is far less noisy than score function', () => {
  const est = gradientEstimators(initParams(4, 5), data.test[0].x, { sigmaX: 0.5 });
  assert.ok(Math.abs(est.reparam.bias) < 0.05, `reparam bias ${est.reparam.bias}`);
  assert.ok(Math.abs(est.score.bias) < 0.05, `score bias ${est.score.bias}`);
  assert.ok(est.score.std > 3 * est.reparam.std,
    `${est.score.std} vs ${est.reparam.std}`);
});

test('IWAE bound climbs from ELBO toward exact log-likelihood', () => {
  const run = trainVae({ data, beta: 4, sigmaX: 0.5, latentDim: 4 });
  const subset = data.test.slice(0, 64);
  const exact = evaluateVae(run.params, data, subset, { sigmaX: 0.5 });
  const bounds = [1, 5, 50, 500].map((K) => iwaeBound(run.params, subset, { K, reps: 8 }));
  assert.ok(Math.abs(bounds[0] - exact.elbo) < 0.15, `K=1 ${bounds[0]} vs ${exact.elbo}`);
  for (let i = 1; i < bounds.length; i += 1) {
    assert.ok(bounds[i] >= bounds[i - 1] - 0.02, `bound fell: ${bounds}`);
  }
  assert.ok(bounds[3] > exact.elbo + 0.8 * (exact.logLik - exact.elbo),
    `K=500 ${bounds[3]} vs logLik ${exact.logLik}`);
  assert.ok(bounds[3] < exact.logLik + 0.05);
});

test('blur tradeoff is exact', () => {
  const blur = blurTradeoff(2);
  assert.equal(blur.meanMse, 4);
  assert.equal(blur.sampledMse, 8);
  assert.equal(blur.meanVariance, 0);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(
    new URL('../../config/showpieces.yaml', import.meta.url), 'utf8',
  ));
  const controls = Object.fromEntries(
    yaml.vae.controls.map((control) => [control.id, control.value]),
  );
  const plan = planLatent({ beta: controls.beta, sigmaX: controls.sigmaX });
  assert.ok(plan.metrics.gap < 0.01, `gap ${plan.metrics.gap}`);
  assert.ok(plan.agg.priorHoleShare > 0.35, `holes ${plan.agg.priorHoleShare}`);
  assert.ok(plan.agg.priorHoleShare > 3 * plan.agg.aggHoleShare);
  assert.ok(plan.metrics.rate > 1.5 && plan.metrics.rate < 3.5);
  const holeFlags = plan.prior.filter((point) => point.hole).length / plan.prior.length;
  assert.ok(holeFlags > 0.3, `flagged holes ${holeFlags}`);
  const free = planLatent({ beta: 0, sigmaX: controls.sigmaX });
  assert.ok(free.agg.priorHoleShare > plan.agg.priorHoleShare);
  assert.ok(free.metrics.rate > 3 * plan.metrics.rate);
});
