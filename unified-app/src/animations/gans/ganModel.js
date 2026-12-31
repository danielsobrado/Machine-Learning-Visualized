// GANs on a planted toy with known ground truth. The data distribution is
// eight equal Gaussian modes on a ring (radius 2, sigma 0.12), so mode
// coverage, precision and diversity are measured against the truth instead
// of judged from samples. The generator (latent 2 -> 16 tanh -> 2) and
// discriminator (2 -> 16 tanh -> 1) are real small networks trained by
// Adam in this file, seeded throughout; they are a disclosed toy, not an
// image model, and every number on the page comes from training them.
//
// Regimes share the seed, initialisation, data stream, latent stream,
// batch size, step count and learning rates unless the regime itself is
// the intervention:
//   balanced    non-saturating generator loss, 1 discriminator step
//   saturating  original log(1 - D(G(z))) generator loss, 1 D step
//   collapsed   non-saturating, but 5 discriminator steps per generator
//               step: the discriminator outruns the generator and four
//               alternating modes are dropped
//   wgan-gp     Wasserstein critic with gradient penalty (lambda 1 here;
//               the paper uses 10, which at this scale over-constrains
//               the critic and is reported on the page), 5 critic steps,
//               same budget as collapsed

export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rand) {
  let u = 0; let v = 0;
  while (!u) u = rand();
  while (!v) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const sigmoid = (z) => 1 / (1 + Math.exp(-z));

export const RADIUS = 2;
export const SIGMA = 0.12;
export const MODES = Array.from({ length: 8 }, (_, k) => [
  RADIUS * Math.cos((k * Math.PI) / 4),
  RADIUS * Math.sin((k * Math.PI) / 4),
]);
// A generated sample counts as on a mode within this distance (3.75 sigma
// of the planted mode width; real samples land inside ~always).
export const NEAR_RADIUS = 0.45;
// A mode counts as covered when at least this share of all generated
// samples land on it (truth is 1/8 = 0.125 per mode).
export const COVER_SHARE = 0.02;

export const SHIPPED = Object.freeze({
  seed: 7, steps: 3000, batch: 64, hidden: 16, latent: 2, lr: 0.003,
});

export const REGIMES = Object.freeze({
  balanced: { dSteps: 1, gLoss: 'nonsaturating', wgan: false, gpLambda: 0 },
  saturating: { dSteps: 1, gLoss: 'saturating', wgan: false, gpLambda: 0 },
  collapsed: { dSteps: 5, gLoss: 'nonsaturating', wgan: false, gpLambda: 0 },
  'wgan-gp': { dSteps: 5, gLoss: 'wasserstein', wgan: true, gpLambda: 1 },
});

export function realSample(rand) {
  const mode = MODES[Math.floor(rand() * 8)];
  return [mode[0] + SIGMA * gauss(rand), mode[1] + SIGMA * gauss(rand)];
}

export function realSamples(n, seed) {
  const rand = createRandom(seed);
  return Array.from({ length: n }, () => realSample(rand));
}

// --- exact losses and the minimax / Jensen-Shannon identities -----------

// D maximises, G minimises: E[log D(x)] + E[log(1 - D(G(z)))].
export function discriminatorLoss(dReal, dFake) {
  const eps = 1e-12;
  const real = dReal.reduce((s, d) => s + Math.log(Math.max(d, eps)), 0) / dReal.length;
  const fake = dFake.reduce((s, d) => s + Math.log(Math.max(1 - d, eps)), 0) / dFake.length;
  return -(real + fake);
}

export function generatorLoss(dFake, kind = 'nonsaturating') {
  const eps = 1e-12;
  if (kind === 'saturating') {
    return dFake.reduce((s, d) => s + Math.log(Math.max(1 - d, eps)), 0) / dFake.length;
  }
  return -dFake.reduce((s, d) => s + Math.log(Math.max(d, eps)), 0) / dFake.length;
}

// Magnitude of d(loss)/d(logit) for one fake sample. When D is confident
// the sample is fake (dFake near 0) the saturating gradient vanishes in
// proportion to dFake; the non-saturating one stays near 1.
export function generatorGradientScale(dFake, kind = 'nonsaturating') {
  return kind === 'saturating' ? dFake : 1 - dFake;
}

// For fixed G the optimal discriminator is D*(x) = p_data/(p_data + p_g),
// and plugging it in gives the minimax value -log 4 + 2 * JS(p_data||p_g)
// in nats. Both are exact for discrete distributions over the same atoms.
export function optimalDiscriminator(p, q) {
  return p.map((pk, k) => (pk + q[k] === 0 ? 0.5 : pk / (pk + q[k])));
}

export function jsDivergence(p, q) {
  let js = 0;
  for (let k = 0; k < p.length; k += 1) {
    const m = 0.5 * (p[k] + q[k]);
    if (p[k] > 0) js += 0.5 * p[k] * Math.log(p[k] / m);
    if (q[k] > 0) js += 0.5 * q[k] * Math.log(q[k] / m);
  }
  return js;
}

export function minimaxValue(p, q) {
  return -Math.log(4) + 2 * jsDivergence(p, q);
}

// --- measuring generated samples against the planted modes --------------

export function evaluateSamples(samples) {
  const counts = new Array(8).fill(0);
  let near = 0;
  let distSum = 0;
  for (const x of samples) {
    let best = Infinity;
    let bestMode = 0;
    for (let k = 0; k < 8; k += 1) {
      const dx = x[0] - MODES[k][0]; const dy = x[1] - MODES[k][1]; const d = dx * dx + dy * dy;
      if (d < best) { best = d; bestMode = k; }
    }
    distSum += Math.sqrt(best);
    if (best < NEAR_RADIUS * NEAR_RADIUS) { near += 1; counts[bestMode] += 1; }
  }
  const shares = counts.map((c) => c / samples.length);
  return {
    shares,
    covered: shares.filter((s) => s >= COVER_SHARE).length,
    nearFrac: near / samples.length,
    meanDist: distSum / samples.length,
  };
}

// JS between the true mode distribution (uniform over 8) and the
// generated near-mode shares renormalised over samples that landed.
export function modeJs(shares) {
  const total = shares.reduce((s, v) => s + v, 0);
  if (total === 0) return Math.log(2);
  const q = shares.map((s) => s / total);
  return jsDivergence(new Array(8).fill(1 / 8), q);
}

// --- FID on toy features, with its limits -------------------------------
// Frechet distance between two Gaussians fitted to features. Here the
// features are the raw coordinates, or just the radius: a generator that
// collapsed onto the ring still matches the radius distribution, so the
// radius FID is blind to the missing modes. That is the feature-choice
// limit real FID inherits from its Inception features.

function meanCov(points) {
  const dim = points[0].length;
  const mean = new Array(dim).fill(0);
  for (const p of points) for (let i = 0; i < dim; i += 1) mean[i] += p[i] / points.length;
  const cov = Array.from({ length: dim }, () => new Array(dim).fill(0));
  for (const p of points) {
    for (let i = 0; i < dim; i += 1) {
      for (let j = 0; j < dim; j += 1) cov[i][j] += ((p[i] - mean[i]) * (p[j] - mean[j])) / points.length;
    }
  }
  return { mean, cov };
}

function sqrtCovProduct(a, b) {
  // trace of sqrt(a b) for 1x1 or 2x2 PSD matrices, via eigenvalues of a b.
  if (a.length === 1) return Math.sqrt(Math.max(a[0][0] * b[0][0], 0));
  const m00 = a[0][0] * b[0][0] + a[0][1] * b[1][0];
  const m01 = a[0][0] * b[0][1] + a[0][1] * b[1][1];
  const m10 = a[1][0] * b[0][0] + a[1][1] * b[1][0];
  const m11 = a[1][0] * b[0][1] + a[1][1] * b[1][1];
  const trace = m00 + m11;
  const det = m00 * m11 - m01 * m10;
  const disc = Math.sqrt(Math.max(trace * trace / 4 - det, 0));
  const l1 = Math.max(trace / 2 + disc, 0);
  const l2 = Math.max(trace / 2 - disc, 0);
  return Math.sqrt(l1) + Math.sqrt(l2);
}

export function fid(samplesA, samplesB, feature = 'xy') {
  const toFeature = feature === 'radius'
    ? (x) => [Math.hypot(x[0], x[1])]
    : (x) => [x[0], x[1]];
  const a = meanCov(samplesA.map(toFeature));
  const b = meanCov(samplesB.map(toFeature));
  const meanTerm = a.mean.reduce((s, v, i) => s + (v - b.mean[i]) ** 2, 0);
  const traceA = a.cov.reduce((s, row, i) => s + row[i], 0);
  const traceB = b.cov.reduce((s, row, i) => s + row[i], 0);
  return meanTerm + traceA + traceB - 2 * sqrtCovProduct(a.cov, b.cov);
}

// FID between two independent real sample sets: not zero, and shrinking
// with n. Comparing FIDs computed at different sample sizes is comparing
// estimators, not generators.
export function fidSampleSizes(sizes = [50, 200, 1000, 5000]) {
  return sizes.map((n) => ({
    n,
    fid: fid(realSamples(n, 4242), realSamples(n, 777)),
  }));
}

// --- the small networks --------------------------------------------------
// Flat Float64Array parameters, preallocated buffers, manual backprop.
// One tanh hidden layer each; the gradient penalty's parameter gradients
// are analytic (checked against finite differences in the tests).

function makeNet(rand, din, hid, dout) {
  const s1 = Math.sqrt(2 / (din + hid));
  const s2 = Math.sqrt(2 / (hid + dout));
  const W1 = new Float64Array(hid * din);
  const W2 = new Float64Array(dout * hid);
  for (let i = 0; i < W1.length; i += 1) W1[i] = gauss(rand) * s1;
  for (let i = 0; i < W2.length; i += 1) W2[i] = gauss(rand) * s2;
  const params = { W1, b1: new Float64Array(hid), W2, b2: new Float64Array(dout) };
  const grads = {};
  const adam = { t: 0 };
  for (const k of Object.keys(params)) {
    grads[k] = new Float64Array(params[k].length);
    adam[k] = { m: new Float64Array(params[k].length), v: new Float64Array(params[k].length) };
  }
  return {
    din, hid, dout, ...params, grads, adam,
    h: new Float64Array(hid), dh: new Float64Array(hid),
    out: new Float64Array(dout), dIn: new Float64Array(din),
  };
}

function forward(net, x) {
  const { din, hid, dout, W1, b1, W2, b2, h, out } = net;
  for (let i = 0; i < hid; i += 1) {
    let s = b1[i];
    const base = i * din;
    for (let j = 0; j < din; j += 1) s += W1[base + j] * x[j];
    h[i] = Math.tanh(s);
  }
  for (let i = 0; i < dout; i += 1) {
    let s = b2[i];
    const base = i * hid;
    for (let j = 0; j < hid; j += 1) s += W2[base + j] * h[j];
    out[i] = s;
  }
  return out;
}

// Accumulate parameter gradients for dOut; returns dIn (net.dIn buffer).
function backward(net, x, dOut) {
  const { din, hid, dout, W1, W2, h, dh, dIn, grads } = net;
  dh.fill(0);
  dIn.fill(0);
  for (let i = 0; i < dout; i += 1) {
    grads.b2[i] += dOut[i];
    const base = i * hid;
    for (let j = 0; j < hid; j += 1) {
      grads.W2[base + j] += dOut[i] * h[j];
      dh[j] += dOut[i] * W2[base + j];
    }
  }
  for (let j = 0; j < hid; j += 1) {
    const dz = dh[j] * (1 - h[j] * h[j]);
    grads.b1[j] += dz;
    const base = j * din;
    for (let k = 0; k < din; k += 1) {
      grads.W1[base + k] += dz * x[k];
      dIn[k] += dz * W1[base + k];
    }
  }
  return dIn;
}

function zeroGrads(net) {
  for (const k of Object.keys(net.grads)) net.grads[k].fill(0);
}

function adamStep(net, lr) {
  net.adam.t += 1;
  const { t } = net.adam;
  const bc1 = 1 - 0.9 ** t;
  const bc2 = 1 - 0.999 ** t;
  for (const k of ['W1', 'b1', 'W2', 'b2']) {
    const p = net[k];
    const g = net.grads[k];
    const { m, v } = net.adam[k];
    for (let i = 0; i < p.length; i += 1) {
      m[i] = 0.9 * m[i] + 0.1 * g[i];
      v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i];
      p[i] -= (lr * (m[i] / bc1)) / (Math.sqrt(v[i] / bc2) + 1e-8);
    }
  }
}

