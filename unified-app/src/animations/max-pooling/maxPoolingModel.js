function requireFiniteArray(values, name) {
  if (!Array.isArray(values) || values.length === 0 || values.some((value) => !Number.isFinite(value))) {
    throw new TypeError(`${name} must be a non-empty array of finite numbers`);
  }
}

export function maxPoolWindow(values, upstreamGradient = 1) {
  requireFiniteArray(values, 'values');
  if (!Number.isFinite(upstreamGradient)) throw new RangeError('upstreamGradient must be finite');
  const maxValue = Math.max(...values);
  const winnerIndex = values.findIndex((value) => value === maxValue);
  const tieIndices = values.flatMap((value, index) => value === maxValue ? [index] : []);
  const inputGradients = values.map((_, index) => index === winnerIndex ? upstreamGradient : 0);
  return {
    maxValue,
    winnerIndex,
    tieIndices,
    tieCount: tieIndices.length,
    inputGradients,
  };
}

export function argmaxFlipExperiment({ first, second, perturbation, upstreamGradient = 1 }) {
  if (![first, second, perturbation, upstreamGradient].every(Number.isFinite)) throw new RangeError('experiment values must be finite');
  const beforeValues = [first, second, 1, 0];
  const afterValues = [first, second + perturbation, 1, 0];
  const before = maxPoolWindow(beforeValues, upstreamGradient);
  const after = maxPoolWindow(afterValues, upstreamGradient);
  const gradientL1Change = before.inputGradients.reduce((sum, value, index) => sum + Math.abs(value - after.inputGradients[index]), 0);
  return {
    beforeValues,
    afterValues,
    before,
    after,
    outputChange: after.maxValue - before.maxValue,
    gradientL1Change,
    routeFlipped: before.winnerIndex !== after.winnerIndex,
  };
}

export function informationCollision(firstWindow, secondWindow) {
  requireFiniteArray(firstWindow, 'firstWindow');
  requireFiniteArray(secondWindow, 'secondWindow');
  if (firstWindow.length !== secondWindow.length) throw new RangeError('windows must have the same length');
  const first = maxPoolWindow(firstWindow);
  const second = maxPoolWindow(secondWindow);
  const firstMean = firstWindow.reduce((sum, value) => sum + value, 0) / firstWindow.length;
  const secondMean = secondWindow.reduce((sum, value) => sum + value, 0) / secondWindow.length;
  return {
    first,
    second,
    samePooledOutput: first.maxValue === second.maxValue,
    firstMean,
    secondMean,
    meanDifference: secondMean - firstMean,
  };
}

export function poolMatrix(matrix, poolSize, stride) {
  if (!Array.isArray(matrix) || matrix.length === 0 || matrix.some((row) => !Array.isArray(row) || row.length !== matrix.length || row.some((value) => !Number.isFinite(value)))) {
    throw new TypeError('matrix must be a non-empty square matrix of finite numbers');
  }
  if (!Number.isInteger(poolSize) || poolSize <= 0 || poolSize > matrix.length) throw new RangeError('poolSize must fit inside the matrix');
  if (!Number.isInteger(stride) || stride <= 0) throw new RangeError('stride must be a positive integer');
  const outSize = Math.floor((matrix.length - poolSize) / stride) + 1;
  return Array.from({ length: outSize }, (_, row) => Array.from({ length: outSize }, (_, col) => {
    const startRow = row * stride;
    const startCol = col * stride;
    const cells = [];
    for (let r = 0; r < poolSize; r += 1) {
      for (let c = 0; c < poolSize; c += 1) {
        cells.push({ row: startRow + r, col: startCol + c, value: matrix[startRow + r][startCol + c] });
      }
    }
    const pooled = maxPoolWindow(cells.map((cell) => cell.value));
    const winner = cells[pooled.winnerIndex];
    const average = cells.reduce((sum, cell) => sum + cell.value, 0) / cells.length;
    return { value: pooled.maxValue, winner, cells, average, tieCount: pooled.tieCount };
  }));
}

