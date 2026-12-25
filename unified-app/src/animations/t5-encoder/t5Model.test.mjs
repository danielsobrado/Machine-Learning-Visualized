import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import {
  CONFIGS, TASK_PREFIXES, VOCAB, attentionToy, bucketRanges, corruptSpans,
  corruptionAccounting, futureInfluence, generationCost, paddingMass,
  parameterCount, planSpanTiles, relativeBucket, restoreSpans,
} from './t5Model.js';

const words = 'the small red fox jumped over the lazy dog and ran into the quiet forest before dark'.split(' ');

test('span corruption round-trips and counts every token once', () => {
  for (const rate of [0.1, 0.15, 0.3, 0.5]) {
    for (const span of [1, 2, 3, 5]) {
      for (const seed of [1, 3, 42]) {
        const plan = corruptSpans(words, { rate, span, seed });
        assert.deepEqual(restoreSpans(words, plan), words, `${rate}/${span}/${seed}`);
        assert.equal(plan.input.length, words.length - plan.hidden + plan.runs);
        assert.equal(plan.target.length, plan.hidden + plan.runs + 1);
        const hiddenWords = plan.target.filter((x) => x.word !== undefined).length;
        assert.equal(hiddenWords, plan.hidden);
        const sentinels = plan.input.filter((x) => x.sentinel !== undefined).map((x) => x.sentinel);
        assert.deepEqual(sentinels, Array.from({ length: plan.runs }, (_, i) => i));
        for (const [start, end] of plan.spans) assert.ok(end > start);
      }
    }
  }
});

test('paper setting accounting: short target, sentinel overhead explicit', () => {
  const a = corruptionAccounting(512, 0.15, 3);
  assert.equal(a.hidden, 77);
  assert.equal(a.spans, 26);
  assert.equal(a.inputLength, 461);
  assert.equal(a.targetLength, 104);
  assert.ok(a.decoderStepSavingVsFull > 0.79);
  assert.ok(a.targetLength > a.bertTargets, 'sentinels cost target tokens vs BERT-style');
  assert.equal(a.sentinelVocab, 100);
  assert.equal(VOCAB, 32128);
});

test('relative buckets: exact near, logarithmic far, saturated past 128', () => {
  for (let d = 1; d < 8; d += 1) assert.equal(relativeBucket(d), 16 + d);
  for (let d = 1; d < 8; d += 1) assert.equal(relativeBucket(-d), d);
  assert.equal(relativeBucket(0), 0);
  assert.equal(relativeBucket(128), 31);
  assert.equal(relativeBucket(512), 31, 'saturated: 128 and 512 share a bucket');
  assert.equal(relativeBucket(-512), 15);
  // Causal decoder: only distance back matters, future offsets clamp to 0.
  assert.equal(relativeBucket(-7, { bidirectional: false }), 7);
  assert.equal(relativeBucket(5, { bidirectional: false }), 0);
  assert.equal(relativeBucket(-512, { bidirectional: false }), 31);
  const ranges = bucketRanges();
  assert.equal(ranges.length, 31, 'bucket 16 is unreachable: offset 0 lands in bucket 0');
  assert.ok(!ranges.some((r) => r.bucket === 16));
  const widest = Math.max(...ranges.map((r) => r.hi - r.lo));
  assert.ok(widest > 300, 'far buckets span hundreds of offsets');
});

test('bidirectional encoder sees the future; causal mask sees exactly none', () => {
  const open = futureInfluence({ causal: false });
  const causal = futureInfluence({ causal: true });
  assert.ok(open.firstTokenShift > 0.1);
  assert.ok(open.futureMass > 0.3);
  assert.equal(causal.firstTokenShift, 0);
  assert.equal(causal.futureMass, 0);
});

test('attention rows sum to one; unmasked padding steals measurable mass', () => {
  const { weights } = attentionToy(words.slice(0, 8), { padCount: 2 });
  for (const row of weights) {
    assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  }
  const pad = paddingMass({ realTokens: 6, padTokens: 2 });
  assert.equal(pad.masked, 0);
  assert.ok(pad.unmasked > 0.05, `unmasked pad mass ${pad.unmasked}`);
});

test('config calculator rebuilds reported totals; encoder is the borrowed half', () => {
  for (const config of CONFIGS) {
    const p = parameterCount(config);
    const ratio = p.total / config.reported;
    assert.ok(ratio > 0.93 && ratio < 1.04, `${config.label} ratio ${ratio}`);
    assert.ok(p.encoderShare > 0.42 && p.encoderShare < 0.6, config.label);
  }
  const original = parameterCount(CONFIGS.find((c) => c.id === '11b'));
  const v11 = parameterCount(CONFIGS.find((c) => c.id === 'v11-xxl'));
  // Same 11B headline, different shapes: narrow-and-huge-FFN vs wide gated.
  assert.equal(CONFIGS.find((c) => c.id === '11b').dModel, 1024);
  assert.equal(CONFIGS.find((c) => c.id === 'v11-xxl').dModel, 4096);
  assert.ok(Math.abs(v11.encoder - 4.76e9) < 0.05e9, 'v1.1-XXL encoder ~4.7B');
  assert.ok(original.inner === 16384 && v11.inner === 4096);
  const small = parameterCount(CONFIGS[0]);
  assert.ok(small.embeddingShare > 0.25, 'small model is mostly embedding table');
});

test('generation cost: encoder once, decoder per token, beam multiplies decoder only', () => {
  const base = CONFIGS[1];
  const short = generationCost(base, { sourceTokens: 512, targetTokens: 8, beam: 1 });
  const long = generationCost(base, { sourceTokens: 512, targetTokens: 256, beam: 1 });
  assert.equal(short.encoderMacs, long.encoderMacs, 'encoder does not depend on output length');
  assert.ok(short.encoderShareOfMacs > 0.9);
  assert.ok(long.encoderShareOfMacs < short.encoderShareOfMacs);
  const beam = generationCost(base, { sourceTokens: 512, targetTokens: 64, beam: 4 });
  const greedy = generationCost(base, { sourceTokens: 512, targetTokens: 64, beam: 1 });
  assert.equal(beam.beamDecoderMacs, 4 * greedy.decoderTotalMacs);
  assert.equal(beam.encoderMacs, greedy.encoderMacs);
  assert.ok(beam.crossCacheBytes > 0);
});

test('task prefixes carry the task in the input text', () => {
  assert.ok(TASK_PREFIXES.length >= 5);
  for (const { input } of TASK_PREFIXES) assert.ok(input.includes(':'));
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml['t5-encoder'];
  const params = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planSpanTiles(params.text, { rate: params.rate, span: params.span, seed: entry.sim.seed });
  assert.ok(plan.roundTrips, 'sentinels restore the sentence exactly');
  assert.ok(Math.abs(plan.hiddenShare - 0.15) < 0.05, `hidden share ${plan.hiddenShare} is the paper rate`);
  assert.ok(plan.target.length < plan.words.length / 2, 'decoder writes far less than the sentence');
  assert.ok(plan.input.length < plan.words.length, 'encoder reads less than the full sentence');
});
