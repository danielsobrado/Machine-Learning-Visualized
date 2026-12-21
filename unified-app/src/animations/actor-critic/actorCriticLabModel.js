// Exact toy MDP for actor-critic estimator accounting.
// States {0,1}, horizon 5, gamma 0.9. Action a moves to state a.
// Mean rewards R[s][a]; reward noise is +/-1 with equal probability.
// Policy: pi(a=1|s) = sigmoid(theta + C[s]), one shared theta.
// Everything below is enumerated exactly over all 2^(2H) trajectories
// (actions x noise signs), so bias/variance are exact, not sampled.

export const AC_HORIZON = 5;
export const AC_GAMMA = 0.9;
export const AC_REWARDS = [[0.5, 0.2], [0.0, 1.0]];
export const AC_OFFSETS = [-0.5, 0.5];
const NOISE = 1;

const sigmoid = (x) => 1 / (1 + Math.exp(-x));

export function exactMdp(theta = 0) {
  if (!Number.isFinite(theta)) throw new TypeError('theta must be finite');
  const p = AC_OFFSETS.map((c) => sigmoid(theta + c));
  const Vs = [];
  const Qs = [];
  let vNext = [0, 0];
  for (let t = AC_HORIZON - 1; t >= 0; t -= 1) {
    const Q = [0, 1].map((s) => [0, 1].map((a) => AC_REWARDS[s][a] + AC_GAMMA * vNext[a]));
    const V = [0, 1].map((s) => (1 - p[s]) * Q[s][0] + p[s] * Q[s][1]);
    Vs[t] = V;
    Qs[t] = Q;
    vNext = V;
  }
  let dist = [1, 0];
  let grad = 0;
  for (let t = 0; t < AC_HORIZON; t += 1) {
    for (let s = 0; s < 2; s += 1) {
      for (let a = 0; a < 2; a += 1) {
        const pa = a ? p[s] : 1 - p[s];
        grad += dist[s] * pa * (a - p[s]) * (Qs[t][s][a] - Vs[t][s]) * AC_GAMMA ** t;
      }
    }
    const nd = [0, 0];
    for (let s = 0; s < 2; s += 1) {
      nd[0] += dist[s] * (1 - p[s]);
      nd[1] += dist[s] * p[s];
    }
    dist = nd;
  }
  return { p, Vs, Qs, J: Vs[0][0], grad };
}

const ESTIMATORS = ['reinforce', 'baseline', 'td', 'lambdaReturn', 'qCritic', 'offPolicyRaw', 'offPolicyIS'];

// criticError: Vhat_t(s) = V_t(s) + err for s=0, V_t(s) - err for s=1.
// criticMode 'alias': Vhat_t(0) = Vhat_t(1) = mean of the two true values.
// Q-critic error is action-dependent: Qhat = Q + err*(+1 for a=1, -1 for a=0).
export function estimatorMoments({ theta = 0, criticError = 0, lambda = 0, behaviorShift = 0, criticMode = 'pattern' } = {}) {
  const { p, Vs, Qs, J, grad } = exactMdp(theta);
  const Vhat = Vs.map((V) => (criticMode === 'alias'
    ? [(V[0] + V[1]) / 2, (V[0] + V[1]) / 2]
    : [V[0] + criticError, V[1] - criticError]));
  const Qhat = Qs.map((Q) => Q.map((row) => row.map((q, a) => q + criticError * (a ? 1 : -1))));
  const mu = AC_OFFSETS.map((c) => sigmoid(theta + c + behaviorShift));
  const acc = {};
  ESTIMATORS.forEach((n) => { acc[n] = { m: 0, m2: 0 }; });
  let tdMse = 0;

  const total = 1 << (2 * AC_HORIZON);
  for (let mask = 0; mask < total; mask += 1) {
    let s = 0;
    let prob = 1;
    let probMu = 1;
    const traj = [];
    for (let t = 0; t < AC_HORIZON; t += 1) {
      const a = (mask >> t) & 1;
      const nz = ((mask >> (AC_HORIZON + t)) & 1) ? NOISE : -NOISE;
      prob *= (a ? p[s] : 1 - p[s]) * 0.5;
      probMu *= (a ? mu[s] : 1 - mu[s]) * 0.5;
      traj.push({ s, a, r: AC_REWARDS[s][a] + nz, score: a - p[s] });
      s = a;
    }
    const Gt = [];
    let g = 0;
    for (let t = AC_HORIZON - 1; t >= 0; t -= 1) { g = traj[t].r + AC_GAMMA * g; Gt[t] = g; }
    const deltas = traj.map(({ s: st, a, r }, t) => r + AC_GAMMA * (t + 1 < AC_HORIZON ? Vhat[t + 1][a] : 0) - Vhat[t][st]);
    deltas.forEach((d) => { tdMse += (prob * d * d) / AC_HORIZON; });

    const est = { reinforce: 0, baseline: 0, td: 0, lambdaReturn: 0, qCritic: 0 };
    for (let t = 0; t < AC_HORIZON; t += 1) {
      const { s: st, a, score } = traj[t];
      let aLambda = 0;
      for (let k = t; k < AC_HORIZON; k += 1) aLambda += (AC_GAMMA * lambda) ** (k - t) * deltas[k];
      const w = AC_GAMMA ** t;
      est.reinforce += w * score * Gt[t];
      est.baseline += w * score * (Gt[t] - Vhat[t][st]);
      est.td += w * score * deltas[t];
      est.lambdaReturn += w * score * aLambda;
      est.qCritic += w * score * Qhat[t][st][a];
    }
    let ratio = 1;
    traj.forEach(({ s: st, a }) => { ratio *= (a ? p[st] : 1 - p[st]) / (a ? mu[st] : 1 - mu[st]); });
    est.offPolicyRaw = est.baseline;
    est.offPolicyIS = ratio * est.baseline;

    for (const n of ESTIMATORS) {
      const wgt = n.startsWith('offPolicy') ? probMu : prob;
      acc[n].m += wgt * est[n];
      acc[n].m2 += wgt * est[n] * est[n];
    }
  }

  const rows = {};
  for (const n of ESTIMATORS) {
    const { m, m2 } = acc[n];
    const variance = Math.max(0, m2 - m * m);
    rows[n] = { mean: m, bias: m - grad, sd: Math.sqrt(variance), mse: variance + (m - grad) ** 2 };
  }
  return { J, grad, tdMse, rows };
}

