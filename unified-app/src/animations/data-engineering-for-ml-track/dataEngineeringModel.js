/*
 * Seeded event-stream toy for ML data engineering.
 *
 * Each entity has a latent risk theta. Events arrive every 4 hours with
 * value = theta + noise, so a windowed mean of recent events is a real
 * feature for the label y = 1{theta + label noise > 0.25}. Events in
 * the 24h after a prediction time already reflect the outcome (the
 * account is frozen, the refund is issued): their value is shifted by
 * the label. That shift is planted, and the page says so.
 *
 * Every join mode below runs on the identical stream and identical
 * prediction rows; only the timestamp rule changes. AUC is exact
 * Mann-Whitney over the rows, missing features imputed with 0 (the
 * prior mean), coverage reported beside it.
 */

export function createRandom(seed = 7) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  let u = 0;
  while (u === 0) u = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

export const WINDOW_HOURS = 24;
export const PREDICTION_TIMES = [96, 144, 192];

export function generateStream({
  seed = 7,
  entities = 72,
  lateShare = 0.35,
  dupShare = 0.15,
  driftShare = 0.1,
  correctionShare = 0.08,
} = {}) {
  for (const [name, value] of Object.entries({ lateShare, dupShare, driftShare, correctionShare })) {
    if (!(value >= 0 && value <= 1)) throw new RangeError(`${name} must be in [0, 1]`);
  }
  const random = createRandom(seed);
  const theta = Array.from({ length: entities }, () => gaussian(random));
  // Latent state drifts as a random walk, so stale features decay.
  const state = theta.map((start) => {
    const path = new Map();
    let current = start;
    for (let time = 0; time <= 240; time += 1) {
      if (time > 0 && time % 4 === 0) current += 0.22 * gaussian(random);
      path.set(time, current);
    }
    return path;
  });
  const rows = [];
  for (let e = 0; e < entities; e += 1) {
    for (const t of PREDICTION_TIMES) {
      rows.push({ entity: e, t, y: state[e].get(t) + 1.4 * gaussian(random) > 0.25 ? 1 : 0 });
    }
  }
  const outcomeShift = new Map();
  for (const row of rows) outcomeShift.set(`${row.entity}:${row.t}`, 1.6 * (2 * row.y - 1));

  const events = [];
  let id = 0;
  for (let e = 0; e < entities; e += 1) {
    for (let eventTime = e % 4; eventTime <= 240; eventTime += 4) {
      let value = state[e].get(eventTime) + 1.2 * gaussian(random);
      for (const t of PREDICTION_TIMES) {
        if (eventTime > t && eventTime <= t + WINDOW_HOURS) {
          value += outcomeShift.get(`${e}:${t}`);
        }
      }
      const late = random() < lateShare;
      const delay = late ? -20 * Math.log(1 - random()) : random();
      const drifted = random() < driftShare;
      const corrected = random() < correctionShare;
      const event = {
        id: id++,
        entity: e,
        eventTime,
        availableAt: eventTime + delay,
        value: drifted ? value * 100 : value,
        schemaVersion: drifted ? 2 : 1,
        correctedValue: corrected ? state[e].get(eventTime) + 0.3 * gaussian(random) : null,
        correctionAvailableAt: corrected ? eventTime + delay + 48 : null,
        duplicate: false,
      };
      events.push(event);
      if (random() < dupShare) {
        events.push({ ...event, availableAt: event.availableAt + 2 * random(), duplicate: true });
      }
    }
  }
  events.sort((a, b) => a.availableAt - b.availableAt || a.id - b.id);
  return { theta, rows, events };
}

function pipelineValue(event, contract, knowledgeTime) {
  let value = event.value;
  if (event.schemaVersion === 2) {
    if (contract === 'versioned') value /= 100;
    else if (contract === 'range') return null;
  }
  if (event.correctedValue !== null && event.correctionAvailableAt <= knowledgeTime) {
    value = event.correctedValue;
  }
  return value;
}

