// Speech / audio lesson model.
//
// Everything here is computed, nothing is decorative:
//  - a seeded synthetic waveform made of formant-shaped vowel segments and
//    one short noise burst (the planted "phonemes", ground truth known);
//  - a real STFT (Hann window, radix-2 FFT) and a real triangular mel
//    filterbank applied to it, so the spectrogram the page draws is the
//    spectrogram the numbers describe;
//  - exact CTC forward probability by dynamic programming over the
//    blank-interleaved target, greedy decoding, and prefix beam search on
//    planted emission probabilities;
//  - word error rate from a Levenshtein alignment with substitution /
//    deletion / insertion counts;
//  - token-budget arithmetic (sample rate -> frames -> encoder tokens).
//
// The toy is not a trained recogniser and not Whisper. Whisper constants
// below are the published front end of Radford et al. (2022), "Robust
// Speech Recognition via Large-Scale Weak Supervision": 16 kHz audio,
// 25 ms windows, 10 ms hop, 80 mel bins (128 in large-v3), fixed 30 s
// windows, and a stride-2 convolution stem that halves 3,000 mel frames
// to 1,500 encoder positions (50 per second). No Whisper accuracy or
// benchmark number is claimed anywhere on the page.

export const TOY = Object.freeze({
  seed: 17,
  sampleRate: 16000,
  melBins: 24, // toy filterbank size; Whisper uses 80 (see WHISPER)
  fundamentalHz: 120,
});

export const WHISPER = Object.freeze({
  sampleRate: 16000,
  windowMs: 25,
  hopMs: 10,
  melBins: 80,
  melBinsLargeV3: 128,
  windowSeconds: 30,
  stemStride: 2,
});

// Planted segment sequence: formant-shaped vowels plus one short burst.
// `label` is the ground-truth transcript unit; the burst is deliberately
// short (30 ms) so hop and window choices can erase it.
export const SEGMENTS = Object.freeze([
  { label: 'a', kind: 'vowel', ms: 220, formants: [730, 1090] },
  { label: 'i', kind: 'vowel', ms: 220, formants: [270, 2290] },
  { label: 't', kind: 'burst', ms: 30, formants: [] },
  { label: 'u', kind: 'vowel', ms: 220, formants: [300, 870] },
  { label: 'a', kind: 'vowel', ms: 220, formants: [730, 1090] },
  { label: 'e', kind: 'vowel', ms: 220, formants: [530, 1840] },
]);

