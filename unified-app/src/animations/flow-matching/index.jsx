import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  PATH_KINDS,
  conditionalVelocity,
  logitNormalMass,
  logitNormalMedian,
  logitNormalModes,
  logitNormalPdf,
  pathCoefficients,
  pathPoint,
  toyBend,
  toyLandingW1,
  toyTrajectory,
  toyTravel,
  toyVelocity,
} from './flowMatchingModel';

const PATH_LABELS = { linear: 'Linear (rectified)', cosine: 'Cosine', vp: 'VP √(1−t²)' };
const fmt = (x, digits = 3) => (Number.isFinite(x) ? x.toFixed(digits) : '−∞');

function ChoiceRow({ label, options, value, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      <span className="text-sm text-slate-600">{label}</span>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="ds-btn"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

// Exact marginal trajectories x(t) for a fan of noise starts, t across, x up.
function TrajectoryPlot({ coupling }) {
  const starts = [-2.2, -1.6, -1.1, -0.7, -0.35, -0.12, 0.12, 0.35, 0.7, 1.1, 1.6, 2.2];
  const width = 560;
  const height = 240;
  const px = (t) => 36 + t * (width - 56);
  const py = (x) => height / 2 - x * 42;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full max-w-xl"
      role="img"
      aria-label={`Exact trajectories from noise at t equals 0 to data at plus or minus 1 at t equals 1, ${coupling === 'ot' ? 'optimal transport' : 'independent'} coupling`}
    >
      <line x1={px(0)} y1={py(1)} x2={px(1)} y2={py(1)} stroke="#cbd5e1" strokeDasharray="4 4" />
      <line x1={px(0)} y1={py(-1)} x2={px(1)} y2={py(-1)} stroke="#cbd5e1" strokeDasharray="4 4" />
      <line x1={px(0)} y1={py(0)} x2={px(1)} y2={py(0)} stroke="#e2e8f0" />
      {starts.map((x0) => (
        <polyline
          key={x0}
          fill="none"
          stroke={x0 > 0 ? '#1d4ed8' : '#be185d'}
          strokeWidth="1.6"
          opacity="0.75"
          points={toyTrajectory(x0, coupling).map(([t, x]) => `${px(t)},${py(x)}`).join(' ')}
        />
      ))}
      <text x={px(0)} y={height - 8} fontSize="12" fill="#475569">t = 0 noise</text>
      <text x={px(1) - 62} y={height - 8} fontSize="12" fill="#475569">t = 1 data ±1</text>
      <text x={px(1) + 4} y={py(1) + 4} fontSize="12" fill="#475569">+1</text>
      <text x={px(1) + 4} y={py(-1) + 4} fontSize="12" fill="#475569">−1</text>
    </svg>
  );
}

export default function FlowMatchingAnimation() {
  const [coupling, setCoupling] = useState('independent');
  const [stepsExp, setStepsExp] = useState(1);
  const [pathKind, setPathKind] = useState('linear');
  const [pathT, setPathT] = useState(0.5);
  const [mu, setMu] = useState(0);
  const [sigma, setSigma] = useState(1);

  const steps = 2 ** stepsExp;
  const bend = useMemo(() => toyBend(coupling), [coupling]);
  const independentBend = useMemo(() => toyBend('independent'), []);
  const coeff = pathCoefficients(pathKind, pathT);
  const modes = logitNormalModes(mu, sigma);
  const solverRows = useMemo(() => [1, 2, 4, 8].map((nfe) => ({
    nfe,
    euler: toyLandingW1(nfe, 'euler'),
    heun: nfe === 1 ? null : toyLandingW1(nfe / 2, 'heun'),
  })), []);

  return (
    <div className="space-y-6">
      <Plate
        label="The convention"
        title="Noise at t = 0, data at t = 1, velocity x₁ − x₀"
        note="Flow matching trains a network to output a velocity for every point and time. Training is regression: draw noise x₀ and data x₁, pick a time t, stand on the straight segment between them, and ask the network to predict the segment's velocity x₁ − x₀. The network cannot know which pair you drew, so the best it can learn is the average velocity of every pair passing through that point — the marginal velocity. Sampling is then just following that field from noise to data with an ODE solver. The plate above runs exactly that average, estimated from example pairs, with no trained network. Everything below is measured on a toy whose marginal velocity is known in closed form: data is two atoms at ±1, noise is N(0, 1), integrated from 2,000 deterministic noise quantiles so no readout has sampling noise."
      >
        <Formula lines={[
          'x_t = (1 − t)·x₀ + t·x₁        target velocity v = x₁ − x₀',
          'loss = E ‖ v_θ(x_t, t) − (x₁ − x₀) ‖²   →   optimum v(x, t) = E[x₁ − x₀ | x_t = x]',
          'sample: x ← x + Δt · v_θ(x, t),  t: 0 → 1',
        ]} />
        <Note label="SD3 writes it backwards">
          Stable Diffusion 3 and much of the rectified-flow literature use the
          opposite convention: t = 0 is data, t = 1 is noise, and the target
          velocity is noise − data. Same lines, opposite arrows, sign flipped.
          This lesson keeps noise-first throughout; the{' '}
          <a className="font-bold underline" href="/animation/sd3-overview">SD3 overview</a>{' '}
          uses SD3's own convention and says so. Check the convention before
          copying any formula between papers — a flipped sign still trains,
          it just flows into noise.
        </Note>
      </Plate>

      <Plate
        label="The exact toy"
        title="Straight training paths, curved learned flow"
        note="Pair noise and data independently and every conditional path is a straight segment — yet the marginal trajectories bend, because at a crossing the model must average the velocities of pairs heading to opposite atoms. At x = 0, t = 0.5 the average is exactly zero: the field cannot yet tell which atom a point belongs to. One Euler step from t = 0 therefore lands every start at the mean, 0, a full unit from either atom. More steps let the field sort points out as t grows, and the landing error collapses. Error here is the Wasserstein-1 distance from the landed distribution to {±1}."
      >
        <Formula lines={[
          'independent coupling:  v(x, t) = ( tanh( x·t / (1−t)² ) − x ) / (1 − t)',
          'v(0, 0.5) = 0        v(x, 0) = −x  →  one Euler step lands at 0',
        'bend = mean extra path length beyond the straight chord',
        ]} />
        <ControlBench label="Coupling and solver steps">
          <ChoiceRow
            label="Coupling"
            value={coupling}
            onChange={setCoupling}
            options={[
              { id: 'independent', label: 'Independent pairs' },
              { id: 'ot', label: 'Optimal transport' },
            ]}
          />
          <Slider
            label="Euler steps"
            value={stepsExp}
            min={0}
            max={4}
            step={1}
            format={() => `${steps}`}
            onChange={setStepsExp}
          />
        </ControlBench>
        <TrajectoryPlot coupling={coupling} />
        <Readouts
          items={[
            {
              label: 'Velocity at the crossing',
              value: fmt(toyVelocity(0, 0.5, coupling)),
              detail: 'v(0, 0.5): both atoms pull equally, so the average stands still',
            },
            {
              label: `Landing error, ${steps} Euler step${steps === 1 ? '' : 's'}`,
              value: fmt(toyLandingW1(steps, 'euler', coupling)),
              detail: 'Wasserstein-1 to {±1}; independent coupling: 1 step = 1.000, 2 = 0.444, 4 = 0.050',
            },
            {
              label: 'Bend of exact trajectories',
              value: fmt(bend),
              detail: coupling === 'ot'
                ? 'zero: under OT coupling each marginal trajectory is its own straight segment'
                : 'mean extra distance travelled beyond the chord, exact ODE',
            },
            {
              label: 'Mean pair travel E|x₁ − x₀|',
              value: fmt(toyTravel(coupling)),
              detail: `independent ${fmt(toyTravel('independent'))} vs OT ${fmt(toyTravel('ot'))}: shorter pairs, less crossing`,
            },
          ]}
        />
      </Plate>

      <Plate
        label="The coupling"
        title="“OT” describes the pairing, not the path"
        note="The conditional path is the same straight segment under both couplings; what changes is which noise is paired with which data. In one dimension the optimal-transport coupling is monotone — here x₁ = sign(x₀) — and then the marginal velocity along each trajectory is constant, so a single Euler step lands exactly on the atom. That is the whole appeal of OT couplings, minibatch OT and reflow: straighter marginal flow, fewer solver steps. In high dimensions the true OT coupling is unknown, so practice approximates it — the showpiece's swap-improved pairing is one such approximation, capped and disclosed there, not exact OT. Calling a path itself “the OT path” hides the choice that actually matters."
      >
        <Formula lines={[
          'OT coupling: x₁ = sign(x₀),   v(x, t) = ( sign(x) − x ) / (1 − t), constant along a trajectory',
          'one Euler step: x₀ + (sign(x₀) − x₀) = sign(x₀)   →   landing error 0',
        ]} />
        <NoteRow>
          <Note label="Why crossings bend the flow">
            With independent pairs, a point near 0 at t = 0.5 is equally likely
            to be heading for +1 or −1, so its learned velocity averages to
            near zero and it waits while t advances. The waiting is the bend,
            measured above at {fmt(independentBend)} units of extra
            travel. No bigger network fixes it — a perfect network learns the
            same average.
          </Note>
          <Note label="Reflow in one line">
            Generate pairs by running the trained model, then retrain on those
            pairs. The new coupling is closer to the model's own transport,
            trajectories straighten, and few-step sampling improves — at the
            cost of a second training run.
          </Note>
        </NoteRow>
      </Plate>

      <Plate
        label="The path"
        title="Linear, cosine and VP paths differ in coefficients, not magic"
        note="Generalise the segment to x_t = a(t)·x₀ + b(t)·x₁. The conditional velocity becomes a′(t)·x₀ + b′(t)·x₁, and everything else — marginal averaging, solver steps — is unchanged. The linear path has constant conditional velocity but its variance dips in the middle (a² + b² = 0.5 at t = 0.5 if both ends have unit variance). Cosine and VP paths keep a² + b² = 1 throughout. They differ at the ends: cosine arrives with finite slope, while the VP coefficient a(t) = √(1−t²) has a′(t) → −∞ as t → 1, so its conditional velocity is singular at the data end even though the path lands exactly. Pick a path for its coefficients and endpoint behaviour, and say which you picked."
      >
        <Formula lines={[
          'x_t = a(t)·x₀ + b(t)·x₁        conditional velocity = a′(t)·x₀ + b′(t)·x₁',
          'linear: a = 1−t, b = t      cosine: a = cos(πt/2), b = sin(πt/2)      VP: a = √(1−t²), b = t',
        ]} />
        <ControlBench label="Path and time">
          <ChoiceRow
            label="Path"
            value={pathKind}
            onChange={setPathKind}
            options={PATH_KINDS.map((id) => ({ id, label: PATH_LABELS[id] }))}
          />
          <Slider
            label="Time t"
            value={pathT}
            min={0}
            max={1}
            step={0.01}
            format={(value) => value.toFixed(2)}
            onChange={setPathT}
          />
        </ControlBench>
        <Readouts
          items={[
            {
              label: 'Coefficients a(t), b(t)',
              value: `${fmt(coeff.a)}, ${fmt(coeff.b)}`,
              detail: `point for x₀ = −1.2, x₁ = 1: ${fmt(pathPoint(pathKind, pathT, -1.2, 1))}`,
            },
            {
              label: 'Slopes a′(t), b′(t)',
              value: `${fmt(coeff.da)}, ${fmt(coeff.db)}`,
              detail: pathKind === 'vp'
                ? 'a′ diverges as t → 1: singular conditional velocity at the data end'
                : `conditional velocity for x₀ = −1.2, x₁ = 1: ${fmt(conditionalVelocity(pathKind, pathT, -1.2, 1))}`,
            },
            {
              label: 'Variance factor a² + b²',
              value: fmt(coeff.a ** 2 + coeff.b ** 2),
              detail: pathKind === 'linear'
                ? 'dips to 0.5 mid-path: the mix is quieter than either end'
                : '1 throughout: variance-preserving for unit-variance ends',
            },
            {
              label: 'Endpoints',
              value: 'a(0)=b(1)=1',
              detail: 'all three paths start exactly at noise and land exactly on data',
            },
          ]}
        />
        <Note label="Sigma schedules live elsewhere">
          Diffusion samplers parameterise the same journey by a noise level
          σ(t) — EDM, VP-SDE and friends — which is a different bookkeeping
          from the path coefficients above, with its own conventions and
          constants. That comparison is the{' '}
          <a className="font-bold underline" href="/animation/diffusion-sampling">diffusion sampling</a>{' '}
          lesson; this page does not borrow its σ values.
        </Note>
      </Plate>

      <Plate
        label="Training times"
        title="Logit-normal t spends training in the middle"
        note="Which times should training emphasise? Near t = 0 the answer is nearly pure noise and near t = 1 nearly clean data; the hard decisions happen in between. SD3 samples t from a logit-normal distribution, t = sigmoid(u) with u ~ N(μ, σ²), concentrating mass mid-path. The readouts are exact masses and densities, not samples, so nothing here depends on a random draw. Two traps: the median is sigmoid(μ) but the mode is shifted by the Jacobian — at μ = 2, σ = 1 the median is 0.881 while the mode is 0.948 — and for σ above √2 ≈ 1.41 the density turns bimodal with a dip in the middle, the opposite of the intent."
      >
        <Formula lines={[
          't = sigmoid(u),  u ~ N(μ, σ²)        density f(t) = φ((logit t − μ)/σ) / (σ·t·(1−t))',
          'median = sigmoid(μ)        mode solves logit t = μ − σ²(1 − 2t)',
        ]} />
        <ControlBench label="Logit-normal parameters">
          <Slider label="μ" value={mu} min={-2} max={2} step={0.1} format={(v) => v.toFixed(1)} onChange={setMu} />
          <Slider
            label="σ"
            value={sigma}
            min={0.2}
            max={2.5}
            step={0.05}
            format={(v) => v.toFixed(2)}
            help="SD3 uses μ = 0, σ = 1. Above σ = 1.41 the density is bimodal."
            onChange={setSigma}
          />
        </ControlBench>
        {Array.from({ length: 10 }, (_, i) => {
          const mass = logitNormalMass(i / 10, (i + 1) / 10, mu, sigma);
          return (
            <BarTrack
              key={i}
              label={`t in [${(i / 10).toFixed(1)}, ${((i + 1) / 10).toFixed(1)}]`}
              value={`${(mass * 100).toFixed(1)}%`}
              width={mass * 100}
              tone={i >= 2 && i < 8 ? 'accent' : 'warning'}
            />
          );
        })}
        <Readouts
          items={[
            {
              label: 'Mass in t ∈ [0.2, 0.8]',
              value: `${(logitNormalMass(0.2, 0.8, mu, sigma) * 100).toFixed(1)}%`,
              detail: 'SD3 settings (0, 1) give 83.4%; uniform t would give 60%',
            },
            {
              label: 'Density at t = 0.5',
              value: fmt(logitNormalPdf(0.5, mu, sigma), 2),
              detail: 'uniform density is 1 everywhere; the ends are starved on purpose',
            },
            {
              label: 'Median',
              value: fmt(logitNormalMedian(mu)),
              detail: 'sigmoid(μ): half the training times fall below this',
            },
            {
              label: modes.length > 1 ? 'Modes (bimodal)' : 'Mode',
              value: modes.map((mode) => fmt(mode)).join(' and '),
              detail: modes.length > 1
                ? 'σ > √2: mass piles at both ends and dips in the middle'
                : 'the single most likely training time; not the median unless μ = 0',
            },
          ]}
        />
      </Plate>

      <Plate
        label="The solver"
        title="Measured error per function evaluation — and Heun loses here"
        note="Sampling cost is counted in network evaluations (NFE): Euler spends one per step, Heun two. On this exact toy, at equal NFE, Euler beats Heun at every budget — the opposite of the usual higher-order story. The reason is stiffness: as t → 1 the exact marginal field steepens without bound near the atoms, Heun's predictor step overshoots into that steep region, and its corrector averages in the overshoot. A trained network smooths the field, so real samplers behave better than this worst case; the lesson is to measure error against NFE on your field instead of assuming order wins. Errors are Wasserstein-1 landing error, independent coupling."
      >
        {solverRows.map((row) => (
          <React.Fragment key={row.nfe}>
            <BarTrack
              label={`Euler, ${row.nfe} step${row.nfe === 1 ? '' : 's'} (${row.nfe} NFE)`}
              value={fmt(row.euler)}
              width={row.euler * 100}
              tone="accent"
            />
            {row.heun !== null && (
              <BarTrack
                label={`Heun, ${row.nfe / 2} step${row.nfe === 2 ? '' : 's'} (${row.nfe} NFE)`}
                value={fmt(row.heun)}
                width={row.heun * 100}
                tone="warning"
              />
            )}
          </React.Fragment>
        ))}
        <Note label="Where the error lives">
          One Euler step lands everything at the mean because v(x, 0) = −x
          carries no information about which atom — the field only learns to
          sort points as t grows. Few-step sampling therefore stands or falls
          with straightness of the marginal flow (coupling, reflow,
          distillation), not with solver cleverness alone. The showpiece
          above shows the same trade on word shapes: near pairs land in two
          steps, random pairs need dozens.
        </Note>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “Training paths are straight lines, so the model flows in straight
          lines and one step should do.” The segment is straight; the learned
          field is the average over all segments through a point, and averages
          bend where segments cross — on the exact toy, one step lands at the
          mean, a full unit from the data, and the bend costs {fmt(independentBend)} units of
          extra travel. Straightness is earned through the coupling
          (near-neighbour or OT pairing, reflow) or distillation, then verified
          by landing error per NFE — never inherited from the training
          segment. And before trusting any formula from a paper, check which
          end of t is noise: SD3's arrow points the other way.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/sd3-overview">SD3 overview</a> ·{' '}
          <a className="font-bold underline" href="/animation/diffusion-sampling">Diffusion sampling</a> ·{' '}
          <a className="font-bold underline" href="/animation/diffusion-basics">Diffusion basics</a> ·{' '}
          <a className="font-bold underline" href="/animation/dit">DiT</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="flow-matching" title="Flow matching check" />
    </div>
  );
}
