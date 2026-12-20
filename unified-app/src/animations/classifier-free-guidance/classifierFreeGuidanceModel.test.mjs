import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMPONENTS,
  alphaBarAt,
  combineEps,
  dropoutCounts,
  epsToScore,
  guidanceRescale,
  guidedEps,
  predictEps,
  predictX0,
  sampleGuided,
  sampleStats,
  samplingCost,
  tiltedExponents,
} from './classifierFreeGuidanceModel.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const vecClose = (a, b, tol = 1e-9) => a.every((v, i) => close(v, b[i], tol));

test('w = 0 is unconditional and w = 1 is conditional, exactly', () => {
  const xt = [0.4, -0.3];
  const ab = alphaBarAt(0.5);
  const at0 = guidedEps(xt, ab, 0);
  const at1 = guidedEps(xt, ab, 1);
  assert.ok(vecClose(at0.epsGuided, at0.epsUncond));
  assert.ok(vecClose(at1.epsGuided, at1.epsCond));
  assert.ok(vecClose(at0.epsUncond, predictEps(xt, ab, { conditional: false })));
  assert.ok(vecClose(at1.epsCond, predictEps(xt, ab, { conditional: true })));
});

test('extrapolation is linear in w and x0 prediction follows the same formula', () => {
  const uncond = [0.1, -0.2];
  const cond = [0.5, 0.3];
  assert.ok(vecClose(combineEps(uncond, cond, 2), [0.9, 0.8]));
  assert.ok(vecClose(combineEps(uncond, cond, 0.5), [0.3, 0.05]));
  // (1 + s) convention: s = w - 1 gives the identical prediction.
  const s = 6;
  assert.ok(vecClose(combineEps(uncond, cond, 1 + s), combineEps(uncond, cond, 7)));

  const xt = [0.4, -0.3];
  const ab = alphaBarAt(0.5);
  const { epsUncond, epsCond, epsGuided } = guidedEps(xt, ab, 3);
  const x0Guided = predictX0(xt, epsGuided, ab);
  const x0Mixed = combineEps(predictX0(xt, epsUncond, ab), predictX0(xt, epsCond, ab), 3);
  assert.ok(vecClose(x0Guided, x0Mixed, 1e-9));
});

test('score is -eps / sqrt(1 - alphaBar) and guided score mixes the same way', () => {
  const ab = 0.36;
  assert.ok(vecClose(epsToScore([0.8, -0.4], ab), [-1, 0.5]));
  const xt = [-0.5, 0.9];
  const { epsUncond, epsCond, epsGuided } = guidedEps(xt, ab, 4);
  const mixed = combineEps(epsToScore(epsUncond, ab), epsToScore(epsCond, ab), 4);
  assert.ok(vecClose(epsToScore(epsGuided, ab), mixed));
});

test('tilted density exponents sum to 1', () => {
  for (const w of [0, 1, 3, 7.5, 15]) {
    const { cond, uncond } = tiltedExponents(w);
    assert.equal(cond, w);
    assert.ok(close(cond + uncond, 1));
  }
});

test('alpha-bar schedule endpoints and monotonicity', () => {
  assert.ok(close(alphaBarAt(0), 1));
  assert.ok(alphaBarAt(1) < 0.001);
  let previous = 1;
  for (let i = 1; i <= 20; i += 1) {
    const value = alphaBarAt(i / 20);
    assert.ok(value < previous);
    previous = value;
  }
});

test('seeded sampling is deterministic and w changes the outcome', () => {
  const a = sampleGuided({ w: 3, count: 40, steps: 30, seed: 11 });
  const b = sampleGuided({ w: 3, count: 40, steps: 30, seed: 11 });
  assert.deepEqual(a.samples, b.samples);
  const c = sampleGuided({ w: 1, count: 40, steps: 30, seed: 11 });
  assert.notDeepEqual(a.samples, c.samples);
  assert.equal(a.paths.length, 6);
  assert.equal(a.paths[0].length, 31);
});

test('toy behaviour: guidance concentrates, then overshoots the prompt mode', () => {
  const stats = (w) => sampleStats(sampleGuided({ w, count: 300, steps: 50, seed: 11 }).samples);
  const s0 = stats(0);
  const s1 = stats(1);
  const s3 = stats(3);
  const s7 = stats(7);
  const s15 = stats(15);
  const mode = COMPONENTS[0].mean;

  // Unconditional samples cover all modes; conditional ones follow the prompt.
  assert.ok(s0.nearMode < 0.45);
  assert.ok(s1.nearMode > 0.75);
  // Diversity falls as w grows.
  assert.ok(s1.spread > s3.spread && s3.spread > s7.spread && s7.spread > s15.spread);
  // Centroid overshoots past the mode, increasingly with w.
  assert.ok(Math.abs(s1.centroid[0] - mode[0]) < 0.15);
  assert.ok(s3.centroid[0] > mode[0] + 0.3);
  assert.ok(s15.centroid[0] > s7.centroid[0] && s7.centroid[0] > s3.centroid[0]);
  // So prompt-following eventually collapses despite stronger steering.
  assert.ok(s15.nearMode < s1.nearMode);
  assert.ok(s15.meanDistanceToMode > s1.meanDistanceToMode);
});

test('guidance rescale interpolates std toward the conditional prediction', () => {
  const guided = [-7, -7.9];
  const cond = [-0.93, -1.09];
  assert.deepEqual(guidanceRescale(guided, cond, 0), guided);
  const full = guidanceRescale(guided, cond, 1);
  const std = (v) => Math.abs(v[0] - v[1]) / 2;
  assert.ok(close(std(full), std(cond), 1e-9));
  assert.throws(() => guidanceRescale(guided, cond, 1.5), RangeError);
});

test('dropout counts and sampling cost', () => {
  assert.deepEqual(dropoutCounts(100000, 0.1), { conditional: 90000, unconditional: 10000 });
  assert.deepEqual(dropoutCounts(50, 0), { conditional: 50, unconditional: 0 });
  assert.throws(() => dropoutCounts(50, -0.1), RangeError);
  assert.deepEqual(samplingCost({ steps: 50, guidance: true }), { nfe: 100, batchedPasses: 50, batchSize: 2 });
  assert.deepEqual(samplingCost({ steps: 50, guidance: false }), { nfe: 50, batchedPasses: 50, batchSize: 1 });
});

test('invalid inputs throw', () => {
  assert.throws(() => alphaBarAt(2), RangeError);
  assert.throws(() => epsToScore([0, 0], 1), RangeError);
  assert.throws(() => sampleGuided({ w: 1, count: 0 }), RangeError);
  assert.throws(() => sampleStats([]), RangeError);
});
