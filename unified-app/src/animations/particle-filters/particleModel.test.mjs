import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOY, WELL, buildParticleLab, createRandom, dynamics,
  effectiveSampleSize, gridFilter, normCdf, normInvCdf,
  predictiveLikelihood, resampleIndices, runParticleFilter,
  sampleOptimalProposal, simulateTruth,
} from './particleModel.js';

const lab = buildParticleLab();

test('double-well dynamics: wells are fixed points, origin is unstable', () => {
  assert.ok(Math.abs(dynamics(WELL) - WELL) < 1e-12);
  assert.ok(Math.abs(dynamics(-WELL) + WELL) < 1e-12);
  assert.equal(dynamics(0), 0);
  assert.ok(dynamics(0.1) > 0.1); // pushed away from the origin
  assert.ok(Math.abs(WELL - 1.9365) < 0.001);
});

test('normCdf matches known values and inverts', () => {
  assert.ok(Math.abs(normCdf(0) - 0.5) < 1e-6);
  assert.ok(Math.abs(normCdf(1) - 0.841345) < 1e-5);
  assert.ok(Math.abs(normCdf(-1.96) - 0.025) < 1e-4);
  assert.ok(Math.abs(normInvCdf(0.975) - 1.96) < 0.01);
  assert.throws(() => normInvCdf(0), /outside/);
  assert.throws(() => normInvCdf(1), /outside/);
});

test('exact grid posterior is exactly symmetric: mean 0, half mass per well', () => {
  for (const step of lab.gridHistory) {
    assert.ok(Math.abs(step.mean) < 1e-9);
    assert.ok(Math.abs(step.rightMass - 0.5) < 1e-9);
    const total = step.posterior.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total - 1) < 1e-9);
  }
  // The posterior mean is a terrible point estimate by construction:
  // truth lives in the right well, the mean sits on the barrier.
  assert.ok(Math.abs(lab.gridMeanError - 1.84) < 0.05);
});

test('grid filter throws on an impossible observation instead of faking one', () => {
  assert.throws(() => gridFilter([-9]), /impossible/);
  assert.throws(
    () => runParticleFilter({ observations: [-9], particles: 50, seed: 1 }),
    /impossible/,
  );
});

test('ESS identities: uniform weights give N, one-hot gives 1', () => {
  assert.ok(Math.abs(effectiveSampleSize([0.25, 0.25, 0.25, 0.25]) - 4) < 1e-12);
  assert.ok(Math.abs(effectiveSampleSize([1, 0, 0]) - 1) < 1e-12);
  assert.ok(Math.abs(effectiveSampleSize([0.5, 0.5]) - 2) < 1e-12);
  assert.throws(() => effectiveSampleSize([]), /undefined/);
  assert.throws(() => effectiveSampleSize([0, 0]), /zero/);
});

test('without resampling, ESS degenerates to about one particle', () => {
  const ess = lab.noResample.history.map((h) => h.ess);
  assert.ok(ess[0] > 200); // starts healthy at N = 1000
  assert.ok(Math.min(...ess.slice(8)) < 1.6); // collapsed by step 9
  assert.ok(ess[ess.length - 1] < 2);
});

test('resampling keeps ESS alive but impoverishes ancestry', () => {
  const run = lab.byCount.find((r) => r.count === 200);
  assert.ok(run.meanEss > 70 && run.meanEss < 100);
  assert.ok(run.uniqueAncestors <= 12, `ancestors ${run.uniqueAncestors}`);
  const resamples = run.history.filter((h) => h.uniqueAfterResample !== null);
  assert.ok(resamples.length >= 20);
  const meanUnique = resamples.reduce((a, h) => a + h.uniqueAfterResample, 0)
    / resamples.length;
  assert.ok(meanUnique < 0.55 * 200); // over 45% duplicates per resample
});

test('mode loss: small clouds lose a well the exact posterior keeps', () => {
  const small = lab.modeLoss.find((r) => r.particles === 50);
  const large = lab.modeLoss.find((r) => r.particles === 200);
  assert.ok(small.rate > 0.5, `N=50 lost ${small.lost}/${small.seeds}`);
  assert.ok(large.rate < small.rate / 3, `N=200 lost ${large.lost}/${large.seeds}`);
});

test('TV against grid truth falls with N, above the exact-sample floor', () => {
  const tv = Object.fromEntries(lab.byCount.map((r) => [r.count, r.meanTv]));
  const floor = Object.fromEntries(lab.tvFloor.map((r) => [r.particles, r.meanTv]));
  assert.ok(tv[50] > tv[200] && tv[200] > tv[1000]);
  assert.ok(Math.abs(tv[200] - 0.207) < 0.02);
  for (const n of TOY.particleCounts) assert.ok(tv[n] > floor[n]);
});

