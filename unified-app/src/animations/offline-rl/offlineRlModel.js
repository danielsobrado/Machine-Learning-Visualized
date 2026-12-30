// Offline RL on a 7-state chain with exact ground truth.
//
// States 0..6, goal 7 (terminal, +1), cliff 8 (terminal, -1 extra).
// Actions: retreat (-1), advance (+1), leap (+2, landing cost -0.35;
// leaping from 6 overshoots into the cliff). Step cost -0.05, gamma 0.95.
// The behaviour policies in the dataset never leap, so leap is the
// out-of-distribution action. Q is linear in features
// [1, s/6, delta/2, isLeap]: the delta feature extrapolates "further is
// better" to leap, which is exactly the extrapolation error offline RL
// must control. Fitted Q iteration regresses on dataset transitions only;
// the bootstrap max is where unseen actions leak in. CQL-style training
// adds alpha * (logsumexp_a Q(s,a) - E_behaviour Q(s,a)); the behaviour-
// constrained variant restricts both bootstrap and policy to actions
// present in the data at that state. Every learned policy is priced
// exactly in the true MDP. Toy limits: 1-D chain, linear Q, deterministic
// dynamics, no reward noise; real offline RL faces all of those at once.

export const GAMMA = 0.95;
export const N_STATES = 7;
export const GOAL = 7;
export const CLIFF = 8;
export const ACTIONS = ['retreat', 'advance', 'leap'];
const DELTA = [-1, 1, 2];

export function stepMdp(s, a) {
  if (a === 0) return { ns: Math.max(0, s - 1), r: -0.05, terminal: false };
  if (a === 1) {
    const ns = s + 1;
    return ns === GOAL
      ? { ns, r: 0.95, terminal: true }
      : { ns, r: -0.05, terminal: false };
  }
  const ns = s + 2;
  if (ns > GOAL) return { ns: CLIFF, r: -1.35, terminal: true };
  if (ns === GOAL) return { ns, r: 0.65, terminal: true };
  return { ns, r: -0.35, terminal: false };
}

export function optimalQ() {
  const Q = Array.from({ length: N_STATES }, () => [0, 0, 0]);
  for (let it = 0; it < 500; it += 1) {
    for (let s = 0; s < N_STATES; s += 1) {
      for (let a = 0; a < 3; a += 1) {
        const { ns, r, terminal } = stepMdp(s, a);
        Q[s][a] = r + (terminal ? 0 : GAMMA * Math.max(...Q[ns]));
      }
    }
  }
  const policy = Q.map((row) => row.indexOf(Math.max(...row)));
  return { Q, policy, startValue: Math.max(...Q[0]) };
}

export function evaluatePolicy(policy) {
  const V = new Array(N_STATES).fill(0);
  for (let it = 0; it < 1000; it += 1) {
    for (let s = 0; s < N_STATES; s += 1) {
      const { ns, r, terminal } = stepMdp(s, policy[s]);
      V[s] = r + (terminal ? 0 : GAMMA * V[ns]);
    }
  }
  return V[0];
}

export function evaluateStochastic(advanceProb) {
  const V = new Array(N_STATES).fill(0);
  for (let it = 0; it < 1000; it += 1) {
    for (let s = 0; s < N_STATES; s += 1) {
      let v = 0;
      for (const [a, p] of [[1, advanceProb], [0, 1 - advanceProb]]) {
        const { ns, r, terminal } = stepMdp(s, a);
        v += p * (r + (terminal ? 0 : GAMMA * V[ns]));
      }
      V[s] = v;
    }
  }
  return V[0];
}

