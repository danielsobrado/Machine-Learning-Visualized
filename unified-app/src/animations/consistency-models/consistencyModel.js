// Consistency models on an exact seeded toy.
//
// Data: a 2D four-mode Gaussian mixture with unequal weights, so mode
// coverage is measurable against ground truth. The teacher is the
// probability-flow ODE of the EDM-style noising x = x0 + sigma * z,
// integrated with Heun steps; its denoiser D(x, sigma) = E[x0 | x] is
// analytic for a Gaussian mixture, so the teacher is exact up to solver
// error, which the lesson measures by step count.
//
// The consistency function f(x, sigma) uses the EDM preconditioning
//   f(x, sigma) = cSkip(sigma) * x + cOut(sigma) * F(cIn(sigma) * x, log sigma)
// which enforces the boundary condition f(x, eps) = x exactly, for any F.
// F is a disclosed toy approximator: a linear readout on fixed seeded
// random Fourier features, fitted by consistency distillation in its
// fitted-iteration form. Each round regresses f at sigma_{n+1} onto the
// previous round's f evaluated at the teacher-stepped point at sigma_n
// (adjacent levels of a Karras schedule), solved by weighted ridge
// regression instead of SGD on a neural network. It is not a trained
// image model; every quality number is measured against the true mixture
// on paired seeds. Evaluation may read ground truth; the method never does.

export const TOY = Object.freeze({
  seed: 20261231,
  modes: Object.freeze([
    Object.freeze({ weight: 0.4, center: Object.freeze([-1.6, -1.6]) }),
    Object.freeze({ weight: 0.3, center: Object.freeze([1.6, -1.6]) }),
    Object.freeze({ weight: 0.2, center: Object.freeze([1.6, 1.6]) }),
    Object.freeze({ weight: 0.1, center: Object.freeze([-1.6, 1.6]) }),
  ]),
  componentSd: 0.35,
  eps: 0.002,
  sigmaMax: 16,
  scheduleLevels: 18,
  scheduleRho: 7,
  features: 160,
  pointsPerRound: 5000,
  rounds: 14,
  ridgeLambda: 0.3,
  evalSamples: 1500,
});

// Per-coordinate data sd: sqrt(E[center^2] + component variance).
export const SIGMA_DATA = Math.sqrt(1.6 ** 2 + TOY.componentSd ** 2);

