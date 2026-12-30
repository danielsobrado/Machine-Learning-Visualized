import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allReduceBytes, bytesPerParamPerGpu, chooseParallelism, evaluate,
  memoryPerGpuGB, minDegreeToFit, pipelineBubble, pipelineSchedule,
  stepModel, straggler, tensorParallelComm,
} from './distributedModel.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

test('memory: 16 bytes per parameter replicated, sharded divides', () => {
  assert.equal(bytesPerParamPerGpu('data', 64), 16);
  assert.equal(memoryPerGpuGB({ paramsB: 70, strategy: 'data', degree: 64 }), 1120);
  assert.equal(memoryPerGpuGB({ paramsB: 70, strategy: 'zero3', degree: 64 }), 17.5);
  assert.equal(memoryPerGpuGB({ paramsB: 7, strategy: 'data', degree: 8 }), 112);
  // ZeRO-1 floor is weights+gradients = 4 B/param: 280 GB at 70B,
  // so no degree fits an 80 GB GPU. ZeRO-2 floor 2 B/param = 140 GB.
  assert.ok(close(bytesPerParamPerGpu('zero1', 1e6), 4, 1e-4));
  assert.equal(minDegreeToFit({ paramsB: 70, strategy: 'zero1' }), Infinity);
  assert.equal(minDegreeToFit({ paramsB: 70, strategy: 'zero2' }), Infinity);
  assert.equal(minDegreeToFit({ paramsB: 70, strategy: 'data' }), Infinity);
  assert.equal(minDegreeToFit({ paramsB: 70, strategy: 'zero3' }), 14);
  assert.equal(minDegreeToFit({ paramsB: 7, strategy: 'data' }), Infinity);
  assert.equal(minDegreeToFit({ paramsB: 4, strategy: 'data' }), 1);
});

test('ring all-reduce bytes saturate at twice the message', () => {
  assert.equal(allReduceBytes(140e9, 1), 0);
  assert.equal(allReduceBytes(140e9, 2), 140e9);
  assert.ok(close(allReduceBytes(140e9, 64) / 1e9, 275.625));
  assert.ok(allReduceBytes(140e9, 4096) < 280e9);
  assert.ok(allReduceBytes(140e9, 4096) > allReduceBytes(140e9, 64));
});

test('pipeline bubble formula and schedule agree', () => {
  assert.ok(close(pipelineBubble(8, 8), 7 / 15));
  assert.ok(close(pipelineBubble(8, 64), 7 / 71));
  assert.equal(pipelineBubble(1, 8), 0);
  const schedule = pipelineSchedule(8, 8);
  const cells = schedule.flatMap((row) => row.cells);
  assert.equal(cells.length, 8 * 15);
  assert.equal(cells.filter((c) => c >= 0).length, 64);
  assert.ok(close(1 - 64 / cells.length, pipelineBubble(8, 8)));
});

test('step model: defaults are communication-bound off-node', () => {
  const e = evaluate();
  assert.ok(close(e.step.computeSeconds, 6.635, 0.01));
  assert.ok(close(e.step.commSeconds, 5.513, 0.01));
  assert.ok(e.step.efficiency > 0.52 && e.step.efficiency < 0.57);
  assert.ok(e.stepNvlink.efficiency > 0.9);
  assert.equal(e.choice, 'zero3');
});

test('strong scaling collapses, weak scaling holds', () => {
  const e = evaluate();
  // 8x GPUs, same batch: compute /8, all-reduce bytes barely move.
  assert.ok(e.strong8.efficiency < 0.15, `strong ${e.strong8.efficiency}`);
  assert.ok(e.strong8.stepSeconds > e.step.stepSeconds / 2);
  // 8x GPUs, 8x batch: efficiency almost unchanged.
  assert.ok(Math.abs(e.weak8.efficiency - e.step.efficiency) < 0.01);
  assert.ok(e.weak8.tokensPerSecond > 7 * e.step.tokensPerSecond);
});

test('tensor parallelism communicates per layer and needs the node', () => {
  const e = evaluate();
  assert.equal(e.tp.allReduces, 320);
  // At NVLink-class bandwidth TP comm is about half the microbatch
  // compute; at inter-node bandwidth it exceeds compute several-fold.
  const microCompute = (6 * 70e9 * 4096) / (8 * 989e12);
  assert.ok(e.tp.seconds < microCompute);
  assert.ok(e.tpSlow.seconds > 3 * microCompute);
  const single = tensorParallelComm({
    layers: 80, tokens: 4096, hidden: 8192, degree: 1, bandwidthGBs: 450,
  });
  assert.equal(single.seconds, 0);
});

test('straggler: synchronous max taxes scale', () => {
  const small = straggler({ gpus: 8 });
  const large = straggler({ gpus: 1024 });
  assert.ok(small.efficiency > 0.84 && small.efficiency < 0.9);
  assert.ok(large.efficiency > 0.69 && large.efficiency < 0.76);
  assert.ok(large.meanMax > small.meanMax);
  // Seeded: identical replay.
  assert.equal(straggler({ gpus: 64 }).meanMax, straggler({ gpus: 64 }).meanMax);
});

test('chooseParallelism design rule', () => {
  assert.equal(chooseParallelism({ paramsB: 1, gpus: 1 }), 'data');
  assert.equal(chooseParallelism({ paramsB: 7, gpus: 8 }), 'zero1');
  assert.equal(chooseParallelism({ paramsB: 70, gpus: 64 }), 'zero3');
  assert.equal(chooseParallelism({ paramsB: 70, gpus: 8 }), 'tensor-pipeline');
  assert.equal(chooseParallelism({ paramsB: 405, gpus: 64 }), 'tensor-pipeline');
});

test('invalid inputs throw instead of silently clamping', () => {
  assert.throws(() => bytesPerParamPerGpu('nope', 8), RangeError);
  assert.throws(() => pipelineBubble(0, 8), RangeError);
  assert.throws(() => stepModel({
    paramsB: 70, gpus: 0, tokensPerStep: 1e6, bandwidthGBs: 50,
  }), RangeError);
  assert.throws(() => memoryPerGpuGB({ paramsB: -1, strategy: 'data', degree: 8 }), RangeError);
});