// Gradient penalty lambda * (||grad_x D(xhat)|| - 1)^2, parameter grads.
function gradientPenaltyGrads(D, xhat, scale) {
  forward(D, xhat);
  const { hid, W1, W2, h, grads } = D;
  const gx = [0, 0];
  for (let j = 0; j < hid; j += 1) {
    const dhj = W2[j] * (1 - h[j] * h[j]);
    gx[0] += dhj * W1[j * 2];
    gx[1] += dhj * W1[j * 2 + 1];
  }
  const norm = Math.hypot(gx[0], gx[1]) || 1e-9;
  const coeff = (scale * 2 * (norm - 1)) / norm;
  const dgy = [coeff * gx[0], coeff * gx[1]];
  for (let j = 0; j < hid; j += 1) {
    const sech = 1 - h[j] * h[j];
    grads.W2[j] += dgy[0] * sech * W1[j * 2] + dgy[1] * sech * W1[j * 2 + 1];
    const dhFactor = -2 * h[j] * sech * W2[j] * (dgy[0] * W1[j * 2] + dgy[1] * W1[j * 2 + 1]);
    grads.b1[j] += dhFactor;
    grads.W1[j * 2] += dgy[0] * W2[j] * sech + dhFactor * xhat[0];
    grads.W1[j * 2 + 1] += dgy[1] * W2[j] * sech + dhFactor * xhat[1];
  }
  return norm;
}

