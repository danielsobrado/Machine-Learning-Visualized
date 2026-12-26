import {
  CROSS_VALIDATION_ROWS,
  CV_LIMITS,
  NESTED_SELECTION_EXPERIMENT,
  REPEATED_CV_EXPERIMENT,
  SPLIT_STRATEGIES,
} from './crossValidationConstants.js';

const EPSILON = 1e-12;

export function buildFolds(k, strategy, rows = CROSS_VALIDATION_ROWS, seed = 0) {
  validateK(k);
  validateStrategy(strategy);
  validateRows(rows, k);
  if (!Number.isInteger(seed)) throw new TypeError('seed must be an integer');

  if (strategy === 'grouped' || strategy === 'groupedTime') validateGroupCapacity(rows, k);
  if (strategy === 'time') return expandingTimeFolds(rows, k);
  if (strategy === 'groupedTime') return groupedTimeFolds(rows, k);

  const assigned = assignSymmetricFolds(rows, k, strategy, seed);
  return Array.from({ length: k }, (_, fold) => ({
    id: fold,
    train: assigned.filter((row) => row.fold !== fold),
    validation: assigned.filter((row) => row.fold === fold),
  }));
}

export function auditFold(fold, preprocessingInsideFold = true) {
  validateFold(fold);
  if (typeof preprocessingInsideFold !== 'boolean') {
    throw new TypeError('preprocessingInsideFold must be a boolean');
  }

  const trainUsers = new Set(fold.train.map((row) => row.user));
  const entityOverlap = [...new Set(fold.validation.filter((row) => trainUsers.has(row.user)).map((row) => row.user))];
  const maxTrainTime = fold.train.length ? Math.max(...fold.train.map((row) => row.time)) : null;
  const minValidationTime = fold.validation.length ? Math.min(...fold.validation.map((row) => row.time)) : null;
  const chronological = maxTrainTime === null || minValidationTime === null || maxTrainTime < minValidationTime;
  const preprocessing = preprocessingInfluence(fold);

  return {
    entityOverlap,
    chronological,
    preprocessingContained: preprocessingInsideFold,
    preprocessing,
    clean: entityOverlap.length === 0 && preprocessingInsideFold,
  };
}

export function evaluateFold(fold, preprocessingInsideFold = true) {
  const audit = auditFold(fold, preprocessingInsideFold);
  // A real, if tiny, model: choose the difficulty threshold that maximises
  // training accuracy, then score it on the validation rows. Standardising
  // difficulty is monotone, so where the scaler was fitted cannot change
  // these predictions; the audit above still reports the leaked statistics.
  const threshold = fitThreshold(fold.train);
  const score = fold.validation.length
    ? fold.validation.filter((row) => (row.difficulty >= threshold ? 1 : 0) === row.target).length
      / fold.validation.length
    : 0;

  return { ...fold, audit, score, threshold };
}

function fitThreshold(train) {
  if (!train.length) return Infinity;
  const sorted = [...new Set(train.map((row) => row.difficulty))].sort((a, b) => a - b);
  const candidates = [sorted[0] - EPSILON];
  for (let i = 0; i + 1 < sorted.length; i += 1) candidates.push((sorted[i] + sorted[i + 1]) / 2);
  candidates.push(sorted[sorted.length - 1] + EPSILON);
  let best = candidates[0];
  let bestAccuracy = -1;
  for (const threshold of candidates) {
    const accuracy = train.filter((row) => (row.difficulty >= threshold ? 1 : 0) === row.target).length / train.length;
    if (accuracy > bestAccuracy) { bestAccuracy = accuracy; best = threshold; }
  }
  return best;
}