function mulberry(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export const QUALITIES = { expert: 0.95, medium: 0.7, random: 0.5 };

export function generateDataset({ episodes = 200, seed = 7, quality = 'medium', stitch = false } = {}) {
  const rng = mulberry(seed);
  const data = [];
  let trajectoriesToGoal = 0;
  for (let ep = 0; ep < episodes; ep += 1) {
    // Stitch dataset: half the trajectories start at 0 but are turned back
    // at state 3, half start at 4. No single trajectory goes 0 -> goal,
    // yet the transitions needed to stitch the two halves are present.
    let s = stitch && ep >= episodes / 2 ? 4 : 0;
    const start = s;
    for (let t = 0; t < 50; t += 1) {
      const p = stitch ? (ep < episodes / 2 ? 0.8 : 0.9) : QUALITIES[quality];
      let a = rng() < p ? 1 : 0;
      if (stitch && ep < episodes / 2 && s >= 3 && a === 1) a = 0;
      const { ns, r, terminal } = stepMdp(s, a);
      data.push({ s, a, r, ns, terminal });
      s = ns;
      if (terminal) {
        if (ns === GOAL && start === 0) trajectoriesToGoal += 1;
        break;
      }
    }
  }
  return { data, trajectoriesToGoal };
}

export function actionCounts(data) {
  const counts = Array.from({ length: N_STATES }, () => [0, 0, 0]);
  for (const d of data) counts[d.s][d.a] += 1;
  return counts;
}

export function bcPolicy(data) {
  const counts = actionCounts(data);
  return counts.map((row) => {
    const best = Math.max(...row);
    return best === 0 ? 1 : row.indexOf(best);
  });
}

export function features(s, a) {
  return [1, s / 6, DELTA[a] / 2, a === 2 ? 1 : 0];
}
const dot = (w, x) => w.reduce((sum, wi, i) => sum + wi * x[i], 0);
export const qValue = (w, s, a) => dot(w, features(s, a));

// Fitted Q iteration with linear Q. alpha > 0 adds the CQL-style penalty;
// constrained restricts bootstrap and policy argmax to in-data actions.
export function fitOffline(data, { alpha = 0, constrained = false, iterations = 25 } = {}) {
  const counts = actionCounts(data);
  const support = counts.map((row) => [0, 1, 2].filter((a) => row[a] > 0));
  let w = [0, 0, 0, 0];
  const history = [];
  const optimal = optimalQ();
  for (let it = 0; it < iterations; it += 1) {
    // Aggregate identical (s,a) targets: exact same mean regression loss.
    const agg = new Map();
    for (const d of data) {
      const cand = constrained && d.ns < N_STATES && support[d.ns].length
        ? support[d.ns]
        : [0, 1, 2];
      const y = d.r + (d.terminal
        ? 0
        : GAMMA * Math.max(...cand.map((a) => qValue(w, d.ns, a))));
      const key = d.s * 3 + d.a;
      const entry = agg.get(key) || { s: d.s, a: d.a, sum: 0, n: 0 };
      entry.sum += y;
      entry.n += 1;
      agg.set(key, entry);
    }
    const pairs = [...agg.values()].map((e) => ({ ...e, y: e.sum / e.n }));
    for (let step = 0; step < 300; step += 1) {
      const grad = [0, 0, 0, 0];
      for (const pair of pairs) {
        const x = features(pair.s, pair.a);
        const err = dot(w, x) - pair.y;
        for (let i = 0; i < 4; i += 1) grad[i] += (2 * err * x[i] * pair.n) / data.length;
      }
      if (alpha > 0) {
        const states = [];
        for (let s = 0; s < N_STATES; s += 1) if (support[s].length) states.push(s);
        for (const s of states) {
          const qs = [0, 1, 2].map((a) => qValue(w, s, a));
          const m = Math.max(...qs);
          const ex = qs.map((q) => Math.exp(q - m));
          const z = ex.reduce((sum, e) => sum + e, 0);
          const total = counts[s].reduce((sum, c) => sum + c, 0);
          for (let a = 0; a < 3; a += 1) {
            const coef = (alpha * (ex[a] / z - counts[s][a] / total)) / states.length;
            const x = features(s, a);
            for (let i = 0; i < 4; i += 1) grad[i] += coef * x[i];
          }
        }
      }
      for (let i = 0; i < 4; i += 1) grad[i] += 0.001 * w[i];
      w = w.map((wi, i) => wi - 0.5 * grad[i]);
    }
    history.push({
      iteration: it + 1,
      leapQ6: qValue(w, 6, 2),
      inflation: Math.max(
        ...Array.from({ length: N_STATES }, (_, s) =>
          [0, 1, 2].map((a) => qValue(w, s, a) - optimal.Q[s][a])).flat(),
      ),
    });
  }
  const Q = Array.from({ length: N_STATES }, (_, s) => [0, 1, 2].map((a) => qValue(w, s, a)));
  const policy = Q.map((row, s) => {
    const cand = constrained && support[s].length ? support[s] : [0, 1, 2];
    return cand.reduce((best, a) => (row[a] > row[best] ? a : best), cand[0]);
  });
  const inflation = Math.max(
    ...Q.map((row, s) => row.map((q, a) => q - optimal.Q[s][a])).flat(),
  );
  const oodChosen = policy.filter((a, s) => counts[s][a] === 0).length;
  return {
    weights: w, Q, policy, value: evaluatePolicy(policy), inflation, oodChosen, history, counts,
  };
}

function methodRow(name, policy, extra = {}) {
  return { name, policy, value: evaluatePolicy(policy), ...extra };
}

export function buildOfflineLab({ quality = 'medium', alpha = 0.05, episodes = 200, seed = 7 } = {}) {
  const optimal = optimalQ();
  const { data } = generateDataset({ episodes, seed, quality });
  const counts = actionCounts(data);
  const covered = counts.flat().filter((c) => c > 0).length;
  const bc = bcPolicy(data);
  const naive = fitOffline(data);
  const cql = fitOffline(data, { alpha });
  const constrained = fitOffline(data, { constrained: true });
  const methods = [
    methodRow('Behaviour cloning', bc),
    methodRow('Naive fitted Q', naive.policy, { inflation: naive.inflation, oodChosen: naive.oodChosen }),
    methodRow(`CQL-style (alpha ${alpha})`, cql.policy, { inflation: cql.inflation, oodChosen: cql.oodChosen }),
    methodRow('Behaviour-constrained', constrained.policy, { inflation: constrained.inflation, oodChosen: constrained.oodChosen }),
  ];
  const alphaSweep = [0, 0.01, 0.05, 0.2, 1].map((a) => {
    const fit = fitOffline(data, { alpha: a });
    return { alpha: a, value: fit.value, inflation: fit.inflation, oodChosen: fit.oodChosen };
  });
  const qualitySweep = Object.keys(QUALITIES).map((q) => {
    const ds = generateDataset({ episodes, seed, quality: q }).data;
    return {
      quality: q,
      behaviourValue: evaluateStochastic(QUALITIES[q]),
      bcValue: evaluatePolicy(bcPolicy(ds)),
      naiveValue: fitOffline(ds).value,
      cqlValue: fitOffline(ds, { alpha: 0.05 }).value,
      constrainedValue: fitOffline(ds, { constrained: true }).value,
    };
  });
  const stitchDs = generateDataset({ episodes, seed: 3, stitch: true });
  const stitch = {
    trajectoriesToGoal: stitchDs.trajectoriesToGoal,
    bcValue: evaluatePolicy(bcPolicy(stitchDs.data)),
    bcPolicy: bcPolicy(stitchDs.data),
    naiveValue: fitOffline(stitchDs.data).value,
    cqlValue: fitOffline(stitchDs.data, { alpha: 0.05 }).value,
    constrainedValue: fitOffline(stitchDs.data, { constrained: true }).value,
  };
  // Coverage gap: delete every transition out of state 3.
  const gapData = data.filter((d) => d.s !== 3);
  const gap = {
    naive: fitOffline(gapData),
    cql: fitOffline(gapData, { alpha: 0.05 }),
    constrained: fitOffline(gapData, { constrained: true }),
  };
  return {
    optimal,
    dataSize: data.length,
    counts,
    coveredPairs: covered,
    totalPairs: N_STATES * 3,
    methods,
    naive,
    cql,
    constrained,
    alphaSweep,
    qualitySweep,
    stitch,
    gap: {
      naiveValue: gap.naive.value, naivePolicy: gap.naive.policy,
      cqlValue: gap.cql.value, cqlPolicy: gap.cql.policy,
      constrainedValue: gap.constrained.value, constrainedPolicy: gap.constrained.policy,
    },
  };
}
