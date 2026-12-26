import {
  BOOSTING_CONFIG,
  FEATURES,
  FOREST_CONFIG,
  FOREST_DIVERSITY_DEMO,
  POINTS,
  TREE_CONFIG,
} from './treeEnsemblesConstants.js';

export { POINTS } from './treeEnsemblesConstants.js';

export function giniImpurity(rows) {
  assertRows(rows);
  if (rows.length === 0) return 0;
  const positiveRate = rows.reduce((sum, row) => sum + row.label, 0) / rows.length;
  return 1 - positiveRate ** 2 - (1 - positiveRate) ** 2;
}

export function fitDecisionTree(rows = POINTS, maxDepth = TREE_CONFIG.defaultDepth, options = {}) {
  assertRows(rows, true);
  assertPositiveInteger(maxDepth, 'maxDepth');
  const featureSubsetSize = options.featureSubsetSize ?? FEATURES.length;
  assertFeatureSubsetSize(featureSubsetSize);
  const seed = options.seed ?? FOREST_CONFIG.seed;
  if (!Number.isInteger(seed)) throw new TypeError('seed must be an integer');
  return buildTree(rows, maxDepth, 0, seed >>> 0, 1, featureSubsetSize);
}

export function predictTree(point, tree) {
  assertPoint(point);
  if (!tree || typeof tree !== 'object') throw new TypeError('tree must be a fitted tree');
  let node = tree;
  while (node.feature) {
    node = point[node.feature] < node.threshold ? node.left : node.right;
  }
  return node.prediction;
}

export function treeAccuracy(tree, rows = POINTS) {
  assertRows(rows, true);
  return rows.filter((row) => predictTree(row, tree) === row.label).length / rows.length;
}

export function treeSplitSegments(tree, bounds = { minX: 0, maxX: 1, minY: 0, maxY: 1 }) {
  if (!tree || typeof tree !== 'object') throw new TypeError('tree must be a fitted tree');
  const segments = [];
  collectSegments(tree, bounds, segments);
  return segments;
}

export function buildRandomForest(treeCount, maxDepth = TREE_CONFIG.defaultDepth, options = {}) {
  assertPositiveInteger(treeCount, 'treeCount');
  if (treeCount > FOREST_CONFIG.maxTrees) {
    throw new RangeError(`treeCount cannot exceed ${FOREST_CONFIG.maxTrees}`);
  }
  assertPositiveInteger(maxDepth, 'maxDepth');
  const rows = options.rows ?? POINTS;
  assertRows(rows, true);
  const seed = options.seed ?? FOREST_CONFIG.seed;
  const featureSubsetSize = options.featureSubsetSize ?? FOREST_CONFIG.featureSubsetSize;
  assertFeatureSubsetSize(featureSubsetSize);

  const trees = Array.from({ length: treeCount }, (_, index) => {
    const treeSeed = mixSeed(seed, index + 1);
    const sample = bootstrapSample(rows, treeSeed);
    const tree = fitDecisionTree(sample.rows, maxDepth, {
      featureSubsetSize,
      seed: mixSeed(treeSeed, 97),
    });
    return {
      tree,
      sampleIds: sample.rows.map((row) => row.id),
      sampleIdSet: new Set(sample.rows.map((row) => row.id)),
      oobIds: rows.filter((row) => !sample.indexSet.has(row.id)).map((row) => row.id),
    };
  });

  return { trees, treeCount, maxDepth, featureSubsetSize, seed };
}

export function forestPrediction(point, forest) {
  assertPoint(point);
  if (!forest?.trees?.length) throw new TypeError('forest must contain fitted trees');
  const votes = forest.trees.map(({ tree }) => predictTree(point, tree));
  const positiveVotes = votes.reduce((sum, vote) => sum + vote, 0);
  return {
    votes,
    positiveVotes,
    positiveVoteShare: positiveVotes / votes.length,
    label: positiveVotes * 2 >= votes.length ? 1 : 0,
  };
}

