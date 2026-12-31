// A constructed (hand-wired, not trained) 3-layer attention-only transformer
// that implements an induction circuit exactly, so every claim on the page is
// provable from the weights. This is a toy built to teach the methods of
// mechanistic interpretability -- induction heads, activation patching,
// ablation, backup heads (the hydra effect) and the logit lens. It is not a
// trained model and not a frontier model; real circuits are found in trained
// weights, messier, and usually spread over many heads and MLPs.
//
// Architecture (d_model = 32, vocab = 8 letters A-H, causal, no MLPs):
//   dims 0-7    token identity (embedding is one-hot here)
//   dims 8-15   previous-token slot, written by layer 0
//   dims 16-23  induction output slot, written by layers 1 and 2
//   dims 24-31  unused (kept so RMSNorm arithmetic is honest about width)
// Each layer is one head reading the RMS-normalised residual stream
// (pre-norm, no learned gain) and adding its output back to the residual.
//   L0 previous-token head: relative-position bias attends to position i-1
//      and copies that token's identity into the previous-token slot.
//   L1 primary induction head: query from current token identity, key from
//      the previous-token slot, so it attends to positions whose predecessor
//      was the current token; value copies that position's token identity
//      into the output slot. On [... A B ... A] it writes B.
//   L2 backup induction head: same QK/OV wiring, weaker OV. Because it reads
//      the RMS-normalised residual, the primary head's large write at the
//      final position inflates the residual norm and shrinks the backup's
//      query, so its attention is diffuse while the primary is present.
//      Ablate the primary and the backup's query grows, its attention
//      sharpens onto the source position, and it partly takes over -- a
//      planted, norm-mediated version of the hydra effect.
// The unembedding reads token dims + output slot (weight 1 each), so the
// logit lens (same unembedding on intermediate residuals) is exact here.
// In real models the final norm and a residual basis not aligned with the
// unembedding make the lens approximate; the page states that limit.

export const TOY = Object.freeze({
  vocab: 8,
  tokens: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'],
  dModel: 32,
  seed: 7,
  // Head wiring constants. qk: query/key coefficient on normalised residual
  // components. ov: value-output product (value coefficient x output scale).
  prevBias: 8, // relative-position logit bonus for attending to i-1
  prevOv: 0.177, // writes previous-token slot with magnitude ~1
  qk: 0.5,
  primaryOv: 0.75,
  backupOv: 0.55,
});

// Canonical clean / corrupted pair for patching. Clean: D A B E A, so the
// induction circuit should predict B after the final A. Corrupted replaces
// the first A with C: D C B E A. The final token and the B are unchanged;
// only the previous-token information at the B position differs (A vs C),
// so the circuit has nothing to match the final A against.
export const CLEAN = Object.freeze([3, 0, 1, 4, 0]);
export const CORRUPTED = Object.freeze([3, 2, 1, 4, 0]);
export const TARGET = 1; // B, the token that followed A earlier
export const BASELINE = 0; // A, the current token (repeat baseline)

const zeros = (n) => new Array(n).fill(0);

function rmsNorm(x) {
  const meanSquare = x.reduce((s, v) => s + v * v, 0) / x.length;
  const scale = 1 / Math.sqrt(meanSquare);
  return x.map((v) => v * scale);
}

function softmax(scores) {
  const max = Math.max(...scores);
  const exp = scores.map((s) => Math.exp(s - max));
  const total = exp.reduce((a, b) => a + b, 0);
  return exp.map((v) => v / total);
}

// One attention head. `read` extracts the 8-dim query/key/value source from a
// normalised residual; the head writes into `writeOffset` dims of the output.
// Interventions: `ablate` zeroes the output; `patch` replaces the output at
// given positions with cached vectors from another run.
function runHead(residuals, { queryOf, keyOf, valueOf, writeOffset, ov, positionBias = null }, intervention = {}) {
  const n = residuals.length;
  const normed = residuals.map(rmsNorm);
  const attention = [];
  const outputs = [];
  for (let i = 0; i < n; i += 1) {
    const query = queryOf(normed[i]);
    const scores = [];
    for (let j = 0; j <= i; j += 1) {
      const key = keyOf(normed[j]);
      let score = query.reduce((s, v, k) => s + v * key[k], 0);
      if (positionBias) score += positionBias(i, j);
      scores.push(score);
    }
    const weights = softmax(scores);
    attention.push(weights);
    const out = zeros(TOY.dModel);
    for (let j = 0; j <= i; j += 1) {
      const value = valueOf(normed[j]);
      for (let t = 0; t < TOY.vocab; t += 1) {
        out[writeOffset + t] += weights[j] * ov * value[t];
      }
    }
    outputs.push(out);
  }
  if (intervention.ablate) {
    for (let i = 0; i < n; i += 1) outputs[i] = zeros(TOY.dModel);
  }
  if (intervention.patch) {
    for (const [position, vector] of Object.entries(intervention.patch)) {
      outputs[Number(position)] = [...vector];
    }
  }
  return { attention, outputs };
}

