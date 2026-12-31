// Learning to rank on exact seeded queries with graded relevance.
//
// Planted world, disclosed: each query is "news" (40%, traffic weight 5)
// or "evergreen" (60%, traffic weight 1) and carries 12 documents with
// five standardised features (match, authority, freshness, popularity,
// clickbait). True utility is 2.0*match + 1.2*authority
// +/- 1.1*freshness (plus for news, minus for evergreen: the linear
// ranker gets no intent interaction, so it is deliberately misspecified)
// - 0.7*clickbait + noise, shifted up for news queries; graded relevance
// 0..3 thresholds that utility. Popularity has exactly zero true weight
// and drives the logging policy that produced the clicks, but it is
// planted correlated with mediocrity: grade-1 documents get +0.9
// popularity, grade-3 get -0.3, so a feature that helps separate
// grade 1 from grade 0 in the tail poisons the top of the list. Which
// objective notices that is the first measured finding.
//
// Three objectives train the same linear scorer from the same zero init,
// same queries, same epochs, same L2, each normalised per query in the
// headline comparison: pointwise MSE to the grade, pairwise RankNet
// logistic loss over grade-ordered pairs, and listwise LambdaRank, the
// RankNet gradient reweighted per pair by |delta NDCG@10| of swapping
// the pair at its current positions (times a disclosed constant scale,
// which a learning rate would absorb). Query weighting is then varied
// for LambdaRank: raw pair counts, per-query, and traffic-weighted.
//
// Clicks: a popularity-and-clickbait logging policy ranks each training
// query; a document at position p is examined with propensity
// theta(p) = p^-0.8 and clicked, if examined, with attractiveness by
// grade. Naive, IPS (click / theta) and clipped-IPS targets train the
// same ridge regression; an oracle trains on true attractiveness.
// Evaluation alone may look at graded relevance.

export const FEATURES = ['match', 'authority', 'freshness', 'popularity', 'clickbait'];

export const TOY = {
  seed: 20261231,
  heldOutSeed: 20261231 + 999,
  clickSeed: 4242,
  trainQueries: 240,
  testQueries: 300,
  docsPerQuery: 12,
  newsShare: 0.4,
  newsTraffic: 5,
  epochs: 100,
  learningRate: 0.6,
  l2: 0.02,
  lambdaScale: 8,
  clickSessions: 60,
  ipsClip: 4,
  attractiveness: [0.04, 0.18, 0.42, 0.68],
};

