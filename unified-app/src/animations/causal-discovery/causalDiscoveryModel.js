// Causal discovery on planted linear-Gaussian SEMs with known ground truth.
// The PC algorithm is implemented for real: Fisher-z partial-correlation
// tests on a sample covariance from seeded generated data (or on the exact
// population covariance), skeleton search over conditioning sets of
// increasing size with separating sets recorded, v-structure orientation,
// and Meek rules 1-3 to the CPDAG. The Markov equivalence class is
// enumerated by brute force over orientations of the skeleton.
//
// Main graph: A -> B -> D <- C. Its skeleton is the path A-B-D-C with a
// v-structure at D, so B -> D and C -> D are compelled but A-B is not:
// A -> B and A <- B imply identical conditional independencies. That is
// the lesson: observational data orients less than you think.
//
// Disclosed assumptions (PC's own): linear-Gaussian relationships (so
// partial correlation is the right independence test), faithfulness
// (every independence in the data is implied by the graph), and causal
// sufficiency (no latent confounders among the observed variables). Two
// scenarios break the last two on purpose, and one adds interventional
// data, which is what finally orients A-B.

export function createRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(rand) {
  let u = 0; let v = 0;
  while (!u) u = rand();
  while (!v) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Standard normal CDF (Abramowitz-Stegun via erf approximation is avoided;
// this rational form is accurate to ~1e-7, far below any alpha used here).
export function normalCdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const poly = t * (0.319381530 + t * (-0.356563782 + t * (1.781477937
    + t * (-1.821255978 + t * 1.330274429))));
  const tail = Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI) * poly;
  return x >= 0 ? 1 - tail : tail;
}

// ---- Linear SEM machinery -------------------------------------------------
// A scenario is a list of structural equations in topological order:
// each variable is a weighted sum of earlier variables plus unit noise.
// Population covariance is exact: Sigma = (I - W)^-1 (I - W)^-T for unit
// noise, computed by forward substitution column by column.

export const SCENARIOS = Object.freeze({
  main: {
    label: 'Main graph: A -> B -> D <- C',
    nodes: ['A', 'B', 'C', 'D'],
    // weights[i] maps parent index -> coefficient for node i.
    weights: [{}, { 0: 0.8 }, {}, { 1: 0.9, 2: 0.9 }],
    trueEdges: [[0, 1], [1, 3], [2, 3]],
    latent: [],
  },
  faithfulness: {
    label: 'Faithfulness violation: direct and indirect paths cancel',
    nodes: ['A', 'B', 'C'],
    // A -> B (0.8), B -> C (0.8), A -> C direct (-0.64): cov(A, C) is
    // exactly 0.8*0.8 - 0.64 = 0 although the A -> C edge exists.
    weights: [{}, { 0: 0.8 }, { 1: 0.8, 0: -0.64 }],
    trueEdges: [[0, 1], [1, 2], [0, 2]],
    latent: [],
  },
  latent: {
    label: 'Latent confounder: X <- L -> Y -> Z, L unobserved',
    nodes: ['X', 'Y', 'Z'],
    // L is generated but not handed to PC: X = 0.9L + e, Y = 0.9L + e,
    // Z = 0.8Y + e. There is no X -> Y edge; PC cannot know that.
    weights: [{}, {}, { 1: 0.8 }],
    latentWeights: [0.9, 0.9, 0],
    trueEdges: [[1, 2]],
    latent: ['L'],
  },
});

export function populationCovariance(scenario) {
  const p = scenario.nodes.length;
  // Total-effect matrix T: T[i][j] = d(node i)/d(noise j), plus a latent
  // column when present. Covariance is T T^T over all noise sources.
  const sources = p + (scenario.latentWeights ? 1 : 0);
  const T = Array.from({ length: p }, () => new Array(sources).fill(0));
  for (let i = 0; i < p; i += 1) {
    T[i][i] = 1;
    if (scenario.latentWeights) T[i][p] = scenario.latentWeights[i];
    for (const [parent, w] of Object.entries(scenario.weights[i])) {
      const j = Number(parent);
      for (let s = 0; s < sources; s += 1) T[i][s] += w * T[j][s];
    }
  }
  const cov = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let i = 0; i < p; i += 1) {
    for (let j = 0; j < p; j += 1) {
      let sum = 0;
      for (let s = 0; s < sources; s += 1) sum += T[i][s] * T[j][s];
      cov[i][j] = sum;
    }
  }
  return cov;
}

