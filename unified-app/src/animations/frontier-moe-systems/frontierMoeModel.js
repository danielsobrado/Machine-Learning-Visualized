/*
 * Frontier MoE systems, computed rather than asserted.
 *
 * Parameter accounting reuses the architecture lesson's paramBreakdown
 * over published configs (checked date in architectureModel.js), so this
 * page and that one cannot drift apart. Routing behaviour reuses the MoE
 * lesson's seeded simulate(): a toy with known ground truth, labelled as
 * such wherever it is shown. Anything a vendor has not disclosed is null
 * here and rendered "undisclosed" — never filled with a plausible number.
 */
import {
  CHECKED, MODELS, modelById, paramBreakdown,
} from '../frontier-llm-architecture-overview/architectureModel.js';
import { TOKENS, allToAllBytes, combinations, simulate } from '../moe/moeModel.js';

export { CHECKED, TOKENS, combinations, simulate };

/*
 * The three disclosed design points this lesson compares, plus a toy and
 * the closed entry. Balancer / gating / distillation fields are what the
 * vendor published; null means undisclosed, not "probably the usual".
 */
const DESIGN_NOTES = {
  'deepseek-v3': {
    balancer: 'auxiliary-loss-free bias correction (plus a small sequence-wise aux loss)',
    gating: 'sigmoid scores, renormalised over the top-8',
    distillation: null,
    designPoint: 'many fine-grained experts, top-8, one shared; sparsity from granularity',
  },
  'qwen3-235b': {
    balancer: 'global-batch auxiliary load-balancing loss',
    gating: 'softmax router, top-8 probabilities renormalised',
    distillation: null,
    designPoint: 'fine-grained experts, top-8, no shared expert; balance enforced in the loss',
  },
  'llama4-maverick': {
    balancer: null,
    gating: null,
    distillation: 'co-distilled from the Behemoth teacher with dynamically weighted soft and hard targets (Meta); router distillation undisclosed',
    designPoint: 'alternating dense and MoE layers, top-1 of 128 plus one shared; sparsity from alternation',
  },
  'closed-frontier': {
    balancer: null,
    gating: null,
    distillation: null,
    designPoint: null,
  },
};

/* Teaching-scale toy config, invented here and labelled as such. */
export const TOY_MODEL = {
  id: 'toy',
  name: 'Toy MoE (teaching scale)',
  year: null,
  kind: 'MoE, invented for this page',
  source: 'invented here; not a published model',
  reported: { totalB: null, activeB: null },
  config: {
    hidden: 512, layers: 4, heads: 8, kvHeads: 2, headDim: 64,
    vocab: 8192, tieEmbeddings: false, context: 4096,
    denseLayers: 0, denseIntermediate: 0,
    moeLayers: 4, experts: 8, sharedExperts: 0, topK: 2, expertIntermediate: 1024,
    attention: 'gqa', slidingLayers: 0, slidingWindow: null,
  },
};

export const PRESETS = [
  TOY_MODEL,
  modelById('deepseek-v3'),
  modelById('qwen3-235b'),
  modelById('llama4-maverick'),
  modelById('closed-frontier'),
].map((model) => ({
  ...model,
  notes: DESIGN_NOTES[model.id] ?? {
    balancer: 'toy: bias correction γ is the control below',
    gating: 'toy: softmax over affinity + popularity + noise',
    distillation: null,
    designPoint: '8 experts, top-2, no shared expert — small enough to check by hand',
  },
  breakdown: paramBreakdown(model),
}));

export const presetById = (id) => PRESETS.find((p) => p.id === id) ?? PRESETS[1];

/* Every preset's own routing shape; the preset handler must restore it. */
export function presetRouting(preset) {
  if (!preset.config) return null;
  return {
    experts: preset.config.experts,
    topK: preset.config.topK,
    shared: preset.config.sharedExperts,
  };
}

export const clampTopK = (topK, experts) => Math.max(1, Math.min(Math.round(topK), experts));

