// Exact toy for the RAG architecture decision. A seeded corpus of planted
// facts; every strategy answers the same paired queries, so gaps are method,
// not luck. Embeddings are topic+fact vectors with noise (a stand-in for a
// trained encoder), and the reader is a labelled stand-in: with current
// evidence in context it answers correctly with probability `reliability`,
// degraded by a distraction factor that grows with context length. What is
// exact here: retrieval scores, who can see what, which version each
// strategy can know, token counts and costs.

export function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DIM = 20;
const TEAMS = 4;

function unitVector(rng) {
  const v = Array.from({ length: DIM }, () => rng() * 2 - 1);
  const norm = Math.hypot(...v) || 1;
  return v.map((x) => x / norm);
}

function noisy(rng, parts, noise) {
  const v = new Array(DIM).fill(0);
  for (const [vec, weight] of parts) {
    for (let i = 0; i < DIM; i += 1) v[i] += vec[i] * weight;
  }
  for (let i = 0; i < DIM; i += 1) {
    v[i] += (rng() + rng() + rng() - 1.5) * noise;
  }
  const norm = Math.hypot(...v) || 1;
  return v.map((x) => x / norm);
}

export const DEFAULTS = {
  seed: 20261224,
  docs: 600,
  queries: 300,
  topics: 24,
  updateRate: 0.35, // share of facts changed since the training cutoff
  privateShare: 0.3, // share of docs restricted to one team
  indexLag: 0.25, // share of changed docs whose index copy is still stale
  k: 5,
  chunkTokens: 160,
  reliability: 0.92, // reader with current evidence, short context
  memoryRecall: 0.75, // parametric recall of a public, unchanged fact
  contextBudget: 128000, // long-context window, tokens
  threshold: 0, // abstain when top retrieval score is below this
  accessFilter: true, // filter by permission before retrieval
};

export function buildWorld(params = {}) {
  const p = { ...DEFAULTS, ...params };
  const rng = createRng(p.seed);
  const topicVecs = Array.from({ length: p.topics }, () => unitVector(rng));
  const docs = [];
  for (let id = 0; id < p.docs; id += 1) {
    const topic = Math.floor(rng() * p.topics);
    const factVec = unitVector(rng);
    const changed = rng() < p.updateRate;
    docs.push({
      id,
      topic,
      factVec,
      team: rng() < p.privateShare ? Math.floor(rng() * TEAMS) : -1,
      changed,
      indexStale: changed && rng() < p.indexLag,
      tokens: p.chunkTokens,
      embedding: noisy(rng, [[topicVecs[topic], 1], [factVec, 0.85]], 0.32),
    });
  }
  // Fixed shuffled order: what a long-context dump truncates away.
  const dumpOrder = docs.map((d) => d.id);
  for (let i = dumpOrder.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [dumpOrder[i], dumpOrder[j]] = [dumpOrder[j], dumpOrder[i]];
  }
  const queries = [];
  for (let qi = 0; qi < p.queries; qi += 1) {
    const gold = docs[Math.floor(rng() * docs.length)];
    queries.push({
      goldId: gold.id,
      userTeam: Math.floor(rng() * TEAMS),
      embedding: noisy(rng, [[topicVecs[gold.topic], 1], [gold.factVec, 0.85]], 0.32),
      readerU: rng(),
      memoryU: rng(),
    });
  }
  // Retrieval scores once; every strategy reuses them (paired comparison).
  const scores = queries.map((q) => docs.map((d) => {
    let s = 0;
    for (let i = 0; i < DIM; i += 1) s += q.embedding[i] * d.embedding[i];
    return s;
  }));
  return { params: p, docs, queries, scores, dumpOrder };
}

const authorized = (doc, userTeam) => doc.team === -1 || doc.team === userTeam;
const distraction = (tokens) => Math.exp(-tokens / 220000);

function blank() {
  return {
    correct: 0, wrong: 0, stale: 0, abstain: 0, leaks: 0,
    tokens: 0, evidence: 0,
  };
}

