// Exact-ground-truth MCMC laboratory. Target: an equal mixture of two
// Gaussians in 2-D (modes at x = +/-2.5), so the true mean, variance and mode
// weight are known analytically and by grid integration. Samplers are the
// real algorithms (random-walk Metropolis, Gibbs on a correlated Gaussian,
// HMC with leapfrog) run from a fixed seed; nothing is scripted.

export const MCMC_MODES = [-2.5, 2.5];
export const MCMC_MODE_SD = 0.6;
export const MCMC_STEPS = 4000;

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function gauss(rand) {
  let u = 0;
  while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

// Unnormalised log density of the two-mode mixture.
export function logTarget([x, y]) {
  const terms = MCMC_MODES.map((m) => -((x - m) ** 2 + y ** 2) / (2 * MCMC_MODE_SD ** 2));
  const top = Math.max(...terms);
  return top + Math.log(0.5 * Math.exp(terms[0] - top) + 0.5 * Math.exp(terms[1] - top));
}
export function gradLogTarget([x, y]) {
  const w = MCMC_MODES.map((m) => Math.exp(-((x - m) ** 2 + y ** 2) / (2 * MCMC_MODE_SD ** 2)));
  const total = w[0] + w[1];
  const gx = (w[0] * (MCMC_MODES[0] - x) + w[1] * (MCMC_MODES[1] - x)) / total / MCMC_MODE_SD ** 2;
  return [gx, -y / MCMC_MODE_SD ** 2];
}

// Grid ground truth over the stated box.
export function gridTruth() {
  const n = 161;
  const lo = -5;
  const hi = 5;
  const h = (hi - lo) / (n - 1);
  let mass = 0; let mx = 0; let vx = 0; let right = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      const x = lo + i * h;
      const y = lo + j * h;
      const p = Math.exp(logTarget([x, y]));
      mass += p; mx += p * x; vx += p * x * x;
      if (x > 0) right += p;
    }
  }
  const mean = mx / mass;
  return { mean, variance: vx / mass - mean * mean, rightWeight: right / mass };
}

export function acceptProb(logRatio) {
  return Math.min(1, Math.exp(logRatio));
}

// Effective sample size from autocorrelations (initial positive sequence).
export function effectiveSampleSize(series) {
  const n = series.length;
  if (n < 4) throw new Error('series too short for ESS');
  const mean = series.reduce((a, b) => a + b, 0) / n;
  const dev = series.map((v) => v - mean);
  const var0 = dev.reduce((a, b) => a + b * b, 0) / n;
  if (!(var0 > 0)) return 0;
  let tau = 1;
  for (let lag = 1; lag < n; lag += 1) {
    let cov = 0;
    for (let i = 0; i + lag < n; i += 1) cov += dev[i] * dev[i + lag];
    const rho = cov / (n - lag) / var0;
    if (rho <= 0) break;
    tau += 2 * rho;
  }
  return Math.min(n, n / tau);
}

function summarise(chain, accepted, proposals) {
  const xs = chain.map((p) => p[0]);
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  let switches = 0;
  for (let i = 1; i < xs.length; i += 1) if ((xs[i] > 0) !== (xs[i - 1] > 0)) switches += 1;
  return {
    chain,
    acceptance: accepted / proposals,
    ess: effectiveSampleSize(xs),
    meanX: mean,
    rightShare: xs.filter((x) => x > 0).length / xs.length,
    switches,
  };
}

export function runMetropolis({ proposalSd = 1.2, steps = MCMC_STEPS, seed = 7, start = [-2.5, 0] } = {}) {
  if (!(proposalSd > 0)) throw new Error('proposalSd must be positive');
  const rand = rng(seed);
  let cur = [...start];
  let curLog = logTarget(cur);
  const chain = [];
  let accepted = 0;
  for (let i = 0; i < steps; i += 1) {
    const next = [cur[0] + proposalSd * gauss(rand), cur[1] + proposalSd * gauss(rand)];
    const nextLog = logTarget(next);
    if (rand() < acceptProb(nextLog - curLog)) {
      cur = next; curLog = nextLog; accepted += 1;
    }
    chain.push([...cur]);
  }
  return summarise(chain, accepted, steps);
}

// Gibbs on a correlated standard Gaussian: exact conditionals, so every
// draw is accepted; correlation rho makes the chain crawl along the ridge.
export function runGibbs({ rho = 0.95, steps = MCMC_STEPS, seed = 7 } = {}) {
  if (!(Math.abs(rho) < 1)) throw new Error('rho must be in (-1, 1)');
  const rand = rng(seed);
  const condSd = Math.sqrt(1 - rho * rho);
  let x = 0; let y = 0;
  const chain = [];
  for (let i = 0; i < steps; i += 1) {
    x = rho * y + condSd * gauss(rand);
    y = rho * x + condSd * gauss(rand);
    chain.push([x, y]);
  }
  return { ...summarise(chain, steps, steps), rho };
}

