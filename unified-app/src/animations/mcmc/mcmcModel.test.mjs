import assert from 'node:assert/strict';
import test from 'node:test';
import {
  acceptProb, buildMcmcLab, effectiveSampleSize, gridTruth, logTarget, rHat, runGibbs, runHmc, runMetropolis,
} from './mcmcModel.js';

test('grid truth matches the analytic mixture', () => {
  const t = gridTruth();
  assert.ok(Math.abs(t.mean) < 1e-9);
  assert.ok(Math.abs(t.variance - (2.5 ** 2 + 0.6 ** 2)) < 0.01);
  assert.ok(Math.abs(t.rightWeight - 0.5) < 0.001);
  assert.ok(logTarget([2.5, 0]) > logTarget([0, 0]) + 5, 'valley is deep');
});

test('acceptance probability caps at one and prices downhill moves', () => {
  assert.equal(acceptProb(2), 1);
  assert.ok(Math.abs(acceptProb(-Math.log(4)) - 0.25) < 1e-12);
});

test('small proposals accept often and never switch modes', () => {
  const small = runMetropolis({ proposalSd: 0.15 });
  assert.ok(small.acceptance > 0.8);
  assert.equal(small.switches, 0);
  assert.equal(small.rightShare, 0);
  const big = runMetropolis({ proposalSd: 3 });
  assert.ok(big.acceptance < 0.15);
  assert.ok(big.switches > 40);
  assert.ok(big.ess > 10 * runMetropolis({ proposalSd: 1.2 }).ess);
});

test('Gibbs accepts everything yet correlation destroys ESS', () => {
  const lo = runGibbs({ rho: 0 });
  const hi = runGibbs({ rho: 0.95 });
  assert.equal(hi.acceptance, 1);
  assert.ok(hi.ess < lo.ess / 10, `${hi.ess} vs ${lo.ess}`);
});

test('HMC accepts almost always and still misses the other mode', () => {
  const fine = runHmc({ stepSize: 0.12 });
  assert.ok(fine.acceptance > 0.98);
  assert.equal(fine.switches, 0);
  const coarse = runHmc({ stepSize: 0.7 });
  assert.ok(coarse.medianEnergyError > 10 * fine.medianEnergyError);
  assert.ok(coarse.acceptance < fine.acceptance);
});

test('R-hat only detects trapping when starts are dispersed', () => {
  const a = buildMcmcLab({});
  assert.ok(a.trapped.rHat < 1.05, `same-side R-hat ${a.trapped.rHat}`);
  assert.equal(a.trapped.rightShare, 0);
  assert.ok(a.dispersed.rHat > 3, `dispersed R-hat ${a.dispersed.rHat}`);
});

test('thinning keeps ESS and throws away draws', () => {
  const a = buildMcmcLab({});
  assert.equal(a.thinning.kept, 400);
  assert.ok(Math.abs(a.thinning.thinnedEss - a.thinning.fullEss) < 1);
});

test('burn-in: tail start biases the early mean', () => {
  const a = buildMcmcLab({});
  assert.ok(a.burn.earlyMean < -2);
  assert.ok(Math.abs(a.burn.lateMean) < Math.abs(a.burn.earlyMean) / 3);
});

test('ESS of iid draws is near n; invalid inputs throw', () => {
  const series = Array.from({ length: 2000 }, (_, i) => (i % 2 ? 1 : -1));
  assert.ok(effectiveSampleSize(series) > 1000);
  assert.throws(() => runMetropolis({ proposalSd: 0 }));
  assert.throws(() => runGibbs({ rho: 1 }));
  assert.throws(() => buildMcmcLab({ sampler: 'nuts' }));
  assert.ok(rHat([[1, 1, 1], [2, 2, 2]]) > 1);
});
