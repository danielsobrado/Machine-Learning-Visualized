import {
  actionValues,
  greedyActionIndex,
  simulateTdControl,
  transition,
} from './qLearningTrainingModel.js';
import {
  Q_LEARNING_ENVIRONMENT,
  Q_LEARNING_TRAINING_DEFAULTS,
} from './qLearningTrainingConfig.js';

// Exact audit quantities for the q-learning lesson. The cliff MDP is the
// lesson's own deterministic environment; Q* is solved by value iteration
// to a stated tolerance, and every learned-table number comes from the
// lesson's seeded simulator, so the plate cannot drift from the labs.

function requireFinite(value, name) {
  if (!Number.isFinite(value)) throw new TypeError(`${name} must be finite`);
}

export function exactCliffQStar(gamma = Q_LEARNING_TRAINING_DEFAULTS.gamma) {
  requireFinite(gamma, 'gamma');
  if (gamma < 0 || gamma >= 1) throw new RangeError('gamma must be in [0, 1) for a finite Q* here');
  const { rows, columns, goal } = Q_LEARNING_ENVIRONMENT;
  const key = (row, column) => `${row},${column}`;
  let table = {};
  const valuesAt = (row, column) => table[key(row, column)] ?? [0, 0, 0, 0];
  for (let sweep = 0; sweep < 100000; sweep += 1) {
    let delta = 0;
    const next = {};
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        if (row === goal[0] && column === goal[1]) continue;
        next[key(row, column)] = [0, 1, 2, 3].map((actionIndex) => {
          const outcome = transition([row, column], actionIndex);
          return outcome.reward + (outcome.terminal
            ? 0
            : gamma * Math.max(...valuesAt(outcome.nextPosition[0], outcome.nextPosition[1])));
        });
        delta = Math.max(delta, ...next[key(row, column)].map(
          (value, index) => Math.abs(value - valuesAt(row, column)[index]),
        ));
      }
    }
    table = next;
    if (delta < 1e-12) return table;
  }
  throw new Error('value iteration did not converge');
}

// Cliff cells and the goal are never occupied as states (a cliff step
// resets to start, the goal terminates), so their table entries are
// never updated and are excluded from the error.
export function learnedTableError({ epsilon, episodes = Q_LEARNING_TRAINING_DEFAULTS.episodes }) {
  const config = { ...Q_LEARNING_TRAINING_DEFAULTS, epsilon, episodes };
  const result = simulateTdControl({ algorithm: 'q-learning', config });
  const qStar = exactCliffQStar(config.gamma);
  let squared = 0;
  let count = 0;
  let maxError = 0;
  for (let row = 0; row < Q_LEARNING_ENVIRONMENT.rows; row += 1) {
    for (let column = 0; column < Q_LEARNING_ENVIRONMENT.columns; column += 1) {
      if (row === Q_LEARNING_ENVIRONMENT.goal[0] && column >= 1) continue;
      const learned = actionValues(result.table, [row, column]);
      qStar[`${row},${column}`].forEach((truth, index) => {
        squared += (learned[index] - truth) ** 2;
        count += 1;
        maxError = Math.max(maxError, Math.abs(learned[index] - truth));
      });
    }
  }
  // Undiscounted return of the learned greedy policy, rolled out exactly.
  let position = [...Q_LEARNING_ENVIRONMENT.start];
  let greedyReturn = 0;
  let greedySteps = 0;
  while (greedySteps < 200) {
    const outcome = transition(position, greedyActionIndex(actionValues(result.table, position)));
    greedyReturn += outcome.reward;
    greedySteps += 1;
    position = outcome.nextPosition;
    if (outcome.terminal) break;
  }
  return {
    epsilon,
    episodes,
    rmse: Math.sqrt(squared / count),
    maxError,
    greedyReturn,
    greedySteps,
    recentAverageReturn: result.summary.recentAverageReturn,
    cliffFalls: result.summary.cliffFalls,
  };
}

// E[max] of k iid standard-normal estimates whose true values are all 0:
// the maximisation bias in units of the estimation noise sigma. Exact
// integral k * phi(x) * Phi(x)^(k-1) * x, Simpson quadrature.
function normalPdf(x) {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

function normalCdf(x) {
  // Abramowitz-Stegun 7.1.26 erf approximation, |error| < 1.5e-7,
  // far below the precision any readout here displays.
  const sign = x < 0 ? -1 : 1;
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592)
    * t * Math.exp(-(x * x) / 2);
  return 0.5 * (1 + sign * y);
}

export function expectedMaxBias(actionCount) {
  if (!Number.isInteger(actionCount) || actionCount < 1) {
    throw new RangeError('actionCount must be a positive integer');
  }
  if (actionCount === 1) return 0;
  const steps = 2000;
  const lo = -6;
  const hi = 8;
  const h = (hi - lo) / steps;
  const integrand = (x) => actionCount * x * normalPdf(x) * normalCdf(x) ** (actionCount - 1);
  let total = integrand(lo) + integrand(hi);
  for (let i = 1; i < steps; i += 1) {
    total += (i % 2 === 0 ? 2 : 4) * integrand(lo + i * h);
  }
  return (total * h) / 3;
}

