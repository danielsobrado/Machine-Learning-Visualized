// Condition number (2-norm): κ(A) = σ_max / σ_min = ‖A‖·‖A⁻¹‖.
// It bounds relative error amplification when solving Ax = b:
//   ‖δx‖/‖x‖ ≤ κ(A) · ‖δb‖/‖b‖.
// κ = 1 for orthogonal (or scaled orthogonal) matrices, κ = ∞ when
// singular. Determinant is a different quantity: diag(100, 0.01) has
// det = 1 but κ = 10⁴; diag(1000, 1000) has det = 10⁶ but κ = 1.
// Forming normal equations squares it: κ(AᵀA) = κ(A)².

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const norm = (a) => Math.hypot(a[0], a[1]);
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const scaleVec = (a, k) => [a[0] * k, a[1] * k];

export const applyMatrix = (m, v) => [m[0][0] * v[0] + m[0][1] * v[1], m[1][0] * v[0] + m[1][1] * v[1]];
export const determinant2 = (m) => m[0][0] * m[1][1] - m[0][1] * m[1][0];
export const transpose = (m) => [
  [m[0][0], m[1][0]],
  [m[0][1], m[1][1]],
];
export function matMul(a, b) {
  return [
    [a[0][0] * b[0][0] + a[0][1] * b[1][0], a[0][0] * b[0][1] + a[0][1] * b[1][1]],
    [a[1][0] * b[0][0] + a[1][1] * b[1][0], a[1][0] * b[0][1] + a[1][1] * b[1][1]],
  ];
}
export function inverse2(m) {
  const det = determinant2(m);
  if (det === 0) throw new RangeError('matrix is singular');
  return [
    [m[1][1] / det, -m[0][1] / det],
    [-m[1][0] / det, m[0][0] / det],
  ];
}
export const rotation = (degrees) => {
  const rad = (degrees * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    [c, -s],
    [s, c],
  ];
};

// Full SVD of a 2×2: A = U·diag(σmax, σmin)·Vᵀ, columns of U/V are the
// left/right singular vectors. σmin is recovered as |det|/σmax, which
// avoids the cancellation in sqrt(λmin) when σmin ≪ σmax.
export function svd2(m) {
  const ata = matMul(transpose(m), m);
  const tr = ata[0][0] + ata[1][1];
  const disc = Math.sqrt(Math.max(0, ((ata[0][0] - ata[1][1]) / 2) ** 2 + ata[0][1] ** 2));
  const lambdaMax = tr / 2 + disc;
  const sigmaMax = Math.sqrt(Math.max(0, lambdaMax));
  const sigmaMin = sigmaMax === 0 ? 0 : Math.abs(determinant2(m)) / sigmaMax;

  // Right singular vector for λmax: pick the better-conditioned row of
  // (AᵀA − λI); fall back to e1 when AᵀA is a multiple of the identity.
  let vMax;
  const r1 = [ata[0][1], lambdaMax - ata[0][0]];
  const r2 = [lambdaMax - ata[1][1], ata[0][1]];
  const cand = norm(r1) >= norm(r2) ? r1 : r2;
  if (norm(cand) < 1e-14 * Math.max(1, lambdaMax)) {
    vMax = [1, 0];
  } else {
    vMax = scaleVec(cand, 1 / norm(cand));
  }
  const vMin = [-vMax[1], vMax[0]];

  // Left singular vectors u_i = A v_i / σ_i. When σmin = 0, uMin is the
  // direction perpendicular to uMax (the collapsed output direction).
  const uMax = sigmaMax === 0 ? [1, 0] : scaleVec(applyMatrix(m, vMax), 1 / sigmaMax);
  let uMin;
  if (sigmaMin > 0) {
    uMin = scaleVec(applyMatrix(m, vMin), 1 / sigmaMin);
  } else {
    uMin = [-uMax[1], uMax[0]];
  }
  return { sigmaMax, sigmaMin, uMax, uMin, vMax, vMin };
}

export function conditionNumber(m) {
  const { sigmaMax, sigmaMin } = svd2(m);
  return sigmaMin === 0 ? Infinity : sigmaMax / sigmaMin;
}

// Rebuild A from singular values, keeping the current U and V:
// A' = σmax·uMax·vMaxᵀ + σmin·uMin·vMinᵀ.
export function withSingularValues(m, sigmaMax, sigmaMin) {
  const { uMax, uMin, vMax, vMin } = svd2(m);
  const outer = (u, v, s) => [
    [s * u[0] * v[0], s * u[0] * v[1]],
    [s * u[1] * v[0], s * u[1] * v[1]],
  ];
  const a = outer(uMax, vMax, sigmaMax);
  const b = outer(uMin, vMin, sigmaMin);
  return [
    [a[0][0] + b[0][0], a[0][1] + b[0][1]],
    [a[1][0] + b[1][0], a[1][1] + b[1][1]],
  ];
}

