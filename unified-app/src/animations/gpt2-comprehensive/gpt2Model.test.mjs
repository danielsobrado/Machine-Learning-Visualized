import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import { createRandom } from '../../components/terrain/terrainModel.js';
import {
  GPT2_CONFIGS,
  REPRODUCTION_RECIPE,
  TOKEN_EXAMPLES,
  accumulatedGradient,
  attentionWeights,
  configById,
  countWeights,
  decodeCost,
  effectiveBatchTokens,
  geluNew,
  kvCacheBytes,
  kvCacheInfo,
  layerNorm,
  lrAt,
  sampleNext,
  samplingDistribution,
  tyingSaving,
} from './gpt2Model.js';
import { generateMiniature } from '../../components/showpieces/sims/gpt2MiniatureModel.js';

const close = (actual, expected, tolerance = 1e-9) => {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
};

test('released checkpoints count exactly, biases and final norm included', () => {
  assert.deepEqual(
    GPT2_CONFIGS.map((config) => countWeights(config).total),
    [124439808, 354823168, 774030080, 1557611200],
  );
  const small = countWeights(configById('small'));
  assert.equal(small.perBlock, 7087872);
  assert.equal(small.tokenEmbedding, 38597376);
  assert.equal(small.finalNorm, 1536);
  // Every size keeps head width 64; heads split the width, not shrink it.
  GPT2_CONFIGS.forEach((config) => assert.equal(config.width / config.heads, 64));
  assert.equal(configById('small').width * 4, 3072);
});

test('tying saves one whole table, about 31% of the small model', () => {
  const saving = tyingSaving(configById('small'));
  assert.equal(saving.table, 38597376);
  close(saving.shareOfTotal, 0.31017, 1e-4);
  assert.equal(saving.untiedTotal, 124439808 + 38597376);
  // The share shrinks as blocks grow: XL is only about 5%.
  close(tyingSaving(configById('xl')).shareOfTotal, 0.05162, 1e-4);
});

test('KV cache bytes are exact and context overflow is flagged', () => {
  assert.equal(kvCacheBytes(configById('small'), 1024, 2), 36 * 1024 * 1024);
  assert.equal(kvCacheInfo(configById('small'), 1024, 2).mebibytes, 36);
  assert.equal(kvCacheInfo(configById('xl'), 1024, 2).mebibytes, 300);
  assert.equal(kvCacheInfo(configById('small'), 1024).overflow, false);
  assert.equal(kvCacheInfo(configById('small'), 1025).overflow, true);
  assert.equal(kvCacheInfo(configById('small'), 1, 2).perTokenBytes, 36864);
});

test('causal attention rows sum to one with future columns exactly zero', () => {
  const rows = attentionWeights([[2, 9, 9], [1, 0, 9], [0, 1, 2]]);
  rows.forEach((row, i) => {
    close(row.reduce((sum, value) => sum + value, 0), 1, 1e-12);
    row.forEach((value, j) => { if (j > i) assert.equal(value, 0); });
  });
  assert.deepEqual(rows[0], [1, 0, 0]);
  close(rows[1][0], Math.E / (Math.E + 1), 1e-12);
});

test('layer norm uses eps 1e-5 and gelu_new is the tanh approximation', () => {
  const normed = layerNorm([1, 2, 3, 4], [1, 1, 1, 1], [0, 0, 0, 0]);
  close(normed.reduce((sum, value) => sum + value, 0), 0, 1e-12);
  close(normed[3], 1.5 / Math.sqrt(1.25 + 1e-5), 1e-12);
  // A constant vector normalises to the bias, not NaN: epsilon at work.
  assert.deepEqual(layerNorm([5, 5], [2, 3], [0.1, -0.1]), [0.1, -0.1]);
  close(geluNew(0), 0);
  close(geluNew(1), 0.8411919906082768, 1e-12);
  close(geluNew(-1), -0.15880800939172324, 1e-12);
  close(geluNew(2), 1.954597694087775, 1e-12);
});

