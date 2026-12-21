// Toy RAG corpus + chunking/retrieval model.
// Retrieval is real BM25 over the chunks a strategy produces. Gold answer
// spans are planted per query so coverage / intactness / precision can be
// measured exactly. Token counts are word counts (a stated approximation).

export const CORPUS = [
  {
    id: 'billing',
    title: 'Subscriptions and Refunds',
    sections: [
      {
        name: 'Renewals',
        sentences: [
          { id: 'b1', topic: 'renewal', text: 'Annual subscriptions renew automatically on the original purchase date.' },
          { id: 'b2', topic: 'renewal', text: 'A renewal reminder email is sent seven days before the charge.' },
          { id: 'b3', topic: 'cancel', text: 'Customers can cancel auto-renewal from the billing page at any time.' },
        ],
      },
      {
        name: 'Refunds',
        sentences: [
          { id: 'b4', topic: 'refund', text: 'Monthly plans are not eligible for partial-month refunds after cancellation.' },
          { id: 'b5', topic: 'refund', text: 'A prorated refund is available within 30 days after an annual renewal.' },
          { id: 'b6', topic: 'refund', text: 'After 30 days no refund is issued, but access continues until the annual term ends.' },
          { id: 'b7', topic: 'refund', text: 'Refund exceptions above the policy limit must be escalated to the finance queue.' },
        ],
      },
      {
        name: 'Invoices',
        sentences: [
          { id: 'b8', topic: 'invoice', text: 'Invoices are emailed to workspace owners and billing admins each cycle.' },
          { id: 'b9', topic: 'invoice', text: 'VAT numbers can be added to invoices from the tax settings page.' },
          { id: 'b10', topic: 'invoice', text: 'Failed renewal payments are retried three times over ten days.' },
        ],
      },
    ],
  },
  {
    id: 'giftcards',
    title: 'Gift Cards',
    sections: [
      {
        name: 'Buying',
        sentences: [
          { id: 'g1', topic: 'gift', text: 'Gift cards can be bought in fixed amounts from the store page.' },
          { id: 'g2', topic: 'gift', text: 'Unused gift card balances expire twelve months after purchase.' },
        ],
      },
      {
        name: 'Gift card refunds',
        sentences: [
          { id: 'g3', topic: 'refund', text: 'A gift card refund returns the amount to the original card within 30 days.' },
          { id: 'g4', topic: 'refund', text: 'Annual gift card promotions cannot be combined with renewal discounts.' },
          { id: 'g5', topic: 'gift', text: 'Lost gift card codes can be reissued to the purchaser email address.' },
        ],
      },
    ],
  },
  {
    id: 'security',
    title: 'Data Retention and Deletion',
    sections: [
      {
        name: 'Retention',
        sentences: [
          { id: 's1', topic: 'retention', text: 'Active workspace data is retained for as long as the subscription is paid.' },
          { id: 's2', topic: 'retention', text: 'Audit logs are retained for 400 days for compliance reporting.' },
        ],
      },
      {
        name: 'Deletion',
        sentences: [
          { id: 's3', topic: 'deletion', text: 'Deleting a workspace starts a 7 day grace period before removal begins.' },
          { id: 's4', topic: 'deletion', text: 'Deleted workspace data is purged from primary storage within 14 days.' },
          { id: 's5', topic: 'deletion', text: 'Encrypted backups containing deleted data expire after a further 35 days.' },
          { id: 's6', topic: 'deletion', text: 'Deletion certificates are issued once every storage tier confirms removal.' },
        ],
      },
      {
        name: 'Backups',
        sentences: [
          { id: 's7', topic: 'backup', text: 'Nightly backups are kept for 90 days in a separate cloud region.' },
          { id: 's8', topic: 'backup', text: 'Backup snapshots can restore a workspace to any point last week.' },
          { id: 's9', topic: 'backup', text: 'Backup encryption keys rotate every 30 days without downtime.' },
        ],
      },
    ],
  },
  {
    id: 'shipping',
    title: 'Shipping Options',
    sections: [
      {
        name: 'Standard',
        sentences: [
          { id: 'h1', topic: 'standard', text: 'Standard shipping takes three to five business days within the country.' },
          { id: 'h2', topic: 'standard', text: 'Standard orders are packed in the order they are received.' },
        ],
      },
      {
        name: 'Express',
        sentences: [
          { id: 'h3', topic: 'express', text: 'Express delivery costs a flat fee regardless of parcel weight.' },
          { id: 'h4', topic: 'express', text: 'Express orders placed before 15:00 ship the same business day.' },
          { id: 'h5', topic: 'express', text: 'Orders after the cutoff ship the next business day and arrive within two days.' },
          { id: 'h6', topic: 'express', text: 'Express tracking updates are sent by SMS at each depot scan.' },
        ],
      },
      {
        name: 'Returns',
        sentences: [
          { id: 'h7', topic: 'returns', text: 'Return labels are valid for 30 days after they are generated.' },
          { id: 'h8', topic: 'returns', text: 'Refunds for returned items are processed within ten business days.' },
        ],
      },
    ],
  },
  {
    id: 'api',
    title: 'API Reference',
    sections: [
      {
        name: 'Authentication',
        sentences: [
          { id: 'a1', topic: 'auth', text: 'API requests authenticate with a workspace token in the Authorization header.' },
          { id: 'a2', topic: 'auth', text: 'Tokens can be scoped to read-only access for reporting integrations.' },
        ],
      },
      {
        name: 'Rate limits',
        sentences: [
          { id: 'a3', topic: 'limits', text: 'Rate limits apply per workspace token, not per user account.' },
          { id: 'a4', topic: 'limits', text: 'The API allows 600 requests per minute for each workspace token.' },
          { id: 'a5', topic: 'limits', text: 'Exceeding the limit returns HTTP 429 with a Retry-After header in seconds.' },
          { id: 'a6', topic: 'limits', text: 'Burst traffic above the limit is queued rather than dropped when possible.' },
        ],
      },
      {
        name: 'Webhooks',
        sentences: [
          { id: 'a7', topic: 'webhooks', text: 'Webhook deliveries retry with exponential backoff for up to 24 hours.' },
          { id: 'a8', topic: 'webhooks', text: 'Each webhook payload is signed with the workspace signing secret.' },
        ],
      },
    ],
  },
];

