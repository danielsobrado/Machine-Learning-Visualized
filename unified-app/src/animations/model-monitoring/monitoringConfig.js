export const HOURS = 18;
export const SAMPLES_PER_HOUR = 80;
export const INCIDENT_HOUR = 7;
export const PSI_BINS = [-Infinity, -1, -0.35, 0.35, 1, Infinity];

export const DEFAULT_SCENARIO = {
  scenarioId: 'concept-drift',
  currentHour: HOURS - 1,
  labelDelay: 3,
  psiThreshold: 0.2,
  accuracyDropThreshold: 0.08,
  latencyBudget: 260,
};

export const SCENARIOS = [
  { id: 'covariate-shift', label: 'Covariate shift', description: 'Inputs move after deployment; PSI should react even before labels arrive.' },
  { id: 'concept-drift', label: 'Concept drift', description: 'P(y|x) changes while the input distribution stays similar. Feature drift alone can miss it.' },
  { id: 'label-shift', label: 'Label shift', description: 'Class prevalence changes; delayed outcomes determine when performance evidence becomes available.' },
  { id: 'latency-incident', label: 'Latency incident', description: 'Prediction quality is stable but serving latency violates the operational SLO.' },
];

export const DRIFT_TYPES = [
  { id: 'none', label: 'No drift (null)', description: 'Nothing changes. Every alert is a false alarm; this calibrates the detectors.' },
  { id: 'irrelevant-covariate', label: 'Irrelevant covariate drift', description: 'A monitored feature the model does not use shifts. Input alarms fire; accuracy does not move.' },
  { id: 'relevant-covariate', label: 'Relevant covariate drift', description: 'The used feature shifts toward the decision boundary, where cases are harder. P(y|x) is unchanged.' },
  { id: 'concept', label: 'Concept drift', description: 'P(y|x) changes; inputs are identical. Input detectors are blind, delayed labels are not.' },
  { id: 'data-quality', label: 'Data-quality break', description: 'A monitored feed sticks at zero for a growing share of rows. Accuracy is untouched; the pipeline is not.' },
];

export const DETECTOR_DEFAULTS = {
  driftType: 'concept',
  shift: 0.8,
  windowIndex: 1, // 50 rows per window
  sigmaThreshold: 3,
  psiThreshold: 0.2,
  labelDelay: 3,
};

export const DETECTOR_LIMITS = {
  shift: { min: 0, max: 1.6, step: 0.1 },
  windowIndex: { min: 0, max: 3, step: 1 },
  sigmaThreshold: { min: 2, max: 4.5, step: 0.25 },
  psiThreshold: { min: 0.02, max: 0.4, step: 0.01 },
  labelDelay: { min: 0, max: 8, step: 1 },
};

export const WINDOW_SIZES = [25, 50, 100, 200];

export const CONTROL_LIMITS = {
  currentHour: { min: 1, max: HOURS - 1, step: 1 },
  labelDelay: { min: 0, max: 8, step: 1 },
  psiThreshold: { min: 0.05, max: 0.4, step: 0.05 },
  accuracyDropThreshold: { min: 0.03, max: 0.2, step: 0.01 },
  latencyBudget: { min: 160, max: 420, step: 20 },
};
