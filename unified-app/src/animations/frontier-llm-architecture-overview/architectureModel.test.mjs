import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  MODELS, decodeFlopsPerToken, decodeReads, kvBytes, kvElements,
  mhaKvElements, modelById, paramBreakdown, planTowers, trainingFlops,
  weightBytes,
} from './architectureModel.js';

const close = (a, b, eps) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);
const disclosed = MODELS.filter((m) => m.config);

test('computed totals rebuild reported totals from config dimensions', () => {
  for (const m of disclosed) {
    const p = paramBreakdown(m);
    assert.ok(Math.abs(p.total / m.reported.totalB - 1) < 0.01,
      `${m.name}: computed ${p.total} vs reported ${m.reported.totalB}`);
    // Active within convention distance (embedding/head inclusion).
    assert.ok(Math.abs(p.active - m.reported.activeB) < 1.5,
      `${m.name}: active ${p.active} vs reported ${m.reported.activeB}`);
  }
});

test('segments sum to total and active is total minus inactive experts', () => {
  for (const m of disclosed) {
    const p = paramBreakdown(m);
    close(p.embedding + p.lmHead + p.attention + p.denseMlp + p.expertsTotal, p.total, 1e-9);
    close(p.total - p.inactiveExperts, p.active, 1e-9);
    assert.ok(p.activeShare > 0 && p.activeShare <= 1);
  }
  close(paramBreakdown(modelById('qwen3-32b')).activeShare, 1, 1e-12);
  assert.ok(paramBreakdown(modelById('deepseek-v3')).activeShare < 0.06);
});

test('undisclosed model stays null everywhere, never a plausible number', () => {
  const closed = modelById('closed-frontier');
  assert.equal(paramBreakdown(closed), null);
  assert.equal(kvElements(closed, 131072), null);
  assert.equal(kvBytes(closed, 131072), null);
  assert.equal(weightBytes(closed, 1), null);
  assert.equal(decodeReads(closed, { context: 131072 }), null);
  assert.equal(decodeFlopsPerToken(closed, 131072), null);
  assert.equal(closed.reported.totalB, null);
});

test('KV per token is set by attention layout, not model size', () => {
  const kiB = (id) => (kvElements(modelById(id), 131072).marginalPerToken * 2) / 1024;
  // Smallest model, largest cache; sliding-window MoE smallest.
  assert.ok(kiB('qwen3-32b') > kiB('qwen3-235b'));
  assert.ok(kiB('qwen3-235b') > kiB('deepseek-v3'));
  assert.ok(kiB('deepseek-v3') > kiB('gpt-oss-120b'));
  close(kiB('qwen3-32b'), 256, 1e-9);
  close(kiB('deepseek-v3'), (61 * 576 * 2) / 1024, 1e-9);
});

test('sliding layers cap cache growth; full layers keep growing', () => {
  const oss = modelById('gpt-oss-120b');
  const short = kvElements(oss, 128).total;
  const long = kvElements(oss, 131072).total;
  // Beyond the window only the 18 full layers add elements.
  close(long - short, 18 * 2 * 8 * 64 * (131072 - 128), 1);
  assert.equal(mhaKvElements(oss, 1024) > kvElements(oss, 1024).total, true);
  assert.equal(mhaKvElements(modelById('deepseek-v3'), 1024), null);
});

test('GQA counterfactual: MHA would multiply Qwen3-32B cache by heads ratio', () => {
  const q = modelById('qwen3-32b');
  close(mhaKvElements(q, 131072) / kvElements(q, 131072).total, 64 / 8, 1e-9);
});

test('decode reads cross over from weights to cache as context grows', () => {
  const q = modelById('qwen3-32b');
  const short = decodeReads(q, { context: 4096, bytesPerParam: 1 });
  const long = decodeReads(q, { context: 131072, bytesPerParam: 1 });
  assert.ok(short.kvShare < 0.1);
  assert.ok(long.kvShare > 0.45 && long.kvShare < 0.6);
  assert.ok(long.crossoverContext > 100000 && long.crossoverContext < 160000);
  // MLA keeps V3 weight-bound far longer.
  const v3 = decodeReads(modelById('deepseek-v3'), { context: 131072, bytesPerParam: 1 });
  assert.ok(v3.kvShare < 0.25);
  assert.ok(v3.crossoverContext > 400000);
});

test('embedding share is a small-model tax', () => {
  const oss = paramBreakdown(modelById('gpt-oss-120b'));
  const v3 = paramBreakdown(modelById('deepseek-v3'));
  assert.ok(oss.embeddingShareOfActive > 0.18);
  assert.ok(v3.embeddingShare < 0.005);
});

test('training flops rule uses active params', () => {
  close(trainingFlops(37, 14.8e12), 3.2856e24, 1e21);
  const flops = decodeFlopsPerToken(modelById('qwen3-32b'), 131072);
  assert.ok(flops.attention > 0 && flops.total > flops.weights);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(
    new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml['frontier-llm-architecture-overview'];
  assert.ok(entry, 'showpiece registered in YAML');
  const metric = entry.controls.find((c) => c.id === 'metric').value;
  const contextK = entry.controls.find((c) => c.id === 'contextK').value;
  const plan = planTowers({ metric, context: contextK * 1024 });
  const byId = Object.fromEntries(plan.towers.map((t) => [t.id, t]));
  // Total ranking: V3 tallest, dense 32B shortest disclosed tower.
  assert.ok(byId['deepseek-v3'].height > byId['qwen3-235b'].height);
  assert.ok(byId['qwen3-235b'].height > byId['gpt-oss-120b'].height);
  assert.ok(byId['gpt-oss-120b'].height > byId['qwen3-32b'].height);
  // Most of the V3 tower is inactive experts.
  const inactive = byId['deepseek-v3'].segments
    .find((s) => s.id === 'inactiveExperts').value;
  assert.ok(inactive / byId['deepseek-v3'].total > 0.9);
  // Closed model: empty plinth, no value invented.
  assert.equal(byId['closed-frontier'].disclosed, false);
  assert.equal(byId['closed-frontier'].value, null);
  assert.equal(byId['closed-frontier'].height, 0);
  // KV metric reshuffles: dense 32B cache beats V3 at shipped context.
  const kvPlan = planTowers({ metric: 'kv', context: contextK * 1024 });
  const kvById = Object.fromEntries(kvPlan.towers.map((t) => [t.id, t]));
  assert.ok(kvById['qwen3-32b'].value > kvById['deepseek-v3'].value);
});