export function generateData(scenario, n, seed) {
  const rand = createRandom(seed);
  const p = scenario.nodes.length;
  const rows = [];
  for (let r = 0; r < n; r += 1) {
    const latent = scenario.latentWeights ? gauss(rand) : 0;
    const row = new Array(p).fill(0);
    for (let i = 0; i < p; i += 1) {
      let value = gauss(rand);
      if (scenario.latentWeights) value += scenario.latentWeights[i] * latent;
      for (const [parent, w] of Object.entries(scenario.weights[i])) {
        value += w * row[Number(parent)];
      }
      row[i] = value;
    }
    rows.push(row);
  }
  return rows;
}

export function sampleCovariance(rows) {
  const n = rows.length;
  const p = rows[0].length;
  const means = new Array(p).fill(0);
  rows.forEach((row) => row.forEach((v, i) => { means[i] += v / n; }));
  const cov = Array.from({ length: p }, () => new Array(p).fill(0));
  rows.forEach((row) => {
    for (let i = 0; i < p; i += 1) {
      for (let j = 0; j < p; j += 1) {
        cov[i][j] += ((row[i] - means[i]) * (row[j] - means[j])) / (n - 1);
      }
    }
  });
  return cov;
}

// ---- Partial correlation and Fisher-z -------------------------------------

function invert(matrix) {
  const n = matrix.length;
  const aug = matrix.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) pivot = r;
    }
    [aug[col], aug[pivot]] = [aug[pivot], aug[col]];
    const d = aug[col][col];
    for (let j = 0; j < 2 * n; j += 1) aug[col][j] /= d;
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const f = aug[r][col];
      for (let j = 0; j < 2 * n; j += 1) aug[r][j] -= f * aug[col][j];
    }
  }
  return aug.map((row) => row.slice(n));
}

// Partial correlation of i and j given `given`, from a covariance matrix,
// via the precision matrix of the involved submatrix.
export function partialCorrelation(cov, i, j, given = []) {
  const idx = [i, j, ...given];
  const sub = idx.map((a) => idx.map((b) => cov[a][b]));
  const prec = invert(sub);
  const r = -prec[0][1] / Math.sqrt(prec[0][0] * prec[1][1]);
  return Math.max(-0.999999, Math.min(0.999999, r));
}

export function fisherZ(r, n, conditioningSize) {
  const z = Math.sqrt(n - conditioningSize - 3) * Math.atanh(r);
  const pValue = 2 * (1 - normalCdf(Math.abs(z)));
  return { z, pValue };
}

// ---- PC algorithm ----------------------------------------------------------
// Edge state per unordered pair: absent, undirected, or directed a->b.
// Represented as a Map keyed "i-j" (i<j) with value {from, to} for a
// directed edge or {undirected: true}.

const key = (i, j) => (i < j ? `${i}-${j}` : `${j}-${i}`);

function combinations(items, size) {
  if (size === 0) return [[]];
  const out = [];
  const walk = (start, chosen) => {
    if (chosen.length === size) { out.push([...chosen]); return; }
    for (let k = start; k < items.length; k += 1) {
      chosen.push(items[k]);
      walk(k + 1, chosen);
      chosen.pop();
    }
  };
  walk(0, []);
  return out;
}

