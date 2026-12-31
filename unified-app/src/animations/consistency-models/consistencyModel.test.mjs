import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOY, buildConsistencyLab, cIn, cOut, cSkip, consistencyFunction,
  consistencySample, denoiser, evaluateSamples, karrasSchedule,
  pairedDraws, pfOdeDerivative, teacherFrom, teacherSample, teacherStep,
} from './consistencyModel.js';

test('boundary condition holds exactly for any approximator', () => {
  const zero = consistencyFunction(
    Array.from({ length: TOY.features + 1 }, () => [0, 0]),
  );
  assert.deepEqual(zero([3, -2], TOY.eps), [3, -2]);
  const lab = buildConsistencyLab();
  assert.deepEqual(lab.f([1.25, -0.5], TOY.eps), [1.25, -0.5]);
  assert.equal(cSkip(TOY.eps), 1);
  assert.equal(cOut(TOY.eps), 0);
  assert.ok(cIn(TOY.sigmaMax) < cIn(TOY.eps));
});

test('analytic denoiser: at a mode center with tiny sigma it returns the center', () => {
  const [x, y] = denoiser([-1.6, -1.6], 0.01);
  assert.ok(Math.abs(x + 1.6) < 0.01 && Math.abs(y + 1.6) < 0.01);
  // At huge sigma the denoiser tends to the mixture mean.
  const mean = TOY.modes.reduce(
    (acc, m) => [acc[0] + m.weight * m.center[0], acc[1] + m.weight * m.center[1]],
    [0, 0],
  );
  const far = denoiser([0, 0], 1000);
  assert.ok(Math.hypot(far[0] - mean[0], far[1] - mean[1]) < 0.01);
});

test('PF-ODE derivative points from x toward the denoised estimate', () => {
  const x = [4, -4]; const sigma = 2;
  const d = pfOdeDerivative(x, sigma);
  const den = denoiser(x, sigma);
  assert.ok(Math.abs(d[0] - (x[0] - den[0]) / sigma) < 1e-12);
  assert.ok(Math.abs(d[1] - (x[1] - den[1]) / sigma) < 1e-12);
});

test('Karras schedule runs sigmaMax down to eps, strictly decreasing', () => {
  const schedule = karrasSchedule();
  assert.equal(schedule.length, TOY.scheduleLevels);
  assert.ok(Math.abs(schedule[0] - TOY.sigmaMax) < 1e-9);
  assert.ok(Math.abs(schedule[schedule.length - 1] - TOY.eps) < 1e-9);
  for (let i = 1; i < schedule.length; i += 1) {
    assert.ok(schedule[i] < schedule[i - 1]);
  }
});

test('teacher with many steps recovers the mixture; one step does not', () => {
  const lab = buildConsistencyLab();
  const byNfe = Object.fromEntries(lab.sweep.map((r) => [r.nfe, r]));
  assert.ok(byNfe[18].teacher.onModeFraction > 0.95);
  assert.ok(byNfe[18].teacher.shareL1 < 0.03);
  assert.ok(byNfe[1].teacher.onModeFraction < 0.01);
  assert.ok(byNfe[1].teacher.shareL1 > 0.5);
  // Exact-marginal start recovers shares at least as well.
  assert.ok(lab.teacherExactMarginal.onModeFraction > 0.95);
});

test('one-step consistency beats one teacher step on paired noise', () => {
  const lab = buildConsistencyLab();
  const one = lab.sweep.find((r) => r.nfe === 1);
  assert.ok(one.consistency.onModeFraction > 0.65);
  assert.ok(one.consistency.shareL1 < 0.06);
  assert.ok(one.consistency.onModeFraction > one.teacher.onModeFraction + 0.5);
  // ...but the teacher is ahead by 8 evaluations: the win is one-step.
  const eight = lab.sweep.find((r) => r.nfe === 8);
  assert.ok(eight.teacher.onModeFraction > eight.consistency.onModeFraction);
});

test('renoise multistep sharpens but drains the rarest mode', () => {
  const lab = buildConsistencyLab();
  const byNfe = Object.fromEntries(lab.sweep.map((r) => [r.nfe, r.consistency]));
  assert.ok(byNfe[8].onModeFraction > byNfe[1].onModeFraction);
  assert.ok(byNfe[8].shares[3] < byNfe[1].shares[3] - 0.03);
  assert.ok(byNfe[8].shareL1 > byNfe[1].shareL1);
});

test('bootstrap: later distillation rounds are better one-step samplers', () => {
  const lab = buildConsistencyLab();
  const progress = lab.roundProgress;
  assert.ok(progress[0].oneStep.onModeFraction < 0.02);
  for (let i = 1; i < progress.length; i += 1) {
    assert.ok(
      progress[i].oneStep.onModeFraction > progress[i - 1].oneStep.onModeFraction,
    );
    assert.ok(progress[i].oneStep.shareL1 < progress[i - 1].oneStep.shareL1);
  }
});

test('consistency residual along teacher trajectories is small, not zero', () => {
  const lab = buildConsistencyLab();
  assert.ok(lab.consistencyGap > 0.01 && lab.consistencyGap < 0.12);
});

test('paired draws are reproducible and samplers share them', () => {
  const a = pairedDraws(8); const b = pairedDraws(8);
  assert.deepEqual(a, b);
  const lab = buildConsistencyLab();
  const cm = evaluateSamples(lab.draws.map((d) => consistencySample(lab.f, d.z)));
  const one = lab.sweep.find((r) => r.nfe === 1).consistency;
  assert.deepEqual(cm.shares, one.shares);
  const teacher = evaluateSamples(lab.draws.map((d) => teacherSample(d.z, 18)));
  assert.deepEqual(teacher.shares, lab.sweep.find((r) => r.nfe === 18).teacher.shares);
});

test('teacher step from eps-adjacent level stays finite', () => {
  const stepped = teacherStep([0.5, -0.5], 0.01, TOY.eps);
  assert.ok(stepped.every(Number.isFinite));
  const endpoint = teacherFrom([16, -16], 18);
  assert.ok(endpoint.every(Number.isFinite));
});
