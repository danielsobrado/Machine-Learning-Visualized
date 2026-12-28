// Exact accounting and small closed-form toys for the fine-tuning audit plate.
// Geometry is a 7B-like model (32 layers, d=4096, four adapted matrices/layer).
export const AUDIT_GEOMETRY = { params: 7e9, layers: 32, dModel: 4096, matrices: 4 };

export function adapterParams(rank) {
  const { layers, dModel, matrices } = AUDIT_GEOMETRY;
  return layers * matrices * 2 * rank * dModel;
}

export function memoryTable(rank) {
  const p = AUDIT_GEOMETRY.params;
  const a = adapterParams(rank);
  // Stated conventions, bytes per parameter. Activations excluded everywhere.
  // Full mixed precision: fp32 master 4 + fp32 grad 4 + Adam moments 8 = 16.
  // Full bf16 Adam: bf16 weight 2 + bf16 grad 2 + fp32 moments 8 = 12.
  // Adapter trainable: bf16 weight 2 + bf16 grad 2 + fp32 moments 8 = 12.
  return {
    adapter: a,
    adapterFraction: a / p,
    fullMixedGB: (p * 16) / 1e9,
    fullBf16GB: (p * 12) / 1e9,
    loraGB: (p * 2 + a * 12) / 1e9,
    qloraGB: (p * 0.5 + a * 12) / 1e9,
    adapterStorageMB: (a * 2) / 1e6,
  };
}

// Linear warmup over w of training, then cosine decay of peak LR to zero.
// Mean LR as a fraction of peak: warmup triangle w/2 plus cosine mean 1/2
// over the remaining 1-w.
export function scheduleMeanFactor(warmupFraction = 0.05) {
  return warmupFraction / 2 + (1 - warmupFraction) / 2;
}

// Quadratic old-task loss around its optimum: drift d along a direction with
// curvature 1 raises old loss by d^2/2. Drift scales with cumulative LR, so
// doubling peak LR quadruples this term.
export function forgettingToy(lrScale) {
  const drift = lrScale * scheduleMeanFactor();
  return { drift, oldLossIncrease: 0.5 * drift * drift };
}

export function dataToy({ duplicateShare, minorityShare, overlapShare }) {
  const rows = 10000;
  const unique = rows * (1 - duplicateShare);
  return {
    unique,
    // 3 nominal epochs over rows containing duplicates revisit each unique
    // example this many times on average.
    effectiveEpochs: 3 / (1 - duplicateShare),
    priorLogitShift: Math.log(minorityShare / (1 - minorityShare)),
    classWeightRatio: (1 - minorityShare) / minorityShare,
    // True accuracy 70%, leaked items answered from memory at 98%.
    observedAccuracy: overlapShare * 0.98 + (1 - overlapShare) * 0.7,
  };
}

// Merging two unit-norm adapter updates with cosine c: exact norm.
export function mergedNorm(cosine) {
  return Math.sqrt(2 + 2 * cosine);
}

// Selecting the best of k checkpoints on a validation set: binomial noise sd
// and the expected maximum of k standard normals (approx 1.87 for k=20).
export function selectionNoise({ valSize = 500, checkpoints = 20 } = {}) {
  const sd = Math.sqrt(0.25 / valSize);
  const expectedMaxZ = { 5: 1.16, 10: 1.54, 20: 1.87, 50: 2.25 }[checkpoints] ?? 1.87;
  return { sd, inflation: sd * expectedMaxZ };
}

export function buildFineTuningAudit({ rank, lrScale, duplicateShare, minorityShare, overlapShare }) {
  return {
    memory: memoryTable(rank),
    forgetting: forgettingToy(lrScale),
    data: dataToy({ duplicateShare, minorityShare, overlapShare }),
    merge: { aligned: mergedNorm(1), orthogonal: mergedNorm(0), opposed: mergedNorm(-0.5) },
    selection: selectionNoise(),
    alphaScale: 32 / rank, // alpha fixed at 32: doubling rank halves the scale
  };
}
