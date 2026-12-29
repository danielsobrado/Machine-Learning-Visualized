import React, { useMemo, useState } from 'react';
import {
  constrainedOptimum,
  convexCaveats,
  newtonCost,
  newtonDoubleWell,
  newtonQuartic,
  penaltyOptimum,
  saddleEscapeSteps,
  saddleOdds,
  secondOrderTest,
  symmetryMinima,
} from './optimizationAuditModel.js';

const num = (value, digits = 3) => (value === null ? 'undefined' : value.toFixed(digits));

function Card({ title, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
      <strong className="block text-xs uppercase tracking-wide text-emerald-700">{title}</strong>
      {children}
    </div>
  );
}

export default function OptimizationAuditLab() {
  const [dimensions, setDimensions] = useState(20);
  const data = useMemo(() => ({
    odds: saddleOdds(dimensions),
    escapeSlow: saddleEscapeSteps({ growthPerStep: 0.01 }),
    escapeFast: saddleEscapeSteps({ growthPerStep: 0.1 }),
    cost: newtonCost(1e6),
    quartic: newtonQuartic(2, 5),
    doubleWell: newtonDoubleWell(0.1),
    constrained: constrainedOptimum(),
    penaltySoft: penaltyOptimum({ rho: 10 }),
    penaltyStiff: penaltyOptimum({ rho: 100 }),
    convex: convexCaveats(),
    symmetry: symmetryMinima(10),
  }), [dimensions]);

  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wide text-emerald-700">Audit plate</p>
      <h2 className="mt-1 text-xl font-black text-slate-950">Geometry first: saddles, constraints and second-order prices</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        The panels above race update rules on one valley — that comparison belongs to the
        Optimizers lesson, and at a shared learning rate it is not even fair, since Adam
        steps about one learning rate per coordinate whatever the gradient scale. This
        lesson owns the problem itself. Every number below is a closed form under its
        stated convention.
      </p>

      <label className="mt-4 grid max-w-md gap-2 text-sm font-bold text-slate-700">
        Directions at a critical point: {dimensions} → chance all curve up{' '}
        {data.odds.probabilityAllUp < 0.001
          ? data.odds.probabilityAllUp.toExponential(1)
          : num(data.odds.probabilityAllUp, 4)}
        <input
          min="2" max="100" step="1" type="range" value={dimensions}
          onChange={(event) => setDimensions(Number(event.target.value))}
        />
      </label>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card title="In high dimensions, flat points are saddles">
          If each of {dimensions} Hessian directions is equally likely to curve up or down,
          a critical point is a local minimum with probability 2<sup>−{dimensions}</sup>,
          and expects {num(data.odds.expectedDownhillDirections, 0)} downhill directions.
          At 100 directions the all-up chance is about 8×10<sup>−31</sup>: bad local minima
          are not the obstacle, saddles are. Escaping one is still slow — an offset of
          10<sup>−6</sup> growing 1% per step needs {data.escapeSlow} steps to reach size 1,
          against {data.escapeFast} steps at 10% growth. Near-zero gradient can mean
          &ldquo;almost escaped&rdquo;, not converged.
        </Card>
        <Card title="Newton is exact on quadratics and priced like it">
          One Newton step solves any quadratic exactly, but at a million parameters the
          Hessian holds {(data.cost.hessianEntries / 1e12).toFixed(0)} trillion entries —
          {(data.cost.hessianBytes / 1e12).toFixed(0)} TB in fp32 — and the solve costs
          about {(data.cost.solveFlops / 1e18).toFixed(2)}×10<sup>18</sup> flops. L-BFGS
          keeps 10 correction pairs instead: {(data.cost.lbfgsBytes / 1e6).toFixed(0)} MB.
          That gap, not accuracy, is why first-order methods train networks and
          quasi-Newton methods approximate the curvature they cannot store.
        </Card>
        <Card title="Newton seeks stationary points, including maxima">
          On the double well (x² − 1)², Newton from x = 0.1 converges
          to {num(data.doubleWell, 6)} — the local maximum between the two minima at ±1 —
          because it divides by the curvature without checking its sign. On x⁴ it only
          shrinks x by 2/3 per step (2 → {num(data.quartic)} in five steps), since the
          Hessian vanishes at the optimum. Quadratic convergence is a property of
          well-behaved curvature near the solution, not of the method alone. Damping
          (H + λI) and trust regions exist to repair exactly these two failures.
        </Card>
        <Card title="A constrained optimum need not have zero gradient">
          Minimise ½[(x−2)² + (y−2)²] subject to x + y ≤ 1. The unconstrained optimum
          (2, 2) is infeasible; the constrained optimum is (0.5, 0.5) with gradient
          (−1.5, −1.5), not zero. KKT stationarity balances it against the constraint
          normal with multiplier λ = {num(data.constrained.lambda, 1)}: every feasible
          step is uphill even though the gradient points downhill. The price of the
          constraint is loss {num(data.constrained.loss, 2)} instead of 0, and λ is the
          marginal price of tightening it further.
        </Card>
        <Card title="Penalties buy feasibility only in the limit">
          Replace the constraint by a quadratic penalty with weight ρ. At ρ = 10 the
          optimum still violates x + y ≤ 1 by {num(data.penaltySoft.violation)}; at
          ρ = 100 by {num(data.penaltyStiff.violation)}. Violation shrinks like 1/ρ and
          reaches zero only as ρ → ∞, while large ρ makes the penalised problem itself
          ill-conditioned. A penalty is a trade, not a constraint — projection and
          augmented Lagrangians are how exact feasibility is recovered.
        </Card>
        <Card title="Convex is not the same as easy, or solvable">
          e<sup>x</sup> is convex with infimum {data.convex.exponentialInfimum} and no
          minimizer at all — the optimum is at x = −∞. x⁴ is convex with a minimizer,
          but zero curvature there means fixed-step gradient descent from x = 1 is still
          at {num(data.convex.quarticAfterSteps)} after 100 steps. What buys fast rates
          is strong convexity plus smoothness, and separable logistic regression (convex,
          infimum at infinite weights) has neither a minimizer nor a finite answer.
        </Card>
        <Card title="Symmetry manufactures equivalent minima">
          Permuting 10 hidden units gives {data.symmetry.toLocaleString('en-US')} different
          parameter settings for exactly the same function, and ReLU rescaling
          (αw, v/α) gives a continuum of them joined by flat directions. &ldquo;Many
          equally good minima&rdquo; is therefore guaranteed by architecture alone; it says
          nothing about whether the minima generalise equally, which is a question about
          which minimum the dynamics select, not how many exist.
        </Card>
        <Card title="Check: gradient zero and Hessian positive semidefinite — minimum?">
          Not necessarily. The second-order test here reads
          &ldquo;{secondOrderTest([1, 0])}&rdquo; when one eigenvalue is zero: x⁴ has a
          minimum at 0, −x⁴ a maximum and x³ an inflection, all with zero gradient and
          zero Hessian. Positive definite is sufficient, semidefinite is only necessary —
          and at a constrained optimum the gradient need not be zero at all.
        </Card>
      </div>

      <p className="mt-4 text-sm leading-6 text-slate-700">
        Neighbours: <a className="font-bold text-emerald-800 underline" href="../gradient-descent/">gradient descent</a> prices
        conditioning and step budgets, <a className="font-bold text-emerald-800 underline" href="../optimizers/">optimizers</a> own
        momentum and Adam state, and <a className="font-bold text-emerald-800 underline" href="../gradient-problems/">gradient problems</a> price
        vanishing and exploding curvature through depth.
      </p>
    </section>
  );
}