function finish(acc, n, extra = {}) {
  return {
    accuracy: acc.correct / n,
    wrongRate: acc.wrong / n,
    staleRate: acc.stale / n,
    abstainRate: acc.abstain / n,
    leakRate: acc.leaks / n,
    avgTokens: acc.tokens / n,
    evidenceRate: acc.evidence / n,
    ...extra,
  };
}

// Answer when the strategy's knowledge of the gold fact is `knowledge`:
// 'current' | 'stale' | 'memory' (public unchanged, recalled w.p. memoryRecall)
// | 'unknown'. Leak is decided by the caller (context exposure / disclosure).
function answer(acc, knowledge, q, p, contextTokens) {
  if (knowledge === 'current') {
    acc.evidence += 1;
    if (q.readerU < p.reliability * distraction(contextTokens)) { acc.correct += 1; return 'correct'; }
    acc.wrong += 1; return 'wrong';
  }
  if (knowledge === 'stale') {
    acc.evidence += 1;
    acc.wrong += 1;
    acc.stale += 1;
    return 'wrong';
  }
  if (knowledge === 'memory') {
    if (q.memoryU < p.memoryRecall) { acc.correct += 1; return 'correct'; }
    acc.wrong += 1; return 'wrong';
  }
  acc.wrong += 1;
  return 'wrong';
}

export function evaluateStrategies(world) {
  const { params: p, docs, queries, scores, dumpOrder } = world;
  const n = queries.length;
  const parametric = blank();
  const finetune = blank();
  const longContext = blank();
  const rag = blank();
  let recallAtK = 0;
  let answerable = 0;
  let ragCorrectAnswerable = 0;
  let topScoreSum = 0;

  // Long-context dump: docs in dump order until the window fills.
  const inWindow = new Set();
  let windowTokens = 0;
  for (const id of dumpOrder) {
    if (windowTokens + docs[id].tokens > p.contextBudget) break;
    inWindow.add(id);
    windowTokens += docs[id].tokens;
  }
  const windowLeaksPrivate = [...inWindow].some((id) => docs[id].team !== -1);

  queries.forEach((q, qi) => {
    const gold = docs[q.goldId];
    const maySee = authorized(gold, q.userTeam);
    if (maySee) answerable += 1;

    // Parametric: weights only. Knows public facts as of the cutoff.
    if (gold.team === -1 && !gold.changed) answer(parametric, 'memory', q, p, 0);
    else if (gold.team === -1 && gold.changed) answer(parametric, 'stale', q, p, 0);
    else answer(parametric, 'unknown', q, p, 0);

    // Fine-tune on the corpus snapshot: knows everything as of training,
    // including other teams' private facts, which it then discloses.
    if (!maySee) finetune.leaks += 1;
    answer(finetune, gold.changed ? 'stale' : 'current', q, p, 0);

    // Long context: current corpus stuffed into the window, no permission
    // boundary inside a prompt. Truncation can cut the gold doc out.
    longContext.tokens += windowTokens;
    if (windowLeaksPrivate) longContext.leaks += 1;
    if (inWindow.has(gold.id)) answer(longContext, 'current', q, p, windowTokens);
    else if (gold.team === -1 && !gold.changed) answer(longContext, 'memory', q, p, windowTokens);
    else answer(longContext, 'unknown', q, p, windowTokens);

    // RAG: top-k by cosine, optionally permission-filtered before search.
    const ranked = docs
      .filter((d) => !p.accessFilter || authorized(d, q.userTeam))
      .map((d) => d.id)
      .sort((a, b) => scores[qi][b] - scores[qi][a])
      .slice(0, p.k);
    const topScore = ranked.length ? scores[qi][ranked[0]] : 0;
    topScoreSum += topScore;
    if (ranked.includes(gold.id)) recallAtK += 1;
    rag.tokens += ranked.length * p.chunkTokens;
    if (ranked.some((id) => !authorized(docs[id], q.userTeam))) rag.leaks += 1;
    let outcome = 'abstain';
    if (topScore < p.threshold) {
      rag.abstain += 1;
    } else if (ranked.includes(gold.id)) {
      outcome = answer(rag, gold.indexStale ? 'stale' : 'current', q, p, ranked.length * p.chunkTokens);
    } else if (gold.team === -1 && !gold.changed) {
      outcome = answer(rag, 'memory', q, p, ranked.length * p.chunkTokens);
    } else {
      outcome = answer(rag, 'unknown', q, p, ranked.length * p.chunkTokens);
    }
    if (maySee && outcome === 'correct') ragCorrectAnswerable += 1;
  });

  return {
    parametric: finish(parametric, n),
    finetune: finish(finetune, n),
    longContext: finish(longContext, n, { windowTokens, docsInWindow: inWindow.size }),
    rag: finish(rag, n, { recallAtK: recallAtK / n, meanTopScore: topScoreSum / n, answerableShare: answerable / n, accuracyAnswerable: answerable ? ragCorrectAnswerable / answerable : null }),
  };
}