// HMC on the mixture with leapfrog integration. Energy error is reported,
// not hidden: large step size makes trajectories diverge and acceptance fall.
export function runHmc({ stepSize = 0.12, leapfrog = 12, steps = 1500, seed = 7, start = [-2.5, 0] } = {}) {
  if (!(stepSize > 0) || !(leapfrog >= 1)) throw new Error('stepSize/leapfrog invalid');
  const rand = rng(seed);
  let cur = [...start];
  let curLog = logTarget(cur);
  const chain = [];
  let accepted = 0;
  let energyErrors = [];
  for (let i = 0; i < steps; i += 1) {
    let q = [...cur];
    let p = [gauss(rand), gauss(rand)];
    const h0 = -curLog + 0.5 * (p[0] ** 2 + p[1] ** 2);
    let g = gradLogTarget(q);
    p = [p[0] + 0.5 * stepSize * g[0], p[1] + 0.5 * stepSize * g[1]];
    for (let l = 0; l < leapfrog; l += 1) {
      q = [q[0] + stepSize * p[0], q[1] + stepSize * p[1]];
      g = gradLogTarget(q);
      const w = l === leapfrog - 1 ? 0.5 : 1;
      p = [p[0] + w * stepSize * g[0], p[1] + w * stepSize * g[1]];
    }
    const nextLog = logTarget(q);
    const h1 = -nextLog + 0.5 * (p[0] ** 2 + p[1] ** 2);
    const dH = h1 - h0;
    if (Number.isFinite(dH)) energyErrors.push(Math.abs(dH));
    if (Number.isFinite(dH) && rand() < acceptProb(-dH)) {
      cur = q; curLog = nextLog; accepted += 1;
    }
    chain.push([...cur]);
  }
  energyErrors.sort((a, b) => a - b);
  return {
    ...summarise(chain, accepted, steps),
    medianEnergyError: energyErrors[Math.floor(energyErrors.length / 2)],
  };
}

// Classic Gelman-Rubin R-hat across chains (scalar series per chain).
export function rHat(chains) {
  const m = chains.length;
  const n = chains[0].length;
  const means = chains.map((c) => c.reduce((a, b) => a + b, 0) / n);
  const grand = means.reduce((a, b) => a + b, 0) / m;
  const between = (n / (m - 1)) * means.reduce((a, mu) => a + (mu - grand) ** 2, 0);
  const within = chains.reduce((acc, c, i) => acc
    + c.reduce((a, v) => a + (v - means[i]) ** 2, 0) / (n - 1), 0) / m;
  if (!(within > 0)) return Infinity;
  return Math.sqrt((((n - 1) / n) * within + between / n) / within);
}

export function buildMcmcLab({ proposalSd = 1.2, sampler = 'metropolis' } = {}) {
  if (!['metropolis', 'gibbs', 'hmc'].includes(sampler)) throw new Error(`unknown sampler: ${sampler}`);
  const truth = gridTruth();
  const main = sampler === 'metropolis'
    ? runMetropolis({ proposalSd })
    : sampler === 'gibbs' ? runGibbs({}) : runHmc({});
  // Proposal-scale sweep on the mixture, same seed and budget.
  const sweep = [0.15, 0.5, 1.2, 3].map((sd) => {
    const r = runMetropolis({ proposalSd: sd });
    return { sd, acceptance: r.acceptance, ess: r.ess, switches: r.switches, rightShare: r.rightShare };
  });
  const gibbsLo = runGibbs({ rho: 0 });
  const gibbsHi = runGibbs({ rho: 0.95 });
  const hmcFine = runHmc({ stepSize: 0.12 });
  const hmcCoarse = runHmc({ stepSize: 0.7 });
  // Mode trapping: four chains started in the left mode, tiny proposals.
  const trapped = [1, 2, 3, 4].map((seed) => runMetropolis({ proposalSd: 0.25, seed, start: [-2.5, 0] }));
  const dispersed = [[-2.5, 0], [2.5, 0], [-2.5, 1], [2.5, -1]].map(
    (start, i) => runMetropolis({ proposalSd: 0.25, seed: 11 + i, start }),
  );
  const rHatTrapped = rHat(trapped.map((c) => c.chain.map((p) => p[0])));
  const rHatDispersed = rHat(dispersed.map((c) => c.chain.map((p) => p[0])));
  // Thinning: keep every 10th draw of the default chain.
  const base = runMetropolis({ proposalSd: 1.2 });
  const thinned = base.chain.filter((_, i) => i % 10 === 0).map((p) => p[0]);
  // Burn-in: start far in the tail, mean of first 200 vs after discarding.
  const far = runMetropolis({ proposalSd: 1.2, start: [-6, 4] });
  const burn = {
    earlyMean: far.chain.slice(0, 200).reduce((a, p) => a + p[0], 0) / 200,
    lateMean: far.chain.slice(500).reduce((a, p) => a + p[0], 0) / (far.chain.length - 500),
  };
  return {
    truth, main, sweep,
    gibbs: { lo: gibbsLo, hi: gibbsHi },
    hmc: { fine: hmcFine, coarse: hmcCoarse },
    trapped: { rHat: rHatTrapped, rightShare: trapped[0].rightShare },
    dispersed: { rHat: rHatDispersed },
    thinning: { fullEss: base.ess, thinnedEss: effectiveSampleSize(thinned), kept: thinned.length },
    burn,
  };
}
