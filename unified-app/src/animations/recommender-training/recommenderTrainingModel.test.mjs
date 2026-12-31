import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PLANTED, buildRecommenderLab, coldStartStudy, evaluateScores, generateWorld,
  implicitObjective, regressionSlope, trainALS, trainInBatch, trainLogisticMF,
  trainSGDImplicit,
} from './recommenderTrainingModel.js';

test('planted world: popularity moves exposure, not preference', () => {
  const world = generateWorld({});
  assert.equal(world.users, PLANTED.users);
  assert.ok(world.positives.length > 400);
  // Exposure propensity is monotone in planted popularity.
  const sorted = world.popularity.map((z, i) => [z, world.exposurePropensity[i]])
    .sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < sorted.length; i += 1) {
    assert.ok(sorted[i][1] >= sorted[i - 1][1]);
  }
  // At alpha 0 every item has the same exposure propensity.
  const flat = generateWorld({ exposureAlpha: 0 });
  assert.ok(flat.exposurePropensity.every((p) => Math.abs(p - PLANTED.baseExposure) < 1e-12));
  // Alpha sweep is paired: same latent factors and popularity.
  assert.deepEqual(flat.trueUser, world.trueUser);
  assert.deepEqual(flat.popularity, world.popularity);
  // Truth ranks itself perfectly; popularity alone does not.
  assert.ok(Math.abs(evaluateScores(world.trueScore, world).ndcg - 1) < 1e-9);
  const popOnly = evaluateScores(world.trueUser.map(() => world.popularity), world);
  assert.ok(popOnly.ndcg < 0.6, `popularity-only ndcg ${popOnly.ndcg}`);
  assert.ok(popOnly.popularShare > 0.9);
});

test('exposure bias: unobserved-as-negative learns popularity, exposed-only does not', () => {
  const lab = buildRecommenderLab({});
  assert.ok(lab.exposed.ndcg > lab.unobserved.ndcg + 0.05,
    `exposed ${lab.exposed.ndcg} unobserved ${lab.unobserved.ndcg}`);
  assert.ok(lab.unobserved.popularShare > 0.55);
  assert.ok(lab.exposed.popularShare < 0.3);
  assert.ok(lab.unobserved.popularitySlope > 1);
  assert.ok(Math.abs(lab.exposed.popularitySlope) < 0.2);
  // Popularity-sampled negatives sit between the two on both measures.
  assert.ok(lab.popularityNeg.ndcg > lab.unobserved.ndcg + 0.03);
  assert.ok(lab.popularityNeg.popularShare < lab.unobserved.popularShare - 0.15);
  assert.ok(lab.popularityNeg.popularShare > lab.exposed.popularShare + 0.1);
  // Stronger exposure bias monotonically degrades the naive trainer.
  const sweep = lab.exposureSweep;
  for (let i = 1; i < sweep.length; i += 1) {
    assert.ok(sweep[i].ndcg < sweep[i - 1].ndcg, `sweep ${i}`);
    assert.ok(sweep[i].popularShare > sweep[i - 1].popularShare, `sweep share ${i}`);
  }
});

test('in-batch logQ correction recovers the logged distribution, exposure included', () => {
  const lab = buildRecommenderLab({ replicates: 4 });
  // Corrected item bias tracks log q with slope near the theoretical 1;
  // uncorrected bias is nearly flat in log q because popular items are
  // pushed down as negatives as often as they are pulled up as positives.
  assert.ok(lab.inBatchLogQ.biasLogQSlope > 0.6, `logQ slope ${lab.inBatchLogQ.biasLogQSlope}`);
  assert.ok(lab.inBatchRaw.biasLogQSlope < 0.3, `raw slope ${lab.inBatchRaw.biasLogQSlope}`);
  // Because the logged positives are exposure-biased, recovering them
  // ranks planted preference worse than the accidentally-debiasing raw loss.
  assert.ok(lab.inBatchRaw.ndcg > lab.inBatchLogQ.ndcg + 0.01);
  assert.ok(lab.inBatchLogQ.popularShare > lab.inBatchRaw.popularShare + 0.15);
});

test('ALS and SGD optimise the same implicit objective, ALS further per pass', () => {
  const world = generateWorld({});
  const als = trainALS(world, {});
  const sgd = trainSGDImplicit(world, { epochs: als.sweeps * 2 });
  // ALS objective decreases every sweep (exact coordinate minimisation).
  for (let i = 1; i < als.objectives.length; i += 1) {
    assert.ok(als.objectives[i] < als.objectives[i - 1], `sweep ${i}`);
  }
  assert.ok(als.objectives[als.objectives.length - 1]
    < sgd.objectives[sgd.objectives.length - 1]);
  assert.ok(Math.abs(
    implicitObjective(als, world) - als.objectives[als.objectives.length - 1],
  ) < 1e-6);
});

test('cold start: no history is popularity ranking, history personalises', () => {
  const world = generateWorld({});
  const model = trainLogisticMF(world, { negatives: 'exposed' });
  const cold = coldStartStudy(world, model, {});
  assert.equal(cold[0].k, 0);
  assert.ok(Math.abs(cold[0].foldIn - cold[0].meanPool) < 1e-12);
  const at5 = cold.find((row) => row.k === 5);
  assert.ok(at5.meanPool > cold[0].meanPool + 0.02, `meanPool ${at5.meanPool} vs ${cold[0].meanPool}`);
  assert.ok(at5.foldIn > cold[0].foldIn);
});

test('trainers are seeded and paired: same seed, same result', () => {
  const world = generateWorld({});
  const a = trainLogisticMF(world, { negatives: 'unobserved' });
  const b = trainLogisticMF(world, { negatives: 'unobserved' });
  assert.deepEqual(a.itemBias, b.itemBias);
  assert.equal(a.updates, b.updates);
  const raw = trainInBatch(world, { correction: false });
  assert.ok(Math.abs(regressionSlope(raw.logQ, raw.logQ) - 1) < 1e-9);
});
