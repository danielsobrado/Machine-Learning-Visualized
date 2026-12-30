import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDidLab, clusterInference, compositionBias, panelMeans,
  pretrendPower, staggeredPanel,
} from './didModel.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('parallel trends recovers the planted ATT exactly, level gap and all', () => {
  const panel = panelMeans({ att: 1.5 });
  assert.ok(close(panel.did, 1.5));
  assert.ok(close(panel.totalBias, 0));
  // Treated starts 2 above control; DiD differences the level away.
  assert.ok(close(panel.treated[0] - panel.control[0], 2));
  for (const e of panel.eventStudy) {
    assert.ok(close(e.coef, e.k < 0 ? 0 : 1.5), `k=${e.k}`);
  }
});

test('nonparallel trends bias DiD by slope gap times pre/post distance', () => {
  const panel = panelMeans({ att: 1.5, trendViolation: 0.1 });
  assert.ok(close(panel.bias.trend, 0.4)); // 0.1 * (5.5 - 1.5)
  assert.ok(close(panel.did, 1.9));
  const down = panelMeans({ att: 1.5, trendViolation: -0.2 });
  assert.ok(close(down.did, 0.7));
});

test('anticipation contaminates the pre-period and the event-study reference', () => {
  const panel = panelMeans({ att: 2, anticipation: 0.5 });
  // Half the effect leaks into one of four pre periods: bias -1/4.
  assert.ok(close(panel.bias.anticipation, -0.25));
  assert.ok(close(panel.did, 1.75));
  const at = (k) => panel.eventStudy.find((e) => e.k === k).coef;
  assert.ok(close(at(-1), 0)); // reference period, by construction
  assert.ok(close(at(-2), -1)); // earlier pre periods sit below the reference
  assert.ok(close(at(0), 1)); // post coefficients are ATT minus the leak
});

test('composition change moves the estimate with no individual effect', () => {
  const example = compositionBias({ shareBefore: 0.3, shareAfter: 0.5, typeGap: 1.5 });
  assert.ok(close(example.bias, 0.3));
  const panel = panelMeans({ att: 0, composition: example.bias });
  assert.ok(close(panel.did, 0.3));
});

test('biases add: estimate equals ATT plus each priced violation', () => {
  const panel = panelMeans({
    att: 1.5, trendViolation: 0.1, anticipation: 0.4, composition: 0.3,
  });
  assert.ok(close(panel.did, panel.att + panel.totalBias));
  assert.ok(close(panel.did, 1.5 + 0.4 - 0.15 + 0.3));
});

test('pretrend test has low power against a bias worth 45% of the ATT', () => {
  const result = pretrendPower({ seed: 7 });
  assert.ok(close(result.bias, 0.45));
  assert.ok(result.rejectionRate < 0.25, `rejection ${result.rejectionRate}`);
  assert.ok(result.passRate > 0.75);
  // Conditioning on passing does not remove the bias (Roth): passers still
  // estimate about ATT + bias.
  assert.ok(Math.abs(result.meanDidAmongPass - 1.45) < 0.08,
    `passer mean ${result.meanDidAmongPass}`);
  const nullResult = pretrendPower({ delta: 0, seed: 107 });
  assert.ok(nullResult.rejectionRate < 0.11, `null rejection ${nullResult.rejectionRate}`);
});

test('staggered TWFE flips sign while every cohort-time effect is positive', () => {
  const s = staggeredPanel({ growth: 1.5, neverShare: 0 });
  assert.ok(s.weights.every((w) => w.tau > 0));
  assert.ok(close(s.trueAtt, 4));
  assert.ok(close(s.twfe, -0.2));
  assert.ok(close(s.weightSum, 1));
  assert.ok(close(s.weightedTau, s.twfe));
  assert.ok(s.negativeWeightSum < -0.5, `negative weights ${s.negativeWeightSum}`);
  // The negative weights sit exactly on the early cohort's long-run cells.
  const negative = s.weights.filter((w) => w.weight < 0);
  assert.ok(negative.every((w) => w.cohort === 'early' && w.t >= 5));
});

test('already-treated-as-control comparison subtracts the early effect growth', () => {
  const s = staggeredPanel({ growth: 1.5, neverShare: 0 });
  const clean = s.comparisons.find((c) => c.id === 'early-vs-late-notyet');
  const forbidden = s.comparisons.find((c) => c.id === 'late-vs-early-treated');
  assert.ok(close(clean.value, 2.5)); // early effects at exposure 0..2
  assert.ok(close(forbidden.value, -2)); // late effect minus early growth
});

test('homogeneous effects are the safe case; a never-treated group only partly repairs TWFE', () => {
  const homogeneous = staggeredPanel({ growth: 0, neverShare: 0 });
  assert.ok(close(homogeneous.twfe, homogeneous.trueAtt));
  const withNever = staggeredPanel({ growth: 1.5, neverShare: 1 });
  assert.ok(close(withNever.cleanAtt, withNever.trueAtt));
  assert.ok(close(withNever.identifiedShare, 1));
  assert.ok(withNever.twfe < withNever.trueAtt - 1, `twfe ${withNever.twfe}`);
});

test('clean cohort-time aggregation recovers the ATT on identified cells only', () => {
  const s = staggeredPanel({ growth: 1.5, neverShare: 0 });
  assert.ok(close(s.cleanAtt, s.cleanTrueAtt));
  assert.ok(close(s.identifiedShare, 1 / 3));
  assert.ok(s.cleanCells.some((c) => !c.identified));
});

test('few clusters: naive SE rejects a true null most of the time', () => {
  const result = clusterInference({ clusters: 10, seed: 7 });
  assert.ok(result.naiveRejectionRate > 0.45, `naive ${result.naiveRejectionRate}`);
  assert.ok(result.meanClusterSe > 3 * result.naiveSe);
  assert.ok(Math.abs(result.meanClusterSe - result.estimatorSd) < 0.05);
  // Even cluster-robust z over-rejects with 10 clusters; t with G-2 df is
  // much closer to nominal.
  assert.ok(result.clusterZRejectionRate > result.clusterTRejectionRate);
  assert.ok(result.clusterTRejectionRate < 0.09, `cluster t ${result.clusterTRejectionRate}`);
  const many = clusterInference({ clusters: 40, seed: 7 });
  assert.ok(many.clusterZRejectionRate < result.clusterZRejectionRate);
  assert.ok(many.naiveRejectionRate > 0.45, 'more units per cluster do not fix naive SEs');
});

test('buildDidLab wires every control to the model', () => {
  const base = buildDidLab({});
  assert.ok(close(base.panel.did, 1.7)); // att 1.5 + trend bias 0.2
  const moved = buildDidLab({
    att: 2, trendViolation: 0, anticipation: 0.5, composition: 0.3,
    growth: 0, neverShare: 1, clusters: 20,
  });
  assert.ok(close(moved.panel.did, 2 - 0.25 + 0.3));
  assert.ok(close(moved.staggered.twfe, moved.staggered.trueAtt));
  assert.equal(moved.cluster.clusters, 20);
  assert.equal(base.growthSweep.length, 5);
  assert.ok(base.growthSweep.at(-1).twfe < 0);
  assert.ok(base.growthSweep.at(-1).trueAtt > base.growthSweep[0].trueAtt);
});
