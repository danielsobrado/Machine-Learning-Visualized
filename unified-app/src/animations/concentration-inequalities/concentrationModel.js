// Concentration inequalities on an exact analytic toy: X_1..X_n iid
// Bernoulli(p), sample mean Xbar, one-sided event {Xbar >= p + eps}.
// The exact tail is the binomial tail (regularised incomplete beta,
// pinned against brute-force summation in the tests -- that brute force
// is labelled evaluation, never shown as a bound). Every bound below is
// for the same event on the same inputs, returned uncapped: a bound
// above 1 is flagged vacuous, never silently clipped to 1.
//
// Dependence counterexample is also exact: with probability rho every
// draw copies one common Bernoulli(p) draw, otherwise draws are iid.
// Marginals stay Bernoulli(p) and pairwise correlation is exactly rho,
// while the tail keeps a floor rho*p that no n removes.

export const SHIPPED = Object.freeze({
  n: 200, p: 0.1, eps: 0.05, delta: 0.01, m: 100, rho: 0.1,
});
export const MAX_N = 10000;
export const MAX_M = 1000000;
export const EXACT_SEARCH_CAP = 4000;

function fail(message) {
  throw new RangeError(message);
}

const ceilTol = (x) => Math.ceil(x - 1e-9);

function checkFinite(name, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(`${name} must be a finite number, got ${value}`);
  }
}

export function checkN(n) {
  checkFinite('n', n);
  if (!Number.isInteger(n) || n < 1 || n > MAX_N) {
    fail(`n must be an integer in [1, ${MAX_N}], got ${n}`);
  }
}

export function checkPEps(p, eps) {
  checkFinite('p', p);
  checkFinite('eps', eps);
  if (p <= 0 || p >= 1) fail(`p must lie in (0, 1), got ${p}`);
  if (eps <= 0) fail(`eps must be positive, got ${eps}`);
  if (p + eps >= 1) {
    fail(`p + eps must stay below 1 for a non-degenerate upper tail, got ${p} + ${eps}`);
  }
}

function checkDelta(delta) {
  checkFinite('delta', delta);
  if (delta <= 0 || delta >= 1) fail(`delta must lie in (0, 1), got ${delta}`);
}

function checkM(m) {
  checkFinite('m', m);
  if (!Number.isInteger(m) || m < 1 || m > MAX_M) {
    fail(`m must be an integer in [1, ${MAX_M}], got ${m}`);
  }
}

function checkRho(rho) {
  checkFinite('rho', rho);
  if (rho < 0 || rho > 1) fail(`rho must lie in [0, 1], got ${rho}`);
}

// Lanczos log-gamma (g = 7 coefficients), enough for the beta function
// at the accuracies the tests pin (1e-10 against brute force).
const LANCZOS = [
  0.9999999999998099, 676.5203681218851, -1259.1392167224028,
  771.3234287776531, -176.6150291621406, 12.507343278686905,
  -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7,
];

export function logGamma(x) {
  checkFinite('x', x);
  if (x <= 0) fail(`logGamma needs x > 0, got ${x}`);
  if (x < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  }
  const z = x - 1;
  let acc = LANCZOS[0];
  for (let i = 1; i < LANCZOS.length; i += 1) acc += LANCZOS[i] / (z + i);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(acc);
}

function betaContinuedFraction(a, b, x) {
  const MAX_ITER = 200;
  const EPS = 3e-14;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAX_ITER; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) return h;
  }
  fail(`incomplete beta continued fraction did not converge for a=${a}, b=${b}, x=${x}`);
  return h;
}

// Regularised incomplete beta I_x(a, b).
export function regularizedBeta(x, a, b) {
  checkFinite('x', x);
  checkFinite('a', a);
  checkFinite('b', b);
  if (x < 0 || x > 1) fail(`x must lie in [0, 1], got ${x}`);
  if (a <= 0 || b <= 0) fail(`a and b must be positive, got ${a}, ${b}`);
  if (x === 0) return 0;
  if (x === 1) return 1;
  const front = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b)
    + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (front * betaContinuedFraction(a, b, x)) / a;
  }
  return 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
}

// Exact P(Binomial(n, p) >= k) = I_p(k, n - k + 1).
export function binomialUpperTail(n, p, k) {
  checkN(n);
  checkFinite('p', p);
  if (p <= 0 || p >= 1) fail(`p must lie in (0, 1), got ${p}`);
  checkFinite('k', k);
  if (!Number.isInteger(k)) fail(`k must be an integer, got ${k}`);
  if (k <= 0) return 1;
  if (k > n) return 0;
  return regularizedBeta(p, k, n - k + 1);
}