export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const gaussian = (rng) => {
  // Box-Muller on the seeded stream.
  const u = Math.max(rng(), 1e-12);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

// Synthesise the planted waveform. Vowels are harmonic stacks at the
// fundamental, weighted by Gaussian resonances at the planted formants;
// the burst is seeded white noise with a fast envelope. Optional additive
// white noise at a stated SNR (dB, relative to whole-signal RMS).
export function synthesize({ seed = TOY.seed, snrDb = Infinity } = {}) {
  const sr = TOY.sampleRate;
  const rng = createRandom(seed);
  const segments = [];
  const samples = [];
  let cursorMs = 0;
  for (const segment of SEGMENTS) {
    const count = Math.round((segment.ms / 1000) * sr);
    const start = samples.length;
    for (let n = 0; n < count; n += 1) {
      const t = n / sr;
      const envelope = Math.min(1, n / (0.01 * sr), (count - n) / (0.01 * sr));
      let value = 0;
      if (segment.kind === 'burst') {
        value = gaussian(rng) * 0.9 * Math.exp(-n / (0.008 * sr));
      } else {
        for (let k = 1; k * TOY.fundamentalHz < 5000; k += 1) {
          const freq = k * TOY.fundamentalHz;
          const resonance = segment.formants.reduce(
            (sum, formant, idx) => sum
              + (idx === 0 ? 1 : 0.7) * Math.exp(-(((freq - formant) / 160) ** 2)),
            0.04,
          );
          if (resonance / k < 0.002) continue;
          value += (resonance / k) * Math.sin(2 * Math.PI * freq * t + 0.3 * k);
        }
        value *= 0.55 * envelope;
      }
      samples.push(value);
    }
    segments.push({
      ...segment,
      startMs: cursorMs,
      endMs: cursorMs + segment.ms,
      startSample: start,
      endSample: samples.length,
    });
    cursorMs += segment.ms;
  }
  if (Number.isFinite(snrDb)) {
    const rms = Math.sqrt(samples.reduce((s, v) => s + v * v, 0) / samples.length);
    const noiseRms = rms / 10 ** (snrDb / 20);
    for (let i = 0; i < samples.length; i += 1) samples[i] += gaussian(rng) * noiseRms;
  }
  return { samples, segments, sampleRate: sr, durationMs: cursorMs };
}

export function synthesizeTone(freqHz, { ms = 200, sampleRate = TOY.sampleRate } = {}) {
  const count = Math.round((ms / 1000) * sampleRate);
  return Array.from({ length: count }, (_, n) => Math.sin(2 * Math.PI * freqHz * (n / sampleRate)));
}

// Iterative radix-2 FFT (in place on real/imag arrays).
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cwr = 1;
      let cwi = 0;
      for (let j = 0; j < len / 2; j += 1) {
        const ur = re[i + j];
        const ui = im[i + j];
        const vr = re[i + j + len / 2] * cwr - im[i + j + len / 2] * cwi;
        const vi = re[i + j + len / 2] * cwi + im[i + j + len / 2] * cwr;
        re[i + j] = ur + vr;
        im[i + j] = ui + vi;
        re[i + j + len / 2] = ur - vr;
        im[i + j + len / 2] = ui - vi;
        const nextWr = cwr * wr - cwi * wi;
        cwi = cwr * wi + cwi * wr;
        cwr = nextWr;
      }
    }
  }
}

const nextPow2 = (v) => 2 ** Math.ceil(Math.log2(v));

// Short-time Fourier transform: Hann window of windowMs, hop of hopMs,
// zero-padded to the next power of two. Returns per-frame power spectra
// (bins 0..fftSize/2) with frame centre times.
export function stft(samples, { sampleRate = TOY.sampleRate, windowMs = 25, hopMs = 10 } = {}) {
  const windowSamples = Math.round((windowMs / 1000) * sampleRate);
  const hopSamples = Math.round((hopMs / 1000) * sampleRate);
  const fftSize = nextPow2(windowSamples);
  const frames = [];
  for (let start = 0; start + windowSamples <= samples.length; start += hopSamples) {
    const re = new Array(fftSize).fill(0);
    const im = new Array(fftSize).fill(0);
    for (let n = 0; n < windowSamples; n += 1) {
      const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (windowSamples - 1));
      re[n] = samples[start + n] * hann;
    }
    fft(re, im);
    const power = [];
    for (let k = 0; k <= fftSize / 2; k += 1) power.push(re[k] ** 2 + im[k] ** 2);
    frames.push({ centreMs: ((start + windowSamples / 2) / sampleRate) * 1000, power });
  }
  return { frames, fftSize, windowSamples, hopSamples, binHz: sampleRate / fftSize };
}

const hzToMel = (hz) => 2595 * Math.log10(1 + hz / 700);
const melToHz = (mel) => 700 * (10 ** (mel / 2595) - 1);

// Triangular mel filterbank: melBins filters spanning 0..Nyquist.
export function melFilterbank({ sampleRate = TOY.sampleRate, fftSize, melBins = TOY.melBins }) {
  const lowMel = hzToMel(0);
  const highMel = hzToMel(sampleRate / 2);
  const points = Array.from({ length: melBins + 2 }, (_, i) => (
    melToHz(lowMel + ((highMel - lowMel) * i) / (melBins + 1))
  ));
  const binHz = sampleRate / fftSize;
  return Array.from({ length: melBins }, (_, b) => {
    const [left, centre, right] = [points[b], points[b + 1], points[b + 2]];
    const weights = new Array(fftSize / 2 + 1).fill(0);
    for (let k = 0; k < weights.length; k += 1) {
      const freq = k * binHz;
      if (freq > left && freq <= centre) weights[k] = (freq - left) / (centre - left);
      else if (freq > centre && freq < right) weights[k] = (right - freq) / (right - centre);
    }
    return { centreHz: centre, weights };
  });
}

