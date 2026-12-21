import { MANUAL_LESSON_QUALITY } from './lessonQualityManifest.js';
import { LESSON_QUALITY_NEXT_OVERRIDES } from './lessonQualityNextOverrides.js';
import { P1_COMPLETED_QUALITY_OVERRIDES } from './lessonQualityP1Overrides.js';
import { PRODUCTION_RELIABILITY_NEXT_QUALITY_OVERRIDES } from './lessonQualityProductionNextOverrides.js';
import { P1_SYSTEMS_NEXT_QUALITY_OVERRIDES } from './lessonQualitySystemsNextOverrides.js';
import { LINEAR_ALGEBRA_NEXT_QUALITY_OVERRIDES } from './lessonQualityLinearAlgebraNextOverrides.js';
import { NEURAL_CNN_NEXT_QUALITY_OVERRIDES } from './lessonQualityNeuralCnnNextOverrides.js';
import { RL_TRANSFORMER_NEXT_QUALITY_OVERRIDES } from './lessonQualityRlTransformerNextOverrides.js';

function mergeQuality(base, ...overrides) {
  return Object.freeze(
    overrides.reduce((current, override) => ({
      ...current,
      ...override,
    }), { ...base }),
  );
}

// Override layers in increasing precedence order: later layers win.
// Exported so tests can derive the latest override from the same list
// the merge uses, instead of restating (and drifting from) it.
export const LESSON_QUALITY_OVERRIDE_LAYERS = Object.freeze([
  P1_COMPLETED_QUALITY_OVERRIDES,
  LESSON_QUALITY_NEXT_OVERRIDES,
  PRODUCTION_RELIABILITY_NEXT_QUALITY_OVERRIDES,
  P1_SYSTEMS_NEXT_QUALITY_OVERRIDES,
  LINEAR_ALGEBRA_NEXT_QUALITY_OVERRIDES,
  NEURAL_CNN_NEXT_QUALITY_OVERRIDES,
  RL_TRANSFORMER_NEXT_QUALITY_OVERRIDES,
]);

export const EFFECTIVE_MANUAL_LESSON_QUALITY = Object.freeze(
  Object.fromEntries(
    Object.entries(MANUAL_LESSON_QUALITY).map(([id, quality]) => [
      id,
      mergeQuality(
        quality,
        ...LESSON_QUALITY_OVERRIDE_LAYERS.map((layer) => layer[id]),
      ),
    ]),
  ),
);

export function getEffectiveLessonQuality(id) {
  return EFFECTIVE_MANUAL_LESSON_QUALITY[id] || null;
}