export function outOfBagReport(forest, rows = POINTS) {
  assertRows(rows, true);
  if (!forest?.trees?.length) throw new TypeError('forest must contain fitted trees');

  const rowReports = rows.map((row) => {
    const eligibleTrees = forest.trees.filter(({ oobIds }) => oobIds.includes(row.id));
    if (eligibleTrees.length === 0) return { id: row.id, eligibleTrees: 0, prediction: null, correct: null };
    const votes = eligibleTrees.map(({ tree }) => predictTree(row, tree));
    const positiveVotes = votes.reduce((sum, vote) => sum + vote, 0);
    const prediction = positiveVotes * 2 >= votes.length ? 1 : 0;
    return {
      id: row.id,
      eligibleTrees: eligibleTrees.length,
      prediction,
      correct: prediction === row.label,
    };
  });
  const scored = rowReports.filter((row) => row.prediction !== null);
  return {
    coverage: scored.length / rows.length,
    accuracy: scored.length ? scored.filter((row) => row.correct).length / scored.length : null,
    rowReports,
  };
}

export function forestDiversityDiagnostics(forest, rows = POINTS) {
  assertRows(rows, true);
  if (!forest?.trees?.length) throw new TypeError('forest must contain fitted trees');
  const fingerprints = new Set(forest.trees.map(({ sampleIds }) => sampleIds.join('|')));
  if (forest.trees.length < 2) return { uniqueBootstrapSamples: fingerprints.size, pairwiseDisagreement: 0 };

  let pairCount = 0;
  let disagreementTotal = 0;
  for (let left = 0; left < forest.trees.length; left += 1) {
    for (let right = left + 1; right < forest.trees.length; right += 1) {
      let disagreements = 0;
      for (const row of rows) {
        if (predictTree(row, forest.trees[left].tree) !== predictTree(row, forest.trees[right].tree)) disagreements += 1;
      }
      disagreementTotal += disagreements / rows.length;
      pairCount += 1;
    }
  }

  return {
    uniqueBootstrapSamples: fingerprints.size,
    pairwiseDisagreement: disagreementTotal / pairCount,
  };
}

export function fitLogisticBoosting(rounds = BOOSTING_CONFIG.defaultRounds, learningRate = BOOSTING_CONFIG.defaultLearningRate, rows = POINTS) {
  assertRows(rows, true);
  assertPositiveInteger(rounds, 'rounds');
  if (rounds > BOOSTING_CONFIG.maxRounds) throw new RangeError(`rounds cannot exceed ${BOOSTING_CONFIG.maxRounds}`);
  assertLearningRate(learningRate);

  const baseRate = rows.reduce((sum, row) => sum + row.label, 0) / rows.length;
  if (baseRate <= 0 || baseRate >= 1) throw new RangeError('boosting requires both classes');
  const baseScore = logit(baseRate);
  const scores = rows.map(() => baseScore);
  const steps = [];

  for (let round = 0; round < rounds; round += 1) {
    const residuals = rows.map((row, index) => row.label - sigmoid(scores[index]));
    const stump = fitRegressionStump(rows, residuals);
    rows.forEach((row, index) => {
      scores[index] += learningRate * regressionStumpValue(row, stump);
    });
    steps.push({ round: round + 1, ...stump, trainLogLoss: binaryLogLoss(rows, scores) });
  }

  return { baseScore, learningRate, steps };
}

export function predictBoosting(point, model) {
  assertPoint(point);
  if (!model || !Array.isArray(model.steps) || !Number.isFinite(model.baseScore)) throw new TypeError('model must be a fitted boosting model');
  let score = model.baseScore;
  const steps = model.steps.map((step) => {
    const rawContribution = regressionStumpValue(point, step);
    const delta = model.learningRate * rawContribution;
    score += delta;
    return { ...step, rawContribution, delta, score };
  });
  return { score, probability: sigmoid(score), steps };
}

export function ensembleVarianceRatio(treeCount, correlation) {
  assertPositiveInteger(treeCount, 'treeCount');
  assertCorrelation(correlation);
  return correlation + ((1 - correlation) / treeCount);
}

export function effectiveIndependentTreeCount(treeCount, correlation) {
  return 1 / ensembleVarianceRatio(treeCount, correlation);
}

