import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Steps } from '../_shared/notebook';
import {
  TOY, WHISPER, buildSpeechLab, melSpectrogram, synthesize, tokenBudget,
} from './speechAudioModel.js';

const fmt = (v, d = 3) => v.toFixed(d);
const pct = (v, d = 0) => `${(v * 100).toFixed(d)}%`;

export default function SpeechAudioModels() {
  const [hopMs, setHopMs] = useState(10);
  const [windowMs, setWindowMs] = useState(25);
  const [snrDb, setSnrDb] = useState(20);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildSpeechLab, []);

  const { samples, segments } = useMemo(
    () => synthesize({ snrDb: snrDb >= 30 ? Infinity : snrDb }),
    [snrDb],
  );
  const mel = useMemo(
    () => melSpectrogram(samples, { windowMs, hopMs }),
    [samples, windowMs, hopMs],
  );
  const budget = tokenBudget({ hopMs, downsample: 2 });
  const burst = segments.find((s) => s.kind === 'burst');
  const framesInsideBurst = mel.centreMs.filter(
    (centre) => centre >= burst.startMs && centre < burst.endMs,
  ).length;

  const W = 800; const H = 300; const L = 56; const R = 16; const T = 30; const B = 44;
  const plotW = W - L - R;
  const plotH = H - T - B;
  const durationMs = segments[segments.length - 1].endMs;
  const x = (ms) => L + (ms / durationMs) * plotW;
  const cellW = Math.max(1.5, plotW / mel.logMel.length);
  const cellH = plotH / TOY.melBins;
  const flat = mel.logMel.flat();
  const lo = Math.min(...flat);
  const hi = Math.max(...flat);
  const colour = (v) => {
    const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo || 1)));
    return `rgb(${Math.round(10 + 240 * t)}, ${Math.round(24 + 160 * t * t)}, ${Math.round(64 + 120 * (1 - t))})`;
  };
  const budgetText = lab.budgets.map((row) => (
    `${row.label}: ${row.tokensPerSecond} tokens/s, ${Math.round(row.tokens)} per 30 s`
  )).join(' · ');
  const noiseText = lab.noise.map((row) => (
    `${Number.isFinite(row.snrDb) ? `${row.snrDb} dB` : 'clean'}: ${pct(row.accuracy)}`
  )).join(' · ');
  const windowText = lab.windows.map((row) => (
    `${row.windowMs} ms window: ${row.frequencyResolutionHz} Hz resolution, valley ratio ${fmt(row.valleyRatio, 2)}`
  )).join(' · ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Speech and audio models"
        title="16,000 samples in, 50 tokens a second out"
        note={`Exact seeded toy, honestly disclosed: a synthetic waveform (seed ${TOY.seed}, 16 kHz) of formant-shaped vowel segments a-i-u-a-e with one planted 30 ms noise burst between i and u, so ground truth is known. The STFT and ${TOY.melBins}-band mel filterbank are really computed (Hann window, FFT, triangular mel filters, log energy); the toy filterbank is smaller than Whisper's 80 bands to keep the picture legible. CTC probabilities are exact dynamic programming on planted emissions, and WER is exact edit distance. This is not a trained recogniser and not Whisper: Whisper numbers quoted (16 kHz, 25 ms window, 10 ms hop, 80 mel bins, 30 s window, stride-2 stem halving 3,000 frames to 1,500 encoder positions) are the published front end of Radford et al. 2022, and no accuracy benchmark is claimed. Neighbours: omni-multimodal architectures (where speech joins the other token streams), BPE tokenizer (the text tokens a decoder emits), transformer (the encoder-decoder doing the reading and writing).`}
      >
        <Steps items={[
          { title: 'Audio is too long to read raw', body: 'One second at 16 kHz is 16,000 numbers; a 30 s clip is 480,000. Attention over raw samples is out of the question, so every speech model first compresses time: short overlapping windows become frames (100 per second at a 10 ms hop), each frame summarised into mel bands that space frequency the way hearing does, then an encoder downsamples further. Whisper lands at 50 encoder positions per second. That rate, not the sample rate, is the token budget speech spends in a context window.', pass: true },
          { title: 'Window and hop are a resolution budget', body: 'A longer analysis window resolves closer frequencies but smears time; a shorter window tracks fast events but merges nearby formants. The hop decides how often you look: step wider than a short consonant and no frame centre lands inside it. These are not preprocessing details, they decide what evidence the model ever sees, and no encoder depth recovers a segment the front end stepped over.', pass: true },
          { title: 'Alignment is the hidden variable', body: 'Frames arrive every 10 ms, characters do not. CTC handles this by letting the model emit a label or a blank per frame and summing probability over every path that collapses to the transcript: repeats merge, blanks separate repeats and absorb silence. Encoder-decoder models like Whisper instead let cross-attention learn the alignment while a text decoder writes tokens autoregressively. Either way, decoding is a search over transcripts, not a per-frame vote: greedy frame-wise argmax can drop a double letter that beam search keeps.', pass: true },
          { title: 'WER is an edit count, not a percentage of anything bounded', body: 'Word error rate is substitutions plus deletions plus insertions, divided by reference words. Insertions have no ceiling, so a hallucinated tail on a short reference pushes WER past 100%, and the same absolute errors look four times worse on a two-word clip than on an eight-word one. Compare WER only at matched reference lengths and segmentation, and always ask which of S, D and I moved.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`Log-mel spectrogram of the planted waveform at ${windowMs} ms window and ${hopMs} ms hop: ${mel.logMel.length} frames, ${framesInsideBurst} frame centres inside the 30 ms burst segment`}>
          {mel.logMel.map((row, frameIdx) => row.map((value, band) => (
            <rect key={`${frameIdx}-${band}`}
              x={L + (frameIdx / mel.logMel.length) * plotW}
              y={T + (TOY.melBins - 1 - band) * cellH}
              width={cellW + 0.5} height={cellH + 0.5} fill={colour(value)} />
          )))}
          {segments.map((segment) => (
            <g key={`${segment.label}-${segment.startMs}`}>
              <line x1={x(segment.startMs)} y1={T} x2={x(segment.startMs)} y2={T + plotH}
                stroke="#f8fafc" strokeWidth="1" opacity="0.55" />
              <text x={x((segment.startMs + segment.endMs) / 2)} y={T + plotH + 18}
                fontSize="13" textAnchor="middle" fill="#334155">{segment.label}</text>
              <text x={x((segment.startMs + segment.endMs) / 2)} y={T + plotH + 34}
                fontSize="10.5" textAnchor="middle" fill="#64748b">{`${segment.ms} ms`}</text>
            </g>
          ))}
          <text x={L} y={T - 10} fontSize="12.5" fill="#334155">
            {`log-mel spectrogram, ${mel.logMel.length} frames x ${TOY.melBins} bands (toy filterbank; Whisper uses 80) · white lines are planted segment boundaries · burst t is 30 ms`}
          </text>
          <text x={L - 8} y={T + 12} fontSize="11" textAnchor="end" fill="#475569">8 kHz</text>
          <text x={L - 8} y={T + plotH} fontSize="11" textAnchor="end" fill="#475569">0</text>
        </svg>

        <div className="grid gap-4 md:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm">
            {`Hop = ${hopMs} ms (${1000 / hopMs} frames/s, ${budget.tokensPerSecond} tokens/s after x2 downsampling)`}
            <input type="range" min="5" max="40" step="5" value={hopMs}
              onChange={(e) => setHopMs(Number(e.target.value))} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {`Window = ${windowMs} ms (${1000 / windowMs} Hz frequency resolution)`}
            <input type="range" min="5" max="50" step="5" value={windowMs}
              onChange={(e) => setWindowMs(Number(e.target.value))} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {`Noise SNR = ${snrDb >= 30 ? 'clean' : `${snrDb} dB`}`}
            <input type="range" min="-5" max="30" step="5" value={snrDb}
              onChange={(e) => setSnrDb(Number(e.target.value))} />
          </label>
        </div>
        <p className="text-sm">
          {`At these settings ${framesInsideBurst} frame centre${framesInsideBurst === 1 ? '' : 's'} land inside the 30 ms burst, and a 30 s clip costs ${Math.round(budget.tokens)} encoder tokens (${budget.tokensPerSecond}/s), so a 128k context holds about ${fmt(budget.minutesInContext(128000), 1)} minutes of audio before any text. Drag the hop to 40 ms and watch the burst thin to a single smeared frame.`}
        </p>

        <Readouts columns={3} items={[
          {
            label: 'Token budget: sample rate to context cost',
            value: budgetText,
            detail: `Whisper's published front end: ${WHISPER.sampleRate} Hz, ${WHISPER.windowMs} ms windows every ${WHISPER.hopMs} ms, ${WHISPER.melBins} mel bins, fixed ${WHISPER.windowSeconds} s windows padded with silence, then a stride-2 convolution stem. That is 480,000 samples -> 3,000 mel frames (240,000 log-mel values) -> 1,500 encoder positions, 50 per second, 20 ms of audio per position. Removing the downsampling doubles positions and quadruples one attention layer's score entries (2.25M to 9M per 30 s window); aggressive hop plus downsampling reaches 6.25 tokens/s but each token must summarise 160 ms, longer than many consonants. Speech in an omni model is priced exactly like this against the same context as text and image tokens.`,
          },
          {
            label: 'Window length: frequency resolution bought with time smear',
            value: windowText,
            detail: 'Two planted tones at 300 and 420 Hz, a close formant pair. Valley ratio is spectral power between the peaks relative to the lower peak: near 1 the window merged them into one blob, near 0 they are cleanly separated. A 5 ms window (200 Hz resolution) cannot separate them at all; the standard 25 ms window (40 Hz) resolves them with valley ratio 0.19. The cost is symmetric: that 25 ms window also averages over most of a 30 ms burst, and a 50 ms window averages over the burst plus its neighbours. There is no free resolution, only a choice of which axis to blur.',
          },
          {
            label: 'Hop size: stepping over short phonemes',
            value: lab.hops.map((row) => `hop ${row.hopMs} ms: ${row.framesInside} frame centres in the 30 ms burst, peak log-energy ${fmt(row.burstPeakLogEnergy, 2)}`).join(' · '),
            detail: 'Same waveform, same 25 ms window, only the hop changes. At 10 ms three frame centres land in the burst and its peak frame is nearly as energetic as the vowels; at 20 or 40 ms a single centre lands inside, off-peak, and peak burst energy drops by about a decade of power. A model cannot transcribe evidence its front end sampled once, smeared. This is why streaming and low-latency designs that raise the hop pay first in short consonants, and why frame rate is an accuracy decision disguised as a compute decision.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'CTC: greedy drops the double letter, beam keeps it',
            value: `planted emissions, ${lab.ctc.frames} frames each preferring l (0.60) over blank (0.37): greedy transcript "${lab.ctc.greedy.transcript}", beam best "${lab.ctc.beamBest.transcript}" with probability ${fmt(lab.ctc.beamBest.probability)}; exact P(l) = ${fmt(Math.exp(lab.ctc.logProbSingle))}, P(ll) = ${fmt(Math.exp(lab.ctc.logProbDouble))}`,
            detail: 'Every frame argmax is l, so greedy collapse merges the run into one l: a repeat label needs a blank between its two occurrences, and greedy never emits one. But probability mass tells the other story: paths with a blank somewhere between two l runs sum to 0.383, nearly four times the 0.098 of single-l paths. Prefix beam search, which tracks blank-ending and non-blank-ending mass separately, finds ll. The exact forward DP over the blank-interleaved target (verified against brute-force path enumeration in the model tests) is also the training loss: CTC maximises total path mass for the transcript, never committing to one alignment.',
          },
          {
            label: 'WER can exceed 100%, and short references inflate it',
            value: lab.werExamples.map((row) => `${row.label}: S${row.substitutions} D${row.deletions} I${row.insertions} over ${row.referenceWords} reference words, WER ${pct(row.wer)}`).join(' · '),
            detail: 'Insertions are unbounded, so a decoder that hallucinates a four-word tail after "thank you" scores 200% WER on that clip while the same tail on a forty-word reference would add ten points. Deleting everything caps at 100%; inserting does not cap at all. Report S, D and I separately, match segmentation when comparing systems, and be suspicious of WER averaged over clips of wildly different lengths: the denominator is doing quiet work in every comparison.',
          },
          {
            label: 'Noise: measured template-matching degradation',
            value: `vowel accuracy by SNR (30 planted vowel frames, clean mel templates): ${noiseText}`,
            detail: 'A deliberately simple recogniser: nearest clean log-mel template by cosine similarity, so degradation is measured against planted labels rather than asserted. It is perfect clean and at 10 dB, then falls to 90% at 0 dB and 73% at -5 dB, where noise power exceeds signal power. Real models buy robustness with training data augmentation and context, but the shape is the lesson: front-end features degrade gracefully, then quickly, and the errors concentrate where formants are closest. Drag the SNR slider and watch the spectrogram fill in from the top bands down.',
          },
        ]}
        />
        <Formula lines={[
          'STFT: X[m,k] = sum_n x[n + m*hop] * hann[n] * exp(-2*pi*i*k*n / N_fft); frame rate = 1000 / hop_ms',
          'Mel: S[m,b] = log10(sum_k M_b[k] * |X[m,k]|^2), M_b triangular filters spaced on mel(f) = 2595*log10(1 + f/700)',
          'Frequency resolution ~ 1000 / window_ms Hz; time smear ~ window_ms; the product is the trade-off',
          'Tokens: frames/s = 1000/hop_ms; encoder tokens/s = frames/s / downsample; Whisper: 100/2 = 50, 1500 per 30 s',
          'CTC collapse: merge consecutive repeats, then delete blanks; a repeat label needs a blank between occurrences',
          'CTC loss: -log sum over paths collapsing to target of prod_t p(path_t | frame_t), computed by forward DP',
          'WER = (S + D + I) / reference words; insertions unbounded, so WER can exceed 1',
        ]}
        />
        <Note tone="accent" label="Check" title="Your CTC model transcribes the double letter in a word as a single letter, yet per-frame posteriors look confident for that letter at every frame. Is the model underconfident, and would lowering the blank threshold fix it?">
          <p>{showAnswer
            ? 'Confidence is not the problem; decoding is. On this page every frame preferred l at 0.60 over blank at 0.37, greedy still returned one l, and the exact transcript probabilities were P(ll) = 0.383 against P(l) = 0.098. A repeat needs a blank between occurrences, and per-frame argmax never emits one when the label wins every frame. There is no blank threshold in greedy CTC to lower: the fix is search that sums path mass per transcript, prefix beam search tracking blank-ending versus non-blank-ending mass, ideally with a language model rescoring candidates. Check the beam first, then the emissions: if beam also returns one letter, the model really has not learned to spend a blank frame on the repeat, which is a training-data or label-unit question, not a decoding knob.'
            : 'Ask what path a double letter requires, and whether per-frame argmax can ever produce it.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../omni-multimodal-architectures">multimodal and omni models</a>{' '}
          (speech tokens beside image and text tokens, and the latency budget they share),{' '}
          <a href="../tokenizer-bpe">BPE tokenizer</a>{' '}
          (the text units a speech decoder writes, and why fertility prices its output), and{' '}
          <a href="../transformer">transformer</a>{' '}
          (the encoder-decoder whose cross-attention replaces CTC alignment in Whisper-style models).
        </p>
      </Plate>
    </div>
  );
}
