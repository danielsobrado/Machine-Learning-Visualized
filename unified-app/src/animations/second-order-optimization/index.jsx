import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Steps,
} from '../_shared/notebook';
import {
  TOY, buildSecondOrderLab, preconditionedCondition, quadraticHessian,
  quadraticValue, runQuadraticMethod, runSaddleMethod,
} from './secondOrderModel.js';

const f3 = (v) => v.toFixed(3);
const sci = (v) => (v === 0 ? '0' : v < 0.001 ? v.toExponential(1) : f3(v));
const METHOD_LABELS = {
  gd: 'Gradient descent (optimal fixed step)',
  diagonal: 'Exact diagonal (Jacobi) preconditioning',
  adam: 'Adam (diagonal, estimated from gradients)',
  newton: 'Newton (full Hessian)',
};
const METHOD_COLORS = {
  gd: '#b45309', diagonal: '#0f766e', adam: '#7c3aed', newton: '#b91c1c',
};
const SADDLE_LABELS = {
  newton: 'Pure Newton',
  gd: 'Gradient descent',
  damped: 'Damped Newton, lambda = 2',
  eigenFlip: 'Eigenvalue flip |H|',
  negativeCurvature: 'Negative-curvature step, then GD',
};

export default function SecondOrderOptimization() {
  const [kappa, setKappa] = useState(TOY.kappa);
  const [angleDeg, setAngleDeg] = useState(TOY.angleDeg);
  const [saddleMethod, setSaddleMethod] = useState('newton');
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildSecondOrderLab, []);
  const {
    condition, angleSweep, kappaSweep, damping, singular, saddle,
    saddleExactStart, regressionAtTruth, regression, regressionWrongSign,
    kronecker, kroneckerExact, costs, stepsToTolerance, adamLrSweep,
  } = lab;

  const bench = useMemo(() => Object.fromEntries(
    Object.keys(METHOD_LABELS).map((method) => [
      method, runQuadraticMethod(method, { kappa, angleDeg }),
    ]),
  ), [kappa, angleDeg]);
  const benchCondition = preconditionedCondition(kappa, angleDeg);
  const benchStart = quadraticValue(TOY.start, quadraticHessian(kappa, angleDeg));
  const saddleRun = useMemo(
    () => runSaddleMethod(saddleMethod),
    [saddleMethod],
  );

  const W = 860; const H = 460;
  const px = (x) => 70 + ((x + 1) / 4) * (W - 140);
  const py = (y) => H - 50 - ((y + 1.5) / 4) * (H - 110);
  const clampX = (x) => Math.max(-1, Math.min(3, x));
  const clampY = (y) => Math.max(-1.5, Math.min(2.5, y));
  const theta = (angleDeg * Math.PI) / 180;
  // Contour f = c is an ellipse with semi-axes sqrt(2c/kappa) along the
  // stiff eigenvector and sqrt(2c) along the flat one, rotated by theta.
  const contour = (c) => {
    const points = [];
    for (let i = 0; i <= 72; i += 1) {
      const t = (i / 72) * 2 * Math.PI;
      const u = Math.sqrt((2 * c) / kappa) * Math.cos(t);
      const v = Math.sqrt(2 * c) * Math.sin(t);
      const x = TOY.optimum[0] + u * Math.cos(theta) - v * Math.sin(theta);
      const y = TOY.optimum[1] + u * Math.sin(theta) + v * Math.cos(theta);
      points.push(`${px(clampX(x)).toFixed(1)},${py(clampY(y)).toFixed(1)}`);
    }
    return points.join(' ');
  };
  const pathPoints = (path) => path
    .map(([x, y]) => `${px(clampX(x)).toFixed(1)},${py(clampY(y)).toFixed(1)}`)
    .join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Second-order optimisation"
        title="Curvature rescales the valley, and the same map leads straight to a saddle"
        note={`Exact toys, disclosed. The valley is a rotated quadratic f(x) = 0.5 (x-x*)^T H (x-x*) with eigenvalues kappa and 1, optimum x* = (${TOY.optimum.join(', ')}), shipped at kappa = ${TOY.kappa} rotated ${TOY.angleDeg} degrees, so the diagonal of H (${condition.diagonalEntries.map((v) => v.toFixed(2)).join(', ')}) hides an off-diagonal of ${condition.offDiagonal.toFixed(2)}. Newton, gradient descent at its optimal fixed step 2/(kappa+1), exact diagonal (Jacobi) preconditioning and real Adam (lr ${TOY.adamLr}, betas 0.9/0.999) all start at (${TOY.start.join(', ')}) with the same ${TOY.budget}-step budget; only the update differs. The saddle is f(x,y) = 5x^2 - 0.5y^2 + 0.25y^4, minima (0, +/-1) at f = -0.25, saddle at the origin with Hessian eigenvalues 10 and -1. The small net is mu = a*tanh(b*x) on ${TOY.dataSize} seeded points (true a, b = ${TOY.trueTheta.join(', ')}, sigma ${TOY.sigma}), where Gauss-Newton, the true Hessian and Fisher information are closed form. The Kronecker bench is one ${TOY.layerOut}x${TOY.layerIn} layer: a planted Kronecker matrix perturbed by a disclosed seeded symmetric term of relative size ${TOY.kroneckerPerturbation}, so approximation error is measured against the full 12x12 matrix. Neighbours: gradient descent (conditioning and the stability limit), optimization (geometry, saddles and Newton cost in outline), optimizers (Adam's bias correction, epsilon and decay in detail).`}
      >
        <Steps items={[
          { title: 'A preconditioner is a change of coordinates', body: 'Gradient descent uses one step size for every direction, so the stiffest direction (largest Hessian eigenvalue) caps the step and the flattest direction crawls: the condition number kappa is the ratio, and it prices the iteration count. A preconditioner P replaces the step -lr*g with -P^-1 g, rescaling coordinates so the valley looks round. Newton is the extreme case P = H, which makes the preconditioned condition number 1 and solves a quadratic in one step. Diagonal preconditioners (Jacobi, Adam, RMSProp) rescale axes only, which works exactly when the valley axes align with the coordinates and fails as they rotate.', pass: true },
          { title: 'Newton seeks stationary points, not minima', body: 'The Newton step solves H d = g, the stationary point of the local quadratic model. Where H has a negative eigenvalue that stationary point is a saddle or maximum, and pure Newton converges to it happily. Damping (H + lambda I), flipping negative eigenvalues to their absolute values, or stepping explicitly along a negative-curvature direction are three different repairs: damping past |lambda_min| makes the system positive definite, the flip keeps the curvature magnitude, and the negative-curvature step is the only one that escapes from exactly on the stable manifold.', pass: true },
          { title: 'Gauss-Newton and Fisher drop the residual term', body: 'For least squares the Hessian is J^T J plus a residual-weighted second-derivative term. Gauss-Newton keeps only J^T J, which is always positive semidefinite; Fisher information for Gaussian noise is J^T J / sigma^2, the expectation of the Hessian, where the residual term vanishes in expectation because residuals have mean zero at the truth. Both are approximations whose error is exactly the dropped term: small near a good fit, sign-flipping far from one. Levenberg damping (J^T J + lambda I) interpolates between Gauss-Newton and gradient descent and doubles as a trust region.', pass: true },
          { title: 'Kronecker structure is the affordable middle', body: 'A full Hessian for d parameters has d^2 entries and a Cholesky factorisation costs about d^3/3 flops, which is why nobody runs Newton on a large network. For one weight matrix, KFAC approximates the Fisher block as a Kronecker product of an input covariance and an output-gradient covariance; Shampoo builds two-sided preconditioners from gradient outer products GG^T and G^T G with fourth roots. Storage drops from d^2 to roughly 2d for a square layer. The approximation is exact only if the true matrix really is a Kronecker product, so the honest question is how much step quality the structure buys per stored number, which the bench below measures.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`Contours of the rotated quadratic with condition number ${kappa} at ${angleDeg} degrees, and ${TOY.budget}-step trajectories from the same start for gradient descent, exact diagonal preconditioning, Adam and Newton. Final values: ${Object.entries(bench).map(([m, r]) => `${METHOD_LABELS[m]} ${sci(r.finalValue)}`).join(', ')}.`}>
          {[1, 5, 20, 80, 320].map((c) => (
            <polyline key={c} points={contour(c)} fill="none" stroke="#94a3b8" strokeWidth="1" />
          ))}
          {Object.entries(bench).map(([method, run]) => (
            <polyline key={method} points={pathPoints(run.path)} fill="none"
              stroke={METHOD_COLORS[method]} strokeWidth={method === 'newton' ? 2.6 : 1.8} />
          ))}
          <circle cx={px(TOY.start[0])} cy={py(TOY.start[1])} r="5" fill="#1e293b" />
          <text x={px(TOY.start[0]) + 9} y={py(TOY.start[1]) + 4} fontSize="13" fontWeight="600" fill="#1e293b">
            {`start, f = ${benchStart.toFixed(1)}`}
          </text>
          <circle cx={px(TOY.optimum[0])} cy={py(TOY.optimum[1])} r="5" fill="none" stroke="#1e293b" strokeWidth="2" />
          <text x={px(TOY.optimum[0]) + 9} y={py(TOY.optimum[1]) + 4} fontSize="13" fontWeight="600" fill="#1e293b">
            optimum x*
          </text>
          <text x={px(-1)} y={26} fontSize="13" fontWeight="600" fill="#1e293b">
            {`kappa = ${kappa}, rotation ${angleDeg} degrees, ${TOY.budget} steps each: `}
            {Object.entries(bench).map(([m, r]) => `${m} f = ${sci(r.finalValue)}`).join(' · ')}
          </text>
          <text x={px(-1)} y={H - 12} fontSize="12" fill="#334155">
            {Object.entries(METHOD_LABELS).map(([m, label]) => `${label}: ${m}`).join('   ')}
          </text>
        </svg>

        <ControlBench label="Second-order bench">
          <label className="flex flex-col gap-1 text-sm">
            Condition number kappa (eigenvalues kappa and 1)
            <select value={kappa} onChange={(e) => setKappa(Number(e.target.value))}>
              <option value={10}>10 (mild valley)</option>
              <option value={100}>100 (shipped default)</option>
              <option value={1000}>1000 (severe valley)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Valley rotation (diagonal preconditioning lives or dies here)
            <select value={angleDeg} onChange={(e) => setAngleDeg(Number(e.target.value))}>
              <option value={0}>0 degrees (axes aligned)</option>
              <option value={15}>15 degrees</option>
              <option value={30}>30 degrees (shipped default)</option>
              <option value={45}>45 degrees (diagonal is blind)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Saddle escape method (start (0.6, 0.08), minima at (0, +/-1))
            <select value={saddleMethod} onChange={(e) => setSaddleMethod(e.target.value)}>
              {Object.entries(SADDLE_LABELS).map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: 'Same start, same budget: what curvature buys',
            value: `f after ${TOY.budget} steps from ${lab.quadraticStartValue.toFixed(1)}: GD ${f3(lab.quadratic.gd.finalValue)}, diagonal ${f3(lab.quadratic.diagonal.finalValue)}, Adam ${f3(lab.quadratic.adam.finalValue)}, Newton ${sci(lab.quadratic.newton.finalValue)}; steps to f < 1e-4: GD ${stepsToTolerance.gd}, diagonal ${stepsToTolerance.diagonal}, Adam ${stepsToTolerance.adam}, Newton ${stepsToTolerance.newton}`,
            detail: `Newton is exact in one step because the model is quadratic; that is the ceiling every approximation is priced against. Adam looks best at step ${TOY.budget} (f = ${f3(lab.quadratic.adam.finalValue)}) yet needs ${stepsToTolerance.adam} steps to reach 1e-4, no better than GD's ${stepsToTolerance.gd}: its per-coordinate step is capped near the learning rate, so it descends fast then orbits the optimum at radius set by lr. The lr sweep makes the trade explicit: ${adamLrSweep.map((s) => `lr ${s.adamLr} -> f60 ${f3(s.finalValue)}, ${s.steps} steps`).join(' · ')}. Diagonal preconditioning with the exact diagonal only reaches f = ${f3(lab.quadratic.diagonal.finalValue)} because at ${TOY.angleDeg} degrees most of the curvature is off-diagonal.`,
          },
          {
            label: 'Rotation is what defeats diagonal methods',
            value: `preconditioned condition number: raw ${condition.raw}, diagonal ${condition.diagonal.toFixed(1)}, Newton 1; angle sweep diagonal condition ${angleSweep.map((a) => `${a.angleDeg}deg -> ${a.condition.diagonal.toFixed(1)}`).join(' · ')}; diagonal f after ${TOY.budget} steps ${angleSweep.map((a) => `${a.angleDeg}deg -> ${sci(a.diagonalFinal)}`).join(' · ')}`,
            detail: `At 0 degrees the exact diagonal is the whole Hessian and diagonal preconditioning solves the problem in one step. At 45 degrees both diagonal entries are equal, the preconditioner is a scalar multiple of the identity, the condition number stays ${angleSweep[3].condition.diagonal.toFixed(0)} and the diagonal run matches GD exactly (f = ${f3(angleSweep[3].diagonalFinal)} vs ${f3(angleSweep[3].gdFinal)}). Adam and RMSProp inherit this blindness: they estimate a diagonal, so a rotated valley is invisible to them however well the diagonal is estimated. Kappa sweep for GD steps to 1e-4: ${kappaSweep.map((s) => `kappa ${s.kappa} -> ${s.gdSteps}`).join(' · ')}, growing like kappa, while Newton stays at 1.`,
          },
          {
            label: 'Damping: trust region in one parameter',
            value: damping.map((d) => `lambda ${d.lambda}: |step| ${d.stepNorm.toFixed(3)}, f after ${sci(d.valueAfter)}, cos with -g ${d.cosineWithGradient.toFixed(3)}`).join(' · '),
            detail: `Adding lambda to the diagonal shrinks the step monotonically and rotates it from the Newton direction toward the gradient direction. On this quadratic lambda = 0 is already perfect, so damping only costs; its value appears where the quadratic model is wrong or indefinite. Read lambda as a trust-region price: the step norm falls as lambda rises, so choosing lambda to hit a target radius is exactly the trust-region subproblem. The singular case shows the other edge: with Hessian eigenvalues ${singular.eigenvalues.join(' and ')} and gradient component 0.5 along the null direction, the Newton system has no solution at all, the pseudoinverse step ${JSON.stringify(singular.pseudoinverseStep)} ignores the null direction, and damped steps explode as lambda falls (${singular.damped.map((d) => `lambda ${d.lambda} -> |step| ${d.stepNorm.toFixed(2)}`).join(' · ')}), because damping manufactures curvature 1/lambda where there is none.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: `Saddle: ${SADDLE_LABELS[saddleMethod]} from (0.6, 0.08)`,
            value: `final (${saddleRun.final.map((v) => v.toFixed(3)).join(', ')}), f = ${saddleRun.finalValue.toFixed(3)}, escaped (f < -0.24) at step ${saddleRun.escapedAt ?? 'never'}; all methods: ${Object.entries(saddle).map(([m, r]) => `${m} ${r.escapedAt ?? 'never'}`).join(' · ')}`,
            detail: `Pure Newton converges to the saddle itself (f = ${saddle.newton.finalValue.toFixed(3)} at the origin) because it seeks stationary points: the negative eigenvalue -1 is information it uses to go uphill in y. GD escapes by slow exponential growth along y, reaching f < -0.24 at step ${saddle.gd.escapedAt}. Damping with lambda = 2, past |lambda_min| = 1, makes H + lambda I positive definite and escapes at step ${saddle.damped.escapedAt}; flipping the negative eigenvalue escapes at step ${saddle.eigenFlip.escapedAt}; one explicit negative-curvature step then GD escapes at step ${saddle.negativeCurvature.escapedAt}. From exactly (0.6, 0), on the stable manifold, only the negative-curvature step escapes at all (step ${saddleExactStart.negativeCurvature.escapedAt}); GD, damped Newton and the flip all sit at the saddle forever because the gradient has no y component to amplify.`,
          },
          {
            label: 'Gauss-Newton, Hessian and Fisher on the small net',
            value: `at truth: GN eigenvalues ${regressionAtTruth.gnEigen.map(f3).join(' / ')}, Hessian ${regressionAtTruth.hessianEigen.map(f3).join(' / ')}, Fisher ${regressionAtTruth.fisherEigen.map((v) => v.toFixed(1)).join(' / ')}; from theta (${TOY.offTheta.join(', ')}), loss ${f3(regression.at.loss)}: Newton step -> ${f3(regression.newton.lossAfter)}, full GN -> ${f3(regression.gaussNewton.lossAfter)}, Levenberg ${regression.levenberg.map((l) => `lambda ${l.lambda} -> ${f3(l.lossAfter)}`).join(' · ')}`,
            detail: `Fisher is exactly Gauss-Newton over sigma^2 (eigenvalues ${regressionAtTruth.fisherEigen.map((v) => v.toFixed(1)).join(' / ')} = GN / ${TOY.sigma ** 2}), so natural-gradient and Gauss-Newton steps point the same way here and differ only in scale convention. At the truth the Hessian and GN nearly agree because residuals are pure noise; at the wrong-sign theta (-1, 1) the residual term flips the small eigenvalue: Hessian ${regressionWrongSign.hessianEigen.map(f3).join(' / ')} is indefinite while GN ${regressionWrongSign.gnEigen.map(f3).join(' / ')} stays positive semidefinite, which is the safety GN buys. It is not free: the full GN step overshoots to loss ${f3(regression.gaussNewton.lossAfter)}, worse than the Newton step's ${f3(regression.newton.lossAfter)}, and damped GN at lambda 0.1 reaches ${f3(regression.levenberg[1].lossAfter)}, the best of the three. Damping is doing trust-region work again, now on a model that is actually wrong.`,
          },
          {
            label: 'Kronecker (KFAC/Shampoo) vs diagonal vs full, priced',
            value: `storage full ${kronecker.storage.full}, Kronecker ${kronecker.storage.kronecker}, diagonal ${kronecker.storage.diagonal}; relative matrix error: nearest Kronecker ${(100 * kronecker.nearestError).toFixed(1)}%, diagonal ${(100 * kronecker.diagonalError).toFixed(1)}% (exact-Kronecker case: ${(100 * kroneckerExact.nearestError).toFixed(1)}% vs ${(100 * kroneckerExact.diagonalError).toFixed(1)}%); quadratic reduction captured: Kronecker ${(100 * kronecker.steps.kronecker.reductionRatio).toFixed(1)}%, diagonal ${(100 * kronecker.steps.diagonal.reductionRatio).toFixed(1)}%`,
            detail: `When the matrix really is a Kronecker product the approximation is exact (error ${sci(kroneckerExact.nearestError)}) while the diagonal still misses ${(100 * kroneckerExact.diagonalError).toFixed(1)}% of it; that gap is the rotation blindness above, in layer form. With the disclosed perturbation the nearest Kronecker product still captures ${(100 * kronecker.steps.kronecker.reductionRatio).toFixed(1)}% of the exact Newton reduction against the diagonal's ${(100 * kronecker.steps.diagonal.reductionRatio).toFixed(1)}%, at ${kronecker.storage.kronecker} stored numbers against ${kronecker.storage.full}. KFAC's factors are Fisher expectations (input and output-gradient covariances); Shampoo's come from the gradient matrix itself, L = GG^T and R = G^T G with fourth roots: here that rescales the gradient norm from ${kronecker.shampoo.gradientNorm.toFixed(2)} to ${kronecker.shampoo.preconditionedNorm.toFixed(2)} at cosine ${kronecker.shampoo.cosineWithGradient.toFixed(3)} with the raw gradient and ${kronecker.shampoo.cosineWithNewtonStep.toFixed(3)} with the exact Newton step, a rescaling more than a rotation. The cost table is why any of this matters: at ${costs[2].params.toLocaleString('en-US')} parameters a full Hessian is ${costs[2].hessianEntries.toExponential(0)} entries (${(costs[2].hessianBytesFp32 / 1e12).toFixed(0)} TB in fp32) and Cholesky is about ${(costs[2].choleskyFlops).toExponential(1)} flops, against ${costs[2].diagonalEntries.toExponential(0)} diagonal or ${costs[2].kroneckerEntries.toExponential(0)} Kronecker entries.`,
          },
        ]}
        />
        <Formula lines={[
          'Preconditioned step: x\' = x - P^-1 g;  Newton is P = H, diagonal methods P = diag(H) or diag(v-hat), GD is P = (1/lr) I',
          'Condition number kappa = lambda_max / lambda_min prices GD iterations; preconditioning aims at kappa(P^-1 H) near 1',
          'Damped Newton / Levenberg: (H + lambda I) d = g, lambda -> 0 is Newton, lambda -> infinity is a short gradient step; step norm falls monotonically in lambda',
          'Gauss-Newton: H_GN = J^T J / n (always PSD);  true Hessian H = H_GN + sum_i r_i grad^2 mu_i / n;  Fisher F = J^T J / (n sigma^2)',
          'Saddle repair: damp past |lambda_min|, flip negative eigenvalues (|H|), or step along the negative-curvature eigenvector',
          'KFAC: F_layer approx B (x) A (output-grad covariance, input covariance);  Shampoo: L^-1/4 G R^-1/4 with L = GG^T, R = G^T G',
          'Costs: full Hessian d^2 entries and ~d^3/3 Cholesky flops; diagonal d; Kronecker factors about 2d for a square layer',
        ]}
        />
        <Note tone="accent" label="Check" title="Training stalls on a plateau with tiny gradients. A colleague proposes pure Newton steps, arguing second-order methods escape saddles that trap gradient descent. What does this lesson's saddle say, and what would you actually ship?">
          <p>{showAnswer
            ? `It says the opposite: pure Newton converged to the saddle (f = ${saddle.newton.finalValue.toFixed(3)} at the origin, never escaping) because Newton seeks stationary points and uses the negative eigenvalue to climb back. GD escaped at step ${saddle.gd.escapedAt}, damped Newton (lambda past |lambda_min|) at step ${saddle.damped.escapedAt}, the eigenvalue flip at step ${saddle.eigenFlip.escapedAt}, and an explicit negative-curvature step at step ${saddle.negativeCurvature.escapedAt} — and from exactly on the stable manifold only the negative-curvature step escaped at all. Ship a curvature-aware method with the saddle repair built in (damping or eigenvalue modification, as in trust-region Newton and Levenberg-Marquardt), plus noise or perturbation so the iterate is never exactly on the stable manifold, and check the smallest eigenvalue before trusting any stationary point a second-order method hands you.`
            : 'Ask what stationary point the Newton step is solving for when the Hessian has a negative eigenvalue, and which of the repairs changes that.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../gradient-descent">Gradient descent</a>{' '}
          (the stability limit 2/L and momentum's square root of kappa),{' '}
          <a href="../optimization">Optimization</a>{' '}
          (convexity, saddle odds, KKT constraints and penalty pricing), and{' '}
          <a href="../optimizers">Optimizers</a>{' '}
          (Adam's bias correction, epsilon scale and weight decay, the diagonal estimate in detail).
        </p>
      </Plate>
    </div>
  );
}