export function forestDiversitySeries(correlation, maxTrees = FOREST_DIVERSITY_DEMO.maxTrees) {
  assertCorrelation(correlation);
  assertPositiveInteger(maxTrees, 'maxTrees');
  return Array.from({ length: maxTrees }, (_, index) => {
    const treeCount = index + 1;
    return {
      treeCount,
      varianceRatio: ensembleVarianceRatio(treeCount, correlation),
      independentVarianceRatio: ensembleVarianceRatio(treeCount, 0),
    };
  });
}

export function toScreen(point) {
  assertPoint(point);
  return [32 + point.x * 296, 328 - point.y * 296];
}

// --- Audit plate: where greedy trees mislead (seeded, known truth) ---

export function xorGreedyReport(perQuadrant = 25) {
  assertPositiveInteger(perQuadrant, 'perQuadrant');
  const rows = [];
  for (const a of [0, 1]) for (const b of [0, 1]) {
    for (let i = 0; i < perQuadrant; i += 1) rows.push({ x: a, z: b, y: a ^ b });
  }
  const rootGain = Math.max(bestAuditGain(rows, 'x'), bestAuditGain(rows, 'z'));
  // A greedy learner that requires positive gain stops at the root: 50%.
  // Forcing two levels (split x, then z in each half) is exact.
  const forced = fitAuditTree(rows, ['x', 'z'], 2, 1, null, true);
  const forcedAccuracy = rows.filter((row) => predictAuditTree(forced, row) === row.y).length / rows.length;
  return { rootGain, greedyAccuracy: 0.5, forcedAccuracy, parentGini: auditGini(rows) };
}

export function spuriousSplitReport({ n = 100, reps = 120, seed = 1000 } = {}) {
  assertPositiveInteger(n, 'n'); assertPositiveInteger(reps, 'reps');
  let continuous = 0; let binary = 0; let categorical = 0;
  for (let rep = 0; rep < reps; rep += 1) {
    const rand = auditStream(seed + rep);
    const rows = Array.from({ length: n }, () => ({
      y: rand() < 0.5 ? 1 : 0, c: rand(), b: rand() < 0.5 ? 1 : 0, k: Math.floor(rand() * 10),
    }));
    continuous += bestAuditGain(rows, 'c');
    binary += bestAuditGain(rows, 'b');
    let bestCat = 0;
    for (let k = 0; k < 10; k += 1) {
      const left = rows.filter((row) => row.k === k);
      const right = rows.filter((row) => row.k !== k);
      if (!left.length || !right.length) continue;
      const gain = auditGini(rows) - (left.length * auditGini(left) + right.length * auditGini(right)) / n;
      if (gain > bestCat) bestCat = gain;
    }
    categorical += bestCat;
  }
  // Exact gain of a true weak binary feature: P(y=1) 0.6 vs 0.4, balanced.
  const trueWeakGain = 0.5 - 2 * 0.6 * 0.4;
  return {
    n, reps,
    noiseContinuousGain: continuous / reps,
    noiseBinaryGain: binary / reps,
    noiseCategoricalGain: categorical / reps,
    trueWeakGain,
  };
}

export function rootInstabilityReport({ n = 60, reps = 120, seed = 5000 } = {}) {
  assertPositiveInteger(n, 'n'); assertPositiveInteger(reps, 'reps');
  let rootX = 0;
  for (let rep = 0; rep < reps; rep += 1) {
    const rand = auditStream(seed + rep);
    const rows = Array.from({ length: n }, () => {
      const x = rand(); const z = rand();
      let y = x + z > 1 ? 1 : 0;
      if (rand() < 0.1) y ^= 1;
      return { x, z, y };
    });
    if (bestAuditGain(rows, 'x') >= bestAuditGain(rows, 'z')) rootX += 1;
  }
  return { n, reps, rootXShare: rootX / reps };
}

