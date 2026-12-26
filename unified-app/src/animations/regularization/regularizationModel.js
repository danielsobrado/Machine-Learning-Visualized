import {
  CORRELATED_STABILITY_DEMO,
  FEATURES,
  PENALTIES,
  REGULARIZATION_EXPERIMENT,
  SCALE_SENSITIVITY_DEMO,
} from './regularizationConstants.js';
import { createRegularizationDataset } from './regularizationDataset.js';
import { fitRegularizedLinearModel, meanSquaredError, predictDataset } from './regularizationSolver.js';

export { FEATURES, PENALTIES } from './regularizationConstants.js';

const DEFAULT_TRAIN = createRegularizationDataset({
  seed: REGULARIZATION_EXPERIMENT.trainSeed,
  size: REGULARIZATION_EXPERIMENT.trainSize,
});
const DEFAULT_VALIDATION = createRegularizationDataset({
  seed: REGULARIZATION_EXPERIMENT.validationSeed,
  size: REGULARIZATION_EXPERIMENT.validationSize,
});

function validateLambda(lambda) {
  if (!Number.isFinite(lambda) || lambda < 0) throw new RangeError('lambda must be a finite non-negative number');
}

function penaltyFor(penaltyId) {
  const penalty = PENALTIES[penaltyId];
  if (!penalty) throw new RangeError(`Unknown penalty: ${penaltyId}`);
  return penalty;
}

function createSnapshotFromDatasets(penaltyId, lambda, trainDataset, validationDataset) {
  validateLambda(lambda);
  penaltyFor(penaltyId);
  const appliedLambda = penaltyId === 'none' ? 0 : lambda;
  const fitted = fitRegularizedLinearModel(trainDataset, penaltyId, appliedLambda);
  const validationPredictions = predictDataset(fitted.model, validationDataset);
  const validationMse = meanSquaredError(validationDataset.targets, validationPredictions);
  const weights = FEATURES.map((feature, index) => ({
    ...feature,
    weight: fitted.model.coefficients[index],
    removed: Math.abs(fitted.model.coefficients[index]) < REGULARIZATION_EXPERIMENT.zeroThreshold,
  }));

  return Object.freeze({
    penaltyId,
    lambda: appliedLambda,
    weights: Object.freeze(weights),
    losses: Object.freeze({
      dataLoss: fitted.dataLoss,
      penaltyLoss: fitted.penaltyLoss,
      total: fitted.objective,
      train: fitted.trainMse,
      validation: validationMse,
    }),
    fit: fitted.model,
  });
}

export function createRegularizationSnapshot(penaltyId, lambda) {
  return createSnapshotFromDatasets(penaltyId, lambda, DEFAULT_TRAIN, DEFAULT_VALIDATION);
}

export function sweepProfile(penaltyId, steps = REGULARIZATION_EXPERIMENT.sweepPoints) {
  penaltyFor(penaltyId);
  if (!Number.isInteger(steps) || steps < 2) throw new RangeError('steps must be an integer of at least 2');
  return Array.from({ length: steps }, (_, index) => {
    const lambda = (REGULARIZATION_EXPERIMENT.maxLambda * index) / (steps - 1);
    const snapshot = createRegularizationSnapshot(penaltyId, lambda);
    return { lambda, ...snapshot.losses };
  });
}

export function bestLambda(points) {
  if (!Array.isArray(points) || points.length === 0) throw new RangeError('points must contain at least one sweep result');
  return points.reduce((best, point) => (point.validation < best.validation ? point : best), points[0]);
}

