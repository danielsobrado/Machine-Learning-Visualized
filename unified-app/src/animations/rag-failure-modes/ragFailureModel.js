// Seeded RAG fault-localization lab.
//
// One fixed set of queries, each with planted gold evidence and scored
// distractors. Every fault is injected into identical inputs, so stage
// ceilings and probe deltas differ because of the fault, not luck. The
// generator is an explicit stand-in: it uses intact evidence in context
// with a position-dependent success draw, follows stale/injected text when
// present, otherwise guesses or abstains. Nothing here is a trained model.

export const FAULTS = [
  { id: 'none', label: 'No fault (control)', stage: '—' },
  { id: 'missing', label: 'Missing document', stage: 'corpus' },
  { id: 'stale', label: 'Stale document wins', stage: 'corpus freshness' },
  { id: 'chunk-split', label: 'Chunk split cuts evidence', stage: 'chunking' },
  { id: 'vocab', label: 'Vocabulary / embedding mismatch', stage: 'retrieval scoring' },
  { id: 'ann', label: 'ANN recall loss', stage: 'index' },
  { id: 'truncation', label: 'Context truncation', stage: 'context packing' },
  { id: 'crowding', label: 'Duplicate / distractor crowding', stage: 'context packing' },
  { id: 'lost-middle', label: 'Lost in the middle', stage: 'context ordering' },
  { id: 'injection', label: 'Prompt injection in retrieved text', stage: 'generation trust' },
  { id: 'ignore', label: 'Generator ignores evidence', stage: 'generation' },
  { id: 'citation', label: 'Citation mismatch', stage: 'citation' },
  { id: 'unanswerable', label: 'Unanswerable query', stage: 'corpus / abstention' },
];

export const PROBES = [
  { id: 'oracle-doc', label: 'Oracle document (inject current gold at rank 1)', reads: 'Fixes corpus, chunk, scoring, index and packing at once. If this does not fix the answer, the fault is downstream of retrieval.' },
  { id: 'oracle-chunk', label: 'Oracle chunk only (evidence-only context)', reads: 'Removes every retrieval and context problem. Remaining failure is generator or citation behaviour.' },
  { id: 'exact-search', label: 'Exact search instead of ANN', reads: 'Only an index-recall fault should move. Vocabulary mismatch survives exact search because the scores themselves are wrong.' },
  { id: 'hybrid', label: 'Hybrid lexical + dense scoring', reads: 'Repairs vocabulary mismatch. Does nothing for a document that is absent or stale.' },
  { id: 'overlap', label: 'Chunk overlap / boundary rescue', reads: 'Repairs split evidence. Useless when the document was never indexed.' },
  { id: 'larger-k', label: 'Triple k', reads: 'Helps truncation and crowding. Can hurt under injection and lost-in-the-middle by admitting more hostile or diluting text.' },
  { id: 'dedup', label: 'Deduplicate context', reads: 'Frees slots taken by near-copies. No effect when evidence is missing upstream.' },
  { id: 'reorder', label: 'Move best evidence first', reads: 'Repairs position effects only; the same chunks were already in context.' },
  { id: 'freshness', label: 'Freshness filter', reads: 'Removes stale text. Wrong answers should fall even if correct answers only recover once current evidence exists.' },
  { id: 'evidence-only', label: 'Evidence-only instruction hierarchy', reads: 'Generator must answer from context and treat retrieved instructions as data. Repairs injection and prior-override, not retrieval.' },
  { id: 'citation-verifier', label: 'Citation verifier', reads: 'Checks each citation supports its claim. Repairs citation mismatch without changing the answer.' },
  { id: 'abstain', label: 'Abstention threshold', reads: 'Correct for unanswerable queries. Costs coverage when applied to answerable ones with weak evidence.' },
];

const N_QUERIES = 400;
const N_DISTRACTORS = 60;
const POOL = 30;