export function createRandom(seed) {
  let a = seed >>> 0;
  const next = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare = null;
  const gaussian = () => {
    if (spare !== null) { const v = spare; spare = null; return v; }
    let u = 0; let v = 0; let s = 0;
    do { u = next() * 2 - 1; v = next() * 2 - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
    const mul = Math.sqrt((-2 * Math.log(s)) / s);
    spare = v * mul;
    return u * mul;
  };
  return { next, gaussian };
}

export function generateQueries(count, seed) {
  const rng = createRandom(seed);
  const queries = [];
  for (let qi = 0; qi < count; qi += 1) {
    const news = rng.next() < TOY.newsShare;
    const docs = [];
    for (let i = 0; i < TOY.docsPerQuery; i += 1) {
      const x = FEATURES.map(() => rng.gaussian());
      const utility = 2.0 * x[0] + 1.2 * x[1] + (news ? 1.1 : -1.1) * x[2]
        - 0.7 * x[4] + 0.8 * rng.gaussian() + (news ? 0.7 : -0.3);
      const rel = utility > 2.4 ? 3 : utility > 1.0 ? 2 : utility > -0.3 ? 1 : 0;
      x[3] += rel === 1 ? 0.9 : rel === 3 ? -0.3 : 0; // planted: mediocre docs are the popular ones
      docs.push({ id: i, x, rel, utility });
    }
    queries.push({ id: qi, news, traffic: news ? TOY.newsTraffic : 1, docs });
  }
  return queries;
}

export const gain = (rel) => 2 ** rel - 1;
export const discount = (position) => 1 / Math.log2(position + 1); // position is 1-based

export function dcg(rels, k = 10) {
  return rels.slice(0, k).reduce((sum, rel, i) => sum + gain(rel) * discount(i + 1), 0);
}

export function ndcgOfRanking(rels, k = 10) {
  const ideal = dcg([...rels].sort((a, b) => b - a), k);
  return ideal === 0 ? 0 : dcg(rels, k) / ideal;
}

export const scoreDoc = (w, doc) => w.reduce((sum, v, j) => sum + v * doc.x[j], 0);

export function rankedDocs(w, query) {
  return query.docs
    .map((doc) => ({ ...doc, score: scoreDoc(w, doc) }))
    .sort((a, b) => b.score - a.score || a.id - b.id);
}

export function evaluate(w, queries) {
  let ndcg5 = 0; let ndcg10 = 0; let traffic5 = 0; let trafficWeight = 0;
  let pairCorrect = 0; let pairTotal = 0; let mse = 0; let docCount = 0;
  const byType = {
    news: { ndcg5: 0, count: 0 },
    evergreen: { ndcg5: 0, count: 0 },
  };
  for (const query of queries) {
    const ranked = rankedDocs(w, query);
    const rels = ranked.map((d) => d.rel);
    const v5 = ndcgOfRanking(rels, 5);
    ndcg5 += v5;
    ndcg10 += ndcgOfRanking(rels, 10);
    traffic5 += query.traffic * v5;
    trafficWeight += query.traffic;
    const bucket = byType[query.news ? 'news' : 'evergreen'];
    bucket.ndcg5 += v5; bucket.count += 1;
    const scores = query.docs.map((d) => scoreDoc(w, d));
    query.docs.forEach((doc, i) => { mse += (scores[i] - doc.rel) ** 2; docCount += 1; });
    for (let i = 0; i < query.docs.length; i += 1) {
      for (let j = 0; j < query.docs.length; j += 1) {
        if (query.docs[i].rel > query.docs[j].rel) {
          pairTotal += 1;
          pairCorrect += scores[i] > scores[j] ? 1 : scores[i] === scores[j] ? 0.5 : 0;
        }
      }
    }
  }
  return {
    ndcg5: ndcg5 / queries.length,
    ndcg10: ndcg10 / queries.length,
    trafficNdcg5: traffic5 / trafficWeight,
    pairAccuracy: pairCorrect / pairTotal,
    gradeMse: mse / docCount,
    newsNdcg5: byType.news.ndcg5 / byType.news.count,
    evergreenNdcg5: byType.evergreen.ndcg5 / byType.evergreen.count,
  };
}

// |delta NDCG@k| from swapping two documents at 1-based positions pi, pj
// with grades ri, rj, normalised by the query's ideal DCG@k. Positions
// beyond k contribute zero discount, so tail swaps are free to ignore.
export function deltaNdcgSwap(ri, rj, pi, pj, idealDcg, k = 10) {
  if (idealDcg === 0) return 0;
  const di = pi <= k ? discount(pi) : 0;
  const dj = pj <= k ? discount(pj) : 0;
  return Math.abs((gain(ri) - gain(rj)) * (di - dj)) / idealDcg;
}

export const sigmoid = (x) => 1 / (1 + Math.exp(-x));
// RankNet pair loss for a correctly ordered pair with score gap s_i - s_j.
export const rankNetLoss = (gap) => Math.log1p(Math.exp(-gap));

export function trainRanker(queries, objective, {
  weighting = 'query',
  epochs = TOY.epochs,
  learningRate = TOY.learningRate,
  l2 = TOY.l2,
} = {}) {
  const w = FEATURES.map(() => 0);
  const pairIndex = queries.map((query) => {
    const pairs = [];
    for (let i = 0; i < query.docs.length; i += 1) {
      for (let j = 0; j < query.docs.length; j += 1) {
        if (query.docs[i].rel > query.docs[j].rel) pairs.push([i, j]);
      }
    }
    return pairs;
  });
  const ideals = queries.map(
    (q) => dcg(q.docs.map((d) => d.rel).sort((a, b) => b - a), 10),
  );
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const grad = FEATURES.map(() => 0);
    let denom = 0;
    queries.forEach((query, qi) => {
      const scores = query.docs.map((d) => scoreDoc(w, d));
      const queryBase = weighting === 'traffic' ? query.traffic : 1;
      if (objective === 'pointwise') {
        const qw = queryBase / query.docs.length;
        denom += queryBase;
        query.docs.forEach((doc, i) => {
          const err = scores[i] - doc.rel;
          for (let j = 0; j < FEATURES.length; j += 1) grad[j] += qw * 2 * err * doc.x[j];
        });
      } else {
        const pairs = pairIndex[qi];
        if (pairs.length === 0) return;
        const order = query.docs.map((_, i) => i)
          .sort((a, b) => scores[b] - scores[a] || a - b);
        const position = {};
        order.forEach((docIndex, p) => { position[docIndex] = p + 1; });
        const ideal = ideals[qi];
        const qw = weighting === 'raw' ? 1 : queryBase / pairs.length;
        denom += weighting === 'raw' ? pairs.length : queryBase;
        for (const [i, j] of pairs) {
          let weight = 1;
          if (objective === 'lambdarank') {
            weight = TOY.lambdaScale * deltaNdcgSwap(
              query.docs[i].rel, query.docs[j].rel, position[i], position[j], ideal, 10,
            );
          }
          // d/dgap of log(1 + exp(-gap)) is -sigmoid(-gap).
          const coeff = -qw * weight * sigmoid(-(scores[i] - scores[j]));
          for (let t = 0; t < FEATURES.length; t += 1) {
            grad[t] += coeff * (query.docs[i].x[t] - query.docs[j].x[t]);
          }
        }
      }
    });
    for (let j = 0; j < FEATURES.length; j += 1) {
      w[j] -= learningRate * (grad[j] / denom + l2 * w[j]);
    }
  }
  return w;
}