// Log-mel spectrogram of a waveform at the stated front-end settings.
export function melSpectrogram(samples, {
  sampleRate = TOY.sampleRate, windowMs = 25, hopMs = 10, melBins = TOY.melBins,
} = {}) {
  const { frames, fftSize, binHz } = stft(samples, { sampleRate, windowMs, hopMs });
  const bank = melFilterbank({ sampleRate, fftSize, melBins });
  const logMel = frames.map((frame) => bank.map((filter) => {
    let energy = 0;
    for (let k = 0; k < frame.power.length; k += 1) energy += filter.weights[k] * frame.power[k];
    return Math.log10(energy + 1e-12);
  }));
  return {
    logMel,
    centreMs: frames.map((f) => f.centreMs),
    melCentresHz: bank.map((f) => f.centreHz),
    fftSize,
    binHz,
  };
}

// Token budget: how a waveform's length becomes frames, then encoder
// positions after downsampling, then context. Pure arithmetic, exact.
export function tokenBudget({
  sampleRate = WHISPER.sampleRate, hopMs = WHISPER.hopMs,
  downsample = WHISPER.stemStride, seconds = WHISPER.windowSeconds,
  melBins = WHISPER.melBins,
} = {}) {
  const samples = sampleRate * seconds;
  const framesPerSecond = 1000 / hopMs;
  const frames = framesPerSecond * seconds;
  const tokensPerSecond = framesPerSecond / downsample;
  const tokens = frames / downsample;
  return {
    samples,
    framesPerSecond,
    frames,
    melValues: frames * melBins,
    tokensPerSecond,
    tokens,
    secondsPerToken: 1 / tokensPerSecond,
    // Self-attention score entries for one encoder layer over the window.
    attentionEntries: tokens * tokens,
    // Minutes of audio that fit a token context at this rate.
    minutesInContext: (contextTokens) => contextTokens / tokensPerSecond / 60,
  };
}

// ---- CTC -------------------------------------------------------------
// Alphabet convention: index 0 is blank; labels are strings, emissions
// are per-frame probability rows over [blank, ...alphabet].

export function collapsePath(path, alphabet) {
  const out = [];
  let previous = null;
  for (const symbol of path) {
    if (symbol !== 0 && symbol !== previous) out.push(alphabet[symbol - 1]);
    previous = symbol;
  }
  return out.join('');
}

export function greedyDecode(emissions, alphabet) {
  const path = emissions.map((row) => row.indexOf(Math.max(...row)));
  return { path, transcript: collapsePath(path, alphabet) };
}

// Exact CTC forward probability P(target | emissions): dynamic program
// over the blank-interleaved target, in log space.
export function ctcLogProbability(emissions, alphabet, target) {
  const extended = [0];
  for (const ch of target) {
    extended.push(alphabet.indexOf(ch) + 1, 0);
  }
  const logAdd = (a, b) => {
    if (a === -Infinity) return b;
    if (b === -Infinity) return a;
    const m = Math.max(a, b);
    return m + Math.log(Math.exp(a - m) + Math.exp(b - m));
  };
  const T = emissions.length;
  const S = extended.length;
  let alpha = new Array(S).fill(-Infinity);
  alpha[0] = Math.log(emissions[0][extended[0]]);
  if (S > 1) alpha[1] = Math.log(emissions[0][extended[1]]);
  for (let t = 1; t < T; t += 1) {
    const next = new Array(S).fill(-Infinity);
    for (let s = 0; s < S; s += 1) {
      let total = alpha[s];
      if (s - 1 >= 0) total = logAdd(total, alpha[s - 1]);
      // Skip transition: allowed unless current is blank or repeats the
      // label two states back (that repeat needs the blank between).
      if (s - 2 >= 0 && extended[s] !== 0 && extended[s] !== extended[s - 2]) {
        total = logAdd(total, alpha[s - 2]);
      }
      next[s] = total + Math.log(emissions[t][extended[s]]);
    }
    alpha = next;
  }
  if (S === 1) return alpha[0];
  return logAdd(alpha[S - 1], alpha[S - 2]);
}