function generateSamples(G, n, seed) {
  const rand = createRandom(seed);
  const samples = new Array(n);
  const z = new Float64Array(G.din);
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < G.din; j += 1) z[j] = gauss(rand);
    const out = forward(G, z);
    samples[i] = [out[0], out[1]];
  }
  return samples;
}

function discriminatorStats(G, D, n = 2000, seed = 999) {
  const randReal = createRandom(31337);
  const randLat = createRandom(seed);
  const z = new Float64Array(G.din);
  let dReal = 0;
  let dFake = 0;
  let criticReal = 0;
  let criticFake = 0;
  for (let i = 0; i < n; i += 1) {
    const x = realSample(randReal);
    const logitReal = forward(D, x)[0];
    criticReal += logitReal / n;
    dReal += sigmoid(logitReal) / n;
    for (let j = 0; j < G.din; j += 1) z[j] = gauss(randLat);
    const fake = forward(G, z);
    const logitFake = forward(D, fake)[0];
    criticFake += logitFake / n;
    dFake += sigmoid(logitFake) / n;
  }
  return { dReal, dFake, criticGap: criticReal - criticFake };
}

// Batched forward/backward for training: X is [batch x din], H and the
// gradient buffers are preallocated. Same math as forward/backward above.
function forwardBatch(net, X, batch, H, out) {
  const { din, hid, dout, W1, b1, W2, b2 } = net;
  for (let i = 0; i < batch; i += 1) {
    const xBase = i * din;
    const hBase = i * hid;
    for (let j = 0; j < hid; j += 1) {
      let sum = b1[j];
      const wBase = j * din;
      for (let k = 0; k < din; k += 1) sum += W1[wBase + k] * X[xBase + k];
      H[hBase + j] = Math.tanh(sum);
    }
    const oBase = i * dout;
    for (let j = 0; j < dout; j += 1) {
      let sum = b2[j];
      const wBase = j * hid;
      for (let k = 0; k < hid; k += 1) sum += W2[wBase + k] * H[hBase + k];
      out[oBase + j] = sum;
    }
  }
}

