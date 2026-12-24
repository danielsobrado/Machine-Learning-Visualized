import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  alignmentCurve, answerRate, connectorPlan, evaluateConnector,
  forgettingCurve, maxCoverage, patchTokens, planMultimodal,
  priorSweep, sequenceCost, stageAccounting, createRandom,
} from './multimodalModel.js';

test('patch token and tiling arithmetic is exact', () => {
  assert.equal(patchTokens({ resolution: 336, patch: 14 }), 576);
  assert.equal(patchTokens({ resolution: 224, patch: 14 }), 256);
  assert.equal(patchTokens({ resolution: 336, tiles: 4, thumbnail: true }), 2880);
  const cost = sequenceCost({ visualTokens: 576, textTokens: 128 });
  assert.equal(cost.seq, 704);
  assert.equal(cost.attentionPairs, 704 * 704);
  assert.equal(cost.kvBytesPerToken, 2 * 32 * 8 * 128 * 2);
});

test('coverage dilution: sub-patch objects cannot fill a patch', () => {
  const rand = createRandom(3);
  // Glyph stroke 1/90 of width on a 24 grid: cell is 1/24, so coverage
  // is at most (24/90)^2 even perfectly aligned.
  for (let i = 0; i < 200; i += 1) {
    assert.ok(maxCoverage(1 / 90, 24, rand) <= (24 / 90) ** 2 + 1e-12);
  }
  // A third-of-width object always fills some patch completely.
  const rand2 = createRandom(4);
  for (let i = 0; i < 50; i += 1) {
    assert.ok(Math.abs(maxCoverage(1 / 3, 24, rand2) - 1) < 1e-9);
  }
});

test('resolution buys small-object and glyph accuracy, large saturates', () => {
  const at = (grid) => evaluateConnector({ grid }).byObject;
  assert.ok(at(48).small.rate > at(16).small.rate + 0.3);
  assert.ok(at(72).glyph.rate > at(24).glyph.rate + 0.3);
  assert.ok(at(16).large.rate > 0.99);
  assert.ok(Math.abs(at(72).large.rate - at(16).large.rate) < 0.01);
});

test('pooling dilutes small objects, resampler caps details by counting', () => {
  const proj = evaluateConnector({ connector: 'projector' });
  const pool = evaluateConnector({ connector: 'pooling', pool: 2 });
  assert.equal(pool.plan.visualTokens, proj.plan.visualTokens / 4);
  assert.ok(pool.byObject.small.rate < proj.byObject.small.rate - 0.25);
  assert.ok(Math.abs(pool.byObject.large.rate - proj.byObject.large.rate) < 0.01);

  const q32 = connectorPlan({ connector: 'qformer', queries: 32, details: 48 });
  assert.equal(q32.visualTokens, 32);
  assert.ok(Math.abs(q32.detailRecall - 32 / 48) < 1e-12);
  const q128 = connectorPlan({ connector: 'qformer', queries: 128, details: 48 });
  assert.equal(q128.detailRecall, 1);
  // Cross-attention keeps visual tokens out of the text sequence.
  const cross = evaluateConnector({ connector: 'cross' });
  assert.equal(cross.plan.inSequence, false);
  assert.equal(cross.cost.visualKvBytes, 0);
});

test('language prior trades grounding for hallucination on one knob', () => {
  const small = priorSweep({ size: 1 / 28, grid: 24 });
  const large = priorSweep({ size: 1 / 3, grid: 24 });
  for (let i = 1; i < small.length; i += 1) {
    assert.ok(small[i].correctWhenPresent < small[i - 1].correctWhenPresent);
    assert.ok(small[i].hallucinationWhenAbsent > small[i - 1].hallucinationWhenAbsent);
  }
  // Same prior, saturated evidence: large object resists far longer.
  assert.ok(large[2].correctWhenPresent > small[2].correctWhenPresent + 0.4);
  assert.ok(small[2].hallucinationWhenAbsent > 0.5);
});

test('paired placements: same seed, finer grid never loses coverage', () => {
  const coarse = answerRate({ size: 1 / 28, grid: 16, seed: 99 });
  const fine = answerRate({ size: 1 / 28, grid: 48, seed: 99 });
  assert.ok(fine.meanCoverage > coarse.meanCoverage + 0.4);
  assert.ok(fine.rate > coarse.rate + 0.3);
});

test('alignment is cheap; drift is what forgetting costs', () => {
  const align = alignmentCurve({});
  assert.ok(align[0].msePerDim > align[2].msePerDim * 5);
  // Near the noise floor (0.15^2 = 0.0225) by a few hundred pairs.
  assert.ok(align.at(-1).msePerDim < 0.03);
  const forget = forgettingCurve({});
  assert.ok(forget[0].textAccuracy > 0.9);
  assert.ok(forget.at(-1).textAccuracy < forget[0].textAccuracy - 0.2);
});

test('stage accounting: projector is a rounding error next to the LLM', () => {
  const stages = stageAccounting({});
  assert.ok(stages[0].trainable < 0.05e9);
  assert.ok(stages[1].trainable > 7e9);
  assert.ok(stages[2].trainable > stages[1].trainable);
  assert.equal(stages[0].optimizerBytes, stages[0].trainable * 16);
});

test('showpiece claim at shipped YAML settings', () => {
  const yaml = load(fs.readFileSync(new URL('../../config/showpieces.yaml', import.meta.url), 'utf8'));
  const entry = yaml['multimodal-llm'];
  assert.ok(entry, 'showpiece entry exists');
  const controls = Object.fromEntries(entry.controls.map((c) => [c.id, c.value]));
  const plan = planMultimodal({
    seed: entry.sim.seed,
    grid: Number(controls.grid),
    connector: controls.connector,
    queries: entry.sim.queries,
    pool: entry.sim.pool,
    prior: controls.prior,
  });
  // Shipped defaults: 24x24 projector, prior 2. The small object is
  // already losing to the prior and the glyph is nearly invisible,
  // while the large object holds — the lesson's claim in one plate.
  assert.equal(plan.plan.visualTokens, 576);
  assert.ok(plan.byObject.large.rate > 0.9, `${plan.byObject.large.rate}`);
  assert.ok(plan.byObject.small.rate < 0.55, `${plan.byObject.small.rate}`);
  assert.ok(plan.byObject.glyph.rate < 0.15, `${plan.byObject.glyph.rate}`);
  assert.ok(plan.hallucination > 0.5, `${plan.hallucination}`);
  // Finer grid rescues the small object at the same prior.
  const fine = planMultimodal({
    seed: entry.sim.seed, grid: 48, connector: 'projector',
    queries: entry.sim.queries, pool: entry.sim.pool, prior: controls.prior,
  });
  assert.ok(fine.byObject.small.rate > plan.byObject.small.rate + 0.3);
});
