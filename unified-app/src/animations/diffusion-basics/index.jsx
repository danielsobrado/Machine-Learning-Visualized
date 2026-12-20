import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Pause, Play, RotateCcw, Sparkles, Waves } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  DIFFUSION_T,
  GRID_SIZE,
  alphaBars,
  coefficients,
  forwardSample,
  gaussianNoise,
  patternGrid,
  reverseChain,
  trainingExample,
} from './diffusionBasicsModel';

const X0 = patternGrid();
const EPS = gaussianNoise(X0.length, 42);

function cellColor(value) {
  // Map [-2.5, 2.5] to a slate ramp; dark text is never needed inside cells.
  const clamped = Math.max(-2.5, Math.min(2.5, value));
  const light = 92 - ((clamped + 2.5) / 5) * 78;
  return `hsl(222 28% ${light}%)`;
}

function PixelGrid({ values, label }) {
  return (
    <figure className="min-w-0">
      <div
        role="img"
        aria-label={label}
        className="grid aspect-square w-full overflow-hidden rounded-lg border border-slate-300"
        style={{ gridTemplateColumns: `repeat(${GRID_SIZE}, minmax(0, 1fr))` }}
      >
        {values.map((value, i) => (
          <div key={i} style={{ backgroundColor: cellColor(value) }} />
        ))}
      </div>
      <figcaption className="mt-1 text-center text-xs font-bold text-slate-600">{label}</figcaption>
    </figure>
  );
}

function Stat({ label, value, note }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-xl font-black text-slate-950">{value}</div>
      {note ? <div className="mt-1 text-xs leading-5 text-slate-600">{note}</div> : null}
    </div>
  );
}