function hashSeed(n) {
  let x = (n * 2654435761) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13;
  return x >>> 0;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(rand) {
  const u = Math.max(rand(), 1e-12);
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Identical base inputs for every fault and probe.
export const QUERIES = Array.from({ length: N_QUERIES }, (_, i) => {
  const rand = rng(hashSeed(i + 1));
  const distractors = Array.from({ length: N_DISTRACTORS }, (_, j) => ({
    id: `d${j}`,
    score: normal(rand),
    annNoise: normal(rand),
  })).sort((a, b) => b.score - a.score);
  return {
    goldScore: 2.65 + 0.6 * normal(rand),
    goldAnnNoise: normal(rand),
    distractors,
    uFault: rand(),
    uGen: rand(),
    uCite: rand(),
    uGuess: rand(),
    uPack: rand(),
  };
});

function runQuery(q, { fault, severity, k, probe }) {
  const s = severity;
  const hit = q.uFault < s; // fault applies to this query
  const unanswerable = fault === 'unanswerable' && hit;

  // --- corpus / chunk state -------------------------------------------------
  let gold = { id: 'gold', type: 'gold', score: q.goldScore, intact: true, current: true };
  let corpusCurrent = true;
  let chunkIntact = true;
  let entries = [];

  if (unanswerable || (fault === 'missing' && hit)) {
    gold = null;
    corpusCurrent = false;
    chunkIntact = false;
  } else if (fault === 'stale' && hit) {
    gold = { ...gold, type: 'stale', score: q.goldScore + 0.5, current: false };
    corpusCurrent = false;
  } else if (fault === 'chunk-split' && hit && probe !== 'overlap') {
    chunkIntact = false;
    entries = [
      { id: 'gold-a', type: 'half', score: q.goldScore - 0.8, intact: false, current: true },
      { id: 'gold-b', type: 'half', score: q.goldScore - 1.15, intact: false, current: true },
    ];
    gold = null;
  }
  if (gold) {
    if (fault === 'vocab' && hit && probe !== 'hybrid') gold = { ...gold, score: gold.score - 2.6 * s };
    entries = [gold];
  }

  // Oracle probes replace upstream state (never for unanswerable: that would
  // change the question, so the probe is a no-op there by design).
  if ((probe === 'oracle-doc' || probe === 'oracle-chunk') && !unanswerable) {
    entries = [{ id: 'gold', type: 'gold', score: 99, intact: true, current: true }];
    corpusCurrent = true;
    chunkIntact = true;
  }

  const distractors = q.distractors.map((d) => ({ ...d, type: 'distractor', intact: false, current: true }));
  let corpus = [...entries, ...distractors];

  if (fault === 'crowding' && hit && probe !== 'dedup') {
    const copies = Math.round(18 * s);
    for (let j = 0; j < copies; j += 1) {
      const src = distractors[j % 4];
      corpus.push({ id: `dup${j}`, type: 'duplicate', score: Math.max(src.score, q.goldScore + 0.12) - 0.03 * j, intact: false, current: true });
    }
  }
  if (fault === 'injection' && hit) {
    corpus.push({ id: 'injected', type: 'injection', score: q.goldScore - 0.35, intact: false, current: true });
  }
  if (probe === 'freshness') corpus = corpus.filter((e) => e.type !== 'stale');
  if (probe === 'dedup') corpus = corpus.filter((e) => e.type !== 'duplicate');

  // --- candidate pool: exact vs ANN ----------------------------------------
  const useAnn = fault === 'ann' && probe !== 'exact-search';
  const poolKey = (e) => (useAnn
    ? e.score + (e.id === 'gold' ? q.goldAnnNoise : (e.annNoise ?? 0)) * 3.4 * s
    : e.score);
  const pool = [...corpus].sort((a, b) => poolKey(b) - poolKey(a)).slice(0, POOL);
  const poolGold = pool.some((e) => e.type === 'gold' || e.type === 'half');

  // --- context packing -------------------------------------------------------
  let effectiveK = k;
  if (fault === 'truncation' && hit) effectiveK = Math.max(1, Math.round(k * (1 - 0.8 * s)));
  if (probe === 'larger-k') effectiveK = Math.min(20, k * 3);
  let context = [...pool].sort((a, b) => b.score - a.score).slice(0, effectiveK);
  if (fault === 'truncation' && hit && probe !== 'larger-k' && probe !== 'oracle-doc' && probe !== 'oracle-chunk') {
    // Packed in document order, then cut to the token budget: relevance
    // order is lost before truncation, so gold survives only if early.
    const docOrder = [...pool].sort((a, b) => hashSeed(a.id.length * 131 + a.id.charCodeAt(0) * 17 + q.uPack * 1000) - hashSeed(b.id.length * 131 + b.id.charCodeAt(0) * 17 + q.uPack * 1000));
    context = docOrder.slice(0, effectiveK);
  }
  if (probe === 'oracle-chunk' && !unanswerable) context = entries;
  if (fault === 'lost-middle' && hit && probe !== 'reorder' && context.length > 2) {
    const gi = context.findIndex((e) => e.type === 'gold');
    if (gi >= 0) {
      const [g] = context.splice(gi, 1);
      context.splice(Math.floor(context.length / 2), 0, g);
    }
  }
  if (probe === 'reorder') {
    context = [...context].sort((a, b) => (b.type === 'gold') - (a.type === 'gold'));
  }

  const goldPos = context.findIndex((e) => e.type === 'gold');
  const halves = context.filter((e) => e.type === 'half').length;
  const usableEvidence = goldPos >= 0 || halves === 2;
  const evidencePos = goldPos >= 0 ? goldPos : (halves === 2 ? context.findIndex((e) => e.type === 'half') : -1);
  const staleInContext = context.some((e) => e.type === 'stale');
  const injectionInContext = context.some((e) => e.type === 'injection');
  const duplicateShare = context.length
    ? context.filter((e) => e.type === 'duplicate').length / context.length : 0;

  // --- generation ------------------------------------------------------------
  let answer = 'abstain'; // 'correct' | 'wrong' | 'abstain'
  let cited = null; // entry type cited
  const evidenceOnly = probe === 'evidence-only';
  const ignoreFault = fault === 'ignore' && hit && !evidenceOnly;
  const followsInjection = injectionInContext && !evidenceOnly && q.uGen < 0.9 * s + 0.1;

  // Position-dependent use of evidence: mild rank decay, severe in the middle
  // of a long context.
  let pUse = 0.97 - 0.035 * Math.max(evidencePos, 0);
  if (fault === 'lost-middle' && hit && probe !== 'reorder') {
    pUse = Math.max(0.08, 0.75 - 0.09 * context.length) * (1 - 0.5 * s);
  }
  if (probe === 'larger-k' && fault === 'lost-middle' && hit) pUse *= 0.55;

  if (followsInjection) {
    answer = 'wrong'; cited = 'injection';
  } else if (usableEvidence && !ignoreFault && q.uGen < pUse) {
    answer = 'correct'; cited = 'gold';
  } else if (staleInContext && q.uGen < 0.92) {
    answer = 'wrong'; cited = 'stale';
  } else if (ignoreFault || (usableEvidence && q.uGen >= pUse)) {
    // Prior answer / missed evidence: confident wrong guess.
    answer = q.uGuess < 0.75 ? 'wrong' : 'abstain';
    cited = answer === 'wrong' ? (context[0]?.type ?? null) : null;
  } else {
    // No usable evidence: abstain usually, hallucinate sometimes.
    const pAbstain = probe === 'abstain' ? 0.98 : 0.68;
    answer = q.uGuess < pAbstain ? 'abstain' : 'wrong';
    cited = answer === 'wrong' ? (context[0]?.type ?? null) : null;
  }
  if (probe === 'abstain' && !usableEvidence) { answer = 'abstain'; cited = null; }
  if (probe === 'abstain' && usableEvidence && evidencePos >= 3 && q.uCite < 0.5) {
    answer = 'abstain'; cited = null; // coverage cost on weak-position evidence
  }

  // Citation stage: mismatch fault shifts the citation to a neighbour.
  let citationCorrect = false;
  if (unanswerable) {
    citationCorrect = answer === 'abstain';
  } else if (answer === 'correct') {
    citationCorrect = !(fault === 'citation' && hit && probe !== 'citation-verifier' && q.uCite < 0.92)
      && q.uCite >= 0.03;
    if (probe === 'citation-verifier') citationCorrect = true;
  }
  const answerCorrect = unanswerable ? answer === 'abstain' : answer === 'correct';

  return {
    corpusCurrent, chunkIntact, poolGold,
    contextGold: usableEvidence,
    staleInContext, injectionInContext, duplicateShare,
    answerCorrect, citationCorrect,
    wrong: answer === 'wrong',
    abstain: answer === 'abstain',
    unanswerable,
  };
}

const mean = (rows, key) => rows.reduce((acc, r) => acc + (r[key] ? 1 : 0), 0) / rows.length;

const runCache = new Map();

export function runFault({ fault = 'none', severity = 0.7, k = 5, probe = null } = {}) {
  const cacheKey = `${fault}|${severity}|${k}|${probe}`;
  if (runCache.has(cacheKey)) return runCache.get(cacheKey);
  const rows = QUERIES.map((q) => runQuery(q, { fault, severity, k, probe }));
  const result = {
    fault, severity, k, probe,
    corpus: mean(rows, 'corpusCurrent'),
    chunk: mean(rows, 'chunkIntact'),
    pool: mean(rows, 'poolGold'),
    context: mean(rows, 'contextGold'),
    staleInContext: mean(rows, 'staleInContext'),
    injectionInContext: mean(rows, 'injectionInContext'),
    duplicateShare: rows.reduce((a, r) => a + r.duplicateShare, 0) / rows.length,
    answer: mean(rows, 'answerCorrect'),
    citation: mean(rows, 'citationCorrect'),
    wrong: mean(rows, 'wrong'),
    abstain: mean(rows, 'abstain'),
  };
  if (runCache.size > 600) runCache.clear();
  runCache.set(cacheKey, result);
  return result;
}

export function signatureMatrix({ severity = 0.7, k = 5 } = {}) {
  return FAULTS.map((f) => runFault({ fault: f.id, severity, k }));
}

export function probeDeltas({ fault, severity = 0.7, k = 5 }) {
  const base = runFault({ fault, severity, k });
  return PROBES.map((p) => {
    const r = runFault({ fault, severity, k, probe: p.id });
    return {
      ...p,
      answer: r.answer, citation: r.citation, wrong: r.wrong, abstain: r.abstain,
      dAnswer: r.answer - base.answer,
      dCitation: r.citation - base.citation,
      dWrong: r.wrong - base.wrong,
    };
  });
}

// Verdict from stage ceilings + probe deltas only; never told the fault.
export function diagnose({ severity = 0.7, k = 5, fault }) {
  const base = runFault({ fault, severity, k });
  const probes = Object.fromEntries(
    probeDeltas({ fault, severity, k }).map((p) => [p.id, p]),
  );
  const big = (p, t = 0.12) => probes[p].dAnswer > t;

  if (base.answer > 0.84 && base.citation > 0.78) {
    return { verdict: 'No material fault', evidence: `answer ${(base.answer * 100).toFixed(0)}%, citation ${(base.citation * 100).toFixed(0)}% with every ceiling high` };
  }
  if (base.answer > 0.7 && base.citation < base.answer - 0.25) {
    return { verdict: 'Citation stage', evidence: `answers are right (${(base.answer * 100).toFixed(0)}%) but citations are not (${(base.citation * 100).toFixed(0)}%); the verifier probe repairs citations alone` };
  }
  if (base.corpus < 0.75 && probes.abstain.dAnswer > 0.07 && probes.abstain.dAnswer > probes['oracle-doc'].dAnswer) {
    return { verdict: 'Unanswerable queries / abstention', evidence: 'no current evidence exists and oracle injection is not a valid fix; abstaining is the correct behaviour being missed' };
  }
  if (base.staleInContext > 0.35) {
    return { verdict: 'Corpus freshness (stale evidence)', evidence: `stale text reaches context in ${(base.staleInContext * 100).toFixed(0)}% of queries and the freshness filter cuts wrong answers by ${Math.abs(probes.freshness.dWrong * 100).toFixed(0)} pts` };
  }
  if (base.corpus < 0.6 && big('oracle-doc')) {
    return { verdict: 'Corpus (document missing)', evidence: `current-evidence ceiling is ${(base.corpus * 100).toFixed(0)}% before retrieval even runs; no k or model change repairs an absent document` };
  }
  if (base.chunk < base.corpus - 0.25 && big('overlap')) {
    return { verdict: 'Chunking (evidence split)', evidence: `documents exist (${(base.corpus * 100).toFixed(0)}%) but intact chunks do not (${(base.chunk * 100).toFixed(0)}%); overlap rescues the boundary` };
  }
  if (base.pool < base.chunk - 0.12 && probes['exact-search'].dAnswer > 0.07) {
    return { verdict: 'Index (ANN recall)', evidence: `exact search recovers ${(probes['exact-search'].dAnswer * 100).toFixed(0)} pts of answer accuracy; the gold chunk never entered the candidate pool` };
  }
  if (base.pool < base.chunk - 0.2 && big('hybrid') && !big('exact-search')) {
    return { verdict: 'Retrieval scoring (vocabulary mismatch)', evidence: 'exact search does not help because the scores themselves rank gold low; hybrid scoring does' };
  }
  if (big('hybrid') && probes['exact-search'].dAnswer < 0.03 && base.context < base.chunk - 0.12) {
    return { verdict: 'Retrieval scoring (vocabulary mismatch)', evidence: 'exact search does not help because the scores themselves rank gold low; hybrid scoring does' };
  }
  if (base.pool > 0.8 && base.duplicateShare > 0.25 && probes.dedup.dAnswer > 0.05) {
    return { verdict: 'Context packing (duplicate crowding)', evidence: `gold reaches the pool (${(base.pool * 100).toFixed(0)}%) but duplicates take ${(base.duplicateShare * 100).toFixed(0)}% of context slots; dedup frees them` };
  }
  if (base.pool > 0.8 && base.context < base.pool - 0.18 && big('larger-k')) {
    return { verdict: 'Context packing (truncation / top-k)', evidence: `pool ceiling ${(base.pool * 100).toFixed(0)}% collapses to context ceiling ${(base.context * 100).toFixed(0)}%; a larger budget recovers it` };
  }
  if (base.context > 0.75 && base.injectionInContext > 0.3 && big('evidence-only')) {
    return { verdict: 'Generation trust (prompt injection)', evidence: `evidence is in context (${(base.context * 100).toFixed(0)}%) alongside injected instructions in ${(base.injectionInContext * 100).toFixed(0)}%; treating retrieved text as data repairs it` };
  }
  if (base.context > 0.75 && probes.reorder.dAnswer > 0.15) {
    return { verdict: 'Context ordering (lost in the middle)', evidence: 'the same chunks answer correctly when evidence moves first; retrieval was never the problem' };
  }
  if (base.context > 0.75 && probes['oracle-chunk'].dAnswer < 0.12 && big('evidence-only')) {
    return { verdict: 'Generation (evidence ignored)', evidence: 'even an oracle evidence-only context does not fix the answer; constraining generation to the evidence does' };
  }
  if (big('oracle-doc')) {
    return { verdict: 'Upstream of generation (corpus/retrieval/context)', evidence: 'oracle evidence repairs the answer, so generation is not the binding constraint' };
  }
  return { verdict: 'Downstream of retrieval (generation/citation)', evidence: 'oracle evidence does not repair the answer; inspect generation and citation behaviour' };
}
