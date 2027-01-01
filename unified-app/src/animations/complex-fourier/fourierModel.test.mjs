import assert from 'node:assert/strict';
import test from 'node:test';
import {
  add, aliasDemo, aliasFrequency, argument, binFrequency, buildFourierLab,
  circularConvolution, complex, conjugate, conjugateSymmetry, convolutionViaDft,
  cosineTone, dft, euler, fftOperationCounts, fromPolar, idft, leakage,
  linearConvolution, magnitudes, modulus, multiply, orthogonality, parseval,
  rotate, rootsOfUnity, roundTripError, windowWeights,
} from './fourierModel.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;
const closeComplex = (z, re, im, tol = 1e-9) => close(z.re, re, tol) && close(z.im, im, tol);

test('Euler identity and polar form', () => {
  assert.ok(closeComplex(euler(Math.PI), -1, 0, 1e-12));
  assert.ok(closeComplex(euler(Math.PI / 2), 0, 1, 1e-12));
  assert.ok(closeComplex(fromPolar(5, Math.atan2(4, 3)), 3, 4, 1e-12));
  assert.equal(modulus(complex(3, 4)), 5);
  assert.ok(close((argument(complex(3, 4)) * 180) / Math.PI, 53.13010235415598, 1e-9));
});

test('multiplication rotates and scales; conjugate gives modulus squared', () => {
  const z = complex(3, 4);
  assert.ok(closeComplex(rotate(z, Math.PI / 2), -4, 3, 1e-12));
  assert.ok(close(modulus(rotate(z, 0.7)), 5, 1e-12));
  assert.ok(closeComplex(multiply(z, conjugate(z)), 25, 0, 1e-12));
  assert.ok(closeComplex(add(z, conjugate(z)), 6, 0, 1e-12));
  // Two rotations compose by adding angles.
  const twice = rotate(rotate(z, 0.3), 0.4);
  assert.ok(closeComplex(twice, rotate(z, 0.7).re, rotate(z, 0.7).im, 1e-12));
});

test('roots of unity sit on the unit circle and sum to zero', () => {
  const roots = rootsOfUnity(8);
  for (const r of roots) assert.ok(close(modulus(r), 1, 1e-12));
  const sum = roots.reduce((s, r) => add(s, r), complex(0, 0));
  assert.ok(closeComplex(sum, 0, 0, 1e-12));
  // Each root to the 8th power is 1.
  let power = complex(1, 0);
  for (let i = 0; i < 8; i += 1) power = multiply(power, roots[1]);
  assert.ok(closeComplex(power, 1, 0, 1e-9));
});

test('DFT basis is orthogonal: diagonal N, off-diagonal zero', () => {
  const { diagonal, maxOffDiagonal } = orthogonality(16);
  assert.equal(diagonal, 16);
  assert.ok(maxOffDiagonal < 1e-12, `off-diagonal ${maxOffDiagonal}`);
});

test('integer-cycle cosine lands on exactly two bins of N/2', () => {
  const X = dft(cosineTone(16, 3));
  const mags = magnitudes(X);
  assert.ok(close(mags[3], 8, 1e-9));
  assert.ok(close(mags[13], 8, 1e-9));
  mags.forEach((m, k) => { if (k !== 3 && k !== 13) assert.ok(m < 1e-12, `bin ${k} ${m}`); });
});

test('inverse DFT round-trips and Parseval balances', () => {
  const x = cosineTone(16, 3);
  assert.ok(roundTripError(x) < 1e-12);
  const p = parseval(x);
  assert.ok(close(p.timeEnergy, 8, 1e-9));
  assert.ok(close(p.freqEnergy, 8, 1e-9));
  assert.ok(p.difference < 1e-12);
  const mixed = [1, -2, 0.5, 3, 0, 1];
  assert.ok(roundTripError(mixed) < 1e-12);
  assert.ok(parseval(mixed).difference < 1e-12);
  const back = idft(dft(mixed));
  back.forEach((v, i) => assert.ok(closeComplex(v, mixed[i], 0, 1e-12)));
});

test('real signals: conjugate symmetry, DC and Nyquist real', () => {
  const sym = conjugateSymmetry(cosineTone(16, 3));
  assert.ok(sym.maxMirrorError < 1e-12);
  assert.ok(close(sym.dc.im, 0, 1e-12));
  assert.ok(close(sym.nyquist.im, 0, 1e-12));
  const withDc = conjugateSymmetry([2, 2, 2, 2]);
  assert.ok(closeComplex(withDc.dc, 8, 0, 1e-12));
  const alternating = conjugateSymmetry([1, -1, 1, -1]);
  assert.ok(closeComplex(alternating.nyquist, 4, 0, 1e-12));
});

test('bin frequencies: upper half is negative, Nyquist is fs/2', () => {
  assert.equal(binFrequency(0, 16, 100), 0);
  assert.equal(binFrequency(3, 16, 100), 18.75);
  assert.equal(binFrequency(8, 16, 100), 50);
  assert.equal(binFrequency(13, 16, 100), -18.75);
});