// --- Position-biased clicks ---------------------------------------------

export const examination = (position) => position ** -0.8; // 1-based
export const loggingScore = (doc) => 1.4 * doc.x[3] + 0.8 * doc.x[4] + 0.4 * doc.x[0];

export function loggingRanking(query) {
  return query.docs
    .map((doc) => ({ ...doc, loggingScore: loggingScore(doc) }))
    .sort((a, b) => b.loggingScore - a.loggingScore || a.id - b.id);
}

// Exact first two moments of the click estimators for one document with
// attractiveness a shown at a position with propensity theta, per session.
export function estimatorMoments(attractiveness, position, clip = TOY.ipsClip) {
  const theta = examination(position);
  const clickProb = theta * attractiveness;
  const variance = (scale) => scale ** 2 * clickProb * (1 - clickProb);
  return {
    theta,
    naiveMean: clickProb,
    ipsMean: attractiveness,
    ipsSd: Math.sqrt(variance(1 / theta)),
    clippedMean: clickProb * Math.min(1 / theta, clip),
    clippedSd: Math.sqrt(variance(Math.min(1 / theta, clip))),
  };
}

export function simulateClicks(queries) {
  const rng = createRandom(TOY.clickSeed);
  return queries.map((query) => {
    const ranked = loggingRanking(query);
    const position = {};
    ranked.forEach((doc, p) => { position[doc.id] = p + 1; });
    return query.docs.map((doc) => {
      const theta = examination(position[doc.id]);
      let clicks = 0;
      for (let s = 0; s < TOY.clickSessions; s += 1) {
        if (rng.next() < theta * TOY.attractiveness[doc.rel]) clicks += 1;
      }
      const rate = clicks / TOY.clickSessions;
      return { x: doc.x, rel: doc.rel, position: position[doc.id], theta, rate };
    });
  });
}

export function clickTarget(row, mode) {
  return mode === 'ips' ? row.rate / row.theta
    : mode === 'clipped' ? row.rate * Math.min(1 / row.theta, TOY.ipsClip)
      : mode === 'oracle' ? TOY.attractiveness[row.rel]
        : row.rate;
}