export function pruningReport({ reps = 60, seed = 9000 } = {}) {
  assertPositiveInteger(reps, 'reps');
  const generate = (rand, count) => Array.from({ length: count }, () => {
    const x1 = rand(); const x2 = rand(); const x3 = rand();
    return { x1, x2, x3, y: rand() < (x1 < 0.5 ? 0.25 : 0.75) ? 1 : 0 };
  });
  let fullError = 0; let prunedError = 0; let fullLeaves = 0; let prunedLeaves = 0;
  for (let rep = 0; rep < reps; rep += 1) {
    const rand = auditStream(seed + rep);
    const train = generate(rand, 200);
    const validation = generate(rand, 500);
    const test = generate(rand, 4000);
    const tree = fitAuditTree(train, ['x1', 'x2', 'x3'], 8, 1, null);
    const sequence = pruneSequence(tree);
    let chosen = sequence[0]; let bestValidation = Infinity;
    for (const candidate of sequence) {
      const error = auditErrorRate(candidate, validation);
      if (error < bestValidation) { bestValidation = error; chosen = candidate; }
    }
    fullError += auditErrorRate(tree, test);
    prunedError += auditErrorRate(chosen, test);
    fullLeaves += auditLeaves(tree);
    prunedLeaves += auditLeaves(chosen);
  }
  return {
    reps,
    fullError: fullError / reps,
    prunedError: prunedError / reps,
    fullLeaves: fullLeaves / reps,
    prunedLeaves: prunedLeaves / reps,
    bayesError: 0.25,
  };
}

export function importanceBiasReport({ reps = 60, seed = 3000 } = {}) {
  assertPositiveInteger(reps, 'reps');
  const shares = { trueBinary: 0, noiseContinuous: 0, noiseBinary: 0 };
  for (let rep = 0; rep < reps; rep += 1) {
    const rand = auditStream(seed + rep);
    const rows = Array.from({ length: 200 }, () => {
      const b = rand() < 0.5 ? 1 : 0;
      return { b, c: rand(), nb: rand() < 0.5 ? 1 : 0, y: rand() < (b ? 0.6 : 0.4) ? 1 : 0 };
    });
    const mdi = {};
    fitAuditTree(rows, ['b', 'c', 'nb'], 4, 5, mdi);
    const total = Object.values(mdi).reduce((sum, value) => sum + value, 0) || 1;
    shares.trueBinary += (mdi.b ?? 0) / total;
    shares.noiseContinuous += (mdi.c ?? 0) / total;
    shares.noiseBinary += (mdi.nb ?? 0) / total;
  }
  return {
    reps,
    trueBinaryShare: shares.trueBinary / reps,
    noiseContinuousShare: shares.noiseContinuous / reps,
    noiseBinaryShare: shares.noiseBinary / reps,
  };
}

export function leafProbabilityReport({ positives = 5, leafSize = 5, trueRate = 0.8 } = {}) {
  assertPositiveInteger(leafSize, 'leafSize');
  if (!Number.isInteger(positives) || positives < 0 || positives > leafSize) {
    throw new RangeError('positives must be an integer within the leaf');
  }
  if (!(trueRate > 0 && trueRate < 1)) throw new RangeError('trueRate must be between 0 and 1');
  const raw = positives / leafSize;
  const smoothed = (positives + 1) / (leafSize + 2);
  const expectedLogLoss = (q) => (q <= 0 || q >= 1)
    ? Infinity
    : -(trueRate * Math.log(q) + (1 - trueRate) * Math.log(1 - q));
  return {
    raw,
    smoothed,
    rawExpectedLogLoss: expectedLogLoss(raw),
    smoothedExpectedLogLoss: expectedLogLoss(smoothed),
    truthExpectedLogLoss: expectedLogLoss(trueRate),
  };
}

export function extrapolationReport() {
  // Regression tree on y = x for x in [0, 1]; beyond the range it is flat.
  const rows = Array.from({ length: 101 }, (_, i) => ({ x: i / 100, y: i / 100 }));
  const tree = fitAuditRegressionTree(rows, 3, 5);
  const atEdge = predictAuditTree(tree, { x: 1 });
  const beyond = predictAuditTree(tree, { x: 2 });
  return { atEdge, beyond, truthBeyond: 2, flat: atEdge === beyond };
}

