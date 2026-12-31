import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aggregateUpdates, buildFederatedLab, clipUpdate, distance, globalLoss,
  globalOptimum, illustrativeEpsilon, localTrain, makeClients, runFedAvg,
} from './federatedModel.js';

const clients = makeClients({ heterogeneity: 1 });
const optimum = globalOptimum(clients);

test('planted optimum is exact: gradient of the global loss vanishes there', () => {
  const total = clients.reduce((s, c) => s + c.samples, 0);
  const grad = [0, 1].map((d) => clients.reduce(
    (s, c) => s + (c.samples / total) * c.curvature * (optimum[d] - c.centre[d]), 0,
  ));
  assert.ok(Math.hypot(...grad) < 1e-12, `grad ${grad}`);
  assert.ok(globalLoss(clients, optimum) < globalLoss(clients, [0.5, -0.5]));
  assert.ok(Math.abs(optimum[0] - 0.0004) < 0.001 && Math.abs(optimum[1] - 0.0218) < 0.001);
});

test('IID clients agree: drift is zero and more local epochs only help', () => {
  const iid = makeClients({ heterogeneity: 0 });
  assert.ok(iid.every((c) => distance(c.centre, [0, 0]) === 0));
  const few = runFedAvg(iid, { epochs: 1, rounds: 10 });
  const many = runFedAvg(iid, { epochs: 20, rounds: 10 });
  assert.ok(many.finalDist < few.finalDist);
  assert.ok(many.finalDist < 1e-6, `dist ${many.finalDist}`);
  assert.ok(many.drift < 1e-9, `drift ${many.drift}`);
});

test('non-IID failure mode: more local epochs converge to a worse fixed point', () => {
  const lab = buildFederatedLab({});
  const byEpochs = Object.fromEntries(lab.epochSweep.map((r) => [r.epochs, r]));
  // E=1 is plain gradient descent on the global objective: exact.
  assert.ok(byEpochs[1].finalDist < 1e-6, `E1 ${byEpochs[1].finalDist}`);
  assert.ok(byEpochs[5].finalDist > 0.04, `E5 ${byEpochs[5].finalDist}`);
  assert.ok(byEpochs[20].finalDist > 0.09, `E20 ${byEpochs[20].finalDist}`);
  assert.ok(byEpochs[20].finalDist > byEpochs[5].finalDist);
  // Drift grows with epochs, and early rounds still favour many epochs:
  // communication saved, bias bought.
  assert.ok(byEpochs[20].drift > 2 * byEpochs[1].drift);
  assert.ok(byEpochs[5].distAtRound5 < byEpochs[1].distAtRound5);
});

test('sample weighting defines the objective; uniform weighting optimises another one', () => {
  const sample = runFedAvg(clients, { epochs: 1, rounds: 80, weighting: 'sample' });
  const uniform = runFedAvg(clients, { epochs: 1, rounds: 80, weighting: 'uniform' });
  assert.ok(sample.finalDist < 1e-6, `sample ${sample.finalDist}`);
  assert.ok(uniform.finalDist > 0.03, `uniform ${uniform.finalDist}`);
});

test('partial participation leaves a sampling noise floor under non-IID data', () => {
  const full = runFedAvg(clients, { epochs: 2, rounds: 40, participation: 1 });
  const half = runFedAvg(clients, { epochs: 2, rounds: 40, participation: 0.5 });
  const quarter = runFedAvg(clients, { epochs: 2, rounds: 40, participation: 0.25 });
  assert.ok(half.meanTailDist > 5 * full.meanTailDist, `half ${half.meanTailDist}`);
  assert.ok(quarter.meanTailDist > half.meanTailDist, `quarter ${quarter.meanTailDist}`);
  // Seeded: identical rerun, bit for bit.
  const again = runFedAvg(clients, { epochs: 2, rounds: 40, participation: 0.25 });
  assert.deepEqual(again.w, quarter.w);
});

test('DP clipping plus noise: U-shaped utility in clip, floor grows with noise', () => {
  const lab = buildFederatedLab({});
  const byClip = Object.fromEntries(lab.dpSweep.map((r) => [r.clip, r]));
  assert.ok(byClip[0.25].meanTailDist < byClip[0.1].meanTailDist);
  assert.ok(byClip[0.25].meanTailDist < byClip[2].meanTailDist);
  // Clipping alone already biases: honest updates here have norm near 1.
  const clipOnly = Object.fromEntries(lab.clipOnly.map((r) => [r.clip, r]));
  assert.ok(clipOnly[0.1].finalDist > 0.15, `clip0.1 ${clipOnly[0.1].finalDist}`);
  const byNoise = Object.fromEntries(lab.noiseSweep.map((r) => [r.noiseMultiplier, r]));
  assert.ok(byNoise[4].meanTailDist > byNoise[1].meanTailDist);
  assert.ok(byNoise[4].epsilon < byNoise[1].epsilon);
  // The epsilon illustration is a ratio: clip cancels, multiplier decides.
  assert.ok(Math.abs(
    illustrativeEpsilon({ clip: 0.1, noiseMultiplier: 2, participants: 20 })
    - illustrativeEpsilon({ clip: 2, noiseMultiplier: 2, participants: 20 }),
  ) < 1e-12);
  assert.equal(illustrativeEpsilon({ clip: 1, noiseMultiplier: 0, participants: 20 }), Infinity);
});

test('Byzantine client breaks the mean without bound; median and trimmed mean are bounded', () => {
  const lab = buildFederatedLab({});
  const byScale = Object.fromEntries(lab.byzantineSweep.map((r) => [r.scale, r]));
  assert.ok(byScale[40].mean.finalDist > 1.5, `mean40 ${byScale[40].mean.finalDist}`);
  assert.ok(byScale[40].mean.finalDist > 3 * byScale[5].mean.finalDist);
  // Robust aggregators: identical result at scale 5 and 40, because the
  // attack magnitude never enters the surviving coordinates.
  assert.ok(Math.abs(byScale[40].median.finalDist - byScale[5].median.finalDist) < 1e-9);
  assert.ok(Math.abs(byScale[40].trimmed.finalDist - byScale[5].trimmed.finalDist) < 1e-9);
  assert.ok(byScale[40].trimmed.finalDist < 0.25, `trimmed ${byScale[40].trimmed.finalDist}`);
  // Robustness is not free: even with no attacker, median pays a bias price
  // under heterogeneity that the sample-weighted mean does not.
  assert.ok(byScale[0].median.finalDist > 3 * byScale[0].mean.finalDist);
});

test('local training and aggregation primitives match hand calculations', () => {
  const client = { centre: [1, 2], curvature: 1, samples: 10 };
  assert.deepEqual(localTrain(client, [0, 0], 1, 0.5), [0.5, 1]);
  assert.deepEqual(localTrain(client, [1, 2], 5, 0.5), [1, 2]);
  assert.deepEqual(
    aggregateUpdates([[1, 0], [3, 2]], [1, 3], 'mean'),
    [2.5, 1.5],
  );
  assert.deepEqual(
    aggregateUpdates([[0, 10], [1, 1], [2, 2], [100, 3], [3, 4]], [1, 1, 1, 1, 1], 'median'),
    [2, 3],
  );
  assert.deepEqual(clipUpdate([3, 4], 2.5), [1.5, 2]);
  assert.deepEqual(clipUpdate([0.3, 0.4], 2.5), [0.3, 0.4]);
});