/*
 * Counterfactual accounting for a disclosed preset at a different top-k /
 * shared-expert count: same published dimensions, only the routing width
 * changes. topK is clamped to the expert count — routing to more experts
 * than exist is not a setting. Closed presets stay null.
 */
export function accountingFor(preset, { topK, shared } = {}) {
  const c = preset.config;
  if (!c) return null;
  const k = clampTopK(topK ?? c.topK, c.experts);
  const s = Math.max(0, Math.min(2, Math.round(shared ?? c.sharedExperts)));
  const variant = { ...preset, config: { ...c, topK: k, sharedExperts: s } };
  return { topK: k, shared: s, ...paramBreakdown(variant) };
}

/*
 * Expert-parallel dispatch traffic at a preset's real dimensions.
 * Per MoE layer, dispatch + combine moves each routed assignment's
 * hidden vector out and back; a fraction (G-1)/G crosses devices under
 * uniform placement (allToAllBytes). Shared experts are assumed local
 * and are not dispatched. Time is bytes/bandwidth plus one latency
 * term per MoE layer — the two terms scale differently, which is the
 * lesson: raising k grows bytes, raising depth grows latency count.
 */
export function epTraffic({
  tokens = TOKENS, topK, dModel, moeLayers, gpus = 8,
  bandwidthGBs = 100, latencyUs = 5, bytesPerElem = 2,
} = {}) {
  const perLayerBytes = allToAllBytes({ tokens, topK, dModel, gpus, bytesPerElem });
  const totalBytes = perLayerBytes * moeLayers;
  const bandwidthSeconds = totalBytes / (bandwidthGBs * 1e9);
  const latencySeconds = latencyUs * 1e-6 * moeLayers;
  return {
    perLayerBytes,
    totalBytes,
    bandwidthSeconds,
    latencySeconds,
    seconds: bandwidthSeconds + latencySeconds,
  };
}

export function epForPreset(preset, { topK, tokens, gpus, bandwidthGBs, latencyUs } = {}) {
  const c = preset.config;
  if (!c) return null;
  return epTraffic({
    tokens, gpus, bandwidthGBs, latencyUs,
    topK: clampTopK(topK ?? c.topK, c.experts),
    dModel: c.hidden,
    moeLayers: c.moeLayers,
  });
}

/* Seeded routing toy at the shipped defaults (the MoE lesson's world). */
export const ROUTING_DEFAULTS = {
  experts: 32, topK: 2, capacityFactor: 1, skew: 1, gamma: 0, shared: false,
};

/*
 * Showpiece plan: the seeded toy's experts grouped onto 8 GPUs
 * (round-robin, as in simulate's straggler), each expert's routed load
 * split into kept (gold) and dropped overflow (rose).
 */
export function planDispatch({ gamma = 0, capacityFactor = 1, skew = 1 } = {}) {
  const r = simulate({ ...ROUTING_DEFAULTS, gamma, capacityFactor, skew });
  const gpus = r.gpuLoads.map((load, g) => ({
    gpu: g,
    load,
    experts: r.loads
      .map((routed, e) => ({ e, routed, kept: r.kept[e], dropped: routed - r.kept[e] }))
      .filter(({ e }) => e % r.gpuLoads.length === g),
  }));
  return {
    gamma, capacityFactor, skew,
    capacity: r.capacity, mean: r.mean, maxLoad: r.maxLoad,
    dropRate: r.dropRate, fullyDroppedRate: r.fullyDroppedRate,
    quality: r.quality, maxMean: r.maxMean, straggler: r.straggler,
    purity: r.purity, dead: r.dead, auxLoss: r.auxLoss,
    gpus,
  };
}

