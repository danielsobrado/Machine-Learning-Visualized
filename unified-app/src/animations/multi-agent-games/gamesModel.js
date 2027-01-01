// Exact two-player zero-sum games: rock-paper-scissors and matching
// pennies. Everything here is arithmetic on the payoff matrix -- no
// sampling, no seed, no trained network -- so every number the lesson
// quotes can be recomputed by hand. Payoffs are the row player's;
// the column player minimises the same number. Both games have value
// 0 and a uniform Nash equilibrium, which is what makes
// exploitability measurable exactly.
//
// Exploitability convention (stated because two are in use): for a
// strategy pair (x, y), NashConv is the sum of both players' gains
// from best-responding, max_i (A y)_i - min_j (x^T A)_j, and
// exploitability is NashConv / 2. For one strategy s in these
// symmetric value-0 games that equals the best-response payoff
// against s, max_i (A s)_i: how much a perfect opponent wins per
// round against s. Pure rock scores 1 (paper always wins), the
// uniform Nash strategy scores 0.

export const RPS = [
  [0, -1, 1],
  [1, 0, -1],
  [-1, 1, 0],
];
export const RPS_ACTIONS = ['rock', 'paper', 'scissors'];

export const MATCHING_PENNIES = [
  [1, -1],
  [-1, 1],
];
export const PENNIES_ACTIONS = ['heads', 'tails'];

export const UNIFORM_RPS = [1 / 3, 1 / 3, 1 / 3];

// Row player's payoff for each pure row action against column mix y.
export function rowPayoffs(A, y) {
  return A.map((row) => row.reduce((sum, a, j) => sum + a * y[j], 0));
}

// Row player's payoff for each pure column action against row mix x
// (the column player picks the minimum of these).
export function colPayoffs(A, x) {
  return A[0].map((_, j) => x.reduce((sum, xi, i) => sum + xi * A[i][j], 0));
}

export function expectedPayoff(A, x, y) {
  const values = rowPayoffs(A, y);
  return x.reduce((sum, xi, i) => sum + xi * values[i], 0);
}

// Best pure response for the row player against column mix y.
// Ties break to the lowest index, deterministically.
export function bestResponse(A, y) {
  const values = rowPayoffs(A, y);
  const action = values.indexOf(Math.max(...values));
  return { action, value: values[action], values };
}

// Best pure response for the column player against row mix x,
// reported as the row payoff it holds the row player to.
export function bestResponseCol(A, x) {
  const values = colPayoffs(A, x);
  const action = values.indexOf(Math.min(...values));
  return { action, value: values[action], values };
}

// NashConv / 2 for a strategy pair; 0 exactly at a Nash equilibrium.
export function exploitability(A, x, y) {
  const rowGain = Math.max(...rowPayoffs(A, y)) - expectedPayoff(A, x, y);
  const colGain = expectedPayoff(A, x, y) - Math.min(...colPayoffs(A, x));
  return (rowGain + colGain) / 2;
}

// How much a best-responding opponent wins per round against one
// strategy s, above the game value (0 for both games here).
export function strategyExploitability(A, s, value = 0) {
  return Math.max(...rowPayoffs(A, s)) - value;
}

