import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  PRESETS, ROUTING_DEFAULTS, accountingFor, clampTopK, combinations,
  distillToy, epForPreset, epTraffic, planDispatch, presetById, presetRouting, simulate,
} from './frontierMoeModel.js';

const close = (a, b, eps) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('computed accounting rebuilds the three disclosed design points', () => {
  const expected = {
    'deepseek-v3': [670.92, 37.44, 5.58],
    'qwen3-235b': [235.04, 22.14, 9.42],
    'llama4-maverick': [400.70, 17.17, 4.28],
  };
  for (const [id, [total, active, share]] of Object.entries(expected)) {
    const p = presetById(id).breakdown;
    close(p.total, total, 0.05);
    close(p.active, active, 0.05);
    close(p.activeShare * 100, share, 0.05);
    // Segments sum, active is total minus inactive experts: layers counted.
    close(p.embedding + p.lmHead + p.attention + p.denseMlp + p.expertsTotal, p.total, 1e-9);
    close(p.total - p.inactiveExperts, p.active, 1e-9);
  }
  // Maverick alternation is in the config, not a fudge factor.
  const mav = presetById('llama4-maverick').config;
  assert.equal(mav.denseLayers + mav.moeLayers, mav.layers);
  assert.equal(mav.experts + mav.sharedExperts, 129);
});

test('closed and undisclosed stay null, never a plausible number', () => {
  const closed = presetById('closed-frontier');
  assert.equal(closed.config, null);
  assert.equal(closed.breakdown, null);
  assert.equal(closed.reported.totalB, null);
  assert.equal(accountingFor(closed, { topK: 8, shared: 1 }), null);
  assert.equal(epForPreset(closed, {}), null);
  assert.equal(presetRouting(closed), null);
  // Maverick's balancer / gating are undisclosed; its distillation is not.
  const mav = presetById('llama4-maverick');
  assert.equal(mav.notes.balancer, null);
  assert.equal(mav.notes.gating, null);
  assert.match(mav.notes.distillation, /router distillation undisclosed/);
});

test('preset routing restores each shape, toy is top-2 with no shared expert', () => {
  assert.deepEqual(presetRouting(presetById('toy')), { experts: 8, topK: 2, shared: 0 });
  assert.deepEqual(presetRouting(presetById('deepseek-v3')), { experts: 256, topK: 8, shared: 1 });
  assert.deepEqual(presetRouting(presetById('qwen3-235b')), { experts: 128, topK: 8, shared: 0 });
  assert.deepEqual(presetRouting(presetById('llama4-maverick')), { experts: 128, topK: 1, shared: 1 });
});

test('top-k clamps to the expert count in accounting and traffic', () => {
  assert.equal(clampTopK(99, 8), 8);
  assert.equal(clampTopK(0, 8), 1);
  const toy = accountingFor(presetById('toy'), { topK: 99, shared: 0 });
  assert.equal(toy.topK, 8);
  close(toy.active, toy.total, 1e-12); // routing to every expert is dense
  const wide = accountingFor(presetById('llama4-maverick'), { topK: 8, shared: 1 });
  const shipped = accountingFor(presetById('llama4-maverick'), {});
  assert.ok(wide.active > shipped.active);
  close(shipped.active, presetById('llama4-maverick').breakdown.active, 1e-12);
});

test('seeded routing defaults collapse; gamma 3 recovers on the same tokens', () => {
  const raw = simulate({ ...ROUTING_DEFAULTS, gamma: 0 });
  close(raw.dropRate * 100, 35.6, 0.1);
  close(raw.fullyDroppedRate * 100, 21.6, 0.1);
  close(raw.maxMean, 3.72, 0.01);
  close(raw.auxLoss, 1.258, 0.001);
  assert.equal(raw.dead, 3);
  close(raw.purity * 100, 57.2, 0.1);
  const balanced = simulate({ ...ROUTING_DEFAULTS, gamma: 3 });
  close(balanced.dropRate * 100, 3.0, 0.1);
  close(balanced.maxMean, 1.12, 0.01);
  assert.ok(balanced.quality > raw.quality);
  assert.ok(balanced.straggler < raw.straggler);
  // Loads sum to assignments; kept + dropped is exact.
  assert.equal(raw.loads.reduce((a, b) => a + b, 0), raw.assignments);
  assert.equal(raw.dropped, raw.assignments - raw.kept.reduce((a, b) => a + b, 0));
});

