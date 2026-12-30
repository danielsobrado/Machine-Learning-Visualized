import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import {
  baumWelchExperiment, decode, durationExperiment, evaluate,
  identifiabilityExperiment, trueParams, underflowExperiment,
} from './hmmModel.js';

const fmt = (v, d = 2) => v.toFixed(d);
const pct = (v) => `${(v * 100).toFixed(0)}%`;
const INIT_LABELS = ['near-truth init', 'permuted init', 'symmetric init'];

export default function HiddenMarkovModels() {
  const [emissionMatch, setEmissionMatch] = useState(0.55);
  const [selfTransition, setSelfTransition] = useState(0.85);
  const [length, setLength] = useState(60);
  const [seed, setSeed] = useState(7);
  const [initChoice, setInitChoice] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  const params = useMemo(
    () => trueParams({ emissionMatch, selfTransition }),
    [emissionMatch, selfTransition],
  );
  const decoded = useMemo(
    () => decode({ seed, length, params }),
    [seed, length, params],
  );
  const metrics = useMemo(
    () => evaluate({ reps: 200, seed, length, emissionMatch, selfTransition }),
    [seed, length, emissionMatch, selfTransition],
  );
  const bw = useMemo(
    () => baumWelchExperiment({ seed, emissionMatch, selfTransition }),
    [seed, emissionMatch, selfTransition],
  );
  const ident = useMemo(
    () => identifiabilityExperiment({ seed, length, emissionMatch, selfTransition }),
    [seed, length, emissionMatch, selfTransition],
  );
  const duration = useMemo(
    () => durationExperiment({ seed, emissionMatch }),
    [seed, emissionMatch],
  );
  const underflow = useMemo(
    () => underflowExperiment({ seed, emissionMatch, selfTransition }),
    [seed, emissionMatch, selfTransition],
  );
  const chosenInit = [bw.good, bw.permuted, bw.symmetric][initChoice];

  // Chart: smoothed posterior heatmap (state x time), gold markers on the
  // planted true state, white Viterbi path. Where the white path leaves
  // the brightest cell, joint and marginal decoding disagree.
  const W = 720; const H = 300; const padL = 64; const padR = 16;
  const padT = 34; const rowH = 62; const obsY = padT + 3 * rowH + 26;
  const cellW = (W - padL - padR) / length;
  const cx = (t) => padL + (t + 0.5) * cellW;
  const cy = (s) => padT + s * rowH + rowH / 2;
  const stateColors = ['#2563eb', '#059669', '#c026d3'];
  const viterbiPath = decoded.viterbiPath
    .map((s, t) => `${t === 0 ? 'M' : 'L'}${cx(t).toFixed(1)},${cy(s).toFixed(1)}`)
    .join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Hidden Markov models"
        title="The best path is not the best guess at each step"
        note="An exact discrete-state toy: three hidden states, three symbols, state k emitting symbol k with probability 0.55 at the defaults and staying put with probability 0.85, truth planted and seeded. Forward-backward, filtering and Viterbi are exact given the parameters, and every accuracy is measured over 200 seeded sequences against known states. At the defaults smoothing recovers about 65% of states, filtering 59%, Viterbi 61% — and the Viterbi path disagrees with the most likely state at each time at about 21% of positions, because a joint path and a per-step marginal answer different questions. Baum-Welch estimates parameters and inherits EM caveats: labels are arbitrary, symmetric inits strand, identical emission rows make states unidentifiable, and dwell times are forced geometric. Disclosed simplifications: discrete symbols, symmetric planted parameters, known state count. Neighbours: markov-chains, kalman-filter, em-gaussian-mixtures, state-space-models."
      >
        <Steps items={[
          { title: 'Forward-backward is exact bookkeeping', body: 'The forward pass carries P(state, observations so far), the backward pass carries the likelihood of the future given each state, and their product is the smoothed marginal. Scaling each row keeps the arithmetic finite on any length; the log-likelihood is the sum of the log scale factors.', pass: true },
          { title: 'Three decoders, three questions', body: 'Filtering asks for the state given the past only, smoothing given everything, Viterbi for the single most likely joint path. Smoothing wins per-step accuracy because it uses future symbols; Viterbi can still pick a state that is not the marginal winner at that time, and at the defaults it does so at about a fifth of positions.', pass: true },
          { title: 'Baum-Welch is EM, with EM failure modes', body: 'Alternate expected state counts with parameter re-estimation and likelihood climbs monotonically — to a local optimum whose state names are arbitrary. A permuted start converges to the permuted model at identical likelihood; a symmetric start never breaks symmetry and strands about 38 nats below.', pass: true },
          { title: 'What the model cannot say', body: 'Identical emission rows make observations silent: the posterior sits exactly at the stationary distribution. Dwell times are geometric with mode one however sticky the chain, so a planted minimum dwell of five is unrepresentable. And the naive unscaled forward recursion underflows to exactly zero before step 700.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Smoothed posterior heatmap over three states and time, gold markers on the planted true state, white Viterbi path, and the observation symbols below">
          <text x={padL} y={20} fontSize="12" fill="#0f172a">smoothed posterior P(state | all symbols); gold dot = planted truth; white line = Viterbi path</text>
          {[0, 1, 2].map((s) => (
            <g key={s}>
              <text x={padL - 8} y={cy(s) + 4} textAnchor="end" fontSize="12" fill="#334155">{`state ${s}`}</text>
              {decoded.smoothed.map((row, t) => (
                <rect key={t} x={padL + t * cellW} y={padT + s * rowH + 3}
                  width={Math.max(cellW - 0.5, 1)} height={rowH - 6}
                  fill={stateColors[s]} opacity={0.06 + 0.9 * row[s]} />
              ))}
            </g>
          ))}
          <path d={viterbiPath} fill="none" stroke="#ffffff" strokeWidth="2.5" />
          <path d={viterbiPath} fill="none" stroke="#0f172a" strokeWidth="0.8" strokeDasharray="3 3" />
          {decoded.states.map((s, t) => (
            <circle key={t} cx={cx(t)} cy={cy(s)} r="3" fill="#f59e0b" stroke="#92400e" strokeWidth="0.8" />
          ))}
          <text x={padL - 8} y={obsY + 4} textAnchor="end" fontSize="12" fill="#334155">symbol</text>
          {decoded.observations.map((o, t) => (
            <text key={t} x={cx(t)} y={obsY + 4} textAnchor="middle" fontSize="11" fill={stateColors[o]}>{o}</text>
          ))}
          <text x={padL} y={H - 8} fontSize="11" fill="#475569">t=0</text>
          <text x={W - padR} y={H - 8} textAnchor="end" fontSize="11" fill="#475569">{`t=${length - 1}`}</text>
        </svg>

        <div className="grid gap-4 md:grid-cols-3">
          <Slider label="Emission match probability" value={emissionMatch} min={0.36} max={0.95} step={0.01} format={(v) => fmt(v)}
            help="How loudly each state announces itself. Near 1/3 the symbols are almost silent; near 1 the state is nearly observed." onChange={setEmissionMatch} />
          <Slider label="Self-transition probability" value={selfTransition} min={0.4} max={0.98} step={0.01} format={(v) => fmt(v)}
            help="Stickiness of the hidden chain. Higher means longer dwells and more for smoothing to borrow from neighbours." onChange={setSelfTransition} />
          <Slider label="Sequence length (chart and Monte Carlo)" value={length} min={30} max={120} step={10} format={(v) => v.toFixed(0)}
            help="Steps per sequence. Accuracy per step barely moves; the chart gets denser." onChange={setLength} />
          <Slider label="Baum-Welch initialisation shown" value={initChoice} min={0} max={2} step={1} format={(v) => INIT_LABELS[v]}
            help="Which fitted model the Baum-Welch readout reports: near-truth, permuted, or symmetric start, same planted sequence." onChange={setInitChoice} />
          <Slider label="Seed" value={seed} min={1} max={20} step={1} format={(v) => v.toFixed(0)}
            help="Every readout replays from this seed; paired experiments share streams." onChange={setSeed} />
        </div>

        <Readouts columns={3} items={[
          {
            label: 'Three decoders against planted truth (200 sequences)',
            value: `filter ${pct(metrics.filterAccuracy)} · smooth ${pct(metrics.smoothAccuracy)} · Viterbi ${pct(metrics.viterbiAccuracy)}`,
            detail: 'At the defaults (emission match 0.55, self-transition 0.85) filtering recovers about 59% of states, smoothing about 65%, Viterbi about 61%. Smoothing wins because future symbols disambiguate the present; that margin is unavailable online, exactly as with the Kalman smoother. Viterbi beats filtering but loses to per-step marginal argmax, because it optimises joint path probability, not per-step correctness.',
          },
          {
            label: 'Joint path vs per-step marginal: disagreement',
            value: `differ at ${pct(metrics.disagreementRate)} of positions · chart sequence ${pct(decoded.disagreement)}`,
            detail: 'The Viterbi state is not the smoothed argmax at about 21% of positions at the defaults, rising to about 47% when emission match drops to 0.40 and falling to about 1% at 0.90. Neither is buggy: the marginal winner at each time need not form a plausible joint path, and the best joint path need not win each marginal. Report which question you answered; scoring a Viterbi path per-step against a marginal decoder is a category error.',
          },
          {
            label: 'What the sliders buy',
            value: `log-likelihood/step ${fmt(metrics.logLikelihoodPerStep, 3)} · true switch rate ${pct(metrics.switchRate)}`,
            detail: 'Raising emission match from 0.40 to 0.90 lifts smoothed accuracy from about 45% to about 94% and collapses disagreement. Raising self-transition to 0.97 lifts smoothed accuracy to about 84% at the default emission, because long dwells let neighbours vote. Weak emissions plus a jumpy chain is the hard corner: there the posterior is honestly diffuse and no decoder manufactures certainty.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: `Baum-Welch, ${INIT_LABELS[initChoice]} (1,000 symbols, 80 iterations)`,
            value: `log-likelihood ${fmt(chosenInit.logLikelihood, 1)} · fitted stay ${fmt(chosenInit.fittedSelfTransition)} · aligned accuracy ${pct(chosenInit.alignedAccuracy)}`,
            detail: 'From a near-truth start Baum-Welch reaches log-likelihood about −1058.5 with fitted self-transition about 0.91 against a planted 0.85 — and that fitted likelihood beats the planted parameters themselves (about −1068.3) by roughly 10 nats on the same data. EM maximises likelihood, not closeness to truth; a better likelihood than truth is expected finite-sample behaviour, not a discovery.',
          },
          {
            label: 'Label switching: names are arbitrary',
            value: `permuted init log-likelihood ${fmt(bw.permuted.logLikelihood, 1)} · raw accuracy ${pct(bw.permuted.rawAccuracy)} · aligned ${pct(bw.permuted.alignedAccuracy)}`,
            detail: 'Permuting the initialisation converges to the permuted model at identical likelihood to six decimals. Raw accuracy against planted labels collapses to about 14% while accuracy after the best relabelling matches the near-truth fit at about 67%. State 0 is not a thing in the world until you anchor it with labelled data or constraints; comparing fitted states across runs without alignment compares names, not models.',
          },
          {
            label: 'Symmetric trap and the price of restarts',
            value: `symmetric log-likelihood ${fmt(bw.symmetric.logLikelihood, 1)} · 8 random restarts best ${fmt(bw.bestRestartLogLikelihood, 1)}, worst ${fmt(bw.worstRestartLogLikelihood, 1)}, ${bw.reachedBest} of 8 near best`,
            detail: 'Identical emission rows and uniform transitions never break symmetry: every posterior stays uniform, the M-step returns the same parameters, and the fit strands about 38 nats below the good optimum — the HMM twin of the identical-init trap in EM mixtures. An anti-sticky start does reach a near-equal basin (about −1060.0) given iterations. Random restarts spread over about 28 nats and only 2 of 8 land within a nat of the best restart, so restarts are a budget line, not a ritual.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Identifiability: silent emissions',
            value: `max posterior deviation from stationary ${ident.maxDeviation.toExponential(1)} · log-likelihood ${fmt(ident.logLikelihood, 1)}`,
            detail: 'Replace every emission row by their average and observations carry zero information about the state: filtered and smoothed posteriors sit exactly at the stationary distribution (deviation at machine precision) whatever was observed, and the likelihood depends only on symbol counts through the shared row. Near-identical rows are the practical version: states are weakly identified, posteriors barely move, and Baum-Welch can split or merge them without likelihood protest.',
          },
          {
            label: 'Geometric dwell vs planted minimum dwell',
            value: `planted mean dwell ${fmt(duration.meanDwell, 1)} · geometric P(dwell < 5) ${pct(duration.geometricBelowMin)} vs planted 0% · TV distance ${fmt(duration.totalVariation)}`,
            detail: 'An HMM dwell is geometric: P(dwell = d) = a^(d−1)(1−a), mode at one however sticky. Plant a semi-Markov truth with minimum dwell five and mean about 7.6, match the mean with a = 0.87, and the geometric still puts about 43% of dwells below five and 13% at exactly one, where the truth has none; total variation distance is about 0.56. Baum-Welch fitted on such data (fitted stay about 0.74) implies about 70% of dwells below the planted minimum. If durations matter, use an explicit-duration (semi-Markov) model; no transition matrix repairs the shape.',
          },
          {
            label: 'Underflow: naive forward dies, scaled does not',
            value: `denormal at step ${underflow.firstDenormalStep} · exactly zero at step ${underflow.firstZeroStep} · scaled log-likelihood ${fmt(underflow.scaledLogLikelihood, 1)} over ${underflow.length} symbols`,
            detail: 'Unscaled forward probabilities shrink by roughly the per-step predictive probability each step: on the seeded 2,000-symbol sequence they go denormal near step 662 and hit exactly zero near step 696, after which every posterior is 0/0. Scaled forward-backward returns a finite log-likelihood (about −1.08 per symbol) for the same data, and log-space Viterbi never materialises the tiny probabilities at all. Scaling is not an optimisation; it is what makes the algorithm exist past a few hundred steps.',
          },
        ]}
        />
        <Formula lines={[
          'Forward: αₜ(j) ∝ Bⱼ(yₜ) Σᵢ αₜ₋₁(i) Aᵢⱼ, renormalised each step; log-likelihood = Σₜ log(scaleₜ)',
          'Backward: βₜ(i) = Σⱼ Aᵢⱼ Bⱼ(yₜ₊₁) βₜ₊₁(j) / scaleₜ₊₁;  smoothed γₜ ∝ αₜ · βₜ',
          'Viterbi: δₜ(j) = log Bⱼ(yₜ) + maxᵢ [δₜ₋₁(i) + log Aᵢⱼ] — best joint path, not best marginal',
          'Baum-Welch: re-estimate A, B from expected counts ξ, γ; likelihood monotone, optimum local, labels arbitrary',
          'Dwell: P(dwell = d) = a^(d−1)(1−a) — geometric, mode at 1, whatever a is',
        ]}
        />
        <Note tone="accent" label="Check" title="Viterbi gives the most likely state at each time step, so its path should match the smoothed argmax. True?">
          <p>{showAnswer
            ? 'False. Viterbi maximises the probability of the whole path jointly; smoothed argmax maximises each marginal separately. At the defaults they disagree at about 21% of positions, and the marginal decoder is more accurate per step (about 65% vs 61%) while the Viterbi path is the more plausible single story. Choose by the loss you actually pay: per-step labels want marginals, a coherent segmentation wants the joint path — and say which you shipped.'
            : 'Use the disagreement readout before answering.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../markov-chains">Markov chains</a>,{' '}
          <a href="../kalman-filter">Kalman filter</a>,{' '}
          <a href="../em-gaussian-mixtures">EM + Gaussian mixtures</a> and{' '}
          <a href="../state-space-models">state-space models</a>.
        </p>
      </Plate>
    </div>
  );
}