export function summarizeFolds(folds, preprocessingInsideFold = true) {
  if (!Array.isArray(folds) || folds.length === 0) throw new RangeError('folds must be a non-empty array');
  const evaluated = folds.map((fold) => evaluateFold(fold, preprocessingInsideFold));
  const scores = evaluated.map((fold) => fold.score);
  const mean = average(scores, 0);
  const variance = average(scores.map((score) => (score - mean) ** 2), 0);
  const validationCounts = new Map();
  const rowsById = new Map();
  let validationRowCount = 0;
  let weightedScoreSum = 0;

  for (const fold of evaluated) {
    for (const row of [...fold.train, ...fold.validation]) rowsById.set(row.id, row);
    for (const row of fold.validation) {
      validationCounts.set(row.id, (validationCounts.get(row.id) ?? 0) + 1);
    }
    validationRowCount += fold.validation.length;
    weightedScoreSum += fold.score * fold.validation.length;
  }

  const neverValidated = [...rowsById.keys()].filter((id) => !validationCounts.has(id));
  const multiplyValidated = [...validationCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([id, count]) => ({ id, count }));

  return {
    folds: evaluated,
    mean,
    weightedMean: validationRowCount ? weightedScoreSum / validationRowCount : 0,
    std: Math.sqrt(variance),
    min: Math.min(...scores),
    max: Math.max(...scores),
    entityLeakFolds: evaluated.filter((fold) => fold.audit.entityOverlap.length > 0).length,
    timeViolationFolds: evaluated.filter((fold) => !fold.audit.chronological).length,
    coverage: {
      totalRows: rowsById.size,
      validatedRows: validationCounts.size,
      neverValidated,
      multiplyValidated,
    },
  };
}

export function repeatedStratifiedReplay(repeatCount, k, rows = CROSS_VALIDATION_ROWS) {
  validateIntegerRange(repeatCount, CV_LIMITS.repeatMin, CV_LIMITS.repeatMax, 'repeatCount');
  validateK(k);
  validateRows(rows, k);

  const datasetRate = positiveRate(rows);
  const repeats = Array.from({ length: repeatCount }, (_, repeat) => {
    const seed = REPEATED_CV_EXPERIMENT.seed + repeat;
    const folds = buildFolds(k, 'stratified', rows, seed);
    const summary = summarizeFolds(folds, true);
    const classBalanceDrift = average(
      summary.folds.map((fold) => Math.abs(positiveRate(fold.validation) - datasetRate)),
      0,
    );
    return {
      repeat: repeat + 1,
      mean: summary.mean,
      scores: summary.folds.map((fold) => fold.score),
      classBalanceDrift,
      fingerprint: foldFingerprint(folds),
    };
  });
  const means = repeats.map((repeat) => repeat.mean);
  const mean = average(means, 0);
  const variance = average(means.map((value) => (value - mean) ** 2), 0);

  return {
    repeats,
    mean,
    repeatStd: Math.sqrt(variance),
    min: Math.min(...means),
    max: Math.max(...means),
    firstRepeatMean: repeats[0].mean,
    uniquePartitionCount: new Set(repeats.map((repeat) => repeat.fingerprint)).size,
    meanClassBalanceDrift: average(repeats.map((repeat) => repeat.classBalanceDrift), 0),
  };
}

export function nestedSelectionReplay(
  candidateCount,
  outerFoldCount = NESTED_SELECTION_EXPERIMENT.defaultOuterFolds,
) {
  validateIntegerRange(candidateCount, CV_LIMITS.candidateMin, CV_LIMITS.candidateMax, 'candidateCount');
  validateIntegerRange(outerFoldCount, CV_LIMITS.outerFoldMin, CV_LIMITS.outerFoldMax, 'outerFoldCount');

  let naiveScoreSum = 0;
  let nestedScoreSum = 0;
  let nestedScoreCount = 0;
  let representative = null;

  for (let trial = 0; trial < NESTED_SELECTION_EXPERIMENT.trials; trial += 1) {
    const candidates = Array.from({ length: candidateCount }, (_, index) => ({
      index: index + 1,
      trueScore: NESTED_SELECTION_EXPERIMENT.trueAccuracy,
      fullInnerScore: sampleAccuracy(
        NESTED_SELECTION_EXPERIMENT.innerSampleSize,
        NESTED_SELECTION_EXPERIMENT.trueAccuracy,
        nestedSeed(trial, index, 0),
      ),
    }));
    const naive = maxBy(candidates, (candidate) => candidate.fullInnerScore);
    naiveScoreSum += naive.fullInnerScore;

    const outerResults = Array.from({ length: outerFoldCount }, (_, outerFold) => {
      const innerCandidates = candidates.map((candidate, index) => ({
        ...candidate,
        innerScore: sampleAccuracy(
          NESTED_SELECTION_EXPERIMENT.innerSampleSize,
          candidate.trueScore,
          nestedSeed(trial, index, outerFold + 1),
        ),
      }));
      const selected = maxBy(innerCandidates, (candidate) => candidate.innerScore);
      const outerScore = sampleAccuracy(
        NESTED_SELECTION_EXPERIMENT.outerSampleSize,
        selected.trueScore,
        nestedSeed(trial, selected.index - 1, 100 + outerFold),
      );
      nestedScoreSum += outerScore;
      nestedScoreCount += 1;
      return {
        outerFold: outerFold + 1,
        selectedIndex: selected.index,
        innerScore: selected.innerScore,
        outerScore,
      };
    });

    if (trial === 0) representative = { candidates, naive, outerResults };
  }

  const meanNaiveScore = naiveScoreSum / NESTED_SELECTION_EXPERIMENT.trials;
  const nestedMean = nestedScoreSum / nestedScoreCount;
  return {
    candidates: representative.candidates,
    naive: representative.naive,
    meanNaiveScore,
    nestedMean,
    outerResults: representative.outerResults,
    optimism: meanNaiveScore - nestedMean,
    trueAccuracy: NESTED_SELECTION_EXPERIMENT.trueAccuracy,
    trials: NESTED_SELECTION_EXPERIMENT.trials,
  };
}