export const QUERIES = [
  {
    id: 'q-refund',
    text: 'annual renewal prorated refund 30 days',
    goldDoc: 'billing',
    goldSentenceIds: ['b5', 'b6'],
    note: 'The answer is two adjacent sentences; a boundary between them fragments it.',
  },
  {
    id: 'q-deletion',
    text: 'deleted workspace data purged backups days',
    goldDoc: 'security',
    goldSentenceIds: ['s4', 's5'],
    note: 'Backup retention (90 days) is a keyword-rich distractor in the next section.',
  },
  {
    id: 'q-express',
    text: 'express order cutoff ship same business day',
    goldDoc: 'shipping',
    goldSentenceIds: ['h4', 'h5'],
    note: 'Both halves of the cutoff rule must arrive together.',
  },
  {
    id: 'q-rate',
    text: 'api rate limit requests per minute 429',
    goldDoc: 'api',
    goldSentenceIds: ['a4', 'a5'],
    note: 'The number and the error behaviour live in neighbouring sentences.',
  },
];

const STOPWORDS = new Set(['the', 'a', 'an', 'is', 'are', 'to', 'of', 'in', 'for', 'with', 'after', 'within', 'per', 'each', 'can', 'be', 'or', 'and', 'on', 'at', 'by']);

export function tokenize(text) {
  return text.toLowerCase().replace(/[^a-z0-9:.-]/g, ' ').split(/\s+/).filter(Boolean);
}

export function wordCount(text) {
  return text.split(/\s+/).filter(Boolean).length;
}

function flattenDoc(doc) {
  const flat = [];
  doc.sections.forEach((section) => {
    section.sentences.forEach((sentence) => {
      flat.push({ ...sentence, docId: doc.id, docTitle: doc.title, section: section.name, tokens: wordCount(sentence.text) });
    });
  });
  return flat;
}

export const SENTENCE_INDEX = new Map(
  CORPUS.flatMap((doc) => flattenDoc(doc).map((sentence) => [sentence.id, sentence])),
);

function makeChunk(sentences, index) {
  const first = sentences[0];
  return {
    id: `${first.docId}-${first.id}-${sentences.length}-${index}`,
    docId: first.docId,
    docTitle: first.docTitle,
    section: first.section,
    sentenceIds: sentences.map((s) => s.id),
    text: sentences.map((s) => s.text).join(' '),
    tokens: sentences.reduce((sum, s) => sum + s.tokens, 0),
    header: `${first.docTitle} > ${first.section}`,
    headerTokens: wordCount(`${first.docTitle} ${first.section}`),
  };
}