// Exact P(Xbar >= p + eps). The 1e-12 keeps an exactly-on-lattice
// threshold (n(p+eps) an integer) inside the event, as >= requires.
export function exactUpperTail(n, p, eps) {
  checkN(n);
  checkPEps(p, eps);
  const k = Math.ceil(n * (p + eps) - 1e-12);
  return { k, tail: binomialUpperTail(n, p, k) };
}

// Binary KL divergence D(q || p), in nats: the Chernoff exponent.
export function binaryKL(q, p) {
  checkFinite('q', q);
  checkFinite('p', p);
  if (q <= 0 || q >= 1 || p <= 0 || p >= 1) {
    fail(`binaryKL needs q and p in (0, 1), got ${q}, ${p}`);
  }
  return q * Math.log(q / p) + (1 - q) * Math.log((1 - q) / (1 - p));
}

export function markovBound(p, eps) {
  checkPEps(p, eps);
  return p / (p + eps);
}

// Two-sided Chebyshev form, hence also a valid (looser) one-sided
// bound. Cantelli below is the sharper one-sided relative.
export function chebyshevBound(n, p, eps) {
  checkN(n);
  checkPEps(p, eps);
  return (p * (1 - p)) / (n * eps * eps);
}

export function cantelliBound(n, p, eps) {
  checkN(n);
  checkPEps(p, eps);
  const varMean = (p * (1 - p)) / n;
  return varMean / (varMean + eps * eps);
}

export function hoeffdingBound(n, eps) {
  checkN(n);
  checkFinite('eps', eps);
  if (eps <= 0) fail(`eps must be positive, got ${eps}`);
  return Math.exp(-2 * n * eps * eps);
}

export function chernoffBound(n, p, eps) {
  checkN(n);
  checkPEps(p, eps);
  return Math.exp(-n * binaryKL(p + eps, p));
}

// Bernstein with sum variance V = n p(1-p) and centred bound
// M = 1 - p (the largest value X_i - p can take).
export function bernsteinBound(n, p, eps) {
  checkN(n);
  checkPEps(p, eps);
  const variance = p * (1 - p);
  return Math.exp((-n * eps * eps) / (2 * variance + (2 * (1 - p) * eps) / 3));
}

export function bernsteinTerms(p, eps) {
  checkPEps(p, eps);
  const varianceTerm = 2 * p * (1 - p);
  const boundTerm = (2 * (1 - p) * eps) / 3;
  return {
    varianceTerm,
    boundTerm,
    boundShare: boundTerm / (varianceTerm + boundTerm),
  };
}

// McDiarmid: f changes by at most c_i when coordinate i changes.
// P(f - E f >= eps) <= exp(-2 eps^2 / sum c_i^2). For the plain mean
// c_i = 1/n, so this is exactly Hoeffding -- same information in,
// same bound out. Unequal influences are where it earns its keep.
export function mcdiarmidBound(eps, influences) {
  checkFinite('eps', eps);
  if (eps <= 0) fail(`eps must be positive, got ${eps}`);
  if (!Array.isArray(influences) || influences.length === 0 || influences.length > MAX_N) {
    fail(`influences must be an array of 1..${MAX_N} entries`);
  }
  let sumSq = 0;
  for (const c of influences) {
    checkFinite('influence', c);
    if (c < 0) fail(`influences must be nonnegative, got ${c}`);
    sumSq += c * c;
  }
  if (sumSq <= 0) fail('at least one influence must be positive');
  return Math.exp((-2 * eps * eps) / sumSq);
}