// Accumulate parameter gradients for dOut [batch x dout]; writes dX.
function backwardBatch(net, X, H, dOut, batch, dX, dH) {
  const { din, hid, dout, W1, W2, grads } = net;
  dH.fill(0);
  if (dX) dX.fill(0);
  for (let i = 0; i < batch; i += 1) {
    const hBase = i * hid;
    const oBase = i * dout;
    for (let j = 0; j < dout; j += 1) {
      grads.b2[j] += dOut[oBase + j];
      const wBase = j * hid;
      for (let k = 0; k < hid; k += 1) {
        grads.W2[wBase + k] += dOut[oBase + j] * H[hBase + k];
        dH[hBase + k] += dOut[oBase + j] * W2[wBase + k];
      }
    }
    const xBase = i * din;
    for (let j = 0; j < hid; j += 1) {
      const dz = dH[hBase + j] * (1 - H[hBase + j] * H[hBase + j]);
      grads.b1[j] += dz;
      const wBase = j * din;
      for (let k = 0; k < din; k += 1) {
        grads.W1[wBase + k] += dz * X[xBase + k];
        if (dX) dX[xBase + k] += dz * W1[wBase + k];
      }
    }
  }
}

// Batched gradient penalty: xhat [batch x 2], scale already includes
// lambda / batch.
function gradientPenaltyBatch(D, xhat, batch, scale, H, out) {
  forwardBatch(D, xhat, batch, H, out);
  const { hid, W1, W2, grads } = D;
  for (let i = 0; i < batch; i += 1) {
    const hBase = i * hid;
    let gx0 = 0;
    let gx1 = 0;
    for (let j = 0; j < hid; j += 1) {
      const dhj = W2[j] * (1 - H[hBase + j] * H[hBase + j]);
      gx0 += dhj * W1[j * 2];
      gx1 += dhj * W1[j * 2 + 1];
    }
    const norm = Math.hypot(gx0, gx1) || 1e-9;
    const coeff = (scale * 2 * (norm - 1)) / norm;
    const dgy0 = coeff * gx0;
    const dgy1 = coeff * gx1;
    for (let j = 0; j < hid; j += 1) {
      const h = H[hBase + j];
      const sech = 1 - h * h;
      grads.W2[j] += dgy0 * sech * W1[j * 2] + dgy1 * sech * W1[j * 2 + 1];
      const dhFactor = -2 * h * sech * W2[j] * (dgy0 * W1[j * 2] + dgy1 * W1[j * 2 + 1]);
      grads.b1[j] += dhFactor;
      grads.W1[j * 2] += dgy0 * W2[j] * sech + dhFactor * xhat[i * 2];
      grads.W1[j * 2 + 1] += dgy1 * W2[j] * sech + dhFactor * xhat[i * 2 + 1];
    }
  }
}

