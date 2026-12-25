import { createRandom } from '../../components/terrain/terrainModel.js';

/*
 * One convention everywhere in this lesson (and in the word-morph showpiece):
 *   t = 0 is noise x0, t = 1 is data x1, straight-path velocity v = x1 - x0.
 * SD3 writes the same rectified flow the other way round (t = 0 data, t = 1
 * noise, v = noise - data); the sd3-overview lesson flags the flip. Nothing
 * here silently mixes the two.
 */

// ---------------------------------------------------------------- paths ----
// A path is x_t = a(t) * x0 + b(t) * x1 with a(0) = b(1) = 1, a(1) = b(0) = 0.
// The conditional (single-pair) velocity is a'(t) * x0 + b'(t) * x1.
export const PATH_KINDS = ['linear', 'cosine', 'vp'];

export function pathCoefficients(kind, t) {
  if (kind === 'linear') return { a: 1 - t, b: t, da: -1, db: 1 };
  if (kind === 'cosine') {
    const angle = (Math.PI / 2) * t;
    return {
      a: Math.cos(angle),
      b: Math.sin(angle),
      da: -(Math.PI / 2) * Math.sin(angle),
      db: (Math.PI / 2) * Math.cos(angle),
    };
  }
  if (kind === 'vp') {
    // Variance-preserving with a linear data coefficient: a = sqrt(1 - t^2),
    // so a^2 + b^2 = 1. The price is at the end: a'(t) = -t / sqrt(1 - t^2)
    // diverges as t -> 1, so the conditional velocity is singular there even
    // though the path itself lands exactly on the data.
    const a = Math.sqrt(Math.max(0, 1 - t * t));
    return { a, b: t, da: a === 0 ? -Infinity : -t / a, db: 1 };
  }
  throw new Error(`unknown path ${kind}`);
}

export function pathPoint(kind, t, x0, x1) {
  const { a, b } = pathCoefficients(kind, t);
  return a * x0 + b * x1;
}

export function conditionalVelocity(kind, t, x0, x1) {
  const { da, db } = pathCoefficients(kind, t);
  return da * x0 + db * x1;
}

// ------------------------------------------------------- normal helpers ----
export function normalCdf(x) {
  // Abramowitz-Stegun 7.1.26 via erf; |error| < 1.5e-7, plenty for masses.
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * ax);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return 0.5 * (1 + sign * erf);
}

export function normalQuantile(p) {
  // Acklam's rational approximation, |error| < 1.2e-9 in x.
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285984469534e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239e0];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838e0, -2.549732539343734e0, 4.374664141464968e0, 2.938163982698783e0];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996e0, 3.754408661907416e0];
  const plow = 0.02425;
  if (p < plow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - plow) return -normalQuantile(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
    / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

export const sigmoid = (u) => 1 / (1 + Math.exp(-u));
export const logit = (t) => Math.log(t / (1 - t));

// --------------------------------------------------------- logit-normal ----
// Training times t = sigmoid(u), u ~ N(mu, sigma^2), as SD3 samples them.
// The median is sigmoid(mu); the mode is not — the Jacobian 1/(t(1-t))
// shifts it, and for sigma > sqrt(2) the density is bimodal with a dip in
// the middle, the opposite of what the sampler is for.
export function logitNormalPdf(t, mu = 0, sigma = 1) {
  if (t <= 0 || t >= 1) return 0;
  const z = (logit(t) - mu) / sigma;
  return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI) * t * (1 - t));
}

export function logitNormalCdf(t, mu = 0, sigma = 1) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return normalCdf((logit(t) - mu) / sigma);
}

export function logitNormalMass(lo, hi, mu = 0, sigma = 1) {
  return logitNormalCdf(hi, mu, sigma) - logitNormalCdf(lo, mu, sigma);
}

export const logitNormalMedian = (mu = 0) => sigmoid(mu);

