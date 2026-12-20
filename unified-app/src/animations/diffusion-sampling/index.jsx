import React, { useMemo, useState } from 'react';
import { Compass, Dices, Sigma, Workflow } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  COMPONENTS,
  COMPONENT_STD,
  NFE_VALUES,
  SPACING_MODES,
  alphaBarGrid,
  ddimStep,
  ddpmPosterior,
  distributionStats,
  pfDerivative,
  sampleWith,
  sigmaOf,
  slicedDistance,
  trueSamples,
} from './diffusionSamplingModel';

const SAMPLE_COUNT = 240;
const CHART_COUNT = 500;
const SEED = 11;

const CONFIGS = [
  { id: 'ddpm', label: 'DDPM ancestral (η=1)', options: { method: 'ddim', eta: 1 }, color: '#64748b' },
  { id: 'eta05', label: 'DDIM η=0.5', options: { method: 'ddim', eta: 0.5 }, color: '#d97706' },
  { id: 'ddim0', label: 'DDIM η=0 = Euler (σ)', options: { method: 'ddim', eta: 0 }, color: '#ea580c' },
  { id: 'heun', label: 'Heun (EDM)', options: { method: 'heun' }, color: '#0f766e' },
];

const SPACING_LABELS = {
  uniform: 'Uniform t',
  quadratic: 'Quadratic t',
  logsnr: 'Uniform logSNR',
  edm: 'EDM σ (ρ=7)',
};

function Stat({ label, value, note }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-xl font-black text-slate-950">{value}</div>
      {note ? <div className="mt-1 text-xs leading-5 text-slate-600">{note}</div> : null}
    </div>
  );
}

const fmt = (value, digits = 2) => value.toFixed(digits);
const fmtVec = (v) => `(${fmt(v[0])}, ${fmt(v[1])})`;

const RANGE = { x: 4.4, y: 3.5 };
function toSvg([x, y], width, height) {
  return [
    ((x + RANGE.x) / (2 * RANGE.x)) * width,
    height - ((y + RANGE.y) / (2 * RANGE.y)) * height,
  ];
}

function SampleScatter({ samples, paths, label }) {
  const width = 560;
  const height = 400;
  const unit = width / (2 * RANGE.x);
  const clipped = samples.filter(([x, y]) => Math.abs(x) > RANGE.x || Math.abs(y) > RANGE.y).length;
  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full rounded-lg border border-slate-200 bg-white"
        role="img"
        aria-label={`Final samples from ${label}, with the three data modes marked`}
      >
        <line x1={width / 2} x2={width / 2} y1="0" y2={height} stroke="#e2e8f0" />
        <line x1="0" x2={width} y1={height / 2} y2={height / 2} stroke="#e2e8f0" />
        {COMPONENTS.map((component) => {
          const [cx, cy] = toSvg(component.mean, width, height);
          return (
            <g key={component.label}>
              <circle cx={cx} cy={cy} r={2 * COMPONENT_STD * unit} fill="#ffedd5" stroke="#ea580c" strokeDasharray="4 3" />
              <circle cx={cx} cy={cy} r="4" fill="#ea580c" />
              <text x={cx + 8} y={cy - 8} fontSize="12" fontWeight="700" fill="#c2410c">{component.label}</text>
            </g>
          );
        })}
        {paths.map((path, i) => (
          <polyline
            key={i}
            points={path.map((point) => toSvg(point, width, height).join(',')).join(' ')}
            fill="none"
            stroke="#fdba74"
            strokeWidth="1.2"
            opacity="0.8"
          />
        ))}
        {samples.map((point, i) => {
          const [cx, cy] = toSvg(point, width, height);
          return <circle key={i} cx={cx} cy={cy} r="2.4" fill="#0f172a" opacity="0.55" />;
        })}
      </svg>
      {clipped > 0 ? (
        <p className="mt-1 text-xs font-semibold text-rose-700">
          {clipped} of {samples.length} samples land outside the plot — coarse-grid overshoot, counted in every stat.
        </p>
      ) : null}
    </div>
  );
}