export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(random) {
  let u = 0; let v = 0;
  while (!u) u = random();
  while (!v) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function sampleData(random) {
  let u = random(); let k = 0;
  while (u > TOY.modes[k].weight) { u -= TOY.modes[k].weight; k += 1; }
  const { center } = TOY.modes[k];
  return [
    center[0] + TOY.componentSd * gaussian(random),
    center[1] + TOY.componentSd * gaussian(random),
  ];
}

// Analytic denoiser E[x0 | x, sigma] for the mixture. Responsibilities use
// the convolved variance componentSd^2 + sigma^2; each component's
// posterior mean shrinks x toward its center.
export function denoiser(x, sigma) {
  const variance = TOY.componentSd ** 2 + sigma ** 2;
  const shrink = TOY.componentSd ** 2 / variance;
  const logWeights = TOY.modes.map(({ weight, center }) => (
    Math.log(weight)
    - ((x[0] - center[0]) ** 2 + (x[1] - center[1]) ** 2) / (2 * variance)
  ));
  const max = Math.max(...logWeights);
  let total = 0; const out = [0, 0];
  TOY.modes.forEach(({ center }, i) => {
    const w = Math.exp(logWeights[i] - max);
    total += w;
    out[0] += w * (center[0] + shrink * (x[0] - center[0]));
    out[1] += w * (center[1] + shrink * (x[1] - center[1]));
  });
  return [out[0] / total, out[1] / total];
}

// Probability-flow ODE derivative dx/dsigma = (x - D(x, sigma)) / sigma.
export function pfOdeDerivative(x, sigma) {
  const d = denoiser(x, sigma);
  return [(x[0] - d[0]) / sigma, (x[1] - d[1]) / sigma];
}

// One Heun step of the teacher from sigmaHi down to sigmaLo. At the last
// level the corrector is skipped (the derivative is singular at eps),
// matching EDM practice.
export function teacherStep(x, sigmaHi, sigmaLo) {
  const d = pfOdeDerivative(x, sigmaHi);
  const euler = [x[0] + (sigmaLo - sigmaHi) * d[0], x[1] + (sigmaLo - sigmaHi) * d[1]];
  if (sigmaLo <= TOY.eps * 1.0001) return euler;
  const d2 = pfOdeDerivative(euler, sigmaLo);
  return [
    x[0] + (sigmaLo - sigmaHi) * (d[0] + d2[0]) / 2,
    x[1] + (sigmaLo - sigmaHi) * (d[1] + d2[1]) / 2,
  ];
}

// Karras schedule: levels from sigmaMax down to eps, rho spacing.
export function karrasSchedule(levels = TOY.scheduleLevels) {
  const { sigmaMax, eps, scheduleRho: rho } = TOY;
  return Array.from({ length: levels }, (_, i) => (
    sigmaMax ** (1 / rho) + (i / (levels - 1)) * (eps ** (1 / rho) - sigmaMax ** (1 / rho))
  ) ** rho);
}

// Teacher sampling: DDIM-style Euler steps of the PF-ODE on a Karras
// grid, one denoiser evaluation per step, so step counts are directly
// comparable with consistency-model evaluations. (Distillation above
// uses a Heun step between adjacent levels, as in Song et al.; sampling
// the teacher is kept to one evaluation per step for a fair budget.)
export function teacherFrom(xStart, steps, { trajectory = false } = {}) {
  let x = [...xStart];
  const schedule = karrasSchedule(steps + 1);
  const points = trajectory ? [[...x]] : null;
  for (let i = 0; i < steps; i += 1) {
    const d = pfOdeDerivative(x, schedule[i]);
    x = [x[0] + (schedule[i + 1] - schedule[i]) * d[0],
      x[1] + (schedule[i + 1] - schedule[i]) * d[1]];
    if (points) points.push([...x]);
  }
  return trajectory ? { endpoint: x, points } : x;
}

export function teacherSample(z, steps, options) {
  return teacherFrom([TOY.sigmaMax * z[0], TOY.sigmaMax * z[1]], steps, options);
}

// EDM preconditioning coefficients. cSkip(eps) = 1 and cOut(eps) = 0, so
// the boundary condition f(x, eps) = x holds for every approximator F.
export const cSkip = (sigma) => SIGMA_DATA ** 2 / ((sigma - TOY.eps) ** 2 + SIGMA_DATA ** 2);
export const cOut = (sigma) => (SIGMA_DATA * (sigma - TOY.eps))
  / Math.sqrt(SIGMA_DATA ** 2 + sigma ** 2);
export const cIn = (sigma) => 1 / Math.sqrt(SIGMA_DATA ** 2 + sigma ** 2);

// Fixed seeded random Fourier features of (cIn * x, scaled log sigma),
// two frequency scales so both the smooth bulk and the sharper mode
// boundaries are representable.
const FEATURES = (() => {
  const random = createRandom(TOY.seed ^ 0x9e3779b9);
  const weights = []; const phases = [];
  for (let j = 0; j < TOY.features; j += 1) {
    const scale = j % 2 ? 3.0 : 1.2;
    weights.push([gaussian(random) * scale, gaussian(random) * scale, gaussian(random) * 1.4]);
    phases.push(random() * 2 * Math.PI);
  }
  return { weights, phases };
})();

export function features(x, sigma) {
  const c = cIn(sigma);
  const logSigma = (Math.log(sigma / TOY.eps) / Math.log(TOY.sigmaMax / TOY.eps)) * 2 - 1;
  const input = [c * x[0], c * x[1], logSigma];
  const out = new Float64Array(TOY.features + 1);
  out[0] = 1;
  const norm = Math.sqrt(2 / TOY.features);
  for (let j = 0; j < TOY.features; j += 1) {
    const w = FEATURES.weights[j];
    out[j + 1] = Math.cos(w[0] * input[0] + w[1] * input[1] + w[2] * input[2]
      + FEATURES.phases[j]) * norm;
  }
  return out;
}

// Build f from readout coefficients (one [fx, fy] pair per feature).
export function consistencyFunction(coefficients) {
  return (x, sigma) => {
    const phi = features(x, sigma);
    let fx = 0; let fy = 0;
    for (let j = 0; j < phi.length; j += 1) {
      fx += phi[j] * coefficients[j][0];
      fy += phi[j] * coefficients[j][1];
    }
    const skip = cSkip(sigma); const out = cOut(sigma);
    return [skip * x[0] + out * fx, skip * x[1] + out * fy];
  };
}

// Weighted ridge regression, normal equations with Gaussian elimination.
// Weights are cOut(sigma)^2, so the loss is measured on f itself rather
// than on the raw readout F, whose target blows up as sigma -> eps.
function ridgeSolve(phiRows, targets, weights, lambda) {
  const p = phiRows[0].length;
  const a = Array.from({ length: p }, () => new Float64Array(p + 2));
  for (let i = 0; i < phiRows.length; i += 1) {
    const phi = phiRows[i]; const w = weights[i];
    for (let r = 0; r < p; r += 1) {
      const wr = w * phi[r]; const row = a[r];
      for (let c = r; c < p; c += 1) row[c] += wr * phi[c];
      row[p] += wr * targets[i][0];
      row[p + 1] += wr * targets[i][1];
    }
  }
  for (let r = 0; r < p; r += 1) {
    for (let c = r + 1; c < p; c += 1) a[c][r] = a[r][c];
  }
  for (let r = 0; r < p; r += 1) a[r][r] += lambda;
  for (let c = 0; c < p; c += 1) {
    let pivot = c;
    for (let r = c + 1; r < p; r += 1) {
      if (Math.abs(a[r][c]) > Math.abs(a[pivot][c])) pivot = r;
    }
    [a[c], a[pivot]] = [a[pivot], a[c]];
    const d = a[c][c];
    for (let j = c; j < p + 2; j += 1) a[c][j] /= d;
    for (let r = 0; r < p; r += 1) {
      if (r === c) continue;
      const factor = a[r][c];
      if (!factor) continue;
      for (let j = c; j < p + 2; j += 1) a[r][j] -= factor * a[c][j];
    }
  }
  return a.map((row) => [row[p], row[p + 1]]);
}

// One fitted consistency-distillation round: sample adjacent schedule
// levels, step the noisy point with the teacher, and regress f at the
// higher level onto the target network's output at the lower level.
function distillationRound(targetCoefficients, seed) {
  const target = consistencyFunction(targetCoefficients);
  const random = createRandom(seed);
  const schedule = karrasSchedule();
  const phiRows = []; const targets = []; const weights = [];
  for (let i = 0; i < TOY.pointsPerRound; i += 1) {
    const n = Math.floor(random() * (schedule.length - 1));
    const sigmaHi = schedule[n]; const sigmaLo = schedule[n + 1];
    const x0 = sampleData(random);
    const x = [x0[0] + sigmaHi * gaussian(random), x0[1] + sigmaHi * gaussian(random)];
    const stepped = teacherStep(x, sigmaHi, sigmaLo);
    const goal = target(stepped, sigmaLo);
    const skip = cSkip(sigmaHi); const out = cOut(sigmaHi);
    phiRows.push(features(x, sigmaHi));
    targets.push([(goal[0] - skip * x[0]) / out, (goal[1] - skip * x[1]) / out]);
    weights.push(out ** 2);
  }
  return ridgeSolve(phiRows, targets, weights, TOY.ridgeLambda);
}

// Train from the zero readout (f = cSkip * x, which knows nothing) and
// keep every round's coefficients, so the lesson can show the bootstrap.
export function trainConsistency(rounds = TOY.rounds) {
  let coefficients = Array.from({ length: TOY.features + 1 }, () => [0, 0]);
  const snapshots = [];
  for (let round = 0; round < rounds; round += 1) {
    coefficients = distillationRound(coefficients, TOY.seed + round * 7919);
    snapshots.push(coefficients);
  }
  return snapshots;
}

// Consistency-model sampling: one evaluation at sigmaMax, then optionally
// renoise to each tau and re-apply f (Song et al.'s multistep sampling).
// `renoise` supplies the paired noise draws, one [zx, zy] per tau.
export function consistencySample(f, z, taus = [], renoise = []) {
  let x = f([TOY.sigmaMax * z[0], TOY.sigmaMax * z[1]], TOY.sigmaMax);
  taus.forEach((tau, i) => {
    const noise = renoise[i] ?? [0, 0];
    x = f([x[0] + tau * noise[0], x[1] + tau * noise[1]], tau);
  });
  return x;
}

// Ground-truth evaluation (evaluation only; the method never reads this):
// nearest-mode shares against the true weights, median distance to the
// nearest mode center, and the fraction landing within 3 component sds
// of a center ("on a mode").
export function evaluateSamples(samples) {
  const shares = TOY.modes.map(() => 0);
  const distances = [];
  let onMode = 0;
  for (const x of samples) {
    let best = 0; let bestDistance = Infinity;
    TOY.modes.forEach(({ center }, k) => {
      const d = Math.hypot(x[0] - center[0], x[1] - center[1]);
      if (d < bestDistance) { bestDistance = d; best = k; }
    });
    shares[best] += 1;
    distances.push(bestDistance);
    if (bestDistance <= 3 * TOY.componentSd) onMode += 1;
  }
  distances.sort((a, b) => a - b);
  const n = samples.length;
  const shareFractions = shares.map((s) => s / n);
  return {
    shares: shareFractions,
    shareL1: shareFractions.reduce(
      (sum, s, k) => sum + Math.abs(s - TOY.modes[k].weight), 0,
    ),
    medianNearestDistance: distances[Math.floor(n / 2)],
    onModeFraction: onMode / n,
  };
}

// Paired evaluation draws: the same initial noise (and renoise draws) for
// every sampler, so gaps measure method, not luck.
export function pairedDraws(count = TOY.evalSamples, seed = TOY.seed ^ 0x51ab) {
  const random = createRandom(seed);
  return Array.from({ length: count }, () => ({
    z: [gaussian(random), gaussian(random)],
    renoise: Array.from({ length: 7 }, () => [gaussian(random), gaussian(random)]),
  }));
}

// Renoise levels per NFE budget for multistep consistency sampling.
export const RENOISE_TAUS = Object.freeze({
  1: Object.freeze([]),
  2: Object.freeze([2]),
  3: Object.freeze([2, 0.5]),
  4: Object.freeze([4, 1.5, 0.4]),
  8: Object.freeze([6, 3, 1.2, 0.4, 0.1, 0.05, 0.02]),
});

let cachedLab = null;

// The full measured lab, computed once and shared by lesson and showpiece.
export function buildConsistencyLab() {
  if (cachedLab) return cachedLab;
  const snapshots = trainConsistency();
  const f = consistencyFunction(snapshots[snapshots.length - 1]);
  const draws = pairedDraws();

  const sweep = [1, 2, 3, 4, 8, 18].map((nfe) => ({
    nfe,
    consistency: nfe <= 8
      ? evaluateSamples(draws.map((d) => consistencySample(f, d.z, RENOISE_TAUS[nfe], d.renoise)))
      : null,
    teacher: evaluateSamples(draws.map((d) => teacherSample(d.z, nfe))),
  }));

  // Bootstrap progress: one-step quality after selected rounds.
  const roundProgress = [1, 2, 4, 8, 14].map((round) => {
    const fr = consistencyFunction(snapshots[round - 1]);
    return {
      round,
      oneStep: evaluateSamples(draws.map((d) => consistencySample(fr, d.z))),
    };
  });

  // Consistency residual: how much f's answer moves between adjacent
  // schedule levels along true teacher trajectories (exact-marginal start).
  const gapRandom = createRandom(TOY.seed ^ 0x77c1);
  const schedule = karrasSchedule();
  let gapSum = 0; let gapCount = 0;
  for (let i = 0; i < 160; i += 1) {
    const x0 = sampleData(gapRandom);
    let x = [x0[0] + TOY.sigmaMax * gaussian(gapRandom),
      x0[1] + TOY.sigmaMax * gaussian(gapRandom)];
    let previous = null;
    for (let n = 0; n < schedule.length; n += 1) {
      const answer = f(x, schedule[n]);
      if (previous) {
        gapSum += Math.hypot(answer[0] - previous[0], answer[1] - previous[1]);
        gapCount += 1;
      }
      previous = answer;
      if (n < schedule.length - 1) x = teacherStep(x, schedule[n], schedule[n + 1]);
    }
  }

  // Start-distribution mismatch: teacher from pure noise (generation) vs
  // teacher from the exact marginal x0 + sigmaMax * z, same step count.
  const marginalRandom = createRandom(TOY.seed ^ 0x33d5);
  const marginalSamples = Array.from({ length: TOY.evalSamples }, () => {
    const x0 = sampleData(marginalRandom);
    return teacherFrom([x0[0] + TOY.sigmaMax * gaussian(marginalRandom),
      x0[1] + TOY.sigmaMax * gaussian(marginalRandom)], 40);
  });

  cachedLab = {
    snapshots,
    f,
    draws,
    sweep,
    roundProgress,
    consistencyGap: gapSum / gapCount,
    teacherExactMarginal: evaluateSamples(marginalSamples),
    trueWeights: TOY.modes.map((m) => m.weight),
  };
  return cachedLab;
}