// Train one regime. Snapshots (fixed evaluation latents, so the cloud
// morphs rather than resamples) are kept for the showpiece and the page.
const trainCache = new Map();
export function trainGan(regime = 'balanced', overrides = {}) {
  const cfg = { ...SHIPPED, ...REGIMES[regime], ...overrides };
  const cacheKey = JSON.stringify([regime, cfg]);
  if (trainCache.has(cacheKey)) return trainCache.get(cacheKey);
  const result = trainGanUncached(regime, cfg, overrides);
  trainCache.set(cacheKey, result);
  return result;
}

function trainGanUncached(regime, cfg, overrides) {
  const {
    seed, steps, batch, hidden, latent, lr, dSteps, gLoss, wgan, gpLambda,
  } = cfg;
  const randInit = createRandom(seed);
  const randData = createRandom(seed + 1000);
  const randLat = createRandom(seed + 2000);
  const G = makeNet(randInit, latent, hidden, 2);
  const D = makeNet(randInit, 2, hidden, 1);
  const snapshots = [];
  const snapshotEvery = overrides.snapshotEvery ?? 500;

  const X = new Float64Array(batch * 2);
  const Z = new Float64Array(batch * latent);
  const Fake = new Float64Array(batch * 2);
  const Xhat = new Float64Array(batch * 2);
  const Eps = new Float64Array(batch);
  const Hg = new Float64Array(batch * hidden);
  const Hd = new Float64Array(batch * hidden);
  const dH = new Float64Array(batch * hidden);
  const logit = new Float64Array(batch);
  const dLogit = new Float64Array(batch);
  const dFake = new Float64Array(batch * 2);

  const takeSnapshot = (step) => {
    const samples = generateSamples(G, 240, 999);
    const metrics = evaluateSamples(generateSamples(G, 4000, 999));
    snapshots.push({ step, samples, ...metrics });
  };
  takeSnapshot(0);

  // Draw one batch in the original interleaved order: real, latent, eps.
  const drawBatch = () => {
    for (let i = 0; i < batch; i += 1) {
      const mode = MODES[Math.floor(randData() * 8)];
      X[i * 2] = mode[0] + SIGMA * gauss(randData);
      X[i * 2 + 1] = mode[1] + SIGMA * gauss(randData);
      for (let j = 0; j < latent; j += 1) Z[i * latent + j] = gauss(randLat);
      if (wgan) Eps[i] = randData();
    }
  };

  for (let step = 1; step <= steps; step += 1) {
    for (let ds = 0; ds < dSteps; ds += 1) {
      drawBatch();
      forwardBatch(G, Z, batch, Hg, Fake);
      zeroGrads(D);
      if (wgan) {
        forwardBatch(D, X, batch, Hd, logit);
        dLogit.fill(-1 / batch);
        backwardBatch(D, X, Hd, dLogit, batch, null, dH);
        forwardBatch(D, Fake, batch, Hd, logit);
        dLogit.fill(1 / batch);
        backwardBatch(D, Fake, Hd, dLogit, batch, null, dH);
        for (let i = 0; i < batch; i += 1) {
          Xhat[i * 2] = Eps[i] * X[i * 2] + (1 - Eps[i]) * Fake[i * 2];
          Xhat[i * 2 + 1] = Eps[i] * X[i * 2 + 1] + (1 - Eps[i]) * Fake[i * 2 + 1];
        }
        gradientPenaltyBatch(D, Xhat, batch, gpLambda / batch, Hd, logit);
      } else {
        forwardBatch(D, X, batch, Hd, logit);
        for (let i = 0; i < batch; i += 1) dLogit[i] = (sigmoid(logit[i]) - 1) / batch;
        backwardBatch(D, X, Hd, dLogit, batch, null, dH);
        forwardBatch(D, Fake, batch, Hd, logit);
        for (let i = 0; i < batch; i += 1) dLogit[i] = sigmoid(logit[i]) / batch;
        backwardBatch(D, Fake, Hd, dLogit, batch, null, dH);
      }
      adamStep(D, lr);
    }
    for (let i = 0; i < batch; i += 1) {
      for (let j = 0; j < latent; j += 1) Z[i * latent + j] = gauss(randLat);
    }
    forwardBatch(G, Z, batch, Hg, Fake);
    forwardBatch(D, Fake, batch, Hd, logit);
    for (let i = 0; i < batch; i += 1) {
      if (wgan) dLogit[i] = -1 / batch;
      else if (gLoss === 'saturating') dLogit[i] = -sigmoid(logit[i]) / batch;
      else dLogit[i] = (sigmoid(logit[i]) - 1) / batch;
    }
    zeroGrads(D);
    backwardBatch(D, Fake, Hd, dLogit, batch, dFake, dH);
    zeroGrads(G);
    backwardBatch(G, Z, Hg, dFake, batch, null, dH);
    adamStep(G, lr);
    if (step % snapshotEvery === 0 || step === steps) takeSnapshot(step);
  }

  const samples = generateSamples(G, 4000, 999);
  const metrics = evaluateSamples(samples);
  const stats = discriminatorStats(G, D);
  return {
    regime,
    config: cfg,
    ...metrics,
    ...stats,
    modeJs: modeJs(metrics.shares),
    samples: samples.slice(0, 800),
    evalSamples: samples,
    snapshots,
  };
}

