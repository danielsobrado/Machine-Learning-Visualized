import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  CONFIGS, attentionMacs, causalPairs, effectiveLength, extrapolationRows,
  kvBytes, planNeedle, positionBias, positionSweep, promptCacheCost,
  ragCrossover, retrievalRate, retrievalTrial, unseenDistanceShare,
} from './longContextModel.js';

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test('position bias is U-shaped and weights sum to one', () => {
  assert.ok(positionBias(0.02) > positionBias(0.5));
  assert.ok(positionBias(0.98) > positionBias(0.5));
  close(positionBias(0.02), positionBias(0.98), 1e-12);
  const trial = retrievalTrial({ tokens: 1024, seed: 3 });
  close(trial.weights.reduce((s, w) => s + w, 0), 1, 1e-12);
  assert.equal(trial.isNeedle.filter(Boolean).length, 1);
});

test('lost in the middle: edges beat the middle at fixed length', () => {
  const rows = positionSweep({ tokens: 4096, trials: 60 });
  const at = (p) => rows.find((r) => r.position === p);
  assert.ok(at(0.02).successRate > 0.85, `${at(0.02).successRate}`);
  assert.ok(at(0.98).successRate > 0.85);
  assert.ok(at(0.5).successRate < 0.45, `${at(0.5).successRate}`);
  assert.ok(at(0.5).needleMass < at(0.98).needleMass / 2);
});

test('length and similar distractors degrade retrieval; random ones barely do', () => {
  const short = retrievalRate({ tokens: 512, trials: 60 });
  const long = retrievalRate({ tokens: 32768, trials: 40 });
  assert.ok(short.successRate > long.successRate + 0.4);
  const clean = retrievalRate({ tokens: 4096, similarShare: 0, trials: 60 });
  const loaded = retrievalRate({ tokens: 4096, similarShare: 0.05, trials: 60 });
  assert.ok(clean.successRate > 0.85, `${clean.successRate}`);
  assert.ok(loaded.successRate < clean.successRate - 0.5);
  const eff = effectiveLength({ position: 0.5, trials: 32, threshold: 0.5 });
  assert.ok(eff.effective <= 2048, `${eff.effective}`);
  const effEdge = effectiveLength({ position: 0.98, trials: 32, threshold: 0.5 });
  assert.ok(effEdge.effective >= 16384, `${effEdge.effective}`);
});

test('multi-needle: mass rises while all-found success falls', () => {
  const one = retrievalRate({ tokens: 4096, needles: 1, trials: 60 });
  const five = retrievalRate({ tokens: 4096, needles: 5, trials: 60 });
  assert.ok(five.needleMass > one.needleMass);
  assert.ok(five.successRate < one.successRate);
});

test('RAG crossover: recall ceiling, reader tokens, full-context decay', () => {
  const small = ragCrossover({ corpusTokens: 32768 });
  const large = ragCrossover({ corpusTokens: 1048576 });
  assert.ok(small.fullSuccess > large.fullSuccess);
  assert.ok(large.ragSuccess > large.fullSuccess);
  assert.ok(large.recall < small.recall);
  close(large.ragSuccess, large.recall * large.readerSuccess, 1e-12);
  assert.equal(large.readerTokens, 8192);
  assert.ok(large.tokenRatio < 0.01);
  const moreK = ragCrossover({ corpusTokens: 262144, topK: 32 });
  const lessK = ragCrossover({ corpusTokens: 262144, topK: 2 });
  assert.ok(moreK.recall >= lessK.recall);
});

test('accounting: KV linear, prefill quadratic, closed undisclosed', () => {
  const qwen = CONFIGS.find((c) => c.id === 'qwen3-32b');
  const gpt = CONFIGS.find((c) => c.id === 'gpt-oss-120b');
  const v3 = CONFIGS.find((c) => c.id === 'deepseek-v3');
  const closed = CONFIGS.find((c) => c.id === 'closed');
  assert.equal(kvBytes(closed, 131072), null);
  assert.equal(attentionMacs(closed, 131072), null);
  close(kvBytes(qwen, 262144) / kvBytes(qwen, 131072), 2, 1e-12);
  // Sliding layers cap: gpt-oss cache grows slower than linear from 128.
  assert.ok(kvBytes(gpt, 262144) / kvBytes(gpt, 131072) < 2);
  assert.ok(kvBytes(gpt, 131072) < kvBytes(qwen, 131072) / 4);
  // MLA: 61 layers x 576 numbers x 2 bytes per token.
  assert.equal(kvBytes(v3, 1), 61 * 576 * 2);
  const macs = attentionMacs(qwen, 131072);
  const macs2 = attentionMacs(qwen, 262144);
  assert.ok(macs2.prefill / macs.prefill > 3.9 && macs2.prefill / macs.prefill < 4.1);
  close(macs2.decodePerToken / macs.decodePerToken, 2, 1e-12);
  assert.equal(causalPairs(3), 6);
});

test('prompt caching saves prefill, decode pairs unchanged', () => {
  const cost = promptCacheCost({ prefixTokens: 100000, suffixTokens: 500, questions: 20 });
  assert.ok(cost.prefillSavedShare > 0.9);
  assert.ok(cost.totalSavedShare < cost.prefillSavedShare);
  assert.equal(cost.decodePairs, 20 * 256 * 100500);
  const one = promptCacheCost({ prefixTokens: 100000, suffixTokens: 500, questions: 1 });
  assert.ok(one.prefillSavedShare < cost.prefillSavedShare);
});

test('extrapolation: unseen-distance share is exact combinatorics', () => {
  assert.equal(unseenDistanceShare(8192, 8192), 0);
  close(unseenDistanceShare(32768, 8192), causalPairs(24576) / causalPairs(32768), 1e-15);
  const rows = extrapolationRows(8192);
  assert.ok(rows[2].unseenShare > 0.55 && rows[2].unseenShare < 0.57);
  assert.ok(rows[4].unseenShare > 0.87);
  close(rows[2].neighbourAngleScale, 0.25, 1e-12);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(
    new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml['long-context-frontier-models'];
  const params = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planNeedle({
    tokens: 2 ** params.tokensPow, position: params.position,
    similarShare: params.similar, seed: entry.sim.seed,
  });
  assert.equal(plan.cells.length, 96);
  assert.equal(plan.cells.filter((c) => c.needle).length, 1);
  close(plan.cells.reduce((s, c) => s + c.mass, 0), 1, 1e-9);
  // The claim: middle depth loses to the end at shipped settings.
  assert.ok(plan.edgeSuccess > plan.exactSuccess + 0.4,
    `${plan.edgeSuccess} vs ${plan.exactSuccess}`);
  assert.ok(plan.exactMass < 0.15);
});
