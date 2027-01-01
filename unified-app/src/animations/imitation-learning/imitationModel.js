// Imitation learning toy model: behavioral cloning vs DAgger.
//
// Honestly disclosed stand-in, not a trained policy network. The world is a
// planted lane-keeping gridworld: lateral offset d in {-6..6}, actions
// {-1, 0, +1} move the offset (clamped at the walls), and the exact expert
// policy always steers back toward the centre lane, pi*(d) = -sign(d).
// Expert demonstrations all sit in the centre lane (d = 0), so the demo
// distribution has support on one state -- stark, and disclosed as such.
//
// The learner is a planted error model, not a fitted network: at a state
// with n aggregated expert labels its probability of taking a non-expert
// action is
//   err(d) = epsFloor + (2/3 - epsFloor) * k / (k + n_d),
// so an unlabelled state is a uniform guess over the three actions
// (error 2/3) and error decays toward the floor epsFloor as labels for
// that state accumulate. Behavioral cloning (BC) starts with many labels
// at d = 0 and none elsewhere; DAgger adds labels at the states the
// learner itself visits, priced per expert query. Everything reported --
// expected cost, off-support time, occupancy divergence -- is computed
// exactly by dynamic programming over the offset distribution, not
// sampled. Only the aggregation rollouts and the displayed trajectories
// are seeded samples, and comparisons share seeds and label budgets.
//
// Cost per step is |d| (lane deviation), so expert cost is 0 and the
// per-step cost cap is 6. The classic bounds compared against are
// Ross & Bagnell's: BC surrogate cost O(eps * T^2), DAgger O(eps * T),
// with eps the learner's error under the expert's state distribution --
// here err(0), measured from the model, not assumed.

export const TOY = Object.freeze({
  halfWidth: 6,
  actions: [-1, 0, 1],
  epsFloor: 0.02,
  labelScale: 25, // k in err(d): labels needed to halve the excess error
  demoLabels: 5000, // BC labels, all at d = 0
  horizon: 50,
  horizons: [10, 25, 50, 100],
  daggerRounds: 6,
  rolloutsPerRound: 10,
  seed: 20270101,
  // Causal-confusion plant: a turn signal that copies the expert's action
  // in demonstrations, and a state feature that identifies the expert
  // action less reliably. Exact probabilities, no sampling.
  signalMatchDemo: 0.98,
  signalMatchShifted: 0.1,
  stateAccuracy: 0.9,
});

export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const expertAction = (d) => (d > 0 ? -1 : d < 0 ? 1 : 0);

function checkOffset(d) {
  if (!Number.isInteger(d) || Math.abs(d) > TOY.halfWidth) {
    throw new Error(`offset ${d} outside the planted gridworld`);
  }
}

export function errorAt(d, counts, epsFloor = TOY.epsFloor) {
  checkOffset(d);
  if (!(epsFloor >= 0 && epsFloor < 2 / 3)) {
    throw new Error(`epsFloor ${epsFloor} must lie in [0, 2/3)`);
  }
  const n = counts[d] ?? 0;
  if (!(n >= 0)) throw new Error(`label count at ${d} is negative`);
  return epsFloor + (2 / 3 - epsFloor) * (TOY.labelScale / (TOY.labelScale + n));
}

// Action probabilities [-1, 0, +1] for the learner at offset d.
export function learnerProbs(d, counts, epsFloor = TOY.epsFloor) {
  const err = errorAt(d, counts, epsFloor);
  const probs = TOY.actions.map(() => err / 2);
  probs[TOY.actions.indexOf(expertAction(d))] = 1 - err;
  return probs;
}

export const bcCounts = () => ({ 0: TOY.demoLabels });

// Exact evaluation by DP over the offset distribution. Expert occupancy
// is a point mass at d = 0, so mean total-variation distance between
// learner and expert occupancy equals the off-support fraction; both are
// computed independently here and the tests assert they agree.
export function evaluatePolicy(counts, horizon = TOY.horizon, epsFloor = TOY.epsFloor) {
  if (!Number.isInteger(horizon) || horizon <= 0) {
    throw new Error(`horizon ${horizon} must be a positive integer`);
  }
  const offsets = [];
  for (let d = -TOY.halfWidth; d <= TOY.halfWidth; d += 1) offsets.push(d);
  let dist = new Map([[0, 1]]);
  let neverOff = 1; // probability of still being on the expert path
  let cost = 0;
  let offSupport = 0;
  let tvSum = 0;
  const occupancy = Object.fromEntries(offsets.map((d) => [d, 0]));
  const offByStep = [];
  for (let t = 0; t < horizon; t += 1) {
    let off = 0;
    for (const [d, p] of dist) {
      occupancy[d] += p / horizon;
      cost += p * Math.abs(d);
      if (d !== 0) off += p;
    }
    offSupport += off / horizon;
    offByStep.push(off);
    tvSum += 0.5 * offsets.reduce(
      (sum, d) => sum + Math.abs((dist.get(d) ?? 0) - (d === 0 ? 1 : 0)), 0,
    );
    const next = new Map();
    for (const [d, p] of dist) {
      const probs = learnerProbs(d, counts, epsFloor);
      TOY.actions.forEach((a, i) => {
        const nd = Math.max(-TOY.halfWidth, Math.min(TOY.halfWidth, d + a));
        next.set(nd, (next.get(nd) ?? 0) + p * probs[i]);
      });
    }
    // Staying on-path means d = 0 at every step so far and action 0 now.
    if (t < horizon - 1) neverOff *= learnerProbs(0, counts, epsFloor)[TOY.actions.indexOf(0)];
    dist = next;
  }
  const epsilon = errorAt(0, counts, epsFloor); // error under expert distribution
  return {
    horizon,
    cost,
    costPerStep: cost / horizon,
    offSupport,
    meanTv: tvSum / horizon,
    everOff: 1 - neverOff,
    occupancy,
    offByStep,
    epsilon,
    linearBound: epsilon * horizon,
    quadraticBound: epsilon * horizon * horizon,
  };
}

