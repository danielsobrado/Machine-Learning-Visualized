import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  SHIPPED, auditKkt, augmentedSolve, buildKktLab, contourLevels,
  dualLine, penaltySolve, solveDisk, solveLine,
} from './kktModel.js';

const fmt = (v, d = 3) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));

export default function LagrangeKkt() {
  const lab = useMemo(buildKktLab, []);
  const [c, setC] = useState(SHIPPED.c);
  const [k, setK] = useState(SHIPPED.k);
  const [rho, setRho] = useState(4);
  const [showAnswer, setShowAnswer] = useState(false);

  const params = { ...SHIPPED, k, c };
  const sol = solveLine(params);
  const pen = penaltySolve({ ...params, rho });
  const aug = augmentedSolve({ ...params, rho, lambdaHat: sol.lambda });
  const audit = auditKkt(params, sol);
  const disk = solveDisk({ ax: 3, ay: 4, r: 2.5 });

  // Plot window x in [-1.5, 3.5], y in [-1, 2.5].
  const xOf = (x) => 70 + ((x + 1.5) / 5) * 580;
  const yOf = (y) => 300 - ((y + 1) / 3.5) * 270;
  const sx = 580 / 5;
  const sy = 270 / 3.5;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Lagrange multipliers, KKT conditions and duality: exact constrained quadratic with contour tangency, shadow prices, complementary slackness, penalty bias, augmented Lagrangian, SVM support vectors and a nonconvex duality gap"
        title="Every constraint has a price, and lambda is it"
        note="Exact toy, nothing simulated: minimise f(x, y) = 0.5[(x-2)^2 + k(y-1)^2] subject to x + y <= c, plus a disk, a box, an SVM and a nonconvex example, all closed form. Sign convention fixed throughout: L = f + lambda*g for g <= 0, lambda >= 0, so df*/dc = -lambda and lambda is the shadow price of the budget. The planted target (2, 1) is the problem statement, not hidden ground truth; finite-difference checks of the shadow price live in the tests as labelled evaluation. Neighbours: optimization (geometry and penalty pricing there), kNN/Naive Bayes/SVM (the margin problem whose dual is priced here), regularization (ridge as a norm budget), GRPO (the KL budget whose multiplier is beta)."
      >
        <Steps items={[
          { title: 'Tangency: at the optimum, the contour touches the constraint', body: `Unconstrained, f is minimised at the target (2, 1) with f = 0, but x + y = 3 busts the budget c = 1. The feasible optimum is where the smallest reachable contour ellipse touches the line x + y = 1: (x, y) = (${fmt(lab.line.x, 2)}, ${fmt(lab.line.y, 2)}), f = ${fmt(lab.line.f, 2)}. Touching means the gradients are parallel: grad f = (-1.6, -1.6) and the constraint gradient is (1, 1), so grad f = -lambda*(1, 1) with lambda = ${fmt(lab.line.lambda, 2)}. That is the whole Lagrange idea in one picture: at a constrained optimum there is no feasible direction that improves f, which forces grad f to be a multiple of the constraint gradient. The multiple is not decoration; the next steps spend it. Note the split (0.4, 0.6) is not the Euclidean projection of (2, 1) onto the line (that would be (1, 0)): k = 4 makes y-movement four times as expensive, so the optimum gives up more x than y. Tangency is in the objective's geometry, not the page's.`, pass: true },
          { title: 'Lambda is a shadow price: df*/dc = -lambda', body: `Relax the budget from c = 1 to c = 2 and the optimum improves from f = ${fmt(lab.line.f, 2)} to f = ${fmt(lab.relaxed.f, 2)}, with lambda falling from ${fmt(lab.line.lambda, 2)} to ${fmt(lab.relaxed.lambda, 2)}. The envelope theorem says the marginal rate is exactly df*/dc = -lambda: at c = 1, one more unit of budget buys objective at rate 1.6 per unit, and the average rate over the whole unit, 1.2, sits between the endpoint prices. This is why multipliers are reported in economics and in ML alike: lambda answers "what is this constraint costing me, per unit, right now?" A KL budget in GRPO/PPO-style training is the same object: maximise reward subject to KL <= delta, and the coefficient beta on the KL penalty is the shadow price of that budget -- fix beta and you have chosen a price, not a budget; adapt beta and you are solving for the price that meets the budget. Sign conventions vary by author; the price interpretation survives if you track which side the constraint is written on.`, pass: true },
          { title: 'KKT: four conditions, and complementary slackness picks the active set', body: `For inequalities the tangency condition grows into the KKT conditions: primal feasibility (x + y <= c), dual feasibility (lambda >= 0), stationarity (grad f + lambda grad g = 0), and complementary slackness lambda*(x + y - c) = 0. The last one is the active-set logic: either the constraint binds (slack zero, lambda may be positive) or it does not (slack negative, lambda must be 0) -- a slack constraint has price zero. At c = 4 the target is feasible, so lambda = ${fmt(lab.inactive.lambda, 0)}, f = 0, slack = 1: complementary slackness holds through the slack factor. Force equality x + y = 4 instead and lambda = ${fmt(lab.equality.lambda, 2)}, negative, because an equality can force you past where you wanted to go and its price sign flips: df*/dc = +0.8, a larger c now costs. The box version prices each bound separately: x <= 1, y <= 2 gives lambda_x = ${fmt(lab.boxOne.lambdaX, 1)}, lambda_y = ${fmt(lab.boxOne.lambdaY, 0)} (only x binds); tighten to y <= 0.5 and lambda_y = ${fmt(lab.boxBoth.lambdaY, 1)} = k(b - 0.5). Diagnosing a claimed optimum means auditing the four residuals separately, which the bench below does live.`, pass: true },
          { title: 'Duality: the dual problem is a lower bound you can compute', body: `Form L(x, y, lambda) = f + lambda(x + y - c) and minimise over x, y first: the dual function g(lambda) = inf L is a lower bound on the primal optimum for every lambda >= 0 (weak duality, always true). Here g(0) = ${fmt(dualLine(SHIPPED, 0), 2)} (the unconstrained minimum, a useless bound), g rises to g(1.6) = ${fmt(lab.line.dualValue, 2)} = f* exactly, and falls after: strong duality, zero gap, because the problem is convex and Slater's condition holds. The dual is often the easier problem: it is always concave in lambda whatever f is, and its optimum prices the constraint. The SVM is the famous ML case: the hard-margin primal minimises 0.5||w||^2 subject to margin constraints, and the dual maximises over alphas >= 0 with w = sum alpha_i y_i x_i. In the exact toy here, margins are (${lab.svm.rows.map((r) => fmt(r.margin, 0)).join(', ')}), alphas are (0.25, 0.25, 0), and complementary slackness alpha_i(margin_i - 1) = 0 says the far point at margin 3 carries alpha = 0: only support vectors, the active constraints, build w = (0.5, 0.5). Kernel SVMs exist because the dual touches the data only through inner products.`, pass: true },
          { title: 'Regularization is a constraint wearing a price tag', body: `Minimise 0.5||z - (3, 4)||^2 subject to the norm budget 0.5(||z||^2 - r^2) <= 0 with r = 2.5: the optimum is the radial projection (${fmt(disk.x, 2)}, ${fmt(disk.y, 2)}), lambda = ${fmt(disk.lambda, 2)}, f = ${fmt(disk.f, 3)}, shadow price df*/dr = ${fmt(disk.shadowPricePerRadius, 2)}. Ridge regression, min 0.5||w - a||^2 + (lambda/2)||w||^2 with lambda = 1, lands on the identical point (${fmt(lab.ridge.x, 2)}, ${fmt(lab.ridge.y, 2)}), norm ${fmt(lab.ridge.norm, 2)}: the penalised form is the Lagrangian of the norm budget, and sweeping lambda traces the same path as sweeping r, each lambda the price of its radius. Lasso is the same story with an L1 budget and a subgradient KKT condition, which is why its solution sits at corners where coordinates are exactly zero. When you tune a regularization strength you are choosing a shadow price; the constraint it prices is real whether or not you wrote it down.`, pass: true },
          { title: 'Penalty methods cheat; augmented Lagrangian does not', body: `Replace the constraint by a quadratic penalty (rho/2)max(0, x + y - c)^2 and minimise freely. The effective multiplier mu = rho*violation satisfies mu = (a + b - c)/(m + 1/rho) with m = 1 + 1/k, so violation = mu/rho is positive at every finite rho: rho = 4 gives mu = ${fmt(lab.penalty[1].mu, 3)}, violation ${fmt(lab.penalty[1].violation, 3)}, f = ${fmt(lab.penalty[1].f, 3)} -- better than the true optimum 1.6 only by busting the budget. rho = 400 shrinks violation to ${fmt(lab.penalty[3].violation, 4)} but the Hessian condition number grows with rho, so the subproblem gets harder exactly as it gets honest. The augmented Lagrangian adds a multiplier estimate: with lambda-hat = lambda* = 1.6 the solution is exact at rho = 4, violation ${fmt(lab.augmented.violation, 6)}, because the price term does the work infinite rho was doing. Updating lambda-hat += rho*violation converges to 1.6 geometrically (the tests run it to 1e-9). This is the engine inside ADMM and most production constrained solvers: prices first, penalty for stability.`, pass: true },
          { title: 'Nonconvex: KKT holds, strong duality dies, gap exactly 1', body: `Minimise (x^2 - 1)^2 subject to x = 0. The only feasible point gives p* = ${fmt(lab.gap.primal, 0)}. The dual: g(lambda) = inf_x (x^2-1)^2 + lambda x; at x = -sign(lambda) the value is -|lambda|, so g(lambda) <= -|lambda| < 0 for lambda != 0, while g(0) = 0 attained at x = +-1. Hence d* = ${fmt(lab.gap.dual, 0)} and the duality gap is exactly ${fmt(lab.gap.gap, 0)}. KKT is satisfied at the primal point (f'(0) = 0, lambda = 0) and still the dual cannot certify optimality: convexity, not KKT, was carrying strong duality. The companion example, minimise (x^2-1)^2 + y^2 subject to y = 0, has three KKT points x in {-1, 0, 1} with f = (0, 1, 0): x = 0 is a local maximum along the constraint, so without convexity KKT is necessary (under constraint qualification) but never sufficient. Neural-net training lives here: stationarity certificates say "no local feasible improvement", nothing global, and a duality gap is the honest measure of what a relaxation cannot prove.`, pass: true },
        ]}
        />

        <svg viewBox="0 0 720 340" className="w-full" role="img"
          aria-label={`Contour ellipses of the quadratic objective centred at (2, 1) with k = ${fmt(k, 1)}, constraint line x + y = ${fmt(c, 2)}, feasible half-plane below-left. Optimum at (${fmt(sol.x)}, ${fmt(sol.y)}), lambda ${fmt(sol.lambda)}, objective ${fmt(sol.f)}.${sol.active ? ' The contour is tangent to the constraint line.' : ' The constraint is slack and lambda is zero.'}`}>
          {contourLevels(6, 3).map((level) => (
            <ellipse key={level} cx={xOf(2)} cy={yOf(1)}
              rx={Math.sqrt(2 * level) * sx} ry={Math.sqrt((2 * level) / k) * sy}
              fill="none" stroke="#93c5fd" strokeWidth="1.2" />
          ))}
          <ellipse cx={xOf(2)} cy={yOf(1)}
            rx={Math.sqrt(2 * Math.max(sol.f, 1e-9)) * sx}
            ry={Math.sqrt((2 * Math.max(sol.f, 1e-9)) / k) * sy}
            fill="none" stroke="#b45309" strokeWidth="2.2" />
          <line x1={xOf(-1.5)} y1={yOf(c + 1.5)} x2={xOf(3.5)} y2={yOf(c - 3.5)}
            stroke="#dc2626" strokeWidth="2" />
          <circle cx={xOf(2)} cy={yOf(1)} r="4" fill="#334155" />
          <circle cx={xOf(sol.x)} cy={yOf(sol.y)} r="5" fill="#b45309" />
          <circle cx={xOf(pen.x)} cy={yOf(pen.y)} r="4" fill="#7c3aed" />
          <text x="48" y="22" fontSize="12.5" fill="#334155">
            Contours of f (blue), optimal contour (gold, tangent when active), budget x + y = {fmt(c, 2)} (red), penalty point (violet)
          </text>
          <text x={xOf(2) + 8} y={yOf(1) - 8} fontSize="11.5" fill="#334155">target (2, 1)</text>
          <text x={xOf(sol.x) + 8} y={yOf(sol.y) + 16} fontSize="11.5" fill="#92400e">
            optimum ({fmt(sol.x, 2)}, {fmt(sol.y, 2)}), λ = {fmt(sol.lambda, 2)}
          </text>
          <text x="48" y="330" fontSize="11.5" fill="#64748b">
            Feasible side is below-left of the red line. Drag c past 3 and the constraint goes slack: λ = 0, optimum = target.
          </text>
        </svg>

        <ControlBench label="Constraint bench">
          <Slider label="Budget c (x + y <= c)" value={c} min={-1} max={5} step={0.1}
            onChange={setC} format={(v) => fmt(v, 1)}
            help="Active while c < 3. Lambda is the price of this budget; past 3 it is slack and free." />
          <Slider label="Curvature k in y" value={k} min={0.25} max={16} step={0.25}
            onChange={setK} format={(v) => fmt(v, 2)}
            help="Expensive y-movement (large k) pushes the optimum to give up x instead; tangency follows the objective geometry." />
          <Slider label="Penalty rho" value={rho} min={0.5} max={100} step={0.5}
            onChange={setRho} format={(v) => fmt(v, 1)}
            help="Quadratic penalty strength. Violation shrinks like 1/rho but never reaches zero at finite rho." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Constrained optimum at c = ${fmt(c, 2)}, k = ${fmt(k, 2)}`,
            value: sol.active
              ? `(x, y) = (${fmt(sol.x)}, ${fmt(sol.y)}), f = ${fmt(sol.f)}, lambda = ${fmt(sol.lambda)}, shadow price df*/dc = ${fmt(sol.shadowPrice)}`
              : `(x, y) = (2, 1) = target, f = 0, lambda = 0, slack ${fmt(c - 3, 2)}: constraint inactive, price zero`,
            detail: `KKT audit: stationarity residual ${audit.stationarity.toExponential(1)}, complementary slackness ${fmt(audit.complementary, 6)}, failures: ${audit.failures.length ? audit.failures.join(', ') : 'none'}. Dual value g(lambda) = ${fmt(sol.dualValue)}${sol.active ? ' = f*, strong duality' : ''}.`,
          },
          {
            label: `Penalty vs augmented Lagrangian at rho = ${fmt(rho, 1)}`,
            value: pen.active
              ? `Penalty point (${fmt(pen.x)}, ${fmt(pen.y)}), violation ${fmt(pen.violation, 4)}, effective mu = ${fmt(pen.mu)} vs lambda* = ${fmt(pen.lambdaStar)}; augmented with lambda-hat = lambda*: violation ${fmt(aug.violation, 6)}`
              : 'Budget slack: penalty and constraint agree at the target, violation 0',
            detail: `Reference (shipped c = 1, k = 4): rho = 4 violation ${fmt(lab.penalty[1].violation, 3)}, rho = 400 violation ${fmt(lab.penalty[3].violation, 4)}; augmented exact at rho = 4 with the right price.`,
          },
          {
            label: 'Prices elsewhere in ML',
            value: `Disk budget r = 2.5 around (3, 4): lambda = ${fmt(disk.lambda, 2)} = ridge parameter landing on the same point; SVM alphas (0.25, 0.25, 0), only support vectors build w; GRPO beta is the shadow price of the KL budget`,
            detail: 'Regularization strength, SVM dual weights and KL coefficients are one object: the price of a constraint, chosen or solved for.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Nonconvex verdict (exact)',
            value: `min (x^2-1)^2 s.t. x = 0: primal ${fmt(lab.gap.primal, 0)}, dual ${fmt(lab.gap.dual, 0)}, duality gap ${fmt(lab.gap.gap, 0)}; KKT holds at the optimum and certifies nothing global`,
            detail: 'Weak duality always; strong duality needs convexity (plus a constraint qualification such as Slater).',
          },
          {
            label: 'Numbers to remember',
            value: `Shipped: optimum (0.4, 0.6), lambda 1.6, f 1.6; relax c 1->2 and f falls to 0.4; penalty rho = 4 violates by 1/3; SVM far point alpha = 0 at margin 3`,
            detail: 'Tangency, price, complementary slackness and penalty bias, each with a number attached.',
          },
          {
            label: 'Diagnosis checklist',
            value: 'Feasible? Lambda sign right for the convention? Slack times lambda zero? Gradient parallel to constraint gradient? Each no names a different failure',
            detail: 'Audit the four KKT residuals separately; a single combined score hides which condition broke.',
          },
        ]}
        />
        <Formula lines={[
          `Lagrangian (g <= 0 convention): L = f + lambda*g, lambda >= 0; shipped f = 0.5[(x-2)^2 + 4(y-1)^2], g = x + y - 1, lambda* = ${fmt(lab.line.lambda, 2)}`,
          `Stationarity: x = a - lambda, y = b - lambda/k; lambda = (a + b - c)/(1 + 1/k) when active, else 0 by complementary slackness`,
          `Shadow price: df*/dc = -lambda; c = 1: -1.6, c = 2: -0.8, c >= 3: 0; equality x + y = 4: lambda = -0.8, df*/dc = +0.8`,
          `Dual: g(lambda) = inf_z L <= f* always; convex shipped problem g(1.6) = f* = 1.6; nonconvex (x^2-1)^2, x = 0: d* = 0 < p* = 1, gap 1`,
          `Penalty: mu = (a+b-c)/(m + 1/rho), violation = mu/rho > 0 at finite rho; augmented with lambda-hat = lambda* exact at any rho`,
          `SVM/ridge/KL: alpha_i(margin_i - 1) = 0, w = sum alpha_i y_i x_i; ridge lambda = disk-budget price; GRPO beta = KL-budget price`,
        ]}
        />
        <Note tone="accent" label="Check" title="A solver returns (x, y) = (2, 1) with lambda = 0.5 for the shipped problem (c = 1). Which KKT conditions fail, and what is the repair?">
          <p>{showAnswer
            ? 'Two fail. Primal feasibility: x + y = 3 > c = 1, the target busts the budget by 2. Stationarity: grad f + lambda(1, 1) = (0.5, 0.5), not zero. Complementary slackness also fails: lambda*(x + y - c) = 0.5*2 = 1, not 0 -- a positive price on a violated constraint. Dual feasibility alone passes (lambda >= 0). The repair is the tangency point (0.4, 0.6) with lambda = 1.6: feasible with equality, stationarity exact, complementary slackness zero through the binding constraint. Auditing residuals separately names the failure; a single optimality score would not.'
            : 'Audit the four conditions one at a time: feasibility, lambda sign, slack times lambda, gradient parallel to (1, 1).'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../optimization">optimization</a>{' '}
          (convexity, saddles and penalty pricing in the wider landscape),{' '}
          <a href="../knn-naive-bayes-svm">kNN, Naive Bayes, SVM</a>{' '}
          (the margin problem whose dual and support vectors are priced here),{' '}
          <a href="../regularization">regularization</a>{' '}
          (ridge and lasso as norm budgets), and{' '}
          <a href="../grpo-reasoning">GRPO</a>{' '}
          (the KL budget whose multiplier is beta).
        </p>
      </Plate>
    </div>
  );
}