// Modes solve u = mu - sigma^2 * (1 - 2 * sigmoid(u)) for u = logit(t).
// Scan + bisection finds every root, so bimodality is reported, not hidden.
export function logitNormalModes(mu = 0, sigma = 1) {
  const gap = (u) => mu - sigma * sigma * (1 - 2 * sigmoid(u)) - u;
  const modes = [];
  const lo = -14;
  const hi = 14;
  const cells = 560;
  let prevU = lo;
  let prevGap = gap(lo);
  for (let i = 1; i <= cells; i += 1) {
    const u = lo + ((hi - lo) * i) / cells;
    const g = gap(u);
    if (prevGap === 0 || g * prevGap < 0) {
      let [a, b] = [prevU, u];
      for (let step = 0; step < 80; step += 1) {
        const mid = (a + b) / 2;
        if (gap(a) * gap(mid) <= 0) b = mid;
        else a = mid;
      }
      // A root is a mode only where the density actually peaks; with three
      // roots the middle one is the dip. Keep roots whose neighbours are lower.
      const t = sigmoid((a + b) / 2);
      const here = logitNormalPdf(t, mu, sigma);
      if (here >= logitNormalPdf(Math.max(1e-9, t - 0.01), mu, sigma)
        && here >= logitNormalPdf(Math.min(1 - 1e-9, t + 0.01), mu, sigma)) modes.push(t);
    }
    prevU = u;
    prevGap = g;
  }
  return modes;
}

// ------------------------------------------------------------- exact toy ----
// Data is two atoms, x1 = +1 or -1 with equal weight; noise x0 ~ N(0, 1).
// On the linear path the marginal velocity the model must learn,
// v(x, t) = E[x1 - x0 | x_t = x], is closed form under both couplings:
//   independent: v = (tanh(x t / (1-t)^2) - x) / (1 - t)
//   optimal transport (x1 = sign(x0), the monotone 1-D coupling):
//                v = (sign(x) - x) / (1 - t), constant along each trajectory.
// "OT" is a property of the coupling, not of the path: every conditional
// path above is the same straight segment either way.
export function toyVelocity(x, t, coupling = 'independent') {
  if (t >= 1) return Math.sign(x) - x; // finite endpoint convention for solvers
  if (coupling === 'ot') return x === 0 ? 0 : (Math.sign(x) - x) / (1 - t);
  return (Math.tanh((x * t) / (1 - t) ** 2) - x) / (1 - t);
}

export function integrateToy(x0, steps, method = 'euler', coupling = 'independent') {
  let x = x0;
  const dt = 1 / steps;
  for (let step = 0; step < steps; step += 1) {
    const t = step * dt;
    const k1 = toyVelocity(x, t, coupling);
    if (method === 'heun') {
      const k2 = toyVelocity(x + dt * k1, t + dt, coupling);
      x += (dt / 2) * (k1 + k2);
    } else {
      x += dt * k1;
    }
  }
  return x;
}

// Deterministic noise quantiles: no seed, no sampling noise in any readout.
export function toyQuantiles(count = 2000) {
  return Array.from({ length: count }, (_, i) => normalQuantile((i + 0.5) / count));
}

// Wasserstein-1 distance from the landed distribution to the data {+-1}:
// match sorted landings against the target quantiles, half at each atom.
export function toyLandingW1(steps, method = 'euler', coupling = 'independent', count = 2000) {
  const landed = toyQuantiles(count)
    .map((x0) => integrateToy(x0, steps, method, coupling))
    .sort((a, b) => a - b);
  let total = 0;
  landed.forEach((x, i) => { total += Math.abs(x - (i < count / 2 ? -1 : 1)); });
  return total / count;
}