// Gradient starvation, measured: freeze the initial generator (samples
// near the origin, far from every mode), train only the discriminator
// against it, then compare the generator gradient norm under the
// saturating and non-saturating losses on the same batch and networks.
export function measureGradientStarvation({ seed = SHIPPED.seed, dTrainSteps = 300 } = {}) {
  const { batch, hidden, latent, lr } = SHIPPED;
  const randInit = createRandom(seed);
  const randData = createRandom(seed + 1000);
  const randLat = createRandom(seed + 2000);
  const G = makeNet(randInit, latent, hidden, 2);
  const D = makeNet(randInit, 2, hidden, 1);
  const z = new Float64Array(latent);
  const dLogit = new Float64Array(1);
  for (let step = 0; step < dTrainSteps; step += 1) {
    zeroGrads(D);
    for (let i = 0; i < batch; i += 1) {
      const x = realSample(randData);
      for (let j = 0; j < latent; j += 1) z[j] = gauss(randLat);
      const fake = forward(G, z);
      const logitReal = forward(D, x)[0];
      dLogit[0] = (sigmoid(logitReal) - 1) / batch;
      backward(D, x, dLogit);
      const logitFake = forward(D, fake)[0];
      dLogit[0] = sigmoid(logitFake) / batch;
      backward(D, fake, dLogit);
    }
    adamStep(D, lr);
  }
  const gradNorm = (kind) => {
    zeroGrads(G);
    zeroGrads(D);
    const randBatch = createRandom(555);
    let dFakeSum = 0;
    for (let i = 0; i < batch; i += 1) {
      for (let j = 0; j < latent; j += 1) z[j] = gauss(randBatch);
      const fake = forward(G, z);
      const logitFake = forward(D, fake)[0];
      dFakeSum += sigmoid(logitFake) / batch;
      dLogit[0] = kind === 'saturating'
        ? -sigmoid(logitFake) / batch
        : (sigmoid(logitFake) - 1) / batch;
      const dFake = backward(D, fake, dLogit);
      backward(G, z, dFake);
    }
    let norm = 0;
    for (const k of Object.keys(G.grads)) {
      for (const v of G.grads[k]) norm += v * v;
    }
    return { norm: Math.sqrt(norm), dFake: dFakeSum };
  };
  const saturating = gradNorm('saturating');
  const nonsaturating = gradNorm('nonsaturating');
  return {
    dFake: saturating.dFake,
    saturatingNorm: saturating.norm,
    nonsaturatingNorm: nonsaturating.norm,
    ratio: nonsaturating.norm / saturating.norm,
  };
}