export function positiveRate(rows) {
  if (!Array.isArray(rows)) throw new TypeError('rows must be an array');
  return rows.length ? rows.filter((row) => row.target === 1).length / rows.length : 0;
}

function assignSymmetricFolds(rows, k, strategy, seed) {
  if (strategy === 'grouped') {
    const users = [...new Set(rows.map((row) => row.user))]
      .sort((a, b) => stableHash(`${seed}:${a}`) - stableHash(`${seed}:${b}`) || a.localeCompare(b));
    const foldByUser = new Map(users.map((user, index) => [user, index % k]));
    return rows.map((row) => ({ ...row, fold: foldByUser.get(row.user) }));
  }

  if (strategy === 'stratified') {
    const counters = new Map();
    return [...rows]
      .sort((a, b) => a.target - b.target || stableHash(`${seed}:${a.id}`) - stableHash(`${seed}:${b.id}`))
      .map((row) => {
        const count = counters.get(row.target) ?? 0;
        counters.set(row.target, count + 1);
        return { ...row, fold: count % k };
      });
  }

  return [...rows]
    .sort((a, b) => stableHash(`${seed}:${a.id}`) - stableHash(`${seed}:${b.id}`) || String(a.id).localeCompare(String(b.id)))
    .map((row, index) => ({ ...row, fold: index % k }));
}

function expandingTimeFolds(rows, k) {
  const sorted = [...rows].sort((a, b) => a.time - b.time);
  const window = Math.max(1, Math.floor(sorted.length / (k + 1)));
  return Array.from({ length: k }, (_, fold) => {
    const trainEnd = window * (fold + 1);
    const validationEnd = fold === k - 1 ? sorted.length : Math.min(sorted.length, trainEnd + window);
    return {
      id: fold,
      train: sorted.slice(0, trainEnd),
      validation: sorted.slice(trainEnd, validationEnd),
    };
  }).filter((fold) => fold.validation.length > 0);
}

function groupedTimeFolds(rows, k) {
  const groups = [...new Set(rows.map((row) => row.user))]
    .map((user) => ({
      user,
      rows: rows.filter((row) => row.user === user).sort((a, b) => a.time - b.time),
    }))
    .sort((a, b) => Math.max(...a.rows.map((row) => row.time)) - Math.max(...b.rows.map((row) => row.time)));
  const initialGroups = Math.max(1, groups.length - k * 2);
  const remainingGroups = groups.length - initialGroups;
  const groupWindow = Math.max(1, Math.floor(remainingGroups / k));

  return Array.from({ length: k }, (_, fold) => {
    const trainGroupEnd = initialGroups + fold * groupWindow;
    const validationGroupEnd = fold === k - 1 ? groups.length : Math.min(groups.length, trainGroupEnd + groupWindow);
    return {
      id: fold,
      train: groups.slice(0, trainGroupEnd).flatMap((group) => group.rows),
      validation: groups.slice(trainGroupEnd, validationGroupEnd).flatMap((group) => group.rows),
    };
  }).filter((fold) => fold.train.length > 0 && fold.validation.length > 0);
}

function preprocessingInfluence(fold) {
  if (!fold.train.length || !fold.validation.length) {
    return {
      trainMean: null,
      combinedMean: null,
      trainStd: null,
      combinedStd: null,
      validationMeanZTrainFit: null,
      validationMeanZCombinedFit: null,
    };
  }

  const trainStats = summaryStats(fold.train.map((row) => row.difficulty));
  const combinedStats = summaryStats([...fold.train, ...fold.validation].map((row) => row.difficulty));
  return {
    trainMean: trainStats.mean,
    combinedMean: combinedStats.mean,
    trainStd: trainStats.std,
    combinedStd: combinedStats.std,
    validationMeanZTrainFit: average(
      fold.validation.map((row) => standardize(row.difficulty, trainStats)),
      0,
    ),
    validationMeanZCombinedFit: average(
      fold.validation.map((row) => standardize(row.difficulty, combinedStats)),
      0,
    ),
  };
}