function slidingWindows(sentences, size, overlap, chunks) {
  const step = Math.max(1, size - overlap);
  for (let start = 0; start < sentences.length; start += step) {
    const window = sentences.slice(start, start + size);
    if (window.length) chunks.push(makeChunk(window, chunks.length));
    if (start + size >= sentences.length) break;
  }
}

// Strategies:
//  fixed      - sliding sentence window per document, crosses section boundaries
//  structural - sliding window that never crosses a section heading
//  semantic   - pack sentences up to size, break early on a topic change
//               (topic tags stand in for an embedding-similarity threshold)
export function chunkCorpus({ size = 2, overlap = 0, strategy = 'fixed' } = {}) {
  if (!Number.isInteger(size) || size < 1) throw new RangeError('size must be a positive integer');
  if (!Number.isInteger(overlap) || overlap < 0 || overlap >= size) {
    throw new RangeError('overlap must be an integer with 0 <= overlap < size');
  }
  const chunks = [];
  for (const doc of CORPUS) {
    if (strategy === 'fixed') {
      slidingWindows(flattenDoc(doc), size, overlap, chunks);
    } else if (strategy === 'structural') {
      for (const section of doc.sections) {
        slidingWindows(
          section.sentences.map((s) => ({ ...s, docId: doc.id, docTitle: doc.title, section: section.name, tokens: wordCount(s.text) })),
          size, overlap, chunks,
        );
      }
    } else if (strategy === 'semantic') {
      const flat = flattenDoc(doc);
      let current = [];
      const flush = () => { if (current.length) { chunks.push(makeChunk(current, chunks.length)); current = []; } };
      for (const sentence of flat) {
        const topicChange = current.length > 0 && sentence.topic !== current[current.length - 1].topic;
        if (current.length >= size || topicChange) flush();
        current.push(sentence);
      }
      flush();
    } else {
      throw new RangeError(`unknown strategy ${strategy}`);
    }
  }
  return chunks;
}

// BM25 (k1=1.2, b=0.75). Length normalisation is what dilutes big chunks.
export function bm25Rank(chunks, queryText, { useMetadata = false } = {}) {
  const queryTerms = [...new Set(tokenize(queryText).filter((term) => !STOPWORDS.has(term)))];
  const docs = chunks.map((chunk) => {
    const text = useMetadata ? `${chunk.header} ${chunk.text}` : chunk.text;
    const terms = tokenize(text).filter((term) => !STOPWORDS.has(term));
    const tf = new Map();
    terms.forEach((term) => tf.set(term, (tf.get(term) ?? 0) + 1));
    return { chunk, tf, length: terms.length };
  });
  const avgLength = docs.reduce((sum, d) => sum + d.length, 0) / Math.max(1, docs.length);
  const df = new Map(queryTerms.map((term) => [term, docs.filter((d) => d.tf.has(term)).length]));
  const k1 = 1.2;
  const b = 0.75;
  return docs
    .map(({ chunk, tf, length }) => {
      let score = 0;
      for (const term of queryTerms) {
        const freq = tf.get(term) ?? 0;
        if (!freq) continue;
        const idf = Math.log(1 + (docs.length - df.get(term) + 0.5) / (df.get(term) + 0.5));
        score += idf * ((freq * (k1 + 1)) / (freq + k1 * (1 - b + (b * length) / avgLength)));
      }
      return { ...chunk, score, cost: chunk.tokens + (useMetadata ? chunk.headerTokens : 0) };
    })
    .sort((a, b2) => b2.score - a.score || a.id.localeCompare(b2.id));
}

function jaccard(a, b) {
  const setA = new Set(a.sentenceIds);
  const setB = new Set(b.sentenceIds);
  const intersection = [...setA].filter((id) => setB.has(id)).length;
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : intersection / union;
}

// Maximal marginal relevance over the ranked list: relevance - lambda * redundancy.
export function mmrSelect(ranked, count, lambda = 0.5) {
  const pool = [...ranked];
  const selected = [];
  const maxScore = Math.max(...ranked.map((c) => c.score), 1e-9);
  while (selected.length < count && pool.length) {
    let bestIndex = 0;
    let bestValue = -Infinity;
    pool.forEach((candidate, index) => {
      const redundancy = selected.length ? Math.max(...selected.map((s) => jaccard(candidate, s))) : 0;
      const value = candidate.score / maxScore - lambda * redundancy;
      if (value > bestValue) { bestValue = value; bestIndex = index; }
    });
    selected.push(pool.splice(bestIndex, 1)[0]);
  }
  return selected;
}

