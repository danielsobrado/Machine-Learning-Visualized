// Exact generating-function toy. Conventions disclosed: PGF G(z)=E[z^X]
// for nonnegative integer X; MGF M(t)=E[e^{tX}]; CF phi(t)=E[e^{itX}].
// No silent caps: invalid inputs and divergent requests throw RangeError.
export const SHIPPED = Object.freeze({ n: 20, p: 0.3, threshold: 10, seed: 61 });

function check(cond, msg) { if (!cond) throw new RangeError(msg); }
function finite(x, name) { check(Number.isFinite(x), `${name} must be finite`); }
function prob(p, name = 'p') { finite(p, name); check(p >= 0 && p <= 1, `${name} must be in [0,1]`); }
function nonNegInt(n, name) { check(Number.isInteger(n) && n >= 0, `${name} must be a nonnegative integer`); }
function posInt(n, name) { check(Number.isInteger(n) && n > 0, `${name} must be a positive integer`); }

export function validatePmf(pmf) {
  check(Array.isArray(pmf) && pmf.length > 0, 'pmf must be a nonempty array');
  pmf.forEach((v) => { finite(v, 'pmf entry'); check(v >= 0, 'pmf entries must be nonnegative'); });
  const s = pmf.reduce((a, b) => a + b, 0);
  check(Math.abs(s - 1) < 1e-9, 'pmf must sum to 1');
  return pmf;
}
// Product of PGFs = convolution = pmf of sum of independent variables.
export function convolve(a, b) {
  validatePmf(a); validatePmf(b);
  const out = new Array(a.length + b.length - 1).fill(0);
  a.forEach((av, i) => b.forEach((bv, j) => { out[i + j] += av * bv; }));
  return out;
}
export function convolvePower(pmf, n) {
  validatePmf(pmf); nonNegInt(n, 'n');
  let out = [1];
  for (let i = 0; i < n; i += 1) out = convolve(out, pmf);
  return out;
}
export function binomialPmf(n, p) {
  nonNegInt(n, 'n'); prob(p);
  // Exact via repeated convolution of Bernoulli PGF (1-p+pz)^n.
  return convolvePower([1 - p, p], n);
}
export function poissonPmf(lambda, kmax) {
  finite(lambda, 'lambda'); check(lambda > 0, 'lambda must be positive');
  nonNegInt(kmax, 'kmax');
  const out = []; let term = Math.exp(-lambda);
  for (let k = 0; k <= kmax; k += 1) { out.push(term); term *= lambda / (k + 1); }
  return out; // truncated: sums to <1, caller must not treat as full pmf
}
export function pgfAt(pmf, z) {
  validatePmf(pmf); finite(z, 'z');
  return pmf.reduce((s, v, k) => s + v * z ** k, 0);
}
// Moments from derivatives at z=1: G'(1)=E X, G''(1)=E[X(X-1)].
export function pgfMoments(pmf) {
  validatePmf(pmf);
  const mean = pmf.reduce((s, v, k) => s + k * v, 0);
  const factorial2 = pmf.reduce((s, v, k) => s + k * (k - 1) * v, 0);
  const variance = factorial2 + mean - mean * mean;
  return { mean, factorial2, variance };
}
export function directMoments(pmf) {
  validatePmf(pmf);
  const mean = pmf.reduce((s, v, k) => s + k * v, 0);
  const variance = pmf.reduce((s, v, k) => s + (k - mean) ** 2 * v, 0);
  return { mean, variance };
}
export function tailProb(pmf, threshold) {
  validatePmf(pmf); nonNegInt(threshold, 'threshold');
  return pmf.slice(threshold).reduce((a, b) => a + b, 0);
}
// MGFs (closed forms). Cauchy/lognormal have no MGF for t!=0: throw, never fake.
export function mgfBinomial(n, p, t) {
  nonNegInt(n, 'n'); prob(p); finite(t, 't');
  return (1 - p + p * Math.exp(t)) ** n;
}
export function mgfPoisson(lambda, t) {
  finite(lambda, 'lambda'); check(lambda > 0, 'lambda must be positive'); finite(t, 't');
  return Math.exp(lambda * (Math.exp(t) - 1));
}
export function mgfNormal(mu, sigma, t) {
  finite(mu, 'mu'); finite(sigma, 'sigma'); check(sigma >= 0, 'sigma must be nonnegative'); finite(t, 't');
  return Math.exp(mu * t + 0.5 * sigma * sigma * t * t);
}
export function mgfCauchy(t) {
  finite(t, 't');
  if (t === 0) return 1;
  throw new RangeError('Cauchy MGF diverges for every t != 0; use its characteristic function');
}
export function mgfLognormal(t) {
  finite(t, 't');
  if (t === 0) return 1;
  if (t < 0) throw new RangeError('lognormal MGF for t<0 has no elementary closed form here; not approximated silently');
  throw new RangeError('lognormal MGF diverges for t > 0 despite all moments existing');
}
// Lognormal moment series terms t^k E[X^k]/k! for sigma=1: they grow, so series diverges.
export function lognormalSeriesTerm(t, k) {
  finite(t, 't'); nonNegInt(k, 'k');
  let logFact = 0; for (let i = 2; i <= k; i += 1) logFact += Math.log(i);
  return Math.exp(k * Math.log(Math.abs(t)) + (k * k) / 2 - logFact) * (t < 0 && k % 2 ? -1 : 1);
}
// Characteristic functions always exist (|phi|<=1).
export function cfCauchy(t) { finite(t, 't'); return Math.exp(-Math.abs(t)); } // real, even
export function cfNormal(mu, sigma, t) {
  finite(mu, 'mu'); finite(sigma, 'sigma'); check(sigma >= 0, 'sigma must be nonnegative'); finite(t, 't');
  const mag = Math.exp(-0.5 * sigma * sigma * t * t);
  return { re: mag * Math.cos(mu * t), im: mag * Math.sin(mu * t) };
}
// CLT via CF: X = Exp(1)-1 (mean 0, var 1), phi_X(u)=e^{-iu}/(1-iu).
// Standardized sum CF = phi_X(t/sqrt(n))^n -> e^{-t^2/2}. Max error on grid.
export function cltCfError(n, tMax = 3, grid = 601) {
  posInt(n, 'n'); finite(tMax, 'tMax'); check(tMax > 0, 'tMax must be positive');
  posInt(grid, 'grid'); check(grid >= 2, 'grid must be at least 2');
  let maxError = 0; let atT = 0;
  for (let i = 0; i < grid; i += 1) {
    const t = -tMax + (2 * tMax * i) / (grid - 1);
    const u = t / Math.sqrt(n);
    // log phi_X(u) = -iu - log(1-iu); multiply by n, exponentiate
    const logMag = -0.5 * n * Math.log(1 + u * u);
    const phase = n * (-u + Math.atan(u));
    const re = Math.exp(logMag) * Math.cos(phase);
    const im = Math.exp(logMag) * Math.sin(phase);
    const err = Math.hypot(re - Math.exp(-t * t / 2), im);
    if (err > maxError) { maxError = err; atT = t; }
  }
  return { n, maxError, atT };
}
// Chernoff: min over t>0 of exp(-t n a) M(t)^n for Bernoulli mean; optimum closed form.
export function chernoffBernoulli(n, p, a) {
  posInt(n, 'n'); prob(p); check(p > 0 && p < 1, 'p must be in (0,1) for Chernoff');
  finite(a, 'a'); check(a > p && a < 1, 'a must satisfy p < a < 1');
  const tStar = Math.log((a * (1 - p)) / (p * (1 - a)));
  const kl = a * Math.log(a / p) + (1 - a) * Math.log((1 - a) / (1 - p));
  return { tStar, kl, bound: Math.exp(-n * kl) };
}
// Fibonacci OGF x/(1-x-x^2); exact BigInt vs Binet float.
export function fibonacciExact(n) {
  nonNegInt(n, 'n');
  let a = 0n; let b = 1n;
  for (let i = 0; i < n; i += 1) { const c = a + b; a = b; b = c; }
  return a;
}
export function fibonacciBinet(n) {
  nonNegInt(n, 'n');
  const phi = (1 + Math.sqrt(5)) / 2; const psi = (1 - Math.sqrt(5)) / 2;
  return (phi ** n - psi ** n) / Math.sqrt(5);
}
// Radius of convergence: 1/(1+x^2) series sum (-1)^k x^{2k}, radius 1 (poles at +/- i).
export function invOnePlusXSquaredSeries(x, terms) {
  finite(x, 'x'); posInt(terms, 'terms');
  let s = 0; for (let k = 0; k < terms; k += 1) s += (-1) ** k * x ** (2 * k);
  return s;
}
export function geometricCoeff(r, k) { // 1/(1-rx) coeff r^k, radius 1/|r|
  finite(r, 'r'); check(r !== 0, 'r must be nonzero'); nonNegInt(k, 'k');
  return r ** k;
}
// Random sum / Wald: N~Poisson(lambda), X = fair die. Composition G_N(G_X(z)).
export function randomSumWald(lambda) {
  finite(lambda, 'lambda'); check(lambda > 0, 'lambda must be positive');
  const die = [0, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6];
  const m = directMoments(die);
  const ex2 = die.reduce((s, v, k) => s + k * k * v, 0);
  return {
    dieMean: m.mean, dieVariance: m.variance, dieSecondMoment: ex2,
    mean: lambda * m.mean,
    variance: lambda * ex2, // Var = E[N]Var(X)+Var(N)(E X)^2 = lambda E[X^2] for Poisson N
  };
}
export function buildGeneratingLab() {
  const die = [0, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6];
  const twoDice = convolve(die, die);
  const binom = binomialPmf(10, 0.3);
  const binomMoments = pgfMoments(binom);
  const shipped = binomialPmf(SHIPPED.n, SHIPPED.p);
  const chernoff = chernoffBernoulli(200, 0.1, 0.15);
  const chernoffExactTail = tailProb(binomialPmf(200, 0.1), 30);
  return {
    twoDice, pSeven: twoDice[7],
    binom, binomMoments, binomDirect: directMoments(binom),
    poisson3: poissonPmf(2, 6)[3],
    shipped, shippedMoments: pgfMoments(shipped),
    shippedTail: tailProb(shipped, SHIPPED.threshold),
    chernoff, chernoffExactTail,
    clt: [1, 5, 20, 100, 400].map((n) => cltCfError(n)),
    fib: [20, 50, 70, 80, 90].map((n) => ({
      n, exact: fibonacciExact(n).toString(), binet: fibonacciBinet(n),
      error: fibonacciBinet(n) - Number(fibonacciExact(n)),
    })),
    radius: {
      atHalf: invOnePlusXSquaredSeries(0.5, 12), trueHalf: 1 / 1.25,
      atTwoPartials: [1, 2, 3, 4, 6].map((terms) => invOnePlusXSquaredSeries(2, terms)),
      trueTwo: 0.2,
    },
    lognormalTerms: [0, 2, 4, 6, 8].map((k) => ({ k, term: lognormalSeriesTerm(0.5, k) })),
    wald: randomSumWald(3),
  };
}