test('expert-parallel bytes at real dims, time splits bandwidth and latency', () => {
  const qwen = presetById('qwen3-235b');
  close(epForPreset(qwen, { topK: 8 }).perLayerBytes / 1e6, 469.8, 0.1);
  close(epForPreset(qwen, { topK: 1 }).perLayerBytes / 1e6, 58.7, 0.1);
  const ep = epForPreset(qwen, { topK: 8 });
  close(ep.totalBytes, ep.perLayerBytes * qwen.config.moeLayers, 1);
  close(ep.seconds, ep.bandwidthSeconds + ep.latencySeconds, 1e-15);
  // Monotonic in latency, decreasing in bandwidth.
  const base = { topK: 8, dModel: 4096, moeLayers: 94 };
  assert.ok(epTraffic({ ...base, latencyUs: 20 }).seconds
    > epTraffic({ ...base, latencyUs: 5 }).seconds);
  assert.ok(epTraffic({ ...base, bandwidthGBs: 400 }).seconds
    < epTraffic({ ...base, bandwidthGBs: 100 }).seconds);
  // One GPU: nothing crosses devices, latency term remains per layer.
  const local = epTraffic({ ...base, gpus: 1, latencyUs: 5 });
  assert.equal(local.totalBytes, 0);
  close(local.seconds, 5e-6 * 94, 1e-15);
});

test('fine-grained combinations C(256, 8) are exact', () => {
  assert.equal(combinations(256, 8), 409663695276000);
  assert.equal(combinations(8, 2), 28);
});

test('distillation toy: soft targets fix KL, hard-only worsens it', () => {
  const soft = distillToy({ alpha: 0.6, temperature: 2 });
  assert.ok(soft.after.kl < soft.before.kl);
  assert.ok(soft.after.agreement > soft.before.agreement);
  const hard = distillToy({ alpha: 0, temperature: 2 });
  assert.ok(hard.after.kl > hard.before.kl); // argmax only: overconfident
  assert.ok(hard.after.agreement > hard.before.agreement);
  // Deterministic: same seed, same numbers.
  assert.deepEqual(distillToy({ alpha: 0.6, temperature: 2 }), soft);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(
    new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml['frontier-moe-systems'];
  assert.ok(entry, 'showpiece registered in YAML');
  const gamma = entry.controls.find((c) => c.id === 'gamma').value;
  const capacityFactor = entry.controls.find((c) => c.id === 'capacityFactor').value;
  const plan = planDispatch({ gamma, capacityFactor });
  // Shipped plate shows the collapse: a third dropped beside quality.
  close(plan.dropRate * 100, 35.6, 0.1);
  assert.ok(plan.quality < 0.65);
  assert.equal(plan.gpus.length, 8);
  assert.ok(plan.gpus.every((g) => g.experts.length === 4));
  const dropped = plan.gpus.flatMap((g) => g.experts).reduce((s, e) => s + e.dropped, 0);
  assert.ok(dropped > 0);
  // The control the caption invites actually recovers it.
  const fixed = planDispatch({ gamma: 3, capacityFactor });
  assert.ok(fixed.dropRate < 0.05);
  assert.ok(fixed.quality > plan.quality);
  assert.ok(fixed.straggler < plan.straggler);
});

test('no Math.random in lesson, model or showpiece', () => {
  for (const rel of ['./index.jsx', './frontierMoeModel.js',
    '../../components/showpieces/sims/expertDispatch.js']) {
    const src = fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.ok(!src.includes('Math.random'), rel);
  }
  assert.ok(PRESETS.every((p) => p.source && p.notes));
});