// Prefix beam search: each beam entry tracks probability mass ending in
// blank and not ending in blank separately, which is what lets a repeat
// label survive. Returns the best transcript and its total probability.
export function beamDecode(emissions, alphabet, beamWidth = 8) {
  let beams = new Map([['', { blank: 1, nonBlank: 0 }]]);
  for (const row of emissions) {
    const next = new Map();
    const add = (prefix, kind, value) => {
      if (!next.has(prefix)) next.set(prefix, { blank: 0, nonBlank: 0 });
      next.get(prefix)[kind] += value;
    };
    for (const [prefix, mass] of beams) {
      const total = mass.blank + mass.nonBlank;
      add(prefix, 'blank', total * row[0]);
      alphabet.forEach((ch, i) => {
        const p = row[i + 1];
        if (prefix.endsWith(ch)) {
          // Same label again: only blank-ending mass extends the prefix;
          // non-blank mass stays (the repeat collapses).
          add(prefix + ch, 'nonBlank', mass.blank * p);
          add(prefix, 'nonBlank', mass.nonBlank * p);
        } else {
          add(prefix + ch, 'nonBlank', total * p);
        }
      });
    }
    beams = new Map([...next.entries()]
      .sort((a, b) => (b[1].blank + b[1].nonBlank) - (a[1].blank + a[1].nonBlank))
      .slice(0, beamWidth));
  }
  const ranked = [...beams.entries()]
    .map(([transcript, mass]) => ({ transcript, probability: mass.blank + mass.nonBlank }))
    .sort((a, b) => b.probability - a.probability);
  return { best: ranked[0], ranked };
}

// Planted emissions for the repeat-label trap: every frame prefers the
// label L over blank, so greedy collapse yields one L, yet the total
// probability mass of transcripts with two Ls (blank somewhere between)
// is larger. Alphabet ['l','o'] stands in for the double letter in
// "hello"; the second label is a low-probability distractor.
export function plantedRepeatEmissions(frames = 8, labelProb = 0.6) {
  const blankProb = (1 - labelProb) * 0.92;
  const otherProb = 1 - labelProb - blankProb;
  return {
    alphabet: ['l', 'o'],
    emissions: Array.from({ length: frames }, () => [blankProb, labelProb, otherProb]),
  };
}

// ---- WER -------------------------------------------------------------
// Levenshtein alignment over word arrays with S/D/I counts from one
// optimal backtrace (substitution preferred over delete+insert).
export function wordErrorRate(reference, hypothesis) {
  const R = reference.length;
  const H = hypothesis.length;
  const dp = Array.from({ length: R + 1 }, (_, i) => (
    Array.from({ length: H + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  ));
  for (let i = 1; i <= R; i += 1) {
    for (let j = 1; j <= H; j += 1) {
      dp[i][j] = Math.min(
        dp[i - 1][j - 1] + (reference[i - 1] === hypothesis[j - 1] ? 0 : 1),
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
      );
    }
  }
  let substitutions = 0;
  let deletions = 0;
  let insertions = 0;
  let i = R;
  let j = H;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0
      && dp[i][j] === dp[i - 1][j - 1] + (reference[i - 1] === hypothesis[j - 1] ? 0 : 1)) {
      if (reference[i - 1] !== hypothesis[j - 1]) substitutions += 1;
      i -= 1; j -= 1;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      deletions += 1; i -= 1;
    } else {
      insertions += 1; j -= 1;
    }
  }
  const errors = substitutions + deletions + insertions;
  return {
    substitutions,
    deletions,
    insertions,
    errors,
    referenceWords: R,
    wer: R === 0 ? (errors === 0 ? 0 : Infinity) : errors / R,
  };
}

