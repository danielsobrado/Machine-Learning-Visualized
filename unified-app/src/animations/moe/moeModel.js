// Seeded MoE routing toy. Tokens belong to latent domains; each expert has a
// true affinity per domain (its "skill" at home, partial skill elsewhere).
// The router sees affinity plus a popularity bias (rich-get-richer) plus noise,
// so routing quality and load imbalance are measured against known ground truth,
// not asserted. Quality proxy: 1 - prod(1 - affinity) over kept experts, as if each kept
// expert independently had that chance to handle the token. Gate weights are
// deliberately not fed into the proxy (kept experts count equally); they are
// shown separately by gateWeights() below.

export const TOKENS = 4096;
export const DOMAINS = 6;
const BATCHES = 16;
const ROUTER_QUALITY = 1.6;
const NOISE = 0.55;
export const SHARED_AFFINITY = 0.5;

function requireInt(name, value, min) {
  if (!Number.isInteger(value) || value < min) {
    throw new RangeError(`${name} must be an integer >= ${min}, got ${value}`);
  }
}
function requireFinite(name, value, min, exclusive = false) {
  if (!Number.isFinite(value) || (exclusive ? value <= min : value < min)) {
    throw new RangeError(`${name} must be finite and ${exclusive ? '>' : '>='} ${min}, got ${value}`);
  }
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r) {
  let u = 0; let v = 0;
  while (!u) u = r();
  while (!v) v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function domainProbabilities(skew) {
  if (!Number.isFinite(skew)) throw new RangeError(`skew must be finite, got ${skew}`);
  const w = Array.from({ length: DOMAINS }, (_, d) => Math.exp(-skew * d * 0.4));
  const s = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / s);
}

function buildWorld(experts, skew) {
  const r = rng(12345);
  const dprob = domainProbabilities(skew);
  const affinity = [];
  const popularity = [];
  for (let e = 0; e < experts; e++) {
    const home = e % DOMAINS;
    const skill = 0.55 + 0.4 * r();
    affinity.push(Array.from({ length: DOMAINS }, (_, d) => (
      d === home ? skill : skill * (0.25 + 0.45 * r())
    )));
    popularity.push(gauss(r));
  }
  const tokens = [];
  for (let i = 0; i < TOKENS; i++) {
    let x = r(); let d = 0;
    while (d < DOMAINS - 1 && x > dprob[d]) { x -= dprob[d]; d++; }
    tokens.push({ domain: d, noise: Array.from({ length: experts }, () => gauss(r)) });
  }
  return { affinity, popularity, tokens, dprob };
}