let labCache = null;
// All four regimes plus the FID and gradient-starvation measurements,
// trained once per page load and shared by the lesson and showpiece.
export function buildGanLab() {
  if (labCache) return labCache;
  const regimes = {};
  for (const name of Object.keys(REGIMES)) regimes[name] = trainGan(name);
  const real = realSamples(4000, 2024);
  const fidByRegime = {};
  for (const [name, run] of Object.entries(regimes)) {
    fidByRegime[name] = {
      xy: fid(real, run.evalSamples, 'xy'),
      radius: fid(real, run.evalSamples, 'radius'),
    };
  }
  labCache = {
    regimes,
    fidByRegime,
    fidSizes: fidSampleSizes(),
    starvation: measureGradientStarvation(),
    // Exact discrete check: true uniform modes vs a generator on half.
    halfModes: {
      js: jsDivergence(new Array(8).fill(1 / 8), [0.25, 0, 0.25, 0, 0.25, 0, 0.25, 0]),
      value: minimaxValue(new Array(8).fill(1 / 8), [0.25, 0, 0.25, 0, 0.25, 0, 0.25, 0]),
    },
  };
  return labCache;
}

// Exported for the finite-difference gradient-penalty test.
export const _internals = { makeNet, forward, gradientPenaltyGrads, zeroGrads };
