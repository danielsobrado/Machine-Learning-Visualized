import React, { useMemo, useState } from 'react';
import {
  exactLineSearchStep,
  gdContraction,
  momentumContraction,
  saddleEscapeSteps,
  sgdExcessLoss,
  simulateSgdFloor,
  stabilityLimit,
  stepsToReduce,
} from './gradientDescentModel';

// Exact quadratics only: f(x,y)=½(μx²+Ly²) with μ=1, L=κ.
export default function ConditioningLab() {
  const [logKappa, setLogKappa] = useState(2);
  const [alpha, setAlpha] = useState(0.1);
  const kappa = 10 ** logKappa;
  const gdSteps = stepsToReduce(gdContraction(kappa));
  const momSteps = stepsToReduce(momentumContraction(kappa));
  const floor = sgdExcessLoss(alpha, 2);
  const simFloor = useMemo(() => simulateSgdFloor({ alpha }), [alpha]);
  const line = exactLineSearchStep(1, kappa, 1, 0.1);

  return (
    <div className="space-y-5 p-4">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-2xl font-black text-slate-950">Conditioning sets the step budget</h2>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          On f(x,y)=½(x²+κy²) the steepest direction caps the step at α&lt;2/κ — the stability
          limit is 2/L, set by the largest curvature, not the average. Even at the optimal fixed
          step, plain descent contracts the error by (κ−1)/(κ+1) per step, so the step count
          grows like κ. Optimally tuned momentum contracts by (√κ−1)/(√κ+1): conditioning
          enters through √κ. That square root is the whole case for momentum.
        </p>
        <label className="mt-4 block text-sm font-bold text-slate-700">
          Condition number κ = {kappa.toLocaleString()}
          <input className="mt-2 w-full" type="range" min="0" max="3" step="0.25" value={logKappa}
            onChange={(e) => setLogKappa(Number(e.target.value))} />
        </label>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-black uppercase tracking-wide text-slate-500">Stability limit 2/L</p>
            <strong className="mt-1 block text-2xl font-black">{stabilityLimit(kappa).toPrecision(2)}</strong>
            <p className="mt-1 text-sm text-slate-600">Above this, the steep direction diverges.</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-black uppercase tracking-wide text-slate-500">GD steps to 10⁻⁶</p>
            <strong className="mt-1 block text-2xl font-black">{gdSteps.toLocaleString()}</strong>
            <p className="mt-1 text-sm text-slate-600">Contraction {gdContraction(kappa).toFixed(3)} per step.</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-black uppercase tracking-wide text-slate-500">Momentum steps</p>
            <strong className="mt-1 block text-2xl font-black">{momSteps.toLocaleString()}</strong>
            <p className="mt-1 text-sm text-slate-600">Contraction {momentumContraction(kappa).toFixed(3)} per step.</p>
          </div>
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-black uppercase tracking-wide text-slate-500">Exact line search α*</p>
            <strong className="mt-1 block text-2xl font-black">{line.alpha.toPrecision(3)}</strong>
            <p className="mt-1 text-sm text-slate-600">
              From (1, 0.1): lands at ({line.nextX.toFixed(3)}, {line.nextY.toFixed(4)}). The steep
              coordinate is nearly solved; the flat one barely moves. Successive gradients are
              orthogonal — that is the zigzag.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-black text-slate-950">SGD does not converge to a point</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          With gradient noise of variance 1 on f(w)=w², constant-step SGD settles into a
          stationary distribution whose excess loss here is α/(4−4α), exactly
          {' '}{floor.toFixed(4)} at α={alpha.toFixed(3)} (seeded simulation: {simFloor.toFixed(4)}).
          Halving α roughly halves the floor but doubles the time to reach it; only a decaying
          schedule removes the floor. A noisy loss curve that stops improving may be at its
          noise floor, not at a minimum.
        </p>
        <label className="mt-4 block text-sm font-bold text-slate-700">
          SGD step α = {alpha.toFixed(3)}
          <input className="mt-2 w-full" type="range" min="0.01" max="0.4" step="0.01" value={alpha}
            onChange={(e) => setAlpha(Number(e.target.value))} />
        </label>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Saddles are the mirror image: on f(x,y)=x²−y² with α=0.1, starting at y=10⁻⁶ takes{' '}
          {saddleEscapeSteps(0.1, 1e-6).toFixed(0)} steps for |y| to reach 1, because the escape
          direction only grows by ×1.2 per step. At exactly y=0 it never escapes — gradient
          descent cannot leave a saddle it starts exactly on, which is why noise and random
          starts matter.
        </p>
        <p className="mt-3 text-sm font-bold text-slate-800">
          Check: κ=100, optimal fixed step. Roughly how many GD steps to cut the error by 10⁶ —
          and how many with momentum? (691 versus 69: momentum buys the square root.)
        </p>
      </section>
    </div>
  );
}