export function joinFeatures(stream, {
  mode = 'pit',
  dedup = true,
  contract = 'versioned',
  allowedLateness = 0,
  serveLag = 0,
  knowledgeTime = null,
} = {}) {
  const { rows, events } = stream;
  const seen = new Set();
  const usable = [];
  for (const event of events) {
    if (dedup) {
      if (seen.has(event.id)) continue;
      seen.add(event.id);
    }
    usable.push(event);
  }
  return rows.map((row) => {
    const end = mode === 'future' ? row.t + WINDOW_HOURS : row.t - serveLag;
    const start = end - WINDOW_HOURS;
    const cutoff = mode === 'pit' ? row.t - serveLag + allowedLateness : Infinity;
    const known = typeof knowledgeTime === 'function' ? knowledgeTime(row)
      : knowledgeTime ?? (mode === 'pit' ? row.t : Infinity);
    let sum = 0;
    let n = 0;
    let latest = null;
    let leaked = 0;
    for (const event of usable) {
      if (event.entity !== row.entity) continue;
      if (event.eventTime <= start || event.eventTime > end) continue;
      if (event.availableAt > cutoff) continue;
      const value = pipelineValue(event, contract, known);
      if (value === null) continue;
      sum += value;
      n += 1;
      if (event.availableAt > row.t) leaked += 1;
      if (latest === null || event.eventTime > latest) latest = event.eventTime;
    }
    return {
      ...row,
      feature: n === 0 ? null : sum / n,
      n,
      leakedEvents: leaked,
      age: latest === null ? null : row.t - latest,
    };
  });
}

export function auc(scores, labels) {
  const pos = scores.filter((_, i) => labels[i] === 1);
  const neg = scores.filter((_, i) => labels[i] === 0);
  if (pos.length === 0 || neg.length === 0) return null;
  let wins = 0;
  for (const p of pos) {
    for (const q of neg) wins += p > q ? 1 : p === q ? 0.5 : 0;
  }
  return wins / (pos.length * neg.length);
}

const sigmoid = (x) => 1 / (1 + Math.exp(-x));

export function scoreRows(joined) {
  const scores = joined.map((row) => row.feature ?? 0);
  const labels = joined.map((row) => row.y);
  const covered = joined.filter((row) => row.feature !== null);
  return {
    auc: auc(scores, labels),
    accuracy: scores.filter((s, i) => (s > 0.25 ? 1 : 0) === labels[i]).length / scores.length,
    brier: scores.reduce((sum, s, i) => sum + (sigmoid(s) - labels[i]) ** 2, 0) / scores.length,
    coverage: covered.length / joined.length,
    meanAge: covered.length === 0 ? null
      : covered.reduce((sum, row) => sum + row.age, 0) / covered.length,
    leakedRows: joined.filter((row) => row.leakedEvents > 0).length / joined.length,
  };
}

export function latenessSweep(stream, latenessValues = [0, 2, 6, 12, 24, 72, Infinity]) {
  const truth = joinFeatures(stream, { mode: 'hindsight', knowledgeTime: -Infinity });
  return latenessValues.map((allowedLateness) => {
    const joined = joinFeatures(stream, { mode: 'pit', allowedLateness, knowledgeTime: -Infinity });
    const mae = joined.reduce((sum, row, i) => (
      sum + Math.abs((row.feature ?? 0) - (truth[i].feature ?? 0))
    ), 0) / joined.length;
    const included = joined.reduce((sum, row) => sum + row.n, 0);
    const total = truth.reduce((sum, row) => sum + row.n, 0);
    return {
      allowedLateness,
      completeness: included / total,
      mae,
      ...scoreRows(joined),
    };
  });
}

export function replayCounts(stream) {
  const window = stream.events.filter((e) => e.eventTime > 72 && e.eventTime <= 96);
  const upsert = new Set(window.map((e) => e.id)).size;
  return {
    appendOnce: window.length,
    appendTwice: window.length * 2,
    upsertOnce: upsert,
    upsertTwice: upsert,
  };
}