// Mean extra distance the exact marginal trajectory travels beyond the
// straight chord from start to end. Zero means every trajectory is straight.
export function toyBend(coupling = 'independent', count = 401, steps = 200) {
  const dt = 1 / steps;
  let total = 0;
  toyQuantiles(count).forEach((x0) => {
    let x = x0;
    let length = 0;
    for (let step = 0; step < steps; step += 1) {
      const t = step * dt;
      const k1 = toyVelocity(x, t, coupling);
      const k2 = toyVelocity(x + (dt / 2) * k1, t + dt / 2, coupling);
      const k3 = toyVelocity(x + (dt / 2) * k2, t + dt / 2, coupling);
      const k4 = toyVelocity(x + dt * k3, Math.min(1, t + dt), coupling);
      const next = x + (dt / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
      length += Math.abs(next - x);
      x = next;
    }
    total += length - Math.abs(x - x0);
  });
  return total / count;
}

// Mean pair travel E|x1 - x0| under each coupling, on the quantile grid.
export function toyTravel(coupling = 'independent', count = 2000) {
  const grid = toyQuantiles(count);
  let total = 0;
  grid.forEach((x0, i) => {
    const x1 = coupling === 'ot' ? Math.sign(x0) : (i % 2 === 0 ? 1 : -1);
    total += Math.abs(x1 - x0);
  });
  return total / count;
}

// Exact marginal trajectory points for plotting, RK4 on a fine grid.
export function toyTrajectory(x0, coupling = 'independent', steps = 60) {
  const dt = 1 / steps;
  const points = [[0, x0]];
  let x = x0;
  for (let step = 0; step < steps; step += 1) {
    const t = step * dt;
    const k1 = toyVelocity(x, t, coupling);
    const k2 = toyVelocity(x + (dt / 2) * k1, t + dt / 2, coupling);
    const k3 = toyVelocity(x + (dt / 2) * k2, t + dt / 2, coupling);
    const k4 = toyVelocity(x + dt * k3, Math.min(1, t + dt), coupling);
    x += (dt / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    points.push([t + dt, x]);
  }
  return points;
}

// ------------------------------------------------- pairing (showpiece) ----
// Matches every start with one end; the result is always a permutation.
// `nearest` keeps swapping partners while a swap shortens the total squared
// distance. That approaches the optimal-transport pairing but is capped at
// `sweeps` passes and is not exact OT — `capped` says when the cap bit.
export function pairPointsDetailed(from, to, pairing, seed, sweeps) {
  const count = from.length / 2;
  const random = createRandom(seed);
  const partner = Array.from({ length: count }, (_, index) => index);
  for (let index = count - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [partner[index], partner[other]] = [partner[other], partner[index]];
  }
  let swaps = 0;
  let sweepsUsed = 0;
  let capped = false;
  if (pairing === 'nearest') {
    for (let sweep = 0; sweep < sweeps; sweep += 1) {
      sweepsUsed = sweep + 1;
      let sweepSwaps = 0;
      for (let a = 0; a < count; a += 1) {
        const ax = from[a * 2];
        const ay = from[a * 2 + 1];
        for (let b = a + 1; b < count; b += 1) {
          const pa = partner[a];
          const pb = partner[b];
          const now = (ax - to[pa * 2]) ** 2 + (ay - to[pa * 2 + 1]) ** 2
            + (from[b * 2] - to[pb * 2]) ** 2 + (from[b * 2 + 1] - to[pb * 2 + 1]) ** 2;
          const swapped = (ax - to[pb * 2]) ** 2 + (ay - to[pb * 2 + 1]) ** 2
            + (from[b * 2] - to[pa * 2]) ** 2 + (from[b * 2 + 1] - to[pa * 2 + 1]) ** 2;
          if (swapped < now - 1e-9) {
            partner[a] = pb;
            partner[b] = pa;
            sweepSwaps += 1;
          }
        }
      }
      swaps += sweepSwaps;
      if (sweepSwaps === 0) break;
      if (sweep === sweeps - 1) capped = true;
    }
  }
  const pairs = new Float32Array(count * 4);
  for (let index = 0; index < count; index += 1) {
    pairs.set([from[index * 2], from[index * 2 + 1], to[partner[index] * 2], to[partner[index] * 2 + 1]], index * 4);
  }
  return { pairs, partner, swaps, sweepsUsed, capped };
}

export function pairPoints(from, to, pairing, seed, sweeps) {
  return pairPointsDetailed(from, to, pairing, seed, sweeps).pairs;
}

export function averageTravel(pairs) {
  let total = 0;
  for (let index = 0; index < pairs.length; index += 4) {
    total += Math.hypot(pairs[index + 2] - pairs[index], pairs[index + 3] - pairs[index + 1]);
  }
  return total / (pairs.length / 4);
}

// The velocity flow matching learns, estimated from example pairs: the
// kernel-weighted average of pair velocities near this point at this time.
// The bandwidth is a smoothing choice, not a trained network.
export function pairVelocity([x, y], moment, pairs, bandwidth) {
  const count = pairs.length / 4;
  let top = -Infinity;
  for (let index = 0; index < count; index += 1) {
    const px = pairs[index * 4] + moment * (pairs[index * 4 + 2] - pairs[index * 4]);
    const py = pairs[index * 4 + 1] + moment * (pairs[index * 4 + 3] - pairs[index * 4 + 1]);
    const logitWeight = -((x - px) ** 2 + (y - py) ** 2) / (2 * bandwidth ** 2);
    if (logitWeight > top) top = logitWeight;
  }
  let total = 0;
  let vx = 0;
  let vy = 0;
  for (let index = 0; index < count; index += 1) {
    const px = pairs[index * 4] + moment * (pairs[index * 4 + 2] - pairs[index * 4]);
    const py = pairs[index * 4 + 1] + moment * (pairs[index * 4 + 3] - pairs[index * 4 + 1]);
    const weight = Math.exp(-((x - px) ** 2 + (y - py) ** 2) / (2 * bandwidth ** 2) - top);
    total += weight;
    vx += weight * (pairs[index * 4 + 2] - pairs[index * 4]);
    vy += weight * (pairs[index * 4 + 3] - pairs[index * 4 + 1]);
  }
  return [vx / total, vy / total];
}

// CPU twin of the showpiece's GPU Euler integration, for measured readouts:
// land a subset of starts and report chamfer distance to the target cloud
// plus the mean extra path length beyond each chord (straightness).
export function chamferDistance(a, b) {
  const nearestMean = (from, to) => {
    let total = 0;
    for (let i = 0; i < from.length; i += 2) {
      let best = Infinity;
      for (let j = 0; j < to.length; j += 2) {
        const d = (from[i] - to[j]) ** 2 + (from[i + 1] - to[j + 1]) ** 2;
        if (d < best) best = d;
      }
      total += Math.sqrt(best);
    }
    return total / (from.length / 2);
  };
  return (nearestMean(a, b) + nearestMean(b, a)) / 2;
}

export function landingStats(starts, pairs, steps, bandwidth, target) {
  const count = starts.length / 2;
  const positions = Float32Array.from(starts);
  const lengths = new Float64Array(count);
  const dt = 1 / steps;
  for (let step = 0; step < steps; step += 1) {
    const t = step * dt;
    for (let i = 0; i < count; i += 1) {
      const [vx, vy] = pairVelocity([positions[i * 2], positions[i * 2 + 1]], t, pairs, bandwidth);
      positions[i * 2] += dt * vx;
      positions[i * 2 + 1] += dt * vy;
      lengths[i] += dt * Math.hypot(vx, vy);
    }
  }
  let excess = 0;
  for (let i = 0; i < count; i += 1) {
    excess += lengths[i] - Math.hypot(positions[i * 2] - starts[i * 2], positions[i * 2 + 1] - starts[i * 2 + 1]);
  }
  return {
    landed: positions,
    chamfer: chamferDistance(positions, target),
    excessLength: excess / count,
    meanLength: lengths.reduce((sum, value) => sum + value, 0) / count,
  };
}