const slice = (x, offset) => x.slice(offset, offset + TOY.vocab).map((v) => v * TOY.qk);
const rawSlice = (x, offset) => x.slice(offset, offset + TOY.vocab);

const HEADS = [
  {
    id: 'prev',
    label: 'L0 previous-token head',
    // Query/key are zero: attention is purely the relative-position bias.
    queryOf: () => zeros(TOY.vocab),
    keyOf: () => zeros(TOY.vocab),
    valueOf: (x) => rawSlice(x, 0),
    writeOffset: 8,
    ov: TOY.prevOv,
    positionBias: (i, j) => (j === i - 1 ? TOY.prevBias : 0),
  },
  {
    id: 'primary',
    label: 'L1 primary induction head',
    queryOf: (x) => slice(x, 0),
    keyOf: (x) => slice(x, 8),
    valueOf: (x) => rawSlice(x, 0),
    writeOffset: 16,
    ov: TOY.primaryOv,
  },
  {
    id: 'backup',
    label: 'L2 backup induction head',
    queryOf: (x) => slice(x, 0),
    keyOf: (x) => slice(x, 8),
    valueOf: (x) => rawSlice(x, 0),
    writeOffset: 16,
    ov: TOY.backupOv,
  },
];

export function unembed(residual) {
  const logits = zeros(TOY.vocab);
  for (let t = 0; t < TOY.vocab; t += 1) {
    logits[t] = residual[t] + residual[16 + t];
  }
  return logits;
}

// Forward pass with optional interventions:
//   { ablate: ['primary', ...],
//     patch: { prev: { 2: vector }, primary: { 4: vector } },
//     patchResidual: { layer: 0, position: 2, vector } }  // after that layer
// Returns per-layer residuals, head attentions/outputs, final logits at the
// last position, and the logit lens at the last position after each stage.
export function forward(sequence, interventions = {}) {
  const ablate = new Set(interventions.ablate ?? []);
  let residuals = sequence.map((token) => {
    const x = zeros(TOY.dModel);
    x[token] = 1;
    return x;
  });
  const stages = [{ label: 'embedding', residuals: residuals.map((r) => [...r]) }];
  const heads = {};
  HEADS.forEach((head, layer) => {
    const { attention, outputs } = runHead(residuals, head, {
      ablate: ablate.has(head.id),
      patch: interventions.patch?.[head.id],
    });
    heads[head.id] = { attention, outputs };
    residuals = residuals.map((r, i) => r.map((v, d) => v + outputs[i][d]));
    if (interventions.patchResidual?.layer === layer) {
      const { position, vector } = interventions.patchResidual;
      residuals[position] = [...vector];
    }
    stages.push({ label: `after ${head.label}`, residuals: residuals.map((r) => [...r]) });
  });
  const last = sequence.length - 1;
  const logits = unembed(residuals[last]);
  const lens = stages.map((stage) => {
    const stageLogits = unembed(stage.residuals[last]);
    const top = stageLogits.indexOf(Math.max(...stageLogits));
    return {
      stage: stage.label,
      logits: stageLogits,
      top,
      logitDiff: stageLogits[TARGET] - stageLogits[BASELINE],
    };
  });
  return {
    sequence: [...sequence],
    residuals,
    stages,
    heads,
    logits,
    prediction: logits.indexOf(Math.max(...logits)),
    logitDiff: logits[TARGET] - logits[BASELINE],
    lens,
  };
}

// Logit difference for an arbitrary target/baseline pair at the last position.
export function logitDifference(run, target = TARGET, baseline = BASELINE) {
  return run.logits[target] - run.logits[baseline];
}