// Run PC. In population mode the exact covariance is used and independence
// means |partial correlation| below 1e-9 (the oracle PC would converge to
// with infinite data); in sample mode each test is Fisher-z at level alpha
// on the sample covariance of n seeded rows.
export function runPc(scenario, { n = 500, alpha = 0.01, seed = 7, population = false } = {}) {
  const p = scenario.nodes.length;
  const cov = population
    ? populationCovariance(scenario)
    : sampleCovariance(generateData(scenario, n, seed));
  const adjacent = Array.from({ length: p }, () => new Set());
  for (let i = 0; i < p; i += 1) {
    for (let j = 0; j < p; j += 1) if (i !== j) adjacent[i].add(j);
  }
  const sepsets = new Map();
  const tests = [];
  const independent = (i, j, given) => {
    const r = partialCorrelation(cov, i, j, given);
    if (population) {
      tests.push({ i, j, given: [...given], r, pValue: Math.abs(r) < 1e-9 ? 1 : 0 });
      return Math.abs(r) < 1e-9;
    }
    const { z, pValue } = fisherZ(r, n, given.length);
    tests.push({ i, j, given: [...given], r, z, pValue });
    return pValue > alpha;
  };

  // Skeleton phase: conditioning sets of increasing size drawn from the
  // current neighbours of each endpoint (PC-stable style level order).
  for (let level = 0; level < p; level += 1) {
    const removals = [];
    for (let i = 0; i < p; i += 1) {
      for (const j of [...adjacent[i]]) {
        if (j <= i || !adjacent[i].has(j)) continue;
        const pools = [
          [...adjacent[i]].filter((k) => k !== j),
          [...adjacent[j]].filter((k) => k !== i),
        ];
        let separated = false;
        for (const pool of pools) {
          if (pool.length < level) continue;
          for (const given of combinations(pool, level)) {
            if (independent(i, j, given)) {
              removals.push({ i, j, given });
              separated = true;
              break;
            }
          }
          if (separated) break;
        }
      }
    }
    removals.forEach(({ i, j, given }) => {
      if (adjacent[i].has(j)) {
        adjacent[i].delete(j);
        adjacent[j].delete(i);
        sepsets.set(key(i, j), given);
      }
    });
    const maxDegree = Math.max(...adjacent.map((s) => s.size));
    if (maxDegree - 1 < level + 1) break;
  }

  // Orientation phase: start undirected, orient v-structures, then Meek.
  const edges = new Map();
  for (let i = 0; i < p; i += 1) {
    for (const j of adjacent[i]) {
      if (j > i) edges.set(key(i, j), { i, j, undirected: true });
    }
  }
  const orient = (from, to) => {
    const edge = edges.get(key(from, to));
    if (edge && edge.undirected) {
      edge.undirected = false;
      edge.from = from;
      edge.to = to;
      return true;
    }
    return false;
  };
  const isDirected = (from, to) => {
    const edge = edges.get(key(from, to));
    return Boolean(edge && !edge.undirected && edge.from === from && edge.to === to);
  };
  const isUndirected = (i, j) => Boolean(edges.get(key(i, j))?.undirected);
  const isAdjacent = (i, j) => edges.has(key(i, j));

  const vStructures = [];
  for (let b = 0; b < p; b += 1) {
    const neighbours = [...adjacent[b]];
    for (let x = 0; x < neighbours.length; x += 1) {
      for (let y = x + 1; y < neighbours.length; y += 1) {
        const a = neighbours[x];
        const c = neighbours[y];
        if (isAdjacent(a, c)) continue; // shielded triple
        const sepset = sepsets.get(key(a, c)) ?? [];
        if (!sepset.includes(b)) {
          vStructures.push([a, b, c]);
          orient(a, b);
          orient(c, b);
        }
      }
    }
  }

  // Meek rules 1-3, applied to closure.
  let changed = true;
  while (changed) {
    changed = false;
    for (const edge of edges.values()) {
      if (!edge.undirected) continue;
      const { i, j } = edge;
      for (const [a, b] of [[i, j], [j, i]]) {
        // Rule 1: c -> a, a - b, c not adjacent b  =>  a -> b.
        for (let c = 0; c < p; c += 1) {
          if (c !== a && c !== b && isDirected(c, a) && !isAdjacent(c, b)) {
            changed = orient(a, b) || changed;
          }
        }
        // Rule 2: a -> c -> b and a - b  =>  a -> b.
        for (let c = 0; c < p; c += 1) {
          if (c !== a && c !== b && isDirected(a, c) && isDirected(c, b)) {
            changed = orient(a, b) || changed;
          }
        }
        // Rule 3: a - c, a - d, c -> b, d -> b, c,d nonadjacent => a -> b.
        const others = [];
        for (let c = 0; c < p; c += 1) {
          if (c !== a && c !== b && isUndirected(a, c) && isDirected(c, b)) others.push(c);
        }
        for (let x = 0; x < others.length; x += 1) {
          for (let y = x + 1; y < others.length; y += 1) {
            if (!isAdjacent(others[x], others[y])) changed = orient(a, b) || changed;
          }
        }
      }
    }
  }

  const skeleton = [...edges.values()].map((e) => [e.i, e.j]);
  const directed = [...edges.values()]
    .filter((e) => !e.undirected)
    .map((e) => [e.from, e.to]);
  const undirected = [...edges.values()]
    .filter((e) => e.undirected)
    .map((e) => [e.i, e.j]);
  return {
    cov, skeleton, directed, undirected, sepsets, tests, vStructures,
    nodes: scenario.nodes,
  };
}

