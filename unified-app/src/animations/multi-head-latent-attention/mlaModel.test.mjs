import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  DEEPSEEK,
  absorptionCheck,
  cacheAccounting,
  cachePerToken,
  decodeCoreMacs,
  decodeStep,
  makeToy,
  planLatentBottleneck,
  prefillMacs,
  queryCompression,
  rankBottleneck,
  ropeOnContentError,
  ropeRotate,
} from './mlaModel.js';

test('absorbed and explicit paths agree to machine precision', () => {
  for (const latent of [4, 16, 32]) {
    const toy = makeToy({ latent });
    for (const pos of [0, 5, toy.tokens - 1]) {
      const check = absorptionCheck(toy, pos);
      assert.ok(check.maxWeightDiff < 1e-12, `weights ${check.maxWeightDiff}`);
      assert.ok(check.maxOutputDiff < 1e-12, `output ${check.maxOutputDiff}`);
    }
  }
});

test('attention weights are distributions on both paths', () => {
  const toy = makeToy({});
  for (const path of ['explicit', 'absorbed']) {
    const { weights } = decodeStep(toy, 10, path);
    for (const row of weights) {
      assert.equal(row.length, 11);
      assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) - 1) < 1e-12);
      assert.ok(row.every((w) => w > 0));
    }
  }
});

test('RoPE rotation preserves norms and relative offsets', () => {
  const x = [0.3, -1.2, 0.7, 2.0];
  const y = [-0.5, 0.9, 1.4, -0.2];
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  assert.ok(Math.abs(Math.hypot(...ropeRotate(x, 9)) - Math.hypot(...x)) < 1e-12);
  // Shifting both positions by the same amount keeps the dot product.
  const a = dot(ropeRotate(x, 13), ropeRotate(y, 4));
  const b = dot(ropeRotate(x, 20), ropeRotate(y, 11));
  assert.ok(Math.abs(a - b) < 1e-12, `${a} vs ${b}`);
});

test('RoPE on content keys breaks naive absorption materially', () => {
  const toy = makeToy({});
  const error = ropeOnContentError(toy);
  assert.ok(error.meanError > 0.2, `mean ${error.meanError}`);
  assert.ok(error.maxError > error.meanError);
  // At position 0 there is no rotation, so a single-token context is exact.
  const single = ropeOnContentError(toy, 0);
  assert.ok(single.maxError < 1e-12);
});

test('DeepSeek cache accounting matches the published dimensions', () => {
  for (const config of Object.values(DEEPSEEK)) {
    const perToken = cachePerToken(config);
    assert.equal(perToken.mla, 576);
    assert.equal(perToken.mha, 32768);
    assert.equal(perToken.mqa, 256);
    const accounting = cacheAccounting(config, { context: 131072, kvHeads: 8 });
    assert.equal(accounting.perToken.gqa, 2048);
    assert.ok(Math.abs(accounting.equivalentGqaHeads - 2.25) < 1e-12);
    assert.ok(accounting.mlaVsMha < 0.02);
    // 576 numbers * 61 layers * 128K tokens * 2 bytes for V3.
    if (config.layers === 61) {
      assert.ok(Math.abs(accounting.totalBytes.mla / 1e9 - 9.21) < 0.01);
      assert.ok(accounting.totalBytes.mha / 1e9 > 500);
    }
  }
});

test('decode core: absorbed MLA does more arithmetic, materialised far more', () => {
  const macs = decodeCoreMacs(DEEPSEEK.v3, 131072);
  const ratio = macs.mlaAbsorbed / macs.mha;
  assert.ok(ratio > 4 && ratio < 4.5, `ratio ${ratio}`);
  assert.ok(macs.mlaMaterialized > 100 * macs.mlaAbsorbed);
  // Query absorption does not grow with context.
  assert.equal(
    decodeCoreMacs(DEEPSEEK.v3, 1024).queryAbsorption,
    decodeCoreMacs(DEEPSEEK.v3, 131072).queryAbsorption,
  );
  // Core MACs scale linearly with context on every path.
  const half = decodeCoreMacs(DEEPSEEK.v3, 65536);
  assert.equal(macs.mlaAbsorbed, 2 * half.mlaAbsorbed);
});

test('prefill projections favour MLA, absorbed prefill core does not', () => {
  const prefill = prefillMacs(DEEPSEEK.v3, 4096);
  assert.ok(prefill.mlaProjections < prefill.mhaProjections / 5);
  assert.ok(prefill.mlaAbsorbedCore > 4 * prefill.mhaCore);
});

test('query compression shrinks activations, not the cache', () => {
  const comp = queryCompression(DEEPSEEK.v3);
  assert.equal(comp.fullActivation, 24576);
  assert.equal(comp.lowRankActivation, 1536);
  assert.equal(comp.fullActivation / comp.lowRankActivation, 16);
  assert.ok(comp.lowRankParams < comp.fullParams / 3);
});

test('rank bottleneck: latent beats head-sharing at equal cache on a decaying spectrum', () => {
  const bottleneck = rankBottleneck({});
  // Errors fall as the latent widens, and vanish at full width.
  assert.ok(bottleneck.mlaError(4) > bottleneck.mlaError(8));
  assert.ok(bottleneck.mlaError(8) > bottleneck.mlaError(16));
  assert.ok(bottleneck.mlaError(64) < 1e-12);
  // Latent 8 + RoPE 4 = 12 cached numbers vs MQA's 16.
  assert.ok(bottleneck.mlaError(8) < 0.3);
  assert.ok(bottleneck.gqaError(1) > 0.8);
  assert.ok(bottleneck.mlaError(8) < bottleneck.gqaError(1) / 3);
  // Full GQA (every head its own key) is exact.
  assert.ok(bottleneck.gqaError(8) < 1e-12);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(
    new URL('../../config/showpieces.yaml', import.meta.url), 'utf8',
  ));
  const entry = yaml['multi-head-latent-attention'];
  const controls = Object.fromEntries(
    entry.controls.map((control) => [control.id, control.value]),
  );
  const plan = planLatentBottleneck({
    latent: controls.latent,
    tokens: controls.tokens,
    seed: entry.sim.seed,
  });
  // Absorption is exact at the shipped settings.
  assert.ok(plan.maxOutputDiff < 1e-12, `diff ${plan.maxOutputDiff}`);
  assert.ok(plan.maxWeightDiff < 1e-12);
  // The bottleneck actually compresses: cache well under MHA.
  assert.equal(plan.cache.mla, controls.latent + 4);
  assert.ok(plan.cache.mla < plan.cache.mha / 4);
  // Attention mass is a distribution over the shown tokens.
  const total = plan.meanWeight.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(total - 1) < 1e-12);
  assert.equal(plan.latents.length, controls.tokens);
  assert.equal(plan.latents[0].length, controls.latent);
  // Narrowing the latent shrinks the cache readout.
  const narrow = planLatentBottleneck({ latent: 4, tokens: controls.tokens, seed: entry.sim.seed });
  assert.ok(narrow.cache.mla < plan.cache.mla);
});