test('top-p keeps the crossing token and renormalises to one', () => {
  const logits = [3, 2, 1, 0];
  const { kept, keptMass } = samplingDistribution(logits, { topP: 0.9 });
  // Raw mass of the kept prefix exceeds p; that is correct, not a bug.
  assert.ok(keptMass > 0.9 && keptMass < 1);
  close(kept.reduce((sum, entry) => sum + entry.probability, 0), 1, 1e-12);
  kept.forEach((entry) => close(entry.probability, entry.raw / keptMass, 1e-12));
  const topK = samplingDistribution(logits, { topK: 2 });
  assert.equal(topK.kept.length, 2);
  close(topK.kept.reduce((sum, entry) => sum + entry.probability, 0), 1, 1e-12);
  // Temperature sharpens below 1 and flattens above 1.
  const sharp = samplingDistribution(logits, { temperature: 0.5 }).kept[0].probability;
  const flat = samplingDistribution(logits, { temperature: 2 }).kept[0].probability;
  assert.ok(sharp > flat);
});

test('greedy is temperature zero and seeded sampling replays exactly', () => {
  assert.equal(sampleNext([0.1, 2, -1], { temperature: 0 }).index, 1);
  const run = () => {
    const random = createRandom(42);
    return Array.from({ length: 12 }, () => sampleNext([2, 1, 0.5, 0], { temperature: 0.9, topP: 0.95, random }).index);
  };
  assert.deepEqual(run(), run());
  assert.ok(run().every((index) => index >= 0 && index < 4));
});

test('accumulation averages microbatch gradients; the schedule is a true cosine', () => {
  assert.deepEqual(accumulatedGradient([[2, 4], [4, 8], [6, 12], [8, 16]]), [5, 10]);
  assert.equal(effectiveBatchTokens({ microBatch: 8, sequence: 1024, steps: 8, devices: 8 }), 524288);
  const { peak, floor, warmup, total } = REPRODUCTION_RECIPE;
  assert.equal(lrAt(0), 0);
  close(lrAt(warmup), peak, 1e-15);
  close(lrAt(total), floor, 1e-15);
  close(lrAt((warmup + total) / 2), (peak + floor) / 2, 1e-12);
  assert.ok(lrAt(warmup + 1000) < peak && lrAt(total - 1000) > floor);
});

test('decode with a cache is not quadratic in context', () => {
  const small = configById('small');
  const at512 = decodeCost(small, 512);
  const at1024 = decodeCost(small, 1024);
  // Doubling context only doubles the attention-read term.
  assert.equal(at1024.attentionRead, 2 * at512.attentionRead);
  assert.equal(at1024.withCache - at512.withCache, at512.attentionRead);
  assert.ok(at1024.withoutCache > 100 * at1024.withCache);
});

test('token examples are the verified released-tokenizer ids', () => {
  const byText = Object.fromEntries(TOKEN_EXAMPLES.map((entry) => [entry.text, entry.ids]));
  assert.deepEqual(byText.Hello, [15496]);
  assert.deepEqual(byText[' world'], [995]);
  assert.deepEqual(byText.hello, [31373]);
  assert.deepEqual(byText[' hello'], [23748]);
  assert.deepEqual(byText.HELLO, [13909, 3069, 46]);
  assert.deepEqual(byText['<|endoftext|>'], [50256]);
});

test('the shipped showpiece settings sort, renormalise and quote exact GPT-2 numbers', () => {
  const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml['gpt2-comprehensive'];
  assert.ok(entry, 'showpiece registered in YAML');
  const params = Object.fromEntries(entry.controls.map(({ id, value }) => [id, value]));
  const asset = JSON.parse(fs.readFileSync(new URL('../../components/showpieces/assets/sorter.json', import.meta.url), 'utf8'));
  const run = generateMiniature(asset, {
    word: params.word,
    temperature: params.temperature,
    topP: params.topP,
    seed: params.seed,
  });
  assert.equal(run.output, [...run.letters].sort().join(''));
  run.steps.forEach((step) => {
    close(step.kept.reduce((sum, kept) => sum + kept.probability, 0), 1, 1e-9);
    assert.ok(step.probability > 0 && step.probability <= 1);
  });
  assert.equal(entry.sim.gpt2SmallParameters, 124439808);
  assert.equal(entry.sim.kvMebibytesAt1024, 36);
  assert.match(entry.caption, /miniature|stand-in/i);
  assert.match(entry.caption, /not GPT-2/i);
});