// The critic error that minimises E[delta^2] is not zero: delta correlates
// with the error pattern through the next state. Lower TD error, biased actor.
export function tdMseOptimalError(theta = 0) {
  let best = null;
  for (let err = -1; err <= 1.0001; err += 0.01) {
    const { tdMse, rows } = estimatorMoments({ theta, criticError: err });
    if (!best || tdMse < best.tdMse) best = { err, tdMse, tdBias: rows.td.bias };
  }
  const atZero = estimatorMoments({ theta, criticError: 0 });
  return { ...best, tdMseAtZero: atZero.tdMse };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Seeded training on the same MDP. Critic is time-indexed tabular V[t][s]
// (exactly representable), except 'alias' which forces one shared value.
// Exact J(theta) is reported, so final return is measured, not sampled.
export function trainActorCritic({ method = 'td', alpha = 0.05, beta = 0.05, entropy = 0, episodes = 150, seeds = 40 } = {}) {
  if (!['reinforce', 'td', 'alias'].includes(method)) throw new RangeError(`unknown method ${method}`);
  let sumJ = 0;
  let sumTheta = 0;
  for (let seed = 1; seed <= seeds; seed += 1) {
    const rnd = mulberry32(seed * 7919);
    let theta = 0;
    const V = Array.from({ length: AC_HORIZON }, () => [0, 0]);
    let vAlias = 0;
    for (let ep = 0; ep < episodes; ep += 1) {
      let s = 0;
      const traj = [];
      for (let t = 0; t < AC_HORIZON; t += 1) {
        const p = sigmoid(theta + AC_OFFSETS[s]);
        const a = rnd() < p ? 1 : 0;
        const r = AC_REWARDS[s][a] + (rnd() < 0.5 ? NOISE : -NOISE);
        traj.push({ s, a, r, p });
        s = a;
      }
      if (method === 'reinforce') {
        let g = 0;
        const Gs = [];
        for (let t = AC_HORIZON - 1; t >= 0; t -= 1) { g = traj[t].r + AC_GAMMA * g; Gs[t] = g; }
        traj.forEach(({ s: st, a, p }, t) => {
          theta += alpha * AC_GAMMA ** t * (a - p) * (Gs[t] - V[t][st]);
          V[t][st] += beta * (Gs[t] - V[t][st]);
        });
      } else {
        traj.forEach(({ s: st, a, r, p }, t) => {
          const vS = method === 'alias' ? vAlias : V[t][st];
          const vN = t + 1 < AC_HORIZON ? (method === 'alias' ? vAlias : V[t + 1][a]) : 0;
          const delta = r + AC_GAMMA * vN - vS;
          const entropyGrad = -Math.log(p / (1 - p)) * p * (1 - p);
          theta += alpha * AC_GAMMA ** t * delta * (a - p) + alpha * entropy * entropyGrad;
          if (method === 'alias') vAlias += beta * delta;
          else V[t][st] += beta * delta;
        });
      }
    }
    sumJ += exactMdp(theta).J;
    sumTheta += theta;
  }
  return { method, meanJ: sumJ / seeds, meanTheta: sumTheta / seeds };
}