// Coverage vs accuracy-when-answered as the evidence threshold rises.
// Reuses the same world; only the abstention rule changes.
export function thresholdSweep(world, thresholds = [0, 0.3, 0.45, 0.55, 0.65, 0.75]) {
  return thresholds.map((threshold) => {
    const w = { ...world, params: { ...world.params, threshold } };
    const { rag } = evaluateStrategies(w);
    const answered = 1 - rag.abstainRate;
    return {
      threshold,
      coverage: answered,
      accuracyWhenAnswered: answered > 0 ? rag.accuracy / answered : null,
      wrongWhenAnswered: answered > 0 ? rag.wrongRate / answered : null,
      accuracy: rag.accuracy,
    };
  });
}

// Relative per-query cost in prompt-token equivalents. Retrieval adds a
// fixed embedding+search charge; fine-tuning amortises training over the
// queries served before the next retrain. Prices are stated, not hidden.
export function costModel(results, { retrievalFixed = 400, finetuneAmortised = 2500 } = {}) {
  return {
    parametric: results.parametric.avgTokens,
    finetune: finetuneAmortised,
    longContext: results.longContext.avgTokens,
    rag: results.rag.avgTokens + retrievalFixed,
  };
}

// One sample query plus aggregates, for the showpiece plate.
export function planRag(params = {}) {
  const world = buildWorld(params);
  const results = evaluateStrategies(world);
  const { params: p, docs, queries, scores } = world;
  // Pick the first query whose gold doc is retrieved, so the plate shows
  // the mechanism working; fall back to query 0.
  let qi = 0;
  for (let i = 0; i < queries.length; i += 1) {
    const q = queries[i];
    const ranked = docs
      .filter((d) => !p.accessFilter || authorized(d, q.userTeam))
      .map((d) => d.id)
      .sort((a, b) => scores[i][b] - scores[i][a])
      .slice(0, p.k);
    if (ranked.includes(q.goldId)) { qi = i; break; }
  }
  const q = queries[qi];
  const rankedAll = docs.map((d) => d.id).sort((a, b) => scores[qi][b] - scores[qi][a]);
  const eligible = rankedAll.filter((id) => !p.accessFilter || authorized(docs[id], q.userTeam));
  const retrieved = new Set(eligible.slice(0, p.k));
  const shown = rankedAll.slice(0, 40).map((id) => ({
    id,
    score: scores[qi][id],
    gold: id === q.goldId,
    retrieved: retrieved.has(id),
    private: docs[id].team !== -1,
    forbidden: !authorized(docs[id], q.userTeam),
    stale: docs[id].indexStale,
  }));
  return { params: p, results, shown, goldRetrieved: retrieved.has(q.goldId) };
}

// Latency proxy in milliseconds: prefill at a stated rate plus a fixed
// retrieval round trip for RAG. Decode time is common to all strategies
// and excluded, which the page states.
export function latencyMs(results, { prefillTokensPerSecond = 60000, retrievalMs = 40 } = {}) {
  const prefill = (tokens) => (tokens / prefillTokensPerSecond) * 1000;
  return {
    parametric: 0,
    finetune: 0,
    longContext: prefill(results.longContext.avgTokens),
    rag: retrievalMs + prefill(results.rag.avgTokens),
  };
}