function foldFingerprint(folds) {
  return folds
    .map((fold) => fold.validation.map((row) => row.id).sort().join(','))
    .join('|');
}

function nestedSeed(trial, candidateIndex, stream) {
  return (
    NESTED_SELECTION_EXPERIMENT.seed
    ^ Math.imul(trial + 1, 0x85ebca6b)
    ^ Math.imul(candidateIndex + 1, 0xc2b2ae35)
    ^ Math.imul(stream + 1, 0x27d4eb2f)
  ) >>> 0;
}

function sampleAccuracy(size, accuracy, seed) {
  let successes = 0;
  for (let index = 0; index < size; index += 1) {
    const drawSeed = (seed + Math.imul(index + 1, 0x9e3779b1)) >>> 0;
    if (uniform(drawSeed) < accuracy) successes += 1;
  }
  return successes / size;
}

function uniform(seed) {
  return hash32(seed) / 4294967296;
}

function hash32(value) {
  let x = value >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

function stableHash(value) {
  let hash = 2166136261;
  const text = String(value);
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function summaryStats(values) {
  const mean = average(values, 0);
  const variance = average(values.map((value) => (value - mean) ** 2), 0);
  return { mean, std: Math.sqrt(variance) };
}

function standardize(value, stats) {
  if (stats.std < EPSILON) return 0;
  return (value - stats.mean) / stats.std;
}

function maxBy(values, selector) {
  return values.reduce((best, value) => (selector(value) > selector(best) ? value : best));
}

function validateK(k) {
  validateIntegerRange(k, CV_LIMITS.kMin, CV_LIMITS.kMax, 'k');
}

function validateStrategy(strategy) {
  if (!Object.hasOwn(SPLIT_STRATEGIES, strategy)) throw new RangeError(`Unknown CV strategy: ${strategy}`);
}

function validateRows(rows, k) {
  if (!Array.isArray(rows) || rows.length < k) throw new RangeError(`rows must contain at least ${k} examples`);
  const ids = new Set();
  for (const row of rows) {
    if (!row || typeof row !== 'object') throw new TypeError('every row must be an object');
    if (typeof row.id !== 'string' || row.id.length === 0) throw new TypeError('row.id must be a non-empty string');
    if (ids.has(row.id)) throw new RangeError(`duplicate row id: ${row.id}`);
    ids.add(row.id);
    if (typeof row.user !== 'string' || row.user.length === 0) throw new TypeError('row.user must be a non-empty string');
    if (!Number.isFinite(row.time)) throw new TypeError('row.time must be finite');
    if (row.target !== 0 && row.target !== 1) throw new RangeError('row.target must be 0 or 1');
    if (!Number.isFinite(row.difficulty)) throw new TypeError('row.difficulty must be finite');
  }
}

function validateGroupCapacity(rows, k) {
  const groupCount = new Set(rows.map((row) => row.user)).size;
  if (groupCount < k) throw new RangeError(`grouped CV requires at least ${k} distinct users`);
}

function validateFold(fold) {
  if (!fold || typeof fold !== 'object') throw new TypeError('fold must be an object');
  if (!Array.isArray(fold.train) || !Array.isArray(fold.validation)) {
    throw new TypeError('fold.train and fold.validation must be arrays');
  }
}

function validateIntegerRange(value, min, max, name) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer from ${min} to ${max}`);
  }
}

function average(values, fallback) {
  if (!values.length) return fallback;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

// --- Estimator anatomy: exact toys with known ground truth ---

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  let u = 0; let v = 0;
  while (!u) u = random();
  while (!v) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function solveLinear(matrix, vector) {
  const n = vector.length;
  const rows = matrix.map((row, i) => [...row, vector[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
    }
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    const divisor = rows[col][col];
    if (Math.abs(divisor) < EPSILON) throw new RangeError('singular design matrix');
    for (let j = col; j <= n; j += 1) rows[col][j] /= divisor;
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = rows[r][col];
      for (let j = col; j <= n; j += 1) rows[r][j] -= factor * rows[col][j];
    }
  }
  return rows.map((row) => row[n]);
}

function fitLinear(X, y, indices, lambda = 0) {
  const p = X[0].length;
  const gram = Array.from({ length: p }, () => Array(p).fill(0));
  const rhs = Array(p).fill(0);
  for (const i of indices) {
    for (let a = 0; a < p; a += 1) {
      rhs[a] += X[i][a] * y[i];
      for (let b = 0; b < p; b += 1) gram[a][b] += X[i][a] * X[i][b];
    }
  }
  for (let a = 0; a < p; a += 1) gram[a][a] += lambda;
  return solveLinear(gram, rhs);
}

const dot = (a, b) => a.reduce((sum, value, j) => sum + value * b[j], 0);

// Exact leave-one-out for OLS from one fit: the held-out residual for row i
// is e_i / (1 - h_ii), where h_ii is its leverage. No refitting needed.
export function pressLoocv(X, y) {
  if (!Array.isArray(X) || !Array.isArray(y) || X.length !== y.length || X.length < 3) {
    throw new RangeError('X and y must be matching arrays with at least 3 rows');
  }
  const n = X.length;
  const p = X[0].length;
  const all = Array.from({ length: n }, (_, i) => i);
  const beta = fitLinear(X, y, all);
  const gram = Array.from({ length: p }, () => Array(p).fill(0));
  for (const x of X) {
    for (let a = 0; a < p; a += 1) {
      for (let b = 0; b < p; b += 1) gram[a][b] += x[a] * x[b];
    }
  }
  const leverages = [];
  const looResiduals = [];
  for (let i = 0; i < n; i += 1) {
    const z = solveLinear(gram.map((row) => [...row]), X[i]);
    const leverage = dot(X[i], z);
    leverages.push(leverage);
    looResiduals.push((y[i] - dot(beta, X[i])) / (1 - leverage));
  }
  return {
    beta,
    leverages,
    looResiduals,
    mse: average(looResiduals.map((r) => r * r), 0),
  };
}

// Paired sweep: the same seeded datasets are scored by 2/5/10-fold CV and by
// exact LOOCV. Truth is y = x1 + noise with 7 extra noise features, so the
// full-data model's exact expected risk is 1 + ||beta - betaHat||^2.
export function kFoldEstimatorSweep({ reps = 300, n = 48, p = 8 } = {}) {
  const ks = [2, 5, 10];
  const estimates = { 2: [], 5: [], 10: [], loo: [] };
  const fullRisks = [];
  for (let rep = 0; rep < reps; rep += 1) {
    const random = mulberry(1234 + rep);
    const X = Array.from({ length: n }, () => Array.from({ length: p }, () => gaussian(random)));
    const y = X.map((x) => x[0] + gaussian(random));
    const all = Array.from({ length: n }, (_, i) => i);
    const betaFull = fitLinear(X, y, all);
    fullRisks.push(1 + (1 - betaFull[0]) ** 2
      + betaFull.slice(1).reduce((sum, v) => sum + v * v, 0));
    estimates.loo.push(pressLoocv(X, y).mse);
    for (const k of ks) {
      let squaredError = 0;
      for (let fold = 0; fold < k; fold += 1) {
        const train = all.filter((i) => i % k !== fold);
        const validation = all.filter((i) => i % k === fold);
        const beta = fitLinear(X, y, train);
        for (const i of validation) squaredError += (y[i] - dot(beta, X[i])) ** 2;
      }
      estimates[k].push(squaredError / n);
    }
  }
  const summarise = (values) => {
    const mean = average(values, 0);
    return { mean, sd: Math.sqrt(average(values.map((v) => (v - mean) ** 2), 0)) };
  };
  const fullRisk = summarise(fullRisks);
  const rows = [...ks, 'loo'].map((k) => {
    const { mean, sd } = summarise(estimates[k]);
    return {
      k,
      trainSize: k === 'loo' ? n - 1 : Math.round((n * (k - 1)) / k),
      mean,
      sd,
      bias: mean - fullRisk.mean,
    };
  });
  return { reps, n, p, fullRisk, rows };
}

// Feature selection on pure noise: every feature and the target are
// independent, so true R^2 is 0. Selecting on all rows before CV leaks;
// selecting inside each fold is honest. Same datasets, same folds (paired).
export function selectionLeakageExperiment({ reps = 60, n = 80, p = 500, keep = 5, k = 5 } = {}) {
  const leaked = [];
  const honest = [];
  for (let rep = 0; rep < reps; rep += 1) {
    const random = mulberry(777 + rep);
    const X = Array.from({ length: n }, () => Array.from({ length: p }, () => gaussian(random)));
    const y = Array.from({ length: n }, () => gaussian(random));
    const all = Array.from({ length: n }, (_, i) => i);
    const yMean = average(y, 0);
    const totalSS = y.reduce((sum, v) => sum + (v - yMean) ** 2, 0);
    const select = (indices) => {
      const scored = [];
      for (let j = 0; j < p; j += 1) {
        const xMean = average(indices.map((i) => X[i][j]), 0);
        const ySubMean = average(indices.map((i) => y[i]), 0);
        let sxy = 0; let sxx = 0; let syy = 0;
        for (const i of indices) {
          sxy += (X[i][j] - xMean) * (y[i] - ySubMean);
          sxx += (X[i][j] - xMean) ** 2;
          syy += (y[i] - ySubMean) ** 2;
        }
        scored.push([Math.abs(sxy / Math.sqrt(sxx * syy)), j]);
      }
      return scored.sort((a, b) => b[0] - a[0]).slice(0, keep).map((entry) => entry[1]);
    };
    const run = (selectForFold) => {
      let squaredError = 0;
      for (let fold = 0; fold < k; fold += 1) {
        const train = all.filter((i) => i % k !== fold);
        const validation = all.filter((i) => i % k === fold);
        const cols = selectForFold(train);
        const Xs = X.map((x) => cols.map((j) => x[j]));
        const beta = fitLinear(Xs, y, train, 1e-6);
        for (const i of validation) squaredError += (y[i] - dot(beta, Xs[i])) ** 2;
      }
      return 1 - squaredError / totalSS;
    };
    const fixed = select(all);
    leaked.push(run(() => fixed));
    honest.push(run(select));
  }
  return {
    reps, n, p, keep, k,
    trueR2: 0,
    leakedR2: average(leaked, 0),
    honestR2: average(honest, 0),
  };
}

// Fold scores share training data, so s/sqrt(K) understates the standard
// error of the CV mean. Nadeau-Bengio correction: Var = (1/K + nVal/nTrain) s^2.
export function correctedFoldSe(scores, nTrain, nValidation) {
  if (!Array.isArray(scores) || scores.length < 2) throw new RangeError('scores need at least 2 folds');
  if (!(nTrain > 0) || !(nValidation > 0)) throw new RangeError('fold sizes must be positive');
  const k = scores.length;
  const mean = average(scores, 0);
  const sampleVariance = scores.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (k - 1);
  const naiveSe = Math.sqrt(sampleVariance / k);
  const correctedSe = Math.sqrt((1 / k + nValidation / nTrain) * sampleVariance);
  return { mean, naiveSe, correctedSe, ratio: correctedSe / naiveSe };
}

// Candidates ordered simplest first, lower mean is better. The one-SE rule
// picks the simplest candidate within one (corrected) SE of the best.
export function oneSeChoice(candidates) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new RangeError('candidates must be a non-empty array');
  }
  const best = candidates.reduce((a, b) => (b.mean < a.mean ? b : a));
  const threshold = best.mean + best.se;
  const chosen = candidates.find((candidate) => candidate.mean <= threshold);
  return { best, chosen, threshold };
}

export function ridgeOneSeExample() {
  const n = 60;
  const p = 12;
  const k = 5;
  const random = mulberry(20261226);
  const X = Array.from({ length: n }, () => Array.from({ length: p }, () => gaussian(random)));
  const y = X.map((x) => x[0] + 0.7 * x[1] - 0.5 * x[2] + gaussian(random));
  const all = Array.from({ length: n }, (_, i) => i);
  const lambdas = [100, 30, 10, 3, 1, 0.3, 0.1, 0.03];
  const candidates = lambdas.map((lambda) => {
    const scores = [];
    for (let fold = 0; fold < k; fold += 1) {
      const train = all.filter((i) => i % k !== fold);
      const validation = all.filter((i) => i % k === fold);
      const beta = fitLinear(X, y, train, lambda);
      scores.push(average(validation.map((i) => (y[i] - dot(beta, X[i])) ** 2), 0));
    }
    const { mean, naiveSe, correctedSe } = correctedFoldSe(scores, n - n / k, n / k);
    return { lambda, scores, mean, naiveSe, se: correctedSe };
  });
  const { best, chosen, threshold } = oneSeChoice(candidates);
  return { n, p, k, candidates, best, chosen, threshold };
}