// All bounds for the same event on the same inputs, with looseness
// against the exact tail. Values are uncapped; vacuous means > 1.
export function boundRows(n, p, eps) {
  const { k, tail } = exactUpperTail(n, p, eps);
  const meanInfluences = new Array(n).fill(1 / n);
  const defs = [
    {
      id: 'markov', name: 'Markov', value: markovBound(p, eps),
      uses: 'mean only, Xbar >= 0', decays: 'not in n',
    },
    {
      id: 'chebyshev', name: 'Chebyshev', value: chebyshevBound(n, p, eps),
      uses: 'variance only', decays: '1/n',
    },
    {
      id: 'hoeffding', name: 'Hoeffding', value: hoeffdingBound(n, eps),
      uses: 'boundedness [0, 1] + independence', decays: 'exp(-2n eps^2)',
    },
    {
      id: 'chernoff', name: 'Chernoff', value: chernoffBound(n, p, eps),
      uses: 'full Bernoulli law (KL exponent)', decays: 'exp(-n D(p+eps || p))',
    },
    {
      id: 'bernstein', name: 'Bernstein', value: bernsteinBound(n, p, eps),
      uses: 'variance + bound on centred terms', decays: 'exp(-n eps^2 / (2 sigma^2 + 2M eps/3))',
    },
    {
      id: 'mcdiarmid', name: 'McDiarmid', value: mcdiarmidBound(eps, meanInfluences),
      uses: 'bounded differences c_i = 1/n', decays: 'exp(-2 eps^2 / sum c_i^2)',
    },
  ];
  return {
    k,
    exact: tail,
    rows: defs.map((row) => ({
      ...row,
      ratio: row.value / tail,
      vacuous: row.value > 1,
    })),
  };
}

// Invert each bound: smallest n with bound <= delta. Markov does not
// decay in n, so it is either already satisfied at n = 1 or infeasible
// (Infinity, flagged -- never a large finite stand-in). The exact row
// is the smallest N such that the exact tail stays <= delta for every
// n in [N, cap]: the lattice makes the tail sawtooth in n, so the
// first n that dips under delta can fail again at n + 1. If the tail
// still exceeds delta at the cap, n is null and capped is true.
export function sampleComplexity(p, eps, delta, cap = EXACT_SEARCH_CAP) {
  checkPEps(p, eps);
  checkDelta(delta);
  checkFinite('cap', cap);
  if (!Number.isInteger(cap) || cap < 1 || cap > MAX_N) {
    fail(`cap must be an integer in [1, ${MAX_N}], got ${cap}`);
  }
  const logInvDelta = Math.log(1 / delta);
  const variance = p * (1 - p);
  const markov = markovBound(p, eps);
  let lastViolation = 0;
  let firstExact = null;
  for (let n = 1; n <= cap; n += 1) {
    const { tail } = exactUpperTail(n, p, eps);
    if (tail <= delta && firstExact === null) firstExact = n;
    if (tail > delta) lastViolation = n;
  }
  const exactCapped = lastViolation === cap;
  const rows = [
    {
      id: 'markov', name: 'Markov',
      n: markov <= delta ? 1 : Infinity, feasible: markov <= delta,
    },
    {
      id: 'chebyshev', name: 'Chebyshev',
      n: ceilTol(variance / (delta * eps * eps)), feasible: true,
    },
    {
      id: 'hoeffding', name: 'Hoeffding',
      n: ceilTol(logInvDelta / (2 * eps * eps)), feasible: true,
    },
    {
      id: 'chernoff', name: 'Chernoff',
      n: ceilTol(logInvDelta / binaryKL(p + eps, p)), feasible: true,
    },
    {
      id: 'bernstein', name: 'Bernstein',
      n: ceilTol((logInvDelta * (2 * variance + (2 * (1 - p) * eps) / 3)) / (eps * eps)),
      feasible: true,
    },
    {
      id: 'mcdiarmid', name: 'McDiarmid',
      n: ceilTol(logInvDelta / (2 * eps * eps)), feasible: true,
    },
  ];
  return {
    rows,
    exact: {
      n: exactCapped ? null : lastViolation + 1,
      firstN: firstExact,
      capped: exactCapped,
      cap,
    },
  };
}

// Union bound over m events each of exact probability q, against the
// exact union when the events are independent and when they are the
// same event m times. Uncapped: m q > 1 is vacuous, flagged.
export function unionFacts(m, q) {
  checkM(m);
  checkFinite('q', q);
  if (q < 0 || q > 1) fail(`q must lie in [0, 1], got ${q}`);
  const bound = m * q;
  return {
    m,
    q,
    bound,
    vacuous: bound > 1,
    independentUnion: q === 1 ? 1 : -Math.expm1(m * Math.log1p(-q)),
    identicalUnion: q,
    ratioToIndependent: bound / (-Math.expm1(m * Math.log1p(-q)) || Infinity),
  };
}