export function scalerSkew(joined) {
  const features = joined.map((row) => row.feature ?? 0);
  const mean = features.reduce((a, b) => a + b, 0) / features.length;
  const sd = Math.sqrt(features.reduce((a, b) => a + (b - mean) ** 2, 0) / features.length);
  const variants = {
    same: { mean, sd },
    stale: { mean: mean + 0.9, sd: sd * 1.4 },
    batch: { mean: mean + 0.35, sd: sd * 0.8 },
  };
  return Object.fromEntries(Object.entries(variants).map(([name, stats]) => {
    const scores = features.map((f) => (f - stats.mean) / stats.sd);
    const labels = joined.map((row) => row.y);
    const trainScores = features.map((f) => (f - mean) / sd);
    return [name, {
      auc: auc(scores, labels),
      accuracy: scores.filter((s, i) => (s > 0 ? 1 : 0) === labels[i]).length / scores.length,
      brier: scores.reduce((sum, s, i) => sum + (sigmoid(1.2 * s) - labels[i]) ** 2, 0) / scores.length,
      scoreMae: scores.reduce((sum, s, i) => sum + Math.abs(s - trainScores[i]), 0) / scores.length,
    }];
  }));
}

export function buildLab(scenario = {}) {
  const stream = generateStream(scenario);
  const pit = joinFeatures(stream, { mode: 'pit' });
  const hindsight = joinFeatures(stream, { mode: 'hindsight' });
  const future = joinFeatures(stream, { mode: 'future' });
  const noDedup = joinFeatures(stream, { mode: 'pit', dedup: false });
  const changed = pit.filter((row, i) => Math.abs((row.feature ?? 0) - (hindsight[i].feature ?? 0)) > 1e-9).length;
  return {
    stream,
    joins: {
      pit: scoreRows(pit),
      hindsight: scoreRows(hindsight),
      future: scoreRows(future),
      noDedup: scoreRows(noDedup),
      driftIgnored: scoreRows(joinFeatures(stream, { mode: 'pit', contract: 'ignore' })),
      driftRange: scoreRows(joinFeatures(stream, { mode: 'pit', contract: 'range' })),
    },
    changedShare: changed / pit.length,
    featureMaeNoDedup: pit.reduce((sum, row, i) => (
      sum + Math.abs((row.feature ?? 0) - (noDedup[i].feature ?? 0))
    ), 0) / pit.length,
    lateness: latenessSweep(stream),
    freshness: [0, 6, 24, 48, 96].map((serveLag) => ({
      serveLag,
      ...scoreRows(joinFeatures(stream, { mode: 'pit', serveLag })),
    })),
    backfill: [0, 24, 72, Infinity].map((knowledgeLag) => {
      const joined = joinFeatures(stream, {
        mode: 'hindsight',
        knowledgeTime: knowledgeLag === Infinity ? Infinity : (row) => row.t + knowledgeLag,
      });
      const diff = joined.filter((row, i) => Math.abs((row.feature ?? 0) - (pit[i].feature ?? 0)) > 1e-9).length;
      return { knowledgeLag, changedShare: diff / joined.length, ...scoreRows(joined) };
    }),
    replay: replayCounts(stream),
    skew: scalerSkew(pit),
  };
}

export function planEventTimeline({ seed = 7, lateShare = 0.35, lanes = 10 } = {}) {
  const stream = generateStream({ seed, lateShare });
  const t = 144;
  const lab = buildLab({ seed, lateShare });
  const events = stream.events
    .filter((e) => e.entity < lanes && e.eventTime > t - 48 && e.eventTime <= t + 24)
    .map((e) => ({
      entity: e.entity,
      eventTime: e.eventTime,
      availableAt: e.availableAt,
      duplicate: e.duplicate,
      inWindow: e.eventTime > t - WINDOW_HOURS && e.eventTime <= t,
      future: e.eventTime > t,
      leaked: e.eventTime > t - WINDOW_HOURS && e.eventTime <= t && e.availableAt > t,
    }));
  return {
    t,
    lanes,
    events,
    pitAuc: lab.joins.pit.auc,
    hindsightAuc: lab.joins.hindsight.auc,
    futureAuc: lab.joins.future.auc,
    changedShare: lab.changedShare,
  };
}
