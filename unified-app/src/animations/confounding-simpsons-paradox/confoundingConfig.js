export const DEFAULT_SCENARIO = Object.freeze({
  sampleSize: 4000,
  assignmentBias: 0.32,
  baselineGap: 0.38,
  withinLift: 0.08,
  highRiskShare: 0.5,
  lowBaseline: 0.72,
  effectGap: 0,
  targetHighShare: 0.5,
});

export const CONTROL_LIMITS = Object.freeze({
  sampleSize: { min: 400, max: 8000, step: 400 },
  assignmentBias: { min: 0, max: 0.4, step: 0.02 },
  baselineGap: { min: 0, max: 0.45, step: 0.01 },
  withinLift: { min: -0.1, max: 0.15, step: 0.01 },
  highRiskShare: { min: 0.1, max: 0.9, step: 0.05 },
  lowBaseline: { min: 0.5, max: 0.8, step: 0.01 },
  effectGap: { min: -0.1, max: 0.1, step: 0.01 },
  targetHighShare: { min: 0, max: 1, step: 0.05 },
});

export const SCENARIO_PRESETS = Object.freeze([
  { id: 'reversal', label: 'Simpson reversal', values: { ...DEFAULT_SCENARIO } },
  { id: 'randomized', label: 'Randomized assignment', values: { ...DEFAULT_SCENARIO, assignmentBias: 0 } },
  { id: 'no-gap', label: 'No confounder outcome gap', values: { ...DEFAULT_SCENARIO, baselineGap: 0 } },
  { id: 'harm', label: 'Harmful treatment', values: { ...DEFAULT_SCENARIO, withinLift: -0.08 } },
  { id: 'heterogeneous', label: 'Heterogeneous effects', values: { ...DEFAULT_SCENARIO, withinLift: 0.04, effectGap: 0.1 } },
]);