// Price of the union bound in samples: guaranteeing all m events at
// total delta means each at delta/m, so log(1/delta) becomes
// log(m/delta) -- an additive log m in the exponent, not a factor m
// in n.
export function unionSamplePrice(p, eps, delta, m) {
  checkPEps(p, eps);
  checkDelta(delta);
  checkM(m);
  const hoeffdingSingle = ceilTol(Math.log(1 / delta) / (2 * eps * eps));
  const hoeffdingUnion = ceilTol(Math.log(m / delta) / (2 * eps * eps));
  const kl = binaryKL(p + eps, p);
  const chernoffSingle = ceilTol(Math.log(1 / delta) / kl);
  const chernoffUnion = ceilTol(Math.log(m / delta) / kl);
  return {
    perEventDelta: delta / m,
    hoeffdingSingle,
    hoeffdingUnion,
    chernoffSingle,
    chernoffUnion,
    logPrice: Math.log(m),
  };
}

// Exact dependence mixture (see header): tail floor rho * p.
export function dependenceFacts(n, p, eps, rho) {
  checkRho(rho);
  const { tail } = exactUpperTail(n, p, eps);
  const correlatedTail = rho * p + (1 - rho) * tail;
  const hoeffding = hoeffdingBound(n, eps);
  return {
    n, p, eps, rho,
    exactIndependent: tail,
    correlatedTail,
    floor: rho * p,
    hoeffding,
    violated: correlatedTail > hoeffding,
    violationRatio: correlatedTail / hoeffding,
  };
}

// One dominant weight: w_1 = 1/2, the other 99 share the rest. The
// weighted mean's bounded differences are the weights themselves.
export function weightedInfluenceExample(eps = SHIPPED.eps) {
  checkFinite('eps', eps);
  if (eps <= 0) fail(`eps must be positive, got ${eps}`);
  const weights = [0.5, ...new Array(99).fill(0.5 / 99)];
  const sumSq = weights.reduce((acc, w) => acc + w * w, 0);
  const equalWeights = new Array(100).fill(1 / 100);
  return {
    weights,
    sumSq,
    effectiveN: 1 / sumSq,
    bound: mcdiarmidBound(eps, weights),
    equalBound: mcdiarmidBound(eps, equalWeights),
    equalEffectiveN: 100,
  };
}

// Sub-Gaussian view: a centred [0, 1] variable is sub-Gaussian with
// proxy variance 1/4 (Hoeffding's lemma), whatever p is. That proxy
// is exactly Hoeffding's exponent. The true variance p(1-p) can be
// far smaller; pretending it is the proxy gives a Gaussian-looking
// bound that is NOT valid -- Bernstein's bound term is the repair.
export function subGaussianFacts(n, p, eps) {
  checkN(n);
  checkPEps(p, eps);
  const proxyVariance = 0.25;
  const trueVariance = p * (1 - p);
  return {
    proxyVariance,
    trueVariance,
    proxyBound: Math.exp((-n * eps * eps) / (2 * proxyVariance)),
    naiveVarianceBound: Math.exp((-n * eps * eps) / (2 * trueVariance)),
    exponentRatio: proxyVariance / trueVariance,
  };
}

// Tail curves over n for the chart and showpiece: exact plus every
// bound, same p and eps throughout.
export function tailCurve(p, eps, ns) {
  checkPEps(p, eps);
  if (!Array.isArray(ns) || ns.length === 0 || ns.length > 512) {
    fail('ns must be an array of 1..512 sample sizes');
  }
  return ns.map((n) => {
    const { exact, rows } = boundRows(n, p, eps);
    const byId = Object.fromEntries(rows.map((row) => [row.id, row.value]));
    return { n, exact, ...byId };
  });
}

export function buildConcentrationLab() {
  const { n, p, eps, delta, m, rho } = SHIPPED;
  const shipped = boundRows(n, p, eps);
  return {
    shipped,
    cantelli: cantelliBound(n, p, eps),
    complexity: sampleComplexity(p, eps, delta),
    union: unionFacts(m, shipped.exact),
    unionPrice: unionSamplePrice(p, eps, delta, m),
    dependence: dependenceFacts(n, p, eps, rho),
    perfectCorrelation: dependenceFacts(100, 0.1, 0.2, 1),
    weighted: weightedInfluenceExample(eps),
    subGaussian: subGaussianFacts(n, p, eps),
    bernstein: bernsteinTerms(p, eps),
    atP50: boundRows(n, 0.5, eps),
    smallN: boundRows(10, 0.5, eps),
  };
}