export function linePath(points, key) {
  if (!Array.isArray(points) || points.length < 2) throw new RangeError('points must contain at least two sweep results');
  const values = points.map((point) => point[key]);
  if (values.some((value) => !Number.isFinite(value))) throw new TypeError(`points must contain finite ${key} values`);
  const max = Math.max(...points.flatMap((point) => [point.train, point.validation]), 1);
  return points.map((point, index) => {
    const x = 28 + (index / (points.length - 1)) * 300;
    const y = 168 - (point[key] / max) * 130;
    return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');
}

export function regularizationSummary(snapshot) {
  const active = snapshot.weights.filter((feature) => !feature.removed);
  return {
    activeCount: active.length,
    removedCount: snapshot.weights.length - active.length,
    noisyActive: active.filter((feature) => !feature.useful).length,
    coefficientNorm: Math.sqrt(snapshot.weights.reduce((sum, feature) => sum + feature.weight ** 2, 0)),
  };
}

export function diagnosisForState({ snapshot, best, unregularized }) {
  if (snapshot.penaltyId === 'none') {
    return 'No penalty: this is the fitted baseline; compare validation MSE against tuned regularized fits.';
  }
  if (Math.abs(snapshot.lambda - best.lambda) <= REGULARIZATION_EXPERIMENT.maxLambda / (REGULARIZATION_EXPERIMENT.sweepPoints - 1)) {
    return 'Near the measured validation optimum for this deterministic train/validation split.';
  }
  if (snapshot.losses.validation > unregularized.losses.validation && snapshot.losses.train > unregularized.losses.train) {
    return 'Over-shrunk on this split: training fit worsened and validation MSE is above the unregularized baseline.';
  }
  if (snapshot.lambda < best.lambda) {
    return 'Weaker than the measured optimum: more coefficient freedom remains than validation currently rewards.';
  }
  return 'Stronger than the measured optimum: extra shrinkage is trading variance control for more bias.';
}

export function correlatedFeatureStability(penaltyId, lambda = CORRELATED_STABILITY_DEMO.lambda) {
  validateLambda(lambda);
  penaltyFor(penaltyId);
  const runs = CORRELATED_STABILITY_DEMO.seeds.map((seed) => {
    const trainDataset = createRegularizationDataset({ seed, size: REGULARIZATION_EXPERIMENT.trainSize });
    const fitted = fitRegularizedLinearModel(trainDataset, penaltyId, lambda);
    const signalA = fitted.model.coefficients[0];
    const signalB = fitted.model.coefficients[1];
    const totalMagnitude = Math.abs(signalA) + Math.abs(signalB);
    return Object.freeze({
      seed,
      signalA,
      signalB,
      dominant: Math.abs(signalA) >= Math.abs(signalB) ? 'A' : 'B',
      pairImbalance: totalMagnitude === 0 ? 0 : Math.abs(Math.abs(signalA) - Math.abs(signalB)) / totalMagnitude,
      zeroedPairMember: Math.abs(signalA) < REGULARIZATION_EXPERIMENT.zeroThreshold
        || Math.abs(signalB) < REGULARIZATION_EXPERIMENT.zeroThreshold,
    });
  });
  const dominantA = runs.filter((run) => run.dominant === 'A').length;
  const zeroedPairMemberCount = runs.filter((run) => run.zeroedPairMember).length;
  const meanPairImbalance = runs.reduce((sum, run) => sum + run.pairImbalance, 0) / runs.length;

  return Object.freeze({
    penaltyId,
    lambda,
    runs: Object.freeze(runs),
    dominantA,
    dominantB: runs.length - dominantA,
    zeroedPairMemberCount,
    meanPairImbalance,
  });
}

function coefficientPenalty(coefficient, penaltyId, lambda) {
  validateLambda(lambda);
  if (penaltyId === 'l1') return lambda * Math.abs(coefficient);
  if (penaltyId === 'l2') return 0.5 * lambda * coefficient ** 2;
  throw new RangeError('scale sensitivity demo supports only l1 or l2');
}

export function unitScalePenalty({
  scale = SCALE_SENSITIVITY_DEMO.defaultScale,
  penaltyId = 'l2',
  lambda = SCALE_SENSITIVITY_DEMO.lambda,
  physicalEffect = SCALE_SENSITIVITY_DEMO.physicalEffect,
} = {}) {
  if (!Number.isFinite(scale) || scale <= 0) throw new RangeError('scale must be a finite positive number');
  if (!Number.isFinite(physicalEffect)) throw new TypeError('physicalEffect must be finite');
  const rawCoefficient = physicalEffect / scale;
  const standardizedCoefficient = physicalEffect;
  return {
    scale,
    penaltyId,
    rawCoefficient,
    standardizedCoefficient,
    rawPenalty: coefficientPenalty(rawCoefficient, penaltyId, lambda),
    standardizedPenalty: coefficientPenalty(standardizedCoefficient, penaltyId, lambda),
  };
}

export function percent(value, digits = 0) {
  return `${(value * 100).toFixed(digits)}%`;
}

// --- Geometry plate: exact filters, no fitting -----------------------------
// Convention matches the solver above: objective (1/2n)||y-Xw||^2 + (lambda/2)||w||^2,
// so a direction with eigenvalue a of X^T X / n is kept by factor a/(a+lambda).
export const DIRECTION_EIGENVALUES = Object.freeze([4, 1, 0.25, 0.01]);

export function ridgeDirectionProfile(lambda = 0.25, eigenvalues = DIRECTION_EIGENVALUES) {
  validateLambda(lambda);
  const directions = eigenvalues.map((eigenvalue) => {
    if (!Number.isFinite(eigenvalue) || eigenvalue < 0) throw new RangeError('eigenvalues must be finite and non-negative');
    return Object.freeze({ eigenvalue, kept: eigenvalue / (eigenvalue + lambda) });
  });
  return Object.freeze({
    lambda,
    directions: Object.freeze(directions),
    effectiveDof: directions.reduce((sum, d) => sum + d.kept, 0),
    nominalDof: directions.length,
  });
}

// Sum-form objective (1/2)||y-Xw||^2 + (Lambda/2)||w||^2 needs Lambda = n*lambda
// for the same fit. Duplicating the data leaves the mean-form lambda unchanged
// but doubles the sum-form Lambda; a fixed Lambda quietly halves the penalty.
export function lambdaConvention(lambdaMean, sampleCount) {
  validateLambda(lambdaMean);
  if (!Number.isInteger(sampleCount) || sampleCount < 1) throw new RangeError('sampleCount must be a positive integer');
  return Object.freeze({ lambdaMean, sampleCount, lambdaSum: lambdaMean * sampleCount });
}

// Gradient descent from w=0 on the same quadratic keeps 1-(1-eta*a)^t of each
// direction. It can match ridge at one eigenvalue, never across the spectrum.
export function earlyStoppingFilters({ step = 0.2, steps = 7, lambda = 0.25, eigenvalues = DIRECTION_EIGENVALUES } = {}) {
  validateLambda(lambda);
  if (!Number.isFinite(step) || step <= 0) throw new RangeError('step must be positive');
  if (!Number.isInteger(steps) || steps < 0) throw new RangeError('steps must be a non-negative integer');
  return Object.freeze(eigenvalues.map((eigenvalue) => Object.freeze({
    eigenvalue,
    ridgeKept: eigenvalue / (eigenvalue + lambda),
    earlyKept: 1 - (1 - step * eigenvalue) ** steps,
  })));
}

// Label smoothing q = (1-eps)*onehot + eps/K has a finite optimum: the true
// class logit sits ln(q_true/q_other) above the rest instead of running to infinity.
export function labelSmoothingOptimum(classes = 10, epsilon = 0.1) {
  if (!Number.isInteger(classes) || classes < 2) throw new RangeError('classes must be an integer of at least 2');
  if (!Number.isFinite(epsilon) || epsilon <= 0 || epsilon >= 1) throw new RangeError('epsilon must lie in (0, 1)');
  const trueTarget = (1 - epsilon) + epsilon / classes;
  const otherTarget = epsilon / classes;
  return Object.freeze({ classes, epsilon, trueTarget, otherTarget, logitGap: Math.log(trueTarget / otherTarget) });
}

// Input jitter x+delta, delta ~ N(0, sigma^2 I) independent: the expected
// half-MSE gains exactly (sigma^2/2)||w||^2, i.e. ridge with lambda = sigma^2
// in this page's convention. Augmentation can be a penalty in disguise.
export function augmentationEquivalentLambda(jitterStd) {
  if (!Number.isFinite(jitterStd) || jitterStd < 0) throw new RangeError('jitterStd must be finite and non-negative');
  return jitterStd ** 2;
}
