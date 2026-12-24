import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  acceptanceAlpha, bestTree, distributions, expectedAccepted, expectedTokens,
  optimalGamma, outputDistribution, planTree, residualDistribution, simulate,
  speedup, totalVariation, treeExpectedTokens, treeNodes,
} from './speculativeModel.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('output distribution equals p exactly for any alignment and temperature', () => {
  for (const alignment of [0, 0.3, 0.65, 1]) {
    for (const temperature of [0.3, 1, 3]) {
      const { p, q } = distributions({ alignment, temperature });
      close(totalVariation(outputDistribution(p, q), p), 0, 1e-12);
      close(p.reduce((s, v) => s + v, 0), 1, 1e-12);
      close(q.reduce((s, v) => s + v, 0), 1, 1e-12);
    }
  }
});

test('alpha is 1 - TV and residual is a distribution (null at alpha 1)', () => {
  const { p, q } = distributions({ alignment: 0.65 });
  close(acceptanceAlpha(p, q), 1 - totalVariation(p, q), 1e-12);
  close(residualDistribution(p, q).reduce((s, v) => s + v, 0), 1, 1e-12);
  const same = distributions({ alignment: 1 });
  close(acceptanceAlpha(same.p, same.q), 1, 1e-12);
  assert.equal(residualDistribution(same.p, same.q), null);
});

test('expected accepted prefix is geometric; tokens add the replacement', () => {
  close(expectedAccepted(0.8, 3), 0.8 + 0.64 + 0.512, 1e-12);
  close(expectedTokens(0.8, 3), 1 + expectedAccepted(0.8, 3), 1e-12);
  close(expectedTokens(0, 8), 1, 1e-12);
  close(expectedTokens(1, 5), 6, 1e-12);
});

test('seeded simulation lands on p and matches the geometric mean', () => {
  const { p, q } = distributions({ alignment: 0.6 });
  const alpha = acceptanceAlpha(p, q);
  const sim = simulate({ p, q, gamma: 5, rounds: 20000, seed: 7 });
  assert.ok(sim.tvFromTarget < 0.02, `TV ${sim.tvFromTarget}`);
  assert.ok(sim.tvFromTarget < totalVariation(sim.firstDist, q));
  close(sim.meanAccepted, expectedAccepted(alpha, 5), 0.05);
  // Deterministic replay.
  assert.deepEqual(simulate({ p, q, gamma: 5, rounds: 2000, seed: 7 }).firstDist,
    simulate({ p, q, gamma: 5, rounds: 2000, seed: 7 }).firstDist);
});

test('optimal gamma shrinks as draft cost and batch grow, to zero when saturated', () => {
  const cheap = optimalGamma({ alpha: 0.8, draftCost: 0.01 });
  const dear = optimalGamma({ alpha: 0.8, draftCost: 0.25 });
  assert.ok(cheap.gamma > dear.gamma, `${cheap.gamma} vs ${dear.gamma}`);
  assert.equal(optimalGamma({ alpha: 0.8, batch: 64 }).gamma, 0);
  assert.ok(speedup({ alpha: 0.8, gamma: 5, batch: 64 }) < 1);
  assert.ok(speedup({ alpha: 0.8, gamma: 5, batch: 1 }) > 3);
  assert.equal(optimalGamma({ alpha: 0 }).gamma, 0);
});

test('temperature flattens both distributions and raises alpha here', () => {
  const cold = distributions({ alignment: 0.82, temperature: 0.3 });
  const hot = distributions({ alignment: 0.82, temperature: 3 });
  assert.ok(acceptanceAlpha(hot.p, hot.q) > acceptanceAlpha(cold.p, cold.q));
});

test('tree node counts and budget allocation', () => {
  assert.equal(treeNodes(1, 7), 7);
  assert.equal(treeNodes(2, 3), 14);
  assert.equal(treeNodes(3, 5), 363);
  close(treeExpectedTokens(0.7, 1, 7), expectedTokens(0.7, 7), 1e-12);
  const best = bestTree({ alpha: 0.7, budget: 31 });
  assert.ok(best.nodes <= 31);
  assert.ok(best.tokens > expectedTokens(0.7, 31));
  assert.equal(bestTree({ alpha: 1, budget: 7 }).width, 1);
});

test('showpiece claim at shipped YAML settings', () => {
  const config = load(fs.readFileSync(
    new URL('../../config/showpieces.yaml', import.meta.url), 'utf8',
  ))['eagle-3-1-speculative-decoding'];
  const params = Object.fromEntries(config.controls.map((c) => [c.id, c.value]));
  const plan = planTree({
    alignment: params.alignment, gamma: params.gamma,
    width: params.width, seed: config.sim.seed,
  });
  assert.ok(plan.alpha > 0.75 && plan.alpha < 0.9, `alpha ${plan.alpha}`);
  assert.ok(plan.treeTokens > plan.tokens);
  assert.equal(plan.nodes.length, plan.nodesVerified);
  assert.ok(plan.accepted <= plan.gamma);
  // Exactness at the shipped alignment: output is p, not q.
  close(totalVariation(outputDistribution(plan.p, plan.q), plan.p), 0, 1e-12);
});
