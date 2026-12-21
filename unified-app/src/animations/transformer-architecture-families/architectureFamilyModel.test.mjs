import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allocationSweep,
  attentionPairs,
  compareFamilies,
  layerParams,
  splitLayers,
  TASK_SCENARIOS,
} from './architectureFamilyModel.js';

test('layer parameter counts: 12d^2 plain, 16d^2 with cross-attention', () => {
  assert.equal(layerParams(768), 12 * 768 * 768);
  assert.equal(layerParams(768, { crossAttention: true }), 16 * 768 * 768);
  // BERT-base scale sanity: 12 layers at d=768 is ~85M stack parameters.
  assert.ok(Math.abs(12 * layerParams(768) - 85e6) < 1e6);
});

test('attention pair counts: square, triangle, rectangle, prefix-LM', () => {
  const pairs = attentionPairs({ sourceLength: 512, targetLength: 128 });
  assert.equal(pairs.encoderFull, 512 * 512);
  assert.equal(pairs.decoderCausal, (640 * 641) / 2);
  assert.equal(pairs.encDecCross, 128 * 512); // m queries x n keys
  assert.equal(pairs.encDecDecoderSelf, (128 * 129) / 2);
  // Prefix-LM pays exactly n(n-1)/2 extra pairs over fully causal: the
  // bidirectional prompt block above the diagonal.
  assert.equal(pairs.prefixLm - pairs.decoderCausal, (512 * 511) / 2);
});

test('splitLayers keeps both stacks non-empty at extreme shares', () => {
  assert.deepEqual(splitLayers(12, 0.5), { encoderLayers: 6, decoderLayers: 6 });
  assert.deepEqual(splitLayers(12, 0.01), { encoderLayers: 1, decoderLayers: 11 });
  assert.deepEqual(splitLayers(12, 0.99), { encoderLayers: 11, decoderLayers: 1 });
});

test('defaults: enc-dec has more params but cheaper decode steps and half the KV', () => {
  const r = compareFamilies();
  assert.equal(r.encoder.params, r.decoder.params); // same stack, same embedding
  assert.ok(r.encoderDecoder.params > r.decoder.params); // cross-attention layers cost 16d^2
  assert.ok(r.encoderDecoder.decodeStepMacs < r.decoder.decodeStepMacs);
  assert.equal(r.encoderDecoder.kvBytes * 2, r.decoder.kvBytes); // only Ld=6 of 12 layers cache
  assert.equal(r.encoder.kvBytes, 0);
  assert.equal(r.encoder.sequentialSteps, 1);
  assert.equal(r.decoder.sequentialSteps, 128);
});

test('training targets: MLM scores masked positions only, CLM nearly all', () => {
  const r = compareFamilies();
  assert.equal(r.encoder.trainingTargets, Math.round(0.15 * 512));
  assert.equal(r.decoder.trainingTargets, 640 - 1);
  assert.equal(r.encoderDecoder.trainingTargets, 128);
  assert.ok(r.decoder.trainingTargets > 8 * r.encoder.trainingTargets);
});

test('inference MACs decompose into prefill/encode plus decode', () => {
  const r = compareFamilies();
  assert.equal(r.decoder.inferenceMacs, r.decoder.prefillMacs + r.decoder.decodeMacs);
  assert.equal(r.encoderDecoder.inferenceMacs, r.encoderDecoder.encodeMacs + r.encoderDecoder.decodeMacs);
  assert.equal(r.encoderDecoder.kvBytes, r.encoderDecoder.crossKvBytes + r.encoderDecoder.selfKvBytes);
  // Cross KV dominates when the source is much longer than the target.
  assert.ok(r.encoderDecoder.crossKvBytes > r.encoderDecoder.selfKvBytes);
});

test('allocation sweep: more encoder layers, fewer params, cheaper decode', () => {
  const rows = allocationSweep();
  assert.equal(rows.length, 11);
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(rows[i].params < rows[i - 1].params, 'replacing a 16d^2 decoder layer with 12d^2');
    assert.ok(rows[i].decodeStepMacs < rows[i - 1].decodeStepMacs);
    assert.ok(rows[i].encodeMacs > rows[i - 1].encodeMacs);
    assert.ok(rows[i].kvBytes < rows[i - 1].kvBytes);
  }
});

test('long source, short target: enc-dec inference beats decoder-only', () => {
  const r = compareFamilies({ sourceLength: 4096, targetLength: 32 });
  assert.ok(r.encoderDecoder.inferenceMacs < r.decoder.inferenceMacs);
  assert.ok(r.encoderDecoder.kvBytes < r.decoder.kvBytes);
  // Short source, long target: the encode saving shrinks, decode dominates both.
  const r2 = compareFamilies({ sourceLength: 32, targetLength: 1024 });
  assert.ok(r2.decoder.decodeMacs > r2.decoder.prefillMacs * 10);
});

test('task scenarios cover the four fits with caveats', () => {
  assert.equal(TASK_SCENARIOS.length, 4);
  for (const task of TASK_SCENARIOS) {
    assert.ok(task.fit.length > 0 && task.why.length > 40 && task.caveat.length > 40);
  }
});

test('invalid inputs throw', () => {
  assert.throws(() => compareFamilies({ totalLayers: 1 }));
  assert.throws(() => compareFamilies({ encoderShare: 0 }));
  assert.throws(() => compareFamilies({ encoderShare: 1 }));
  assert.throws(() => compareFamilies({ sourceLength: 0 }));
  assert.throws(() => compareFamilies({ maskRate: 0 }));
});
