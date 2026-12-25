import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  SD3_MEDIUM,
  forwardMacs,
  integrateFlow,
  latentShape,
  logitNormalMass,
  logitNormalPdf,
  marginalVelocity,
  mmditParams,
  mixturePdf,
  planSd3,
  posteriorMeans,
  samplingMacs,
  shiftedTimestep,
  textTokens,
  trajectoryBend,
  transportError,
} from './sd3Model.js';

test('latent accounting: 16 channels is 12x fewer numbers than pixels, 4 is 48x', () => {
  const latent = latentShape(1024);
  assert.equal(latent.latentSide, 128);
  assert.equal(latent.numbers, 262144);
  assert.equal(latent.imageTokens, 4096);
  assert.equal(latent.pixelValues / latent.numbers, 12);
  assert.equal(latent.pixelValues / latentShape(1024, 4).numbers, 48);
  // Each 8x8 patch: 192 pixel values become 16 latent numbers.
  assert.equal(8 * 8 * 3 / 16, 12);
});

test('text sequence is 77 CLIP + 256 T5 tokens; pooled is 768 + 1280', () => {
  assert.equal(textTokens(), 333);
  assert.equal(textTokens({ useT5: false }), 77);
  assert.equal(SD3_MEDIUM.pooledDim, 768 + 1280);
});

test('MMDiT parameter estimate from block structure lands near reported 2B', () => {
  const params = mmditParams();
  assert.ok(Math.abs(params.total / SD3_MEDIUM.reportedParams - 1) < 0.05,
    `estimate ${params.total}`);
  // Two streams: dropping one stream's weights would roughly halve blocks.
  assert.ok(params.blocks > 1.9e9);
});

test('forward MACs: attention core share grows with resolution', () => {
  const small = forwardMacs({ side: 512 });
  const base = forwardMacs({ side: 1024 });
  const large = forwardMacs({ side: 2048 });
  assert.equal(base.tokens, 4429);
  assert.ok(small.coreShare < 0.15, `512 core share ${small.coreShare}`);
  assert.ok(base.coreShare > 0.3 && base.coreShare < 0.35);
  assert.ok(large.coreShare > 0.6, `2048 core share ${large.coreShare}`);
  // Doubling side quadruples image tokens and more than quadruples MACs.
  assert.ok(large.total / base.total > 7);
  assert.ok(base.total / small.total > 4);
});

test('sampling cost: CFG doubles forwards, steps multiply, text encoded once', () => {
  const guided = samplingMacs({ steps: 28, guidance: true });
  const unguided = samplingMacs({ steps: 28, guidance: false });
  assert.equal(guided.forwards, 56);
  assert.equal(guided.total, 2 * unguided.total);
  const fewer = samplingMacs({ steps: 7, guidance: true });
  assert.equal(guided.total, 4 * fewer.total);
  // Dropping T5 saves sequence length but only a single-digit share of MACs:
  // its real saving is the 4.7B encoder's memory, not denoiser compute.
  const noT5 = samplingMacs({ useT5: false });
  assert.ok(noT5.total / guided.total > 0.9, `no-T5 share ${noT5.total / guided.total}`);
});

test('marginal velocity endpoints and posterior identities', () => {
  // At t=0, z is the data point: E[x1|z] = z and E[x0|z] = 0.
  const atData = posteriorMeans(0.4, 0);
  assert.ok(Math.abs(atData.eX1 - 0.4) < 1e-9);
  assert.ok(Math.abs(atData.eX0) < 1e-12);
  // At t=1, z is pure noise: E[x0|z] = z, E[x1|z] = mixture mean.
  const mean = -1.6 * 0.45 + 0.4 * 0.35 + 1.9 * 0.2;
  const atNoise = posteriorMeans(0.4, 1);
  assert.ok(Math.abs(atNoise.eX0 - 0.4) < 1e-9);
  assert.ok(Math.abs(atNoise.eX1 - mean) < 1e-9);
  assert.ok(Math.abs(marginalVelocity(0.4, 1) - (0.4 - mean)) < 1e-9);
  // Mixture density integrates to 1.
  let integral = 0;
  for (let x = -6; x < 6; x += 0.002) integral += mixturePdf(x) * 0.002;
  assert.ok(Math.abs(integral - 1) < 1e-3);
});

test('Euler transport converges to the mixture as steps grow', () => {
  const errors = [1, 2, 4, 8, 28].map((steps) => transportError(steps, 160));
  for (let i = 1; i < errors.length; i += 1) {
    assert.ok(errors[i] < errors[i - 1], `steps error ${errors}`);
  }
  assert.ok(errors[0] > 1, `one step W1 ${errors[0]}`);
  assert.ok(errors[4] < 0.06, `28 steps W1 ${errors[4]}`);
  // One Euler step from noise lands near the mixture mean for every start:
  // the field averages over modes it cannot yet distinguish.
  const ends = [-2, 0, 2].map((z) => integrateFlow(z, 1).end);
  assert.ok(Math.max(...ends) - Math.min(...ends) < 1.2);
});

test('marginal trajectories bend even though conditional paths are straight', () => {
  for (const z of [-2, -0.5, 0.5, 2]) {
    assert.ok(trajectoryBend(z).bend > 0.1, `bend at ${z}`);
  }
});

test('logit-normal timestep sampling concentrates on the middle', () => {
  const mass = logitNormalMass(0.2, 0.8);
  assert.ok(mass > 0.8, `middle mass ${mass}`); // uniform would give 0.6
  assert.ok(logitNormalPdf(0.5) > 1.5);
  assert.ok(logitNormalPdf(0.05) < 0.2);
  assert.ok(Math.abs(logitNormalMass(0.001, 0.999) - 1) < 0.01);
});

test('resolution shift pushes timesteps toward noise', () => {
  assert.equal(shiftedTimestep(0), 0);
  assert.equal(shiftedTimestep(1), 1);
  assert.equal(shiftedTimestep(0.5, 3), 0.75);
  assert.ok(shiftedTimestep(0.25, 3) > 0.25);
  assert.equal(shiftedTimestep(0.3, 1), 0.3);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml['sd3-overview'];
  const plan = planSd3(entry.sim);
  assert.equal(plan.imageTokens, 4096);
  assert.equal(plan.textTokens, 333);
  assert.equal(plan.compression, 12);
  assert.equal(plan.forwards, 56);
  assert.ok(plan.coreShare > 0.3);
  // The plate is a trained miniature on digits, disclosed in the caption.
  assert.match(entry.caption, /miniature/);
  assert.match(entry.caption, /compressed code/);
});
