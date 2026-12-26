import {
  DEFAULT_LEARNING_RATE,
  DEFAULT_START_WEIGHT,
  LOSS_SCENE,
  STABILITY_LAB,
} from './gradientDescentConstants.js';

export { DEFAULT_LEARNING_RATE, DEFAULT_START_WEIGHT };

export function loss(weight) {
  return weight * weight;
}

export function gradient(weight) {
  return 2 * weight;
}

export function nextWeight(weight, learningRate) {
  return weight - learningRate * gradient(weight);
}

export function updateMultiplier(learningRate) {
  return 1 - 2 * learningRate;
}

export function convergenceFactor(learningRate) {
  return Math.abs(updateMultiplier(learningRate));
}

export function learningRateStatus(learningRate) {
  if (!Number.isFinite(learningRate) || learningRate <= 0) {
    return { text: 'Invalid', color: 'text-red-600', converges: false };
  }
  if (learningRate < 0.05) {
    return { text: 'Very slow · converges', color: 'text-yellow-600', converges: true };
  }
  if (learningRate < 0.5) {
    return { text: 'Monotonic · converges', color: 'text-green-600', converges: true };
  }
  if (learningRate === 0.5) {
    return { text: 'One-step optimum', color: 'text-emerald-600', converges: true };
  }
  if (learningRate < 1) {
    return { text: 'Oscillatory · converges', color: 'text-blue-600', converges: true };
  }
  if (learningRate === 1) {
    return { text: 'Critical · no convergence', color: 'text-orange-600', converges: false };
  }
  return { text: 'Diverges', color: 'text-red-600', converges: false };
}

export function simulateQuadraticDescent({
  learningRate,
  startWeight = STABILITY_LAB.startWeight,
  steps = STABILITY_LAB.steps,
}) {
  if (!Number.isFinite(learningRate) || learningRate <= 0) {
    throw new RangeError('learningRate must be a positive finite number');
  }
  if (!Number.isFinite(startWeight)) {
    throw new TypeError('startWeight must be finite');
  }
  if (!Number.isInteger(steps) || steps < 1) {
    throw new RangeError('steps must be a positive integer');
  }

  const history = [{ iteration: 0, weight: startWeight, loss: loss(startWeight) }];
  let weight = startWeight;

  for (let iteration = 1; iteration <= steps; iteration += 1) {
    weight = nextWeight(weight, learningRate);
    history.push({ iteration, weight, loss: loss(weight) });
  }

  return history;
}

export function lossWorldY(weight) {
  return LOSS_SCENE.minimumY + loss(weight) * LOSS_SCENE.lossScale;
}

// --- Conditioning, momentum, noise, saddles, line search (exact quadratics) ---

// f(x,y) = ½(μx² + Ly²), κ = L/μ. GD is stable iff α < 2/L; the optimal
// fixed step 2/(μ+L) contracts the error by (κ−1)/(κ+1) per step.
export function gdContraction(kappa) {
  return (kappa - 1) / (kappa + 1);
}

// Optimally tuned heavy-ball momentum contracts by (√κ−1)/(√κ+1) per step:
// conditioning enters through √κ, not κ.
export function momentumContraction(kappa) {
  const root = Math.sqrt(kappa);
  return (root - 1) / (root + 1);
}

export function stepsToReduce(contraction, target = 1e-6) {
  if (contraction <= 0) return 1;
  if (contraction >= 1) return Infinity;
  return Math.ceil(Math.log(target) / Math.log(contraction));
}

export function stabilityLimit(L) {
  return 2 / L;
}

// SGD on f(w)=½Lw² with gradient noise of variance σ²: the iterate does not
// converge to a point but to a stationary distribution with this variance.
// Halving α roughly halves the floor; only a decaying schedule removes it.
export function sgdStationaryVariance(alpha, L, sigma2 = 1) {
  return (alpha * sigma2) / (2 * L - alpha * L * L);
}

export function sgdExcessLoss(alpha, L, sigma2 = 1) {
  return 0.5 * L * sgdStationaryVariance(alpha, L, sigma2);
}

// Seeded SGD run; returns the mean excess loss over the second half.
export function simulateSgdFloor({ alpha, L = 2, sigma = 1, steps = 20000, seed = 7 }) {
  let state = seed >>> 0;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  let w = 0;
  let total = 0;
  let count = 0;
  for (let t = 0; t < steps; t += 1) {
    w -= alpha * (L * w + sigma * gauss());
    if (t >= steps / 2) { total += 0.5 * L * w * w; count += 1; }
  }
  return total / count;
}

// Saddle f(x,y)=x²−y², GD step α: y grows by (1+2α) per step, so escape
// from |y₀|=ε to |y|=1 takes log(1/ε)/log(1+2α) steps — and ε=0 never escapes.
export function saddleEscapeSteps(alpha, epsilon) {
  if (epsilon === 0) return Infinity;
  return Math.log(1 / Math.abs(epsilon)) / Math.log(1 + 2 * alpha);
}

// Exact line search on a quadratic with Hessian diag(μ,L) at point (x,y):
// α* = gᵀg / gᵀHg, always inside (1/L, 1/μ); successive gradients are orthogonal.
export function exactLineSearchStep(mu, L, x, y) {
  const gx = mu * x;
  const gy = L * y;
  const alpha = (gx * gx + gy * gy) / (mu * gx * gx + L * gy * gy);
  return { alpha, nextX: x - alpha * gx, nextY: y - alpha * gy };
}