// ---- Markov equivalence class by brute force -------------------------------
// All acyclic orientations of the skeleton whose unshielded colliders are
// exactly the given v-structures. Two DAGs are Markov equivalent iff they
// share skeleton and v-structures, so this enumerates the class.
export function equivalenceClass(skeleton, vStructures, p) {
  const colliderTriples = new Set(
    vStructures.map(([a, b, c]) => `${Math.min(a, c)}>${b}<${Math.max(a, c)}`),
  );
  const members = [];
  const m = skeleton.length;
  for (let mask = 0; mask < 2 ** m; mask += 1) {
    const directed = skeleton.map(([i, j], k) => (
      (mask >> k) & 1 ? [j, i] : [i, j]
    ));
    const has = (a, b) => directed.some(([f, t]) => f === a && t === b);
    const adjacentTo = (a, b) => skeleton.some(
      ([i, j]) => (i === a && j === b) || (i === b && j === a),
    );
    // Acyclicity by Kahn's algorithm.
    const indegree = new Array(p).fill(0);
    directed.forEach(([, t]) => { indegree[t] += 1; });
    const queue = indegree.map((d, i) => (d === 0 ? i : -1)).filter((i) => i >= 0);
    let seen = 0;
    while (queue.length) {
      const node = queue.shift();
      seen += 1;
      directed.forEach(([f, t]) => {
        if (f === node) { indegree[t] -= 1; if (indegree[t] === 0) queue.push(t); }
      });
    }
    if (seen < p) continue;
    // Unshielded colliders of this orientation.
    const colliders = new Set();
    for (let b = 0; b < p; b += 1) {
      const parents = directed.filter(([, t]) => t === b).map(([f]) => f);
      for (let x = 0; x < parents.length; x += 1) {
        for (let y = x + 1; y < parents.length; y += 1) {
          const a = parents[x];
          const c = parents[y];
          if (!adjacentTo(a, c)) {
            colliders.add(`${Math.min(a, c)}>${b}<${Math.max(a, c)}`);
          }
        }
      }
    }
    if (colliders.size === colliderTriples.size
      && [...colliders].every((c) => colliderTriples.has(c))) {
      members.push(directed);
    }
  }
  return members;
}

// ---- Scoring against ground truth ------------------------------------------

export function scoreRun(scenario, result) {
  const truthSkeleton = new Set(scenario.trueEdges.map(([i, j]) => key(i, j)));
  const foundSkeleton = new Set(result.skeleton.map(([i, j]) => key(i, j)));
  const tp = [...foundSkeleton].filter((k) => truthSkeleton.has(k)).length;
  const precision = foundSkeleton.size ? tp / foundSkeleton.size : 0;
  const recall = truthSkeleton.size ? tp / truthSkeleton.size : 0;
  const truthDirected = new Set(scenario.trueEdges.map(([i, j]) => `${i}->${j}`));
  const compelledCorrect = result.directed
    .filter(([i, j]) => truthDirected.has(`${i}->${j}`)).length;
  const compelledWrong = result.directed.length - compelledCorrect;
  return {
    precision, recall, tp,
    found: foundSkeleton.size, truth: truthSkeleton.size,
    compelled: result.directed.length,
    compelledCorrect, compelledWrong,
    undirected: result.undirected.length,
  };
}

