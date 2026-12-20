import React, { useMemo, useState } from 'react';
import { Compass, Cpu, Dices, Sigma } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  COMPONENTS,
  COMPONENT_STD,
  GUIDANCE_VALUES,
  alphaBarAt,
  dropoutCounts,
  epsToScore,
  guidanceRescale,
  guidedEps,
  predictX0,
  sampleGuided,
  sampleStats,
  samplingCost,
  tiltedExponents,
} from './classifierFreeGuidanceModel';

const SAMPLE_COUNT = 220;
const SAMPLE_STEPS = 50;
const FIELD_POINT = [0.4, -0.3];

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

// Plot area: data range [-4.2, 4.2] x [-3.4, 3.4] mapped into the SVG.
const RANGE = { x: 4.4, y: 3.5 };
function toSvg([x, y], width, height) {
  return [
    ((x + RANGE.x) / (2 * RANGE.x)) * width,
    height - ((y + RANGE.y) / (2 * RANGE.y)) * height,
  ];
}

function SampleScatter({ samples, paths, w }) {
  const width = 560;
  const height = 400;
  const unit = width / (2 * RANGE.x);
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full rounded-lg border border-slate-200 bg-white"
      role="img"
      aria-label={`Final DDIM samples at guidance w equals ${w}, with the three data modes marked`}
    >
      <line x1={width / 2} x2={width / 2} y1="0" y2={height} stroke="#e2e8f0" />
      <line x1="0" x2={width} y1={height / 2} y2={height / 2} stroke="#e2e8f0" />
      {COMPONENTS.map((component, i) => {
        const [cx, cy] = toSvg(component.mean, width, height);
        const prompt = i === 0;
        return (
          <g key={component.label}>
            <circle cx={cx} cy={cy} r={2 * COMPONENT_STD * unit} fill={prompt ? '#ffedd5' : '#f1f5f9'} stroke={prompt ? '#ea580c' : '#94a3b8'} strokeDasharray="4 3" />
            <circle cx={cx} cy={cy} r="4" fill={prompt ? '#ea580c' : '#64748b'} />
            <text x={cx + 8} y={cy - 8} fontSize="12" fontWeight="700" fill={prompt ? '#c2410c' : '#64748b'}>
              {component.label}
            </text>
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
  );
}

function VectorField({ w, u, mode }) {
  const width = 560;
  const height = 400;
  const alphaBar = Math.min(0.999, Math.max(0.001, alphaBarAt(u)));
  const arrows = [];
  for (let gx = -3.6; gx <= 3.61; gx += 0.9) {
    for (let gy = -2.7; gy <= 2.71; gy += 0.9) {
      const xt = [gx, gy];
      const { epsUncond, epsCond, epsGuided } = guidedEps(xt, alphaBar, w);
      const eps = mode === 'uncond' ? epsUncond : mode === 'cond' ? epsCond : epsGuided;
      // Arrows show the score direction: where the sampler is pushed.
      const score = epsToScore(eps, alphaBar);
      const length = Math.hypot(score[0], score[1]) || 1;
      const scale = Math.min(0.34, 0.11 * length) / length;
      const [x1, y1] = toSvg(xt, width, height);
      const [x2, y2] = toSvg([gx + score[0] * scale, gy + score[1] * scale], width, height);
      arrows.push({ x1, y1, x2, y2, key: `${gx}-${gy}` });
    }
  }
  const unit = width / (2 * RANGE.x);
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full rounded-lg border border-slate-200 bg-white"
      role="img"
      aria-label={`Score vector field, ${mode} prediction, at noise level u equals ${u}`}
    >
      <defs>
        <marker id="cfg-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#ea580c" />
        </marker>
      </defs>
      {COMPONENTS.map((component, i) => {
        const [cx, cy] = toSvg(component.mean, width, height);
        return (
          <g key={component.label}>
            <circle cx={cx} cy={cy} r={2 * COMPONENT_STD * unit} fill={i === 0 ? '#ffedd5' : '#f1f5f9'} stroke={i === 0 ? '#ea580c' : '#94a3b8'} strokeDasharray="4 3" />
            <circle cx={cx} cy={cy} r="4" fill={i === 0 ? '#ea580c' : '#64748b'} />
          </g>
        );
      })}
      {arrows.map((arrow) => (
        <line key={arrow.key} x1={arrow.x1} y1={arrow.y1} x2={arrow.x2} y2={arrow.y2} stroke="#ea580c" strokeWidth="1.6" markerEnd="url(#cfg-arrow)" opacity="0.85" />
      ))}
    </svg>
  );
}

const CHECK = {
  question: 'A paper writes eps_hat = eps_uncond + (1 + s)(eps_cond − eps_uncond) and reports s = 6. In this page’s convention, what is w, and what does s = 0 mean there?',
  options: [
    { id: 'a', text: 'w = 6; s = 0 is unconditional', correct: false },
    { id: 'b', text: 'w = 7; s = 0 is plain conditional (w = 1 here)', correct: true },
    { id: 'c', text: 'w = 5; s = 0 is plain conditional', correct: false },
  ],
  explanation: 'The two forms differ by exactly 1: w = 1 + s. Here w = 0 is unconditional and w = 1 is conditional; in the (1 + s) form s = 0 is conditional. Always check which convention a guidance number uses before comparing it.',
};

export default function ClassifierFreeGuidanceAnimation() {
  const [w, setW] = useState(3);
  const [fieldMode, setFieldMode] = useState('guided');
  const [u, setU] = useState(0.5);
  const [pDrop, setPDrop] = useState(0.1);
  const [answer, setAnswer] = useState(null);

  const runs = useMemo(
    () => GUIDANCE_VALUES.map((value) => {
      const { samples, paths } = sampleGuided({ w: value, count: SAMPLE_COUNT, steps: SAMPLE_STEPS, seed: 11 });
      return { w: value, samples, paths, stats: sampleStats(samples) };
    }),
    [],
  );
  const current = useMemo(() => {
    const preset = runs.find((run) => run.w === w);
    if (preset) return preset;
    const { samples, paths } = sampleGuided({ w, count: SAMPLE_COUNT, steps: SAMPLE_STEPS, seed: 11 });
    return { w, samples, paths, stats: sampleStats(samples) };
  }, [runs, w]);

  const alphaBar = Math.min(0.999, Math.max(0.001, alphaBarAt(u)));
  const example = guidedEps(FIELD_POINT, alphaBar, w);
  const x0Guided = predictX0(FIELD_POINT, example.epsGuided, alphaBar);
  const x0Cond = predictX0(FIELD_POINT, example.epsCond, alphaBar);
  const exponents = tiltedExponents(w);
  const dropout = dropoutCounts(100000, pDrop);
  const cost = samplingCost({ steps: SAMPLE_STEPS, guidance: true });
  const rescaled = guidanceRescale(example.epsGuided, example.epsCond, 0.7);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-orange-700">
          <Compass size={16} />
          Classifier-free guidance
        </div>
        <p className="text-sm leading-6 text-slate-700">
          One denoiser, two predictions per step: with the prompt, <span className="font-mono">ε_cond</span>, and
          without it, <span className="font-mono">ε_uncond</span> (a learned null token, no classifier anywhere).
          CFG extrapolates along their difference:
        </p>
        <div className="mt-3 rounded-xl bg-slate-950 p-4 font-mono text-sm text-slate-100">
          ε̂ = ε_uncond + w · (ε_cond − ε_uncond)
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          <strong>Convention on this page:</strong> w = 0 is unconditional, w = 1 is plain conditional, w &gt; 1
          extrapolates past the prompt. Some papers write ε_uncond + (1 + s)(ε_cond − ε_uncond); their s = 0 is
          conditional and s = w − 1. A quoted guidance scale is meaningless until you know which form it uses.
        </p>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          <strong>Toy model, honestly:</strong> data are 2D points from three Gaussian modes. Unconditional means all
          three; the prompt selects the orange mode. Both denoisers are exact analytic posterior means, sampled with
          DDIM ({SAMPLE_STEPS} steps, same seeded noise for every w), so every number below is real for this toy —
          a trained network only approximates these predictions.
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <label className="block text-sm font-semibold text-slate-700" htmlFor="cfg-w">
            Guidance scale w: {fmt(w, 1)}
          </label>
          <input
            id="cfg-w"
            type="range"
            min="0"
            max="15"
            step="0.5"
            value={w}
            onChange={(event) => setW(Number(event.target.value))}
            className="mt-2 w-full accent-orange-600"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {GUIDANCE_VALUES.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setW(value)}
                className={`rounded-lg border px-3 py-1 text-sm font-bold ${w === value ? 'border-orange-600 bg-orange-50 text-orange-800' : 'border-slate-300 bg-white text-slate-700'}`}
              >
                w = {value}
              </button>
            ))}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Stat label="Near prompt mode" value={`${fmt(current.stats.nearMode * 100, 0)}%`} note="within 2σ of the orange centre" />
            <Stat label="Sample spread" value={fmt(current.stats.spread)} note="RMS distance from centroid (diversity)" />
            <Stat label="Centroid" value={fmtVec(current.stats.centroid)} note="prompt mode centre is (1.70, 0.90)" />
            <Stat label="Mean distance to mode" value={fmt(current.stats.meanDistanceToMode)} note="falls, then rises as w overshoots" />
          </div>
          <p className="mt-4 text-sm leading-6 text-slate-700">
            Watch the centroid: past w ≈ 2 it moves <em>beyond</em> the prompt mode, away from the other modes.
            That overshoot is not a network bug — it is exactly what the tilted distribution asks for. In images it
            shows up as over-saturation and artifacts; here it is samples landing where no data ever was.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-black uppercase tracking-wide text-slate-600">
            {SAMPLE_COUNT} DDIM samples at w = {fmt(w, 1)} (6 trajectories shown)
          </h3>
          <SampleScatter samples={current.samples} paths={current.paths} w={w} />
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Same noise, five guidance scales</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">w</th>
                <th className="py-2 pr-3">Meaning</th>
                <th className="py-2 pr-3">Near prompt mode</th>
                <th className="py-2 pr-3">Spread</th>
                <th className="py-2 pr-3">Centroid</th>
                <th className="py-2">Mean dist. to mode</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {runs.map((run) => (
                <tr key={run.w} className={`border-b border-slate-100 ${run.w === w ? 'bg-orange-50 font-bold' : ''}`}>
                  <td className="py-2 pr-3">{run.w}</td>
                  <td className="py-2 pr-3 font-sans">{run.w === 0 ? 'unconditional' : run.w === 1 ? 'conditional' : 'extrapolated'}</td>
                  <td className="py-2 pr-3">{fmt(run.stats.nearMode * 100, 0)}%</td>
                  <td className="py-2 pr-3">{fmt(run.stats.spread)}</td>
                  <td className="py-2 pr-3">{fmtVec(run.stats.centroid)}</td>
                  <td className="py-2">{fmt(run.stats.meanDistanceToMode)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Prompt following peaks at modest w, then collapses: at w = 15 almost no sample lands near the mode it was
          steered toward, because the whole cloud has been pushed past it. Diversity (spread) falls throughout.
          Real image models add network error on top, so their usable w is a compromise found empirically, often
          around 5–10 in this convention.
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-black uppercase tracking-wide text-slate-600">
            Score field at noise level u = {fmt(u)} (ᾱ = {fmt(alphaBar, 3)})
          </h3>
          <VectorField w={w} u={u} mode={fieldMode} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {[['uncond', 'ε_uncond'], ['cond', 'ε_cond'], ['guided', 'guided ε̂']].map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setFieldMode(mode)}
                className={`rounded-lg border px-3 py-1 text-sm font-bold ${fieldMode === mode ? 'border-orange-600 bg-orange-50 text-orange-800' : 'border-slate-300 bg-white text-slate-700'}`}
              >
                {label}
              </button>
            ))}
            <label className="ml-2 text-sm font-semibold text-slate-700" htmlFor="cfg-u">
              u (0 clean → 1 noise)
            </label>
            <input
              id="cfg-u"
              type="range"
              min="0.1"
              max="0.95"
              step="0.05"
              value={u}
              onChange={(event) => setU(Number(event.target.value))}
              className="w-36 accent-orange-600"
            />
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Arrows are the score s = −ε̂/√(1−ᾱ): the direction the sampler pushes each point. Unconditional arrows
            split between all three modes; conditional arrows all aim at the orange mode; guided arrows at w &gt; 1
            aim past it, and points near the other modes get pushed away hardest. Arrow length is capped for legibility.
          </p>
        </div>

        <div className="flex flex-col gap-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-orange-700">
              <Sigma size={16} />
              One point, exact numbers
            </div>
            <div className="space-y-1 font-mono text-sm text-slate-800">
              <div>x_t = {fmtVec(FIELD_POINT)}, ᾱ = {fmt(alphaBar, 3)}</div>
              <div>ε_uncond = {fmtVec(example.epsUncond)}</div>
              <div>ε_cond&nbsp;&nbsp; = {fmtVec(example.epsCond)}</div>
              <div>ε̂ (w={fmt(w, 1)}) = {fmtVec(example.epsGuided)}</div>
              <div>x̂₀ cond&nbsp;&nbsp; = {fmtVec(x0Cond)}</div>
              <div>x̂₀ guided = {fmtVec(x0Guided)}</div>
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-700">
              x̂₀ is linear in ε, so guidance extrapolates the predicted clean point by the same formula. At large w
              x̂₀ leaves the data region entirely — the DDIM step then walks toward a point that was never in the data.
            </p>
          </div>
          <div className="rounded-2xl border border-orange-200 bg-orange-50 p-5 text-sm leading-6 text-orange-950">
            <strong className="block text-xs uppercase tracking-wide text-orange-700">What distribution is this?</strong>
            <p className="mt-2">
              The guided score is the score of the tilted density
              p ∝ p_uncond · (p_cond/p_uncond)<sup>w</sup> = p_cond<sup>{fmt(exponents.cond, 1)}</sup> ·
              p_uncond<sup>{fmt(exponents.uncond, 1)}</sup> at each noise level. At w = 1 that is just p_cond;
              w &gt; 1 rewards points the prompt likes <em>relative to</em> the unconditional model, which is why
              the cloud overshoots the mode instead of settling on it.
            </p>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-orange-700">
            <Dices size={16} />
            Training: condition dropout
          </div>
          <label className="block text-sm font-semibold text-slate-700" htmlFor="cfg-drop">
            Dropout probability p = {fmt(pDrop)}
          </label>
          <input
            id="cfg-drop"
            type="range"
            min="0"
            max="0.5"
            step="0.05"
            value={pDrop}
            onChange={(event) => setPDrop(Number(event.target.value))}
            className="mt-2 w-full accent-orange-600"
          />
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Each training example has its condition replaced by a null token with probability p, so one network
            learns both predictions. In 100,000 examples at p = {fmt(pDrop)}: about{' '}
            {Math.round(dropout.conditional).toLocaleString()} conditional and{' '}
            {Math.round(dropout.unconditional).toLocaleString()} unconditional. The original paper used p = 0.1.
            A <strong>negative prompt</strong> simply swaps the null token for that text, steering away from it instead.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-orange-700">
            <Cpu size={16} />
            Cost: two predictions
          </div>
          <p className="text-sm leading-6 text-slate-700">
            Every step needs both ε_cond and ε_uncond: {cost.nfe} network evaluations for {SAMPLE_STEPS} DDIM steps,
            against {SAMPLE_STEPS} without guidance. They are usually batched as one pass of batch size {cost.batchSize},
            which hides latency but not compute — guidance roughly doubles sampling cost. Distillation methods
            (guidance-distilled / CFG-free models) exist largely to remove this factor of two.
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-2 text-sm font-semibold uppercase tracking-wide text-orange-700">Taming large w</div>
          <p className="text-sm leading-6 text-slate-700">
            <strong>Guidance rescale</strong> shrinks ε̂ so its std matches ε_cond (here φ = 0.7 maps ε̂ ={' '}
            {fmtVec(example.epsGuided)} to {fmtVec(rescaled)}), reducing over-exposure while keeping direction.{' '}
            <strong>Dynamic thresholding</strong> instead clamps the predicted x̂₀ to a percentile range each step.
            Both admit the same fact: raw extrapolation overshoots, so production samplers patch it.
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Check</h3>
        <p className="mt-2 text-sm leading-6 text-slate-800">{CHECK.question}</p>
        <div className="mt-3 grid gap-2">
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
        <p className="mt-4 text-sm text-slate-600">
          Background: <a className="font-bold text-orange-700 underline" href="../diffusion-basics/">Diffusion Basics</a>{' '}
          (ᾱ, ε prediction, DDIM) and{' '}
          <a className="font-bold text-orange-700 underline" href="../diffusion-sampling/">Diffusion Sampling</a>{' '}
          (step counts and sampler choice).
        </p>
      </section>

      <AssessmentPanel lessonId="classifier-free-guidance" title="Classifier-free guidance check" />
    </div>
  );
}