function ErrorChart({ series }) {
  const width = 560;
  const height = 320;
  const pad = { left: 52, right: 16, top: 14, bottom: 40 };
  const allValues = series.flatMap((s) => s.points.map((p) => p.distance));
  const yMin = Math.log10(Math.min(...allValues) * 0.8);
  const yMax = Math.log10(Math.max(...allValues) * 1.25);
  const xOf = (nfe) => pad.left + ((Math.log2(nfe) - Math.log2(5)) / (Math.log2(50) - Math.log2(5))) * (width - pad.left - pad.right);
  const yOf = (distance) => pad.top + (1 - (Math.log10(distance) - yMin) / (yMax - yMin)) * (height - pad.top - pad.bottom);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full rounded-lg border border-slate-200 bg-white" role="img" aria-label="Sliced distance to the true mixture versus NFE, log-log, one line per sampler">
      {[0.03, 0.1, 0.3, 1].filter((v) => Math.log10(v) >= yMin && Math.log10(v) <= yMax).map((v) => (
        <g key={v}>
          <line x1={pad.left} x2={width - pad.right} y1={yOf(v)} y2={yOf(v)} stroke="#e2e8f0" />
          <text x={pad.left - 6} y={yOf(v) + 4} fontSize="11" textAnchor="end" fill="#64748b">{v}</text>
        </g>
      ))}
      {NFE_VALUES.map((nfe) => (
        <text key={nfe} x={xOf(nfe)} y={height - 22} fontSize="11" textAnchor="middle" fill="#64748b">{nfe}</text>
      ))}
      <text x={(width + pad.left) / 2} y={height - 6} fontSize="11" textAnchor="middle" fill="#64748b">NFE (denoiser evaluations, log scale)</text>
      {series.map((s) => (
        <g key={s.id}>
          <polyline
            points={s.points.map((p) => `${xOf(p.nfe)},${yOf(p.distance)}`).join(' ')}
            fill="none"
            stroke={s.color}
            strokeWidth="2.2"
          />
          {s.points.map((p) => (
            <circle key={p.nfe} cx={xOf(p.nfe)} cy={yOf(p.distance)} r="3.6" fill={s.color} />
          ))}
        </g>
      ))}
    </svg>
  );
}

const CHECK = {
  question: 'On the same ᾱ grid, with the same initial noise, how do one Euler step on the probability-flow ODE in σ space and one DDIM η=0 step compare?',
  options: [
    { id: 'a', text: 'Euler is second-order, so it lands closer to the data', correct: false },
    { id: 'b', text: 'They are algebraically the same update; only the grid differs in practice', correct: true },
    { id: 'c', text: 'Euler adds noise, DDIM η=0 does not', correct: false },
  ],
  explanation: 'With y = x/√ᾱ and σ = √((1−ᾱ)/ᾱ), the Euler step y ← y + (σ_next − σ)(y − D)/σ rearranges exactly into the DDIM η=0 update. This page verifies it numerically (max difference ~10⁻¹⁵). Heun is the second-order method; DPM-Solver++ gets higher order from exponential-integrator terms in logSNR space.',
};

