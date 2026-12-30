import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import {
  evaluate, pipelineBubble, pipelineSchedule,
} from '../animations/distributed-training/distributedModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['distributed-training'].controls.map((c) => [c.id, c.value]),
);

test('showpiece defaults: half the pipeline idles, step is comm-bound', () => {
  assert.equal(controls.stages, 8);
  assert.equal(controls.microbatches, 8);
  const bubble = pipelineBubble(controls.stages, controls.microbatches);
  assert.ok(bubble > 0.44 && bubble < 0.49, `bubble ${bubble}`);
  const schedule = pipelineSchedule(controls.stages, controls.microbatches);
  const cells = schedule.flatMap((row) => row.cells);
  assert.ok(Math.abs(1 - cells.filter((c) => c >= 0).length / cells.length - bubble) < 1e-12);
  const e = evaluate({
    stages: controls.stages,
    microbatches: controls.microbatches,
    bandwidthGBs: controls.bandwidthGBs,
  });
  assert.ok(e.step.efficiency > 0.52 && e.step.efficiency < 0.57);
  assert.equal(e.memory.zero3.gb, 17.5);
  assert.equal(e.memory.data.gb, 1120);
});

test('showpiece repair: more microbatches shrink the bubble', () => {
  const bubble = pipelineBubble(controls.stages, controls.microbatches * 8);
  assert.ok(bubble < 0.11, `bubble ${bubble}`);
  const e = evaluate({ bandwidthGBs: 450 });
  assert.ok(e.step.efficiency > 0.9);
});
