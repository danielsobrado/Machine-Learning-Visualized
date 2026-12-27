import {
  ADJUSTMENT_PRESETS,
  CANONICAL_PATHS,
  CAUSAL_EDGES,
  FRONT_DOOR_SCENARIOS,
  M_BIAS_EDGES,
  M_BIAS_PATH,
} from './causalGraphConstants.js';

function edgeExists(edges, from, to) {
  return edges.some(([source, target]) => source === from && target === to);
}

function validateAdjustment(adjustment) {
  if (!Array.isArray(adjustment)) throw new TypeError('adjustment must be an array');
  const allowed = new Set(['C', 'M', 'S']);
  adjustment.forEach((node) => {
    if (!allowed.has(node)) throw new RangeError(`Unsupported adjustment node: ${node}`);
  });
}

function isCollider(edges, previous, current, next) {
  return edgeExists(edges, previous, current) && edgeExists(edges, next, current);
}

function isPathActiveWithEdges(pathNodes, edges, adjustment = []) {
  if (!Array.isArray(pathNodes) || pathNodes.length < 2) throw new TypeError('pathNodes must contain at least two nodes');
  const adjusted = new Set(adjustment);

  for (let index = 1; index < pathNodes.length - 1; index += 1) {
    const previous = pathNodes[index - 1];
    const current = pathNodes[index];
    const next = pathNodes[index + 1];
    const collider = isCollider(edges, previous, current, next);

    if (collider && !adjusted.has(current)) return false;
    if (!collider && adjusted.has(current)) return false;
  }

  return true;
}

export function isPathActive(pathNodes, adjustment = []) {
  validateAdjustment(adjustment);
  return isPathActiveWithEdges(pathNodes, CAUSAL_EDGES, adjustment);
}

export function analyzeAdjustment(adjustment = []) {
  validateAdjustment(adjustment);
  const paths = CANONICAL_PATHS.map((path) => ({
    ...path,
    active: isPathActiveWithEdges(path.nodes, CAUSAL_EDGES, adjustment),
  }));

  const causalPaths = paths.filter((path) => path.type === 'causal');
  const openBackdoors = paths.filter((path) => path.type === 'backdoor' && path.active);
  const openedColliders = paths.filter((path) => path.type === 'collider' && path.active);
  const blockedCausalPaths = causalPaths.filter((path) => !path.active);
  const totalEffectPreserved = blockedCausalPaths.length === 0;
  const validForTotalEffect = openBackdoors.length === 0 && openedColliders.length === 0 && totalEffectPreserved;

  return {
    adjustment: [...adjustment],
    paths,
    openBackdoors,
    openedColliders,
    blockedCausalPaths,
    totalEffectPreserved,
    validForTotalEffect,
    verdict: validForTotalEffect
      ? 'Valid adjustment for the total effect in this teaching DAG.'
      : openBackdoors.length > 0
        ? 'A non-causal backdoor path remains open.'
        : openedColliders.length > 0
          ? 'Conditioning opened a collider path.'
          : 'The adjustment blocks part of the causal effect you are trying to estimate.',
  };
}

export function analyzePreset(presetId) {
  const preset = ADJUSTMENT_PRESETS.find((item) => item.id === presetId);
  if (!preset) throw new RangeError(`Unknown preset: ${presetId}`);
  return { preset, ...analyzeAdjustment(preset.nodes) };
}

export function analyzeMBias(conditionCollider = false) {
  const adjustment = conditionCollider ? ['K'] : [];
  const active = isPathActiveWithEdges(M_BIAS_PATH.nodes, M_BIAS_EDGES, adjustment);
  return {
    conditionCollider,
    active,
    path: { ...M_BIAS_PATH, active },
    verdict: active
      ? 'Conditioning on K opens the M-shaped non-causal path and can create M-bias.'
      : 'Leaving collider K unconditioned keeps the M-shaped non-causal path blocked.',
  };
}

export function analyzeFrontDoor(scenarioId = 'valid') {
  const scenario = FRONT_DOOR_SCENARIOS[scenarioId];
  if (!scenario) throw new RangeError(`Unknown front-door scenario: ${scenarioId}`);

  const criteria = [
    {
      id: 'intercept-directed-paths',
      label: 'M intercepts every directed T → Y path',
      pass: !scenario.directBypass,
      detail: scenario.directBypass
        ? 'A direct T → Y path bypasses the mediator.'
        : 'All directed causal flow from T to Y passes through M.',
    },
    {
      id: 'treatment-mediator-backdoor',
      label: 'No unblocked backdoor path from T to M',
      pass: !scenario.treatmentMediatorConfounding,
      detail: scenario.treatmentMediatorConfounding
        ? 'A common cause of T and M confounds the first front-door stage.'
        : 'The T → M relationship has no open backdoor in this scenario.',
    },
    {
      id: 'mediator-outcome-backdoor',
      label: 'T blocks every backdoor path from M to Y',
      pass: !scenario.mediatorOutcomeConfounding,
      detail: scenario.mediatorOutcomeConfounding
        ? 'A mediator-outcome common cause remains open even after conditioning on T.'
        : 'Conditioning on T blocks the mediator-outcome backdoor path.',
    },
  ];
  const identified = criteria.every((criterion) => criterion.pass);

  return {
    scenarioId,
    scenario,
    criteria,
    identified,
    verdict: identified
      ? 'The front-door criterion is satisfied in this teaching graph.'
      : 'Front-door identification fails because at least one structural criterion is violated.',
  };
}

