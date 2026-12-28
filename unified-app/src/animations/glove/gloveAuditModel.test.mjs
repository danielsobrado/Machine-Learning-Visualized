import assert from 'node:assert/strict';
import test from 'node:test';

import { buildGloveAudit } from './gloveAuditModel.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('weighting at paper defaults prices rare pairs at 1/32 of frequent ones', () => {
  const a = buildGloveAudit();
  const w = Object.fromEntries(a.weights.map((r) => [r.count, r.weight]));
  close(w[1], 0.01 ** 0.75);
  close(w[1], 0.03162277660168379);
  close(w[10], 0.1778279410038923);
  assert.equal(w[100], 1);
  assert.equal(w[10000], 1);
  close(1 / w[1], 31.622776601683793);
});

test('alpha and x_max move the trust budget by known factors', () => {
  const w1 = (opts) => buildGloveAudit(opts).weights[0].weight;
  close(w1({ alpha: 1 }), 0.01);
  close(w1({ alpha: 0.75 }) / w1({ alpha: 1 }), 3.1622776601683795);
  const at100 = buildGloveAudit({ xMax: 1000 }).weights.find((r) => r.count === 100).weight;
  close(at100, 0.1 ** 0.75);
});

test('ice/steam ratio identity from the paper table', () => {
  const a = buildGloveAudit();
  close(a.ratio.value, 1.9e-4 / 2.2e-5);
  close(a.ratio.log, Math.log(95 / 11));
});

test('1/distance counting collects 2*H_window, not 2*window', () => {
  const a = buildGloveAudit({ window: 10 });
  close(a.distance.weightedTotal, 5.857936507936508);
  assert.equal(a.distance.unweightedTotal, 20);
  close(a.distance.farWeight, 0.1);
  close(buildGloveAudit({ window: 2 }).distance.weightedTotal, 3);
});

test('corpus duplication is absorbed by the two biases', () => {
  const a = buildGloveAudit({ corpusScale: 10 });
  close(a.bias.targetShift, Math.log(10));
  close(a.bias.perBias * 2, a.bias.targetShift);
  close(buildGloveAudit({ corpusScale: 1 }).bias.targetShift, 0);
});

test('GloVe dot is PMI - log N, SGNS dot is PMI - log k', () => {
  const a = buildGloveAudit();
  close(a.pmiExample.pmi, Math.log(5));
  close(a.pmiExample.gloveDot, a.pmiExample.pmi - Math.log(100000));
  close(a.pmiExample.sgnsDotK5, 0);
});

test('W + Wtilde averaging halves independent noise variance', () => {
  assert.equal(buildGloveAudit().sumVectors.noiseVarianceRatio, 0.5);
});