/*
 * Tiny seeded distillation toy. A teacher's logits over 12 classes for
 * 48 contexts come from a full-rank linear map; the student is the same
 * map squeezed through a rank-2 bottleneck, so it cannot copy the
 * teacher exactly and the soft targets carry information the hard
 * argmax labels do not. Trained by full-batch gradient descent on
 * alpha * T^2 * KL(teacher_T || student_T) + (1-alpha) * CE(argmax).
 * Everything is seeded; alpha and temperature are the reader's controls.
 */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DISTILL = { contexts: 48, features: 6, classes: 12, rank: 2, steps: 300, lr: 0.5 };

function softmaxRow(row, temperature = 1) {
  const mx = Math.max(...row);
  const ex = row.map((v) => Math.exp((v - mx) / temperature));
  const s = ex.reduce((a, b) => a + b, 0);
  return ex.map((v) => v / s);
}

export function distillToy({ alpha = 0.6, temperature = 2 } = {}) {
  const { contexts: N, features: F, classes: C, rank: R, steps, lr } = DISTILL;
  const r = rng(20261225);
  const gauss = () => (r() + r() + r() - 1.5) * 1.4;
  const X = Array.from({ length: N }, () => Array.from({ length: F }, gauss));
  const Wt = Array.from({ length: F }, () => Array.from({ length: C }, () => gauss() * 1.6));
  const teacherLogits = X.map((x) => Wt[0].map((_, c) => x.reduce((s, xv, f) => s + xv * Wt[f][c], 0)));
  const teacherP = teacherLogits.map((row) => softmaxRow(row));
  const hard = teacherLogits.map((row) => row.indexOf(Math.max(...row)));

  // Student: logits = X A B with A: F×R, B: R×C, seeded small init.
  let A = Array.from({ length: F }, () => Array.from({ length: R }, () => gauss() * 0.3));
  let B = Array.from({ length: R }, () => Array.from({ length: C }, () => gauss() * 0.3));

  const studentLogits = () => X.map((x) => {
    const h = A[0].map((_, j) => x.reduce((s, xv, f) => s + xv * A[f][j], 0));
    return B[0].map((_, c) => h.reduce((s, hv, j) => s + hv * B[j][c], 0));
  });
  const measure = (logits) => {
    let kl = 0; let agree = 0;
    logits.forEach((row, i) => {
      const p = softmaxRow(row);
      teacherP[i].forEach((q, c) => { if (q > 0) kl += q * Math.log(q / Math.max(p[c], 1e-12)); });
      if (row.indexOf(Math.max(...row)) === hard[i]) agree++;
    });
    return { kl: kl / N, agreement: agree / N };
  };
  const before = measure(studentLogits());

  for (let step = 0; step < steps; step++) {
    const logits = studentLogits();
    // dL/dlogits: alpha*T*(p_T - q_T) for the KL term (T^2 folded in),
    // (1-alpha)*(p - onehot) for hard CE; both averaged over contexts.
    const dLogits = logits.map((row, i) => {
      const pT = softmaxRow(row, temperature);
      const qT = softmaxRow(teacherLogits[i], temperature);
      const p = softmaxRow(row);
      return row.map((_, c) => (
        (alpha * temperature * (pT[c] - qT[c])
          + (1 - alpha) * (p[c] - (c === hard[i] ? 1 : 0))) / N
      ));
    });
    const H = X.map((x) => A[0].map((_, j) => x.reduce((s, xv, f) => s + xv * A[f][j], 0)));
    const dB = B.map((rowB, j) => rowB.map((_, c) => H.reduce((s, h, i) => s + h[j] * dLogits[i][c], 0)));
    const dH = dLogits.map((row) => B.map((rowB) => row.reduce((s, dv, c) => s + dv * rowB[c], 0)));
    const dA = A.map((rowA, f) => rowA.map((_, j) => X.reduce((s, x, i) => s + x[f] * dH[i][j], 0)));
    A = A.map((rowA, f) => rowA.map((v, j) => v - lr * dA[f][j]));
    B = B.map((rowB, j) => rowB.map((v, c) => v - lr * dB[j][c]));
  }
  const after = measure(studentLogits());
  return { alpha, temperature, steps, before, after };
}

export { MODELS };
