import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MATCHING_PENNIES, POPULATION, RPS, UNIFORM_RPS, bestResponse,
  buildGamesLab, expectedPayoff, exploitability, fictitiousPlay,
  gdaBilinear, mixtureStrategy, pairwisePayoffs, regretMatching,
  rowPayoffs, strategyExploitability,
} from './gamesModel.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('uniform is the Nash strategy of both games, exploitability exactly 0', () => {
  assert.ok(close(exploitability(RPS, UNIFORM_RPS, UNIFORM_RPS), 0));
  assert.ok(close(strategyExploitability(RPS, UNIFORM_RPS), 0));
  assert.ok(close(exploitability(MATCHING_PENNIES, [0.5, 0.5], [0.5, 0.5]), 0));
  // Every pure response earns the game value against Nash.
  assert.ok(rowPayoffs(RPS, UNIFORM_RPS).every((v) => close(v, 0)));
});

test('best response and exploitability are exact on biased strategies', () => {
  const s = [0.5, 0.3, 0.2];
  const br = bestResponse(RPS, s);
  assert.equal(br.action, 1); // paper, the counter to the rock lean
  assert.ok(close(br.value, 0.3));
  assert.ok(close(strategyExploitability(RPS, s), 0.3));
  // Pure strategies are maximally exploitable; self-play payoff is 0
  // anyway, which is why win rate against yourself measures nothing.
  for (const pure of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    assert.ok(close(strategyExploitability(RPS, pure), 1));
    assert.ok(close(expectedPayoff(RPS, pure, pure), 0));
  }
  // Matching pennies: 70/30 heads is exploited by always matching.
  assert.ok(close(strategyExploitability(MATCHING_PENNIES, [0.7, 0.3]), 0.4));
  assert.equal(bestResponse(MATCHING_PENNIES, [0.7, 0.3]).action, 0);
});

test('fictitious play: average converges, last iterate never does', () => {
  const fp = fictitiousPlay({ steps: 100000 });
  assert.ok(fp.snapshots[100].averageExploitability > 0.06);
  assert.ok(fp.snapshots[1000].averageExploitability < 0.02);
  assert.ok(fp.snapshots[10000].averageExploitability < 0.005);
  assert.ok(fp.averageExploitability < 0.002);
  for (const t of [100, 1000, 10000, 100000]) {
    assert.equal(fp.snapshots[t].lastExploitability, 1);
  }
  // The cycle slows: early runs are short, later runs much longer,
  // and the action order is the RPS cycle paper -> scissors -> rock.
  assert.deepEqual(fp.runs.slice(0, 3).map((r) => r.action), [1, 2, 0]);
  assert.ok(fp.runs[20].length > fp.runs[0].length * 3);
});

test('regret matching: average exploitability decays, last iterate cycles', () => {
  const rm = regretMatching({ steps: 100000 });
  assert.ok(rm.snapshots[100].averageExploitability > 0.1);
  assert.ok(rm.snapshots[1000].averageExploitability < 0.03);
  assert.ok(rm.snapshots[10000].averageExploitability < 0.011);
  assert.ok(rm.averageExploitability < 0.003);
  // In the second half the last iterate is never close to Nash and
  // visits pure strategies: convergence is a property of the average.
  assert.ok(rm.minLastExploitabilitySecondHalf > 0.3);
  assert.ok(close(rm.maxLastExploitabilitySecondHalf, 1, 1e-6));
  // Zero regrets sit exactly on Nash and never move.
  const still = regretMatching({
    steps: 100, initRegretsRow: [0, 0, 0], initRegretsCol: [0, 0, 0],
  });
  assert.ok(close(still.averageExploitability, 0));
  assert.ok(close(still.lastExploitability, 0));
});

test('population is nontransitive and only the uniform mixture is safe', () => {
  const matrix = pairwisePayoffs(RPS, POPULATION);
  // The pure cycle: rock > scissors > paper > rock, each by 1.
  assert.equal(matrix[0][2], 1);
  assert.equal(matrix[2][1], 1);
  assert.equal(matrix[1][0], 1);
  // Antisymmetry: every pair's payoffs cancel.
  matrix.forEach((row, i) => row.forEach((v, j) => {
    assert.ok(close(v, -matrix[j][i]));
  }));
  const lab = buildGamesLab();
  assert.deepEqual(
    lab.populationExploitability.map((v) => Math.round(v * 10) / 10),
    [1, 1, 1, 0.4, 0.4, 0.4, 0],
  );
  assert.ok(close(lab.uniformMixtureExploitability, 0));
  assert.ok(close(lab.skewedMixtureExploitability, 0.25));
  const skewed = mixtureStrategy(POPULATION.slice(0, 3), [2, 1, 1]);
  assert.deepEqual(skewed, [0.5, 0.25, 0.25]);
});

test('simultaneous GDA on the bilinear game spirals out for any step size', () => {
  const slow = gdaBilinear(0.1, 100);
  assert.ok(close(slow.radius, Math.pow(1.01, 50), 1e-9));
  assert.ok(slow.radius > 1.6);
  const fast = gdaBilinear(0.5, 20);
  assert.ok(close(fast.radius, Math.pow(1.25, 10), 1e-9));
  assert.ok(fast.radius > 9);
});
