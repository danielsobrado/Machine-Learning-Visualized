// Exact complex-number and DFT toy. Conventions, stated once and used
// everywhere on the page:
//   z = re + i*im, i^2 = -1, e^{i*theta} = cos(theta) + i*sin(theta).
//   Forward DFT (no scaling): X[k] = sum_n x[n] * e^{-2*pi*i*k*n/N}.
//   Inverse DFT carries the 1/N: x[n] = (1/N) sum_k X[k] e^{+2*pi*i*k*n/N}.
//   Parseval under this convention: sum_n |x[n]|^2 = (1/N) sum_k |X[k]|^2.
//   Bin k of a length-N DFT sampled at fs is frequency k*fs/N for
//   k <= N/2 and (k-N)*fs/N above it (negative frequencies).
//   Hann window is the periodic form w[n] = 0.5 - 0.5*cos(2*pi*n/N).
// Everything is closed-form arithmetic on planted tones; nothing is
// sampled and there is no seed. Invalid inputs throw RangeError rather
// than returning a plausible-looking number.

function finite(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite number, got ${value}`);
  }
  return value;
}

function positiveInt(value, name, min = 1) {
  if (!Number.isInteger(value) || value < min) {
    throw new RangeError(`${name} must be an integer >= ${min}, got ${value}`);
  }
  return value;
}

export function complex(re, im = 0) {
  return { re: finite(re, 're'), im: finite(im, 'im') };
}

function asComplex(value, name = 'value') {
  if (typeof value === 'number') return complex(value, 0);
  if (value && typeof value === 'object') return complex(value.re, value.im ?? 0);
  throw new RangeError(`${name} must be a number or {re, im}, got ${value}`);
}

export function add(a, b) {
  const x = asComplex(a, 'a'); const y = asComplex(b, 'b');
  return { re: x.re + y.re, im: x.im + y.im };
}

export function multiply(a, b) {
  const x = asComplex(a, 'a'); const y = asComplex(b, 'b');
  return { re: x.re * y.re - x.im * y.im, im: x.re * y.im + x.im * y.re };
}

export function conjugate(z) {
  const x = asComplex(z, 'z');
  return { re: x.re, im: -x.im };
}

export function modulus(z) {
  const x = asComplex(z, 'z');
  return Math.hypot(x.re, x.im);
}

export function argument(z) {
  const x = asComplex(z, 'z');
  if (x.re === 0 && x.im === 0) {
    throw new RangeError('argument of 0 is undefined: the zero vector points nowhere');
  }
  return Math.atan2(x.im, x.re);
}

export function fromPolar(r, theta) {
  finite(r, 'r'); finite(theta, 'theta');
  if (r < 0) throw new RangeError(`modulus r must be >= 0, got ${r}`);
  return { re: r * Math.cos(theta), im: r * Math.sin(theta) };
}

export function euler(theta) {
  finite(theta, 'theta');
  return { re: Math.cos(theta), im: Math.sin(theta) };
}

// Multiplying by e^{i*theta} rotates by theta and scales by 1;
// multiplying by r*e^{i*theta} rotates by theta and scales by r.
export function rotate(z, theta) {
  return multiply(z, euler(theta));
}

export function rootsOfUnity(N) {
  positiveInt(N, 'N');
  return Array.from({ length: N }, (_, k) => euler((2 * Math.PI * k) / N));
}

function signalArray(x, name = 'x') {
  if (!Array.isArray(x) || x.length === 0) {
    throw new RangeError(`${name} must be a non-empty array`);
  }
  return x.map((v, i) => asComplex(v, `${name}[${i}]`));
}

export function dft(x) {
  const signal = signalArray(x);
  const N = signal.length;
  return Array.from({ length: N }, (_, k) => {
    let sum = { re: 0, im: 0 };
    for (let n = 0; n < N; n += 1) {
      sum = add(sum, multiply(signal[n], euler((-2 * Math.PI * k * n) / N)));
    }
    return sum;
  });
}

export function idft(X) {
  const spectrum = signalArray(X, 'X');
  const N = spectrum.length;
  return Array.from({ length: N }, (_, n) => {
    let sum = { re: 0, im: 0 };
    for (let k = 0; k < N; k += 1) {
      sum = add(sum, multiply(spectrum[k], euler((2 * Math.PI * k * n) / N)));
    }
    return { re: sum.re / N, im: sum.im / N };
  });
}

export function magnitudes(X) {
  return signalArray(X, 'X').map(modulus);
}

// Inner products of the DFT basis vectors e_k[n] = e^{2*pi*i*k*n/N}:
// <e_j, e_k> = N when j = k and exactly 0 otherwise. Returns the
// largest off-diagonal magnitude actually computed (floating point
// residue, ~1e-14) beside the diagonal.
export function orthogonality(N) {
  positiveInt(N, 'N', 2);
  let maxOffDiagonal = 0;
  for (let j = 0; j < N; j += 1) {
    for (let k = 0; k < N; k += 1) {
      if (j === k) continue;
      let sum = { re: 0, im: 0 };
      for (let n = 0; n < N; n += 1) {
        sum = add(sum, euler((2 * Math.PI * (k - j) * n) / N));
      }
      maxOffDiagonal = Math.max(maxOffDiagonal, modulus(sum));
    }
  }
  return { diagonal: N, maxOffDiagonal };
}

export function parseval(x) {
  const signal = signalArray(x);
  const spectrum = dft(signal);
  const timeEnergy = signal.reduce((s, v) => s + v.re ** 2 + v.im ** 2, 0);
  const freqEnergy = spectrum.reduce((s, v) => s + v.re ** 2 + v.im ** 2, 0) / signal.length;
  return { timeEnergy, freqEnergy, difference: Math.abs(timeEnergy - freqEnergy) };
}

export function roundTripError(x) {
  const signal = signalArray(x);
  const back = idft(dft(signal));
  return Math.max(...signal.map((v, i) => modulus({ re: v.re - back[i].re, im: v.im - back[i].im })));
}

// Real cosine completing `cycles` full periods across N samples.
// Integer cycles land exactly on DFT bins; half-integer cycles leak.
export function cosineTone(N, cycles, amplitude = 1, phase = 0) {
  positiveInt(N, 'N', 2); finite(cycles, 'cycles');
  finite(amplitude, 'amplitude'); finite(phase, 'phase');
  if (cycles < 0) throw new RangeError(`cycles must be >= 0, got ${cycles}`);
  return Array.from({ length: N }, (_, n) => amplitude * Math.cos((2 * Math.PI * cycles * n) / N + phase));
}

// Complex exponential tone: one-sided, so leakage has a single peak
// and no mirror bin to confuse the measurement.
export function complexTone(N, cycles, amplitude = 1) {
  positiveInt(N, 'N', 2); finite(cycles, 'cycles'); finite(amplitude, 'amplitude');
  if (cycles < 0) throw new RangeError(`cycles must be >= 0, got ${cycles}`);
  return Array.from({ length: N }, (_, n) => {
    const e = euler((2 * Math.PI * cycles * n) / N);
    return { re: amplitude * e.re, im: amplitude * e.im };
  });
}

export function windowWeights(N, kind) {
  positiveInt(N, 'N', 2);
  if (kind === 'rect') return Array.from({ length: N }, () => 1);
  if (kind === 'hann') {
    return Array.from({ length: N }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N));
  }
  throw new RangeError(`unknown window "${kind}": use "rect" or "hann"`);
}

export function applyWindow(x, kind) {
  const signal = signalArray(x);
  const w = windowWeights(signal.length, kind);
  return signal.map((v, i) => ({ re: v.re * w[i], im: v.im * w[i] }));
}

// Leakage of a complex tone under a window, measured from the DFT:
// peak bin/magnitude, the share of spectral energy outside the peak
// bin, the adjacent-bin magnitude ratio (main-lobe width proxy) and
// the largest magnitude at circular distance >= 3 bins from the peak
// relative to the peak, in dB (sidelobe level). Hann trades a wider
// main lobe (higher adjacent ratio, more energy outside the single
// peak bin) for far lower sidelobes.
export function leakage(N, cycles, kind = 'rect') {
  const spectrum = dft(applyWindow(complexTone(N, cycles), kind));
  const mags = magnitudes(spectrum);
  let peakBin = 0;
  for (let k = 1; k < N; k += 1) if (mags[k] > mags[peakBin]) peakBin = k;
  const peak = mags[peakBin];
  const totalEnergy = mags.reduce((s, m) => s + m * m, 0);
  const outsideShare = 1 - (peak * peak) / totalEnergy;
  const mainLobeEnergy = [-1, 0, 1].reduce(
    (s, d) => s + mags[(peakBin + d + N) % N] ** 2, 0,
  );
  const outsideMainLobeShare = 1 - mainLobeEnergy / totalEnergy;
  const adjacent = Math.max(mags[(peakBin + 1) % N], mags[(peakBin - 1 + N) % N]);
  let farMax = 0;
  for (let k = 0; k < N; k += 1) {
    const dist = Math.min(Math.abs(k - peakBin), N - Math.abs(k - peakBin));
    if (dist >= 3) farMax = Math.max(farMax, mags[k]);
  }
  return {
    peakBin,
    peakMagnitude: peak,
    outsideShare,
    outsideMainLobeShare,
    adjacentRatio: adjacent / peak,
    farSidelobeDb: farMax === 0 ? -Infinity : 20 * Math.log10(farMax / peak),
    magnitudes: mags,
  };
}

// Signed frequency of bin k: bins above N/2 are negative frequencies.
export function binFrequency(k, N, sampleRate) {
  positiveInt(N, 'N', 2); finite(sampleRate, 'sampleRate');
  if (!Number.isInteger(k) || k < 0 || k >= N) {
    throw new RangeError(`bin k must be an integer in [0, ${N}), got ${k}`);
  }
  if (sampleRate <= 0) throw new RangeError(`sampleRate must be > 0, got ${sampleRate}`);
  return (k <= N / 2 ? k : k - N) * (sampleRate / N);
}

// For a real signal X[N-k] = conjugate(X[k]); DC (k=0) and, for even
// N, Nyquist (k=N/2) are their own mirrors and must be real.
export function conjugateSymmetry(x) {
  const signal = signalArray(x);
  if (signal.some((v) => v.im !== 0)) {
    throw new RangeError('conjugate symmetry is a property of real signals: imaginary parts must be 0');
  }
  const X = dft(signal);
  const N = signal.length;
  let maxMirrorError = 0;
  for (let k = 1; k < N; k += 1) {
    const mirror = conjugate(X[k]);
    maxMirrorError = Math.max(
      maxMirrorError,
      modulus({ re: X[N - k].re - mirror.re, im: X[N - k].im - mirror.im }),
    );
  }
  return {
    dc: X[0],
    nyquist: N % 2 === 0 ? X[N / 2] : null,
    maxMirrorError,
    spectrum: X,
  };
}

// A tone above Nyquist (fs/2) is indistinguishable in the samples
// from its fold into [0, fs/2]. For a cosine the sampled values are
// exactly equal, not approximately.
export function aliasFrequency(freq, sampleRate) {
  finite(freq, 'freq'); finite(sampleRate, 'sampleRate');
  if (freq < 0) throw new RangeError(`freq must be >= 0, got ${freq}`);
  if (sampleRate <= 0) throw new RangeError(`sampleRate must be > 0, got ${sampleRate}`);
  const folded = freq % sampleRate;
  return folded <= sampleRate / 2 ? folded : sampleRate - folded;
}

export function aliasDemo(freq, sampleRate, samples = 32) {
  positiveInt(samples, 'samples', 2);
  const alias = aliasFrequency(freq, sampleRate);
  let maxSampleDifference = 0;
  const original = [];
  const folded = [];
  for (let n = 0; n < samples; n += 1) {
    const a = Math.cos((2 * Math.PI * freq * n) / sampleRate);
    const b = Math.cos((2 * Math.PI * alias * n) / sampleRate);
    original.push(a); folded.push(b);
    maxSampleDifference = Math.max(maxSampleDifference, Math.abs(a - b));
  }
  return {
    freq, sampleRate, nyquist: sampleRate / 2, alias,
    aliased: freq > sampleRate / 2, maxSampleDifference, original, folded,
  };
}

function realArray(x, name) {
  if (!Array.isArray(x) || x.length === 0) {
    throw new RangeError(`${name} must be a non-empty array`);
  }
  return x.map((v, i) => finite(v, `${name}[${i}]`));
}

// Circular convolution wraps indices modulo N; linear convolution
// does not. The DFT product theorem is about the circular one.
export function circularConvolution(x, h) {
  const a = realArray(x, 'x'); const b = realArray(h, 'h');
  if (a.length !== b.length) {
    throw new RangeError(`circular convolution needs equal lengths, got ${a.length} and ${b.length}`);
  }
  const N = a.length;
  return Array.from({ length: N }, (_, n) => {
    let sum = 0;
    for (let m = 0; m < N; m += 1) sum += a[m] * b[(n - m + N) % N];
    return sum;
  });
}

export function linearConvolution(x, h) {
  const a = realArray(x, 'x'); const b = realArray(h, 'h');
  const out = Array.from({ length: a.length + b.length - 1 }, () => 0);
  for (let i = 0; i < a.length; i += 1) {
    for (let j = 0; j < b.length; j += 1) out[i + j] += a[i] * b[j];
  }
  return out;
}

export function convolutionViaDft(x, h) {
  const a = realArray(x, 'x'); const b = realArray(h, 'h');
  if (a.length !== b.length) {
    throw new RangeError(`DFT convolution needs equal lengths, got ${a.length} and ${b.length}`);
  }
  const X = dft(a); const H = dft(b);
  return idft(X.map((v, k) => multiply(v, H[k]))).map((v) => v.re);
}

// Operation counts under a stated convention: direct DFT does N^2
// complex multiplications; radix-2 FFT does (N/2)*log2(N) butterflies,
// one complex multiplication each. Radix-2 requires N a power of 2.
export function fftOperationCounts(N) {
  positiveInt(N, 'N', 2);
  const log2N = Math.log2(N);
  if (!Number.isInteger(log2N)) {
    throw new RangeError(`radix-2 FFT requires N a power of 2, got ${N} (pad or use a mixed-radix FFT)`);
  }
  return {
    N,
    log2N,
    dftMultiplications: N * N,
    fftButterflies: (N / 2) * log2N,
    fftMultiplications: (N / 2) * log2N,
    ratio: (N * N) / ((N / 2) * log2N),
  };
}

export function buildFourierLab() {
  const z = complex(3, 4);
  const tone = cosineTone(16, 3);
  const toneSpectrum = dft(tone);
  const convX = [1, 2, 3, 0, 0, 0, 0, 0];
  const convH = [1, 1, 0, 0, 0, 0, 0, 0];
  const circular = circularConvolution(convX, convH);
  const viaDft = convolutionViaDft(convX, convH);
  // Wrap-around made visible: same x, kernel shifted to the end.
  const wrapH = [0, 0, 0, 0, 0, 0, 0, 1];
  const wrapCircular = circularConvolution(convX, wrapH);
  const wrapLinear = linearConvolution(convX, wrapH);
  return {
    z,
    zModulus: modulus(z),
    zArgumentDeg: (argument(z) * 180) / Math.PI,
    zRotated90: rotate(z, Math.PI / 2),
    zTimesConjugate: multiply(z, conjugate(z)),
    eulerPi: euler(Math.PI),
    roots8: rootsOfUnity(8),
    orthogonality16: orthogonality(16),
    tone,
    toneMagnitudes: magnitudes(toneSpectrum),
    tonePeak: modulus(toneSpectrum[3]),
    toneMirror: modulus(toneSpectrum[13]),
    symmetry: conjugateSymmetry(tone),
    parsevalTone: parseval(tone),
    roundTrip: roundTripError(tone),
    alias70: aliasDemo(70, 100, 32),
    alias30: aliasDemo(30, 100, 32),
    leakInteger: leakage(64, 8, 'rect'),
    leakHalfRect: leakage(64, 8.5, 'rect'),
    leakHalfHann: leakage(64, 8.5, 'hann'),
    leakIntegerHann: leakage(64, 8, 'hann'),
    convX, convH, circular, viaDft,
    convMaxDifference: Math.max(...circular.map((v, i) => Math.abs(v - viaDft[i]))),
    linear: linearConvolution(convX, convH),
    wrapCircular, wrapLinear,
    fft1024: fftOperationCounts(1024),
    fft16: fftOperationCounts(16),
  };
}