// Decimal digits destroyed by conditioning: roughly log10(κ). Float64
// carries ~15.95 decimal digits, float32 ~7.22.
export const digitsLost = (kappa) => (kappa === Infinity ? Infinity : Math.max(0, Math.log10(kappa)));
export const digitsRemaining = (kappa, totalDigits = 15.95) =>
  Math.max(0, totalDigits - digitsLost(kappa));

// Perturbation experiment. x is taken along vMax (the strongest input
// direction), so b = σmax·uMax and the bound is attainable: a relative
// perturbation ε of b along uMin (worst) gives relative solution error
// exactly κε; along uMax (best) it gives exactly ε. `blend` in [0, 1]
// interpolates the perturbation direction between uMax and uMin.
export function perturbationExperiment(m, epsilon, blend) {
  const { sigmaMax, sigmaMin, uMax, uMin, vMax } = svd2(m);
  if (sigmaMin === 0) throw new RangeError('matrix is singular');
  const x = vMax;
  const b = applyMatrix(m, x);
  const dirRaw = add(scaleVec(uMax, 1 - blend), scaleVec(uMin, blend));
  const dir = scaleVec(dirRaw, 1 / norm(dirRaw));
  const deltaB = scaleVec(dir, epsilon * norm(b));
  const deltaX = applyMatrix(inverse2(m), deltaB);
  const relB = norm(deltaB) / norm(b);
  const relX = norm(deltaX) / norm(x);
  return {
    x,
    b,
    deltaB,
    deltaX,
    relB,
    relX,
    amplification: relX / relB,
    kappa: sigmaMax / sigmaMin,
    bound: (sigmaMax / sigmaMin) * relB,
  };
}

// Normal equations and ridge. κ(AᵀA) = κ(A)²; adding λI (ridge /
// Tikhonov) gives κ = (σmax² + λ)/(σmin² + λ), at the price of
// shrinking each solution component by σi²/(σi² + λ) — the small-σ
// components, which carry the fragile directions, shrink most.
export function ridgeCondition(sigmaMax, sigmaMin, lambda) {
  if (lambda < 0) throw new RangeError('lambda must be nonnegative');
  return (sigmaMax ** 2 + lambda) / (sigmaMin ** 2 + lambda);
}
export const ridgeShrinkage = (sigma, lambda) => sigma ** 2 / (sigma ** 2 + lambda);

// Gradient descent on f(z) = ½(z₁²·μ + z₂²·L) in the Hessian eigenbasis,
// κ = L/μ. Step α = 1/L is the standard safe choice: the stiff
// coordinate is killed in one step, the flat coordinate contracts by
// (1 − μ/L) = (1 − 1/κ) per step. The optimal fixed step
// α* = 2/(L + μ) contracts both coordinates by (κ − 1)/(κ + 1).
export function gdRates(kappa) {
  if (kappa < 1) throw new RangeError('kappa must be at least 1');
  return {
    safeStep: 1 / kappa, // α = 1/L with μ normalised to 1, L = κ
    safeContraction: 1 - 1 / kappa,
    optimalStep: 2 / (kappa + 1),
    optimalContraction: (kappa - 1) / (kappa + 1),
  };
}

// Iterates from z0 = (1, 1) in the eigenbasis (flat, stiff), returned
// rotated by `degrees` so the path zigzags across the valley in xy.
export function gdPath(kappa, steps, degrees = 30, optimal = false) {
  const { safeStep, optimalStep } = gdRates(kappa);
  const alpha = optimal ? optimalStep : safeStep;
  const rot = rotation(degrees);
  let z = [1, 1];
  const points = [applyMatrix(rot, z)];
  const errors = [norm(z)];
  for (let i = 0; i < steps; i += 1) {
    z = [z[0] * (1 - alpha * 1), z[1] * (1 - alpha * kappa)];
    points.push(applyMatrix(rot, z));
    errors.push(norm(z));
  }
  return { points, errors, alpha };
}

// Steps for the error to fall below `tol` at a per-step contraction ρ.
export function stepsToTolerance(contraction, tol = 1e-6) {
  if (contraction <= 0) return 1;
  if (contraction >= 1) return Infinity;
  return Math.ceil(Math.log(tol) / Math.log(contraction));
}

export const PRESETS = [
  { id: 'well', name: 'Well conditioned', matrix: [[2, 0.4], [0.2, 1.4]] },
  { id: 'sensitive', name: 'Sensitive', matrix: [[3, 1], [1, 1.05]] },
  { id: 'near-singular', name: 'Near singular', matrix: [[1, 1], [1, 1.001]] },
  { id: 'det-one', name: 'det = 1, κ = 10⁴', matrix: [[100, 0], [0, 0.01]] },
  { id: 'huge-det', name: 'det = 10⁶, κ = 1', matrix: [[1000, 0], [0, 1000]] },
  { id: 'rotation', name: 'Rotation (κ = 1)', matrix: rotation(35) },
  { id: 'shear', name: 'Shear (det = 1)', matrix: [[1, 10], [0, 1]] },
];
