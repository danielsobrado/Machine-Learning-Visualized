import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOY, buildSaeLab, coherenceStats, decode, encode, evaluateSae,
  initSae, l1ShrunkActivation, oracleTopKFvu, plantedFeatures, toyData, trainSae,
} from './saeModel.js';

test('planted features: unit, superposed, coherence capped', () => {
  const dirs = plantedFeatures();
  assert.equal(dirs.length, TOY.features);
  assert.ok(TOY.features > TOY.dims, 'superposition needs more features than dims');
  for (const f of dirs) {
    const n = Math.sqrt(f.reduce((s, x) => s + x * x, 0));
    assert.ok(Math.abs(n - 1) < 1e-12, `unit norm ${n}`);
  }
  const coherence = coherenceStats(dirs);
  assert.ok(coherence.max < TOY.maxCoherence, `max |cos| ${coherence.max}`);
  assert.ok(coherence.mean > 0.2 && coherence.mean < 0.4, `mean |cos| ${coherence.mean}`);
});

test('generated data matches the planted code exactly', () => {
  const { dirs, evaluation } = toyData();
  // Rebuild x from the true code for a few samples: x = sum a_i feat_i.
  for (const n of [0, 17, 1234]) {
    for (let k = 0; k < TOY.dims; k += 1) {
      let rebuilt = 0;
      for (let i = 0; i < TOY.features; i += 1) {
        rebuilt += evaluation.a[n * TOY.features + i] * dirs[i][k];
      }
      assert.ok(Math.abs(rebuilt - evaluation.x[n * TOY.dims + k]) < 1e-12);
    }
  }
  const trueL0 = evaluation.a.reduce((s, v) => s + (v > 0 ? 1 : 0), 0) / evaluation.count;
  assert.ok(trueL0 > 1.6 && trueL0 < 2.1, `true L0 ${trueL0}`);
});

test('encode/decode round trip and TopK exactness', () => {
  const sae = initSae(TOY.width);
  const { evaluation } = toyData();
  const dense = encode(sae, evaluation.x, 0, null);
  const top2 = encode(sae, evaluation.x, 0, 2);
  assert.ok(top2.indices.length <= 2);
  // TopK keeps the largest pre-activations.
  const kept = new Set(top2.indices);
  for (const j of dense.indices) {
    if (!kept.has(j)) {
      for (const t of top2.values) assert.ok(t >= dense.pre[j] - 1e-12);
    }
  }
  const xHat = decode(sae, dense);
  assert.equal(xHat.length, TOY.dims);
  assert.throws(() => encode(sae, evaluation.x, 0, 0), /topK/);
  assert.throws(() => encode(sae, evaluation.x, 0, TOY.width + 1), /topK/);
});

test('L1 shrinkage identity: f = max(a - lambda/2, 0)', () => {
  assert.equal(l1ShrunkActivation(1, 0.3), 0.85);
  assert.equal(l1ShrunkActivation(0.1, 0.3), 0);
  assert.equal(l1ShrunkActivation(2, 0), 2);
  assert.throws(() => l1ShrunkActivation(1, -0.1), /lambda/);
  // Verify against brute-force minimisation of (a - f)^2 + lambda f.
  for (const [a, lambda] of [[1.2, 0.4], [0.3, 1], [1.5, 0.1]]) {
    let bestF = 0; let bestLoss = Infinity;
    for (let f = 0; f <= 2; f += 0.001) {
      const loss = (a - f) ** 2 + lambda * f;
      if (loss < bestLoss) { bestLoss = loss; bestF = f; }
    }
    assert.ok(Math.abs(bestF - l1ShrunkActivation(a, lambda)) < 0.002,
      `a=${a} lambda=${lambda}: grid ${bestF} vs identity ${l1ShrunkActivation(a, lambda)}`);
  }
});

test('trainSae rejects ambiguous or invalid sparsity charges', () => {
  assert.throws(() => trainSae({}), /exactly one/);
  assert.throws(() => trainSae({ lambda: 0.1, topK: 2 }), /exactly one/);
  assert.throws(() => trainSae({ lambda: -1 }), /lambda/);
});

