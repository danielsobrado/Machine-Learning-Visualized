// Exact accounting calculator for transformer architecture families.
//
// Conventions (stated on the page):
// - Model width d, MLP hidden width 4d, multi-head attention with total
//   Q/K/V/O projection width d each. Biases and norm parameters ignored.
// - One self-attention layer therefore has 4d^2 (Q,K,V,O) + 8d^2 (MLP)
//   = 12d^2 parameters. An encoder-decoder decoder layer adds cross-attention
//   Q,K,V,O = 4d^2, for 16d^2.
// - One shared token embedding of V*d; output head tied to it. An untied head
//   would add another V*d to the generative families.
// - MACs: each weight contributes one multiply-accumulate per token it
//   processes. Attention score/value mixing costs 2*d MACs per attended
//   (query, key) pair per layer (QK^T and the weighted sum), softmax ignored.
// - KV cache: MHA (no GQA/MQA sharing), 2 tensors (K and V) of width d per
//   cached token per layer, at `bytesPerElement` bytes each.

export const FAMILY_DEFAULTS = Object.freeze({
  totalLayers: 12,
  encoderShare: 0.5, // fraction of the layer budget given to the encoder (enc-dec)
  dModel: 768,
  vocab: 32000,
  sourceLength: 512,
  targetLength: 128,
  maskRate: 0.15,
  bytesPerElement: 2,
});

function checkInputs({ totalLayers, encoderShare, dModel, vocab, sourceLength, targetLength, maskRate, bytesPerElement }) {
  if (!Number.isInteger(totalLayers) || totalLayers < 2) throw new Error('totalLayers must be an integer >= 2');
  if (!(encoderShare > 0 && encoderShare < 1)) throw new Error('encoderShare must be in (0, 1)');
  if (!(dModel > 0)) throw new Error('dModel must be positive');
  if (!(vocab > 0)) throw new Error('vocab must be positive');
  if (!Number.isInteger(sourceLength) || sourceLength < 1) throw new Error('sourceLength must be a positive integer');
  if (!Number.isInteger(targetLength) || targetLength < 1) throw new Error('targetLength must be a positive integer');
  if (!(maskRate > 0 && maskRate <= 1)) throw new Error('maskRate must be in (0, 1]');
  if (!(bytesPerElement > 0)) throw new Error('bytesPerElement must be positive');
}

export function layerParams(dModel, { crossAttention = false } = {}) {
  return (crossAttention ? 16 : 12) * dModel * dModel;
}

// Attended (query, key) pairs for each mask pattern.
export function attentionPairs({ sourceLength: n, targetLength: m }) {
  return {
    encoderFull: n * n, // n queries x n keys, bidirectional
    decoderCausal: ((n + m) * (n + m + 1)) / 2, // triangle over prompt+target
    prefixLm: n * n + m * n + (m * (m + 1)) / 2, // bidirectional prompt, causal generation
    encDecEncoder: n * n,
    encDecDecoderSelf: (m * (m + 1)) / 2,
    encDecCross: m * n, // m target queries x n source keys: a rectangle
  };
}

export function splitLayers(totalLayers, encoderShare) {
  const encoderLayers = Math.min(totalLayers - 1, Math.max(1, Math.round(totalLayers * encoderShare)));
  return { encoderLayers, decoderLayers: totalLayers - encoderLayers };
}

