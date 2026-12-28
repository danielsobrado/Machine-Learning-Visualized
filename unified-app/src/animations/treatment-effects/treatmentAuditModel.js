// Exact population audit for noncompliance: assignment Z is randomized,
// take-up D is chosen. Four compliance types with known shares, baselines
// and effects, so ITT, first stage, Wald/LATE, per-protocol and as-treated
// contrasts are all computable against ground truth with no sampling noise.
export function noncomplianceAudit({
  complierShare = 0.4,
  alwaysShare = 0.2,
  defierShare = 0,
  complierEffect = 10,
  otherEffect = 2,
  baselineGap = 8,
  directEffect = 0,
} = {}) {
  const neverShare = Math.max(0, 1 - complierShare - alwaysShare - defierShare);
  // [share, baseline Y(0), effect, D when assigned, D when not assigned]
  const types = [
    [complierShare, 50, complierEffect, 1, 0],
    [alwaysShare, 50 + baselineGap, otherEffect, 1, 1],
    [neverShare, 50 - baselineGap, otherEffect, 0, 0],
    [defierShare, 50, otherEffect, 0, 1],
  ];
  const outcome = ([, baseline, effect], treated, assigned) =>
    baseline + (treated ? effect : 0) + (assigned ? directEffect : 0);
  const meanOutcome = (assigned) => types.reduce(
    (sum, type) => sum + type[0] * outcome(type, assigned ? type[3] : type[4], assigned), 0,
  );
  const takeUp = (assigned) => types.reduce(
    (sum, type) => sum + type[0] * (assigned ? type[3] : type[4]), 0,
  );

  const ate = types.reduce((sum, type) => sum + type[0] * type[2], 0);
  const itt = meanOutcome(1) - meanOutcome(0);
  const firstStage = takeUp(1) - takeUp(0);
  const wald = Math.abs(firstStage) < 1e-12 ? Number.NaN : itt / firstStage;

  // As-treated: pool both arms, compare D=1 with D=0 (assignment ignored).
  let treatedSum = 0; let treatedShare = 0; let controlSum = 0; let controlShare = 0;
  for (const type of types) {
    for (const assigned of [1, 0]) {
      const treated = assigned ? type[3] : type[4];
      const weight = type[0] / 2;
      if (treated) { treatedSum += weight * outcome(type, 1, assigned); treatedShare += weight; }
      else { controlSum += weight * outcome(type, 0, assigned); controlShare += weight; }
    }
  }
  const asTreated = treatedSum / treatedShare - controlSum / controlShare;

  // Per-protocol: assigned-and-took vs not-assigned-and-did-not-take.
  const protocolTreated = types.filter((type) => type[3] === 1);
  const protocolControl = types.filter((type) => type[4] === 0);
  const shareOf = (list) => list.reduce((sum, type) => sum + type[0], 0);
  const perProtocol = protocolTreated.reduce(
    (sum, type) => sum + type[0] * outcome(type, 1, 1), 0,
  ) / shareOf(protocolTreated)
    - protocolControl.reduce((sum, type) => sum + type[0] * outcome(type, 0, 0), 0)
    / shareOf(protocolControl);

  return {
    neverShare,
    ate,
    late: complierEffect,
    itt,
    firstStage,
    wald,
    asTreated,
    perProtocol,
    takeUpAssigned: takeUp(1),
    takeUpControl: takeUp(0),
    // Exclusion-violation bias in the Wald ratio: delta / first stage.
    exclusionBias: Math.abs(firstStage) < 1e-12 ? Number.NaN : directEffect / firstStage,
  };
}
