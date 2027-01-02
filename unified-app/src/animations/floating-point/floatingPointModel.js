// Exact floating-point model. JavaScript numbers are fp64, so fp16,
// bf16 and fp32 are simulated: every arithmetic result is rounded to
// the target format with round-to-nearest-even before the next step.
// fp32 rounding agrees with Math.fround (pinned in tests); the generic
// rounder divides by a power-of-two step, which is exact in fp64, so
// tie detection is exact for the values used here. Overflow returns
// Infinity and underflow returns a subnormal or zero: both are
// reported, never silently capped. Invalid inputs throw RangeError.
//
// Conventions: machine epsilon is the gap from 1 to the next float
// (2^-mantissaBits); unit roundoff is half that. ulpAt(x) is the
// spacing above |x|; just below a power of two the spacing is half.

export const FORMATS = Object.freeze({
  fp16: { id: 'fp16', label: 'fp16', exponentBits: 5, mantissaBits: 10 },
  bf16: { id: 'bf16', label: 'bf16', exponentBits: 8, mantissaBits: 7 },
  fp32: { id: 'fp32', label: 'fp32', exponentBits: 8, mantissaBits: 23 },
  fp64: { id: 'fp64', label: 'fp64', exponentBits: 11, mantissaBits: 52 },
});

export const SHIPPED = Object.freeze({
  exponent: 10, // magnitude 2^10 = 1024 in the showpiece
  incrementExponent: 0, // add 2^0 = 1 at that magnitude
  sumBig: 16777216, // 2^24, fp32 exact-integer limit
  sumOnes: 1000,
  cancellationX: 1e8,
  varianceOffset: 1e6,
  logits: [1000, 999, 998],
  gradients: [2e-7, -2e-8, 1e-3],
  lossScale: 8192,
});

function requireFormat(id) {
  const format = FORMATS[id];
  if (!format) throw new RangeError(`unknown format: ${id}`);
  return format;
}

function requireFinite(value, name) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new RangeError(`${name} must be a number, got ${value}`);
  }
  return value;
}

export function formatInfo(id) {
  const { exponentBits, mantissaBits } = requireFormat(id);
  const bias = 2 ** (exponentBits - 1) - 1;
  const emin = 1 - bias;
  const emax = bias;
  return {
    id,
    exponentBits,
    mantissaBits,
    totalBits: 1 + exponentBits + mantissaBits,
    bias,
    emin,
    emax,
    epsilon: 2 ** -mantissaBits,
    unitRoundoff: 2 ** -(mantissaBits + 1),
    maxFinite: (2 - 2 ** -mantissaBits) * 2 ** emax,
    minNormal: 2 ** emin,
    minSubnormal: 2 ** (emin - mantissaBits),
    exactIntegerLimit: 2 ** (mantissaBits + 1),
    // exp(x) overflows the format once x passes log(maxFinite).
    expOverflowAt: Math.log((2 - 2 ** -mantissaBits) * 2 ** emax),
  };
}

function floorLog2(ax) {
  let e = Math.floor(Math.log2(ax));
  while (2 ** (e + 1) <= ax) e += 1;
  while (2 ** e > ax) e -= 1;
  return e;
}

export function ulpAt(x, id) {
  const info = formatInfo(id);
  requireFinite(x, 'x');
  if (!Number.isFinite(x)) throw new RangeError('ulpAt needs a finite x');
  const ax = Math.abs(x);
  if (ax < info.minNormal) return info.minSubnormal;
  return 2 ** (floorLog2(ax) - info.mantissaBits);
}