export function trainClickModel(queries, mode, simulated = simulateClicks(queries)) {
  // Exact ridge solution of mean squared error + 0.01 ||w||^2 via the
  // 5x5 normal equations, solved by Gaussian elimination.
  const data = simulated;
  const dim = FEATURES.length;
  const a = Array.from({ length: dim }, () => Array(dim).fill(0));
  const b = Array(dim).fill(0);
  let n = 0;
  for (const rows of data) {
    for (const row of rows) {
      n += 1;
      for (let i = 0; i < dim; i += 1) {
        b[i] += row.x[i] * clickTarget(row, mode);
        for (let j = 0; j < dim; j += 1) a[i][j] += row.x[i] * row.x[j];
      }
    }
  }
  for (let i = 0; i < dim; i += 1) {
    b[i] /= n;
    for (let j = 0; j < dim; j += 1) a[i][j] /= n;
    a[i][i] += 0.01;
  }
  for (let col = 0; col < dim; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < dim; r += 1) {
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    }
    [a[col], a[pivot]] = [a[pivot], a[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];
    for (let r = col + 1; r < dim; r += 1) {
      const factor = a[r][col] / a[col][col];
      for (let c = col; c < dim; c += 1) a[r][c] -= factor * a[col][c];
      b[r] -= factor * b[col];
    }
  }
  const w = Array(dim).fill(0);
  for (let i = dim - 1; i >= 0; i -= 1) {
    let sum = b[i];
    for (let j = i + 1; j < dim; j += 1) sum -= a[i][j] * w[j];
    w[i] = sum / a[i][i];
  }
  return w;
}

let cachedLab = null;

export function buildLtrLab() {
  if (cachedLab) return cachedLab;
  const train = generateQueries(TOY.trainQueries, TOY.seed);
  const test = generateQueries(TOY.testQueries, TOY.heldOutSeed);

  const objectives = {};
  for (const objective of ['pointwise', 'pairwise', 'lambdarank']) {
    const w = trainRanker(train, objective);
    objectives[objective] = { w, test: evaluate(w, test), train: evaluate(w, train) };
  }

  const weighting = { query: objectives.lambdarank };
  for (const mode of ['raw', 'traffic']) {
    const w = trainRanker(train, 'lambdarank', { weighting: mode });
    weighting[mode] = { w, test: evaluate(w, test) };
  }
  const trafficPointwiseW = trainRanker(train, 'pointwise', { weighting: 'traffic' });

  const clicks = {};
  const simulated = simulateClicks(train);
  for (const mode of ['naive', 'ips', 'clipped', 'oracle']) {
    const w = trainClickModel(train, mode, simulated);
    clicks[mode] = { w, test: evaluate(w, test) };
  }

  // Hero: the first held-out news query with at least two grade-3 and two
  // grade-0 documents, chosen by that rule alone, not by outcome.
  const hero = test.find((q) => q.news
    && q.docs.filter((d) => d.rel === 3).length >= 2
    && q.docs.filter((d) => d.rel === 0).length >= 2);
  const heroLists = {};
  for (const objective of ['pointwise', 'pairwise', 'lambdarank']) {
    const ranked = rankedDocs(objectives[objective].w, hero);
    heroLists[objective] = {
      ranked,
      ndcg5: ndcgOfRanking(ranked.map((d) => d.rel), 5),
      ndcg10: ndcgOfRanking(ranked.map((d) => d.rel), 10),
    };
  }
  heroLists.ideal = {
    ranked: [...hero.docs].sort((a, b) => b.rel - a.rel || b.utility - a.utility),
    ndcg5: 1,
    ndcg10: 1,
  };
  heroLists.logging = {
    ranked: loggingRanking(hero),
    ndcg5: ndcgOfRanking(loggingRanking(hero).map((d) => d.rel), 5),
  };
  heroLists.clickNaive = {
    ranked: rankedDocs(clicks.naive.w, hero),
    ndcg5: ndcgOfRanking(rankedDocs(clicks.naive.w, hero).map((d) => d.rel), 5),
  };
  heroLists.clickIps = {
    ranked: rankedDocs(clicks.ips.w, hero),
    ndcg5: ndcgOfRanking(rankedDocs(clicks.ips.w, hero).map((d) => d.rel), 5),
  };

  const gradeCounts = [0, 1, 2, 3].map(
    (rel) => train.flatMap((q) => q.docs).filter((d) => d.rel === rel).length,
  );
  const pairCounts = train.map((q) => q.docs.reduce(
    (sum, d) => sum + q.docs.filter((o) => d.rel > o.rel).length, 0,
  ));

  cachedLab = {
    train,
    test,
    objectives,
    weighting,
    trafficPointwise: { w: trafficPointwiseW, test: evaluate(trafficPointwiseW, test) },
    clicks,
    hero,
    heroLists,
    gradeCounts,
    meanPairsPerQuery: pairCounts.reduce((a, b) => a + b, 0) / pairCounts.length,
    newsShareTrain: train.filter((q) => q.news).length / train.length,
  };
  return cachedLab;
}