// Replicate study: skeleton precision/recall and orientation accuracy over
// seeded replicates at one (n, alpha). Orientation accuracy is the share
// of true directed edges PC compels in the correct direction, averaged.
export function replicateStudy(scenario, { n, alpha, replicates = 200, seed = 1000 }) {
  let precision = 0; let recall = 0; let exact = 0;
  let compelledCorrect = 0; let compelledWrong = 0; let undirected = 0;
  for (let r = 0; r < replicates; r += 1) {
    const result = runPc(scenario, { n, alpha, seed: seed + r });
    const score = scoreRun(scenario, result);
    precision += score.precision;
    recall += score.recall;
    if (score.precision === 1 && score.recall === 1) exact += 1;
    compelledCorrect += score.compelledCorrect;
    compelledWrong += score.compelledWrong;
    undirected += score.undirected;
  }
  const truth = scenario.trueEdges.length;
  return {
    n, alpha, replicates,
    precision: precision / replicates,
    recall: recall / replicates,
    exactSkeletonRate: exact / replicates,
    orientationAccuracy: compelledCorrect / (replicates * truth),
    compelledWrongPerRun: compelledWrong / replicates,
    undirectedPerRun: undirected / replicates,
  };
}

// ---- Interventional data: do(B) --------------------------------------------
// Observationally A and B are dependent (cov 0.8). Under do(B) B is set by
// the experimenter, independent of everything: if A -> B the A-B dependence
// vanishes; if B -> A it would remain, because B would still drive A. The
// interventional covariance therefore orients A-B, which no amount of
// observational data can do. D still responds to B with coefficient 0.9.
export function interventionalCovariance() {
  // Nodes A, B, C, D with B assigned N(0, 1) independently:
  // A = eA, B = assigned, C = eC, D = 0.9B + 0.9C + eD.
  const scenario = {
    nodes: ['A', 'B', 'C', 'D'],
    weights: [{}, {}, {}, { 1: 0.9, 2: 0.9 }],
    trueEdges: [[1, 3], [2, 3]],
    latent: [],
  };
  return populationCovariance(scenario);
}

export function buildCausalDiscoveryLab() {
  const main = SCENARIOS.main;
  const population = runPc(main, { population: true });
  const members = equivalenceClass(
    population.skeleton, population.vStructures, main.nodes.length,
  );
  const shipped = runPc(main, { n: 500, alpha: 0.01, seed: 7 });
  const faith = SCENARIOS.faithfulness;
  const faithCov = populationCovariance(faith);
  const faithPc = runPc(faith, { population: true });
  const latent = SCENARIOS.latent;
  const latentPc = runPc(latent, { population: true });
  const obsCov = populationCovariance(main);
  const doCov = interventionalCovariance();
  return {
    population,
    populationScore: scoreRun(main, population),
    equivalenceClass: members,
    shipped,
    shippedScore: scoreRun(main, shipped),
    studies: [
      replicateStudy(main, { n: 50, alpha: 0.01 }),
      replicateStudy(main, { n: 500, alpha: 0.01 }),
      replicateStudy(main, { n: 5000, alpha: 0.01 }),
      replicateStudy(main, { n: 500, alpha: 0.2 }),
      replicateStudy(main, { n: 50, alpha: 0.0001 }),
    ],
    faithfulness: {
      covAC: faithCov[0][2],
      partialACgivenB: partialCorrelation(faithCov, 0, 2, [1]),
      pc: faithPc,
      score: scoreRun(faith, faithPc),
    },
    latent: {
      pc: latentPc,
      score: scoreRun(latent, latentPc),
      covXY: populationCovariance(latent)[0][1],
    },
    intervention: {
      obsCovAB: obsCov[0][1],
      doCovAB: doCov[0][1],
      doCovBD: doCov[1][3],
      obsCovBD: obsCov[1][3],
    },
  };
}

export const SHIPPED = Object.freeze({ n: 500, alpha: 0.01, seed: 7 });