function roundTiesEven(q) {
  const floor = Math.floor(q);
  const frac = q - floor;
  if (frac > 0.5) return floor + 1;
  if (frac < 0.5) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

export function roundToFormat(x, id) {
  const info = formatInfo(id);
  requireFinite(x, 'x');
  if (!Number.isFinite(x) || x === 0) return x;
  if (id === 'fp64') return x;
  const sign = Math.sign(x);
  const ax = Math.abs(x);
  const step = ax < info.minNormal
    ? info.minSubnormal
    : 2 ** (floorLog2(ax) - info.mantissaBits);
  const rounded = roundTiesEven(ax / step) * step;
  if (rounded > info.maxFinite) return sign * Infinity;
  return sign * rounded;
}

export function isRepresentable(x, id) {
  return roundToFormat(x, id) === x;
}

// Spacing rows at magnitude 2^exponent, plus whether adding
// 2^incrementExponent survives rounding at that magnitude.
export function gapRows(exponent, incrementExponent) {
  if (!Number.isInteger(exponent) || exponent < -20 || exponent > 60) {
    throw new RangeError(`exponent out of range: ${exponent}`);
  }
  if (!Number.isInteger(incrementExponent) || incrementExponent < -40 || incrementExponent > 40) {
    throw new RangeError(`incrementExponent out of range: ${incrementExponent}`);
  }
  const magnitude = 2 ** exponent;
  const increment = 2 ** incrementExponent;
  const rows = ['fp16', 'bf16', 'fp32', 'fp64'].map((id) => {
    const info = formatInfo(id);
    const spacing = ulpAt(magnitude, id);
    const afterAdd = roundToFormat(magnitude + increment, id);
    return {
      id,
      spacing,
      relativeSpacing: spacing / magnitude,
      epsilon: info.epsilon,
      maxFinite: info.maxFinite,
      exactIntegerLimit: info.exactIntegerLimit,
      incrementSurvives: afterAdd !== magnitude,
      incrementKept: afterAdd - magnitude,
      overflowed: !Number.isFinite(roundToFormat(magnitude, id)),
    };
  });
  return { magnitude, increment, rows };
}

// Summation with every partial sum rounded to the format.
export function sumInFormat(values, id, method = 'naive') {
  requireFormat(id);
  if (!Array.isArray(values) || values.length === 0) {
    throw new RangeError('values must be a non-empty array');
  }
  values.forEach((v, i) => requireFinite(v, `values[${i}]`));
  const round = (v) => roundToFormat(v, id);
  if (method === 'naive' || method === 'sorted') {
    const ordered = method === 'sorted'
      ? [...values].sort((a, b) => Math.abs(a) - Math.abs(b))
      : values;
    let sum = 0;
    for (const v of ordered) sum = round(sum + round(v));
    return sum;
  }
  if (method === 'kahan') {
    let sum = 0;
    let compensation = 0;
    for (const v of values) {
      const y = round(round(v) - compensation);
      const t = round(sum + y);
      compensation = round(round(t - sum) - y);
      sum = t;
    }
    return sum;
  }
  if (method === 'pairwise') {
    const recurse = (list) => {
      if (list.length === 1) return round(list[0]);
      const mid = list.length >> 1;
      return round(recurse(list.slice(0, mid)) + recurse(list.slice(mid)));
    };
    return recurse(values);
  }
  throw new RangeError(`unknown summation method: ${method}`);
}

export function summationExample() {
  const values = [SHIPPED.sumBig, ...Array(SHIPPED.sumOnes).fill(1)];
  const exact = SHIPPED.sumBig + SHIPPED.sumOnes;
  const methods = ['naive', 'sorted', 'kahan', 'pairwise'].map((method) => {
    const result = sumInFormat(values, 'fp32', method);
    return { method, result, error: result - exact };
  });
  return { exact, spacingAtBig: ulpAt(SHIPPED.sumBig, 'fp32'), methods };
}

// sqrt(x+1) - sqrt(x) in fp32: subtraction of near-equal roots, versus
// the algebraically equal 1 / (sqrt(x+1) + sqrt(x)).
export function cancellationExample(x) {
  requireFinite(x, 'x');
  if (x <= 0) throw new RangeError('x must be positive');
  const round = (v) => roundToFormat(v, 'fp32');
  const rootPlus = round(Math.sqrt(round(x + 1)));
  const root = round(Math.sqrt(x));
  const naive = round(rootPlus - root);
  const stable = round(1 / round(rootPlus + root));
  const exact = 1 / (Math.sqrt(x + 1) + Math.sqrt(x));
  return {
    x, rootPlus, root, naive, stable, exact,
    naiveRelativeError: exact === 0 ? NaN : (naive - exact) / exact,
    stableRelativeError: (stable - exact) / exact,
  };
}

// Population variance of offset+1 .. offset+10 in fp32, three ways.
// Exact population variance is 8.25 whatever the offset.
export function varianceExample(offset) {
  requireFinite(offset, 'offset');
  if (offset < 0) throw new RangeError('offset must be nonnegative');
  const round = (v) => roundToFormat(v, 'fp32');
  const data = Array.from({ length: 10 }, (_, i) => offset + i + 1);
  const mean = round(sumInFormat(data, 'fp32', 'naive') / data.length);
  const meanSquare = round(
    sumInFormat(data.map((v) => round(v * v)), 'fp32', 'naive') / data.length,
  );
  const naive = round(meanSquare - round(mean * mean));
  const twoPass = round(
    sumInFormat(data.map((v) => round((v - mean) * (v - mean))), 'fp32', 'naive')
      / data.length,
  );
  let count = 0;
  let welfordMean = 0;
  let m2 = 0;
  for (const v of data) {
    count += 1;
    const delta = round(v - welfordMean);
    welfordMean = round(welfordMean + round(delta / count));
    const delta2 = round(v - welfordMean);
    m2 = round(m2 + round(delta * delta2));
  }
  const welford = round(m2 / count);
  return { offset, mean, exact: 8.25, naive, twoPass, welford, welfordMean };
}

export function logSumExp(logits) {
  if (!Array.isArray(logits) || logits.length === 0) {
    throw new RangeError('logits must be a non-empty array');
  }
  logits.forEach((v, i) => requireFinite(v, `logits[${i}]`));
  const max = Math.max(...logits);
  if (!Number.isFinite(max)) throw new RangeError('logits must be finite');
  return max + Math.log(logits.reduce((s, v) => s + Math.exp(v - max), 0));
}

export function softmaxExample(logits) {
  if (!Array.isArray(logits) || logits.length === 0) {
    throw new RangeError('logits must be a non-empty array');
  }
  logits.forEach((v, i) => requireFinite(v, `logits[${i}]`));
  const rawExps = logits.map((v) => Math.exp(v));
  const rawSum = rawExps.reduce((s, v) => s + v, 0);
  const naive = rawExps.map((v) => v / rawSum);
  const max = Math.max(...logits);
  const shifted = logits.map((v) => Math.exp(v - max));
  const shiftedSum = shifted.reduce((s, v) => s + v, 0);
  const stable = shifted.map((v) => v / shiftedSum);
  const lse = logSumExp(logits);
  return {
    logits: [...logits],
    rawExps,
    naive,
    naiveFinite: naive.every(Number.isFinite),
    stable,
    logSumExp: lse,
    // Cross-entropy for target class 0, computed without forming p.
    crossEntropyTarget0: lse - logits[0],
  };
}

// fp16 gradient storage, with and without a loss scale. Recovered
// values divide the scale back out in fp64; overflow and zeroing are
// counted, not hidden.
export function lossScalingExample(gradients, scale) {
  if (!Array.isArray(gradients) || gradients.length === 0) {
    throw new RangeError('gradients must be a non-empty array');
  }
  gradients.forEach((v, i) => requireFinite(v, `gradients[${i}]`));
  requireFinite(scale, 'scale');
  if (scale <= 0) throw new RangeError('scale must be positive');
  const rows = gradients.map((gradient) => {
    const unscaled = roundToFormat(gradient, 'fp16');
    const scaledStored = roundToFormat(gradient * scale, 'fp16');
    return {
      gradient,
      unscaled,
      unscaledRelativeError: gradient === 0 ? 0 : (unscaled - gradient) / gradient,
      scaledStored,
      recovered: scaledStored / scale,
      recoveredRelativeError: gradient === 0
        ? 0
        : (scaledStored / scale - gradient) / gradient,
    };
  });
  return {
    scale,
    rows,
    zeroedUnscaled: rows.filter((r) => r.gradient !== 0 && r.unscaled === 0).length,
    overflowedScaled: rows.filter((r) => !Number.isFinite(r.scaledStored)).length,
    fp16Max: formatInfo('fp16').maxFinite,
    largestSafeGradient: formatInfo('fp16').maxFinite / scale,
  };
}

// Dynamic loss scaling: halve and skip the step on overflow, double
// after growthInterval consecutive clean steps.
export function dynamicScaleTrace(maxGradients, initialScale, growthInterval) {
  if (!Array.isArray(maxGradients) || maxGradients.length === 0) {
    throw new RangeError('maxGradients must be a non-empty array');
  }
  maxGradients.forEach((v, i) => {
    requireFinite(v, `maxGradients[${i}]`);
    if (v < 0) throw new RangeError('maxGradients must be nonnegative');
  });
  requireFinite(initialScale, 'initialScale');
  if (initialScale <= 0) throw new RangeError('initialScale must be positive');
  if (!Number.isInteger(growthInterval) || growthInterval < 1) {
    throw new RangeError('growthInterval must be a positive integer');
  }
  const fp16Max = formatInfo('fp16').maxFinite;
  let scale = initialScale;
  let cleanStreak = 0;
  const steps = maxGradients.map((maxGradient, index) => {
    const scaledMax = maxGradient * scale;
    const overflow = !Number.isFinite(roundToFormat(scaledMax, 'fp16'));
    const scaleUsed = scale;
    if (overflow) {
      scale /= 2;
      cleanStreak = 0;
    } else {
      cleanStreak += 1;
      if (cleanStreak >= growthInterval) {
        scale *= 2;
        cleanStreak = 0;
      }
    }
    return {
      index, maxGradient, scaleUsed, scaledMax, overflow,
      skipped: overflow, nextScale: scale, fp16Max,
    };
  });
  return { steps, finalScale: scale, skippedSteps: steps.filter((s) => s.skipped).length };
}

// Repeated small updates to a weight of 1: does the stored format
// move at all, and does an fp32 master copy?
export function accumulationExample(update = -0.001, steps = 100) {
  requireFinite(update, 'update');
  if (!Number.isInteger(steps) || steps < 1) {
    throw new RangeError('steps must be a positive integer');
  }
  const run = (id) => {
    let weight = 1;
    for (let i = 0; i < steps; i += 1) weight = roundToFormat(weight + update, id);
    return weight;
  };
  return {
    update,
    steps,
    exact: 1 + steps * update,
    bf16: run('bf16'),
    fp16: run('fp16'),
    fp32: run('fp32'),
    spacingAtOne: {
      bf16: ulpAt(1, 'bf16'),
      fp16: ulpAt(1, 'fp16'),
      fp32: ulpAt(1, 'fp32'),
    },
  };
}

export function buildFloatingPointLab() {
  return {
    formats: ['fp16', 'bf16', 'fp32', 'fp64'].map(formatInfo),
    shippedGaps: gapRows(SHIPPED.exponent, SHIPPED.incrementExponent),
    atThousand: ['fp16', 'bf16', 'fp32'].map((id) => ({
      id, spacing: ulpAt(1000, id),
    })),
    summation: summationExample(),
    cancellation: cancellationExample(SHIPPED.cancellationX),
    variance: varianceExample(SHIPPED.varianceOffset),
    varianceSmallOffset: varianceExample(1e4),
    softmax: softmaxExample(SHIPPED.logits),
    softmaxUnderflow: softmaxExample([-1000, -999, -998]),
    lossScaling: lossScalingExample(SHIPPED.gradients, SHIPPED.lossScale),
    lossScalingOverflow: lossScalingExample([10], SHIPPED.lossScale),
    dynamicScale: dynamicScaleTrace(
      [0.001, 0.001, 0.001, 0.001, 10, 0.001, 0.001, 0.001, 0.001],
      SHIPPED.lossScale,
      4,
    ),
    accumulation: accumulationExample(),
    decimalSurprise: {
      sum: 0.1 + 0.2,
      equalsPointThree: 0.1 + 0.2 === 0.3,
      associativity: {
        groupedLeft: (1e16 + 1) - 1e16,
        groupedRight: 1 + (1e16 - 1e16),
      },
    },
  };
}