test('decoder columns stay unit-norm after training', () => {
  const { sae } = trainSae({ topK: 2 });
  for (let j = 0; j < sae.width; j += 1) {
    let s = 0;
    for (let k = 0; k < TOY.dims; k += 1) s += sae.wDec[j * TOY.dims + k] ** 2;
    assert.ok(Math.abs(Math.sqrt(s) - 1) < 1e-9, `column ${j} norm ${Math.sqrt(s)}`);
  }
});

test('width variants share initial dictionary prefix', () => {
  const narrow = initSae(12);
  const wide = initSae(72);
  for (let i = 0; i < narrow.wDec.length; i += 1) {
    assert.equal(narrow.wDec[i], wide.wDec[i]);
  }
});

test('oracle truncation FVU falls with k and bounds the story', () => {
  const k2 = oracleTopKFvu(2);
  const k3 = oracleTopKFvu(3);
  const k4 = oracleTopKFvu(4);
  assert.ok(k2 > k3 && k3 > k4, `${k2} ${k3} ${k4}`);
  assert.ok(k2 > 0.1 && k4 < 0.02, `k2 ${k2} k4 ${k4}`);
});

test('headline claims at shipped settings', () => {
  const lab = buildSaeLab();
  const [dense, , , l1Strong] = lab.l1;
  const [top2, top3] = lab.topK;
  const [narrow, , wide] = lab.widthTopK3;

  // Reconstruction is not recovery: dense FVU near zero, recovery poor.
  assert.ok(dense.metrics.fvu < 0.001, `dense FVU ${dense.metrics.fvu}`);
  assert.ok(dense.metrics.l0 > 15, `dense L0 ${dense.metrics.l0}`);
  assert.ok(dense.metrics.recoveryMean < 0.85, `dense recovery ${dense.metrics.recoveryMean}`);
  assert.ok(dense.metrics.recovered90 <= 2);

  // TopK k=2 recovers the planted dictionary at exact L0.
  assert.equal(top2.metrics.l0, 2);
  assert.ok(top2.metrics.recoveryMean > 0.92, `top2 recovery ${top2.metrics.recoveryMean}`);
  assert.ok(top2.metrics.recovered90 >= 14, `top2 recovered90 ${top2.metrics.recovered90}`);
  assert.ok(top2.metrics.fvu < lab.oracle.k2, 'TopK beats oracle truncation FVU');
  assert.ok(top2.metrics.recoveryMean > dense.metrics.recoveryMean + 0.1);

  // L1 shrinkage: strong lambda under-reports magnitudes.
  assert.ok(l1Strong.metrics.slopeMean < 0.55, `L1 slope ${l1Strong.metrics.slopeMean}`);
  assert.ok(top2.metrics.slopeMean > 0.75, `TopK slope ${top2.metrics.slopeMean}`);
  assert.ok(l1Strong.metrics.fvu > 3 * top3.metrics.fvu);

  // Dead latents under TopK, worse at width 72.
  assert.ok(top3.metrics.dead >= 1, `top3 dead ${top3.metrics.dead}`);
  assert.ok(wide.metrics.deadShare > 0.15, `wide dead share ${wide.metrics.deadShare}`);

  // Absorption narrow, splitting wide.
  assert.ok(narrow.metrics.sharedBest >= 5, `narrow shared ${narrow.metrics.sharedBest}`);
  assert.ok(narrow.metrics.recoveryMean < top3.metrics.recoveryMean - 0.08);
  assert.ok(wide.metrics.splitMean > 2.5, `wide split ${wide.metrics.splitMean}`);
  assert.ok(wide.metrics.recoveryMean > 0.9, `wide recovery ${wide.metrics.recoveryMean}`);
  assert.ok(wide.metrics.fvu < top3.metrics.fvu && top3.metrics.fvu < narrow.metrics.fvu);

  // Undefined correlation is reported, not masked as zero.
  assert.ok(top3.metrics.undefinedCorrelations >= 1);
  assert.ok(top3.metrics.correlationMean > 0);
});

test('evaluateSae on a fresh TopK run agrees with the lab headline', () => {
  const metrics = evaluateSae(trainSae({ topK: 2 }));
  const lab = buildSaeLab();
  assert.equal(metrics.fvu, lab.topK[0].metrics.fvu);
  assert.equal(metrics.recoveryMean, lab.topK[0].metrics.recoveryMean);
});
