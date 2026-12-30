import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import {
  TRUE_Q, TRUE_R, evaluate, misspecificationSweep, outlierExperiment,
  simulateTrack, steadyState,
} from './kalmanModel.js';

const fmt = (v, d = 2) => v.toFixed(d);
const pct = (v) => `${(v * 100).toFixed(0)}%`;
const ratioLabel = (exp) => `×${(10 ** exp).toPrecision(2)}`;

export default function KalmanFilter() {
  const [qRatioExp, setQRatioExp] = useState(-1);
  const [rRatioExp, setRRatioExp] = useState(0);
  const [gapLength, setGapLength] = useState(8);
  const [outlierSigma, setOutlierSigma] = useState(6);
  const [seed, setSeed] = useState(7);
  const [showAnswer, setShowAnswer] = useState(false);

  const qAssumed = TRUE_Q * 10 ** qRatioExp;
  const rAssumed = TRUE_R * 10 ** rRatioExp;

  const track = useMemo(() => simulateTrack({
    seed, qAssumed, rAssumed, gapLength, outlierSigma,
  }), [seed, qAssumed, rAssumed, gapLength, outlierSigma]);
  const current = useMemo(
    () => evaluate({ reps: 300, seed, qAssumed, rAssumed }),
    [seed, qAssumed, rAssumed],
  );
  const optimal = useMemo(() => evaluate({ reps: 300, seed }), [seed]);
  const gap = useMemo(
    () => evaluate({ reps: 300, seed, gapLength }),
    [seed, gapLength],
  );
  const outlier = useMemo(
    () => outlierExperiment({ reps: 300, seed, outlierSigma }),
    [seed, outlierSigma],
  );
  const sweep = useMemo(() => misspecificationSweep({ reps: 200, seed }), [seed]);
  const steadyAssumed = steadyState(qAssumed, rAssumed);
  const steadyOptimal = steadyState(TRUE_Q, TRUE_R);

  const sweepText = (rows) => rows
    .map((r) => `×${r.ratio}: RMSE ${fmt(r.rmseFilter)}, cover ${pct(r.coverageFilter)}, innov ρ₁ ${fmt(r.innovationAutocorr)}`)
    .join(' · ');
  const bothText = sweep.bothScaled
    .map((r) => `both ×${r.ratio}: RMSE ${fmt(r.rmseFilter, 3)}, cover ${pct(r.coverageFilter)}`)
    .join(' · ');

  // Chart: planted truth, observations, filtered estimate with its stated
  // 95% band, and the smoother. The band is the filter's own claim, so
  // misspecification shows up as truth escaping it.
  const W = 720; const H = 300; const padL = 44; const padB = 30; const padT = 18;
  const values = [
    ...track.truth,
    ...track.observations.filter((y) => y !== null),
    ...track.filtered.map((v, t) => v + 1.96 * track.filteredSd[t]),
    ...track.filtered.map((v, t) => v - 1.96 * track.filteredSd[t]),
  ];
  const yMin = Math.floor(Math.min(...values));
  const yMax = Math.ceil(Math.max(...values));
  const x = (t) => padL + (t / (track.truth.length - 1)) * (W - padL - 16);
  const y = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * (H - padT - padB);
  const path = (series) => series
    .map((v, t) => `${t === 0 ? 'M' : 'L'}${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const bandPath = [
    ...track.filtered.map((v, t) => `${t === 0 ? 'M' : 'L'}${x(t).toFixed(1)},${y(v + 1.96 * track.filteredSd[t]).toFixed(1)}`),
    ...track.filtered.map((v, t) => [v, t]).reverse()
      .map(([v, t]) => `L${x(t).toFixed(1)},${y(v - 1.96 * track.filteredSd[t]).toFixed(1)}`),
    'Z',
  ].join(' ');
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => yMin + f * (yMax - yMin));

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Kalman filter"
        title="The gain is a variance ratio, and the band is a claim"
        note="An exact linear-Gaussian tracking toy: state [position, velocity], constant-velocity dynamics with white-noise acceleration (true q = 0.05), position observations with noise variance R = 1, truth planted and seeded. Predict and update are the exact recursions, and every readout is measured over 300 seeded tracks against ground truth. At the shipped defaults the filter assumes q ten times too small, so it lags, its 95% band covers only about 75%, and its innovations stay correlated — three views of one wrong variance ratio. Disclosed simplifications: linear dynamics, Gaussian noise, known F and H, and known true q/R except where misspecification is the experiment. Nonlinear or heavy-tailed tracking needs EKF, UKF or particle machinery. Neighbours: state-space-models, gaussian-processes, time-series-forecasting-track."
      >
        <Steps items={[
          { title: 'Predict with dynamics, update with the gain', body: 'Each step predicts position from velocity and grows the covariance by Q, then corrects by gain times innovation. The gain is predicted variance over predicted-plus-observation variance: trust is a ratio, not a tuning knob with a good end.', pass: true },
          { title: 'Misspecify Q or R and three things move', body: 'Too little assumed process noise makes the gain lazy: RMSE rises, the band under-covers, and innovations keep the same sign. Too much makes the gain chase observation noise and innovations alternate. The sign of innovation autocorrelation diagnoses which way you are wrong.', pass: true },
          { title: 'No observations: coast, and say so', body: 'During a gap the estimate rides the dynamics while the covariance compounds. An honest filter gets much less accurate and its band grows to match; coverage can stay nominal while RMSE triples.', pass: true },
          { title: 'The smoother cheats legally, offline', body: 'The RTS smoother runs backward with future observations and beats the filter by about 40% here. That margin is the price of online causality, not a better algorithm you can deploy live. Gating outliers has its own tail: reject truth after accepting a bad point and the track locks out.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Planted truth, noisy observations, filtered estimate with its stated 95 percent band, and smoothed estimate over 60 steps">
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={padL} x2={W - 16} y1={y(v)} y2={y(v)} stroke="#cbd5e1" strokeWidth="1" />
              <text x={padL - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#475569">{v.toFixed(0)}</text>
            </g>
          ))}
          {gapLength > 0 && (
            <g>
              <rect x={x(25)} y={padT} width={x(25 + gapLength) - x(25)} height={H - padT - padB} fill="#f1f5f9" />
              <text x={x(25) + 4} y={padT + 12} fontSize="11" fill="#475569">no observations</text>
            </g>
          )}
          <path d={bandPath} fill="#2563eb" opacity="0.14" />
          <path d={path(track.smoothed)} fill="none" stroke="#059669" strokeWidth="2" strokeDasharray="6 4" />
          <path d={path(track.truth)} fill="none" stroke="#0f172a" strokeWidth="2.5" />
          <path d={path(track.filtered)} fill="none" stroke="#2563eb" strokeWidth="2.5" />
          {track.observations.map((obs, t) => (obs === null ? null : (
            <circle key={t} cx={x(t)} cy={y(obs)} r="2.6" fill="#c026d3" opacity="0.75" />
          )))}
          <text x={W - 20} y={padT + 4} textAnchor="end" fontSize="12" fill="#0f172a">truth (black)</text>
          <text x={W - 20} y={padT + 20} textAnchor="end" fontSize="12" fill="#1d4ed8">filtered + stated 95% band (blue)</text>
          <text x={W - 20} y={padT + 36} textAnchor="end" fontSize="12" fill="#047857">smoothed, uses future (green dashed)</text>
          <text x={W - 20} y={padT + 52} textAnchor="end" fontSize="12" fill="#86198f">observations (magenta)</text>
          {[0, 15, 30, 45, 59].map((t) => (
            <text key={t} x={x(t)} y={H - 10} textAnchor="middle" fontSize="11" fill="#475569">{`t=${t}`}</text>
          ))}
        </svg>

        <div className="grid gap-4 md:grid-cols-3">
          <Slider label="Assumed Q (× true q = 0.05)" value={qRatioExp} min={-2} max={2} step={0.25} format={ratioLabel}
            help="Process noise the filter believes in. Below ×1 it thinks the target barely manoeuvres and lags; above, it chases noise." onChange={setQRatioExp} />
          <Slider label="Assumed R (× true R = 1)" value={rRatioExp} min={-2} max={2} step={0.25} format={ratioLabel}
            help="Observation noise the filter believes in. Only the Q/R ratio sets the gain; the absolute scale sets the band." onChange={setRRatioExp} />
          <Slider label="Observation gap length (from t=25)" value={gapLength} min={0} max={20} step={1} format={(v) => v.toFixed(0)}
            help="Steps with no observation. The chart track and the gap experiment both coast through it." onChange={setGapLength} />
          <Slider label="Outlier size at t=30 (σ)" value={outlierSigma} min={0} max={10} step={1} format={(v) => v.toFixed(0)}
            help="One bad observation added to the chart track and the paired outlier experiment." onChange={setOutlierSigma} />
          <Slider label="Seed" value={seed} min={1} max={20} step={1} format={(v) => v.toFixed(0)}
            help="Every Monte Carlo readout replays from this seed; paired experiments share streams." onChange={setSeed} />
        </div>

        <Readouts columns={3} items={[
          {
            label: 'Gain and score at current assumptions (300 tracks)',
            value: `steady gain [${fmt(steadyAssumed.gain[0], 3)}, ${fmt(steadyAssumed.gain[1], 3)}] · RMSE ${fmt(current.rmseFilter)} · cover ${pct(current.coverageFilter)}`,
            detail: `Correctly specified, the steady gain is [${fmt(steadyOptimal.gain[0], 3)}, ${fmt(steadyOptimal.gain[1], 3)}], RMSE ${fmt(optimal.rmseFilter)} against raw observations at ${fmt(optimal.rmseObs)}, and the 95% band covers ${pct(optimal.coverageFilter)}. At the defaults (assumed q ×0.1) the gain drops to about 0.31, RMSE rises to about 0.96 — barely better than the raw observations — and coverage falls to about 75%. A gain near 1 is not good tracking either: it means copying the noisy observation, RMSE back up near 0.90 at assumed q ×100.`,
          },
          {
            label: 'Innovation whiteness diagnoses the direction',
            value: `current ρ₁ ${fmt(current.innovationAutocorr)} · correct spec ρ₁ ${fmt(optimal.innovationAutocorr)}`,
            detail: 'Standardized innovations from a correctly specified filter are white: lag-1 autocorrelation near zero (about −0.01 here). Assumed q ×0.1 leaves ρ₁ near +0.38 — the same-signed surprise repeats because the estimate lags the manoeuvre. Assumed q ×10 flips it to about −0.28: the gain over-corrects and the next innovation reverses. You can read the sign of your misspecification off residuals you already have, no ground truth needed.',
          },
          {
            label: 'Smoother vs filter: the price of causality',
            value: `filter RMSE ${fmt(optimal.rmseFilter)} · smoother RMSE ${fmt(optimal.rmseSmoother)} · cover ${pct(optimal.coverageSmoother)}`,
            detail: 'At correct specification the RTS smoother cuts RMSE from about 0.71 to about 0.43, a 40% improvement bought entirely with future observations. It is the right tool for offline reconstruction and the wrong benchmark for a live tracker: any online method reporting smoother-level error is leaking the future. Fixed-lag smoothing buys part of the margin at the price of stated delay.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Assumed-Q sweep (R correct, 200 tracks)',
            value: sweepText(sweep.qSweep),
            detail: 'RMSE is U-shaped in the ratio with its floor at the truth, but coverage is not symmetric: too-small q destroys coverage (about 37% at ×0.01) while too-large q keeps coverage near 96% with a wider band. Judging by coverage alone rewards overestimating process noise; judging by RMSE alone hides a lying band. Report both.',
          },
          {
            label: 'Assumed-R sweep (Q correct) and the scaling identity',
            value: `${sweepText(sweep.rSweep)} · ${bothText}`,
            detail: 'Assumed R ×0.01 gives the same steady gain and near-identical RMSE as assumed Q ×100 — only the ratio sets the gain — but coverage collapses to about 16% because the band is scaled down. Scaling Q and R together by ×10 or ×0.1 leaves RMSE and innovation whiteness unchanged to three decimals while coverage goes to 100% or about 46%: identical estimates, opposite lies about uncertainty. Tuning the ratio fixes the estimate; tuning the scale fixes the band; neither substitutes for the other.',
          },
          {
            label: 'Observation gap: coasting, priced (correct spec)',
            value: gap.gap
              ? `gap ${gapLength}: RMSE in gap ${fmt(gap.gap.rmseFilter)} · stated sd ${fmt(gap.gap.meanStatedSd)} · cover ${pct(gap.gap.coverageFilter)} · smoother ${fmt(gap.gap.rmseSmoother)}`
              : 'gap 0: no missing observations',
            detail: 'With an 8-step gap the filter coasts on dynamics: RMSE inside the gap is about 2.86, four times its normal level, yet coverage stays near 94% because the stated sd grows to about 2.56 — the filter knows it is lost. Velocity uncertainty compounds roughly cubically in position variance, so doubling the gap much more than doubles the error. The smoother bridges the same gap at RMSE about 0.77 using observations after it, which is exactly the information a live system does not have.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'One outlier: pull and recovery (paired tracks)',
            value: `${outlierSigma}σ at t=30: pull ${fmt(outlier.meanPull)} · recovery ${fmt(outlier.meanRecoverySteps, 1)} steps · RMSE ${fmt(outlier.rmseUngated)} vs clean ${fmt(optimal.rmseFilter)}`,
            detail: 'A single 6σ observation pulls the estimate about 2.93 toward itself — roughly gain 0.49 times the innovation — and also corrupts velocity, so the paired difference needs about 4 steps to fall below a tenth of its peak. One bad point in sixty raises overall RMSE from about 0.71 to about 0.89. The Gaussian update has no notion of an impossible observation; every innovation is believed in proportion to the gain.',
          },
          {
            label: 'Innovation gating: help, with a lockout tail',
            value: `3σ gate rejects outlier ${pct(outlier.gatedRejectionRate)} · RMSE ${fmt(outlier.rmseGated)} · lockout ${pct(outlier.lockoutRate)} · 4σ gate RMSE ${fmt(outlier.rmseWideGate)}`,
            detail: 'Rejecting observations beyond 3 standardized innovations sounds like the repair, and it does reject the planted outlier about 89% of the time — yet mean RMSE explodes to about 2.34. In about 2.7% of tracks the outlier slips under the gate, corrupts velocity, and then truthful observations look impossible and get rejected for the rest of the track: gate lockout. A 4σ gate keeps RMSE at about 0.85, below the ungated 0.89, with a far smaller tail. Gate width is a risk decision, and re-acquisition logic matters more than the threshold.',
          },
          {
            label: 'What to tune, in what order',
            value: 'ratio for the estimate · scale for the band · whiteness for the diagnosis',
            detail: 'Estimate Q/R from innovation whiteness and likelihood, then check absolute scale against coverage. If innovations are positively correlated, raise assumed Q or lower assumed R; if they alternate, do the reverse. If RMSE is fine but coverage is off, rescale both together. And state the lag whenever a smoother or fixed-lag estimate is compared with a filter.',
          },
        ]}
        />
        <Formula lines={[
          'Predict: x̂⁻ = F x̂,  P⁻ = F P Fᵀ + Q,  with F = [[1, 1], [0, 1]] and Q = q·[[1/3, 1/2], [1/2, 1]]',
          'Update: ν = y − H x̂⁻,  S = H P⁻ Hᵀ + R,  K = P⁻ Hᵀ / S,  x̂ = x̂⁻ + Kν,  P = (I − KH) P⁻',
          'Steady state: K depends only on q/R; scaling Q, R and P by c scales P by c and leaves x̂ unchanged',
          'RTS smoother: x̂ₜˢ = x̂ₜ + Gₜ(x̂ₜ₊₁ˢ − x̂ₜ₊₁⁻),  Gₜ = Pₜ Fᵀ (Pₜ₊₁⁻)⁻¹ — uses observations after t',
          'Diagnosis: standardized innovations ν/√S are white iff Q and R are correctly specified',
        ]}
        />
        <Note tone="accent" label="Check" title="The smoother beats the filter by 40% and a gain near 1 tracks every observation. Deploy both live?">
          <p>{showAnswer
            ? 'Neither. The smoother margin (RMSE about 0.43 vs 0.71) is bought with future observations; online you can only have the filter, or a fixed-lag smoother with the delay stated. And a gain near 1 copies observation noise into the estimate: at assumed q ×100 the gain is about 0.88 and RMSE rises back to about 0.90, worse than the optimal 0.71 at gain 0.49. The gain is a variance ratio with an interior optimum, and the smoother is an offline estimator. Comparing either against a live filter without pricing causality is the misconception.'
            : 'Use the smoother readout and the assumed-Q sweep before answering.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../state-space-models">state-space models</a>,{' '}
          <a href="../gaussian-processes">Gaussian processes</a> and{' '}
          <a href="../time-series-forecasting-track">time-series forecasting</a>.
        </p>
      </Plate>
    </div>
  );
}