// Full comparison at a fixed total layer budget. Encoder-only and decoder-only
// spend all L layers on one stack; encoder-decoder splits them.
export function compareFamilies(input = {}) {
  const cfg = { ...FAMILY_DEFAULTS, ...input };
  checkInputs(cfg);
  const { totalLayers: L, dModel: d, vocab: V, sourceLength: n, targetLength: m, maskRate, bytesPerElement } = cfg;
  const { encoderLayers: Le, decoderLayers: Ld } = splitLayers(L, cfg.encoderShare);
  const embedding = V * d;
  const plain = layerParams(d);
  const cross = layerParams(d, { crossAttention: true });
  const pairs = attentionPairs(cfg);
  const headMacs = (positions) => positions * V * d;
  const attnMacs = (pairCount, layers) => 2 * pairCount * d * layers;

  // --- Encoder-only: one parallel pass over the source, no generation. ---
  const maskedTargets = Math.round(maskRate * n);
  const encoder = {
    id: 'encoder',
    params: embedding + L * plain,
    stackParams: L * plain,
    trainingTargets: maskedTargets, // MLM scores only masked positions
    trainingMacs: n * L * plain + attnMacs(pairs.encoderFull, L) + headMacs(maskedTargets),
    inferenceMacs: n * L * plain + attnMacs(pairs.encoderFull, L), // single pass, no head
    sequentialSteps: 1,
    decodeStepMacs: 0,
    kvBytes: 0, // nothing cached across steps; there are no steps
    pairs: pairs.encoderFull,
  };

  // --- Decoder-only: prompt (source) prefilled, target generated serially. ---
  const seq = n + m;
  // Decode step t (0-indexed) attends over n+t cached positions.
  const decodeAttnPairs = m * n + (m * (m - 1)) / 2;
  const decoder = {
    id: 'decoder',
    params: embedding + L * plain,
    stackParams: L * plain,
    trainingTargets: seq - 1, // every position predicts the next token (pretraining)
    trainingMacs: seq * L * plain + attnMacs(pairs.decoderCausal, L) + headMacs(seq - 1),
    prefillMacs: n * L * plain + attnMacs((n * (n + 1)) / 2, L),
    decodeMacs: m * L * plain + attnMacs(decodeAttnPairs, L) + headMacs(m),
    sequentialSteps: m,
    kvBytes: L * seq * 2 * d * bytesPerElement,
    pairs: pairs.decoderCausal,
    prefixPairs: pairs.prefixLm,
  };
  decoder.inferenceMacs = decoder.prefillMacs + decoder.decodeMacs;
  decoder.decodeStepMacs = decoder.decodeMacs / m;

  // --- Encoder-decoder: source encoded once, target decoded with cross-attn. ---
  const encDecDecodeAttnPairs = (m * (m - 1)) / 2 + m * n; // self prefix + all source, per step summed
  const encoderDecoder = {
    id: 'encoderDecoder',
    encoderLayers: Le,
    decoderLayers: Ld,
    params: embedding + Le * plain + Ld * cross,
    stackParams: Le * plain + Ld * cross,
    trainingTargets: m, // every target token is a supervised position
    trainingMacs:
      n * Le * plain + attnMacs(pairs.encDecEncoder, Le) +
      m * Ld * cross + attnMacs(pairs.encDecDecoderSelf, Ld) + attnMacs(pairs.encDecCross, Ld) +
      headMacs(m),
    encodeMacs: n * Le * plain + attnMacs(pairs.encDecEncoder, Le),
    decodeMacs: m * Ld * cross + attnMacs(encDecDecodeAttnPairs, Ld) + headMacs(m),
    sequentialSteps: m,
    // Cross-attention K/V from the source plus decoder self-attention K/V.
    kvBytes: Ld * (n + m) * 2 * d * bytesPerElement,
    crossKvBytes: Ld * n * 2 * d * bytesPerElement,
    selfKvBytes: Ld * m * 2 * d * bytesPerElement,
    pairs: pairs.encDecEncoder + pairs.encDecDecoderSelf + pairs.encDecCross,
  };
  encoderDecoder.inferenceMacs = encoderDecoder.encodeMacs + encoderDecoder.decodeMacs;
  encoderDecoder.decodeStepMacs = encoderDecoder.decodeMacs / m;

  return { config: cfg, encoderLayers: Le, decoderLayers: Ld, embedding, pairs, encoder, decoder, encoderDecoder };
}

// How the encoder/decoder split trades total parameters against per-token
// decode cost, at a fixed total layer budget.
export function allocationSweep(input = {}) {
  const cfg = { ...FAMILY_DEFAULTS, ...input };
  checkInputs(cfg);
  const rows = [];
  for (let Le = 1; Le < cfg.totalLayers; Le += 1) {
    const Ld = cfg.totalLayers - Le;
    const result = compareFamilies({ ...cfg, encoderShare: Le / cfg.totalLayers });
    rows.push({
      encoderLayers: Le,
      decoderLayers: Ld,
      params: result.encoderDecoder.params,
      decodeStepMacs: result.encoderDecoder.decodeStepMacs,
      encodeMacs: result.encoderDecoder.encodeMacs,
      kvBytes: result.encoderDecoder.kvBytes,
    });
  }
  return rows;
}

export const TASK_SCENARIOS = Object.freeze([
  Object.freeze({
    id: 'classify',
    label: 'Classify / rank / retrieve fixed inputs',
    fit: 'Encoder-only',
    why: 'The whole input exists before the answer, so bidirectional context is free information. One parallel pass produces a representation per input; there is nothing to generate token by token.',
    caveat: 'A decoder can classify by prompting and reading one logit, and decoder embeddings are widely used for retrieval. The encoder advantage is efficiency and a representation trained for the job, not exclusive capability.',
  }),
  Object.freeze({
    id: 'generate',
    label: 'Open-ended generation / chat',
    fit: 'Decoder-only',
    why: 'The output length is not known in advance and each token conditions on the ones before it. Causal training gives a supervised target at nearly every position, and one stack handles prompt and continuation uniformly.',
    caveat: 'Nothing about the causal mask prevents "understanding": the same stack reads the prompt. What it cannot do is let a prompt token attend to later prompt tokens, unless a prefix-LM mask is used for the prompt span.',
  }),
  Object.freeze({
    id: 'seq2seq',
    label: 'Translate / summarise a fixed source',
    fit: 'Encoder-decoder (often), decoder-only (increasingly)',
    why: 'The source is complete and separate from the target: encode it bidirectionally once, then decode while cross-attending to all of it. At a fixed layer budget only the decoder layers run per generated token, so decode steps are cheaper and the KV cache is smaller.',
    caveat: 'Encoder-decoder is not automatically best. A decoder-only model with the source in its prompt spends all layers on every token and was trained on far more diverse data; at scale that often wins on quality despite worse per-token accounting.',
  }),
  Object.freeze({
    id: 'infill',
    label: 'Fill a gap / edit with both sides visible',
    fit: 'Encoder-only (masked) or prefix-LM / diffusion-style',
    why: 'The missing span has context on both sides. A causal decoder generating left to right cannot see the suffix unless the task is reformatted (fill-in-the-middle training) or the mask is relaxed over the given context.',
    caveat: 'Modern decoders are often trained with fill-in-the-middle permutations precisely to recover this ability, so the family boundary is a training-mask choice, not a law.',
  }),
]);
