// Exact combinatorics toy. Counts that can overflow a double are BigInt
// exact integers; probabilities and approximation errors are doubles
// computed from those counts or from log-sums, never hardcoded. Every
// invalid input throws RangeError: no silent clamping, no capped count
// presented as the count, no approximation presented as exact.

export const SHIPPED = Object.freeze({
  n: 20, k: 6, balls: 10, boxes: 4, people: 23, days: 365, features: 20,
});

const MAX_COUNT_N = 1000;
const MAX_LOG_N = 100000;

function intIn(name, value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer in [${min}, ${max}], got ${value}`);
  }
  return value;
}

function probIn(name, value) {
  if (!(typeof value === 'number' && value > 0 && value < 1)) {
    throw new RangeError(`${name} must be in (0, 1), got ${value}`);
  }
  return value;
}

// Exact factorial as BigInt.
export function factorial(n) {
  intIn('n', n, 0, MAX_COUNT_N);
  let out = 1n;
  for (let i = 2; i <= n; i += 1) out *= BigInt(i);
  return out;
}

// Ordered selections of k distinct items from n: n! / (n-k)!.
export function permutations(n, k) {
  intIn('n', n, 0, MAX_COUNT_N);
  intIn('k', k, 0, n);
  let out = 1n;
  for (let i = 0; i < k; i += 1) out *= BigInt(n - i);
  return out;
}

// Unordered selections: P(n,k) / k!, computed multiplicatively so every
// intermediate division is exact in BigInt.
export function combinations(n, k) {
  intIn('n', n, 0, MAX_COUNT_N);
  intIn('k', k, 0, n);
  const r = Math.min(k, n - k);
  let out = 1n;
  for (let i = 1; i <= r; i += 1) {
    out = (out * BigInt(n - r + i)) / BigInt(i);
  }
  return out;
}

// All subsets / all binary labelings of n items.
export function subsets(n) {
  intIn('n', n, 0, MAX_COUNT_N);
  return 2n ** BigInt(n);
}

// Indistinguishable balls into distinguishable boxes, empties allowed:
// C(balls + boxes - 1, boxes - 1). Distinct balls would be boxes^balls;
// the gap between the two is the overcount this lesson prices.
export function starsAndBars(balls, boxes) {
  intIn('balls', balls, 0, MAX_COUNT_N);
  intIn('boxes', boxes, 1, MAX_COUNT_N);
  return combinations(balls + boxes - 1, boxes - 1);
}

export function distinctAssignments(balls, boxes) {
  intIn('balls', balls, 0, MAX_COUNT_N);
  intIn('boxes', boxes, 1, MAX_COUNT_N);
  return BigInt(boxes) ** BigInt(balls);
}

// Lattice paths from (0,0) to (right, up) moving only right or up.
export function latticePaths(right, up) {
  intIn('right', right, 0, MAX_COUNT_N);
  intIn('up', up, 0, MAX_COUNT_N);
  return combinations(right + up, right);
}

// Row n of Pascal's triangle as exact BigInts; sums to 2^n.
export function pascalRow(n) {
  intIn('n', n, 0, 200);
  return Array.from({ length: n + 1 }, (_, k) => combinations(n, k));
}

// Derangements by inclusion-exclusion over the n "item i stays home"
// events: sum_{j=0}^n (-1)^j C(n, j) (n-j)!.
export function derangements(n) {
  intIn('n', n, 0, 100);
  let out = 0n;
  for (let j = 0; j <= n; j += 1) {
    const term = combinations(n, j) * factorial(n - j);
    out += j % 2 === 0 ? term : -term;
  }
  return out;
}

export function derangementProbability(n) {
  intIn('n', n, 1, 100);
  return Number(derangements(n)) / Number(factorial(n));
}

// Inclusion-exclusion for three sets from their overlap counts. The
// overlaps must be consistent (each pair inside both singles, triple
// inside each pair, union nonnegative); inconsistent counts throw
// instead of returning a plausible-looking negative union.
export function unionThree(a, b, c, ab, ac, bc, abc) {
  const entries = { a, b, c, ab, ac, bc, abc };
  for (const [name, value] of Object.entries(entries)) intIn(name, value, 0, MAX_COUNT_N * MAX_COUNT_N);
  if (ab > Math.min(a, b) || ac > Math.min(a, c) || bc > Math.min(b, c)) {
    throw new RangeError('pairwise overlaps cannot exceed either single set');
  }
  if (abc > Math.min(ab, ac, bc)) {
    throw new RangeError('triple overlap cannot exceed any pairwise overlap');
  }
  const union = a + b + c - ab - ac - bc + abc;
  if (union < 0) throw new RangeError('overlap counts are inconsistent: negative union');
  return union;
}

// Pigeonhole: some box holds at least ceil(items / boxes); a collision
// is forced exactly when items > boxes.
export function pigeonhole(items, boxes) {
  intIn('items', items, 0, MAX_LOG_N);
  intIn('boxes', boxes, 1, MAX_LOG_N);
  return {
    guaranteedMaxLoad: Math.ceil(items / boxes),
    collisionForced: items > boxes,
    // Smallest item count forcing some box to reach load L is (L-1)*boxes+1.
    itemsForLoad: (load) => {
      intIn('load', load, 1, MAX_LOG_N);
      return (load - 1) * boxes + 1;
    },
  };
}

// Exact birthday collision probability: 1 - prod_{i<people} (days-i)/days.
// Above days people the pigeonhole principle makes it exactly 1.
export function birthdayExact(people, days = 365) {
  intIn('people', people, 0, MAX_LOG_N);
  intIn('days', days, 1, MAX_LOG_N);
  if (people <= 1) return 0;
  if (people > days) return 1;
  let logNoCollision = 0;
  for (let i = 0; i < people; i += 1) logNoCollision += Math.log1p(-i / days);
  return 1 - Math.exp(logNoCollision);
}

// The textbook approximation 1 - exp(-people*(people-1)/(2*days)),
// returned separately so its error can be measured, never substituted.
export function birthdayApprox(people, days = 365) {
  intIn('people', people, 0, MAX_LOG_N);
  intIn('days', days, 1, MAX_LOG_N);
  return 1 - Math.exp(-(people * (people - 1)) / (2 * days));
}

export function birthdayFacts(people, days = 365) {
  const exact = birthdayExact(people, days);
  const approx = birthdayApprox(people, days);
  return {
    people, days, exact, approx,
    approxError: approx - exact,
    pairs: (people * (people - 1)) / 2,
  };
}

// Smallest crowd whose exact collision probability reaches target.
export function birthdayThreshold(days = 365, target = 0.5) {
  intIn('days', days, 1, MAX_LOG_N);
  probIn('target', target);
  for (let people = 2; people <= days + 1; people += 1) {
    if (birthdayExact(people, days) >= target) return people;
  }
  throw new RangeError(`target ${target} unreachable`); // days+1 gives exactly 1
}

export function logFactorial(n) {
  intIn('n', n, 0, MAX_LOG_N);
  let out = 0;
  for (let i = 2; i <= n; i += 1) out += Math.log(i);
  return out;
}

// Stirling: n! ~ sqrt(2 pi n) (n/e)^n, priced against the exact log.
export function stirlingFacts(n) {
  intIn('n', n, 1, MAX_LOG_N);
  const exactLog = logFactorial(n);
  const approxLog = 0.5 * Math.log(2 * Math.PI * n) + n * Math.log(n / Math.E);
  const ratio = Math.exp(approxLog - exactLog); // approx / exact, below 1
  return { n, exactLog, approxLog, ratio, relativeError: ratio - 1 };
}

export function binaryEntropyBits(p) {
  if (!(typeof p === 'number' && p >= 0 && p <= 1)) {
    throw new RangeError(`p must be in [0, 1], got ${p}`);
  }
  if (p === 0 || p === 1) return 0;
  return -p * Math.log2(p) - (1 - p) * Math.log2(1 - p);
}

// Entropy approximation of a binomial coefficient:
// log2 C(n,k) ~ n H(k/n), refined by the sqrt(2 pi n p (1-p)) term
// Stirling leaves behind. Both errors measured against the exact count.
export function entropyApproxFacts(n, k) {
  intIn('n', n, 1, MAX_COUNT_N);
  intIn('k', k, 1, n - 1);
  const p = k / n;
  const exactLog2 = Math.log2(Number(combinations(n, k)));
  const entropyLog2 = n * binaryEntropyBits(p);
  const refinedLog2 = entropyLog2 - 0.5 * Math.log2(2 * Math.PI * n * p * (1 - p));
  return {
    n, k, p, exactLog2, entropyLog2, refinedLog2,
    entropyRatio: 2 ** (entropyLog2 - exactLog2),
    refinedRatio: 2 ** (refinedLog2 - exactLog2),
  };
}

// Counting a hypothesis class: all binary labelings of d features is
// 2^d hypotheses. A union bound over the class (Hoeffding per
// hypothesis, two-sided) prices uniform convergence at
// n >= log(2 |H| / delta) / (2 eps^2): exponential class, linear price
// in d, because the count enters through its logarithm.
export function hypothesisCounting(features, eps = 0.05, delta = 0.01) {
  intIn('features', features, 0, MAX_COUNT_N);
  probIn('eps', eps);
  probIn('delta', delta);
  const labelings = subsets(features);
  const singleN = Math.ceil(Math.log(2 / delta) / (2 * eps * eps));
  const uniformN = Math.ceil(
    (Math.log(2 / delta) + features * Math.log(2)) / (2 * eps * eps),
  );
  return {
    features, eps, delta, labelings,
    log2Labelings: features,
    singleN, uniformN,
    pricePerFeature: Math.log(2) / (2 * eps * eps),
  };
}

// Attention score matrix entries for a sequence: every ordered pair.
export function attentionPairs(sequenceLength) {
  intIn('sequenceLength', sequenceLength, 0, MAX_LOG_N);
  return sequenceLength * sequenceLength;
}

// Aggregate for the page and the showpiece at one set of controls.
export function countingFacts({
  n = SHIPPED.n, k = SHIPPED.k, balls = SHIPPED.balls,
  boxes = SHIPPED.boxes, people = SHIPPED.people,
  features = SHIPPED.features,
} = {}) {
  const ordered = permutations(n, k);
  const unordered = combinations(n, k);
  const stars = starsAndBars(balls, boxes);
  const distinct = distinctAssignments(balls, boxes);
  return {
    n, k, balls, boxes, people, features,
    ordered,
    unordered,
    orderFactor: factorial(k), // ordered = unordered * k! exactly
    subsets: subsets(n),
    pascalSum: pascalRow(Math.min(n, 60)).reduce((s, v) => s + v, 0n),
    stars,
    distinct,
    birthday: birthdayFacts(people),
    derangementProb: derangementProbability(Math.min(n, 20)),
    stirling: stirlingFacts(Math.max(n, 1)),
    entropy: entropyApproxFacts(100, 50),
    hypothesis: hypothesisCounting(features),
    attention1024: attentionPairs(1024),
  };
}

export function buildCombinatoricsLab() {
  return {
    shipped: countingFacts(),
    birthday22: birthdayFacts(22),
    birthday23: birthdayFacts(23),
    birthday50: birthdayFacts(50),
    threshold365: birthdayThreshold(365, 0.5),
    derangement10: derangementProbability(10),
    stirling10: stirlingFacts(10),
    stirling20: stirlingFacts(20),
    stirling100: stirlingFacts(100),
    entropy100: entropyApproxFacts(100, 50),
    entropy1000: entropyApproxFacts(1000, 100),
    hypothesis20: hypothesisCounting(20),
    hypothesis100: hypothesisCounting(100),
    pigeonhole366: pigeonhole(366, 365),
  };
}
