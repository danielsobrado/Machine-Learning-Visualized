// Federated learning on planted quadratic clients with exact ground truth.
//
// Each of 20 clients owns F_i(w) = 0.5 * h_i * ||w - c_i||^2 in 2-D, with a
// planted local optimum c_i, curvature h_i and sample count n_i. The global
// objective is the sample-weighted mean, so its optimum is known exactly:
// w* = sum_i p_i h_i c_i / sum_i p_i h_i with p_i = n_i / N. Heterogeneity
// scales how far the c_i sit from the origin; at zero every client agrees
// (IID) and drift is identically zero. FedAvg rounds run E local gradient
// steps per participating client, then aggregate updates by sample-weighted
// mean, uniform mean, coordinate median or trimmed mean. Optional extras:
// partial participation (seeded subset each round), DP-style clipping plus
// Gaussian noise on the aggregate, and one Byzantine client sending a
// sign-flipped, scaled update. Everything is seeded; no Math.random.
//
// Toy limits, disclosed on the page: 2-D quadratics stand in for local
// losses (a logistic loss would curve differently per direction), full-batch
// local steps, no compression, no secure aggregation, and the epsilon figure
// is a simplified single-round Gaussian-mechanism illustration, NOT a formal
// differential-privacy guarantee: composition over rounds, subsampling
// amplification and the weighted-mean sensitivity are not accounted.

export const N_CLIENTS = 20;
export const START = [-2.2, -1.6];
export const ETA = 0.3;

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