// gamma: aux-loss-free bias correction strength (DeepSeek style, but a
// proportional toy variant: DeepSeek steps the bias by a fixed amount).
// After each batch, bias_e -= gamma * (share_e - 1/E) * E / 10.
// gamma = 0 is no balancing. The bias steers selection only: gate
// probabilities P_e (and so the aux loss) are computed from unbiased logits.
// reroute: overflow tokens go to the next-best expert with space instead of
// being dropped (capacity is then a hard routing constraint, not a drop rule).
export function simulate({
  experts = 32, topK = 2, capacityFactor = 1, skew = 1, gamma = 0,
  shared = false, reroute = false,
} = {}) {
  requireInt('experts', experts, 1);
  requireInt('topK', topK, 1);
  if (topK > experts) throw new RangeError(`topK (${topK}) cannot exceed experts (${experts})`);
  requireFinite('capacityFactor', capacityFactor, 0, true);
  requireFinite('gamma', gamma, 0);
  const E = experts;
  const k = topK;
  const { affinity, popularity, tokens, dprob } = buildWorld(E, skew);
  // Capacity is a cap over the whole TOKENS window, filled first-come.
  // Real systems cap per batch/device; this toy's window is one large batch,
  // which smooths the within-batch fluctuation a small batch would show.
  const capacity = Math.ceil((capacityFactor * TOKENS * k) / E);
  const loads = new Array(E).fill(0); // routed (demand)
  const kept = new Array(E).fill(0); // actually processed
  const probSum = new Array(E).fill(0);
  const domainCount = Array.from({ length: E }, () => new Array(DOMAINS).fill(0));
  const bias = new Array(E).fill(0);
  let dropped = 0;
  const assignments = TOKENS * k; // attempted, including unassigned reroutes
  let zLossSum = 0;
  let qualitySum = 0;
  let fullyDropped = 0;
  const per = TOKENS / BATCHES;

  for (let b = 0; b < BATCHES; b++) {
    const batchLoad = new Array(E).fill(0);
    for (let i = b * per; i < (b + 1) * per; i++) {
      const t = tokens[i];
      const baseLogits = affinity.map((a, e) => (
        ROUTER_QUALITY * a[t.domain] + skew * 0.35 * popularity[e] + NOISE * t.noise[e]
      ));
      const logits = baseLogits.map((l, e) => l + bias[e]); // selection only
      const mx = Math.max(...baseLogits);
      const ex = baseLogits.map((l) => Math.exp(l - mx));
      const s = ex.reduce((a, c) => a + c, 0);
      ex.forEach((v, e) => { probSum[e] += v / s; });
      const lse = mx + Math.log(s);
      zLossSum += lse * lse; // router z-loss term for this token
      const order = logits.map((l, e) => [l, e]).sort((a, c) => c[0] - a[0]).map((x) => x[1]);
      let chosen;
      if (reroute) {
        chosen = [];
        for (const e of order) {
          if (chosen.length >= k) break;
          if (kept[e] < capacity) chosen.push(e);
        }
      } else {
        chosen = order.slice(0, k);
      }
      // Rerouting can still leave a token short when total capacity is
      // exhausted (capacityFactor < 1, or the last distinct slots); those
      // missing assignments are dropped, not silently uncounted.
      dropped += k - chosen.length;
      let miss = 1;
      let keptHere = 0;
      for (const e of chosen) {
        loads[e]++;
        batchLoad[e]++;
        if (kept[e] < capacity) {
          kept[e]++;
          keptHere++;
          domainCount[e][t.domain]++;
          miss *= 1 - affinity[e][t.domain];
        } else {
          dropped++;
        }
      }
      if (keptHere === 0) fullyDropped++;
      if (shared) miss *= 1 - SHARED_AFFINITY;
      qualitySum += 1 - miss;
    }
    if (gamma > 0) {
      for (let e = 0; e < E; e++) bias[e] -= gamma * (batchLoad[e] / (per * k) - 1 / E) * E * 0.1;
    }
  }

  const mean = (TOKENS * k) / E;
  const maxLoad = Math.max(...loads);
  // f_e is the share of dispatched assignments, so it sums to 1 even when
  // rerouting left some assignments unplaced.
  const dispatched = loads.reduce((a, c) => a + c, 0);
  const f = loads.map((l) => (dispatched ? l / dispatched : 0));
  const P = probSum.map((p) => p / TOKENS);
  const auxLoss = E * f.reduce((a, fe, e) => a + fe * P[e], 0); // Switch Transformer form, min 1
  const dead = loads.filter((l) => l < 0.1 * mean).length;
  let purityNum = 0; let purityDen = 0;
  for (let e = 0; e < E; e++) {
    const tot = domainCount[e].reduce((a, c) => a + c, 0);
    if (tot > 0) { purityNum += Math.max(...domainCount[e]); purityDen += tot; }
  }
  // Expert parallelism: experts round-robin over G GPUs; step time is set by
  // the GPU with the most kept (actually processed) tokens, assuming
  // unpadded execution. Dropped demand does no expert compute, and fully
  // padded execution would instead equalise the step at capacity cost.
  const G = Math.min(8, E);
  const gpu = new Array(G).fill(0);
  kept.forEach((l, e) => { gpu[e % G] += l; });
  const gpuMean = gpu.reduce((a, c) => a + c, 0) / G;
  const straggler = Math.max(...gpu) / gpuMean;

  return {
    experts: E, topK: k, capacity, loads, kept, mean, maxLoad,
    maxMean: maxLoad / mean,
    dropped, assignments,
    dropRate: assignments ? dropped / assignments : 0,
    fullyDroppedRate: fullyDropped / TOKENS,
    quality: qualitySum / TOKENS,
    auxLoss, routerZLoss: zLossSum / TOKENS, dead,
    purity: purityDen ? purityNum / purityDen : 0,
    straggler, gpuLoads: gpu, dprob,
  };
}

// Parameter / compute / memory accounting under stated conventions:
// non-expert parameters (attention, embeddings, norms) are always active;
// each routed expert is expertParams; a shared expert adds one more always-on
// expert. FLOPs per token ~ 2 * active params (dense matmul convention).
export function accounting({ experts = 32, topK = 2, shared = false, baseParams = 4e9, expertParams = 0.5e9 } = {}) {
  requireInt('experts', experts, 1);
  requireInt('topK', topK, 1);
  if (topK > experts) throw new RangeError(`topK (${topK}) cannot exceed experts (${experts})`);
  requireFinite('baseParams', baseParams, 0);
  requireFinite('expertParams', expertParams, 0, true);
  const total = baseParams + experts * expertParams + (shared ? expertParams : 0);
  const active = baseParams + topK * expertParams + (shared ? expertParams : 0);
  return {
    total, active,
    activeFraction: active / total,
    flopsPerToken: 2 * active,
    denseFlopsPerToken: 2 * total,
    weightBytesBf16: total * 2,
    weightBytesInt4: total * 0.5,
    activeWeightBytesBf16: active * 2,
  };
}