test('aliasing folds exactly: 70 Hz at fs=100 is 30 Hz in the samples', () => {
  assert.equal(aliasFrequency(70, 100), 30);
  assert.equal(aliasFrequency(130, 100), 30);
  assert.equal(aliasFrequency(30, 100), 30);
  assert.equal(aliasFrequency(50, 100), 50);
  const demo = aliasDemo(70, 100, 32);
  assert.equal(demo.aliased, true);
  assert.ok(demo.maxSampleDifference < 1e-12, `diff ${demo.maxSampleDifference}`);
  assert.equal(aliasDemo(30, 100, 32).aliased, false);
});

test('leakage: integer cycles one bin, half cycles leak, Hann trades width for sidelobes', () => {
  const integer = leakage(64, 8, 'rect');
  assert.equal(integer.peakBin, 8);
  assert.ok(close(integer.peakMagnitude, 64, 1e-9));
  assert.ok(integer.outsideShare < 1e-24);
  const halfRect = leakage(64, 8.5, 'rect');
  assert.ok(close(halfRect.peakMagnitude, 40.7478, 1e-3), `${halfRect.peakMagnitude}`);
  assert.ok(close(halfRect.outsideMainLobeShare, 0.1442, 1e-3));
  assert.ok(close(halfRect.farSidelobeDb, -13.96, 0.05), `${halfRect.farSidelobeDb}`);
  const halfHann = leakage(64, 8.5, 'hann');
  assert.ok(close(halfHann.farSidelobeDb, -30.88, 0.05), `${halfHann.farSidelobeDb}`);
  assert.ok(close(halfHann.outsideMainLobeShare, 0.0201, 1e-3));
  assert.ok(halfHann.farSidelobeDb < halfRect.farSidelobeDb - 15);
  // The price: Hann widens the main lobe even for an integer tone
  // (adjacent bins at half the peak, a third of energy off-peak)
  // and lowers the peak (coherent gain 0.5).
  const integerHann = leakage(64, 8, 'hann');
  assert.ok(close(integerHann.peakMagnitude, 32, 1e-9));
  assert.ok(close(integerHann.adjacentRatio, 0.5, 1e-9));
  assert.ok(close(integerHann.outsideShare, 1 / 3, 1e-9));
  assert.ok(close(windowWeights(64, 'hann').reduce((a, b) => a + b, 0), 32, 1e-9));
});

test('convolution theorem: DFT product equals circular convolution exactly', () => {
  const x = [1, 2, 3, 0, 0, 0, 0, 0];
  const h = [1, 1, 0, 0, 0, 0, 0, 0];
  assert.deepEqual(circularConvolution(x, h), [1, 3, 5, 3, 0, 0, 0, 0]);
  const via = convolutionViaDft(x, h);
  via.forEach((v, i) => assert.ok(close(v, [1, 3, 5, 3, 0, 0, 0, 0][i], 1e-12)));
  // Wrap-around: a delay-by-7 kernel wraps the tail to the front
  // circularly; linear convolution keeps it at the end.
  const wrapH = [0, 0, 0, 0, 0, 0, 0, 1];
  assert.deepEqual(circularConvolution(x, wrapH), [2, 3, 0, 0, 0, 0, 0, 1]);
  assert.deepEqual(linearConvolution(x, wrapH).slice(0, 10), [0, 0, 0, 0, 0, 0, 0, 1, 2, 3]);
});

test('FFT counts: N log N against N^2, radix-2 restriction enforced', () => {
  const counts = fftOperationCounts(1024);
  assert.equal(counts.dftMultiplications, 1048576);
  assert.equal(counts.fftMultiplications, 5120);
  assert.ok(close(counts.ratio, 204.8, 1e-9));
  assert.equal(fftOperationCounts(16).ratio, 8);
  assert.throws(() => fftOperationCounts(1000), RangeError);
  assert.throws(() => fftOperationCounts(1), RangeError);
});

test('lab aggregates match the numbers quoted on the page', () => {
  const lab = buildFourierLab();
  assert.equal(lab.zModulus, 5);
  assert.ok(close(lab.tonePeak, 8, 1e-9));
  assert.ok(lab.roundTrip < 1e-12);
  assert.equal(lab.alias70.alias, 30);
  assert.ok(lab.convMaxDifference < 1e-12);
  assert.equal(lab.fft1024.dftMultiplications, 1048576);
});

test('invalid inputs throw RangeError instead of returning numbers', () => {
  assert.throws(() => argument(complex(0, 0)), RangeError);
  assert.throws(() => fromPolar(-1, 0), RangeError);
  assert.throws(() => dft([]), RangeError);
  assert.throws(() => dft([1, Number.NaN]), RangeError);
  assert.throws(() => cosineTone(16, -1), RangeError);
  assert.throws(() => windowWeights(16, 'blackman'), RangeError);
  assert.throws(() => aliasFrequency(70, 0), RangeError);
  assert.throws(() => aliasFrequency(-5, 100), RangeError);
  assert.throws(() => binFrequency(16, 16, 100), RangeError);
  assert.throws(() => circularConvolution([1, 2], [1]), RangeError);
  assert.throws(() => conjugateSymmetry([complex(1, 1), complex(0, 0)]), RangeError);
  assert.throws(() => rootsOfUnity(0), RangeError);
});