function gaussian(rng) {
  let u = 0;
  let v = 0;
  while (!u) u = rng();
  while (!v) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Planted clients. Curvature varies 0.5..1.9 and correlates with the centre
// offset, which is what lets many local epochs tilt the fixed point: clients
// with larger h finish their local journey sooner and pull harder.
export function makeClients({ heterogeneity = 1 } = {}) {
  const clients = [];
  for (let i = 0; i < N_CLIENTS; i += 1) {
    const angle = (2 * Math.PI * i) / N_CLIENTS;
    const h = 0.5 + (i % 5) * 0.35;
    const radius = heterogeneity * (1.2 + 0.5 * Math.sin(3 * angle));
    clients.push({
      centre: [
        radius * Math.cos(angle) + 0.4 * heterogeneity * (h - 1.2),
        radius * Math.sin(angle),
      ],
      curvature: h,
      samples: 50 + ((i * 37) % 200),
    });
  }
  return clients;
}

export function globalOptimum(clients) {
  const total = clients.reduce((s, c) => s + c.samples, 0);
  let sw = 0;
  let x = 0;
  let y = 0;
  for (const c of clients) {
    const p = (c.samples / total) * c.curvature;
    sw += p;
    x += p * c.centre[0];
    y += p * c.centre[1];
  }
  return [x / sw, y / sw];
}

export function globalLoss(clients, w) {
  const total = clients.reduce((s, c) => s + c.samples, 0);
  let loss = 0;
  for (const c of clients) {
    loss += (c.samples / total) * 0.5 * c.curvature
      * ((w[0] - c.centre[0]) ** 2 + (w[1] - c.centre[1]) ** 2);
  }
  return loss;
}

export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// E full-batch gradient steps on one quadratic, in closed form per step:
// w <- c + (1 - eta*h)^E (w - c). Written as a loop so the code labs and
// the page describe the same iteration a real client would run.
export function localTrain(client, w, epochs, eta = ETA) {
  let x = w[0];
  let y = w[1];
  for (let e = 0; e < epochs; e += 1) {
    x -= eta * client.curvature * (x - client.centre[0]);
    y -= eta * client.curvature * (y - client.centre[1]);
  }
  return [x, y];
}

// Aggregate client updates (deltas from the broadcast model).
// method: 'mean' (weights honoured), 'median', 'trimmed' (drop the top and
// bottom 20% per coordinate, then plain mean of what survives).
export function aggregateUpdates(updates, weights, method = 'mean') {
  if (method === 'median' || method === 'trimmed') {
    return [0, 1].map((d) => {
      const values = updates.map((u) => u[d]).sort((a, b) => a - b);
      if (method === 'median') return values[Math.floor(values.length / 2)];
      const trim = Math.floor(values.length * 0.2);
      const kept = values.slice(trim, values.length - trim);
      return kept.reduce((s, v) => s + v, 0) / kept.length;
    });
  }
  const sw = weights.reduce((s, v) => s + v, 0);
  return [0, 1].map((d) => updates.reduce((s, u, j) => s + (weights[j] / sw) * u[d], 0));
}

export function clipUpdate(update, clip) {
  const norm = Math.hypot(update[0], update[1]);
  if (norm <= clip) return [...update];
  const scale = clip / norm;
  return [update[0] * scale, update[1] * scale];
}

// Simplified single-round Gaussian-mechanism epsilon illustration.
// Sensitivity of the mean of clipped updates to one client is about
// 2*clip/participants; noise std is noiseMultiplier*clip/participants.
// This ignores composition over rounds and subsampling amplification, so it
// must never be quoted as a formal DP guarantee for the whole training run.
export function illustrativeEpsilon({ clip, noiseMultiplier, participants, delta = 1e-5 }) {
  if (!noiseMultiplier) return Infinity;
  const sensitivity = (2 * clip) / participants;
  const sigma = (noiseMultiplier * clip) / participants;
  return (Math.sqrt(2 * Math.log(1.25 / delta)) * sensitivity) / sigma;
}

export function runFedAvg(clients, {
  epochs = 5,
  rounds = 60,
  eta = ETA,
  weighting = 'sample',
  participation = 1,
  seed = 11,
  dpClip = 0,
  dpNoiseMultiplier = 0,
  byzantineScale = 0,
  aggregation = 'mean',
  start = START,
} = {}) {
  const rng = mulberry(seed);
  const optimum = globalOptimum(clients);
  let w = [...start];
  const history = [];
  let drift = 0;
  for (let round = 1; round <= rounds; round += 1) {
    let indices = clients.map((_, i) => i);
    if (participation < 1) {
      const m = Math.max(1, Math.round(participation * clients.length));
      // Seeded shuffle, take m: partial participation without replacement.
      for (let i = indices.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
      }
      indices = indices.slice(0, m);
    }
    const locals = indices.map((i) => ({
      index: i,
      w: localTrain(clients[i], w, epochs, eta),
    }));
    drift = locals.reduce((s, l) => s + distance(l.w, w), 0) / locals.length;
    let updates = locals.map((l) => [l.w[0] - w[0], l.w[1] - w[1]]);
    if (byzantineScale > 0) {
      // One Byzantine client: sign-flipped honest update plus a fixed
      // offset, both scaled. Damage to a mean grows with the scale;
      // median/trimmed damage is bounded by construction.
      const honest = updates[0];
      updates[0] = [
        -byzantineScale * honest[0] - byzantineScale * 0.5,
        -byzantineScale * honest[1] + byzantineScale * 0.3,
      ];
    }
    if (dpClip > 0) updates = updates.map((u) => clipUpdate(u, dpClip));
    const weights = locals.map((l) => (weighting === 'sample' ? clients[l.index].samples : 1));
    const step = aggregateUpdates(updates, weights, aggregation);
    w = [w[0] + step[0], w[1] + step[1]];
    if (dpNoiseMultiplier > 0 && dpClip > 0) {
      const sigma = (dpNoiseMultiplier * dpClip) / locals.length;
      w = [w[0] + gaussian(rng) * sigma, w[1] + gaussian(rng) * sigma];
    }
    history.push({
      round,
      w: [...w],
      locals: locals.map((l) => ({ index: l.index, w: [...l.w] })),
      dist: distance(w, optimum),
      loss: globalLoss(clients, w),
      drift,
    });
  }
  const tail = history.slice(-20);
  return {
    w,
    history,
    optimum,
    finalDist: history.length ? history[history.length - 1].dist : distance(w, optimum),
    meanTailDist: tail.reduce((s, h) => s + h.dist, 0) / Math.max(1, tail.length),
    drift,
    finalLoss: globalLoss(clients, w),
  };
}

const summarise = (run) => ({
  finalDist: run.finalDist,
  meanTailDist: run.meanTailDist,
  drift: run.drift,
  finalLoss: run.finalLoss,
  distAtRound5: run.history[4] ? run.history[4].dist : run.finalDist,
});

// Everything the page shows, computed from the same seeded clients so the
// comparisons are paired: only the named knob changes between rows.
export function buildFederatedLab({ heterogeneity = 1, epochs = 5, seed = 11 } = {}) {
  const clients = makeClients({ heterogeneity });
  const iidClients = makeClients({ heterogeneity: 0 });
  const optimum = globalOptimum(clients);
  const main = runFedAvg(clients, { epochs, rounds: 60, seed });

  const epochSweep = [1, 2, 5, 10, 20].map((e) => ({
    epochs: e,
    ...summarise(runFedAvg(clients, { epochs: e, rounds: 60, seed })),
  }));
  const iidSweep = [1, 5, 20].map((e) => ({
    epochs: e,
    ...summarise(runFedAvg(iidClients, { epochs: e, rounds: 10, seed })),
  }));
  const weighting = ['sample', 'uniform'].map((mode) => ({
    mode,
    atOneEpoch: summarise(runFedAvg(clients, { epochs: 1, rounds: 80, weighting: mode, seed })),
    atFiveEpochs: summarise(runFedAvg(clients, { epochs: 5, rounds: 80, weighting: mode, seed })),
  }));
  const participationSweep = [1, 0.5, 0.25].map((p) => ({
    participation: p,
    ...summarise(runFedAvg(clients, { epochs: 2, rounds: 40, participation: p, seed })),
  }));
  const dpSweep = [0.1, 0.25, 0.5, 1, 2].map((clip) => ({
    clip,
    sigma: (2 * clip) / N_CLIENTS,
    epsilon: illustrativeEpsilon({ clip, noiseMultiplier: 2, participants: N_CLIENTS }),
    ...summarise(runFedAvg(clients, {
      epochs: 5, rounds: 80, dpClip: clip, dpNoiseMultiplier: 2, seed,
    })),
  }));
  const noiseSweep = [0, 0.5, 1, 2, 4].map((z) => ({
    noiseMultiplier: z,
    epsilon: illustrativeEpsilon({ clip: 0.25, noiseMultiplier: z, participants: N_CLIENTS }),
    ...summarise(runFedAvg(clients, {
      epochs: 5, rounds: 80, dpClip: 0.25, dpNoiseMultiplier: z, seed,
    })),
  }));
  const clipOnly = [0.1, 0.25, 1].map((clip) => ({
    clip,
    ...summarise(runFedAvg(clients, { epochs: 5, rounds: 80, dpClip: clip, seed })),
  }));
  const byzantineSweep = [0, 5, 15, 40].map((scale) => ({
    scale,
    mean: summarise(runFedAvg(clients, { epochs: 5, rounds: 60, byzantineScale: scale, seed })),
    median: summarise(runFedAvg(clients, {
      epochs: 5, rounds: 60, byzantineScale: scale, aggregation: 'median', seed,
    })),
    trimmed: summarise(runFedAvg(clients, {
      epochs: 5, rounds: 60, byzantineScale: scale, aggregation: 'trimmed', seed,
    })),
  }));

  return {
    clients,
    optimum,
    optimalLoss: globalLoss(clients, optimum),
    main,
    epochSweep,
    iidSweep,
    weighting,
    participationSweep,
    dpSweep,
    noiseSweep,
    clipOnly,
    byzantineSweep,
  };
}