// ---- Measured failure modes ------------------------------------------

// How many frame centres land inside the short burst segment, and the
// burst's peak frame energy relative to the vowel frames around it, as
// the hop grows. A hop longer than the segment can step over it.
export function burstCapture({ hopMs = 10, windowMs = 25, seed = TOY.seed } = {}) {
  const { samples, segments } = synthesize({ seed });
  const burst = segments.find((s) => s.kind === 'burst');
  const { logMel, centreMs } = melSpectrogram(samples, { windowMs, hopMs });
  const frameEnergy = logMel.map((row) => Math.max(...row));
  const inside = centreMs
    .map((centre, idx) => ({ centre, idx }))
    .filter(({ centre }) => centre >= burst.startMs && centre < burst.endMs);
  const vowelPeak = Math.max(...frameEnergy.filter(
    (_, idx) => centreMs[idx] < burst.startMs - 60 || centreMs[idx] > burst.endMs + 60,
  ));
  return {
    burstMs: burst.ms,
    hopMs,
    framesInside: inside.length,
    burstPeakLogEnergy: inside.length ? Math.max(...inside.map(({ idx }) => frameEnergy[idx])) : null,
    vowelPeakLogEnergy: vowelPeak,
  };
}

// Formant separation vs window length: two planted tones 300 Hz and
// 420 Hz apart-ish (a close F1 pair). Measure the spectral valley
// between the two peaks relative to the lower peak: near 1 means the
// window merged them, well below 1 means resolved.
export function formantSeparation({ windowMs = 25 } = {}) {
  const sr = TOY.sampleRate;
  const ms = 400;
  const count = Math.round((ms / 1000) * sr);
  const samples = Array.from({ length: count }, (_, n) => (
    Math.sin(2 * Math.PI * 300 * (n / sr)) + Math.sin(2 * Math.PI * 420 * (n / sr))
  ));
  const { frames, binHz } = stft(samples, { windowMs, hopMs: 10 });
  const power = frames[Math.floor(frames.length / 2)].power;
  const peakNear = (hz) => {
    const centre = Math.round(hz / binHz);
    return Math.max(...power.slice(Math.max(0, centre - 2), centre + 3));
  };
  const lowPeak = peakNear(300);
  const highPeak = peakNear(420);
  const valleyBins = power.slice(Math.round(330 / binHz), Math.round(390 / binHz) + 1);
  const valley = Math.min(...valleyBins);
  return {
    windowMs,
    binHz,
    frequencyResolutionHz: 1000 / windowMs,
    valleyRatio: valley / Math.min(lowPeak, highPeak),
  };
}

// Template-matching vowel classification under noise: clean mel templates
// per planted vowel, then classify centre frames of noisy replicates by
// nearest template (cosine on mean-centred log-mel). Accuracy is
// measured against planted labels, so SNR degradation is a number, not
// a claim.
export function vowelAccuracy({ snrDb = Infinity, replicates = 6, seed = TOY.seed } = {}) {
  const clean = synthesize({ seed });
  const cleanMel = melSpectrogram(clean.samples, {});
  const templates = new Map();
  for (const segment of clean.segments.filter((s) => s.kind === 'vowel')) {
    if (templates.has(segment.label)) continue;
    const mid = (segment.startMs + segment.endMs) / 2;
    const idx = cleanMel.centreMs.reduce(
      (best, centre, i) => (Math.abs(centre - mid) < Math.abs(cleanMel.centreMs[best] - mid) ? i : best),
      0,
    );
    templates.set(segment.label, cleanMel.logMel[idx]);
  }
  const centreVector = (row) => {
    const mean = row.reduce((s, v) => s + v, 0) / row.length;
    return row.map((v) => v - mean);
  };
  const cosine = (a, b) => {
    const dot = a.reduce((s, v, i) => s + v * b[i], 0);
    const norm = Math.sqrt(a.reduce((s, v) => s + v * v, 0) * b.reduce((s, v) => s + v * v, 0));
    return dot / norm;
  };
  const templateVectors = [...templates.entries()].map(([label, row]) => [label, centreVector(row)]);
  let correct = 0;
  let total = 0;
  for (let r = 0; r < replicates; r += 1) {
    const noisy = synthesize({ seed: seed + 100 + r, snrDb });
    const mel = melSpectrogram(noisy.samples, {});
    for (const segment of noisy.segments.filter((s) => s.kind === 'vowel')) {
      const mid = (segment.startMs + segment.endMs) / 2;
      const idx = mel.centreMs.reduce(
        (best, centre, i) => (Math.abs(centre - mid) < Math.abs(mel.centreMs[best] - mid) ? i : best),
        0,
      );
      const vector = centreVector(mel.logMel[idx]);
      const predicted = templateVectors
        .map(([label, template]) => [label, cosine(vector, template)])
        .sort((a, b) => b[1] - a[1])[0][0];
      total += 1;
      if (predicted === segment.label) correct += 1;
    }
  }
  return { snrDb, correct, total, accuracy: correct / total };
}