// Double estimation is not free: with two actions whose true values
// differ by `gap` and independent noise sigma on the selecting
// estimator, the evaluated value of the selected action averages
// -gap * P(select the worse action), below the true max.
export function doubleEstimatorUnderestimate({ gap, sigma }) {
  requireFinite(gap, 'gap');
  requireFinite(sigma, 'sigma');
  if (gap < 0) throw new RangeError('gap must be non-negative');
  if (sigma <= 0) throw new RangeError('sigma must be positive');
  const selectWorse = normalCdf(-gap / (Math.SQRT2 * sigma));
  return { selectWorseProbability: selectWorse, expectedValue: -gap * selectWorse };
}

// Constant step size on a noisy target: the estimate is an exponential
// average, so its stationary variance never reaches zero.
export function constantAlphaNoiseFloor(alpha) {
  requireFinite(alpha, 'alpha');
  if (alpha <= 0 || alpha > 1) throw new RangeError('alpha must be in (0, 1]');
  return {
    varianceFactor: alpha / (2 - alpha),
    sdFactor: Math.sqrt(alpha / (2 - alpha)),
    effectiveMemory: 1 / alpha,
  };
}

export function discountHorizon(gamma, delaySteps) {
  requireFinite(gamma, 'gamma');
  if (gamma < 0 || gamma >= 1) throw new RangeError('gamma must be in [0, 1)');
  if (!Number.isInteger(delaySteps) || delaySteps < 0) {
    throw new RangeError('delaySteps must be a non-negative integer');
  }
  return { effectiveHorizon: 1 / (1 - gamma), delayedWeight: gamma ** delaySteps };
}

// Bootstrapping past a terminal state turns a one-off reward r into the
// fixed point r / (1 - gamma) if the terminal value keeps being read.
export function terminalBootstrapPhantom({ reward, gamma }) {
  requireFinite(reward, 'reward');
  requireFinite(gamma, 'gamma');
  if (gamma < 0 || gamma >= 1) throw new RangeError('gamma must be in [0, 1)');
  return { correct: reward, phantomFixedPoint: reward / (1 - gamma) };
}

// Deadly-triad miniature: one shared parameter theta, features
// phi(s1)=1, phi(s2)=2, reward 0, gamma=0.9. Updates sampled at s1
// (off the target distribution, which sits at s2) multiply theta by
// 1 + alpha*(gamma*2 - 1) each step: geometric divergence. Sampled at
// s2 the multiplier is 1 + alpha*(gamma*2 - 2): stable.
export function deadlyTriadGrowth({ alpha = 0.1, gamma = 0.9, steps = 100 } = {}) {
  requireFinite(alpha, 'alpha');
  requireFinite(gamma, 'gamma');
  if (alpha <= 0 || alpha > 1) throw new RangeError('alpha must be in (0, 1]');
  if (gamma < 0 || gamma >= 1) throw new RangeError('gamma must be in [0, 1)');
  if (!Number.isInteger(steps) || steps < 0) throw new RangeError('steps must be a non-negative integer');
  const offPolicyMultiplier = 1 + alpha * (gamma * 2 - 1);
  const onPolicyMultiplier = 1 + alpha * (gamma * 2 - 2);
  return {
    offPolicyMultiplier,
    onPolicyMultiplier,
    offPolicyGrowth: offPolicyMultiplier ** steps,
    onPolicyGrowth: onPolicyMultiplier ** steps,
    steps,
  };
}

// Exact Q* for the table panel's 3x3 grid, replacing hand-typed values:
// deterministic moves (walls clamp), step reward -1, goal reward +10
// and terminal, gamma 0.9. Actions: up, down, left, right.
export function exactGridQ({ size = 3, gamma = 0.9, stepReward = -1, goalReward = 10 } = {}) {
  const moves = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const goal = [size - 1, size - 1];
  let table = Array.from({ length: size }, () => Array.from(
    { length: size },
    () => ({ up: 0, down: 0, left: 0, right: 0 }),
  ));
  const names = ['up', 'down', 'left', 'right'];
  for (let sweep = 0; sweep < 100000; sweep += 1) {
    let delta = 0;
    const next = table.map((row) => row.map((cell) => ({ ...cell })));
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (r === goal[0] && c === goal[1]) continue;
        moves.forEach(([dr, dc], index) => {
          const nr = Math.min(size - 1, Math.max(0, r + dr));
          const nc = Math.min(size - 1, Math.max(0, c + dc));
          const terminal = nr === goal[0] && nc === goal[1];
          const value = (terminal ? goalReward : stepReward)
            + (terminal ? 0 : gamma * Math.max(...names.map((name) => table[nr][nc][name])));
          delta = Math.max(delta, Math.abs(value - table[r][c][names[index]]));
          next[r][c][names[index]] = value;
        });
      }
    }
    table = next;
    if (delta < 1e-12) return table;
  }
  throw new Error('grid value iteration did not converge');
}
