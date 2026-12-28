import { inverseFrequency, rotatePair } from './ropeModel.js';

/*
 * Exact audit numbers for RoPE at real head width (d = 128).
 * No simulation: closed-form spectrum, scaling ratios, a fixed pairing
 * example and floating-point spacing identities.
 */

export const AUDIT_DIMENSION = 128;
export const AUDIT_BASE = 10000;

const wavelength = (pair, dimension, base) =>
  (2 * Math.PI) / inverseFrequency(base, pair, dimension);

/* Rotate a full vector, interleaved pairs (0,1),(2,3),... or half-split
 * pairs (0,d/2),(1,d/2+1),... — the two conventions in real codebases. */
export function rotateVector(vector, position, { base = AUDIT_BASE, mode = 'interleaved', rotaryDims = vector.length } = {}) {
  const dimension = vector.length;
  const out = [...vector];
  const pairs = rotaryDims / 2;
  for (let pair = 0; pair < pairs; pair += 1) {
    const angle = position * inverseFrequency(base, pair, rotaryDims);
    const [i, j] = mode === 'interleaved' ? [2 * pair, 2 * pair + 1] : [pair, pair + rotaryDims / 2];
    const [x, y] = rotatePair([vector[i], vector[j]], angle);
    out[i] = x;
    out[j] = y;
  }
  return out;
}

const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const norm = (a) => Math.sqrt(dot(a, a));

/* Spacing between adjacent floats of a format with `mantissaBits`
 * stored mantissa bits, at magnitude x. */
export const floatSpacing = (x, mantissaBits) =>
  2 ** (Math.floor(Math.log2(Math.abs(x))) - mantissaBits);

export function buildRopeAudit({ context = 8192, scale = 4, rotaryPercent = 100 } = {}) {
  const dimension = AUDIT_DIMENSION;
  const base = AUDIT_BASE;
  const pairs = dimension / 2;

  /* Spectrum: theta_0 = 1 always; the slowest pair sets the longest
   * wavelength, 2π·base^((d−2)/d) — never 2π·base. */
  const thetaLast = inverseFrequency(base, pairs - 1, dimension);
  const lambdaLast = wavelength(pairs - 1, dimension, base);
  const neverFullTurn = Array.from({ length: pairs }, (_, pair) => pair)
    .filter((pair) => wavelength(pair, dimension, base) > context).length;
  const slowestTurns = context / lambdaLast;
  /* Mean cosine envelope at a given offset: how much positional signal
   * survives averaging over pairs (content-aligned q = k). */
  const envelope = (offset) =>
    Array.from({ length: pairs }, (_, pair) =>
      Math.cos(offset * inverseFrequency(base, pair, dimension)),
    ).reduce((a, b) => a + b, 0) / pairs;

  /* Scaling to scale× context. PI divides every angle by scale; NTK
   * raises the base so the slowest pair slows by exactly 1/scale while
   * theta_0 stays 1; YaRN interpolates only pairs with few turns in
   * training (r = context/wavelength below alpha = 1, ramp to beta = 32)
   * and rescales attention logits by 0.1·ln(scale) + 1. */
  const ntkBase = base * scale ** (dimension / (dimension - 2));
  const ntkSlowestRatio =
    inverseFrequency(ntkBase, pairs - 1, dimension) / thetaLast;
  const ntkMidRatio =
    inverseFrequency(ntkBase, pairs / 2, dimension) /
    inverseFrequency(base, pairs / 2, dimension);
  const yarn = { untouched: 0, ramped: 0, interpolated: 0 };
  for (let pair = 0; pair < pairs; pair += 1) {
    const r = context / wavelength(pair, dimension, base);
    if (r > 32) yarn.untouched += 1;
    else if (r < 1) yarn.interpolated += 1;
    else yarn.ramped += 1;
  }

  /* Partial rotary: only the first rotaryDims dimensions rotate; the
   * rest contribute a position-blind dot product at every offset. */
  const rotaryDims = Math.max(2, Math.round((dimension * rotaryPercent) / 100 / 2) * 2);
  const probe = Array.from({ length: dimension }, (_, i) => Math.sin(i * 1.7) + 0.3 * Math.cos(i * 0.31));
  const partialScore = (m, n) =>
    dot(
      rotateVector(probe, m, { rotaryDims }),
      rotateVector(probe, n, { rotaryDims }),
    );
  const partial = {
    rotaryDims,
    positionalShare: rotaryDims / dimension,
    /* q = k probe: score at offset 0 is ||probe||² whatever rotates;
     * at large offset only the unrotated share survives on average. */
    scoreAtZero: partialScore(500, 500),
    probeNormSq: dot(probe, probe),
  };

  /* Pairing convention: same weights, same positions, different pairing
   * gives a different score. Permuting the projection rows to match the
   * other convention restores it exactly — the conventions are equivalent
   * only together with that permutation. */
  const q8 = [0.9, -0.4, 0.2, 1.1, -0.7, 0.3, 0.5, -1.2];
  const k8 = [0.1, 0.8, -0.6, 0.4, 1.0, -0.2, -0.9, 0.6];
  const permute = (v) => {
    const out = new Array(v.length);
    for (let pair = 0; pair < v.length / 2; pair += 1) {
      out[2 * pair] = v[pair];
      out[2 * pair + 1] = v[pair + v.length / 2];
    }
    return out;
  };
  const pairing = {
    interleaved: dot(rotateVector(q8, 10), rotateVector(k8, 3)),
    halfSplit: dot(
      rotateVector(q8, 10, { mode: 'half-split' }),
      rotateVector(k8, 3, { mode: 'half-split' }),
    ),
    permuted: dot(rotateVector(permute(q8), 10), rotateVector(permute(k8), 3)),
  };

  /* Precision: the fastest pair's angle at the last position is
   * `context` radians. Stored or computed in low precision, adjacent
   * representable angles are far apart; cos/sin of that angle is noise.
   * inv_freq itself must stay fp32: the slowest theta is below fp16's
   * smallest normal. */
  const fastAngle = context;
  const precision = {
    fastAngle,
    bf16Spacing: floatSpacing(fastAngle, 7),
    fp32Spacing: floatSpacing(fastAngle, 23),
    fp16Overflows: fastAngle > 65504,
    thetaLast,
    thetaLastLargeBase: inverseFrequency(500000, pairs - 1, dimension),
    fp16MinNormal: 2 ** -14,
  };

  /* Relative identity and norm preservation at a large absolute shift,
   * in float64: exact up to rounding, which is the point — the identity
   * is algebra, the failure at long context is statistics and precision,
   * not the formula. */
  const shift = context;
  const identity = {
    scoreChange: Math.abs(
      dot(rotateVector(probe, 40 + shift), rotateVector(probe, 17 + shift)) -
        dot(rotateVector(probe, 40), rotateVector(probe, 17)),
    ),
    normChange: Math.abs(norm(rotateVector(probe, shift)) - norm(probe)),
  };

  return {
    context,
    scale,
    spectrum: {
      thetaLast,
      lambdaLast,
      lambdaFirst: 2 * Math.PI,
      neverFullTurn,
      pairs,
      slowestTurns,
      envelopeAtContext: envelope(context),
      envelopeAtOne: envelope(1),
    },
    scaling: {
      piNeighbourAngle: 1 / scale,
      ntkBase,
      ntkSlowestRatio,
      ntkMidRatio,
      yarn,
      yarnAttentionScale: 0.1 * Math.log(scale) + 1,
    },
    partial,
    pairing,
    precision,
    identity,
  };
}