// Everything the page quotes, computed once at shipped settings.
export function buildSpeechLab() {
  const whisper = tokenBudget({});
  const budgets = [
    { label: 'hop 10 ms, downsample x2 (Whisper stem)', ...tokenBudget({ hopMs: 10, downsample: 2 }) },
    { label: 'hop 10 ms, no downsampling', ...tokenBudget({ hopMs: 10, downsample: 1 }) },
    { label: 'hop 20 ms, downsample x2', ...tokenBudget({ hopMs: 20, downsample: 2 }) },
    { label: 'hop 40 ms, downsample x4', ...tokenBudget({ hopMs: 40, downsample: 4 }) },
  ];
  const windows = [5, 10, 25, 50].map((windowMs) => formantSeparation({ windowMs }));
  const hops = [10, 20, 40].map((hopMs) => burstCapture({ hopMs }));
  const { alphabet, emissions } = plantedRepeatEmissions();
  const greedy = greedyDecode(emissions, alphabet);
  const beam = beamDecode(emissions, alphabet, 8);
  const ctc = {
    alphabet,
    frames: emissions.length,
    greedy,
    beamBest: beam.best,
    beamRanked: beam.ranked.slice(0, 3),
    logProbSingle: ctcLogProbability(emissions, alphabet, 'l'),
    logProbDouble: ctcLogProbability(emissions, alphabet, 'll'),
    logProbEmpty: ctcLogProbability(emissions, alphabet, ''),
  };
  const werExamples = [
    {
      label: 'one substitution in ten words',
      ...wordErrorRate(
        'the quick brown fox jumps over the lazy dog now'.split(' '),
        'the quick brown fox leaps over the lazy dog now'.split(' '),
      ),
    },
    {
      label: 'hallucinated tail on a two-word reference',
      ...wordErrorRate(['thank', 'you'], ['thank', 'you', 'for', 'watching', 'please', 'subscribe']),
    },
    {
      label: 'empty hypothesis',
      ...wordErrorRate('speech is hard'.split(' '), []),
    },
  ];
  const noise = [Infinity, 20, 10, 0, -5].map((snrDb) => vowelAccuracy({ snrDb }));
  const tone = (() => {
    const samples = synthesizeTone(1000);
    const { frames, binHz } = stft(samples, { windowMs: 25, hopMs: 10 });
    const power = frames[5].power;
    const peakBin = power.indexOf(Math.max(...power));
    const mel = melSpectrogram(samples, {});
    const melRow = mel.logMel[5];
    const peakMel = melRow.indexOf(Math.max(...melRow));
    return { peakBin, peakHz: peakBin * binHz, binHz, peakMel, peakMelHz: mel.melCentresHz[peakMel] };
  })();
  return { whisper, budgets, windows, hops, ctc, werExamples, noise, tone };
}