function auditStream(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function auditGini(rows) {
  if (!rows.length) return 0;
  const p = rows.reduce((sum, row) => sum + row.y, 0) / rows.length;
  return 2 * p * (1 - p);
}

function bestAuditGain(rows, feature) {
  const values = [...new Set(rows.map((row) => row[feature]))].sort((a, b) => a - b);
  let best = 0;
  for (let i = 1; i < values.length; i += 1) {
    const threshold = (values[i - 1] + values[i]) / 2;
    const left = rows.filter((row) => row[feature] < threshold);
    const right = rows.filter((row) => row[feature] >= threshold);
    const gain = auditGini(rows) - (left.length * auditGini(left) + right.length * auditGini(right)) / rows.length;
    if (gain > best) best = gain;
  }
  return best;
}

function fitAuditTree(rows, features, depth, minLeaf, mdi, forceSplit = false) {
  const p = rows.reduce((sum, row) => sum + row.y, 0) / rows.length;
  const node = { p, n: rows.length, pred: p >= 0.5 ? 1 : 0 };
  if (depth === 0 || rows.length <= minLeaf || auditGini(rows) === 0) return node;
  let best = null;
  for (const feature of features) {
    const values = [...new Set(rows.map((row) => row[feature]))].sort((a, b) => a - b);
    for (let i = 1; i < values.length; i += 1) {
      const threshold = (values[i - 1] + values[i]) / 2;
      const left = rows.filter((row) => row[feature] < threshold);
      const right = rows.filter((row) => row[feature] >= threshold);
      if (left.length < minLeaf || right.length < minLeaf) continue;
      const gain = auditGini(rows) - (left.length * auditGini(left) + right.length * auditGini(right)) / rows.length;
      if (!best || gain > best.gain) best = { feature, threshold, gain, left, right };
    }
  }
  if (!best || (best.gain <= 0 && !forceSplit)) return node;
  if (mdi) mdi[best.feature] = (mdi[best.feature] ?? 0) + (best.gain * rows.length) / 200;
  return {
    ...node,
    feature: best.feature,
    threshold: best.threshold,
    gain: best.gain,
    left: fitAuditTree(best.left, features, depth - 1, minLeaf, mdi, forceSplit),
    right: fitAuditTree(best.right, features, depth - 1, minLeaf, mdi, forceSplit),
  };
}

function fitAuditRegressionTree(rows, depth, minLeaf) {
  const mean = rows.reduce((sum, row) => sum + row.y, 0) / rows.length;
  const node = { pred: mean, n: rows.length };
  if (depth === 0 || rows.length <= minLeaf) return node;
  let best = null;
  const values = [...new Set(rows.map((row) => row.x))].sort((a, b) => a - b);
  for (let i = 1; i < values.length; i += 1) {
    const threshold = (values[i - 1] + values[i]) / 2;
    const left = rows.filter((row) => row.x < threshold);
    const right = rows.filter((row) => row.x >= threshold);
    if (left.length < minLeaf || right.length < minLeaf) continue;
    const sse = [left, right].reduce((sum, part) => {
      const partMean = part.reduce((acc, row) => acc + row.y, 0) / part.length;
      return sum + part.reduce((acc, row) => acc + (row.y - partMean) ** 2, 0);
    }, 0);
    if (!best || sse < best.sse) best = { threshold, sse, left, right };
  }
  if (!best) return node;
  return {
    ...node,
    feature: 'x',
    threshold: best.threshold,
    left: fitAuditRegressionTree(best.left, depth - 1, minLeaf),
    right: fitAuditRegressionTree(best.right, depth - 1, minLeaf),
  };
}

function predictAuditTree(node, row) {
  return node.feature
    ? predictAuditTree(row[node.feature] < node.threshold ? node.left : node.right, row)
    : node.pred;
}

function auditLeaves(node) {
  return node.feature ? auditLeaves(node.left) + auditLeaves(node.right) : 1;
}

function auditErrorRate(node, rows) {
  return rows.filter((row) => predictAuditTree(node, row) !== row.y).length / rows.length;
}

function auditTrainErrors(node) {
  if (!node.feature) return Math.min(node.p, 1 - node.p) * node.n;
  return auditTrainErrors(node.left) + auditTrainErrors(node.right);
}

function cloneAuditTree(node) {
  return JSON.parse(JSON.stringify(node));
}

function pruneSequence(tree) {
  const sequence = [cloneAuditTree(tree)];
  const current = cloneAuditTree(tree);
  while (current.feature) {
    let weakest = null;
    const visit = (node) => {
      if (!node.feature) return;
      const leafErrors = Math.min(node.p, 1 - node.p) * node.n;
      const g = (leafErrors - auditTrainErrors(node)) / (auditLeaves(node) - 1);
      if (!weakest || g < weakest.g) weakest = { node, g };
      visit(node.left); visit(node.right);
    };
    visit(current);
    const target = weakest.node;
    delete target.feature; delete target.threshold; delete target.gain;
    delete target.left; delete target.right;
    sequence.push(cloneAuditTree(current));
  }
  return sequence;
}

function buildTree(rows, maxDepth, depth, seed, nodeId, featureSubsetSize) {
  const positiveCount = rows.reduce((sum, row) => sum + row.label, 0);
  const prediction = positiveCount * 2 >= rows.length ? 1 : 0;
  const node = { prediction, count: rows.length, positiveCount, depth };
  if (depth >= maxDepth || rows.length <= TREE_CONFIG.minLeafSize || giniImpurity(rows) === 0) return node;

  const featureSubset = chooseFeatureSubset(seed, nodeId, featureSubsetSize);
  const split = bestClassificationSplit(rows, featureSubset);
  if (!split || split.gain <= 0) return node;

  const leftRows = rows.filter((row) => row[split.feature] < split.threshold);
  const rightRows = rows.filter((row) => row[split.feature] >= split.threshold);
  return {
    ...node,
    feature: split.feature,
    threshold: split.threshold,
    gain: split.gain,
    left: buildTree(leftRows, maxDepth, depth + 1, seed, nodeId * 2, featureSubsetSize),
    right: buildTree(rightRows, maxDepth, depth + 1, seed, nodeId * 2 + 1, featureSubsetSize),
  };
}

function bestClassificationSplit(rows, features) {
  const parentImpurity = giniImpurity(rows);
  let best = null;
  for (const feature of features) {
    for (const threshold of candidateThresholds(rows, feature)) {
      const left = rows.filter((row) => row[feature] < threshold);
      const right = rows.filter((row) => row[feature] >= threshold);
      if (left.length === 0 || right.length === 0) continue;
      const weightedImpurity = (left.length * giniImpurity(left) + right.length * giniImpurity(right)) / rows.length;
      const candidate = { feature, threshold, gain: parentImpurity - weightedImpurity };
      if (isBetterClassificationSplit(candidate, best)) best = candidate;
    }
  }
  return best;
}

function isBetterClassificationSplit(candidate, best) {
  if (!best) return true;
  if (candidate.gain > best.gain + 1e-12) return true;
  if (Math.abs(candidate.gain - best.gain) > 1e-12) return false;
  if (candidate.feature !== best.feature) return candidate.feature < best.feature;
  return candidate.threshold < best.threshold;
}

function candidateThresholds(rows, feature) {
  const values = [...new Set(rows.map((row) => row[feature]))].sort((a, b) => a - b);
  return values.slice(1).map((value, index) => (values[index] + value) / 2);
}

function chooseFeatureSubset(seed, nodeId, featureSubsetSize) {
  if (featureSubsetSize === FEATURES.length) return [...FEATURES];
  const start = Math.floor(pseudoRandom(mixSeed(seed, nodeId)) * FEATURES.length);
  return Array.from({ length: featureSubsetSize }, (_, offset) => FEATURES[(start + offset) % FEATURES.length]);
}

function bootstrapSample(rows, seed) {
  const sampledRows = [];
  const indexSet = new Set();
  for (let index = 0; index < rows.length; index += 1) {
    const rowIndex = Math.floor(pseudoRandom(mixSeed(seed, index + 1)) * rows.length);
    sampledRows.push(rows[rowIndex]);
    indexSet.add(rows[rowIndex].id);
  }
  return { rows: sampledRows, indexSet };
}

function fitRegressionStump(rows, targets) {
  let best = null;
  for (const feature of FEATURES) {
    for (const threshold of candidateThresholds(rows, feature)) {
      const leftIndices = [];
      const rightIndices = [];
      rows.forEach((row, index) => {
        (row[feature] < threshold ? leftIndices : rightIndices).push(index);
      });
      if (leftIndices.length === 0 || rightIndices.length === 0) continue;
      const leftValue = average(leftIndices.map((index) => targets[index]));
      const rightValue = average(rightIndices.map((index) => targets[index]));
      const squaredError = targets.reduce((sum, target, index) => {
        const prediction = rows[index][feature] < threshold ? leftValue : rightValue;
        return sum + (target - prediction) ** 2;
      }, 0);
      const candidate = { feature, threshold, leftValue, rightValue, squaredError };
      if (isBetterRegressionSplit(candidate, best)) best = candidate;
    }
  }
  if (!best) throw new Error('could not fit regression stump');
  return best;
}

function isBetterRegressionSplit(candidate, best) {
  if (!best) return true;
  if (candidate.squaredError < best.squaredError - 1e-12) return true;
  if (Math.abs(candidate.squaredError - best.squaredError) > 1e-12) return false;
  if (candidate.feature !== best.feature) return candidate.feature < best.feature;
  return candidate.threshold < best.threshold;
}

function regressionStumpValue(point, stump) {
  return point[stump.feature] < stump.threshold ? stump.leftValue : stump.rightValue;
}

function binaryLogLoss(rows, scores) {
  return rows.reduce((sum, row, index) => {
    const probability = clampProbability(sigmoid(scores[index]));
    return sum - row.label * Math.log(probability) - (1 - row.label) * Math.log(1 - probability);
  }, 0) / rows.length;
}

function collectSegments(node, bounds, segments) {
  if (!node.feature) return;
  segments.push({ feature: node.feature, threshold: node.threshold, bounds, depth: node.depth });
  if (node.feature === 'x') {
    collectSegments(node.left, { ...bounds, maxX: node.threshold }, segments);
    collectSegments(node.right, { ...bounds, minX: node.threshold }, segments);
  } else {
    collectSegments(node.left, { ...bounds, maxY: node.threshold }, segments);
    collectSegments(node.right, { ...bounds, minY: node.threshold }, segments);
  }
}

function assertRows(rows, requireBothClasses = false) {
  if (!Array.isArray(rows) || rows.length === 0) throw new TypeError('rows must be a non-empty array');
  const labels = new Set();
  for (const row of rows) {
    assertPoint(row);
    if (row.label !== 0 && row.label !== 1) throw new TypeError('row labels must be zero or one');
    labels.add(row.label);
  }
  if (requireBothClasses && labels.size < 2) throw new RangeError('rows must contain both classes');
}

function assertPoint(point) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new TypeError('point must have finite x and y coordinates');
}

