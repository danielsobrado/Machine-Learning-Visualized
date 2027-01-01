import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  aliasDemo, applyWindow, binFrequency, buildFourierLab, complex, cosineTone,
  dft, euler, fftOperationCounts, leakage, magnitudes, modulus, rotate,
} from './fourierModel.js';

const fmt = (v, d = 3) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));
const sci = (v) => (v === 0 ? '0' : v.toExponential(2));
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const N = 32;
const FS = 100;

export default function ComplexFourier() {
  const lab = useMemo(buildFourierLab, []);
  const [angleDeg, setAngleDeg] = useState(90);
  const [cycles, setCycles] = useState(3);
  const [windowKind, setWindowKind] = useState('rect');
  const [aliasFreq, setAliasFreq] = useState(70);
  const [fftExponent, setFftExponent] = useState(10);
  const [showAnswer, setShowAnswer] = useState(false);

  const z = complex(3, 4);
  const theta = (angleDeg * Math.PI) / 180;
  const rotated = rotate(z, theta);
  const phasor = euler(theta);

  const spectrum = dft(applyWindow(cosineTone(N, cycles), windowKind));
  const mags = magnitudes(spectrum);
  const peakMag = Math.max(...mags);
  const leak = leakage(N, cycles, windowKind);
  const alias = aliasDemo(aliasFreq, FS, 32);
  const fft = fftOperationCounts(2 ** fftExponent);

  // Complex plane: z, its rotation, and the unit phasor doing it.
  const plane = (v) => 180 + v * 26;
  const planeY = (v) => 150 - v * 26;

  // Spectrum bars over all N bins (mirror half included on purpose).
  const barW = 600 / N;
  const barH = (m) => (peakMag === 0 ? 0 : (m / peakMag) * 190);

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Complex numbers and Fourier: rotation as multiplication, the DFT as a change of basis, aliasing, leakage, windowing and the convolution theorem"
        title="Rotation is multiplication, frequency is a basis"
        note="Exact toy with known ground truth, nothing sampled and no seed: planted cosine and complex-exponential tones whose DFTs are known in closed form, so every bin, identity and error below is computed, not estimated. Conventions: forward DFT X[k] = sum_n x[n] e^{-2 pi i k n / N} with no scaling, inverse carries the 1/N, so Parseval reads sum |x|^2 = (1/N) sum |X|^2 and an integer-cycle unit cosine peaks at exactly N/2 in two mirror bins. Bin k at sample rate fs is frequency k*fs/N up to Nyquist and (k-N)*fs/N above it. Hann means the periodic window 0.5 - 0.5 cos(2 pi n / N). Leakage is measured on a complex tone (one peak, no mirror to confuse the count); the chart shows the real cosine. Neighbours: RoPE (this rotation applied to query/key pairs), speech-audio models (STFT and mel features built from windowed DFTs), Conv2D (convolution, which the DFT turns into a product)."
      >
        <Steps items={[
          { title: 'A complex number is a point; multiplying rotates it', body: `Write z = a + bi with i^2 = -1, or in polar form z = r e^{i theta} where r = |z| is the modulus and theta the argument. Euler: e^{i theta} = cos theta + i sin theta, so e^{i pi} = -1 exactly (computed: ${fmt(lab.eulerPi.re, 6)} + ${fmt(lab.eulerPi.im, 6)}i, the imaginary part is floating-point residue). Multiplication adds arguments and multiplies moduli: multiplying by e^{i theta} rotates by theta without changing length, multiplying by r e^{i theta} also scales by r. Take z = 3 + 4i: |z| = ${fmt(lab.zModulus, 0)}, argument ${fmt(lab.zArgumentDeg, 1)} degrees. Rotate by 90 degrees (multiply by i) and it lands on (${fmt(lab.zRotated90.re, 0)}, ${fmt(lab.zRotated90.im, 0)}): same length 5, quarter turn. The conjugate z* = 3 - 4i mirrors across the real axis, and z z* = ${fmt(lab.zTimesConjugate.re, 0)} = |z|^2, purely real. That one fact -- rotation is multiplication -- is the whole engine: RoPE rotates query/key pairs by position-dependent angles exactly this way, and every Fourier basis vector is a phasor e^{i theta} turning at a fixed rate.`, pass: true },
          { title: 'Roots of unity: N phasors that tile the circle, and an orthogonal basis', body: `The Nth roots of unity e^{2 pi i k / N} for k = 0..N-1 are N phasors evenly spaced on the unit circle; for N=8 they sit every 45 degrees and sum to exactly zero. As vectors over n = 0..N-1, the turning phasors e_k[n] = e^{2 pi i k n / N} form a basis, and an orthogonal one: the inner product of e_j and e_k is N when j = k and exactly 0 otherwise. Computed for N=16, the largest off-diagonal inner product is ${sci(lab.orthogonality16.maxOffDiagonal)} -- floating-point residue, not leakage. Orthogonality is why the DFT is a change of basis like the ones in the linear algebra lessons, just with complex entries: coordinates in the frequency basis, recoverable exactly because the basis vectors do not overlap. Change of basis, QR and SVD all ask "coordinates along which directions?"; the DFT answers "along phasors turning at k cycles per window".`, pass: true },
          { title: 'The DFT: project onto each turning phasor', body: `X[k] = sum_n x[n] e^{-2 pi i k n / N} correlates the signal with the phasor turning at k cycles per window (the minus sign makes a matching tone stand still and add up). Plant a unit cosine completing exactly 3 cycles in N=16 samples: the DFT is ${fmt(lab.tonePeak, 0)} at bin 3, ${fmt(lab.toneMirror, 0)} at bin 13, and below 1e-14 everywhere else. Two bins because a real cosine is half e^{i theta} plus half e^{-i theta}: bin 13 is frequency -3 cycles, the mirror. In general a real signal obeys conjugate symmetry X[N-k] = X[k]* (measured mirror error ${sci(lab.symmetry.maxMirrorError)}), and the self-mirror bins DC (k=0, the mean times N) and Nyquist (k=N/2) are forced real. Bin k at sample rate fs is frequency k fs/N for k <= N/2 and (k-N) fs/N above: at fs=100, N=16, bin 3 is ${fmt(binFrequency(3, 16, 100), 2)} Hz and bin 13 is ${fmt(binFrequency(13, 16, 100), 2)} Hz. The inverse DFT with its 1/N reconstructs the signal to ${sci(lab.roundTrip)}, and Parseval balances energy exactly: sum |x|^2 = ${fmt(lab.parsevalTone.timeEnergy, 0)} = (1/N) sum |X|^2 = ${fmt(lab.parsevalTone.freqEnergy, 0)}. Nothing is approximated; a DFT is a lossless redescription.`, pass: true },
          { title: 'Aliasing: above Nyquist, the samples lie with a straight face', body: `Sampling at fs can only represent frequencies up to Nyquist, fs/2. A cosine at ${fmt(lab.alias70.freq, 0)} Hz sampled at fs=${fmt(lab.alias70.sampleRate, 0)} Hz produces samples identical to a ${fmt(lab.alias70.alias, 0)} Hz cosine: measured maximum difference over 32 samples is ${sci(lab.alias70.maxSampleDifference)}, floating-point residue. Not similar -- identical. No algorithm looking only at the samples can tell 70 from 30, or from 130 (which also folds to 30), because the information distinguishing them never entered the data. The fold is exact arithmetic: reduce f modulo fs, reflect anything above fs/2. This is why anti-alias filters exist before sampling and before downsampling (stride in a Conv2D aliases the same way), and why a spectrum peak is only ever a claim modulo fs. Drag the frequency slider past 50 Hz and watch the alias walk back down while the sample difference stays at residue level.`, pass: true },
          { title: 'Leakage: a tone between bins smears across all of them', body: `The DFT basis only contains integer cycles per window. A complex tone at exactly 8 cycles in N=64 lands on one bin: peak ${fmt(lab.leakInteger.peakMagnitude, 0)}, energy outside the peak ${sci(lab.leakInteger.outsideShare)}. Move it to 8.5 cycles -- halfway between bins, the worst case -- and the rectangular window (no window) leaks: peak falls to ${fmt(lab.leakHalfRect.peakMagnitude, 1)}, ${pct(lab.leakHalfRect.outsideMainLobeShare)} of the energy sits outside the peak bin and its two neighbours, and the largest far sidelobe is only ${fmt(-lab.leakHalfRect.farSidelobeDb, 1)} dB below the peak. That smear is spectral leakage: the finite window chops the tone, the chop is a discontinuity the basis must spend many bins describing, and a quiet tone near a loud one drowns in its sidelobes. Speech models window every STFT frame for exactly this reason. Note the failure is not noise or rounding; it is the exact DFT of a tone the basis cannot represent sparsely.`, pass: true },
          { title: 'Windowing trades main-lobe width for sidelobe level', body: `Tapering the signal with a Hann window before the DFT softens the chop. Same 8.5-cycle tone, N=64: far sidelobe drops from ${fmt(lab.leakHalfRect.farSidelobeDb, 1)} dB to ${fmt(lab.leakHalfHann.farSidelobeDb, 1)} dB and energy outside the main lobe falls from ${pct(lab.leakHalfRect.outsideMainLobeShare)} to ${pct(lab.leakHalfHann.outsideMainLobeShare)}. The price is measured too: the peak drops to ${fmt(lab.leakHalfHann.peakMagnitude, 1)} (Hann coherent gain 0.5 -- amplitudes must be rescaled), and even a perfectly integer tone, which rectangular put on one bin, now spreads: peak ${fmt(lab.leakIntegerHann.peakMagnitude, 0)} instead of 64, adjacent bins at ${fmt(lab.leakIntegerHann.adjacentRatio, 2)} of the peak, a third of the energy off the peak bin. Wider main lobe, lower sidelobes: two tones closer than the main lobe merge, but a quiet tone far from a loud one survives. Choosing a window is choosing which error you can afford; there is no free resolution.`, pass: true },
          { title: 'Convolution becomes multiplication, and the FFT makes it cheap', body: `Circular convolution (indices wrapping modulo N) diagonalises under the DFT: DFT(x (*) h) = DFT(x) * DFT(h) pointwise. With x = [1,2,3,0,...] and h = [1,1,0,...] at N=8, direct circular convolution gives [${lab.circular.join(', ')}] and the DFT route agrees to ${sci(lab.convMaxDifference)}. The wrap matters: delay x by 7 with a kernel at index 7 and circular convolution wraps the tail to the front, [${lab.wrapCircular.join(', ')}], while linear convolution keeps it at the end, [${lab.wrapLinear.slice(0, 10).join(', ')}, ...]. Zero-padding to length at least len(x)+len(h)-1 is what makes the circular result equal the linear one -- skip it and the wrap contaminates the start, a classic FFT-convolution bug. Cost, counting complex multiplications: direct DFT is N^2, radix-2 FFT is (N/2) log2 N butterflies. At N=1024 that is ${lab.fft1024.dftMultiplications.toLocaleString('en-US')} against ${lab.fft1024.fftMultiplications.toLocaleString('en-US')}, a factor ${fmt(lab.fft1024.ratio, 1)}; at N=16 only a factor ${fmt(lab.fft16.ratio, 0)}. Radix-2 needs N a power of two (the model throws otherwise); other lengths pad or use mixed-radix. This identity plus the FFT is why large-kernel convolution, correlation and spectral features are affordable at all.`, pass: true },
        ]}
        />
        <svg viewBox="0 0 720 300" className="w-full" role="img"
          aria-label={`Complex plane: z = 3 + 4i (blue) rotated by ${fmt(angleDeg, 0)} degrees to (${fmt(rotated.re, 2)}, ${fmt(rotated.im, 2)}) (gold), same modulus 5. The unit phasor e^{i theta} is the rose arrow.`}>
          <circle cx="180" cy="150" r="130" fill="none" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 3" />
          <line x1="40" y1="150" x2="320" y2="150" stroke="#94a3b8" strokeWidth="1" />
          <line x1="180" y1="10" x2="180" y2="290" stroke="#cbd5e1" strokeWidth="1" />
          <line x1="180" y1="150" x2={plane(z.re)} y2={planeY(z.im)} stroke="#2563eb" strokeWidth="2.5" />
          <circle cx={plane(z.re)} cy={planeY(z.im)} r="4" fill="#2563eb" />
          <line x1="180" y1="150" x2={plane(rotated.re)} y2={planeY(rotated.im)} stroke="#b45309" strokeWidth="2.5" />
          <circle cx={plane(rotated.re)} cy={planeY(rotated.im)} r="4" fill="#b45309" />
          <line x1="180" y1="150" x2={plane(phasor.re * 5)} y2={planeY(phasor.im * 5)} stroke="#dc2626" strokeWidth="1.5" strokeDasharray="5 3" />
          <text x="40" y="22" fontSize="12.5" fill="#334155">
            z = 3+4i (blue, |z|=5) times e^{`{i·${fmt(angleDeg, 0)}°}`} (rose, unit length) = ({fmt(rotated.re, 2)}, {fmt(rotated.im, 2)}) (gold)
          </text>
          <text x="40" y="292" fontSize="11.5" fill="#64748b">Dashed circle: |z| = 5. Rotation moves along it; modulus never changes.</text>
        </svg>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Window">
          {['rect', 'hann'].map((kind) => (
            <button key={kind} type="button" className="ds-btn" aria-pressed={windowKind === kind}
              onClick={() => setWindowKind(kind)}>
              {kind === 'rect' ? 'Rectangular window' : 'Hann window'}
            </button>
          ))}
        </div>
        <svg viewBox="0 0 720 260" className="w-full" role="img"
          aria-label={`DFT magnitude bars for a cosine completing ${fmt(cycles, 1)} cycles in ${N} samples under a ${windowKind} window. Peak magnitude ${fmt(peakMag, 2)}. ${Number.isInteger(cycles) && windowKind === 'rect' ? 'Integer cycles: two mirror bins only.' : 'Energy spreads across bins: leakage or window main lobe.'}`}>
          {mags.map((m, k) => (
            <rect key={k} x={60 + k * barW + 1} y={220 - barH(m)} width={barW - 2} height={barH(m)}
              fill={k === leak.peakBin || k === (N - leak.peakBin) % N ? '#b45309' : '#2563eb'} />
          ))}
          <line x1="60" y1="220" x2="660" y2="220" stroke="#94a3b8" strokeWidth="1" />
          <text x="60" y="22" fontSize="12.5" fill="#334155">
            |X[k]| for cos at {fmt(cycles, 1)} cycles / {N} samples, {windowKind} window; peak {fmt(peakMag, 2)} (integer cycles + rect: N/2 = {N / 2} at bins k and N-k)
          </text>
          <text x="60" y="242" fontSize="11.5" fill="#64748b">bin 0 (DC)</text>
          <text x="330" y="242" fontSize="11.5" fill="#64748b">bin {N / 2} (Nyquist)</text>
          <text x="580" y="242" fontSize="11.5" fill="#64748b">bin {N - 1} (negative freq)</text>
        </svg>

        <ControlBench label="Fourier bench">
          <Slider label="Rotation angle (degrees)" value={angleDeg} min={-180} max={180} step={5}
            onChange={setAngleDeg} format={(v) => `${fmt(v, 0)}°`}
            help="Multiplies z = 3+4i by e^{i theta}. Watch the gold point travel the |z|=5 circle; 90 degrees lands on (-4, 3)." />
          <Slider label="Tone cycles per window" value={cycles} min={0} max={10} step={0.5}
            onChange={setCycles} format={(v) => fmt(v, 1)}
            help="Integer cycles land on bins; half-integer cycles leak worst. Compare rect against Hann at 3.5." />
          <Slider label="Tone frequency at fs=100 Hz" value={aliasFreq} min={5} max={95} step={5}
            onChange={setAliasFreq} format={(v) => `${fmt(v, 0)} Hz`}
            help="Past Nyquist (50 Hz) the alias folds back down and the samples cannot tell the difference." />
          <Slider label="FFT size N (power of two)" value={fftExponent} min={4} max={16} step={1}
            onChange={setFftExponent} format={() => `N=${fft.N}`}
            help="Direct DFT costs N^2 complex multiplications; radix-2 FFT costs (N/2) log2 N." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Rotation: (3+4i) · e^{i·${fmt(angleDeg, 0)}°}`,
            value: `= (${fmt(rotated.re, 3)}, ${fmt(rotated.im, 3)}), modulus ${fmt(modulus(rotated), 6)} (unchanged from 5)`,
            detail: `Phasor e^{i theta} = (${fmt(phasor.re, 3)}, ${fmt(phasor.im, 3)}), unit length. Reference: 90° gives (-4, 3); conjugate z* gives z·z* = 25.`,
          },
          {
            label: `Spectrum: ${fmt(cycles, 1)} cycles, N=${N}, ${windowKind} window`,
            value: `Peak |X| = ${fmt(peakMag, 3)}; complex-tone leakage: ${pct(leak.outsideMainLobeShare)} of energy outside peak±1 bins, far sidelobe ${leak.farSidelobeDb < -100 ? 'at residue level' : `${fmt(leak.farSidelobeDb, 1)} dB`}`,
            detail: `Reference N=64, 8.5 cycles: rect far sidelobe ${fmt(lab.leakHalfRect.farSidelobeDb, 1)} dB, Hann ${fmt(lab.leakHalfHann.farSidelobeDb, 1)} dB; integer tone Hann adjacent ratio ${fmt(lab.leakIntegerHann.adjacentRatio, 2)} (wider main lobe).`,
          },
          {
            label: `Aliasing and FFT cost`,
            value: `${fmt(aliasFreq, 0)} Hz at fs=100 aliases to ${fmt(alias.alias, 0)} Hz${alias.aliased ? ' (above Nyquist 50)' : ' (no aliasing)'}; sample difference ${sci(alias.maxSampleDifference)}. FFT N=${fft.N}: ${fft.fftMultiplications.toLocaleString('en-US')} vs DFT ${fft.dftMultiplications.toLocaleString('en-US')} multiplications, factor ${fmt(fft.ratio, 1)}`,
            detail: `70 Hz and 30 Hz give identical samples at fs=100 (difference ${sci(lab.alias70.maxSampleDifference)}); no post-hoc fix exists, only filtering before sampling.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Identities, measured (N=16, 3-cycle cosine)',
            value: `Peak bins 3 and 13 at ${fmt(lab.tonePeak, 0)} = N/2, rest < 1e-14; round-trip error ${sci(lab.roundTrip)}; Parseval ${fmt(lab.parsevalTone.timeEnergy, 0)} = ${fmt(lab.parsevalTone.freqEnergy, 0)}`,
            detail: `Basis orthogonality: diagonal 16, largest off-diagonal ${sci(lab.orthogonality16.maxOffDiagonal)}. Conjugate symmetry mirror error ${sci(lab.symmetry.maxMirrorError)}; DC and Nyquist bins real.`,
          },
          {
            label: 'Convolution theorem and wrap-around',
            value: `Circular [${lab.circular.join(', ')}] via DFT agrees to ${sci(lab.convMaxDifference)}; delay-by-7 wraps to [${lab.wrapCircular.join(', ')}] circularly vs tail at the end linearly`,
            detail: 'Zero-pad to len(x)+len(h)-1 before FFT convolution or the wrap contaminates the first samples.',
          },
          {
            label: 'Leakage numbers to remember (N=64)',
            value: `Integer 8 cycles rect: one bin, peak 64. Half-integer 8.5 rect: peak ${fmt(lab.leakHalfRect.peakMagnitude, 1)}, ${pct(lab.leakHalfRect.outsideMainLobeShare)} outside main lobe, sidelobe ${fmt(lab.leakHalfRect.farSidelobeDb, 1)} dB. Hann: sidelobe ${fmt(lab.leakHalfHann.farSidelobeDb, 1)} dB, peak ${fmt(lab.leakHalfHann.peakMagnitude, 1)}`,
            detail: 'Window choice is an error-budget choice: main-lobe width against sidelobe level, amplitude rescaling included.',
          },
        ]}
        />
        <Formula lines={[
          'Euler: e^{i theta} = cos theta + i sin theta; z = r e^{i theta}, z* = r e^{-i theta}, z z* = r^2; multiply = add angles, multiply moduli',
          `DFT: X[k] = sum_n x[n] e^{-2 pi i k n / N}; inverse x[n] = (1/N) sum_k X[k] e^{2 pi i k n / N}; round-trip error ${sci(lab.roundTrip)} at N=16`,
          `Parseval: sum |x|^2 = (1/N) sum |X|^2 (${fmt(lab.parsevalTone.timeEnergy, 0)} = ${fmt(lab.parsevalTone.freqEnergy, 0)} for the planted tone); real x: X[N-k] = X[k]*, DC and Nyquist real`,
          `Bin frequency: k fs/N for k <= N/2, (k-N) fs/N above; alias fold: f mod fs reflected into [0, fs/2]; 70 Hz at fs=100 reads as 30 Hz, sample difference ${sci(lab.alias70.maxSampleDifference)}`,
          `Leakage/window (N=64, 8.5 cycles): rect sidelobe ${fmt(lab.leakHalfRect.farSidelobeDb, 1)} dB vs Hann ${fmt(lab.leakHalfHann.farSidelobeDb, 1)} dB; Hann integer-tone adjacent ratio ${fmt(lab.leakIntegerHann.adjacentRatio, 2)}, coherent gain 0.5`,
          `Convolution: DFT(x (*) h) = DFT(x)·DFT(h) for circular (*); pad to len(x)+len(h)-1 for linear. Cost: DFT N^2 vs FFT (N/2) log2 N; N=1024: ${lab.fft1024.dftMultiplications.toLocaleString('en-US')} vs ${lab.fft1024.fftMultiplications.toLocaleString('en-US')}`,
        ]}
        />
        <Note tone="accent" label="Check" title="A spectrum at fs=100 Hz shows a clean peak at 30 Hz. A colleague concludes the signal contains a 30 Hz tone and, seeing energy in every bin, that the recording is noisy. What are the two mistakes?">
          <p>{showAnswer
            ? `First, 30 Hz is only the alias: 70 Hz (or 130 Hz) sampled at 100 Hz gives identical samples, measured difference ${sci(lab.alias70.maxSampleDifference)}, so without an anti-alias filter before sampling the peak's true frequency is unknowable from the data. Second, energy in every bin is what a single clean tone between bins does: at 8.5 cycles in N=64 with no window, ${pct(lab.leakHalfRect.outsideMainLobeShare)} of its energy lies outside the main lobe and sidelobes reach ${fmt(lab.leakHalfRect.farSidelobeDb, 1)} dB. That is leakage from the finite window, not noise. A Hann window cuts the far sidelobe to ${fmt(lab.leakHalfHann.farSidelobeDb, 1)} dB at the price of a wider main lobe and half the peak height.`
            : 'Ask what else folds onto 30 Hz at this sample rate, and what a single tone halfway between two bins looks like.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../rope">RoPE</a>{' '}
          (this rotation applied to query/key pairs, with a wavelength spectrum),{' '}
          <a href="../speech-audio-models">speech-audio models</a>{' '}
          (windowed DFT frames, STFT and mel features), and{' '}
          <a href="../conv2d">Conv2D</a>{' '}
          (convolution and stride aliasing in image form).
        </p>
      </Plate>
    </div>
  );
}