export default function DiffusionSamplingAnimation() {
  const [method, setMethod] = useState('ddim');
  const [eta, setEta] = useState(0.5);
  const [nfe, setNfe] = useState(10);
  const [spacing, setSpacing] = useState('uniform');
  const [abT, setAbT] = useState(0.2);
  const [abS, setAbS] = useState(0.45);
  const [answer, setAnswer] = useState(null);

  const reference = useMemo(() => trueSamples(6000, 999), []);
  const currentOptions = method === 'ddim' ? { method, eta } : { method };
  const currentLabel = method === 'ddim'
    ? (eta === 1 ? 'DDPM ancestral (η=1)' : eta === 0 ? 'DDIM η=0' : `DDIM η=${fmt(eta)}`)
    : method === 'euler' ? 'Euler (σ space)' : 'Heun (EDM)';
  const current = useMemo(
    () => sampleWith({ ...currentOptions, nfe, spacing, count: SAMPLE_COUNT, seed: SEED }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [method, eta, nfe, spacing],
  );
  const currentStats = useMemo(() => distributionStats(current.samples), [current]);
  const currentDistance = useMemo(() => slicedDistance(current.samples, reference), [current, reference]);

  const chartSeries = useMemo(
    () => CONFIGS.map((config) => ({
      ...config,
      points: NFE_VALUES.map((value) => ({
        nfe: value,
        distance: slicedDistance(
          sampleWith({ ...config.options, nfe: value, spacing, count: CHART_COUNT, seed: SEED }).samples,
          reference,
        ),
      })),
    })),
    [spacing, reference],
  );

  const spacingRows = useMemo(
    () => SPACING_MODES.map((mode) => {
      const run = sampleWith({ method: 'ddim', eta: 0, nfe: 10, spacing: mode, count: CHART_COUNT, seed: SEED });
      const levels = alphaBarGrid(10, mode);
      return {
        mode,
        distance: slicedDistance(run.samples, reference),
        sigmas: levels.slice(0, -1).map((ab) => sigmaOf(ab)),
      };
    }),
    [reference],
  );

  const anatomyPoint = [0.4, -0.3];
  const safeAbS = Math.max(abS, abT + 0.02);
  const step = ddimStep(anatomyPoint, abT, safeAbS, eta, [0, 0]);
  const posterior = ddpmPosterior(abT, safeAbS);
  const ancestralMean = anatomyPoint.map((value, i) => posterior.coefX0 * step.x0hat[i] + posterior.coefXt * value);
  const sigmaT = sigmaOf(abT);
  const pf = pfDerivative(anatomyPoint.map((value) => value / Math.sqrt(abT)), sigmaT);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-orange-700">
          <Workflow size={16} />
          Diffusion sampling
        </div>
        <p className="text-sm leading-6 text-slate-700">
          A sampler is not a second model. It is the update rule that walks{' '}
          <span className="font-mono">x</span> from noise (ᾱ ≈ 0) to data (ᾱ = 1) using one trained denoiser,
          choosing at each step how much fresh randomness to inject and how large a step to take:
        </p>
        <div className="mt-3 rounded-xl bg-slate-950 p-4 font-mono text-sm leading-7 text-slate-100">
          x_s = √ᾱ_s · x̂_0 + √(1 − ᾱ_s − σ_t²) · ε̂ + σ_t · z,{' '}
          σ_t = η · √((1−ᾱ_s)/(1−ᾱ_t)) · √(1 − ᾱ_t/ᾱ_s)
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          That is the DDIM family. <strong>η = 0</strong> is deterministic DDIM. <strong>η = 1</strong> gives
          σ_t² = β̃_t, the DDPM posterior variance — and the mean matches ancestral DDPM exactly, on any grid
          (verified in this page's tests). The original DDPM paper's other variance choice, σ² = β_t, is a
          different update. Euler and Heun instead discretise the probability-flow ODE in σ space (EDM form);
          DPM-Solver++ goes higher-order with exponential-integrator terms in logSNR space.
        </p>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          <strong>Toy model, honestly:</strong> the same 2D three-mode Gaussian mixture as{' '}
          <a className="font-bold text-orange-700 underline" href="../classifier-free-guidance/">Classifier-Free Guidance</a>,
          unconditional, with the <em>exact</em> analytic denoiser. Every error below is pure discretisation and
          stochasticity error — a trained network adds its own prediction error on top, which is where stochastic
          samplers earn their keep by partially correcting earlier mistakes. Same seed, same initial noise for
          every sampler. Start from <a className="font-bold text-orange-700 underline" href="../diffusion-basics/">Diffusion Basics</a>{' '}
          for the forward process and ε prediction.
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="grid grid-cols-3 gap-2">
            {[['ddim', 'DDIM family'], ['euler', 'Euler (σ)'], ['heun', 'Heun']].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMethod(id)}
                className={`rounded-lg border px-2 py-2 text-sm font-bold ${method === id ? 'border-orange-600 bg-orange-50 text-orange-800' : 'border-slate-300 bg-white text-slate-700'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="mt-4 block text-sm font-semibold text-slate-700" htmlFor="ds-eta">
            Stochasticity η: {fmt(eta)} {eta === 0 ? '(deterministic)' : eta === 1 ? '(= DDPM ancestral)' : ''}
          </label>
          <input
            id="ds-eta"
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={eta}
            disabled={method !== 'ddim'}
            onChange={(event) => setEta(Number(event.target.value))}
            className="mt-2 w-full accent-orange-600 disabled:opacity-40"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {[0, 0.5, 1].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => { setMethod('ddim'); setEta(value); }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-sm font-bold text-slate-700"
              >
                η = {value}
              </button>
            ))}
          </div>
          <div className="mt-4 text-sm font-semibold text-slate-700">Budget (NFE)</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {NFE_VALUES.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setNfe(value)}
                className={`rounded-lg border px-3 py-1 text-sm font-bold ${nfe === value ? 'border-orange-600 bg-orange-50 text-orange-800' : 'border-slate-300 bg-white text-slate-700'}`}
              >
                {value}
              </button>
            ))}
          </div>
          <div className="mt-4 text-sm font-semibold text-slate-700">Timestep spacing</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {SPACING_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSpacing(mode)}
                className={`rounded-lg border px-3 py-1 text-sm font-bold ${spacing === mode ? 'border-orange-600 bg-orange-50 text-orange-800' : 'border-slate-300 bg-white text-slate-700'}`}
              >
                {SPACING_LABELS[mode]}
              </button>
            ))}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Stat label="Evaluations used" value={`${current.usedNfe} NFE`} note={`${current.intervals} intervals${method === 'heun' ? ' (2 per step, last free)' : ''}`} />
            <Stat label="Sliced distance to truth" value={fmt(currentDistance, 3)} note={`${SAMPLE_COUNT} samples vs 6000 true; lower is closer`} />
            <Stat label="Mode weights" value={currentStats.modeWeights.map((w) => fmt(w)).join(' / ')} note="nearest-mode share; truth is ⅓ each" />
            <Stat label="Mean / cov error" value={`${fmt(currentStats.meanError, 3)} / ${fmt(currentStats.covError, 3)}`} note="against analytic mixture moments" />
          </div>
          <p className="mt-4 text-sm leading-6 text-slate-700">
            Try Heun at NFE 5: second order does not save a step that is simply too large — the corrector
            overshoots. DDIM η=0 degrades gracefully because its update keeps the predicted-noise direction and
            only rescales it. With a real network the ranking can flip at moderate NFE, because prediction error,
            not discretisation, dominates.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-black uppercase tracking-wide text-slate-600">
            {SAMPLE_COUNT} samples — {currentLabel}, NFE {nfe}, {SPACING_LABELS[spacing].toLowerCase()} spacing (6 trajectories)
          </h3>
          <SampleScatter samples={current.samples} paths={current.paths} label={currentLabel} />
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">
          Error vs NFE — {SPACING_LABELS[spacing].toLowerCase()} spacing, {CHART_COUNT} samples each
        </h3>
        <div className="mt-3 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <ErrorChart series={chartSeries} />
          <div>
            <div className="flex flex-col gap-1">
              {chartSeries.map((s) => (
                <div key={s.id} className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                  <span className="inline-block h-1 w-6 rounded" style={{ backgroundColor: s.color }} />
                  {s.label}
                  <span className="ml-auto font-mono text-xs text-slate-500">
                    {s.points.map((p) => fmt(p.distance, 3)).join(' → ')}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-700">
              Sliced 1-Wasserstein distance to the true mixture (16 projection directions). Two lessons: error
              falls with NFE but hits a finite-sample floor around 0.05–0.06 at this sample count, so chasing
              NFE past the floor buys nothing measurable here; and mild stochasticity (η=0.5) beats both extremes
              on this toy — fresh noise repairs discretisation drift without washing out structure. Full η=1
              ancestral sampling needs many more steps to average its noise out, which is why DDPM originally
              used ~1000.
            </p>
            <p className="mt-2 text-sm leading-6 text-slate-700">
              Determinism is the other axis: η=0 (or Euler/Heun) maps each initial noise to one fixed sample, so
              seeds reproduce exactly and the map can be inverted for editing (DDIM inversion). Stochastic
              samplers trade that away for error correction and diversity.
            </p>
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
            <Sigma size={15} /> One step, with numbers
          </h3>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Fixed point x_t = {fmtVec(anatomyPoint)}. Drag the levels; η follows the slider above.
          </p>
          <label className="mt-3 block text-sm font-semibold text-slate-700" htmlFor="ds-abt">
            ᾱ_t (now): {fmt(abT)}
          </label>
          <input id="ds-abt" type="range" min="0.05" max="0.85" step="0.01" value={abT} onChange={(e) => setAbT(Number(e.target.value))} className="mt-1 w-full accent-orange-600" />
          <label className="mt-2 block text-sm font-semibold text-slate-700" htmlFor="ds-abs">
            ᾱ_s (next, cleaner): {fmt(safeAbS)}
          </label>
          <input id="ds-abs" type="range" min="0.1" max="0.99" step="0.01" value={abS} onChange={(e) => setAbS(Number(e.target.value))} className="mt-1 w-full accent-orange-600" />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Stat label="x̂_0 prediction" value={fmtVec(step.x0hat)} note="exact posterior mean here" />
            <Stat label="ε̂ prediction" value={fmtVec(step.epsHat)} note="direction DDIM keeps" />
            <Stat label="σ_t(η) / β̃_t" value={`${fmt(step.sigma, 3)} / ${fmt(posterior.betaTilde, 3)}`} note="equal² exactly at η=1" />
            <Stat label="Direction coef." value={fmt(step.dirCoef, 3)} note="√(1 − ᾱ_s − σ_t²)" />
            <Stat label="DDIM mean next" value={fmtVec(step.next)} note={`plus σ_t·z, σ_t = ${fmt(step.sigma, 3)}`} />
            <Stat label="DDPM ancestral mean" value={fmtVec(ancestralMean)} note="identical to DDIM mean at η=1" />
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            ODE view of the same point: σ = {fmt(sigmaT)}, denoised D = {fmtVec(pf.denoised)}, probability-flow
            derivative dy/dσ = {fmtVec(pf.derivative)}. Euler follows that derivative in a straight line to the
            next σ; Heun re-evaluates it at the predicted endpoint and averages — the extra evaluation is the
            whole cost difference.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
            <Compass size={15} /> Where the steps sit matters as much as how many
          </h3>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Same sampler (DDIM η=0), same budget (NFE 10), four grids. σ values visited, and the resulting
            sliced distance:
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-3">Spacing</th>
                  <th className="py-2 pr-3">σ grid (first → last)</th>
                  <th className="py-2">Distance</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {spacingRows.map((row) => (
                  <tr key={row.mode} className={`border-b border-slate-100 ${row.mode === spacing ? 'bg-orange-50 font-bold' : ''}`}>
                    <td className="py-2 pr-3 font-sans font-semibold">{SPACING_LABELS[row.mode]}</td>
                    <td className="py-2 pr-3 text-xs">{row.sigmas.map((s) => fmt(s, s >= 1 ? 1 : 2)).join(' → ')}</td>
                    <td className="py-2">{fmt(row.distance, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            On this toy with a cosine schedule, uniform t wins: the schedule already concentrates ᾱ change in
            the middle, and quadratic/logSNR grids waste steps at the extremes while taking one huge first jump.
            That ranking is not universal — EDM's ρ=7 σ grid is tuned for Heun on images, and DPM-Solver++ uses
            logSNR-uniform steps because its error terms live there. Grid and update rule are a matched pair;
            copying one without the other is a common way to lose quality for free.
          </p>
          <p className="mt-2 flex items-start gap-2 text-sm leading-6 text-slate-700">
            <Dices size={16} className="mt-1 shrink-0 text-orange-700" />
            <span>
              <strong>Choosing in practice:</strong> few NFE + exact-ish denoiser → deterministic higher-order
              (Heun, DPM-Solver++); imperfect network + budget → some stochasticity (η ≈ 0.5, ancestral, or
              EDM churn) to correct drift; reproducibility or inversion → η = 0. Always compare at equal NFE,
              not equal step count — Heun's 10 steps cost 19 evaluations.
            </span>
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Check</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">{CHECK.question}</p>
        <div className="mt-3 flex flex-col gap-2">
          {CHECK.options.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setAnswer(option.id)}
              className={`rounded-lg border px-3 py-2 text-left text-sm font-semibold ${
                answer === option.id
                  ? option.correct
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                    : 'border-rose-600 bg-rose-50 text-rose-900'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {option.text}
            </button>
          ))}
        </div>
        {answer ? <p className="mt-3 text-sm leading-6 text-slate-700">{CHECK.explanation}</p> : null}
      </section>

      <AssessmentPanel lessonId="diffusion-sampling" title="Diffusion sampling check" />
    </div>
  );
}