// One seeded rollout of the learner; returns visited offsets and, when
// uniforms are supplied, reuses them so trajectories can be paired.
export function rollout(counts, horizon, random, epsFloor = TOY.epsFloor) {
  const path = [];
  let d = 0;
  for (let t = 0; t < horizon; t += 1) {
    path.push(d);
    const probs = learnerProbs(d, counts, epsFloor);
    const u = random();
    let acc = 0;
    let action = TOY.actions[TOY.actions.length - 1];
    for (let i = 0; i < TOY.actions.length; i += 1) {
      acc += probs[i];
      if (u < acc) { action = TOY.actions[i]; break; }
    }
    d = Math.max(-TOY.halfWidth, Math.min(TOY.halfWidth, d + action));
  }
  return path;
}

// DAgger: each round rolls out the current learner, asks the expert to
// label every visited state (one query per visited state), aggregates,
// and retrains -- here, error at each state falls with its label count.
// The policy is frozen within a round. Also computes the paired control:
// BC given the same total number of extra labels, all at d = 0.
export function runDagger({
  rounds = TOY.daggerRounds,
  rolloutsPerRound = TOY.rolloutsPerRound,
  horizon = TOY.horizon,
  seed = TOY.seed,
  epsFloor = TOY.epsFloor,
} = {}) {
  const random = createRandom(seed);
  const counts = bcCounts();
  const history = [];
  let queries = 0;
  for (let round = 0; round <= rounds; round += 1) {
    const evaluation = evaluatePolicy(counts, horizon, epsFloor);
    const bcExtra = evaluatePolicy(
      { 0: TOY.demoLabels + queries }, horizon, epsFloor,
    );
    history.push({
      round,
      queries,
      counts: { ...counts },
      cost: evaluation.cost,
      offSupport: evaluation.offSupport,
      meanTv: evaluation.meanTv,
      bcExtraCost: bcExtra.cost,
      bcExtraOffSupport: bcExtra.offSupport,
    });
    if (round === rounds) break;
    const additions = {};
    for (let r = 0; r < rolloutsPerRound; r += 1) {
      for (const d of rollout(counts, horizon, random, epsFloor)) {
        additions[d] = (additions[d] ?? 0) + 1;
        queries += 1;
      }
    }
    for (const [d, n] of Object.entries(additions)) {
      counts[d] = (counts[d] ?? 0) + n;
    }
  }
  return history;
}

// Causal confusion, exact: a learner that reads the turn signal vs one
// that reads the state feature. In demonstrations the signal copies the
// expert's action, so signal-cloning has the lower BC loss; under the
// intervention (signal flipped by a different driver / simulator), its
// error is whatever the shifted match rate says, while the state
// feature is untouched.
export function causalConfusion({
  signalMatchDemo = TOY.signalMatchDemo,
  signalMatchShifted = TOY.signalMatchShifted,
  stateAccuracy = TOY.stateAccuracy,
} = {}) {
  for (const [name, v] of Object.entries({ signalMatchDemo, signalMatchShifted, stateAccuracy })) {
    if (!(v >= 0 && v <= 1)) throw new Error(`${name} ${v} is not a probability`);
  }
  return {
    signalDemoError: 1 - signalMatchDemo,
    stateDemoError: 1 - stateAccuracy,
    signalShiftedError: 1 - signalMatchShifted,
    stateShiftedError: 1 - stateAccuracy,
    bcPicks: signalMatchDemo > stateAccuracy ? 'signal' : 'state',
  };
}

export function buildImitationLab() {
  const counts = bcCounts();
  const horizonSweep = TOY.horizons.map((horizon) => evaluatePolicy(counts, horizon));
  const dagger = runDagger();
  const finalCounts = dagger[dagger.length - 1].counts;
  // Paired display trajectories: same uniform stream for BC and DAgger.
  const uniforms = [];
  const stream = createRandom(TOY.seed + 1);
  for (let t = 0; t < TOY.horizon; t += 1) uniforms.push(stream());
  const paired = (policyCounts) => {
    let i = 0;
    return rollout(policyCounts, TOY.horizon, () => uniforms[i++]);
  };
  return {
    epsilon: errorAt(0, counts),
    unseenError: errorAt(1, counts),
    horizonSweep,
    dagger,
    confusion: causalConfusion(),
    bcPath: paired(counts),
    daggerPath: paired(finalCounts),
    expertPath: new Array(TOY.horizon).fill(0),
  };
}