function assertFeatureSubsetSize(value) {
  if (!Number.isInteger(value) || value < 1 || value > FEATURES.length) throw new RangeError(`featureSubsetSize must be from 1 to ${FEATURES.length}`);
}

function assertPositiveInteger(value, name) {
  if (!Number.isInteger(value) || value < 1) throw new RangeError(`${name} must be a positive integer`);
}

function assertCorrelation(value) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError('correlation must be between 0 and 1');
}

function assertLearningRate(value) {
  if (!Number.isFinite(value) || value < BOOSTING_CONFIG.minLearningRate || value > BOOSTING_CONFIG.maxLearningRate) {
    throw new RangeError(`learningRate must be from ${BOOSTING_CONFIG.minLearningRate} to ${BOOSTING_CONFIG.maxLearningRate}`);
  }
}

function mixSeed(seed, salt) {
  let value = (seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d) >>> 0;
  value ^= value >>> 15;
  value = Math.imul(value, 0x846ca68b) >>> 0;
  value ^= value >>> 16;
  return value >>> 0;
}

function pseudoRandom(seed) {
  return mixSeed(seed, 0x85ebca6b) / 4294967296;
}

function sigmoid(value) {
  return 1 / (1 + Math.exp(-value));
}

function logit(probability) {
  const p = clampProbability(probability);
  return Math.log(p / (1 - p));
}

function clampProbability(value) {
  return Math.min(1 - BOOSTING_CONFIG.probabilityEpsilon, Math.max(BOOSTING_CONFIG.probabilityEpsilon, value));
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