// --- Invariance audit: phase, noise bias, sparsity, aliasing, global pooling ---

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  let u = 0;
  let v = 0;
  while (u === 0) u = random();
  while (v === 0) v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function shiftPhaseExperiment({ length = 8, window = 2, height = 9 } = {}) {
  if (!Number.isInteger(length) || !Number.isInteger(window) || window <= 0 || length % window !== 0) {
    throw new RangeError('length must be a multiple of window');
  }
  const pool = (values) => Array.from(
    { length: length / window },
    (_, i) => Math.max(...values.slice(i * window, (i + 1) * window)),
  );
  const rows = [];
  for (let position = 0; position < length - 1; position += 1) {
    const before = Array(length).fill(0);
    const after = Array(length).fill(0);
    before[position] = height;
    after[position + 1] = height;
    const pooledBefore = pool(before);
    const pooledAfter = pool(after);
    rows.push({
      position,
      pooledBefore,
      pooledAfter,
      changed: pooledBefore.some((value, i) => value !== pooledAfter[i]),
      crossesWindow: Math.floor(position / window) !== Math.floor((position + 1) / window),
    });
  }
  return {
    rows,
    changedCount: rows.filter((row) => row.changed).length,
    total: rows.length,
  };
}

export function noiseBias({ window = 2, trials = 40000, seed = 7 } = {}) {
  if (!Number.isInteger(window) || window <= 0) throw new RangeError('window must be a positive integer');
  const cells = window * window;
  const random = seededRandom(seed);
  let maxSum = 0;
  let averageSum = 0;
  let averageSquareSum = 0;
  for (let trial = 0; trial < trials; trial += 1) {
    let max = -Infinity;
    let sum = 0;
    for (let cell = 0; cell < cells; cell += 1) {
      const value = gaussian(random);
      max = Math.max(max, value);
      sum += value;
    }
    maxSum += max;
    const average = sum / cells;
    averageSum += average;
    averageSquareSum += average * average;
  }
  const averageMean = averageSum / trials;
  return {
    window,
    cells,
    trials,
    expectedMax: maxSum / trials,
    averageMean,
    averageSd: Math.sqrt(averageSquareSum / trials - averageMean * averageMean),
    theoreticalAverageSd: 1 / Math.sqrt(cells),
  };
}

export function gradientSparsity(window) {
  if (!Number.isInteger(window) || window <= 0) throw new RangeError('window must be a positive integer');
  const cells = window * window;
  return {
    window,
    cells,
    maxReceivingFraction: 1 / cells,
    averageReceivingFraction: 1,
    averageGradientEach: 1 / cells,
  };
}

export function checkerboardAliasing() {
  const board = Array.from({ length: 4 }, (_, row) => Array.from(
    { length: 4 },
    (_, col) => ((row + col) % 2 === 0 ? 1 : -1),
  ));
  const constant = board.map((row) => row.map(() => 1));
  const maxPooled = poolMatrix(board, 2, 2).map((row) => row.map((cell) => cell.value));
  const constantPooled = poolMatrix(constant, 2, 2).map((row) => row.map((cell) => cell.value));
  const averagePooled = [0, 2].map((row) => [0, 2].map((col) => (
    board[row][col] + board[row][col + 1] + board[row + 1][col] + board[row + 1][col + 1]
  ) / 4));
  return {
    maxPooled,
    constantPooled,
    averagePooled,
    indistinguishableFromConstant: JSON.stringify(maxPooled) === JSON.stringify(constantPooled),
  };
}

export function globalPoolComparison({ side = 7, spike = 9 } = {}) {
  const cells = side * side;
  return {
    side,
    cells,
    sparse: { globalMax: spike, globalAverage: spike / cells },
    diffuse: { globalMax: 1, globalAverage: 1 },
    maxGradientCells: 1,
    averageGradientEach: 1 / cells,
  };
}
