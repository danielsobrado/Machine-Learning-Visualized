import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  SHIPPED, buildMatrixCalculusLab, finiteDifferenceGradcheck, graphShapes, modeCost,
} from './matrixCalculusModel.js';

const fmt = (v, d = 4) => (Number.isFinite(v) ? v.toFixed(d) : String(v));
const sci = (v, d = 2) => (Number.isFinite(v) ? v.toExponential(d) : String(v));
const vec = (v, d = 3) => `[${v.map((x) => fmt(x, d)).join(', ')}]`;
const mat = (M, d = 2) => M.map((row) => vec(row, d)).join(' ');

export default function MatrixCalculus() {
  const lab = useMemo(buildMatrixCalculusLab, []);
  const [inputs, setInputs] = useState(SHIPPED.graph.inputs);
  const [hidden, setHidden] = useState(SHIPPED.graph.hidden);
  const [outputs, setOutputs] = useState(SHIPPED.graph.outputs);
  const [hExponent, setHExponent] = useState(-5);
  const [showAnswer, setShowAnswer] = useState(false);

  const graph = graphShapes(inputs, hidden, outputs);
  const cost = modeCost(inputs, outputs);
  const gradcheck = finiteDifferenceGradcheck(SHIPPED.x, 10 ** hExponent);
  const columns = [
    { label: 'x', dim: inputs, color: '#0369a1' },
    { label: 'h = W1 x', dim: hidden, color: '#047857' },
    { label: 'a = tanh(h)', dim: hidden, color: '#047857' },
    { label: 'y = W2 a', dim: outputs, color: '#b45309' },
    { label: 'loss', dim: 1, color: '#be123c' },
  ];

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Matrix calculus: derivative shapes as the contract, numerator versus denominator layout and the silent transpose trap, Jacobian, JVP forward mode versus VJP reverse mode cost, backprop through a linear layer, quadratic form gradient for symmetric and non-symmetric matrices, trace tricks, logdet gradient, finite-difference gradcheck and its floating-point floor, broadcasting gradient as unbroadcast sum"
        title="Matrix calculus: shapes are the contract"
        note="Exact toy, disclosed: every matrix here is small, fixed and computed in closed form by the lesson model, so each gradient can be checked against finite differences on the page. Convention, stated once and used everywhere: numerator layout. For y = f(x) with x in R^n and y in R^m the Jacobian J is m x n with J[i][j] = dy_i/dx_j; a scalar loss gradient has exactly the shape of the variable. Denominator layout is the transpose of that, and mixing the two is the main trap. Shipped settings: non-symmetric A = [[2,1,0],[0,3,2],[1,0,1]] at x = [1,-1,2], square-layer trap x = [1,2,0] with delta = [2,-1,1], batch layer X 4x3, W 3x2, logdet at A = [[2,1],[0,3]], softmax logits [2,1,0], gradcheck h = 1e-5. Neighbours: computation-graph-backprop (the graph this prices), taylor-series (the local linear model and difference floor), second-order-optimization (Hessians), floating-point (why gradcheck has a floor)."
      >
        <Steps items={[
          { title: 'Shapes are the contract: a gradient has the shape of its variable', body: `Matrix calculus is bookkeeping with one rule that catches most bugs before any numbers run: for a scalar loss L, dL/dW has exactly the shape of W, dL/dx the shape of x, dL/db the shape of b. If a derivation produces anything else, a transpose is missing or extra. The shipped batch layer makes it concrete: X is 4x3, W is 3x2, Y = XW + b is 4x2, and the backward pass returns dW 3x2, dX 4x3 and db of length 2 -- each gradient shaped like its variable, each derived below by shape alone. When shapes disagree, the code usually crashes, which is the friendly case. The dangerous case is the square layer further down, where the wrong answer has the right shape.`, pass: true },
          { title: 'Numerator versus denominator layout: same derivative, transposed matrix', body: `For y = f(x), x in R^n, y in R^m, there are two conventions for arranging the partials. Numerator layout (this page) puts J[i][j] = dy_i/dx_j, so J is m x n and the chain rule reads like matrix multiplication: dy = J dx. Denominator layout writes the transpose, n x m. Neither is wrong; copying a formula from one convention into code written in the other transposes every gradient. For y = Wx the numerator Jacobian is W itself and the denominator Jacobian is W^T. For a scalar loss the numerator gradient is a row vector and the denominator gradient a column; frameworks store the column shaped like x, which is why dL/dx below is J^T times the upstream cotangent. State your layout, then let shapes audit it.`, pass: true },
          { title: 'The transpose trap is silent when the layer is square', body: `Single example, y = Wx with W square 3x3, upstream delta = ${vec(SHIPPED.trapDelta, 0)}, x = ${vec(SHIPPED.trapX, 0)}. The correct gradient is the outer product dW = delta x^T = ${mat(lab.trap.correct, 0)}. The layout-mixed version x delta^T = ${mat(lab.trap.transposed, 0)} has the same 3x3 shape, passes every shape check, and is a different matrix: the difference has Frobenius norm ${fmt(lab.trap.differenceNorm, 3)} against a correct-gradient norm of ${fmt(lab.trap.correctNorm, 3)}. Worse, shipped x and delta are orthogonal (x dot delta = ${lab.trap.dotXD}), so the wrong gradient is exactly orthogonal to the true one, cosine ${fmt(lab.trap.cosine, 1)}: a step along it does not decrease the loss to first order at all, yet training code runs, shapes pass, and the loss merely stalls. This is why square layers, attention projections and recurrent weights hide layout bugs that rectangular layers expose as crashes.`, pass: true },
          { title: 'Jacobian, JVP and VJP: push tangents forward or pull cotangents back', body: `The Jacobian J of f: R^n to R^m is the local linear map, dy = J dx. Two products matter and neither needs J formed. A Jacobian-vector product JVP = J v pushes an input tangent v forward to an output tangent; that is forward-mode autodiff, one seeded input direction per pass. A vector-Jacobian product VJP = J^T u pulls an output cotangent u back to an input cotangent; that is reverse mode, one seeded output direction per pass. They are adjoints: <u, Jv> = <J^T u, v>, checked exactly on the shipped 3x2 W: JVP of [1,-2] is ${vec(lab.adjoint.jvp, 0)}, VJP of [1,0,2] is ${vec(lab.adjoint.vjp, 0)}, and both inner products equal ${lab.adjoint.lhs}. Elementwise ops are the diagonal special case: for a = tanh(h) the Jacobian is diag(1 - a^2), so its VJP is just an elementwise product, which is why the graph below needs no matrix for the nonlinearity.`, pass: true },
          { title: 'Forward versus reverse is a dimension count, not a preference', body: `Building the full Jacobian of f: R^n to R^m costs n forward passes (one JVP per input basis vector) or m reverse passes (one VJP per output basis vector). A scalar loss has m = 1, so reverse mode gets the whole gradient in 1 pass where forward mode needs n: at n = ${lab.scalarCost.inputs} that is ${lab.scalarCost.reversePasses} against ${lab.scalarCost.forwardPasses}, a factor of ${lab.scalarCost.ratio}, which is the entire reason backprop exists. Reverse the dimensions -- 3 inputs, ${lab.vectorCost.outputs} outputs, as in sensitivity of a simulation to a few parameters -- and forward mode wins ${lab.vectorCost.forwardPasses} passes against ${lab.vectorCost.reversePasses}. Reverse mode pays memory instead: it stores activations for the backward pass, the checkpointing trade in the backprop lesson. Choose the mode by comparing n and m, not by habit.`, pass: true },
          { title: 'Backprop through a linear layer, derived by shapes', body: `Batch layer Y = XW + b, X 4x3, W 3x2, upstream Delta = dL/dY 4x2. Each gradient is the unique product with the right shape built from the other two factors: dW = X^T Delta (3x4 times 4x2 = 3x2, shape of W) = ${mat(lab.layer.dW, 0)}; dX = Delta W^T (4x2 times 2x3 = 4x3, shape of X) = ${mat(lab.layer.dX, 0)}; db is the column sums of Delta, ${vec(lab.layer.db, 0)}, because b was broadcast over the 4 rows. The single-example version is dW = delta x^T, dX = W^T delta: outer product for the weights, VJP for the input. If you remember only that gradients match variable shapes and each factor appears once, you can re-derive every linear-layer backward on a whiteboard and audit any framework's.`, pass: true },
          { title: 'Quadratic forms: (A + A^T)x, and 2Ax is the symmetric special case', body: `f(x) = x^T A x at shipped non-symmetric A and x = ${vec(SHIPPED.x, 0)}: f = ${lab.quadratic.value}, gradient (A + A^T)x = ${vec(lab.quadratic.grad, 0)}, Hessian A + A^T = ${mat(lab.quadratic.hessian, 0)}, symmetric as every Hessian must be. The memorised rule 2Ax gives ${vec(lab.quadratic.naive2Ax, 0)}, wrong by norm ${fmt(lab.quadratic.errorNorm, 3)} against a gradient norm of ${fmt(lab.quadratic.gradNorm, 3)} -- not a rounding issue, a different direction. Only the symmetric part of A survives in f: replacing A by (A + A^T)/2 leaves f = ${lab.quadraticSymmetric.value} and the gradient unchanged, and then 2Ax is exact with error ${lab.quadraticSymmetric.errorNorm}. The trap bites wherever A is a product or a learned matrix rather than a covariance: check symmetry before using the factor 2. Trace form: d tr(X^T A X)/dX = (A + A^T)X, the batch version, and d tr(W^T M)/dW = M, the identity behind weight-decay and Frobenius-norm gradients (M = W gives d||W||_F^2/dW = 2W).`, pass: true },
          { title: 'Logdet, softmax and broadcasting: three gradients that punish forming the Jacobian', body: `d log|det A|/dA = A^{-T}: at shipped A = [[2,1],[0,3]], det = ${lab.logdet.det}, gradient ${mat(lab.logdet.grad, 3)}, while the plausible A^{-1} = ${mat(lab.logdet.naiveInverse, 3)} differs by norm ${fmt(lab.logdet.differenceNorm, 3)} with the same shape -- the transpose trap again, invisible for symmetric A such as covariances, live for general matrices in normalising flows. Softmax Jacobian diag(p) - pp^T at p = ${vec(lab.softmax.p)} has VJP p * (u - <p,u>) = ${vec(lab.softmax.vjp)} for u = [1,0,-1], computed in O(n); forming J at vocabulary n = ${lab.softmax.storage.n} is ${lab.softmax.storage.entries.toLocaleString('en-US')} entries, ${lab.softmax.storage.bytes.toLocaleString('en-US')} bytes in fp32, against ${lab.softmax.storage.vjpEntries.toLocaleString('en-US')} numbers for the VJP. Broadcasting: a variable broadcast along an axis gets the upstream gradient summed over that axis (unbroadcast) -- db above is the row case, a per-row scale broadcast over columns sums to ${mat(lab.broadcastColumn, 0)} -- because every broadcast copy contributed to the loss.`, pass: true },
          { title: 'Gradcheck: finite differences verify, with a floating-point floor', body: `Central differences (f(x + h e_i) - f(x - h e_i)) / 2h check an analytic gradient without trusting the derivation. On shipped f(x) = x^T A x + sum sin(x_i) the max error is ${sci(lab.gradchecks[0].maxAbsError)} at h = 1e-2 (truncation, O(h^2)), ${sci(lab.gradchecks[1].maxAbsError)} at h = 1e-5, then rises to ${sci(lab.gradchecks[2].maxAbsError)} at h = 1e-8 and ${sci(lab.gradchecks[3].maxAbsError)} at h = 1e-12 as cancellation between near-equal function values takes over -- the floating-point lesson's floor, relative error ${sci(lab.gradchecks[3].relativeError)} at the smallest h. So gradcheck in fp64 near h = 1e-5 or 1e-6, compare relative error, and treat agreement to about 1e-8 as proof and disagreement at h = 1e-12 as arithmetic, not a bug. A transposed gradient, by contrast, fails at every h.`, pass: true },
        ]}
        />

        <svg viewBox="0 0 720 240" className="w-full" role="img"
          aria-label={`Computation graph shapes: x dimension ${inputs}, hidden ${hidden}, output ${outputs}, scalar loss. Forward Jacobian is ${outputs} by ${inputs}; reverse mode needs 1 pass, forward mode ${inputs} passes for the gradient.`}>
          <text x="40" y="24" fontSize="12.5" fill="#334155">
            Forward shapes left to right; backward cotangents mirror them (dW1 {hidden}x{inputs}, dW2 {outputs}x{hidden})
          </text>
          {columns.map((col, i) => {
            const cx = 80 + i * 140;
            const tileH = Math.min(150, col.dim * 11);
            const top = 130 - tileH / 2;
            return (
              <g key={col.label}>
                {i < columns.length - 1 && (
                  <line x1={cx + 26} x2={cx + 114} y1="130" y2="130" stroke="#94a3b8" strokeWidth="1.6" markerEnd="url(#mc-arrow)" />
                )}
                {Array.from({ length: col.dim }, (_, k) => (
                  <rect key={k} x={cx - 22} y={top + k * (tileH / col.dim)} width="44"
                    height={Math.max(3, tileH / col.dim - 2)} fill={col.color} opacity="0.82" rx="2" />
                ))}
                <text x={cx} y="222" fontSize="11.5" fill="#334155" textAnchor="middle">{col.label}</text>
                <text x={cx} y={top - 8} fontSize="11.5" fill="#334155" textAnchor="middle">dim {col.dim}</text>
              </g>
            );
          })}
          <defs>
            <marker id="mc-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 z" fill="#94a3b8" />
            </marker>
          </defs>
        </svg>

        <ControlBench label="Matrix calculus bench">
          <Slider label="Input dimension n" value={inputs} min={2} max={16} step={1}
            onChange={setInputs} format={(v) => `${v}`}
            help="Forward mode needs n passes for a scalar-loss gradient; reverse needs 1." />
          <Slider label="Hidden dimension" value={hidden} min={2} max={16} step={1}
            onChange={setHidden} format={(v) => `${v}`}
            help="W1 is hidden x n and dW1 matches it exactly." />
          <Slider label="Output dimension m" value={outputs} min={1} max={12} step={1}
            onChange={setOutputs} format={(v) => `${v}`}
            help="Full Jacobian costs n forward or m reverse passes; compare them." />
          <Slider label="Gradcheck h (log10)" value={hExponent} min={-12} max={-2} step={1}
            onChange={setHExponent} format={(v) => `1e${v}`}
            help="Error is U-shaped: truncation at large h, cancellation at small h." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Graph shapes (n=${inputs}, hidden=${hidden}, m=${outputs})`,
            value: `W1 ${hidden}x${inputs}, W2 ${outputs}x${hidden}, parameters ${graph.parameters}; dW1 ${hidden}x${inputs}, dW2 ${outputs}x${hidden}, dL/dx dim ${inputs}; Jacobian of y wrt x is ${outputs}x${inputs} (${cost.jacobianEntries} entries)`,
            detail: 'Every gradient shaped like its variable; backward shapes mirror forward shapes.',
          },
          {
            label: 'Forward versus reverse passes',
            value: `Full Jacobian: forward ${cost.forwardPasses} passes, reverse ${cost.reversePasses} passes, cheaper: ${cost.cheaper} (ratio ${fmt(cost.ratio, 2)}). Scalar loss: reverse 1 pass against forward ${inputs}`,
            detail: 'Mode choice is a dimension count: compare inputs with outputs.',
          },
          {
            label: `Gradcheck at h = 1e${hExponent}`,
            value: `approx ${vec(gradcheck.approx, 6)}; analytic ${vec(gradcheck.analytic, 6)}; max abs error ${sci(gradcheck.maxAbsError)}, relative ${sci(gradcheck.relativeError)}`,
            detail: 'Best near h = 1e-5 in fp64; smaller h hits the cancellation floor.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Transpose trap (shipped, square 3x3)',
            value: `correct delta x^T = ${mat(lab.trap.correct, 0)}; transposed x delta^T = ${mat(lab.trap.transposed, 0)}; cosine ${fmt(lab.trap.cosine, 1)}, difference norm ${fmt(lab.trap.differenceNorm, 3)}`,
            detail: 'Same shape, orthogonal direction: shape checks pass, loss stalls.',
          },
          {
            label: 'Quadratic form (shipped, non-symmetric A)',
            value: `f = ${lab.quadratic.value}; grad (A+A^T)x = ${vec(lab.quadratic.grad, 0)}; naive 2Ax = ${vec(lab.quadratic.naive2Ax, 0)}; error norm ${fmt(lab.quadratic.errorNorm, 3)}; Hessian A+A^T symmetric`,
            detail: '2Ax is exact only for symmetric A; only the symmetric part survives in f.',
          },
          {
            label: 'Numbers to remember (shipped)',
            value: `dW = X^T Delta = ${mat(lab.layer.dW, 0)}, db = ${vec(lab.layer.db, 0)}; logdet grad A^-T = ${mat(lab.logdet.grad, 3)} (det ${lab.logdet.det}); softmax VJP ${vec(lab.softmax.vjp)} in O(n) vs ${lab.softmax.storage.bytes.toLocaleString('en-US')} bytes of Jacobian at n = ${lab.softmax.storage.n}; scalar loss reverse 1 pass vs forward ${lab.scalarCost.forwardPasses}; gradcheck error ${sci(lab.gradchecks[1].maxAbsError)} at h=1e-5, ${sci(lab.gradchecks[3].maxAbsError)} at h=1e-12`,
            detail: 'Each headline claim of the lesson with its measured number attached.',
          },
        ]}
        />
        <Formula lines={[
          'Numerator layout (this page): J[i][j] = dy_i/dx_j, J is m x n, dy = J dx; denominator layout is J^T',
          'Scalar loss: grad shape = variable shape; dL/dx = J^T (dL/dy) is the VJP',
          'JVP = J v (forward mode, tangent); VJP = J^T u (reverse mode, cotangent); <u, Jv> = <J^T u, v>',
          'Full Jacobian cost: n forward passes or m reverse passes; scalar loss m = 1 makes reverse win',
          'Linear layer Y = XW + b: dW = X^T Delta, dX = Delta W^T, db = column sums of Delta; single example dW = delta x^T',
          'Quadratic: d(x^T A x)/dx = (A + A^T)x, Hessian A + A^T; 2Ax only when A symmetric',
          'Trace: d tr(W^T M)/dW = M; d tr(X^T A X)/dX = (A + A^T)X; d||W||_F^2/dW = 2W',
          'Logdet: d log|det A|/dA = A^{-T} (not A^{-1} unless A symmetric)',
          'Softmax: J = diag(p) - pp^T, VJP = p * (u - <p, u>) in O(n), never form J at vocabulary scale',
          'Broadcasting: gradient = sum over broadcast axes (unbroadcast); elementwise: diagonal Jacobian, elementwise VJP',
          'Gradcheck: central difference error O(h^2) truncation + O(eps/h) roundoff; fp64 optimum near h = 1e-5',
        ]}
        />
        <Note tone="accent" label="Check" title="A square projection layer trains but the loss barely moves, shapes all pass, and gradcheck in fp64 at h = 1e-5 shows relative error near 1, not 1e-8. What do you suspect first, and what test confirms it?">
          <p>{showAnswer
            ? 'A transposed gradient: dW written as x delta^T instead of delta x^T, the layout mix-up that square layers make shape-compatible. In the shipped trap the wrong gradient is exactly orthogonal to the true one (cosine 0, difference norm 7.746), so steps do not decrease the loss to first order while every shape check passes. Confirm by gradchecking a single entry against finite differences at h near 1e-5 in fp64: a transpose fails at every h with O(1) relative error, whereas a correct gradient agrees to about 1e-8 and only degrades at very small h from cancellation. Then fix the layout convention, not the learning rate.'
            : 'Ask which wrong answer has the right shape here, and whether the gradcheck failure survives changing h.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../computation-graph-backprop">backpropagation</a>{' '}
          (the graph whose passes this prices),{' '}
          <a href="../taylor-series">Taylor series</a>{' '}
          (the local linear model behind every Jacobian),{' '}
          <a href="../second-order-optimization">second-order optimization</a>{' '}
          (Hessians and curvature), and{' '}
          <a href="../floating-point">floating point</a>{' '}
          (the gradcheck error floor).
        </p>
      </Plate>
    </div>
  );
}