test('proposal choice prices ESS: optimal > auxiliary > bootstrap', () => {
  const ess = Object.fromEntries(lab.proposals.map((p) => [p.proposal, p.meanEss]));
  assert.ok(ess.optimal > ess.auxiliary);
  assert.ok(ess.auxiliary > ess.bootstrap);
  assert.ok(Math.abs(ess.bootstrap - 85) < 6);
  assert.ok(Math.abs(ess.optimal - 140) < 8);
  const min = Object.fromEntries(lab.proposals.map((p) => [p.proposal, p.minEss]));
  assert.ok(min.optimal > 3 * min.bootstrap);
});

test('predictive likelihood matches numerical integration and is sign-blind', () => {
  const numeric = (y, x) => {
    let acc = 0;
    for (let xp = -6; xp < 6; xp += 0.001) {
      const m = dynamics(x);
      acc += Math.exp(-((xp - m) ** 2) / (2 * TOY.processSd ** 2))
        / (TOY.processSd * Math.sqrt(2 * Math.PI))
        * Math.exp(-((y - Math.abs(xp)) ** 2) / (2 * TOY.sensorSd ** 2))
        / (TOY.sensorSd * Math.sqrt(2 * Math.PI)) * 0.001;
    }
    return acc;
  };
  for (const [y, x] of [[1.8, 1.9], [0.3, 0.1], [2.3, -1.2]]) {
    assert.ok(Math.abs(predictiveLikelihood(y, x) - numeric(y, x)) < 1e-4);
  }
  assert.ok(Math.abs(
    predictiveLikelihood(1.8, 1.9) - predictiveLikelihood(1.8, -1.9),
  ) < 1e-9);
});

test('optimal proposal samples land where the sensor says, both signs', () => {
  const random = createRandom(5);
  let right = 0;
  let magnitude = 0;
  const draws = 4000;
  for (let i = 0; i < draws; i += 1) {
    const x = sampleOptimalProposal(random, 1.9, WELL);
    if (x > 0) right += 1;
    magnitude += Math.abs(x);
  }
  // Ancestor in the right well: most mass stays right, but the magnitude
  // sensor keeps a real left piece alive.
  assert.ok(right / draws > 0.9);
  assert.ok(Math.abs(magnitude / draws - 1.9) < 0.05);
});

test('systematic resampling offspring counts stay within one of Nw', () => {
  const weights = [0.5, 0.25, 0.125, 0.0625, 0.0625];
  for (let seed = 1; seed <= 50; seed += 1) {
    const indices = resampleIndices(weights, 'systematic', createRandom(seed));
    // resampleIndices draws len(weights) offspring; check the scaled claim
    // through the lab's 100-offspring experiment instead below.
    assert.equal(indices.length, weights.length);
  }
  for (const row of lab.offspring.systematic) {
    assert.ok(row.max - row.min <= 1);
    assert.ok(row.variance <= 0.26);
  }
  for (const row of lab.offspring.multinomial) {
    assert.ok(Math.abs(row.variance - row.multinomialTheory)
      < 0.25 * row.multinomialTheory + 0.5);
  }
  assert.throws(
    () => resampleIndices([0.5, 0.5], 'stratified-ish', createRandom(1)),
    /unknown/,
  );
});

test('dimension curse: particles for fixed ESS grow exponentially', () => {
  const rows = lab.dimension;
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(rows[i].essFraction < rows[i - 1].essFraction);
    assert.ok(rows[i].particlesForTarget > rows[i - 1].particlesForTarget);
  }
  const ratio = rows[rows.length - 1].particlesForTarget / rows[0].particlesForTarget;
  assert.ok(ratio > 100, `d=32 needs ${ratio.toFixed(0)}x the particles of d=1`);
});

test('seeded truth is reproducible and the filter never sees it', () => {
  const a = simulateTruth();
  const b = simulateTruth();
  assert.deepEqual(a.observations, b.observations);
  assert.ok(a.states.every((x) => x > 0.5)); // stays in the right well
  assert.throws(
    () => runParticleFilter({ observations: a.observations, particles: 1 }),
    /integer/,
  );
  assert.throws(
    () => runParticleFilter({ observations: a.observations, proposal: 'magic' }),
    /unknown proposal/,
  );
});