// Fictitious play in self-play: each player best-responds to the
// opponent's empirical action frequencies. Deterministic given the
// prior pseudo-counts both players start with (one past rock each,
// disclosed on the page; the reported average includes that seed).
// The last iterate is always a pure action, so its exploitability
// is 1 at every step in RPS, while the average frequency converges
// to the uniform Nash strategy. Runs of the same action lengthen as
// the frequencies settle -- the cycle slows, it never stops.
export function fictitiousPlay({ A = RPS, steps = 10000, prior = [1, 0, 0], traceEvery = 0 } = {}) {
  const countsX = [...prior];
  const countsY = [...prior];
  const total = () => countsX.reduce((a, b) => a + b, 0);
  const runs = [];
  const trace = [];
  let lastX = null;
  let lastY = null;
  let runAction = null;
  let runLength = 0;
  const snapshots = {};
  for (let t = 1; t <= steps; t += 1) {
    const n = total();
    const xAvg = countsX.map((c) => c / n);
    const yAvg = countsY.map((c) => c / n);
    lastX = bestResponse(A, yAvg).action;
    lastY = bestResponseCol(A, xAvg).action;
    countsX[lastX] += 1;
    countsY[lastY] += 1;
    if (lastX === runAction) runLength += 1;
    else {
      if (runAction !== null) runs.push({ action: runAction, length: runLength });
      runAction = lastX;
      runLength = 1;
    }
    if (traceEvery > 0 && (t % traceEvery === 0 || t === 1)) {
      const m = total();
      trace.push({
        t,
        average: countsX.map((c) => c / m),
        last: countsX.map((_, i) => (i === lastX ? 1 : 0)),
      });
    }
    if ([100, 1000, 10000, 100000].includes(t)) {
      const m = total();
      const average = countsX.map((c) => c / m);
      snapshots[t] = {
        average,
        averageExploitability: strategyExploitability(A, average),
        lastAction: lastX,
        lastExploitability: strategyExploitability(
          A, countsX.map((_, i) => (i === lastX ? 1 : 0)),
        ),
      };
    }
  }
  if (runAction !== null) runs.push({ action: runAction, length: runLength });
  const n = total();
  const average = countsX.map((c) => c / n);
  return {
    average,
    averageExploitability: strategyExploitability(A, average),
    lastAction: lastX,
    lastColAction: lastY,
    lastExploitability: strategyExploitability(
      A, countsX.map((_, i) => (i === lastX ? 1 : 0)),
    ),
    runs,
    snapshots,
    trace,
  };
}

function regretStrategy(regrets) {
  const positive = regrets.map((r) => Math.max(r, 0));
  const sum = positive.reduce((a, b) => a + b, 0);
  return sum > 0
    ? positive.map((r) => r / sum)
    : regrets.map(() => 1 / regrets.length);
}

// Regret matching (Hart & Mas-Colell) in self-play with exact
// expected-regret updates (full feedback, no sampling): each player
// plays in proportion to positive cumulative regret, uniform when
// none is positive. The time-average strategy's exploitability
// decays like O(1/sqrt(T)) -- the no-regret guarantee -- while the
// last iterate keeps cycling around the simplex, visiting pure
// strategies with exploitability 1. Warm-start regrets are used
// because zero regrets sit exactly on the Nash strategy and never
// move, which is itself a lesson: no regret signal at equilibrium.
export function regretMatching({
  A = RPS,
  steps = 10000,
  initRegretsRow = [6, 3, 1],
  initRegretsCol = [1, 3, 6],
  traceEvery = 0,
} = {}) {
  let regretsRow = [...initRegretsRow];
  let regretsCol = [...initRegretsCol];
  const sumX = A.map(() => 0);
  const snapshots = {};
  const trace = [];
  let last = null;
  let minLastExploitabilitySecondHalf = Infinity;
  let maxLastExploitabilitySecondHalf = -Infinity;
  for (let t = 1; t <= steps; t += 1) {
    const x = regretStrategy(regretsRow);
    const y = regretStrategy(regretsCol);
    last = x;
    x.forEach((xi, i) => { sumX[i] += xi; });
    const value = expectedPayoff(A, x, y);
    const rowValues = rowPayoffs(A, y);
    const colValues = colPayoffs(A, x);
    regretsRow = regretsRow.map((r, i) => r + rowValues[i] - value);
    regretsCol = regretsCol.map((r, j) => r + value - colValues[j]);
    if (t > steps / 2) {
      const e = strategyExploitability(A, x);
      minLastExploitabilitySecondHalf = Math.min(minLastExploitabilitySecondHalf, e);
      maxLastExploitabilitySecondHalf = Math.max(maxLastExploitabilitySecondHalf, e);
    }
    if (traceEvery > 0 && (t % traceEvery === 0 || t === 1)) {
      trace.push({ t, average: sumX.map((s) => s / t), last: [...x] });
    }
    if ([100, 1000, 10000, 100000].includes(t)) {
      const average = sumX.map((s) => s / t);
      snapshots[t] = {
        average,
        averageExploitability: strategyExploitability(A, average),
        last: [...x],
        lastExploitability: strategyExploitability(A, x),
      };
    }
  }
  const average = sumX.map((s) => s / steps);
  return {
    average,
    averageExploitability: strategyExploitability(A, average),
    last,
    lastExploitability: strategyExploitability(A, last),
    minLastExploitabilitySecondHalf,
    maxLastExploitabilitySecondHalf,
    snapshots,
    trace,
  };
}