function ScheduleCurve({ schedule, t }) {
  const width = 320;
  const height = 120;
  const path = (name) => {
    const bars = alphaBars(name);
    return Array.from({ length: 51 }, (_, i) => {
      const tt = Math.round((i / 50) * DIFFUSION_T);
      const x = (i / 50) * width;
      const y = height - bars[tt] * (height - 8) - 4;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
  };
  const markerX = (t / DIFFUSION_T) * width;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Alpha-bar curves for linear and cosine schedules">
      <path d={path('linear')} fill="none" stroke="#94a3b8" strokeWidth="2" strokeDasharray="5 4" />
      <path d={path('cosine')} fill="none" stroke="#ea580c" strokeWidth="2.5" />
      <line x1={markerX} x2={markerX} y1="0" y2={height} stroke="#0f172a" strokeWidth="1.5" />
      <text x="6" y="14" fontSize="11" fill="#ea580c" fontWeight="700">cosine ᾱ</text>
      <text x="6" y="30" fontSize="11" fill="#64748b" fontWeight="700">linear ᾱ</text>
      <text x={width - 34} y={height - 6} fontSize="11" fill="#475569">t = T</text>
    </svg>
  );
}

const CHECK = {
  question: 'At t = 500 with the linear schedule, ᾱ ≈ 0.079. How much of x₅₀₀ is signal?',
  options: [
    { id: 'a', text: 'About 92% — most of the signal is still there', correct: false },
    { id: 'b', text: 'Signal coefficient √ᾱ ≈ 0.28, noise coefficient ≈ 0.96', correct: true },
    { id: 'c', text: 'Exactly half signal, half noise', correct: false },
  ],
  explanation: 'Coefficients are square roots: √0.079 ≈ 0.28 and √(1−0.079) ≈ 0.96. SNR = ᾱ/(1−ᾱ) ≈ 0.085. The linear schedule destroys signal early; that is what the cosine schedule fixes.',
};

export default function DiffusionBasicsAnimation() {
  const [schedule, setSchedule] = useState('cosine');
  const [t, setT] = useState(500);
  const [playing, setPlaying] = useState(false);
  const [reverseSteps, setReverseSteps] = useState(20);
  const [frame, setFrame] = useState(0);
  const [reversePlaying, setReversePlaying] = useState(false);
  const [trainSeed, setTrainSeed] = useState(4);
  const [answer, setAnswer] = useState(null);

  const bars = useMemo(() => alphaBars(schedule), [schedule]);
  const alphaBar = bars[t];
  const { signal, noise, snr } = coefficients(alphaBar);
  const xt = useMemo(() => forwardSample(X0, EPS, alphaBar), [alphaBar]);

  const frames = useMemo(
    () => reverseChain({ schedule, steps: reverseSteps, seed: 7 }),
    [schedule, reverseSteps],
  );
  const currentFrame = frames[Math.min(frame, frames.length - 1)];

  const training = useMemo(
    () => trainingExample({ schedule, seed: trainSeed }),
    [schedule, trainSeed],
  );

  useEffect(() => {
    if (!playing) return undefined;
    const id = setInterval(() => setT((value) => (value >= DIFFUSION_T ? 0 : value + 20)), 90);
    return () => clearInterval(id);
  }, [playing]);

  useEffect(() => {
    if (!reversePlaying) return undefined;
    const id = setInterval(() => {
      setFrame((value) => {
        if (value >= frames.length - 1) {
          setReversePlaying(false);
          return value;
        }
        return value + 1;
      });
    }, 320);
    return () => clearInterval(id);
  }, [reversePlaying, frames.length]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 p-4 md:p-6">
      <section className="rounded-2xl border border-slate-200 bg-slate-950 p-5 text-white shadow-sm">
        <div className="text-xs font-black uppercase tracking-wide text-orange-300">Diffusion basics</div>
        <h2 className="mt-2 text-2xl font-black md:text-3xl">Add noise on a schedule. Learn to remove it.</h2>
        <p className="mt-2 max-w-4xl font-mono text-sm leading-6 text-slate-300">
          x_t = √ᾱ_t · x_0 + √(1−ᾱ_t) · ε,&nbsp; ε ~ N(0, I),&nbsp; ᾱ_t = Π (1−β_s)
        </p>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-300">
          The forward process needs no network: any timestep can be sampled in closed form.
          The network learns one job, predict the noise ε that was added. Generation runs that
          prediction backwards, step by step, from pure noise.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
            <Waves size={16} /> Forward process q(x_t | x_0)
          </div>
          <div className="flex gap-2" role="group" aria-label="Noise schedule">
            {['linear', 'cosine'].map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setSchedule(name)}
                aria-pressed={schedule === name}
                className={`rounded-lg border px-3 py-1.5 text-sm font-bold capitalize ${
                  schedule === name
                    ? 'border-orange-600 bg-orange-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {name} schedule
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-[1fr_1fr_1.2fr]">
          <PixelGrid values={X0} label="Clean x₀" />
          <PixelGrid values={xt} label={`Noisy x_t at t = ${t}`} />
          <div className="flex flex-col gap-3">
            <ScheduleCurve schedule={schedule} t={t} />
            <div className="grid grid-cols-2 gap-3">
              <Stat label="ᾱ_t" value={alphaBar.toFixed(3)} note="Signal variance kept" />
              <Stat label="SNR ᾱ/(1−ᾱ)" value={snr === Infinity ? '∞' : snr.toFixed(3)} note="Signal-to-noise ratio" />
              <Stat label="Signal √ᾱ" value={signal.toFixed(3)} />
              <Stat label="Noise √(1−ᾱ)" value={noise.toFixed(3)} />
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPlaying((value) => !value)}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800"
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
            {playing ? 'Pause' : 'Play'}
          </button>
          <label className="min-w-0 flex-1 text-sm font-bold text-slate-700" htmlFor="db-t">
            Timestep t: {t} / {DIFFUSION_T}
            <input
              id="db-t"
              type="range"
              min="0"
              max={DIFFUSION_T}
              step="10"
              value={t}
              onChange={(event) => setT(Number(event.target.value))}
              className="mt-2 w-full accent-orange-600"
            />
          </label>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Switch schedules at t = 500: linear keeps ᾱ ≈ 0.079, cosine keeps ᾱ ≈ 0.494.
          The linear schedule spends most steps on near-pure noise; cosine spreads the
          difficulty evenly, so training sees useful signal at more timesteps.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <Sparkles size={16} /> Reverse process: predict ε, remove a step of it
        </div>
        <div className="grid gap-5 md:grid-cols-[1fr_1fr_1.2fr]">
          <PixelGrid values={currentFrame.x} label={`x_t at t = ${currentFrame.t}`} />
          <PixelGrid values={currentFrame.x0Pred} label="Model estimate x̂₀" />
          <div className="flex flex-col gap-3 text-sm leading-6 text-slate-600">
            <p>
              Each step: predict the noise, recover
              {' '}<span className="font-mono font-bold text-slate-800">x̂₀ = (x_t − √(1−ᾱ) ε̂) / √ᾱ</span>,
              then re-noise to the previous timestep with the same ε̂ (DDIM, deterministic).
            </p>
            <p>
              Honest toy: the denoiser here is the exact posterior mean for a Gaussian prior
              centred on the ring pattern, not a trained network. A real model learns that
              prior from data. The step maths and numbers are the real ones.
            </p>
            <label className="font-bold text-slate-700" htmlFor="db-steps">
              Reverse steps: {reverseSteps}
              <input
                id="db-steps"
                type="range"
                min="5"
                max="50"
                step="5"
                value={reverseSteps}
                onChange={(event) => { setReverseSteps(Number(event.target.value)); setFrame(0); }}
                className="mt-2 w-full accent-orange-600"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => { if (frame >= frames.length - 1) setFrame(0); setReversePlaying((v) => !v); }}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800"
              >
                {reversePlaying ? <Pause size={16} /> : <Play size={16} />}
                {reversePlaying ? 'Pause' : 'Generate'}
              </button>
              <button
                type="button"
                onClick={() => { setFrame(0); setReversePlaying(false); }}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800"
              >
                <RotateCcw size={16} /> Reset to noise
              </button>
            </div>
            <p>Step {Math.min(frame, frames.length - 1)} of {frames.length - 1}. Early x̂₀ is a blurry prior mean; detail commits only as t falls.</p>
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
            <Activity size={16} /> Training objective, one worked example
          </div>
          <p className="font-mono text-sm leading-6 text-slate-800">
            L = E[ ‖ ε − ε_θ(x_t, t) ‖² ]
          </p>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-600">
            <li>Sample a timestep: <strong className="text-slate-800">t = {training.t}</strong> (ᾱ = {training.alphaBar.toFixed(3)}).</li>
            <li>Sample noise ε ~ N(0, I) and build x_t in closed form, one step, no chain.</li>
            <li>Model predicts ε̂ from (x_t, t). Loss is mean squared error over all {X0.length} pixels.</li>
          </ol>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Stat label="Loss ‖ε−ε̂‖²" value={training.loss.toFixed(4)} note="Toy posterior model" />
            <Stat label="Perfect model" value="0.0000" note="ε̂ = ε exactly" />
          </div>
          <button
            type="button"
            onClick={() => setTrainSeed((value) => value + 1)}
            className="mt-4 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800"
          >
            Sample another training example
          </button>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Predicting ε, x₀, or v are equivalent parameterisations; ε-prediction is the
            original DDPM choice. The loss is simple because the forward process is known.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 text-sm font-black uppercase tracking-wide text-slate-600">Check</div>
          <p className="text-sm font-bold leading-6 text-slate-800">{CHECK.question}</p>
          <div className="mt-3 flex flex-col gap-2">
            {CHECK.options.map((option) => {
              const chosen = answer === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setAnswer(option.id)}
                  aria-pressed={chosen}
                  className={`rounded-lg border px-3 py-2 text-left text-sm font-semibold ${
                    chosen
                      ? option.correct
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                        : 'border-rose-600 bg-rose-50 text-rose-900'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  {option.text}
                </button>
              );
            })}
          </div>
          {answer ? (
            <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-6 text-slate-700">
              {CHECK.options.find((o) => o.id === answer)?.correct ? 'Correct. ' : 'Not quite. '}
              {CHECK.explanation}
            </p>
          ) : null}
        </div>
      </section>

      <AssessmentPanel lessonId="diffusion-basics" title="Diffusion basics check" />
    </div>
  );
}
