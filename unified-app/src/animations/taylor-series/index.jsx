import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  TAYLOR_FUNCTIONS, buildTaylorLab, centralDifference, forwardDifference,
  radiusOfConvergence, remainderBound, stepQuality, taylorError,
  taylorValue, trueValue, trustRegionStep,
} from './taylorModel.js';

const fmt = (v, d = 3) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));
const sci = (v) => (v === 0 ? '0' : v.toExponential(2));

const RANGES = {
  exp: [-3, 3],
  sin: [-3.2, 3.2],
  log1p: [-0.9, 3],
  inv: [-2, 3],
};

export default function TaylorSeries() {
  const lab = useMemo(buildTaylorLab, []);
  const [fnId, setFnId] = useState('sin');
  const [degree, setDegree] = useState(5);
  const [probe, setProbe] = useState(1.5);
  const [delta, setDelta] = useState(0.1);
  const [hExponent, setHExponent] = useState(-6);
  const [showAnswer, setShowAnswer] = useState(false);

  const [xLo, xHi] = RANGES[fnId];
  const x = Math.min(xHi, Math.max(xLo, probe));
  const radius = radiusOfConvergence(fnId, 0);
  const insideRadius = Math.abs(x) < radius;
  let truth = null;
  let error = null;
  let bound = null;
  try { truth = trueValue(fnId, x); } catch { truth = null; }
  if (truth !== null) {
    error = taylorError(fnId, x, 0, degree);
    try { bound = remainderBound(fnId, x, 0, degree); } catch { bound = null; }
  }
  const approx = taylorValue(fnId, x, 0, degree);

  const trust = trustRegionStep([0, 0], delta);
  const trustQuality = stepQuality([0, 0], trust.step);
  const h = 10 ** hExponent;
  const fwdErr = Math.abs(forwardDifference('exp', 1, h) - Math.E);
  const cenErr = Math.abs(centralDifference('exp', 1, h) - Math.E);

  // Curve chart: true function vs Taylor polynomial about 0, y clipped
  // to a disclosed window so divergence outside the radius stays visible
  // as the polynomial leaving the frame, not as a rescaled axis.
  const yLo = fnId === 'exp' ? -2 : -3;
  const yHi = fnId === 'exp' ? 8 : 3;
  const px = (v) => 60 + ((v - xLo) / (xHi - xLo)) * 600;
  const py = (v) => 272 - ((Math.min(yHi, Math.max(yLo, v)) - yLo) / (yHi - yLo)) * 240;
  const curvePath = (fn) => {
    let d = '';
    let pen = false;
    for (let i = 0; i <= 240; i += 1) {
      const v = xLo + (i / 240) * (xHi - xLo);
      let y;
      try { y = fn(v); } catch { pen = false; continue; }
      if (!Number.isFinite(y)) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${px(v).toFixed(1)} ${py(y).toFixed(1)} `;
      pen = true;
    }
    return d;
  };

  // Finite-difference U-curve on log-log axes.
  const fdPx = (row) => 60 + ((Math.log10(row.h) + 13) / 12) * 600;
  const fdPy = (err) => 252 - ((Math.log10(Math.max(err, 1e-13)) + 13) / 13) * 220;
  const fdPath = (key) => lab.fd.map((row, i) => `${i === 0 ? 'M' : 'L'}${fdPx(row).toFixed(1)} ${fdPy(row[key]).toFixed(1)}`).join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Taylor series: polynomial approximation, remainder bounds, radius of convergence, quadratic models and finite differences"
        title="Locally, every smooth function is a polynomial"
        note="Exact toys with known ground truth: exp, sin, log(1+x) and 1/(1-x) have closed forms, so the polynomial, the Lagrange remainder bound M|x-a|^(n+1)/(n+1)! (M the exact maximum of the next derivative on the interval, derived per function, not sampled) and the true error are all computed. Conventions: natural log, degree n keeps terms 0..n, centre a=0 on the chart. The multivariate toy is Rosenbrock f(x,y)=(1-x)^2+100(y-x^2)^2 with analytic gradient and Hessian; finite-difference errors are measured in double precision against the exact derivative e at x=1. Nothing is sampled and there is no seed. Neighbours: gradient descent (the linear model plus a step size), second-order optimization (the quadratic model, damping and trust regions at scale), computation-graph backprop (where the gradient in the linear term comes from)."
      >
        <Steps items={[
          { title: 'The polynomial that matches every derivative at one point', body: `The degree-n Taylor polynomial about a is f(a) + f'(a)(x-a) + f''(a)(x-a)^2/2 + ... + f^(n)(a)(x-a)^n/n!. Each term fixes one more derivative at the centre: degree 0 matches the value, degree 1 (the tangent line) also matches the slope, degree 2 also matches the curvature. That is why the polynomial hugs the curve near a and why the agreement is local by construction -- nothing in the coefficients knows about the function far away. For exp at x=1 the error falls from ${fmt(lab.expAt1[0].error)} at degree 0 to ${sci(lab.expAt1[4].error)} at degree 4 and ${sci(lab.expAt1[10].error)} at degree 10. For sin at x=1.5, degree 5 gives error ${sci(lab.sinAt15[5].error)} and degree 9 gives ${sci(lab.sinAt15[9].error)}. Halving the step divides the linear model's error by ${fmt(lab.halving.linear, 2)} and the quadratic model's by ${fmt(lab.halving.quadratic, 2)} at h=0.4 for exp, approaching the theoretical 4 and 8 as h shrinks: error O(h^2) for the tangent, O(h^3) once curvature is kept. That scaling, not the polynomial itself, is what gradient methods spend.`, pass: true },
          { title: 'The remainder is a bound you can compute before trusting the step', body: `Lagrange's remainder says the error after degree n is f^(n+1)(c)(x-a)^(n+1)/(n+1)! for some c between a and x, so bounding the next derivative on the interval bounds the error: |error| <= M|x-a|^(n+1)/(n+1)!. For sin every derivative is bounded by 1, so at x=1.5, degree 5 the bound is ${fmt(remainderBound('sin', 1.5, 0, 5), 4)} against a true error of ${sci(lab.sinAt15[5].error)} -- valid, about ${fmt(remainderBound('sin', 1.5, 0, 5) / lab.sinAt15[5].error, 1)} times loose. For log(1+x) at x=0.5, degree 3 the bound is ${fmt(remainderBound('log1p', 0.5, 0, 3), 4)} against error ${fmt(lab.logInside[3].error, 4)}. The bound can also be valid and useless: for 1/(1-x) at x=0.5 it stays at exactly 2 for every degree (the next derivative explodes toward the pole at x=1) while the true error falls geometrically to ${sci(lab.invInside[10].error)} by degree 10. A bound is a guarantee, not an estimate; report which one you are holding. The unit tests verify bound >= error for every function, probe and degree on this page.`, pass: true },
          { title: 'Radius of convergence: where more terms stop helping', body: `Whether the infinite series converges at x is decided by the nearest singularity, even a complex one. exp and sin are entire: radius infinite, every x eventually works, though sin at x=3 needs many terms before the factorial wins. log(1+x) about 0 has radius 1 (singularity at x=-1): at x=0.5 the error falls to ${sci(lab.logInside[12].error)} by degree 12, but at x=2 -- where log(3)=${fmt(Math.log(3))} is perfectly well defined -- the error grows from ${fmt(lab.logOutside[1].error)} at degree 1 to ${fmt(lab.logOutside[12].error, 0)} at degree 12. 1/(1-x) about 0 also has radius 1: at x=2 the true value is -1 and the degree-10 polynomial is off by ${fmt(lab.invOutside[10].error, 0)}, each term doubling. More terms is not a repair outside the radius; recentring is. Expand log(1+x) about a=3 instead and the radius becomes 4, covering x=2 easily. The polynomial still returns a number outside the radius -- that is the trap. It just returns a diverging one.`, pass: true },
          { title: 'In many variables: gradient is degree 1, Hessian is degree 2', body: `The multivariate Taylor expansion is the same idea: f(x+s) ≈ f(x) + g^T s + (1/2)s^T H s, with g the gradient and H the Hessian. Keeping only the linear term is gradient descent's model -- it says decrease is proportional to step length along -g, forever, which is false; the step size exists because the model expires. Keeping the quadratic term gives Newton's method: minimise the model, s = -H^-1 g. On Rosenbrock at (0,0), f=1, g=(-2, 0), H=diag(2, 200), so the Newton step is s=(1, 0) and the model predicts f=0, the global minimum value. The true f(1,0) is ${fmt(lab.origin.newtonTrueAfter, 0)}. The quadratic model was exact about local curvature and silent about the valley bending away: predicted reduction ${fmt(lab.origin.newtonQuality.predicted)}, actual reduction ${fmt(lab.origin.newtonQuality.actual, 0)}, ratio rho=${fmt(lab.origin.newtonQuality.rho, 0)}. Newton is not wrong; it is a local model trusted at distance 1 in a function whose curvature changes on a shorter scale.`, pass: true },
          { title: 'Trust regions: believe the model only as far as rho says', body: `Trust-region methods minimise the quadratic model inside a ball ||s|| <= delta and grade the step by rho = actual reduction / predicted reduction. On Rosenbrock at (0,0): delta=0.05 gives rho=${fmt(lab.trust[0].rho)} and f falls to ${fmt(lab.trust[0].trueAfter)}; delta=0.1 rho=${fmt(lab.trust[1].rho)}; delta=0.25 rho=${fmt(lab.trust[2].rho)}, the model already overpromising; delta=0.5 rho=${fmt(lab.trust[3].rho, 2)}, the step makes f worse (${fmt(lab.trust[3].trueAfter, 1)}); delta=1 is the full Newton step, rho=${fmt(lab.trust[4].rho, 0)}. The damped solve (H + lambda I)s = -g is the same step with lambda as the price of the radius: lambda=${fmt(lab.trust[0].lambda, 0)} at delta=0.05 falling to ${fmt(lab.trust[3].lambda, 0)} at delta=0.5 and 0 once the Newton step fits inside. That is why Levenberg-Marquardt damping, weight decay on the step and trust regions are one idea: shrink toward the gradient step when the quadratic model is not to be trusted at the proposed length. Drag delta and watch rho cross zero.`, pass: true },
          { title: 'When the Hessian is indefinite, the model has a saddle, not a minimum', body: `At (-0.5, 0.5) on Rosenbrock the Hessian eigenvalues are ${fmt(lab.saddle.eigenvalues[0], 1)} and ${fmt(lab.saddle.eigenvalues[1], 0)}: the quadratic model curves down in one direction, so its stationary point s=(${fmt(lab.saddle.newtonStep[0])}, ${fmt(lab.saddle.newtonStep[1])}) is a saddle of the model, not a minimiser, and -H^-1 g carries no descent guarantee. Honest measurement: here the step still works, f falls from ${fmt(lab.saddle.f, 1)} to ${fmt(lab.saddle.newtonTrueAfter, 2)} with rho=${fmt(lab.saddle.newtonQuality.rho)}, because the step is short and happens to point downhill. Indefiniteness removes the guarantee, not always the gain -- which is worse, because it fails intermittently. The repairs all edit the model: damping H+lambda I until it is positive definite (the trust-region step above), flipping negative eigenvalues, or following the negative-curvature direction on purpose to escape saddles. Second-order optimization prices these at scale; the reason they exist is this paragraph.`, pass: true },
          { title: 'Finite differences: the linear model read backwards, with a floor', body: `Estimating a derivative by (f(x+h)-f(x))/h is the degree-1 Taylor model solved for f'. Its error has two terms fighting: truncation O(h) (O(h^2) for the central difference) falls as h shrinks, while floating-point roundoff O(eps/h) rises, because subtracting two nearly equal numbers throws away digits. Measured for exp at x=1 against the exact e: forward difference is best at h=${sci(lab.bestForward.h)} with error ${sci(lab.bestForward.forwardError)}, near the theoretical sqrt(eps)=${sci(Math.sqrt(Number.EPSILON))}; central difference is best at h=${sci(lab.bestCentral.h)} with error ${sci(lab.bestCentral.centralError)}, near eps^(1/3)=${sci(Number.EPSILON ** (1 / 3))}, about ${fmt(lab.bestForward.forwardError / lab.bestCentral.centralError, 0)} times more accurate. At h=1e-12 both are back up at ${sci(lab.fd[lab.fd.length - 3].forwardError)}-scale error: smaller h made it worse. This U-curve is why gradient checking uses h around 1e-5 to 1e-7 with central differences, and why backprop -- exact derivatives of the program, no h at all -- replaced numerical gradients wherever the graph is available.`, pass: true },
        ]}
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="Function">
          {Object.entries(TAYLOR_FUNCTIONS).map(([id, entry]) => (
            <button key={id} type="button" className="ds-btn" aria-pressed={fnId === id}
              onClick={() => { setFnId(id); setProbe(id === 'log1p' ? 2 : id === 'inv' ? 0.5 : 1.5); }}>
              {entry.label}
            </button>
          ))}
        </div>
        <svg viewBox="0 0 720 300" className="w-full" role="img"
          aria-label={`${TAYLOR_FUNCTIONS[fnId].label} (blue) against its degree ${degree} Taylor polynomial about 0 (gold), probe at x=${fmt(x, 2)}. The polynomial hugs the curve near 0 and leaves it ${insideRadius ? 'slowly' : 'divergently, because the probe is outside the radius of convergence'}.`}>
          <path d={curvePath((v) => trueValue(fnId, v))} fill="none" stroke="#2563eb" strokeWidth="2.5" />
          <path d={curvePath((v) => taylorValue(fnId, v, 0, degree))} fill="none" stroke="#b45309" strokeWidth="2.5" />
          <line x1="60" y1={py(0)} x2="660" y2={py(0)} stroke="#94a3b8" strokeWidth="1" />
          <line x1={px(0)} y1="32" x2={px(0)} y2="272" stroke="#cbd5e1" strokeWidth="1" />
          {Number.isFinite(radius) && (
            <>
              <line x1={px(Math.min(radius, xHi))} y1="32" x2={px(Math.min(radius, xHi))} y2="272" stroke="#dc2626" strokeWidth="1" strokeDasharray="4 3" />
              <text x={px(Math.min(radius, xHi)) + 4} y="44" fontSize="11.5" fill="#dc2626">radius {fmt(radius, 1)}</text>
            </>
          )}
          <line x1={px(x)} y1="32" x2={px(x)} y2="272" stroke="#334155" strokeWidth="1.5" />
          {truth !== null && <circle cx={px(x)} cy={py(truth)} r="4" fill="#2563eb" />}
          <circle cx={px(x)} cy={py(approx)} r="4" fill="#b45309" />
          <text x="60" y="22" fontSize="12.5" fill="#334155">
            {TAYLOR_FUNCTIONS[fnId].label} (blue) vs degree-{degree} Taylor polynomial about 0 (gold); y clipped to [{yLo}, {yHi}]
          </text>
          <text x="300" y="292" fontSize="11.5" fill="#64748b">x (probe line at {fmt(x, 2)})</text>
        </svg>

        <ControlBench label="Approximation bench">
          <Slider label="Degree" value={degree} min={0} max={12} step={1}
            onChange={setDegree} format={(v) => `${v}`}
            help="Terms kept: 0..degree. Inside the radius each term helps; outside it each term hurts." />
          <Slider label="Probe x" value={x} min={xLo} max={xHi} step={0.05}
            onChange={setProbe} format={(v) => fmt(v, 2)}
            help="Where the polynomial is graded against the true value. Cross the red radius line for log(1+x) or 1/(1-x)." />
          <Slider label="Trust-region radius delta (Rosenbrock at origin)" value={delta} min={0.02} max={2} step={0.01}
            onChange={setDelta} format={(v) => fmt(v, 2)}
            help="Ball the quadratic model is trusted inside. Small delta: rho near 1. Delta 1: the full Newton step, rho -99." />
          <Slider label="Finite-difference h (log10, exp at x=1)" value={hExponent} min={-13} max={-1} step={0.5}
            onChange={setHExponent} format={() => sci(h)}
            help="Derivative step. Too large: truncation. Too small: roundoff. The minimum is the U-curve floor." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `${TAYLOR_FUNCTIONS[fnId].label} at x=${fmt(x, 2)}, degree ${degree}, centre 0`,
            value: truth === null
              ? `True value undefined here; polynomial still returns ${fmt(approx)} -- a number with nothing behind it`
              : `True ${fmt(truth, 6)}, polynomial ${fmt(approx, 6)}, error ${sci(error)}; Lagrange bound ${bound === null ? 'does not exist (interval crosses the pole)' : sci(bound)}`,
            detail: `Radius of convergence about 0 is ${Number.isFinite(radius) ? fmt(radius, 1) : 'infinite'}; probe is ${insideRadius ? 'inside' : 'OUTSIDE'} it. ${insideRadius ? 'Raising the degree shrinks the error.' : 'Raising the degree grows the error: recentre instead.'}`,
          },
          {
            label: `Trust region on Rosenbrock at (0,0), delta=${fmt(delta, 2)}`,
            value: `Step (${fmt(trust.step[0])}, ${fmt(trust.step[1])}), |s|=${fmt(Math.hypot(trust.step[0], trust.step[1]))}, lambda=${fmt(trust.lambda, 1)}${trust.onBoundary ? ' (on boundary)' : ' (Newton step fits inside)'}; rho=${fmt(trustQuality.rho)}`,
            detail: `Predicted reduction ${fmt(trustQuality.predicted)}, actual ${fmt(trustQuality.actual)}. Reference: delta=0.05 rho=${fmt(lab.trust[0].rho)}, delta=0.5 rho=${fmt(lab.trust[3].rho, 2)}, full Newton rho=${fmt(lab.trust[4].rho, 0)} with f jumping 1 to 100.`,
          },
          {
            label: `Finite differences for exp'(1)=e at h=${sci(h)}`,
            value: `Forward error ${sci(fwdErr)}, central error ${sci(cenErr)}`,
            detail: `Best measured: forward ${sci(lab.bestForward.forwardError)} at h=${sci(lab.bestForward.h)} (theory sqrt(eps)=${sci(Math.sqrt(Number.EPSILON))}); central ${sci(lab.bestCentral.centralError)} at h=${sci(lab.bestCentral.h)} (theory eps^(1/3)=${sci(Number.EPSILON ** (1 / 3))}).`,
          },
        ]}
        />
        <svg viewBox="0 0 720 280" className="w-full" role="img"
          aria-label="Finite-difference error against step h on log-log axes: forward difference (blue) and central difference (gold) both fall, floor out, then rise as roundoff takes over.">
          <path d={fdPath('forwardError')} fill="none" stroke="#2563eb" strokeWidth="2.5" />
          <path d={fdPath('centralError')} fill="none" stroke="#b45309" strokeWidth="2.5" />
          <circle cx={fdPx(lab.bestForward)} cy={fdPy(lab.bestForward.forwardError)} r="4" fill="#2563eb" />
          <circle cx={fdPx(lab.bestCentral)} cy={fdPy(lab.bestCentral.centralError)} r="4" fill="#b45309" />
          <line x1="60" y1="252" x2="660" y2="252" stroke="#94a3b8" strokeWidth="1" />
          <text x="60" y="22" fontSize="12.5" fill="#334155">
            Finite-difference error vs h for exp at x=1 (log-log): forward (blue) floors at {sci(lab.bestForward.forwardError)}, central (gold) at {sci(lab.bestCentral.centralError)}
          </text>
          <text x="60" y="270" fontSize="11.5" fill="#64748b">h=1e-13 (roundoff)</text>
          <text x="560" y="270" fontSize="11.5" fill="#64748b">h=1e-1 (truncation)</text>
        </svg>

        <Readouts columns={3} items={[
          {
            label: 'Convergence inside, divergence outside (measured)',
            value: `log(1+x) degree 12: error ${sci(lab.logInside[12].error)} at x=0.5, error ${fmt(lab.logOutside[12].error, 0)} at x=2; 1/(1-x) degree 10: error ${sci(lab.invInside[10].error)} at x=0.5, error ${fmt(lab.invOutside[10].error, 0)} at x=2`,
            detail: 'Same polynomials, same degrees. The radius, set by the nearest singularity, decides which side of the line the probe is on.',
          },
          {
            label: 'Bound versus error',
            value: `sin x=1.5 degree 5: bound ${fmt(remainderBound('sin', 1.5, 0, 5), 4)}, error ${sci(lab.sinAt15[5].error)}; 1/(1-x) x=0.5: bound 2 at every degree, error ${sci(lab.invInside[10].error)} by degree 10`,
            detail: 'The Lagrange bound is a guarantee computed before the step, not an estimate of the error. Loose is allowed; violated is not, and the tests check it never is.',
          },
          {
            label: 'Error scaling when the step halves (exp, h=0.4)',
            value: `Linear model error divides by ${fmt(lab.halving.linear, 2)} (theory 4), quadratic by ${fmt(lab.halving.quadratic, 2)} (theory 8)`,
            detail: 'O(h^2) versus O(h^3): keeping curvature buys a whole order, which is the entire case for second-order methods when the Hessian is affordable and trustworthy.',
          },
        ]}
        />
        <Formula lines={[
          'Taylor polynomial: f(a) + f\'(a)(x-a) + f\'\'(a)(x-a)^2/2! + ... + f^(n)(a)(x-a)^n/n!',
          `Remainder (Lagrange): |error| <= M|x-a|^(n+1)/(n+1)!, M = max |f^(n+1)| on the interval; sin at 1.5, degree 5: bound ${fmt(remainderBound('sin', 1.5, 0, 5), 4)}, error ${sci(lab.sinAt15[5].error)}`,
          `Radius: distance to nearest singularity; log(1+x) and 1/(1-x) about 0 radius 1, exp and sin infinite; log degree-12 error ${sci(lab.logInside[12].error)} at x=0.5 vs ${fmt(lab.logOutside[12].error, 0)} at x=2`,
          'Multivariate: f(x+s) ≈ f(x) + g^T s + (1/2)s^T H s; linear term = gradient descent model, quadratic = Newton model, s = -H^-1 g',
          `Trust region: minimise the model in ||s|| <= delta, grade by rho = actual/predicted; Rosenbrock origin rho ${fmt(lab.trust[0].rho)} at delta=0.05, ${fmt(lab.trust[3].rho, 2)} at delta=0.5, ${fmt(lab.trust[4].rho, 0)} for full Newton`,
          `Finite differences: forward error O(h) + O(eps/h), best ${sci(lab.bestForward.forwardError)} at h=${sci(lab.bestForward.h)}; central O(h^2) + O(eps/h), best ${sci(lab.bestCentral.centralError)} at h=${sci(lab.bestCentral.h)}`,
        ]}
        />
        <Note tone="accent" label="Check" title="A colleague approximates log(1+x) at x=2 with a degree-20 Taylor polynomial about 0 and says the extra terms must make it accurate. A second colleague takes a full Newton step on a curved valley because the quadratic model predicts reaching the minimum. What do you tell each?">
          <p>{showAnswer
            ? `Both are trusting a local model outside the region where it was earned. x=2 is outside the radius 1 of log(1+x) about 0: the measured error already grows from ${fmt(lab.logOutside[1].error)} at degree 1 to ${fmt(lab.logOutside[12].error, 0)} at degree 12, and degree 20 is worse again -- the terms themselves grow. The repair is recentring (about a=3 the radius is 4) or a different expansion, not more terms. The Newton step is the same mistake in many variables: on Rosenbrock at (0,0) the model predicts f=0 at the Newton point and the true f is 100, rho=${fmt(lab.origin.newtonQuality.rho, 0)}. Cap the step inside a trust region, grade it by rho, and only expand delta when rho is near 1 (here delta=0.05 gives rho=${fmt(lab.trust[0].rho)}).`
            : 'Ask each one the same question: how far is the evaluation point from where the model was built, and what bounds the error there?'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../gradient-descent">gradient descent</a>{' '}
          (the linear model plus a step size, and conditioning as the price of ignoring curvature),{' '}
          <a href="../second-order-optimization">second-order optimization</a>{' '}
          (Newton, damping and trust regions on valleys at scale), and{' '}
          <a href="../computation-graph-backprop">computation-graph backprop</a>{' '}
          (exact gradients for the linear term, with no finite-difference h).
        </p>
      </Plate>
    </div>
  );
}