// ---- Audit additions: exact linear SEM, equivalence, identification ----
// Basis shocks [C, U, eT, eM, eY, eS, eD] are independent unit-variance.
// T = g*C + eT; M = 0.8*T + eM; Y = 0.3*T + 0.6*M + g*C + U + eY;
// S = T + s*U + eS (collider); D = S + tau*eD (descendant of the collider).
// True total effect of T on Y is 0.3 + 0.8*0.6 = 0.78 for every g, s, tau.
const SEM_INDEX = { C: 0, U: 1, T: 2, M: 3, Y: 4, S: 5, D: 6 };

function semLoadings(gamma, colliderStrength, descendantNoise) {
  const g = gamma; const s = colliderStrength;
  // Rows are variables, columns are basis shocks.
  return {
    C: [1, 0, 0, 0, 0, 0, 0],
    U: [0, 1, 0, 0, 0, 0, 0],
    T: [g, 0, 1, 0, 0, 0, 0],
    M: [0.8 * g, 0, 0.8, 1, 0, 0, 0],
    Y: [0.78 * g + g, 1, 0.78, 0.6, 1, 0, 0],
    S: [g, s, 1, 0, 0, 1, 0],
    D: [g, s, 1, 0, 0, 1, descendantNoise],
  };
}

function covariance(loadings, a, b) {
  return loadings[a].reduce((sum, x, i) => sum + x * loadings[b][i], 0);
}

function solveLinear(matrix, vector) {
  const n = vector.length;
  const rows = matrix.map((row, i) => [...row, vector[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = rows[r][col] / rows[col][col];
      for (let c = col; c <= n; c += 1) rows[r][c] -= factor * rows[col][c];
    }
  }
  return rows.map((row, i) => row[n] / row[i]);
}

// Population OLS coefficient on T in Y ~ T + adjustment, exactly.
export function adjustmentBias({ gamma = 1, colliderStrength = 1, descendantNoise = 1 } = {}) {
  const loadings = semLoadings(gamma, colliderStrength, descendantNoise);
  const sets = [[], ['C'], ['M'], ['C', 'M'], ['S'], ['C', 'S'], ['D'], ['C', 'D']];
  const estimates = sets.map((set) => {
    const vars = ['T', ...set];
    const xtx = vars.map((a) => vars.map((b) => covariance(loadings, a, b)));
    const xty = vars.map((a) => covariance(loadings, a, 'Y'));
    const estimate = solveLinear(xtx, xty)[0];
    return { set, label: set.length ? `adjust ${set.join(' + ')}` : 'adjust nothing', estimate, bias: estimate - 0.78 };
  });
  return { trueEffect: 0.78, directEffect: 0.3, estimates };
}

// Enumerate every DAG on 3 labelled nodes; group by skeleton + v-structures.
export function markovEquivalence() {
  const nodes = [0, 1, 2];
  const pairs = [[0, 1], [1, 0], [0, 2], [2, 0], [1, 2], [2, 1]];
  const classes = new Map();
  let dagCount = 0;
  for (let mask = 0; mask < 64; mask += 1) {
    const edges = pairs.filter((_, i) => mask & (1 << i));
    const has = (a, b) => edges.some(([x, y]) => x === a && y === b);
    if (nodes.some((a) => nodes.some((b) => has(a, b) && has(b, a)))) continue;
    // Acyclicity on 3 nodes: no directed 3-cycle.
    if ((has(0, 1) && has(1, 2) && has(2, 0)) || (has(0, 2) && has(2, 1) && has(1, 0))) continue;
    dagCount += 1;
    const skeleton = [[0, 1], [0, 2], [1, 2]].filter(([a, b]) => has(a, b) || has(b, a)).map(([a, b]) => `${a}-${b}`).join(',');
    const vStructures = [];
    for (const b of nodes) {
      const [a, c] = nodes.filter((n) => n !== b);
      if (has(a, b) && has(c, b) && !has(a, c) && !has(c, a)) vStructures.push(`${a}>${b}<${c}`);
    }
    const key = `${skeleton}|${vStructures.join(',')}`;
    classes.set(key, (classes.get(key) || 0) + 1);
  }
  const sizes = [...classes.values()].sort((a, b) => b - a);
  return { dagCount, classCount: classes.size, largestClass: sizes[0], singletonClasses: sizes.filter((s) => s === 1).length };
}

// Instrument Z: T = pi*Z + U, Y = tau*T + U + delta*Z + e. Wald = tau + delta/pi.
export function instrumentAudit({ firstStage = 0.5, exclusionViolation = 0.1, trueEffect = 1 } = {}) {
  const pi = firstStage;
  return {
    trueEffect,
    naiveOls: trueEffect + 1 / (pi * pi + 1),
    wald: trueEffect + exclusionViolation / pi,
    violationBias: exclusionViolation / pi,
    firstStageVarianceShare: (pi * pi) / (pi * pi + 1),
  };
}

// Front door in a linear SEM: T = U + eT, M = a*T + eM, Y = b*M + U + eY.
export function frontDoorNumeric({ a = 0.8, b = 0.6 } = {}) {
  // var(T)=2, var(M)=2a^2+1, cov(T,M)=2a, cov(M,Y)=b*var(M)+a (via U), cov(T,Y)=2ab+1.
  const varM = 2 * a * a + 1;
  const naiveMediator = (b * varM + a) / varM;
  const firstStage = a; // cov(T,M)/var(T)
  const secondStage = b; // Y ~ M + T: given T, M varies only through eM
  return { trueEffect: a * b, naiveMediator, firstStage, secondStage, frontDoor: firstStage * secondStage };
}

// Faithfulness can fail by cancellation: X->Y direct d, X->M->Y product -1.
export function cancellationAudit({ direct = 1 } = {}) {
  return { direct, mediated: -1, totalCovariance: direct - 1, dConnected: true };
}
