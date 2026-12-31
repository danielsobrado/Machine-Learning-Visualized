export const CORE_ML_CODE_LABS = [
  // --- train-validation-test-split ---
  {
    id: 'split-pipeline-indices',
    stepLabel: '39.1',
    group: 'Dataset split pipeline',
    title: 'Build index list',
    concept: 'Split pipelines typically shuffle indices before slicing subsets.',
    objective: 'Build [0..n-1] index list from dataset length.',
    difficulty: 'warmup',
    starterCode: `function splitPipeline(dataset, trainFrac, valFrac, seed) {
  const indices = [];
  for (let i = 0; i < dataset.length; i++) {
    // TODO: push i
  }
  return indices;
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('indices', splitPipeline(['a', 'b', 'c'], 0.6, 0.2, 42), [0, 1, 2]);
return results;`,
    hints: ['indices.push(i);'],
    solution: `function splitPipeline(dataset, trainFrac, valFrac, seed) {
  const indices = [];
  for (let i = 0; i < dataset.length; i++) {
    indices.push(i);
  }
  return indices;
}`,
    explanation: 'Index pipelines avoid copying and mutating raw records during split logic.',
  },
  {
    id: 'split-pipeline-shuffle',
    stepLabel: '39.2',
    group: 'Dataset split pipeline',
    title: 'Deterministic shuffle',
    concept: 'Deterministic shuffling lets tests and experiments be reproducible.',
    objective: 'Use shuffleIndices(indices, seed).',
    difficulty: 'warmup',
    starterCode: `function shuffleIndices(arr, seed) {
  let r = seed || 42;
  function random() {
    const x = Math.sin(r++) * 10000;
    return x - Math.floor(x);
  }
  const shuffled = [...arr];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const t = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = t;
  }
  return shuffled;
}
function splitPipeline(dataset, trainFrac, valFrac, seed) {
  const indices = [];
  for (let i = 0; i < dataset.length; i++) indices.push(i);
  // TODO: shuffle indices with seed
  return indices;
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('seeded shuffle', splitPipeline([10, 20, 30, 40, 50], 0.6, 0.2, 42), [4, 2, 0, 1, 3]);
return results;`,
    hints: ['return shuffleIndices(indices, seed);'],
    solution: `function shuffleIndices(arr, seed) {
  let r = seed || 42;
  function random() {
    const x = Math.sin(r++) * 10000;
    return x - Math.floor(x);
  }
  const shuffled = [...arr];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const t = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = t;
  }
  return shuffled;
}
function splitPipeline(dataset, trainFrac, valFrac, seed) {
  const indices = [];
  for (let i = 0; i < dataset.length; i++) indices.push(i);
  return shuffleIndices(indices, seed);
}`,
    explanation: 'Seed control makes split behavior auditable and repeatable.',
  },
  {
    id: 'split-pipeline-slices',
    stepLabel: '39.3',
    group: 'Dataset split pipeline',
    title: 'Index slices',
    concept: 'After shuffling, split indices into train/val/test boundaries.',
    objective: 'Implement splitDataset index slicing.',
    difficulty: 'core',
    starterCode: `function splitDataset(indices, trainFrac, valFrac) {
  const n = indices.length;
  const trainEnd = Math.floor(n * trainFrac);
  const valEnd = Math.floor(n * (trainFrac + valFrac));
  // TODO: return trainIdx, valIdx, testIdx slices
  return { trainIdx: [], valIdx: [], testIdx: [] };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
const out = splitDataset([4, 2, 0, 1, 3], 0.6, 0.2);
check('train idx', out.trainIdx, [4, 2, 0]);
check('val idx', out.valIdx, [1]);
check('test idx', out.testIdx, [3]);
return results;`,
    hints: ['return { trainIdx: indices.slice(0, trainEnd), valIdx: indices.slice(trainEnd, valEnd), testIdx: indices.slice(valEnd) };'],
    solution: `function splitDataset(indices, trainFrac, valFrac) {
  const n = indices.length;
  const trainEnd = Math.floor(n * trainFrac);
  const valEnd = Math.floor(n * (trainFrac + valFrac));
  return {
    trainIdx: indices.slice(0, trainEnd),
    valIdx: indices.slice(trainEnd, valEnd),
    testIdx: indices.slice(valEnd),
  };
}`,
    explanation: 'Boundary slicing creates non-overlapping split partitions.',
  },
  {
    id: 'split-pipeline-leak-check',
    stepLabel: '39.4',
    group: 'Dataset split pipeline',
    title: 'Leakage checker',
    concept: 'Leak-free splits require disjoint train/val/test index sets.',
    objective: 'Complete checkNoLeakage helper.',
    difficulty: 'core',
    starterCode: `function checkNoLeakage(trainIdx, valIdx, testIdx) {
  const trainSet = new Set(trainIdx);
  const valSet = new Set(valIdx);
  const testSet = new Set(testIdx);
  for (const x of trainIdx) {
    // TODO: reject overlap with val/test
  }
  for (const x of valIdx) {
    if (testSet.has(x)) return false;
  }
  return true;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('disjoint', checkNoLeakage([0, 1], [2], [3]), true);
check('overlap', checkNoLeakage([0, 1], [1], [3]), false);
return results;`,
    hints: ['if (valSet.has(x) || testSet.has(x)) return false;'],
    solution: `function checkNoLeakage(trainIdx, valIdx, testIdx) {
  const trainSet = new Set(trainIdx);
  const valSet = new Set(valIdx);
  const testSet = new Set(testIdx);
  for (const x of trainIdx) {
    if (valSet.has(x) || testSet.has(x)) return false;
  }
  for (const x of valIdx) {
    if (testSet.has(x)) return false;
  }
  return true;
}`,
    explanation: 'Leakage checks prevent inflated validation metrics.',
  },
  {
    id: 'split-pipeline-full',
    stepLabel: '39.5',
    group: 'Dataset split pipeline',
    title: 'Full split pipeline',
    concept: 'A complete split pipeline creates shuffled partitions and verifies disjointness.',
    objective: 'Build splitPipeline(dataset, trainFrac, valFrac, seed) end to end.',
    difficulty: 'challenge',
    starterCode: `function shuffleIndices(arr, seed) {
  let r = seed || 42;
  function random() {
    const x = Math.sin(r++) * 10000;
    return x - Math.floor(x);
  }
  const shuffled = [...arr];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const t = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = t;
  }
  return shuffled;
}
function splitDataset(indices, trainFrac, valFrac) {
  const n = indices.length;
  const trainEnd = Math.floor(n * trainFrac);
  const valEnd = Math.floor(n * (trainFrac + valFrac));
  return {
    trainIdx: indices.slice(0, trainEnd),
    valIdx: indices.slice(trainEnd, valEnd),
    testIdx: indices.slice(valEnd),
  };
}
function checkNoLeakage(trainIdx, valIdx, testIdx) {
  const trainSet = new Set(trainIdx);
  const valSet = new Set(valIdx);
  const testSet = new Set(testIdx);
  for (const x of trainIdx) if (valSet.has(x) || testSet.has(x)) return false;
  for (const x of valIdx) if (testSet.has(x)) return false;
  return true;
}
function splitPipeline(dataset, trainFrac, valFrac, seed) {
  const indices = [];
  for (let i = 0; i < dataset.length; i++) indices.push(i);
  const shuffled = shuffleIndices(indices, seed);
  const split = splitDataset(shuffled, trainFrac, valFrac);
  // TODO: add leakage check and map indices back to examples
  return { train: [], val: [], test: [], noLeakage: false };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  const passed = typeof expected === 'object' ? same(actual, expected) : Object.is(actual, expected);
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed });
}
const out = splitPipeline(['a', 'b', 'c', 'd', 'e'], 0.6, 0.2, 42);
check('train values', out.train, ['e', 'c', 'a']);
check('val values', out.val, ['b']);
check('test values', out.test, ['d']);
check('no leakage', out.noLeakage, true);
return results;`,
    hints: ['const noLeakage = checkNoLeakage(split.trainIdx, split.valIdx, split.testIdx);'],
    solution: `function shuffleIndices(arr, seed) {
  let r = seed || 42;
  function random() {
    const x = Math.sin(r++) * 10000;
    return x - Math.floor(x);
  }
  const shuffled = [...arr];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const t = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = t;
  }
  return shuffled;
}
function splitDataset(indices, trainFrac, valFrac) {
  const n = indices.length;
  const trainEnd = Math.floor(n * trainFrac);
  const valEnd = Math.floor(n * (trainFrac + valFrac));
  return {
    trainIdx: indices.slice(0, trainEnd),
    valIdx: indices.slice(trainEnd, valEnd),
    testIdx: indices.slice(valEnd),
  };
}
function checkNoLeakage(trainIdx, valIdx, testIdx) {
  const trainSet = new Set(trainIdx);
  const valSet = new Set(valIdx);
  const testSet = new Set(testIdx);
  for (const x of trainIdx) if (valSet.has(x) || testSet.has(x)) return false;
  for (const x of valIdx) if (testSet.has(x)) return false;
  return true;
}
function splitPipeline(dataset, trainFrac, valFrac, seed) {
  const indices = [];
  for (let i = 0; i < dataset.length; i++) indices.push(i);
  const shuffled = shuffleIndices(indices, seed);
  const split = splitDataset(shuffled, trainFrac, valFrac);
  const noLeakage = checkNoLeakage(split.trainIdx, split.valIdx, split.testIdx);
  return {
    train: split.trainIdx.map((i) => dataset[i]),
    val: split.valIdx.map((i) => dataset[i]),
    test: split.testIdx.map((i) => dataset[i]),
    noLeakage,
  };
}`,
    explanation: 'This mirrors a production-ready split utility flow for reproducible experiments.',
  },

  // --- cross-validation ---
  {
    id: 'kfold-split-bounds',
    stepLabel: '40.1',
    group: 'K-fold split',
    title: 'Validation fold bounds',
    concept: 'K-fold split needs start/end bounds for the selected validation fold.',
    objective: 'Compute valStart and valEnd for foldIdx.',
    difficulty: 'warmup',
    starterCode: `function kFoldSplit(n, k, foldIdx) {
  const base = Math.floor(n / k);
  const rem = n % k;
  // TODO: compute valStart by summing previous fold sizes
  let valStart = 0;
  const valSize = base + (foldIdx < rem ? 1 : 0);
  const valEnd = valStart + valSize;
  return { trainIndices: [], valIndices: [valStart, valEnd] };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('fold1 start', kFoldSplit(10, 3, 1).valIndices[0], 4);
check('fold1 end', kFoldSplit(10, 3, 1).valIndices[1], 7);
return results;`,
    hints: ['for (let i = 0; i < foldIdx; i++) valStart += base + (i < rem ? 1 : 0);'],
    solution: `function kFoldSplit(n, k, foldIdx) {
  const base = Math.floor(n / k);
  const rem = n % k;
  let valStart = 0;
  for (let i = 0; i < foldIdx; i++) valStart += base + (i < rem ? 1 : 0);
  const valSize = base + (foldIdx < rem ? 1 : 0);
  const valEnd = valStart + valSize;
  return { trainIndices: [], valIndices: [valStart, valEnd] };
}`,
    explanation: 'Fold boundaries define which indices move into validation.',
  },
  {
    id: 'kfold-split-val-mask',
    stepLabel: '40.2',
    group: 'K-fold split',
    title: 'Validation index mask',
    concept: 'Indices in [valStart, valEnd) belong to validation.',
    objective: 'Fill valIndices array from computed bounds.',
    difficulty: 'warmup',
    starterCode: `function kFoldSplit(n, k, foldIdx) {
  const base = Math.floor(n / k);
  const rem = n % k;
  let valStart = 0;
  for (let i = 0; i < foldIdx; i++) valStart += base + (i < rem ? 1 : 0);
  const valSize = base + (foldIdx < rem ? 1 : 0);
  const valEnd = valStart + valSize;
  const valIndices = [];
  // TODO: push validation indices
  return { trainIndices: [], valIndices };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('val fold', kFoldSplit(5, 5, 2).valIndices, [2]);
return results;`,
    hints: ['for (let i = valStart; i < valEnd; i++) valIndices.push(i);'],
    solution: `function kFoldSplit(n, k, foldIdx) {
  const base = Math.floor(n / k);
  const rem = n % k;
  let valStart = 0;
  for (let i = 0; i < foldIdx; i++) valStart += base + (i < rem ? 1 : 0);
  const valSize = base + (foldIdx < rem ? 1 : 0);
  const valEnd = valStart + valSize;
  const valIndices = [];
  for (let i = valStart; i < valEnd; i++) valIndices.push(i);
  return { trainIndices: [], valIndices };
}`,
    explanation: 'Validation mask isolates exactly one fold per run.',
  },
  {
    id: 'kfold-split-train-mask',
    stepLabel: '40.3',
    group: 'K-fold split',
    title: 'Training index mask',
    concept: 'Training indices are all positions not in validation fold.',
    objective: 'Fill trainIndices with non-validation indices.',
    difficulty: 'core',
    starterCode: `function kFoldSplit(n, k, foldIdx) {
  const base = Math.floor(n / k);
  const rem = n % k;
  let valStart = 0;
  for (let i = 0; i < foldIdx; i++) valStart += base + (i < rem ? 1 : 0);
  const valSize = base + (foldIdx < rem ? 1 : 0);
  const valEnd = valStart + valSize;
  const trainIndices = [];
  const valIndices = [];
  for (let i = 0; i < n; i++) {
    if (i >= valStart && i < valEnd) valIndices.push(i);
    else {
      // TODO: push to trainIndices
    }
  }
  return { trainIndices, valIndices };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('train fold', kFoldSplit(5, 5, 2).trainIndices, [0, 1, 3, 4]);
return results;`,
    hints: ['trainIndices.push(i);'],
    solution: `function kFoldSplit(n, k, foldIdx) {
  const base = Math.floor(n / k);
  const rem = n % k;
  let valStart = 0;
  for (let i = 0; i < foldIdx; i++) valStart += base + (i < rem ? 1 : 0);
  const valSize = base + (foldIdx < rem ? 1 : 0);
  const valEnd = valStart + valSize;
  const trainIndices = [];
  const valIndices = [];
  for (let i = 0; i < n; i++) {
    if (i >= valStart && i < valEnd) valIndices.push(i);
    else trainIndices.push(i);
  }
  return { trainIndices, valIndices };
}`,
    explanation: 'Train/validation disjointness is key for honest model evaluation.',
  },
  {
    id: 'kfold-split-full',
    stepLabel: '40.4',
    group: 'K-fold split',
    title: 'Complete k-fold split',
    concept: 'A reusable kFoldSplit utility returns both train and validation index sets.',
    objective: 'Handle n=0 by returning empty arrays.',
    difficulty: 'core',
    starterCode: `function kFoldSplit(n, k, foldIdx) {
  // TODO: return empty arrays when n is 0
  const base = Math.floor(n / k);
  const rem = n % k;
  let valStart = 0;
  for (let i = 0; i < foldIdx; i++) valStart += base + (i < rem ? 1 : 0);
  const valSize = base + (foldIdx < rem ? 1 : 0);
  const valEnd = valStart + valSize;
  const trainIndices = [];
  const valIndices = [];
  for (let i = 0; i < n; i++) {
    if (i >= valStart && i < valEnd) valIndices.push(i);
    else trainIndices.push(i);
  }
  return { trainIndices, valIndices };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('n zero', kFoldSplit(0, 3, 0), { trainIndices: [], valIndices: [] });
check('normal', kFoldSplit(5, 5, 2), { trainIndices: [0, 1, 3, 4], valIndices: [2] });
return results;`,
    hints: ['if (n === 0) return { trainIndices: [], valIndices: [] };'],
    solution: `function kFoldSplit(n, k, foldIdx) {
  if (n === 0) return { trainIndices: [], valIndices: [] };
  const base = Math.floor(n / k);
  const rem = n % k;
  let valStart = 0;
  for (let i = 0; i < foldIdx; i++) valStart += base + (i < rem ? 1 : 0);
  const valSize = base + (foldIdx < rem ? 1 : 0);
  const valEnd = valStart + valSize;
  const trainIndices = [];
  const valIndices = [];
  for (let i = 0; i < n; i++) {
    if (i >= valStart && i < valEnd) valIndices.push(i);
    else trainIndices.push(i);
  }
  return { trainIndices, valIndices };
}`,
    explanation: 'This utility can be reused by any cross-validation training loop.',
  },
  // --- data-leakage-deep-dive ---
  {
    id: 'leak-safe-mean',
    stepLabel: '41.1',
    group: 'Leak-safe scaling',
    title: 'Train-only mean',
    concept: 'Leak-safe scaling fits summary stats only on training split.',
    objective: 'Compute mean from trainX only.',
    difficulty: 'warmup',
    starterCode: `function scaleSplitsCorrectly(trainX, valX) {
  // TODO: compute train mean
  const mean = 0;
  return { scaledTrain: [], scaledVal: [], mean, std: 1 };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('mean', scaleSplitsCorrectly([10, 20, 30], [40]).mean, 20);
return results;`,
    hints: ['const mean = trainX.reduce((s, x) => s + x, 0) / trainX.length;'],
    solution: `function scaleSplitsCorrectly(trainX, valX) {
  const mean = trainX.reduce((s, x) => s + x, 0) / trainX.length;
  return { scaledTrain: [], scaledVal: [], mean, std: 1 };
}`,
    explanation: 'Validation statistics must not leak into fit-time preprocessing.',
  },
  {
    id: 'leak-safe-std',
    stepLabel: '41.2',
    group: 'Leak-safe scaling',
    title: 'Train-only standard deviation',
    concept: 'Scaling variance is also fit from training data only.',
    objective: 'Compute std = sqrt(mean squared deviation), fallback to 1 when zero.',
    difficulty: 'warmup',
    starterCode: `function scaleSplitsCorrectly(trainX, valX) {
  const mean = trainX.reduce((s, x) => s + x, 0) / trainX.length;
  let varSum = 0;
  for (let i = 0; i < trainX.length; i++) {
    // TODO: accumulate squared deviations
    varSum += 0;
  }
  let std = Math.sqrt(varSum / trainX.length);
  if (std === 0) std = 1;
  return { scaledTrain: [], scaledVal: [], mean, std };
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('std', scaleSplitsCorrectly([10, 20, 30], [40]).std, 8.1649658);
return results;`,
    hints: ['varSum += Math.pow(trainX[i] - mean, 2);'],
    solution: `function scaleSplitsCorrectly(trainX, valX) {
  const mean = trainX.reduce((s, x) => s + x, 0) / trainX.length;
  let varSum = 0;
  for (let i = 0; i < trainX.length; i++) {
    varSum += Math.pow(trainX[i] - mean, 2);
  }
  let std = Math.sqrt(varSum / trainX.length);
  if (std === 0) std = 1;
  return { scaledTrain: [], scaledVal: [], mean, std };
}`,
    explanation: 'Stable denominator prevents divide-by-zero in degenerate features.',
  },
  {
    id: 'leak-safe-scale-train',
    stepLabel: '41.3',
    group: 'Leak-safe scaling',
    title: 'Scale training split',
    concept: 'Train features are standardized with train-fit mean/std.',
    objective: 'Compute scaledTrain values.',
    difficulty: 'core',
    starterCode: `function scaleSplitsCorrectly(trainX, valX) {
  const mean = trainX.reduce((s, x) => s + x, 0) / trainX.length;
  let varSum = 0;
  for (let i = 0; i < trainX.length; i++) varSum += Math.pow(trainX[i] - mean, 2);
  let std = Math.sqrt(varSum / trainX.length);
  if (std === 0) std = 1;
  // TODO: scale trainX
  const scaledTrain = [];
  return { scaledTrain, scaledVal: [], mean, std };
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) {
  return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);
}
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: approxEqual(actual, expected) });
}
check('scaled train', scaleSplitsCorrectly([10, 20, 30], [40]).scaledTrain, [-1.224745, 0, 1.224745]);
return results;`,
    hints: ['const scaledTrain = trainX.map(x => (x - mean) / std);'],
    solution: `function scaleSplitsCorrectly(trainX, valX) {
  const mean = trainX.reduce((s, x) => s + x, 0) / trainX.length;
  let varSum = 0;
  for (let i = 0; i < trainX.length; i++) varSum += Math.pow(trainX[i] - mean, 2);
  let std = Math.sqrt(varSum / trainX.length);
  if (std === 0) std = 1;
  const scaledTrain = trainX.map(x => (x - mean) / std);
  return { scaledTrain, scaledVal: [], mean, std };
}`,
    explanation: 'Training data establishes the transformation basis for all splits.',
  },
  {
    id: 'leak-safe-scale-val',
    stepLabel: '41.4',
    group: 'Leak-safe scaling',
    title: 'Scale validation split',
    concept: 'Validation must use train-fit parameters, not its own statistics.',
    objective: 'Return scaledTrain and scaledVal with shared train mean/std.',
    difficulty: 'core',
    starterCode: `function scaleSplitsCorrectly(trainX, valX) {
  const mean = trainX.reduce((s, x) => s + x, 0) / trainX.length;
  let varSum = 0;
  for (let i = 0; i < trainX.length; i++) varSum += Math.pow(trainX[i] - mean, 2);
  let std = Math.sqrt(varSum / trainX.length);
  if (std === 0) std = 1;
  const scaledTrain = trainX.map(x => (x - mean) / std);
  // TODO: scale valX using same mean/std
  const scaledVal = [];
  return { scaledTrain, scaledVal, mean, std };
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-5) {
  return Math.abs(a - b) <= tol;
}
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const out = scaleSplitsCorrectly([10, 20, 30], [40]);
check('scaled val', out.scaledVal[0], 2.44949);
return results;`,
    hints: ['const scaledVal = valX.map(x => (x - mean) / std);'],
    solution: `function scaleSplitsCorrectly(trainX, valX) {
  const mean = trainX.reduce((s, x) => s + x, 0) / trainX.length;
  let varSum = 0;
  for (let i = 0; i < trainX.length; i++) varSum += Math.pow(trainX[i] - mean, 2);
  let std = Math.sqrt(varSum / trainX.length);
  if (std === 0) std = 1;
  const scaledTrain = trainX.map(x => (x - mean) / std);
  const scaledVal = valX.map(x => (x - mean) / std);
  return { scaledTrain, scaledVal, mean, std };
}`,
    explanation: 'Using shared parameters avoids accidental validation leakage.',
  },
  // --- feature-scaling-preprocessing ---
  {
    id: 'scale-mean-std',
    stepLabel: '42.1',
    group: 'Feature scaling pipeline',
    title: 'Standardization stats',
    concept: 'Standardization needs mean and standard deviation from the feature array.',
    objective: 'Compute mean and std.',
    difficulty: 'warmup',
    starterCode: `function scaleFeatures(arr, method) {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  const mean = sum / arr.length;
  let varSum = 0;
  for (let i = 0; i < arr.length; i++) {
    // TODO: accumulate squared difference
    varSum += 0;
  }
  const std = Math.sqrt(varSum / arr.length);
  return { mean, std };
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-6) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const out = scaleFeatures([10, 20, 30], 'standardize');
check('mean', out.mean, 20);
check('std', out.std, 8.1649658);
return results;`,
    hints: ['varSum += Math.pow(arr[i] - mean, 2);'],
    solution: `function scaleFeatures(arr, method) {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  const mean = sum / arr.length;
  let varSum = 0;
  for (let i = 0; i < arr.length; i++) {
    varSum += Math.pow(arr[i] - mean, 2);
  }
  const std = Math.sqrt(varSum / arr.length);
  return { mean, std };
}`,
    explanation: 'Statistical moments define the normalization transform.',
  },
  {
    id: 'scale-standardize',
    stepLabel: '42.2',
    group: 'Feature scaling pipeline',
    title: 'Standardize values',
    concept: 'Standardization centers values and scales by spread.',
    objective: 'Return arr mapped to (x - mean) / std.',
    difficulty: 'warmup',
    starterCode: `function scaleFeatures(arr, method) {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  const mean = sum / arr.length;
  let varSum = 0;
  for (let i = 0; i < arr.length; i++) varSum += Math.pow(arr[i] - mean, 2);
  let std = Math.sqrt(varSum / arr.length);
  if (std === 0) std = 1;
  if (method === 'standardize') {
    // TODO: return standardized values
    return arr;
  }
  return [];
}`,
    testCode: `const results = [];
function same(a, b, tol = 1e-6) { return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('standardized', scaleFeatures([10, 20, 30], 'standardize'), [-1.224745, 0, 1.224745]);
return results;`,
    hints: ['return arr.map((x) => (x - mean) / std);'],
    solution: `function scaleFeatures(arr, method) {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  const mean = sum / arr.length;
  let varSum = 0;
  for (let i = 0; i < arr.length; i++) varSum += Math.pow(arr[i] - mean, 2);
  let std = Math.sqrt(varSum / arr.length);
  if (std === 0) std = 1;
  if (method === 'standardize') {
    return arr.map((x) => (x - mean) / std);
  }
  return [];
}`,
    explanation: 'Z-scores make each feature dimension comparable.',
  },
  {
    id: 'scale-minmax-bounds',
    stepLabel: '42.3',
    group: 'Feature scaling pipeline',
    title: 'Min-max bounds',
    concept: 'Min-max scaling needs feature minimum and maximum.',
    objective: 'Compute min and max by scanning arr.',
    difficulty: 'warmup',
    starterCode: `function scaleFeatures(arr, method) {
  let min = arr[0];
  let max = arr[0];
  for (let i = 1; i < arr.length; i++) {
    // TODO: update min and max
  }
  return { min, max };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
const out = scaleFeatures([5, 10, 2, 7], 'minmax');
check('min', out.min, 2);
check('max', out.max, 10);
return results;`,
    hints: ['if (arr[i] < min) min = arr[i]; if (arr[i] > max) max = arr[i];'],
    solution: `function scaleFeatures(arr, method) {
  let min = arr[0];
  let max = arr[0];
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] < min) min = arr[i];
    if (arr[i] > max) max = arr[i];
  }
  return { min, max };
}`,
    explanation: 'Bounded transforms rely on range endpoints.',
  },
  {
    id: 'scale-minmax-transform',
    stepLabel: '42.4',
    group: 'Feature scaling pipeline',
    title: 'Min-max transform',
    concept: 'Min-max maps values into [0, 1] by range normalization.',
    objective: 'Implement min-max scaling branch.',
    difficulty: 'core',
    starterCode: `function scaleFeatures(arr, method) {
  let min = arr[0];
  let max = arr[0];
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] < min) min = arr[i];
    if (arr[i] > max) max = arr[i];
  }
  if (method === 'minmax') {
    const range = max - min;
    // TODO: range=0 => all zeros, else normalized values
    return arr;
  }
  return [];
}`,
    testCode: `const results = [];
function same(a, b, tol = 1e-6) { return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('minmax', scaleFeatures([5, 10, 15, 20], 'minmax'), [0, 0.333333, 0.666667, 1]);
return results;`,
    hints: ['if (range === 0) return arr.map(() => 0); return arr.map((x) => (x - min) / range);'],
    solution: `function scaleFeatures(arr, method) {
  let min = arr[0];
  let max = arr[0];
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] < min) min = arr[i];
    if (arr[i] > max) max = arr[i];
  }
  if (method === 'minmax') {
    const range = max - min;
    if (range === 0) return arr.map(() => 0);
    return arr.map((x) => (x - min) / range);
  }
  return [];
}`,
    explanation: 'Range scaling is common for bounded-input models.',
  },
  {
    id: 'scale-method-dispatch',
    stepLabel: '42.5',
    group: 'Feature scaling pipeline',
    title: 'Method dispatch',
    concept: 'A single utility can dispatch scaling based on method string.',
    objective: 'Handle standardize and minmax branches.',
    difficulty: 'core',
    starterCode: `function scaleFeatures(arr, method) {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  const mean = sum / arr.length;
  let varSum = 0;
  for (let i = 0; i < arr.length; i++) varSum += Math.pow(arr[i] - mean, 2);
  let std = Math.sqrt(varSum / arr.length);
  if (std === 0) std = 1;
  let min = arr[0];
  let max = arr[0];
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] < min) min = arr[i];
    if (arr[i] > max) max = arr[i];
  }
  const range = max - min;
  if (method === 'standardize') return arr.map((x) => (x - mean) / std);
  if (method === 'minmax') return range === 0 ? arr.map(() => 0) : arr.map((x) => (x - min) / range);
  // TODO: unknown method fallback
  return arr;
}`,
    testCode: `const results = [];
function same(a, b, tol = 1e-6) { return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('unknown unchanged', scaleFeatures([1, 2, 3], 'noop'), [1, 2, 3]);
check('minmax branch', scaleFeatures([1, 2, 3], 'minmax'), [0, 0.5, 1]);
return results;`,
    hints: ['return [...arr];'],
    solution: `function scaleFeatures(arr, method) {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  const mean = sum / arr.length;
  let varSum = 0;
  for (let i = 0; i < arr.length; i++) varSum += Math.pow(arr[i] - mean, 2);
  let std = Math.sqrt(varSum / arr.length);
  if (std === 0) std = 1;
  let min = arr[0];
  let max = arr[0];
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] < min) min = arr[i];
    if (arr[i] > max) max = arr[i];
  }
  const range = max - min;
  if (method === 'standardize') return arr.map((x) => (x - mean) / std);
  if (method === 'minmax') return range === 0 ? arr.map(() => 0) : arr.map((x) => (x - min) / range);
  return [...arr];
}`,
    explanation: 'Dispatch centralizes scaling behavior behind one API.',
  },
  {
    id: 'scale-features-full',
    stepLabel: '42.6',
    group: 'Feature scaling pipeline',
    title: 'Complete scaling pipeline',
    concept: 'A robust scaler handles empty arrays and both scaling methods.',
    objective: 'Return [] for empty input and apply chosen scaling strategy.',
    difficulty: 'challenge',
    starterCode: `function scaleFeatures(arr, method) {
  // TODO: guard empty input
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  const mean = sum / arr.length;
  let varSum = 0;
  for (let i = 0; i < arr.length; i++) varSum += Math.pow(arr[i] - mean, 2);
  let std = Math.sqrt(varSum / arr.length);
  if (std === 0) std = 1;
  let min = arr[0];
  let max = arr[0];
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] < min) min = arr[i];
    if (arr[i] > max) max = arr[i];
  }
  const range = max - min;
  if (method === 'standardize') return arr.map((x) => (x - mean) / std);
  if (method === 'minmax') return range === 0 ? arr.map(() => 0) : arr.map((x) => (x - min) / range);
  return [...arr];
}`,
    testCode: `const results = [];
function same(a, b, tol = 1e-6) { return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('empty', scaleFeatures([], 'standardize'), []);
check('standardize', scaleFeatures([10, 20, 30], 'standardize'), [-1.224745, 0, 1.224745]);
check('minmax', scaleFeatures([5, 10, 15], 'minmax'), [0, 0.5, 1]);
return results;`,
    hints: ['if (arr.length === 0) return [];'],
    solution: `function scaleFeatures(arr, method) {
  if (arr.length === 0) return [];
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  const mean = sum / arr.length;
  let varSum = 0;
  for (let i = 0; i < arr.length; i++) varSum += Math.pow(arr[i] - mean, 2);
  let std = Math.sqrt(varSum / arr.length);
  if (std === 0) std = 1;
  let min = arr[0];
  let max = arr[0];
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] < min) min = arr[i];
    if (arr[i] > max) max = arr[i];
  }
  const range = max - min;
  if (method === 'standardize') return arr.map((x) => (x - mean) / std);
  if (method === 'minmax') return range === 0 ? arr.map(() => 0) : arr.map((x) => (x - min) / range);
  return [...arr];
}`,
    explanation: 'Complete preprocessing functions need predictable edge-case behavior.',
  },

  // --- k-means ---
  {
    id: 'kmeans-nearest-centroid',
    stepLabel: '43.1',
    group: 'K-means iteration',
    title: 'Nearest centroid index',
    concept: 'Each point is assigned to the nearest centroid.',
    objective: 'Return nearest centroid index for one point.',
    difficulty: 'warmup',
    starterCode: `function nearestCentroid(point, centroids) {
  let best = 0;
  let bestDist = Infinity;
  for (let c = 0; c < centroids.length; c++) {
    let d2 = 0;
    for (let j = 0; j < point.length; j++) {
      const diff = point[j] - centroids[c][j];
      d2 += diff * diff;
    }
    // TODO: update best/bestDist
  }
  return best;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('nearest 0', nearestCentroid([1, 2], [[0, 0], [10, 10]]), 0);
check('nearest 1', nearestCentroid([9, 9], [[0, 0], [10, 10]]), 1);
return results;`,
    hints: ['if (d2 < bestDist) { bestDist = d2; best = c; }'],
    solution: `function nearestCentroid(point, centroids) {
  let best = 0;
  let bestDist = Infinity;
  for (let c = 0; c < centroids.length; c++) {
    let d2 = 0;
    for (let j = 0; j < point.length; j++) {
      const diff = point[j] - centroids[c][j];
      d2 += diff * diff;
    }
    if (d2 < bestDist) {
      bestDist = d2;
      best = c;
    }
  }
  return best;
}`,
    explanation: 'Label assignment is the first half of each K-means iteration.',
  },
  {
    id: 'kmeans-labels-loop',
    stepLabel: '43.2',
    group: 'K-means iteration',
    title: 'Assign all labels',
    concept: 'K-means assigns every point to a closest centroid index.',
    objective: 'Fill labels array by calling nearestCentroid.',
    difficulty: 'warmup',
    starterCode: `function nearestCentroid(point, centroids) {
  let best = 0;
  let bestDist = Infinity;
  for (let c = 0; c < centroids.length; c++) {
    let d2 = 0;
    for (let j = 0; j < point.length; j++) {
      const diff = point[j] - centroids[c][j];
      d2 += diff * diff;
    }
    if (d2 < bestDist) { bestDist = d2; best = c; }
  }
  return best;
}
function kmeansStep(points, centroids) {
  const labels = [];
  for (let i = 0; i < points.length; i++) {
    // TODO: push nearest centroid for points[i]
  }
  return { labels, newCentroids: [], inertia: 0 };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
const out = kmeansStep([[0, 0], [10, 10], [9, 8]], [[0, 0], [10, 10]]);
check('labels', out.labels, [0, 1, 1]);
return results;`,
    hints: ['labels.push(nearestCentroid(points[i], centroids));'],
    solution: `function nearestCentroid(point, centroids) {
  let best = 0;
  let bestDist = Infinity;
  for (let c = 0; c < centroids.length; c++) {
    let d2 = 0;
    for (let j = 0; j < point.length; j++) {
      const diff = point[j] - centroids[c][j];
      d2 += diff * diff;
    }
    if (d2 < bestDist) { bestDist = d2; best = c; }
  }
  return best;
}
function kmeansStep(points, centroids) {
  const labels = [];
  for (let i = 0; i < points.length; i++) {
    labels.push(nearestCentroid(points[i], centroids));
  }
  return { labels, newCentroids: [], inertia: 0 };
}`,
    explanation: 'Label vectors capture cluster membership for update phase.',
  },
  {
    id: 'kmeans-centroid-sums',
    stepLabel: '43.3',
    group: 'K-means iteration',
    title: 'Accumulate centroid sums',
    concept: 'Centroid updates average points assigned to each cluster.',
    objective: 'Accumulate sums and counts by label.',
    difficulty: 'core',
    starterCode: `function kmeansStep(points, centroids) {
  const k = centroids.length;
  const dim = centroids[0].length;
  const labels = [];
  for (let i = 0; i < points.length; i++) {
    let best = 0;
    let bestDist = Infinity;
    for (let c = 0; c < k; c++) {
      let d2 = 0;
      for (let j = 0; j < dim; j++) d2 += (points[i][j] - centroids[c][j]) ** 2;
      if (d2 < bestDist) { bestDist = d2; best = c; }
    }
    labels.push(best);
  }
  const sums = Array(k).fill(null).map(() => Array(dim).fill(0));
  const counts = Array(k).fill(0);
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    // TODO: update counts and coordinate sums
  }
  return { sums, counts };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
const out = kmeansStep([[0, 0], [2, 2], [10, 10]], [[0, 0], [10, 10]]);
check('counts', out.counts, [2, 1]);
check('sums', out.sums, [[2, 2], [10, 10]]);
return results;`,
    hints: ['counts[c]++;', 'sums[c][j] += points[i][j];'],
    solution: `function kmeansStep(points, centroids) {
  const k = centroids.length;
  const dim = centroids[0].length;
  const labels = [];
  for (let i = 0; i < points.length; i++) {
    let best = 0;
    let bestDist = Infinity;
    for (let c = 0; c < k; c++) {
      let d2 = 0;
      for (let j = 0; j < dim; j++) d2 += (points[i][j] - centroids[c][j]) ** 2;
      if (d2 < bestDist) { bestDist = d2; best = c; }
    }
    labels.push(best);
  }
  const sums = Array(k).fill(null).map(() => Array(dim).fill(0));
  const counts = Array(k).fill(0);
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    counts[c]++;
    for (let j = 0; j < dim; j++) sums[c][j] += points[i][j];
  }
  return { sums, counts };
}`,
    explanation: 'Cluster means are computed from per-cluster coordinate sums.',
  },
  {
    id: 'kmeans-new-centroids',
    stepLabel: '43.4',
    group: 'K-means iteration',
    title: 'Compute centroid means',
    concept: 'Each centroid becomes the arithmetic mean of assigned points.',
    objective: 'Build newCentroids from sums/counts with empty-cluster fallback.',
    difficulty: 'core',
    starterCode: `function kmeansStep(points, centroids) {
  const k = centroids.length;
  const dim = centroids[0].length;
  const labels = points.map((p) => {
    let best = 0;
    let bestDist = Infinity;
    for (let c = 0; c < k; c++) {
      let d2 = 0;
      for (let j = 0; j < dim; j++) d2 += (p[j] - centroids[c][j]) ** 2;
      if (d2 < bestDist) { bestDist = d2; best = c; }
    }
    return best;
  });
  const sums = Array(k).fill(null).map(() => Array(dim).fill(0));
  const counts = Array(k).fill(0);
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    counts[c]++;
    for (let j = 0; j < dim; j++) sums[c][j] += points[i][j];
  }
  const newCentroids = Array(k).fill(null).map(() => Array(dim).fill(0));
  for (let c = 0; c < k; c++) {
    // TODO: divide sums by count, else keep previous centroid
  }
  return { labels, newCentroids, inertia: 0 };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
const out = kmeansStep([[0, 0], [2, 2], [10, 10]], [[0, 0], [10, 10]]);
check('new centroids', out.newCentroids, [[1, 1], [10, 10]]);
return results;`,
    hints: ['newCentroids[c][j] = counts[c] === 0 ? centroids[c][j] : sums[c][j] / counts[c];'],
    solution: `function kmeansStep(points, centroids) {
  const k = centroids.length;
  const dim = centroids[0].length;
  const labels = points.map((p) => {
    let best = 0;
    let bestDist = Infinity;
    for (let c = 0; c < k; c++) {
      let d2 = 0;
      for (let j = 0; j < dim; j++) d2 += (p[j] - centroids[c][j]) ** 2;
      if (d2 < bestDist) { bestDist = d2; best = c; }
    }
    return best;
  });
  const sums = Array(k).fill(null).map(() => Array(dim).fill(0));
  const counts = Array(k).fill(0);
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    counts[c]++;
    for (let j = 0; j < dim; j++) sums[c][j] += points[i][j];
  }
  const newCentroids = Array(k).fill(null).map(() => Array(dim).fill(0));
  for (let c = 0; c < k; c++) {
    for (let j = 0; j < dim; j++) {
      newCentroids[c][j] = counts[c] === 0 ? centroids[c][j] : sums[c][j] / counts[c];
    }
  }
  return { labels, newCentroids, inertia: 0 };
}`,
    explanation: 'Empty clusters are usually stabilized by preserving previous centroid positions.',
  },
  {
    id: 'kmeans-inertia',
    stepLabel: '43.5',
    group: 'K-means iteration',
    title: 'Compute inertia',
    concept: 'Inertia is the total within-cluster squared distance.',
    objective: 'Accumulate squared distance to assigned updated centroids.',
    difficulty: 'core',
    starterCode: `function kmeansStep(points, centroids) {
  const k = centroids.length;
  const dim = centroids[0].length;
  const labels = points.map((p) => {
    let best = 0;
    let bestDist = Infinity;
    for (let c = 0; c < k; c++) {
      let d2 = 0;
      for (let j = 0; j < dim; j++) d2 += (p[j] - centroids[c][j]) ** 2;
      if (d2 < bestDist) { bestDist = d2; best = c; }
    }
    return best;
  });
  const sums = Array(k).fill(null).map(() => Array(dim).fill(0));
  const counts = Array(k).fill(0);
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    counts[c]++;
    for (let j = 0; j < dim; j++) sums[c][j] += points[i][j];
  }
  const newCentroids = Array(k).fill(null).map(() => Array(dim).fill(0));
  for (let c = 0; c < k; c++) {
    for (let j = 0; j < dim; j++) {
      newCentroids[c][j] = counts[c] === 0 ? centroids[c][j] : sums[c][j] / counts[c];
    }
  }
  let inertia = 0;
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    // TODO: add squared distance to newCentroids[c]
  }
  return { labels, newCentroids, inertia };
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-9) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
const out = kmeansStep([[0, 0], [2, 2], [10, 10]], [[0, 0], [10, 10]]);
check('inertia', out.inertia, 4);
return results;`,
    hints: ['let d2 = 0; for (...) d2 += (points[i][j] - newCentroids[c][j]) ** 2; inertia += d2;'],
    solution: `function kmeansStep(points, centroids) {
  const k = centroids.length;
  const dim = centroids[0].length;
  const labels = points.map((p) => {
    let best = 0;
    let bestDist = Infinity;
    for (let c = 0; c < k; c++) {
      let d2 = 0;
      for (let j = 0; j < dim; j++) d2 += (p[j] - centroids[c][j]) ** 2;
      if (d2 < bestDist) { bestDist = d2; best = c; }
    }
    return best;
  });
  const sums = Array(k).fill(null).map(() => Array(dim).fill(0));
  const counts = Array(k).fill(0);
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    counts[c]++;
    for (let j = 0; j < dim; j++) sums[c][j] += points[i][j];
  }
  const newCentroids = Array(k).fill(null).map(() => Array(dim).fill(0));
  for (let c = 0; c < k; c++) {
    for (let j = 0; j < dim; j++) {
      newCentroids[c][j] = counts[c] === 0 ? centroids[c][j] : sums[c][j] / counts[c];
    }
  }
  let inertia = 0;
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    let d2 = 0;
    for (let j = 0; j < dim; j++) d2 += (points[i][j] - newCentroids[c][j]) ** 2;
    inertia += d2;
  }
  return { labels, newCentroids, inertia };
}`,
    explanation: 'Inertia is the optimization target minimized by K-means.',
  },
  {
    id: 'kmeans-step-full',
    stepLabel: '43.6',
    group: 'K-means iteration',
    title: 'Full K-means step',
    concept: 'A full step returns labels, centroid updates, and inertia.',
    objective: 'Guard empty points and return {labels,newCentroids,inertia}.',
    difficulty: 'challenge',
    starterCode: `function kmeansStep(points, centroids) {
  if (points.length === 0) {
    // TODO: return empty labels, unchanged centroids, zero inertia
  }
  const k = centroids.length;
  const dim = centroids[0].length;
  const labels = points.map((p) => {
    let best = 0;
    let bestDist = Infinity;
    for (let c = 0; c < k; c++) {
      let d2 = 0;
      for (let j = 0; j < dim; j++) d2 += (p[j] - centroids[c][j]) ** 2;
      if (d2 < bestDist) { bestDist = d2; best = c; }
    }
    return best;
  });
  const sums = Array(k).fill(null).map(() => Array(dim).fill(0));
  const counts = Array(k).fill(0);
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    counts[c]++;
    for (let j = 0; j < dim; j++) sums[c][j] += points[i][j];
  }
  const newCentroids = Array(k).fill(null).map(() => Array(dim).fill(0));
  for (let c = 0; c < k; c++) {
    for (let j = 0; j < dim; j++) {
      newCentroids[c][j] = counts[c] === 0 ? centroids[c][j] : sums[c][j] / counts[c];
    }
  }
  let inertia = 0;
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    let d2 = 0;
    for (let j = 0; j < dim; j++) d2 += (points[i][j] - newCentroids[c][j]) ** 2;
    inertia += d2;
  }
  return { labels, newCentroids, inertia };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function approxEqual(a, b, tol = 1e-9) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  const passed = typeof expected === 'number' ? approxEqual(actual, expected) : same(actual, expected);
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed });
}
check('empty labels', kmeansStep([], [[1, 1]]).labels, []);
check('empty centroids unchanged', kmeansStep([], [[1, 1]]).newCentroids, [[1, 1]]);
check('empty inertia', kmeansStep([], [[1, 1]]).inertia, 0);
const out = kmeansStep([[0, 0], [2, 2], [10, 10]], [[0, 0], [10, 10]]);
check('labels full', out.labels, [0, 0, 1]);
check('centroids full', out.newCentroids, [[1, 1], [10, 10]]);
check('inertia full', out.inertia, 4);
return results;`,
    hints: ['return { labels: [], newCentroids: centroids.map((c) => [...c]), inertia: 0 };'],
    solution: `function kmeansStep(points, centroids) {
  if (points.length === 0) {
    return { labels: [], newCentroids: centroids.map((c) => [...c]), inertia: 0 };
  }
  const k = centroids.length;
  const dim = centroids[0].length;
  const labels = points.map((p) => {
    let best = 0;
    let bestDist = Infinity;
    for (let c = 0; c < k; c++) {
      let d2 = 0;
      for (let j = 0; j < dim; j++) d2 += (p[j] - centroids[c][j]) ** 2;
      if (d2 < bestDist) { bestDist = d2; best = c; }
    }
    return best;
  });
  const sums = Array(k).fill(null).map(() => Array(dim).fill(0));
  const counts = Array(k).fill(0);
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    counts[c]++;
    for (let j = 0; j < dim; j++) sums[c][j] += points[i][j];
  }
  const newCentroids = Array(k).fill(null).map(() => Array(dim).fill(0));
  for (let c = 0; c < k; c++) {
    for (let j = 0; j < dim; j++) {
      newCentroids[c][j] = counts[c] === 0 ? centroids[c][j] : sums[c][j] / counts[c];
    }
  }
  let inertia = 0;
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    let d2 = 0;
    for (let j = 0; j < dim; j++) d2 += (points[i][j] - newCentroids[c][j]) ** 2;
    inertia += d2;
  }
  return { labels, newCentroids, inertia };
}`,
    explanation: 'This single step is the reusable core for iterative K-means fitting.',
  },
  {
    id: 'kmeans-step-compact',
    stepLabel: '43.7',
    group: 'K-means iteration',
    title: 'Compact step validation',
    concept: 'Final checks ensure outputs stay shape-consistent across updates.',
    objective: 'Return centroid count and inertia from kmeansStep output.',
    difficulty: 'challenge',
    starterCode: `function kmeansStep(points, centroids) {
  if (points.length === 0) return { labels: [], newCentroids: centroids.map((c) => [...c]), inertia: 0 };
  const k = centroids.length;
  const dim = centroids[0].length;
  const labels = points.map((p) => {
    let best = 0;
    let bestDist = Infinity;
    for (let c = 0; c < k; c++) {
      let d2 = 0;
      for (let j = 0; j < dim; j++) d2 += (p[j] - centroids[c][j]) ** 2;
      if (d2 < bestDist) { bestDist = d2; best = c; }
    }
    return best;
  });
  const sums = Array(k).fill(null).map(() => Array(dim).fill(0));
  const counts = Array(k).fill(0);
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    counts[c]++;
    for (let j = 0; j < dim; j++) sums[c][j] += points[i][j];
  }
  const newCentroids = Array(k).fill(null).map(() => Array(dim).fill(0));
  for (let c = 0; c < k; c++) {
    for (let j = 0; j < dim; j++) {
      newCentroids[c][j] = counts[c] === 0 ? centroids[c][j] : sums[c][j] / counts[c];
    }
  }
  let inertia = 0;
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    let d2 = 0;
    for (let j = 0; j < dim; j++) d2 += (points[i][j] - newCentroids[c][j]) ** 2;
    inertia += d2;
  }
  return { labels, newCentroids, inertia };
}
function kmeansSummary(points, centroids) {
  const out = kmeansStep(points, centroids);
  // TODO: return [number of centroids, inertia]
  return [0, 0];
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('summary', kmeansSummary([[0, 0], [2, 2], [10, 10]], [[0, 0], [10, 10]]), [2, 4]);
return results;`,
    hints: ['return [out.newCentroids.length, out.inertia];'],
    solution: `function kmeansStep(points, centroids) {
  if (points.length === 0) return { labels: [], newCentroids: centroids.map((c) => [...c]), inertia: 0 };
  const k = centroids.length;
  const dim = centroids[0].length;
  const labels = points.map((p) => {
    let best = 0;
    let bestDist = Infinity;
    for (let c = 0; c < k; c++) {
      let d2 = 0;
      for (let j = 0; j < dim; j++) d2 += (p[j] - centroids[c][j]) ** 2;
      if (d2 < bestDist) { bestDist = d2; best = c; }
    }
    return best;
  });
  const sums = Array(k).fill(null).map(() => Array(dim).fill(0));
  const counts = Array(k).fill(0);
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    counts[c]++;
    for (let j = 0; j < dim; j++) sums[c][j] += points[i][j];
  }
  const newCentroids = Array(k).fill(null).map(() => Array(dim).fill(0));
  for (let c = 0; c < k; c++) {
    for (let j = 0; j < dim; j++) {
      newCentroids[c][j] = counts[c] === 0 ? centroids[c][j] : sums[c][j] / counts[c];
    }
  }
  let inertia = 0;
  for (let i = 0; i < points.length; i++) {
    const c = labels[i];
    let d2 = 0;
    for (let j = 0; j < dim; j++) d2 += (points[i][j] - newCentroids[c][j]) ** 2;
    inertia += d2;
  }
  return { labels, newCentroids, inertia };
}
function kmeansSummary(points, centroids) {
  const out = kmeansStep(points, centroids);
  return [out.newCentroids.length, out.inertia];
}`,
    explanation: 'This validates stable output structure after one K-means iteration.',
  },

  // --- knn-naive-bayes-svm ---
  {
    id: 'knn-limit-neighbors',
    stepLabel: '44.1',
    group: 'kNN predict',
    title: 'Limit to k neighbors',
    concept: 'kNN only considers the k closest labeled neighbors when making a prediction.',
    objective: 'Inside knnPredict, set limit = Math.min(k, neighborLabels.length).',
    difficulty: 'warmup',
    starterCode: `function knnPredict(neighborLabels, k) {
  // TODO: limit = Math.min(k, neighborLabels.length)
  const limit = neighborLabels.length;
  const votes = {};
  for (let i = 0; i < limit; i++) {
    const label = neighborLabels[i];
    votes[label] = (votes[label] || 0) + 1;
  }
  let winner = null;
  let maxVotes = -1;
  for (const label in votes) {
    if (votes[label] > maxVotes) {
      maxVotes = votes[label];
      winner = label;
    }
  }
  return winner;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('only nearest neighbor', knnPredict(['dog', 'cat', 'cat'], 1), 'dog');
return results;`,
    hints: ['const limit = Math.min(k, neighborLabels.length);'],
    solution: `function knnPredict(neighborLabels, k) {
  const limit = Math.min(k, neighborLabels.length);
  const votes = {};
  for (let i = 0; i < limit; i++) {
    const label = neighborLabels[i];
    votes[label] = (votes[label] || 0) + 1;
  }
  let winner = null;
  let maxVotes = -1;
  for (const label in votes) {
    if (votes[label] > maxVotes) {
      maxVotes = votes[label];
      winner = label;
    }
  }
  return winner;
}`,
    explanation: 'Neighbors are pre-sorted by distance before voting begins.',
  },
  {
    id: 'knn-predict-vote',
    stepLabel: '44.2',
    group: 'kNN predict',
    title: 'Count neighbor votes',
    concept: 'Each of the k nearest neighbors casts one vote for its label.',
    objective: 'Increment votes[label] for each neighbor within limit.',
    difficulty: 'warmup',
    starterCode: `function knnPredict(neighborLabels, k) {
  const limit = Math.min(k, neighborLabels.length);
  const votes = {};
  for (let i = 0; i < limit; i++) {
    const label = neighborLabels[i];
    // TODO: increment votes[label]
  }
  let winner = null;
  let maxVotes = -1;
  for (const label in votes) {
    if (votes[label] > maxVotes) {
      maxVotes = votes[label];
      winner = label;
    }
  }
  return winner;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('majority vote', knnPredict(['cat', 'cat', 'dog'], 3), 'cat');
return results;`,
    hints: ['votes[label] = (votes[label] || 0) + 1;'],
    solution: `function knnPredict(neighborLabels, k) {
  const limit = Math.min(k, neighborLabels.length);
  const votes = {};
  for (let i = 0; i < limit; i++) {
    const label = neighborLabels[i];
    votes[label] = (votes[label] || 0) + 1;
  }
  let winner = null;
  let maxVotes = -1;
  for (const label in votes) {
    if (votes[label] > maxVotes) {
      maxVotes = votes[label];
      winner = label;
    }
  }
  return winner;
}`,
    explanation: 'Majority vote aggregates local neighborhood labels into one prediction.',
  },
  {
    id: 'knn-predict-winner',
    stepLabel: '44.3',
    group: 'kNN predict',
    title: 'Select majority label',
    concept: 'The predicted class is the label with the highest vote count among the k neighbors.',
    objective: 'Track winner and maxVotes while iterating over votes.',
    difficulty: 'core',
    starterCode: `function knnPredict(neighborLabels, k) {
  const limit = Math.min(k, neighborLabels.length);
  const votes = {};
  for (let i = 0; i < limit; i++) {
    const label = neighborLabels[i];
    votes[label] = (votes[label] || 0) + 1;
  }
  let winner = null;
  let maxVotes = -1;
  for (const label in votes) {
    // TODO: update winner when votes[label] > maxVotes
  }
  return winner;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('winner selected', knnPredict(['a', 'b', 'a', 'b', 'a'], 5), 'a');
return results;`,
    hints: ['if (votes[label] > maxVotes) { maxVotes = votes[label]; winner = label; }'],
    solution: `function knnPredict(neighborLabels, k) {
  const limit = Math.min(k, neighborLabels.length);
  const votes = {};
  for (let i = 0; i < limit; i++) {
    const label = neighborLabels[i];
    votes[label] = (votes[label] || 0) + 1;
  }
  let winner = null;
  let maxVotes = -1;
  for (const label in votes) {
    if (votes[label] > maxVotes) {
      maxVotes = votes[label];
      winner = label;
    }
  }
  return winner;
}`,
    explanation: 'Ties can be broken by vote order depending on implementation policy.',
  },
  {
    id: 'knn-empty-neighbors',
    stepLabel: '44.4',
    group: 'kNN predict',
    title: 'No neighbors edge case',
    concept: 'If there are no labeled neighbors, kNN cannot produce a class label.',
    objective: 'Return null when neighborLabels is empty.',
    difficulty: 'core',
    starterCode: `function knnPredict(neighborLabels, k) {
  // TODO: return null when neighborLabels.length === 0
  const limit = Math.min(k, neighborLabels.length);
  const votes = {};
  for (let i = 0; i < limit; i++) {
    const label = neighborLabels[i];
    votes[label] = (votes[label] || 0) + 1;
  }
  let winner = null;
  let maxVotes = -1;
  for (const label in votes) {
    if (votes[label] > maxVotes) {
      maxVotes = votes[label];
      winner = label;
    }
  }
  return winner;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('empty neighbors', knnPredict([], 3), null);
return results;`,
    hints: ['if (neighborLabels.length === 0) return null;'],
    solution: `function knnPredict(neighborLabels, k) {
  if (neighborLabels.length === 0) return null;
  const limit = Math.min(k, neighborLabels.length);
  const votes = {};
  for (let i = 0; i < limit; i++) {
    const label = neighborLabels[i];
    votes[label] = (votes[label] || 0) + 1;
  }
  let winner = null;
  let maxVotes = -1;
  for (const label in votes) {
    if (votes[label] > maxVotes) {
      maxVotes = votes[label];
      winner = label;
    }
  }
  return winner;
}`,
    explanation: 'Production kNN systems must handle cold-start neighborhoods gracefully.',
  },

  // --- tree-ensembles ---
  {
    id: 'ensemble-gini',
    stepLabel: '45.1',
    group: 'Ensemble predict',
    title: 'Node gini impurity',
    concept: 'Tree splits use gini impurity to quantify class mixing.',
    objective: 'Compute gini from class counts.',
    difficulty: 'warmup',
    starterCode: `function ensembleStep(treeProbs, counts) {
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i];
  if (total === 0) return { gini: 0, avg: [] };
  // TODO: compute gini
  const gini = 0;
  return { gini, avg: [] };
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-9) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('gini 50-50', ensembleStep([[0.5, 0.5]], [5, 5]).gini, 0.5);
return results;`,
    hints: ['gini = 1 - sum((count/total)^2)'],
    solution: `function ensembleStep(treeProbs, counts) {
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i];
  if (total === 0) return { gini: 0, avg: [] };
  let sq = 0;
  for (let i = 0; i < counts.length; i++) {
    const p = counts[i] / total;
    sq += p * p;
  }
  const gini = 1 - sq;
  return { gini, avg: [] };
}`,
    explanation: 'Impurity gives local tree quality while bagging aggregates globally.',
  },
  {
    id: 'ensemble-avg-sum',
    stepLabel: '45.2',
    group: 'Ensemble predict',
    title: 'Aggregate tree probabilities',
    concept: 'Bagging averages predicted class probabilities across trees.',
    objective: 'Sum probabilities across trees into avg buffer.',
    difficulty: 'warmup',
    starterCode: `function ensembleStep(treeProbs, counts) {
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i];
  let sq = 0;
  for (let i = 0; i < counts.length; i++) {
    const p = total === 0 ? 0 : counts[i] / total;
    sq += p * p;
  }
  const gini = total === 0 ? 0 : 1 - sq;
  const numTrees = treeProbs.length;
  const numClasses = numTrees === 0 ? 0 : treeProbs[0].length;
  const avg = Array(numClasses).fill(0);
  // TODO: sum tree probabilities into avg
  return { gini, avg };
}`,
    testCode: `const results = [];
function same(a, b, tol = 1e-5) { return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('sum probs', ensembleStep([[0.8, 0.2], [0.6, 0.4]], [1, 1]).avg, [1.4, 0.6]);
return results;`,
    hints: ['avg[c] += treeProbs[t][c];'],
    solution: `function ensembleStep(treeProbs, counts) {
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i];
  let sq = 0;
  for (let i = 0; i < counts.length; i++) {
    const p = total === 0 ? 0 : counts[i] / total;
    sq += p * p;
  }
  const gini = total === 0 ? 0 : 1 - sq;
  const numTrees = treeProbs.length;
  const numClasses = numTrees === 0 ? 0 : treeProbs[0].length;
  const avg = Array(numClasses).fill(0);
  for (let t = 0; t < numTrees; t++) {
    for (let c = 0; c < numClasses; c++) avg[c] += treeProbs[t][c];
  }
  return { gini, avg };
}`,
    explanation: 'Summation prepares the ensemble vote before normalization.',
  },
  {
    id: 'ensemble-avg-normalize',
    stepLabel: '45.3',
    group: 'Ensemble predict',
    title: 'Normalize ensemble probabilities',
    concept: 'Final bagging prediction divides summed probabilities by number of trees.',
    objective: 'Normalize avg by numTrees.',
    difficulty: 'core',
    starterCode: `function ensembleStep(treeProbs, counts) {
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i];
  let sq = 0;
  for (let i = 0; i < counts.length; i++) {
    const p = total === 0 ? 0 : counts[i] / total;
    sq += p * p;
  }
  const gini = total === 0 ? 0 : 1 - sq;
  const numTrees = treeProbs.length;
  const numClasses = numTrees === 0 ? 0 : treeProbs[0].length;
  const avg = Array(numClasses).fill(0);
  for (let t = 0; t < numTrees; t++) {
    for (let c = 0; c < numClasses; c++) avg[c] += treeProbs[t][c];
  }
  // TODO: divide avg entries by numTrees when numTrees > 0
  return { gini, avg };
}`,
    testCode: `const results = [];
function same(a, b, tol = 1e-5) { return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('avg probs', ensembleStep([[0.8, 0.2], [0.6, 0.4], [0.7, 0.3]], [1, 1]).avg, [0.7, 0.3]);
return results;`,
    hints: ['for (let c = 0; c < numClasses; c++) avg[c] /= numTrees;'],
    solution: `function ensembleStep(treeProbs, counts) {
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i];
  let sq = 0;
  for (let i = 0; i < counts.length; i++) {
    const p = total === 0 ? 0 : counts[i] / total;
    sq += p * p;
  }
  const gini = total === 0 ? 0 : 1 - sq;
  const numTrees = treeProbs.length;
  const numClasses = numTrees === 0 ? 0 : treeProbs[0].length;
  const avg = Array(numClasses).fill(0);
  for (let t = 0; t < numTrees; t++) {
    for (let c = 0; c < numClasses; c++) avg[c] += treeProbs[t][c];
  }
  if (numTrees > 0) {
    for (let c = 0; c < numClasses; c++) avg[c] /= numTrees;
  }
  return { gini, avg };
}`,
    explanation: 'Normalization turns vote totals into probability-like scores.',
  },
  {
    id: 'ensemble-step-full',
    stepLabel: '45.4',
    group: 'Ensemble predict',
    title: 'Full ensemble step',
    concept: 'One helper can report both split impurity and ensemble probability output.',
    objective: 'Return empty avg for empty trees while still computing gini.',
    difficulty: 'core',
    starterCode: `function ensembleStep(treeProbs, counts) {
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i];
  let sq = 0;
  for (let i = 0; i < counts.length; i++) {
    const p = total === 0 ? 0 : counts[i] / total;
    sq += p * p;
  }
  const gini = total === 0 ? 0 : 1 - sq;
  // TODO: handle empty treeProbs quickly
  const numTrees = treeProbs.length;
  const numClasses = numTrees === 0 ? 0 : treeProbs[0].length;
  const avg = Array(numClasses).fill(0);
  for (let t = 0; t < numTrees; t++) {
    for (let c = 0; c < numClasses; c++) avg[c] += treeProbs[t][c];
  }
  if (numTrees > 0) for (let c = 0; c < numClasses; c++) avg[c] /= numTrees;
  return { gini, avg };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('empty trees', ensembleStep([], [5, 5]), { gini: 0.5, avg: [] });
return results;`,
    hints: ['if (treeProbs.length === 0) return { gini, avg: [] };'],
    solution: `function ensembleStep(treeProbs, counts) {
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i];
  let sq = 0;
  for (let i = 0; i < counts.length; i++) {
    const p = total === 0 ? 0 : counts[i] / total;
    sq += p * p;
  }
  const gini = total === 0 ? 0 : 1 - sq;
  if (treeProbs.length === 0) return { gini, avg: [] };
  const numTrees = treeProbs.length;
  const numClasses = treeProbs[0].length;
  const avg = Array(numClasses).fill(0);
  for (let t = 0; t < numTrees; t++) {
    for (let c = 0; c < numClasses; c++) avg[c] += treeProbs[t][c];
  }
  for (let c = 0; c < numClasses; c++) avg[c] /= numTrees;
  return { gini, avg };
}`,
    explanation: 'Unified helpers simplify teaching both trees and ensembles together.',
  },
  // --- time-series-forecasting-track ---
  {
    id: 'forecast-smooth-roll',
    stepLabel: '46.1',
    group: 'Forecast smooth',
    title: 'Rolling mean value',
    concept: 'Short windows provide local trend smoothing.',
    objective: 'Compute last rolling mean over window w.',
    difficulty: 'warmup',
    starterCode: `function forecastSmooth(series, w, alpha) {
  // TODO: compute rolling mean of last window
  let roll = 0;
  return roll;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('rolling mean', forecastSmooth([10, 20, 30, 40], 2, 0.5), 35);
return results;`,
    hints: ['window is series.slice(series.length - w)'],
    solution: `function forecastSmooth(series, w, alpha) {
  let sum = 0;
  for (let i = series.length - w; i < series.length; i++) sum += series[i];
  const roll = sum / w;
  return roll;
}`,
    explanation: 'Rolling mean captures local level without long-term memory.',
  },
  {
    id: 'forecast-smooth-exp',
    stepLabel: '46.2',
    group: 'Forecast smooth',
    title: 'Exponential smoothing value',
    concept: 'Exponential smoothing recursively blends latest sample with previous smooth.',
    objective: 'Compute final exp smoothed value.',
    difficulty: 'warmup',
    starterCode: `function forecastSmooth(series, w, alpha) {
  if (series.length === 0) return 0;
  let smooth = series[0];
  // TODO: update smooth for i >= 1
  return smooth;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-9) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('exp smooth', forecastSmooth([10, 20, 30], 2, 0.5), 22.5);
return results;`,
    hints: ['smooth = alpha * series[i] + (1 - alpha) * smooth;'],
    solution: `function forecastSmooth(series, w, alpha) {
  if (series.length === 0) return 0;
  let smooth = series[0];
  for (let i = 1; i < series.length; i++) {
    smooth = alpha * series[i] + (1 - alpha) * smooth;
  }
  return smooth;
}`,
    explanation: 'Exponential smoothing keeps memory with exponentially decaying weights.',
  },
  {
    id: 'forecast-smooth-blend',
    stepLabel: '46.3',
    group: 'Forecast smooth',
    title: 'Blend rolling and exponential',
    concept: 'Hybrid smoothers can blend local window and exponential estimate.',
    objective: 'Return 0.5 * (roll + smooth).',
    difficulty: 'core',
    starterCode: `function forecastSmooth(series, w, alpha) {
  if (series.length === 0) return 0;
  let sum = 0;
  for (let i = series.length - w; i < series.length; i++) sum += series[i];
  const roll = sum / w;
  let smooth = series[0];
  for (let i = 1; i < series.length; i++) smooth = alpha * series[i] + (1 - alpha) * smooth;
  // TODO: blend roll and smooth
  return 0;
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-9) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('blended', forecastSmooth([10, 20, 30], 2, 0.5), 23.75);
return results;`,
    hints: ['return 0.5 * (roll + smooth);'],
    solution: `function forecastSmooth(series, w, alpha) {
  if (series.length === 0) return 0;
  let sum = 0;
  for (let i = series.length - w; i < series.length; i++) sum += series[i];
  const roll = sum / w;
  let smooth = series[0];
  for (let i = 1; i < series.length; i++) smooth = alpha * series[i] + (1 - alpha) * smooth;
  return 0.5 * (roll + smooth);
}`,
    explanation: 'Blending balances reactivity and stability in one-step forecasting.',
  },
  {
    id: 'forecast-smooth-full',
    stepLabel: '46.4',
    group: 'Forecast smooth',
    title: 'Complete smooth forecast',
    concept: 'Final helper should guard invalid window sizes.',
    objective: 'Clamp w into [1, series.length] before computing rolling part.',
    difficulty: 'core',
    starterCode: `function forecastSmooth(series, w, alpha) {
  if (series.length === 0) return 0;
  // TODO: clamp w to valid range
  const window = w;
  let sum = 0;
  for (let i = series.length - window; i < series.length; i++) sum += series[i];
  const roll = sum / window;
  let smooth = series[0];
  for (let i = 1; i < series.length; i++) smooth = alpha * series[i] + (1 - alpha) * smooth;
  return 0.5 * (roll + smooth);
}`,
    testCode: `const results = [];
function approxEqual(a, b, tol = 1e-9) { return Math.abs(a - b) <= tol; }
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}
check('window clamp high', forecastSmooth([10, 20, 30], 10, 0.5), 21.25);
return results;`,
    hints: ['const window = Math.max(1, Math.min(w, series.length));'],
    solution: `function forecastSmooth(series, w, alpha) {
  if (series.length === 0) return 0;
  const window = Math.max(1, Math.min(w, series.length));
  let sum = 0;
  for (let i = series.length - window; i < series.length; i++) sum += series[i];
  const roll = sum / window;
  let smooth = series[0];
  for (let i = 1; i < series.length; i++) smooth = alpha * series[i] + (1 - alpha) * smooth;
  return 0.5 * (roll + smooth);
}`,
    explanation: 'Window guards avoid invalid indexing in dynamic forecasting pipelines.',
  },
  // --- data-engineering-for-ml-track ---
  {
    id: 'pipeline-clean-impute',
    stepLabel: '47.1',
    group: 'Pipeline clean',
    title: 'Median imputation pass',
    concept: 'Pipeline first imputes missing values using median.',
    objective: 'Replace null/undefined in arr with median of present values.',
    difficulty: 'warmup',
    starterCode: `function pipelineClean(arr, rows, key) {
  const clean = arr.filter(x => x !== null && x !== undefined).sort((a, b) => a - b);
  // TODO: compute median and impute arr
  const imputed = arr.slice();
  return { imputed, deduped: rows };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
check('impute', pipelineClean([5, null, 1, 9, 3], [], 'id').imputed, [5, 4, 1, 9, 3]);
return results;`,
    hints: ['median for even length is average of middle two'],
    solution: `function pipelineClean(arr, rows, key) {
  const clean = arr.filter(x => x !== null && x !== undefined).sort((a, b) => a - b);
  const mid = Math.floor(clean.length / 2);
  const median = clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  const imputed = arr.map(x => (x === null || x === undefined ? median : x));
  return { imputed, deduped: rows };
}`,
    explanation: 'Median imputation is robust against outlier distortion.',
  },
  {
    id: 'pipeline-clean-last-index',
    stepLabel: '47.2',
    group: 'Pipeline clean',
    title: 'Track latest row index per key',
    concept: 'Dedup keeps freshest row for each key.',
    objective: 'Build map of latest index for each key.',
    difficulty: 'warmup',
    starterCode: `function pipelineClean(arr, rows, key) {
  const clean = arr.filter(x => x !== null && x !== undefined).sort((a, b) => a - b);
  const mid = Math.floor(clean.length / 2);
  const median = clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  const imputed = arr.map(x => (x === null || x === undefined ? median : x));
  const latest = {};
  // TODO: fill latest[row[key]] = i
  return { imputed, deduped: Object.keys(latest).length };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
const rows = [{ id: 1 }, { id: 2 }, { id: 1 }];
check('latest key count', pipelineClean([1], rows, 'id').deduped, 2);
return results;`,
    hints: ['for (let i = 0; i < rows.length; i++) latest[rows[i][key]] = i;'],
    solution: `function pipelineClean(arr, rows, key) {
  const clean = arr.filter(x => x !== null && x !== undefined).sort((a, b) => a - b);
  const mid = Math.floor(clean.length / 2);
  const median = clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  const imputed = arr.map(x => (x === null || x === undefined ? median : x));
  const latest = {};
  for (let i = 0; i < rows.length; i++) latest[rows[i][key]] = i;
  return { imputed, deduped: Object.keys(latest).length };
}`,
    explanation: 'Latest index map enables stable one-pass dedup decisions.',
  },
  {
    id: 'pipeline-clean-dedupe',
    stepLabel: '47.3',
    group: 'Pipeline clean',
    title: 'Keep only latest rows',
    concept: 'Rows whose index matches latest index for key survive dedup.',
    objective: 'Return deduped row list in original order.',
    difficulty: 'core',
    starterCode: `function pipelineClean(arr, rows, key) {
  const clean = arr.filter(x => x !== null && x !== undefined).sort((a, b) => a - b);
  const mid = Math.floor(clean.length / 2);
  const median = clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  const imputed = arr.map(x => (x === null || x === undefined ? median : x));
  const latest = {};
  for (let i = 0; i < rows.length; i++) latest[rows[i][key]] = i;
  // TODO: build deduped rows
  const deduped = [];
  return { imputed, deduped };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
const rows = [{ id: 1, v: 'a' }, { id: 2, v: 'b' }, { id: 1, v: 'c' }];
check('dedupe rows', pipelineClean([1], rows, 'id').deduped, [{ id: 2, v: 'b' }, { id: 1, v: 'c' }]);
return results;`,
    hints: ['if (latest[rows[i][key]] === i) deduped.push(rows[i]);'],
    solution: `function pipelineClean(arr, rows, key) {
  const clean = arr.filter(x => x !== null && x !== undefined).sort((a, b) => a - b);
  const mid = Math.floor(clean.length / 2);
  const median = clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  const imputed = arr.map(x => (x === null || x === undefined ? median : x));
  const latest = {};
  for (let i = 0; i < rows.length; i++) latest[rows[i][key]] = i;
  const deduped = [];
  for (let i = 0; i < rows.length; i++) {
    if (latest[rows[i][key]] === i) deduped.push(rows[i]);
  }
  return { imputed, deduped };
}`,
    explanation: 'This preserves the freshest row while keeping stable output ordering.',
  },
  {
    id: 'pipeline-clean-full',
    stepLabel: '47.4',
    group: 'Pipeline clean',
    title: 'Complete pipeline clean step',
    concept: 'Final helper performs imputation and key-based dedup in one call.',
    objective: 'Handle empty arr by leaving imputed array empty.',
    difficulty: 'core',
    starterCode: `function pipelineClean(arr, rows, key) {
  // TODO: short-circuit empty arr
  const clean = arr.filter(x => x !== null && x !== undefined).sort((a, b) => a - b);
  const mid = Math.floor(clean.length / 2);
  const median = clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  const imputed = arr.map(x => (x === null || x === undefined ? median : x));
  const latest = {};
  for (let i = 0; i < rows.length; i++) latest[rows[i][key]] = i;
  const deduped = [];
  for (let i = 0; i < rows.length; i++) if (latest[rows[i][key]] === i) deduped.push(rows[i]);
  return { imputed, deduped };
}`,
    testCode: `const results = [];
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: same(actual, expected) });
}
const rows = [{ id: 1, v: 'a' }, { id: 1, v: 'b' }];
check('empty arr', pipelineClean([], rows, 'id').imputed, []);
check('dedup still works', pipelineClean([1], rows, 'id').deduped, [{ id: 1, v: 'b' }]);
return results;`,
    hints: ['if (arr.length === 0) { /* still dedupe rows */ }'],
    solution: `function pipelineClean(arr, rows, key) {
  const latest = {};
  for (let i = 0; i < rows.length; i++) latest[rows[i][key]] = i;
  const deduped = [];
  for (let i = 0; i < rows.length; i++) if (latest[rows[i][key]] === i) deduped.push(rows[i]);
  if (arr.length === 0) return { imputed: [], deduped };
  const clean = arr.filter(x => x !== null && x !== undefined).sort((a, b) => a - b);
  const mid = Math.floor(clean.length / 2);
  const median = clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  const imputed = arr.map(x => (x === null || x === undefined ? median : x));
  return { imputed, deduped };
}`,
    explanation: 'The final pipeline helper composes robust preprocessing primitives.',
  },

  // --- DBSCAN: gradual ramp neighbours -> core -> expansion -> full labelling ---
  {
    id: 'dbscan-neighbours',
    stepLabel: '48.1',
    group: 'Density clustering',
    title: 'Eps neighbourhood',
    description: 'Return the indices of all points within eps of the given point, including itself.',
    concept: 'Eps neighbourhoods define density.',
    objective: 'Return indices within eps, itself included.',
    difficulty: 'warmup',
    starterCode: `function neighbours(points, index, eps) {
  // TODO: keep indices whose distance to points[index] is within eps.
  return [];
}`,
    solution: `function neighbours(points, index, eps) {
  const [x, y] = points[index];
  return points
    .map(([px, py], j) => (Math.hypot(px - x, py - y) <= eps ? j : -1))
    .filter((j) => j >= 0);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('two inside', JSON.stringify(neighbours([[0,0],[0.05,0],[1,1]],0,0.1)), '[0,1]');
check('only itself', JSON.stringify(neighbours([[0,0],[0.3,0]],0,0.1)), '[0]');
return results;`,
    hints: ['Distance from the chosen point decides membership.', 'The point itself is at distance zero, so it is always included.'],
    explanation: 'Every DBSCAN decision is built from these neighbourhoods, and eps carries the units of the features.',
  },
  {
    id: 'dbscan-core',
    stepLabel: '48.2',
    group: 'Density clustering',
    title: 'Core or not',
    description: 'Return true when a point has at least minPts points within eps, counting itself.',
    concept: 'Core points seed clusters.',
    objective: 'Apply the minPts test counting the point itself.',
    difficulty: 'warmup',
    starterCode: `function isCore(points, index, eps, minPts) {
  // TODO: count the neighbourhood, itself included, against minPts.
  return false;
}`,
    solution: `function isCore(points, index, eps, minPts) {
  const [x, y] = points[index];
  const count = points.filter(([px, py]) => Math.hypot(px - x, py - y) <= eps).length;
  return count >= minPts;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('core at boundary', isCore([[0,0],[0.05,0],[0,0.05]],0,0.1,3), true);
check('below threshold', isCore([[0,0],[0.05,0]],0,0.1,3), false);
return results;`,
    hints: ['Reuse the neighbourhood idea from the previous drill.', 'minPts counts the point itself, the scikit-learn convention.'],
    explanation: 'The off-by-one convention changes core decisions at the boundary; state it explicitly.',
  },
  {
    id: 'dbscan-expand',
    stepLabel: '48.3',
    group: 'Density clustering',
    title: 'Expand one cluster',
    description: 'Given neighbour lists and core flags, return sorted indices reachable from the start core point, following only core points onward.',
    concept: 'Density-reachability grows one cluster.',
    objective: 'Expand through core points, stopping at border points.',
    difficulty: 'core',
    starterCode: `function expand(neighbours, core, start) {
  // TODO: breadth-first; border points join but do not extend.
  return [start];
}`,
    solution: `function expand(neighbours, core, start) {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const current = queue.shift();
    for (const j of neighbours[current]) {
      if (seen.has(j)) continue;
      seen.add(j);
      if (core[j]) queue.push(j);
    }
  }
  return [...seen].sort((a, b) => a - b);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('chain with border', JSON.stringify(expand([[1],[0,2],[1,3],[2]],[true,true,true,false],0)), '[0,1,2,3]');
check('border stops', JSON.stringify(expand([[1],[0]],[true,false],0)), '[0,1]');
return results;`,
    hints: ['Track visited points so chains cannot loop.', 'Only core points push their neighbours onto the frontier.'],
    explanation: 'This transitivity is chaining: it bends clusters around moons and merges them across bridges.',
  },
  {
    id: 'dbscan-labels',
    stepLabel: '48.4',
    group: 'Density clustering',
    title: 'Label everything',
    description: 'Compose the drills: cluster id per point, or -1 for noise. Border points join the first cluster that reaches them.',
    concept: 'Full DBSCAN labelling with noise.',
    objective: 'Compose neighbourhoods, core flags and expansion.',
    difficulty: 'build',
    starterCode: `function dbscan(points, eps, minPts) {
  // TODO: neighbourhoods, core flags, then expand from each unlabelled core point.
  return points.map(() => -1);
}`,
    solution: `function dbscan(points, eps, minPts) {
  const lists = points.map(([x, y]) => points
    .map(([px, py], j) => (Math.hypot(px - x, py - y) <= eps ? j : -1))
    .filter((j) => j >= 0));
  const core = lists.map((list) => list.length >= minPts);
  const labels = points.map(() => -1);
  let cluster = 0;
  for (let i = 0; i < points.length; i += 1) {
    if (labels[i] !== -1 || !core[i]) continue;
    const queue = [i];
    labels[i] = cluster;
    while (queue.length) {
      const current = queue.shift();
      for (const j of lists[current]) {
        if (labels[j] !== -1) continue;
        labels[j] = cluster;
        if (core[j]) queue.push(j);
      }
    }
    cluster += 1;
  }
  return labels;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('cluster plus noise', JSON.stringify(dbscan([[0,0],[0.05,0],[0,0.05],[0.05,0.05],[0.14,0],[2,2]],0.1,4)), '[0,0,0,0,0,-1]');
check('all noise', JSON.stringify(dbscan([[0,0],[1,1]],0.1,2)), '[-1,-1]');
return results;`,
    hints: ['Mark core points before any expansion.', 'Unlabelled non-core points stay -1 unless an expansion reaches them.'],
    explanation: 'The full algorithm is the three drills composed; noise is what no core point reaches.',
  },

  // --- EM + Gaussian mixtures: responsibility -> M-step -> floor -> iteration ---
  {
    id: 'em-responsibility',
    stepLabel: '49.1',
    group: 'Mixture EM step',
    title: 'Responsibility share',
    description: 'joint holds weight-times-density for every component at one point. Return the responsibility of component k.',
    concept: 'Responsibilities normalise weight times density.',
    objective: 'Return one component share of the joint total.',
    difficulty: 'warmup',
    starterCode: `function responsibility(joint, k) {
  // TODO: this component against the total of all components.
  return 0;
}`,
    solution: `function responsibility(joint, k) {
  return joint[k] / joint.reduce((a, b) => a + b, 0);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('two thirds', responsibility([0.2, 0.1], 0), 2 / 3);
check('equal split', responsibility([0.05, 0.05], 1), 0.5);
return results;`,
    hints: ['Responsibilities for one point sum to one.', 'Weights are already inside the joint values.'],
    explanation: 'Overlap splits the vote by weight times density, never by distance alone.',
  },
  {
    id: 'em-m-step',
    stepLabel: '49.2',
    group: 'Mixture EM step',
    title: 'Weighted mean and variance',
    description: 'Return the responsibility-weighted mean and variance of the points as { mean, variance }.',
    concept: 'The M-step is weighted maximum likelihood.',
    objective: 'Use responsibilities as fractional counts in both averages.',
    difficulty: 'warmup',
    starterCode: `function weightedStats(points, resp) {
  // TODO: fractional counts in numerator and denominator alike.
  return { mean: 0, variance: 0 };
}`,
    solution: `function weightedStats(points, resp) {
  const total = resp.reduce((a, r) => a + r, 0);
  const mean = points.reduce((a, x, i) => a + resp[i] * x, 0) / total;
  const variance = points.reduce((a, x, i) => a + resp[i] * (x - mean) ** 2, 0) / total;
  return { mean, variance };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
const a = weightedStats([0, 10], [0.9, 0.1]);
check('mean pulled to weight', a.mean, 1);
check('variance around weighted mean', a.variance, 9);
const b = weightedStats([2, 4], [0.5, 0.5]);
check('equal weights mean', b.mean, 3);
check('equal weights variance', b.variance, 1);
return results;`,
    hints: ['The denominator is the sum of responsibilities, not the point count.', 'Variance is measured around the new weighted mean.'],
    explanation: 'Hard or unweighted averages inside EM are a different algorithm with different fixed points.',
  },
  {
    id: 'em-variance-floor',
    stepLabel: '49.3',
    group: 'Mixture EM step',
    title: 'Singularity guard',
    description: 'Return the variance estimate with a floor of reg, so a component on duplicate points cannot collapse to zero.',
    concept: 'A variance floor makes the likelihood optimum exist.',
    objective: 'Apply the floor only below it.',
    difficulty: 'core',
    starterCode: `function flooredVariance(variance, reg) {
  // TODO: the floor is a minimum.
  return variance;
}`,
    solution: `function flooredVariance(variance, reg) {
  return Math.max(variance, reg);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}
check('zero floored', flooredVariance(0, 0.001), 0.001);
check('honest variance untouched', flooredVariance(0.5, 0.001), 0.5);
return results;`,
    hints: ['Only estimates below the floor change.'],
    explanation: 'Without the floor, duplicate points send likelihood to infinity and the maximum does not exist.',
  },
  {
    id: 'em-iteration',
    stepLabel: '49.4',
    group: 'Mixture EM step',
    title: 'One full EM iteration',
    description: 'Compose the drills: one E-step and M-step in 1-D, returning updated weights, means and floored variances.',
    concept: 'EM alternates soft votes with weighted updates.',
    objective: 'Compose responsibilities, weighted stats and the variance floor.',
    difficulty: 'build',
    starterCode: `function emStep(points, weights, means, variances, reg) {
  // TODO: votes first, then weighted updates, floor last.
  return { weights, means, variances };
}`,
    solution: `function emStep(points, weights, means, variances, reg) {
  const density = (x, mean, variance) =>
    Math.exp(-((x - mean) ** 2) / (2 * variance)) / Math.sqrt(2 * Math.PI * variance);
  const resp = points.map((x) => {
    const joint = weights.map((w, k) => w * density(x, means[k], variances[k]));
    const total = joint.reduce((a, b) => a + b, 0);
    return joint.map((j) => j / total);
  });
  const counts = weights.map((_, k) => resp.reduce((a, r) => a + r[k], 0));
  const nextMeans = means.map((_, k) =>
    points.reduce((a, x, i) => a + resp[i][k] * x, 0) / counts[k]);
  const nextVariances = variances.map((_, k) => Math.max(reg,
    points.reduce((a, x, i) => a + resp[i][k] * (x - nextMeans[k]) ** 2, 0) / counts[k]));
  return {
    weights: counts.map((c) => c / points.length),
    means: nextMeans,
    variances: nextVariances,
  };
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-3 });
}
const a = emStep([0, 2], [0.5, 0.5], [0, 2], [1, 1], 0.001);
check('mean pulled inward', a.means[0], 0.2384);
check('variance shrinks', a.variances[0], 0.42);
const b = emStep([1, 1, 1], [1], [0], [1], 0.001);
check('duplicates hit floor', b.variances[0], 0.001);
check('mean on duplicates', b.means[0], 1);
return results;`,
    hints: ['Responsibilities come from the current parameters, updates from the responsibilities.', 'Apply the floor to each new variance, not to the old one.'],
    explanation: 'The full iteration is the three drills composed; repeating it climbs likelihood monotonically to a local optimum.',
  },
  {
    id: 'tsne-affinity',
    stepLabel: '50.1',
    group: 'Neighbour embedding step',
    title: 'Affinity row',
    description: 'distSq holds squared distances from one point to the others; beta is its calibrated precision. Return the normalised affinity row.',
    concept: 'Per-point bandwidths adapt to local density.',
    objective: 'Decay weights by squared distance and normalise the row.',
    difficulty: 'warmup',
    starterCode: `function affinityRow(distSq, beta) {
  // TODO: decaying weights, normalised.
  return distSq.map(() => 0);
}`,
    solution: `function affinityRow(distSq, beta) {
  const weights = distSq.map((d) => Math.exp(-beta * d));
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / total);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-3 });
}
check('near wins', affinityRow([0, 2], 0.3466)[0], 0.6667);
check('far share', affinityRow([0, 2], 0.3466)[1], 0.3333);
check('equal distances', affinityRow([1, 1, 1], 2)[2], 0.3333);
return results;`,
    hints: ['Each weight decays exponentially in beta times squared distance.', 'The row must sum to one.'],
    explanation: 'Beta is solved per point so this row has entropy log perplexity; dense points get larger beta.',
  },
  {
    id: 'tsne-entropy',
    stepLabel: '50.2',
    group: 'Neighbour embedding step',
    title: 'Entropy of an affinity row',
    description: 'Return the Shannon entropy of a probability row in nats, the quantity perplexity calibration targets.',
    concept: 'Perplexity is the exponential of row entropy.',
    objective: 'Sum the uncertainty terms with the right sign, skipping zeros.',
    difficulty: 'warmup',
    starterCode: `function entropyOfRow(probs) {
  // TODO: positive uncertainty, in nats.
  return 0;
}`,
    solution: `function entropyOfRow(probs) {
  return -probs.reduce((s, p) => s + (p > 0 ? p * Math.log(p) : 0), 0);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-3 });
}
check('coin flip', entropyOfRow([0.5, 0.5]), 0.6931);
check('certain', entropyOfRow([1, 0]), 0);
check('four uniform', entropyOfRow([0.25, 0.25, 0.25, 0.25]), 1.3863);
return results;`,
    hints: ['Each term p log p is negative or zero.', 'Entropy is the positive uncertainty; zero-probability entries contribute nothing.'],
    explanation: 'A uniform row over m neighbours has entropy log m, which is why perplexity reads as an effective neighbour count.',
  },
  {
    id: 'tsne-gradient',
    stepLabel: '50.3',
    group: 'Neighbour embedding step',
    title: 'One gradient term',
    description: 'Return one pair contribution to the t-SNE gradient from affinities p and q, kernel weight w and displacement dy along one axis.',
    concept: 'Attraction where p exceeds q, repulsion where q exceeds p.',
    objective: 'Combine the affinity gap, kernel weight and displacement with the right sign.',
    difficulty: 'warmup',
    starterCode: `function gradientTerm(p, q, w, dy) {
  // TODO: signed force term.
  return 0;
}`,
    solution: `function gradientTerm(p, q, w, dy) {
  return 4 * (p - q) * w * dy;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('attraction', gradientTerm(0.01, 0.002, 0.5, 2), 0.032);
check('repulsion', gradientTerm(0.001, 0.01, 0.25, -1), 0.009);
check('matched', gradientTerm(0.005, 0.005, 0.5, 3), 0);
return results;`,
    hints: ['The sign flips with which affinity is larger.', 'The kernel weight scales the force; matched affinities exert none.'],
    explanation: 'Gradient descent subtracts this term, pulling pairs with p above q together and pushing the rest apart.',
  },
  {
    id: 'tsne-trustworthiness',
    stepLabel: '50.4',
    group: 'Neighbour embedding step',
    title: 'Trustworthiness from neighbour lists',
    description: 'origNeighbours and embNeighbours hold k nearest neighbour ids per point; origRanks[i][j] is the original rank of j for i, from 1. Return trustworthiness at k.',
    concept: 'False neighbours are priced by how far away they truly were.',
    objective: 'Penalise only embedding neighbours missing from the original list, normalised by the worst case.',
    difficulty: 'core',
    starterCode: `function trustworthiness(origNeighbours, embNeighbours, origRanks, k) {
  // TODO: false-neighbour penalty, normalised.
  return 1;
}`,
    solution: `function trustworthiness(origNeighbours, embNeighbours, origRanks, k) {
  const n = origNeighbours.length;
  let penalty = 0;
  embNeighbours.forEach((row, i) => {
    const orig = new Set(origNeighbours[i]);
    row.forEach((j) => {
      if (!orig.has(j)) penalty += origRanks[i][j] - k;
    });
  });
  return 1 - (2 / (n * k * (2 * n - 3 * k - 1))) * penalty;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('one false neighbour', trustworthiness([[1], [0], [3], [2]], [[2], [0], [3], [2]], [[0, 1, 3, 2], [1, 0, 2, 3], [2, 3, 0, 1], [3, 2, 1, 0]], 1), 0.75);
check('perfect', trustworthiness([[1], [0], [3], [2]], [[1], [0], [3], [2]], [[0, 1, 2, 3], [1, 0, 2, 3], [2, 3, 0, 1], [3, 2, 1, 0]], 1), 1);
return results;`,
    hints: ['Only embedding neighbours missing from the original list are penalised.', 'Each false neighbour costs its original rank minus k.'],
    explanation: 'Trustworthiness near one means few false neighbours; pure noise still scores about 0.86, so it cannot certify clusters.',
  },
  {
    id: 'active-entropy',
    stepLabel: '51.1',
    group: 'Active learning step',
    title: 'Binary predictive entropy',
    description: 'Return the predictive entropy in nats of a binary probability p.',
    concept: 'Entropy peaks at the coin flip and ranks binary points like margin.',
    objective: 'Sum both outcome terms with the right sign, guarding the extremes.',
    difficulty: 'warmup',
    starterCode: `function binaryEntropy(p) {
  // TODO: positive uncertainty, in nats.
  return 0;
}`,
    solution: `function binaryEntropy(p) {
  const q = Math.min(Math.max(p, 1e-12), 1 - 1e-12);
  return -(q * Math.log(q) + (1 - q) * Math.log(1 - q));
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-3 });
}
check('coin flip', binaryEntropy(0.5), 0.6931);
check('certain', binaryEntropy(1), 0);
check('skewed', binaryEntropy(0.8), 0.5004);
return results;`,
    hints: ['Both outcomes contribute a term.', 'Entropy is positive; zero-probability outcomes contribute nothing.'],
    explanation: 'In binary problems entropy is a monotone function of distance from one half, so entropy and margin sampling query identical points.',
  },
  {
    id: 'active-margin',
    stepLabel: '51.2',
    group: 'Active learning step',
    title: 'Margin gap of a probability row',
    description: 'Return the gap between the top two classes of a probability row; smaller means more uncertain.',
    concept: 'Margin separates from entropy once there are three classes.',
    objective: 'Take the two largest probabilities and subtract.',
    difficulty: 'warmup',
    starterCode: `function marginGap(probs) {
  // TODO: top-two gap.
  return 1;
}`,
    solution: `function marginGap(probs) {
  const sorted = [...probs].sort((a, b) => b - a);
  return sorted[0] - (sorted[1] ?? 0);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('binary', marginGap([0.7, 0.3]), 0.4);
check('spread tail', marginGap([0.5, 0.25, 0.25]), 0.25);
check('tie at top', marginGap([0.5, 0.5, 0]), 0);
return results;`,
    hints: ['Only the two largest probabilities matter.', 'A tie at the top means gap zero, maximal uncertainty by margin.'],
    explanation: 'Rows (0.5, 0.5, 0) and (0.5, 0.25, 0.25) differ in margin and entropy in opposite directions, which is where the acquisitions separate.',
  },
  {
    id: 'active-bald',
    stepLabel: '51.3',
    group: 'Active learning step',
    title: 'BALD from ensemble members',
    description: 'memberProbs holds each ensemble member predicted probability for one point. Return its BALD score in nats.',
    concept: 'Disagreement, not noise: agreed coin flips score zero.',
    objective: 'Entropy of the mean prediction minus mean member entropy.',
    difficulty: 'warmup',
    starterCode: `function baldScore(memberProbs) {
  // TODO: entropy difference.
  return 0;
}`,
    solution: `function baldScore(memberProbs) {
  const entropy = (p) => {
    const q = Math.min(Math.max(p, 1e-12), 1 - 1e-12);
    return -(q * Math.log(q) + (1 - q) * Math.log(1 - q));
  };
  const mean = memberProbs.reduce((a, b) => a + b, 0) / memberProbs.length;
  const meanEntropy = memberProbs.reduce((s, p) => s + entropy(p), 0) / memberProbs.length;
  return entropy(mean) - meanEntropy;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-3 });
}
check('split members', baldScore([0.9, 0.1]), 0.3681);
check('agreed coin flip', baldScore([0.5, 0.5]), 0);
check('agreed confident', baldScore([0.8, 0.8, 0.8]), 0);
return results;`,
    hints: ['Average the predictions first for one term.', 'Average the member entropies for the other; BALD is the difference.'],
    explanation: 'BALD isolates epistemic uncertainty, which is also why it is largest far from data and chases outliers without a density guard.',
  },
  {
    id: 'active-diverse-batch',
    stepLabel: '51.4',
    group: 'Active learning step',
    title: 'Greedy diverse batch',
    description: 'candidates hold x, y and an uncertainty score, higher more uncertain. Return batchSize of them greedily maximising score plus lambda times capped distance to the nearest chosen point.',
    concept: 'Batch top-uncertain duplicates; diversity buys coverage.',
    objective: 'Recompute capped nearest-chosen distance after every pick.',
    difficulty: 'core',
    starterCode: `function diverseBatch(candidates, batchSize, lambda) {
  // TODO: greedy uncertainty plus distance bonus.
  return candidates.slice(0, batchSize);
}`,
    solution: `function diverseBatch(candidates, batchSize, lambda) {
  const chosen = [];
  const pool = [...candidates];
  while (chosen.length < batchSize && pool.length > 0) {
    let bestIdx = 0;
    let bestScore = -Infinity;
    pool.forEach((c, i) => {
      const dmin = chosen.length
        ? Math.min(...chosen.map((o) => Math.hypot(c.x - o.x, c.y - o.y)))
        : 1.5;
      const score = c.score + lambda * Math.min(dmin, 1.5);
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    });
    chosen.push(pool.splice(bestIdx, 1)[0]);
  }
  return chosen;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
const picked = diverseBatch([
  { x: 0, y: 0, score: 0 },
  { x: 0.01, y: 0, score: -0.001 },
  { x: 1.5, y: 0, score: -0.05 },
], 2, 0.1);
check('first pick most uncertain', picked[0].x, 0);
check('second pick spreads', picked[1].x, 1.5);
check('batch size', picked.length, 2);
return results;`,
    hints: ['Distances change after each pick; recompute scores every round.', 'Cap the distance so far outliers cannot win on distance alone.'],
    explanation: 'Spacing inside the batch rises with the bonus; accuracy gain is pool-dependent, so diversity is insurance against redundancy, not a guarantee.',
  },
  {
    id: 'hyper-log-uniform',
    stepLabel: '52.1',
    group: 'Hyperparameter search step',
    title: 'Log-uniform sample at a quantile',
    description: 'u is a quantile in [0, 1] and lo, hi positive bounds. Return the log-uniform sample at u.',
    concept: 'Equal mass per decade for ratio-like hyperparameters.',
    objective: 'Interpolate evenly in log space between the bounds.',
    difficulty: 'warmup',
    starterCode: `function logUniform(u, lo, hi) {
  // TODO: interpolate in log space, not linear space.
  return lo + u * (hi - lo);
}`,
    solution: `function logUniform(u, lo, hi) {
  return 10 ** (Math.log10(lo) + u * (Math.log10(hi) - Math.log10(lo)));
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('low end', logUniform(0, 0.00001, 0.1), 0.00001);
check('middle decade', logUniform(0.5, 0.00001, 0.1), 0.001);
check('high end', logUniform(1, 0.00001, 0.1), 0.1);
return results;`,
    hints: ['The midpoint in log space is the geometric mean of the bounds.'],
    explanation: 'Uniform sampling over four decades puts about 90% of mass in the top decade; log-uniform hits a one-decade good interval ten times as often here.',
  },
  {
    id: 'hyper-grid-trials',
    stepLabel: '52.2',
    group: 'Hyperparameter search step',
    title: 'Grid trial count',
    description: 'levels is values per dimension and dims the dimension count. Return the grid trial count.',
    concept: 'Grid cost multiplies per dimension; distinct values per dimension do not.',
    objective: 'Raise levels to the dimension count.',
    difficulty: 'warmup',
    starterCode: `function gridTrials(levels, dims) {
  // TODO: every dimension multiplies the count.
  return levels * dims;
}`,
    solution: `function gridTrials(levels, dims) {
  return levels ** dims;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('six dims', gridTrials(3, 6), 729);
check('two dims', gridTrials(27, 2), 729);
check('one dim', gridTrials(5, 1), 5);
return results;`,
    hints: ['729 trials can mean 3 values per dimension or 27; the count alone hides coverage.'],
    explanation: 'Same 729 trials, utterly different coverage in the dimensions that matter: that is the effective-dimensionality trap.',
  },
  {
    id: 'hyper-keep',
    stepLabel: '52.3',
    group: 'Hyperparameter search step',
    title: 'Successive-halving survivors',
    description: 'alive configs enter a rung and eta is the cull factor. Return how many survive, at least one.',
    concept: 'Keep one in eta each rung; aggressive eta kills slow starters.',
    objective: 'Floor the division and guard the minimum.',
    difficulty: 'warmup',
    starterCode: `function halvingKeep(alive, eta) {
  // TODO: one in eta survives, never zero.
  return alive;
}`,
    solution: `function halvingKeep(alive, eta) {
  return Math.max(1, Math.floor(alive / eta));
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('first rung', halvingKeep(81, 3), 27);
check('last rung', halvingKeep(3, 3), 1);
check('never zero', halvingKeep(2, 4), 1);
return results;`,
    hints: ['A rung that keeps nobody has spent budget for no winner.'],
    explanation: 'Eta trades cost against slow-starter elimination: here eta 4 saved little over eta 2 while eliminating the eventual best far more often.',
  },
  {
    id: 'hyper-winner',
    stepLabel: '52.4',
    group: 'Hyperparameter search step',
    title: 'Winning config index',
    description: 'observed holds validation scores. Return the index of the best, first on ties.',
    concept: 'The argmax over noisy scores is where selection bias enters.',
    objective: 'Track the running maximum and its index.',
    difficulty: 'core',
    starterCode: `function winnerIndex(observed) {
  // TODO: index of the maximum, first on ties.
  return 0;
}`,
    solution: `function winnerIndex(observed) {
  let best = 0;
  observed.forEach((v, i) => { if (v > observed[best]) best = i; });
  return best;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('middle wins', winnerIndex([0.81, 0.87, 0.83]), 1);
check('tie keeps first', winnerIndex([0.9, 0.9, 0.1]), 0);
check('last wins', winnerIndex([0.1, 0.2, 0.3]), 2);
return results;`,
    hints: ['Strictly greater keeps the first of a tie.'],
    explanation: 'Picking this index maximises signal plus luck; the winner score then needs held-out pricing before it can be believed.',
  },
  {
    id: 'spectral-affinity',
    stepLabel: '53.1',
    group: 'Spectral clustering step',
    title: 'RBF affinity weight',
    description: 'dist is the distance between two points and sigma the bandwidth. Return their affinity weight.',
    concept: 'Affinity decays with squared distance; sigma sets the length scale of connected.',
    objective: 'Apply the Gaussian kernel to the scaled squared distance.',
    difficulty: 'warmup',
    starterCode: `function affinityWeight(dist, sigma) {
  // TODO: decay with squared distance, not distance.
  return Math.exp(-dist / sigma);
}`,
    solution: `function affinityWeight(dist, sigma) {
  return Math.exp(-(dist * dist) / (2 * sigma * sigma));
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('same point', affinityWeight(0, 0.15), 1);
check('one sigma', affinityWeight(0.15, 0.15), Math.exp(-0.5));
check('two sigma', affinityWeight(0.3, 0.15), Math.exp(-2));
return results;`,
    hints: ['At distance sigma the weight is exp(-1/2), whatever sigma is.'],
    explanation: 'Doubling feature scale at fixed sigma quarters these weights in the exponent: sigma lives in the units of the data, which is why scaling comes first.',
  },
  {
    id: 'spectral-degree',
    stepLabel: '53.2',
    group: 'Spectral clustering step',
    title: 'Graph degree of a point',
    description: 'row holds one point affinity weights to every point, including a zero self-weight. Return its degree.',
    concept: 'Degree is total edge mass; wild degree variation is what normalisation tames.',
    objective: 'Sum the affinity row.',
    difficulty: 'warmup',
    starterCode: `function degree(row) {
  // TODO: total edge mass, not the strongest edge.
  return Math.max(...row);
}`,
    solution: `function degree(row) {
  return row.reduce((s, v) => s + v, 0);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('mixed row', degree([0, 0.5, 0.25, 1]), 1.75);
check('isolated', degree([0, 0, 0]), 0);
check('single edge', degree([0, 0.3]), 0.3);
return results;`,
    hints: ['An isolated point has degree zero and still contributes a zero eigenvalue.'],
    explanation: 'At tiny sigma degrees vary by orders of magnitude; the unnormalized Laplacian lets high-degree points dominate its eigenvectors.',
  },
  {
    id: 'spectral-row-norm',
    stepLabel: '53.3',
    group: 'Spectral clustering step',
    title: 'NJW row normalisation',
    description: 'row is one point embedding row. Return it scaled to unit length; a zero row stays zero.',
    concept: 'Row normalisation puts points on the unit sphere so k-means compares direction.',
    objective: 'Divide by the Euclidean norm, guarding zero.',
    difficulty: 'warmup',
    starterCode: `function rowNormalize(row) {
  // TODO: unit length, not unit sum.
  const s = row.reduce((a, v) => a + v, 0);
  return row.map((v) => v / s);
}`,
    solution: `function rowNormalize(row) {
  const norm = Math.hypot(...row);
  return norm > 0 ? row.map((v) => v / norm) : row.slice();
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual.every((v, i) => Math.abs(v - expected[i]) < 1e-9) });
}
check('3-4-5', rowNormalize([3, 4]), [0.6, 0.8]);
check('zero row', rowNormalize([0, 0]), [0, 0]);
check('negative', rowNormalize([-1, 0]), [-1, 0]);
return results;`,
    hints: ['The norm is the square root of summed squares.'],
    explanation: 'Without this step low-degree fragments shrink toward the origin and k-means clusters by magnitude instead of community.',
  },
  {
    id: 'spectral-eigengap',
    stepLabel: '53.4',
    group: 'Spectral clustering step',
    title: 'Relative eigengap at k',
    description: 'values holds Laplacian eigenvalues in ascending order and k a candidate cluster count of at least 2. Return the relative eigengap at k.',
    concept: 'A jump in eigenvalue after the k-th mode suggests k communities.',
    objective: 'Ratio of the eigenvalue after the cut to the one before it.',
    difficulty: 'core',
    starterCode: `function relativeEigengap(values, k) {
  // TODO: a ratio, not a difference.
  return values[k] - values[k - 1];
}`,
    solution: `function relativeEigengap(values, k) {
  return values[k] / Math.max(values[k - 1], 1e-12);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-6 });
}
check('moons-like', relativeEigengap([0, 0.0005, 0.0153, 0.0157], 2), 30.6);
check('flat spectrum', relativeEigengap([0, 0.1, 0.12, 0.13], 2), 1.2);
check('k of 3', relativeEigengap([0, 0.001, 0.002, 0.06], 3), 30);
return results;`,
    hints: ['Absolute gaps grow along this spectrum; the ratio is the comparable quantity.'],
    explanation: 'The ratio picks planted k on all three lesson toys at shipped sigma, and misleads once the graph fragments or merges.',
  },
  {
    id: 'anomaly-distance',
    stepLabel: '54.1',
    group: 'Anomaly detection step',
    title: 'Euclidean distance between points',
    description: 'a and b are two-dimensional points. Return the Euclidean distance between them.',
    concept: 'Neighbour-distance scores start from plain distance; scaling decides what it means.',
    objective: 'Apply the Pythagorean distance in two dimensions.',
    difficulty: 'warmup',
    starterCode: `function euclidean(a, b) {
  // TODO: straight-line distance, not the sum of coordinate gaps.
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}`,
    solution: `function euclidean(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('3-4-5', euclidean([0, 0], [3, 4]), 5);
check('same point', euclidean([1, 2], [1, 2]), 0);
check('axis', euclidean([0, 0], [0, -2]), 2);
return results;`,
    hints: ['Coordinate gaps combine in quadrature, not by addition.'],
    explanation: 'Raw distance treats both features as equally scaled; that assumption is exactly what Mahalanobis relaxes.',
  },
  {
    id: 'anomaly-mahalanobis',
    stepLabel: '54.2',
    group: 'Anomaly detection step',
    title: 'Squared Mahalanobis distance, diagonal covariance',
    description: 'point and mean are two-dimensional, variances holds the variance of each coordinate. Return the squared Mahalanobis distance.',
    concept: 'Each coordinate counts in units of its own spread; correlation would add cross terms.',
    objective: 'Standardise each gap by its variance and sum the squares.',
    difficulty: 'warmup',
    starterCode: `function mahalanobis2(point, mean, variances) {
  // TODO: gaps in units of spread, not raw gaps.
  return (point[0] - mean[0]) ** 2 + (point[1] - mean[1]) ** 2;
}`,
    solution: `function mahalanobis2(point, mean, variances) {
  return (point[0] - mean[0]) ** 2 / variances[0]
    + (point[1] - mean[1]) ** 2 / variances[1];
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('identity', mahalanobis2([3, 4], [0, 0], [1, 1]), 25);
check('wide x', mahalanobis2([2, 0], [0, 0], [4, 1]), 1);
check('at mean', mahalanobis2([1, 1], [1, 1], [2, 3]), 0);
return results;`,
    hints: ['A gap of two in a coordinate with variance four is one standard deviation.'],
    explanation: 'With full covariance the cross term is what makes contextual anomalies far: breaking correlation costs distance.',
  },
  {
    id: 'anomaly-precision',
    stepLabel: '54.3',
    group: 'Anomaly detection step',
    title: 'Alert precision at true prevalence',
    description: 'prevalence is the anomaly rate, tpr the catch rate and fpr the false-positive rate. Return the fraction of alerts that are true.',
    concept: 'Precision is Bayes in prevalence; AUC never sees it.',
    objective: 'Weight true and false alert streams by how often each event occurs.',
    difficulty: 'warmup',
    starterCode: `function alertPrecision(prevalence, tpr, fpr) {
  // TODO: weight both streams by prevalence.
  return tpr / (tpr + fpr);
}`,
    solution: `function alertPrecision(prevalence, tpr, fpr) {
  const tp = prevalence * tpr;
  const fp = (1 - prevalence) * fpr;
  return tp / (tp + fp);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('rare', alertPrecision(0.001, 0.9, 0.01), 0.0009 / 0.01089);
check('common', alertPrecision(0.05, 0.9, 0.01), 0.045 / 0.0545);
check('no false alerts', alertPrecision(0.001, 0.5, 0), 1);
return results;`,
    hints: ['True alerts scale with prevalence; false alerts barely move.'],
    explanation: 'At 0.1% prevalence this returns about 0.083 for a scorer catching 90% at 1% false-positive rate: rarity is the hard part.',
  },
  {
    id: 'anomaly-budget-cap',
    stepLabel: '54.4',
    group: 'Anomaly detection step',
    title: 'Best precision an alert budget allows',
    description: 'prevalence is the anomaly rate and budget the alerts per 10000 events. Return the maximum precision any scorer can reach, capped at one.',
    concept: 'The budget caps precision by arithmetic before any modelling.',
    objective: 'Compare anomalies per 10000 events with the alert budget.',
    difficulty: 'core',
    starterCode: `function maxPrecision(prevalence, budget) {
  // TODO: how many true alerts could possibly fill the budget?
  return Math.min(1, budget / (10000 * prevalence));
}`,
    solution: `function maxPrecision(prevalence, budget) {
  return Math.min(1, (10000 * prevalence) / budget);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('rare, big budget', maxPrecision(0.001, 500), 0.02);
check('budget fits', maxPrecision(0.05, 100), 1);
check('exact fit', maxPrecision(0.01, 100), 1);
return results;`,
    hints: ['The starter computes the recall cap; precision is its mirror image.'],
    explanation: '500 alerts cannot beat precision 0.02 when only 10 anomalies exist per 10,000 events, however perfect the ranking.',
  },
  {
    id: 'so-newton-step-1d',
    stepLabel: '55.1',
    group: 'Second-order step',
    title: 'One Newton step',
    description: 'x is the current point, grad the gradient there and hess the Hessian there. Return the next point after one Newton step.',
    concept: 'Curvature divides the gradient: steep directions get short steps, flat directions long ones, which is the rescaling gradient descent cannot do with one step size.',
    objective: 'Apply one Newton step in one dimension.',
    difficulty: 'warmup',
    starterCode: `function newtonStep1d(x, grad, hess) {
  // TODO: multiplying by curvature steps further where the valley is steeper.
  return x - grad * hess;
}`,
    solution: `function newtonStep1d(x, grad, hess) {
  return x - grad / hess;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('quadratic optimum in one step', newtonStep1d(2, 20, 10), 0);
check('flat direction, long step', newtonStep1d(2, 2, 1), 0);
check('already stationary', newtonStep1d(1, 0, 5), 1);
return results;`,
    hints: ['On a quadratic this must land exactly on the optimum in one step, whatever the curvature.'],
    explanation: 'On the lesson quadratic Newton reached the optimum in 1 step against 376 gradient-descent steps to f < 1e-4 at condition number 100.',
  },
  {
    id: 'so-damped-step-1d',
    stepLabel: '55.2',
    group: 'Second-order step',
    title: 'Damped step size',
    description: 'grad is the gradient, hess the Hessian and lambda the damping value. Return the size of the damped Newton step, the amount subtracted from the point.',
    concept: 'Damping adds to the curvature before inverting: lambda 0 is Newton, large lambda is a short gradient step, and past |lambda_min| it repairs a saddle.',
    objective: 'Compute a damped Newton step size.',
    difficulty: 'warmup',
    starterCode: `function dampedStepSize(grad, hess, lambda) {
  // TODO: damping joins the curvature before the division, not after it.
  return grad / hess + lambda;
}`,
    solution: `function dampedStepSize(grad, hess, lambda) {
  return grad / (hess + lambda);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('no damping is Newton', dampedStepSize(2, 4, 0), 0.5);
check('saddle repaired past |hess|', dampedStepSize(2, -1, 2), 2);
check('heavy damping, short step', dampedStepSize(2, 1, 999), 0.002);
return results;`,
    hints: ['At a saddle with hess = -1, lambda = 2 must give a positive effective curvature of 1.'],
    explanation: 'Step norm fell monotonically with lambda on the lesson quadratic (2.691 to 0.233), and lambda = 2 past the saddle eigenvalue -1 escaped at step 6.',
  },
  {
    id: 'so-condition-number',
    stepLabel: '55.3',
    group: 'Second-order step',
    title: 'Condition number from eigenvalues',
    description: 'eigenvalues is an array of Hessian eigenvalues, none of them zero. Return the condition number.',
    concept: 'The condition number is the ratio of largest to smallest eigenvalue magnitude, and it prices gradient-descent iterations: 32 steps at kappa 10, 4327 at kappa 1000 here.',
    objective: 'Compute a condition number from a spectrum.',
    difficulty: 'warmup',
    starterCode: `function conditionNumber(eigenvalues) {
  // TODO: a difference of extremes is not the ratio that prices iterations.
  return Math.max(...eigenvalues) - Math.min(...eigenvalues);
}`,
    solution: `function conditionNumber(eigenvalues) {
  const magnitudes = eigenvalues.map((v) => Math.abs(v));
  return Math.max(...magnitudes) / Math.min(...magnitudes);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('lesson valley', conditionNumber([100, 1]), 100);
check('saddle spectrum', conditionNumber([10, -1]), 10);
check('round valley', conditionNumber([3, 3]), 1);
return results;`,
    hints: ['A negative eigenvalue still has a magnitude; the saddle spectrum 10 and -1 has condition number 10.'],
    explanation: 'Diagonal preconditioning only cut this from 100 to 75.5 at 30 degrees rotation and not at all at 45 degrees; Newton makes it 1.',
  },
  {
    id: 'so-saddle-check',
    stepLabel: '55.4',
    group: 'Second-order step',
    title: 'Is it a saddle?',
    description: 'eigenvalues is an array of Hessian eigenvalues at a stationary point. Return whether the point is a saddle.',
    concept: 'A saddle has curvature of both signs. All-positive is a minimum, all-negative a maximum, and pure Newton converges to any of them.',
    objective: 'Classify a stationary point from its spectrum.',
    difficulty: 'core',
    starterCode: `function isSaddle(eigenvalues) {
  // TODO: all-negative curvature is a maximum, a different failure.
  return eigenvalues.every((v) => v < 0);
}`,
    solution: `function isSaddle(eigenvalues) {
  return eigenvalues.some((v) => v < 0) && eigenvalues.some((v) => v > 0);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('lesson saddle', isSaddle([10, -1]), true);
check('minimum', isSaddle([10, 1]), false);
check('maximum', isSaddle([-10, -1]), false);
return results;`,
    hints: ['Both signs must be present; either sign alone is an extremum.'],
    explanation: 'The lesson saddle spectrum is 10 and -1: pure Newton converged to it and never escaped, while damped Newton escaped at step 6.',
  },
];