// Deterministic PRNG (mulberry32) so sweeps are seeded and reproducible.
export function createRandom(seed = TOY.seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// In-context copying suite: [f1, A, B, f2, A] with A != B and fillers != A,
// so exactly one position (the B) has previous token A. Ground truth is B.
export function copyingSuite(count = 224, seed = TOY.seed) {
  const random = createRandom(seed);
  const suite = [];
  while (suite.length < count) {
    const a = Math.floor(random() * TOY.vocab);
    const b = Math.floor(random() * TOY.vocab);
    const f1 = Math.floor(random() * TOY.vocab);
    const f2 = Math.floor(random() * TOY.vocab);
    if (b === a || f1 === a || f2 === a) continue;
    suite.push({ sequence: [f1, a, b, f2, a], a, b });
  }
  return suite;
}

export function copyingAccuracy({ ablate = [], count = 224, seed = TOY.seed } = {}) {
  const suite = copyingSuite(count, seed);
  let correct = 0;
  let diffSum = 0;
  for (const { sequence, a, b } of suite) {
    const run = forward(sequence, { ablate });
    if (run.prediction === b) correct += 1;
    diffSum += run.logits[b] - run.logits[a];
  }
  return {
    correct,
    total: suite.length,
    accuracy: correct / suite.length,
    meanLogitDiff: diffSum / suite.length,
  };
}

// Activation patching on the canonical pair. For each site, measure:
//   sufficiency: patch the clean activation into the corrupted run --
//     how much of the clean logit difference is recovered?
//   necessity: patch the corrupted activation into the clean run --
//     how much of the clean logit difference is destroyed?
// Recovery is normalised: (patched - corrupted) / (clean - corrupted), so
// 1 means fully clean-like and 0 means fully corrupted-like in both
// directions. Sites: each head's output at the informative position, plus a
// control site (previous-token output at position 0, upstream of where the
// prompts diverge, so identical in both runs) that should do exactly nothing.
export function patchingLab() {
  const clean = forward(CLEAN);
  const corrupted = forward(CORRUPTED);
  const span = clean.logitDiff - corrupted.logitDiff;
  const sites = [
    { id: 'prev-at-source', label: 'L0 prev-head output at B position (pos 2)', head: 'prev', position: 2 },
    { id: 'primary-at-final', label: 'L1 primary output at final position (pos 4)', head: 'primary', position: 4 },
    { id: 'backup-at-final', label: 'L2 backup output at final position (pos 4)', head: 'backup', position: 4 },
    { id: 'prev-control', label: 'Control: L0 prev-head output at pos 0 (identical in both)', head: 'prev', position: 0 },
  ];
  const rows = sites.map((site) => {
    const cleanVector = clean.heads[site.head].outputs[site.position];
    const corruptedVector = corrupted.heads[site.head].outputs[site.position];
    const sufficiencyRun = forward(CORRUPTED, {
      patch: { [site.head]: { [site.position]: cleanVector } },
    });
    const necessityRun = forward(CLEAN, {
      patch: { [site.head]: { [site.position]: corruptedVector } },
    });
    return {
      ...site,
      sufficiencyDiff: sufficiencyRun.logitDiff,
      sufficiencyRecovery: (sufficiencyRun.logitDiff - corrupted.logitDiff) / span,
      necessityDiff: necessityRun.logitDiff,
      necessityRecovery: (necessityRun.logitDiff - corrupted.logitDiff) / span,
    };
  });
  // Residual-stream patch after L0 at the B position, for comparison: it
  // carries the prev-token slot and the B identity together.
  const residualSite = { layer: 0, position: 2 };
  const cleanResidual = clean.stages[1].residuals[2];
  const corruptedResidual = corrupted.stages[1].residuals[2];
  const residualSufficiency = forward(CORRUPTED, {
    patchResidual: { ...residualSite, vector: cleanResidual },
  });
  const residualNecessity = forward(CLEAN, {
    patchResidual: { ...residualSite, vector: corruptedResidual },
  });
  rows.push({
    id: 'residual-after-l0',
    label: 'Residual stream after L0 at B position (pos 2)',
    head: null,
    position: 2,
    sufficiencyDiff: residualSufficiency.logitDiff,
    sufficiencyRecovery: (residualSufficiency.logitDiff - corrupted.logitDiff) / span,
    necessityDiff: residualNecessity.logitDiff,
    necessityRecovery: (residualNecessity.logitDiff - corrupted.logitDiff) / span,
  });
  return { clean, corrupted, span, rows };
}

// Ablation / hydra measurements on the canonical clean sequence plus the
// copying suite. The backup head's attention to the source position and its
// direct logit contribution are read with the primary present vs ablated.
export function ablationLab() {
  const conditions = [
    { id: 'clean', label: 'intact', ablate: [] },
    { id: 'no-backup', label: 'ablate backup (L2)', ablate: ['backup'] },
    { id: 'no-primary', label: 'ablate primary (L1)', ablate: ['primary'] },
    { id: 'no-both', label: 'ablate primary + backup', ablate: ['primary', 'backup'] },
    { id: 'no-prev', label: 'ablate previous-token head (L0)', ablate: ['prev'] },
  ];
  const rows = conditions.map((condition) => {
    const run = forward(CLEAN, { ablate: condition.ablate });
    const suite = copyingAccuracy({ ablate: condition.ablate });
    return {
      ...condition,
      logitDiff: run.logitDiff,
      prediction: run.prediction,
      accuracy: suite.accuracy,
      meanLogitDiff: suite.meanLogitDiff,
      backupAttentionToSource: run.heads.backup.attention[4][2],
      primaryAttentionToSource: run.heads.primary.attention[4][2],
      // Direct logit contribution of the backup write at the final position:
      // its output-slot B component minus A component, read through the
      // unembedding (weight 1). Zero by construction when ablated.
      backupContribution:
        run.heads.backup.outputs[4][16 + TARGET] - run.heads.backup.outputs[4][16 + BASELINE],
      primaryContribution:
        run.heads.primary.outputs[4][16 + TARGET] - run.heads.primary.outputs[4][16 + BASELINE],
    };
  });
  return { rows };
}

export function buildCircuitsLab() {
  const clean = forward(CLEAN);
  const corrupted = forward(CORRUPTED);
  return {
    clean,
    corrupted,
    patching: patchingLab(),
    ablation: ablationLab(),
    lens: clean.lens,
  };
}