// A small population of RPS strategies. The pure cycle (rock beats
// scissors beats paper beats rock) is nontransitive: no scalar
// rating can rank them, because each pairwise verdict contradicts
// the next. The biased mixes inherit a scaled-down cycle, and only
// the uniform mixture is unexploitable.
export const POPULATION = [
  { name: 'pure rock', strategy: [1, 0, 0] },
  { name: 'pure paper', strategy: [0, 1, 0] },
  { name: 'pure scissors', strategy: [0, 0, 1] },
  { name: 'rock-heavy', strategy: [0.6, 0.2, 0.2] },
  { name: 'paper-heavy', strategy: [0.2, 0.6, 0.2] },
  { name: 'scissors-heavy', strategy: [0.2, 0.2, 0.6] },
  { name: 'uniform (Nash)', strategy: [...UNIFORM_RPS] },
];

export function pairwisePayoffs(A, population) {
  return population.map(({ strategy: x }) => (
    population.map(({ strategy: y }) => expectedPayoff(A, x, y))
  ));
}

// The strategy a population mixture actually plays, and how
// exploitable that mixture is. Training against the latest champion
// alone is the pure-strategy row of this table (exploitability 1);
// training against the whole population is the mixture.
export function mixtureStrategy(population, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  return population[0].strategy.map((_, i) => (
    population.reduce((sum, { strategy }, k) => sum + weights[k] * strategy[i], 0) / total
  ));
}

// Simultaneous gradient descent-ascent on the bilinear game
// min_x max_y x*y -- the Dirac GAN in miniature. The update matrix
// [[1, -eta], [eta, 1]] rotates and scales by sqrt(1 + eta^2) each
// step, so the iterates spiral away from the saddle at the origin
// for every eta > 0: neither player is wrong, the dynamics cycle.
export function gdaBilinear(eta, steps, start = [1, 0]) {
  let [x, y] = start;
  for (let t = 0; t < steps; t += 1) {
    [x, y] = [x - eta * y, y + eta * x];
  }
  return { x, y, radius: Math.hypot(x, y), growthPerStep: Math.sqrt(1 + eta * eta) };
}

export function buildGamesLab() {
  const fp = fictitiousPlay({ steps: 100000 });
  const rm = regretMatching({ steps: 100000 });
  const matrix = pairwisePayoffs(RPS, POPULATION);
  const uniformMixture = mixtureStrategy(POPULATION.slice(0, 3), [1, 1, 1]);
  const skewedMixture = mixtureStrategy(POPULATION.slice(0, 3), [2, 1, 1]);
  return {
    fp,
    rm,
    matrix,
    populationExploitability: POPULATION.map(({ strategy }) => (
      strategyExploitability(RPS, strategy)
    )),
    uniformMixture,
    uniformMixtureExploitability: strategyExploitability(RPS, uniformMixture),
    skewedMixture,
    skewedMixtureExploitability: strategyExploitability(RPS, skewedMixture),
    pennies: {
      nash: [0.5, 0.5],
      nashExploitability: exploitability(MATCHING_PENNIES, [0.5, 0.5], [0.5, 0.5]),
      biased: [0.7, 0.3],
      biasedExploitability: strategyExploitability(MATCHING_PENNIES, [0.7, 0.3]),
      biasedBestResponse: bestResponse(MATCHING_PENNIES, [0.7, 0.3]),
    },
    gda: {
      slow: gdaBilinear(0.1, 100),
      fast: gdaBilinear(0.5, 20),
    },
  };
}