export function parentSentences(chunk) {
  const doc = CORPUS.find((d) => d.id === chunk.docId);
  const section = doc.sections.find((s) => s.name === chunk.section);
  return section.sentences.map((s) => s.id);
}

// Retrieve top-k, optionally MMR-diversify, optionally expand each hit to its
// parent section (small-to-big), then greedily pack under the token budget.
// Sentences already in context are not paid for twice on expansion, but
// duplicated sentences across plain chunks are: that is the overlap cost.
export function assembleContext(ranked, { topK = 3, budget = 90, useMmr = false, parentExpand = false } = {}) {
  const retrieved = useMmr ? mmrSelect(ranked, topK) : ranked.slice(0, topK);
  let used = 0;
  const seenSentences = new Set();
  const packed = [];
  for (const chunk of retrieved) {
    let sentenceIds = chunk.sentenceIds;
    let cost = chunk.cost;
    if (parentExpand) {
      sentenceIds = parentSentences(chunk);
      const fresh = sentenceIds.filter((id) => !seenSentences.has(id));
      cost = fresh.reduce((sum, id) => sum + SENTENCE_INDEX.get(id).tokens, 0)
        + (chunk.cost - chunk.tokens); // header cost, if any
      if (fresh.length === 0) {
        packed.push({ ...chunk, sentenceIds, cost: 0, packed: true, duplicate: true });
        continue;
      }
    }
    const fits = used + cost <= budget;
    if (fits) {
      used += cost;
      sentenceIds.forEach((id) => seenSentences.add(id));
    }
    packed.push({ ...chunk, sentenceIds, cost, packed: fits });
  }
  return { retrieved, packed, usedTokens: used };
}

export function evaluate(query, assembly) {
  const gold = new Set(query.goldSentenceIds);
  const retrievedSentences = new Set(assembly.retrieved.flatMap((c) => c.sentenceIds));
  const packedChunks = assembly.packed.filter((c) => c.packed);
  const contextSentences = packedChunks.flatMap((c) => c.sentenceIds);
  const uniqueContext = new Set(contextSentences);
  const coveredGold = query.goldSentenceIds.filter((id) => uniqueContext.has(id));
  const goldTokens = coveredGold.reduce((sum, id) => sum + SENTENCE_INDEX.get(id).tokens, 0);
  const totalPaidTokens = assembly.usedTokens;
  const uniqueTokens = [...uniqueContext].reduce((sum, id) => sum + SENTENCE_INDEX.get(id).tokens, 0);
  return {
    recallAtK: query.goldSentenceIds.filter((id) => retrievedSentences.has(id)).length / gold.size,
    coverage: coveredGold.length / gold.size,
    intact: packedChunks.some((c) => query.goldSentenceIds.every((id) => c.sentenceIds.includes(id))),
    precision: totalPaidTokens === 0 ? 0 : goldTokens / totalPaidTokens,
    redundancy: totalPaidTokens === 0 ? 0 : Math.max(0, 1 - uniqueTokens / totalPaidTokens),
    contextTokens: totalPaidTokens,
    packedCount: packedChunks.length,
  };
}

export function runPipeline({ query, size, overlap, strategy, topK, budget, useMetadata, useMmr, parentExpand }) {
  const chunks = chunkCorpus({ size, overlap, strategy });
  const ranked = bm25Rank(chunks, query.text, { useMetadata });
  const assembly = assembleContext(ranked, { topK, budget, useMmr, parentExpand });
  return { chunks, ranked, ...assembly, metrics: evaluate(query, assembly) };
}

export function sweepChunkSizes({ sizes = [1, 2, 3, 4, 5, 6], overlap = 0, strategy = 'fixed', topK = 3, budget = 90 } = {}) {
  return sizes.map((size) => {
    const cappedOverlap = Math.min(overlap, size - 1);
    const runs = QUERIES.map((query) => runPipeline({
      query, size, overlap: cappedOverlap, strategy, topK, budget,
    }).metrics);
    const mean = (key) => runs.reduce((sum, m) => sum + m[key], 0) / runs.length;
    return {
      size,
      coverage: mean('coverage'),
      recallAtK: mean('recallAtK'),
      intactRate: runs.filter((m) => m.intact).length / runs.length,
      precision: mean('precision'),
      contextTokens: mean('contextTokens'),
      redundancy: mean('redundancy'),
    };
  });
}