// Fine-grained segmentation: split each expert into m pieces and route to
// top-(k*m). Same active parameters, combinatorially more expert combinations.
export function combinations(n, r) {
  requireInt('n', n, 0);
  if (!Number.isInteger(r)) throw new RangeError(`r must be an integer, got ${r}`);
  if (r < 0 || r > n) return 0;
  let result = 1;
  for (let i = 0; i < r; i++) result = (result * (n - i)) / (i + 1);
  return result;
}

export function fineGrained({ experts = 32, topK = 2, split = 4 } = {}) {
  requireInt('experts', experts, 1);
  requireInt('topK', topK, 1);
  if (topK > experts) throw new RangeError(`topK (${topK}) cannot exceed experts (${experts})`);
  requireInt('split', split, 1);
  return {
    coarseCombos: combinations(experts, topK),
    fineExperts: experts * split,
    fineTopK: topK * split,
    fineCombos: combinations(experts * split, topK * split),
  };
}

// All-to-all traffic for one MoE layer dispatch+combine, expert-parallel over
// G GPUs: each assignment moves a d_model vector out and back; a fraction
// (G-1)/G of assignments cross devices (uniform placement assumption).
export function allToAllBytes({ tokens = TOKENS, topK = 2, dModel = 4096, gpus = 8, bytesPerElem = 2 } = {}) {
  requireInt('tokens', tokens, 0);
  requireInt('topK', topK, 1);
  requireInt('dModel', dModel, 1);
  requireInt('gpus', gpus, 1);
  requireFinite('bytesPerElem', bytesPerElem, 0, true);
  const remote = (gpus - 1) / gpus;
  return tokens * topK * dModel * bytesPerElem * 2 * remote;
}

// Router z-loss for one token: (logsumexp of the router logits)^2. Penalising
// it keeps logits small so the softmax denominator cannot drift upward.
export function routerZLoss(logits) {
  if (!Array.isArray(logits) || logits.length === 0 || logits.some((l) => !Number.isFinite(l))) {
    throw new RangeError('logits must be a non-empty array of finite numbers');
  }
  const mx = Math.max(...logits);
  const lse = mx + Math.log(logits.reduce((a, l) => a + Math.exp(l - mx), 0));
  return lse * lse;
}

// Gate weights for one illustrative token under softmax vs sigmoid routing.
// softmaxRaw is the weight before top-k renormalisation (Switch top-1 keeps
// it); softmaxRenorm rescales the chosen weights to sum to 1 (Mixtral style).
export function gateWeights(logits, topK) {
  if (!Array.isArray(logits) || logits.length === 0 || logits.some((l) => !Number.isFinite(l))) {
    throw new RangeError('logits must be a non-empty array of finite numbers');
  }
  requireInt('topK', topK, 1);
  if (topK > logits.length) throw new RangeError(`topK (${topK}) cannot exceed logits (${logits.length})`);
  const order = logits.map((l, e) => [l, e]).sort((a, c) => c[0] - a[0]).map((x) => x[1]);
  const chosen = order.slice(0, topK);
  const mx = Math.max(...logits);
  const ex = logits.map((l) => Math.exp(l - mx));
  const softmaxAll = ex.map((v) => v / ex.reduce((a, c) => a + c, 0));
  const chosenSoftmax = chosen.reduce((a, e) => a + softmaxAll[e], 0);
  const sigmoid = logits.map((l) => 1 / (1 + Math.exp(-l)));
  const chosenSigmoid = chosen.reduce((a, e) => a + sigmoid[e], 0);
  return chosen.map((e) => ({
    expert: e,
    logit: logits[e],
    softmaxRaw: softmaxAll[e],
    softmaxRenorm: softmaxAll[e] / chosenSoftmax,
    sigmoidRenorm: sigmoid[e] / chosenSigmoid,
    sigmoidRaw: sigmoid[e],
  }));
}

export const SAMPLE_LOGITS = [2.1, 1.4, 0.6, -0.3, -1.2, 0.9, -2.0, 0.1];
