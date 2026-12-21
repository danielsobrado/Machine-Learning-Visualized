import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIT_CONFIGS,
  adaLNZeroResidual,
  ditBlockCost,
  ditModelCost,
  ditTokens,
  patchSweep,
  receptiveField,
  unetBottleneckField,
  unetLadder,
} from './unetDitModel.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

test('token count: 32x32 latent, patch 2 -> 16x16 = 256 tokens', () => {
  assert.deepEqual(ditTokens(32, 2), { grid: 16, tokens: 256 });
  assert.deepEqual(ditTokens(64, 8), { grid: 8, tokens: 64 });
  assert.throws(() => ditTokens(30, 8), RangeError);
});

test('halving patch size: tokens x4, pairwise attention MACs x16, tokenwise x4', () => {
  const coarse = ditModelCost({ latentSize: 64, patchSize: 4, depth: 12, width: 768, heads: 12 });
  const fine = ditModelCost({ latentSize: 64, patchSize: 2, depth: 12, width: 768, heads: 12 });
  assert.equal(fine.tokens / coarse.tokens, 4);
  assert.equal(fine.attentionPairsPerHead / coarse.attentionPairsPerHead, 16);
  assert.equal(fine.block.macs.pairwise / coarse.block.macs.pairwise, 16);
  assert.equal(fine.block.macs.tokenwise / coarse.block.macs.tokenwise, 4);
  // Total grows by less than 16x because tokenwise work dominates here.
  assert.ok(fine.macs / coarse.macs < 16);
  assert.ok(fine.macs / coarse.macs > 4);
});

test('block params: 4d^2 attention + 8d^2 MLP + 6d^2 adaLN = 18d^2', () => {
  const block = ditBlockCost({ tokens: 256, width: 1152 });
  assert.equal(block.params.attention, 4 * 1152 ** 2);
  assert.equal(block.params.mlp, 8 * 1152 ** 2);
  assert.equal(block.params.adaLN, 6 * 1152 ** 2);
  assert.equal(block.params.total, 18 * 1152 ** 2);
  assert.equal(block.flops, 2 * block.macs.total);
});

test('config params land near the paper sizes (blocks + patch/pos embed)', () => {
  for (const config of DIT_CONFIGS) {
    const cost = ditModelCost({
      latentSize: 32, patchSize: 2, depth: config.depth, width: config.width, heads: config.heads,
    });
    const millions = cost.params / 1e6;
    assert.ok(
      Math.abs(millions - config.paperParamsM) / config.paperParamsM < 0.06,
      `${config.label}: model ${millions.toFixed(0)}M vs paper ${config.paperParamsM}M`,
    );
  }
});

test('DiT-XL/2 forward MACs at 256 tokens are about 118G', () => {
  const xl = DIT_CONFIGS.find((c) => c.id === 'XL');
  const cost = ditModelCost({
    latentSize: 32, patchSize: 2, depth: xl.depth, width: xl.width, heads: xl.heads,
  });
  assert.ok(cost.macs > 110e9 && cost.macs < 125e9, `got ${cost.macs / 1e9}G MACs`);
  // Pairwise attention is a small share at 256 tokens; tokenwise dominates.
  assert.ok(cost.pairwiseShare < 0.05);
});

test('pairwise share grows with resolution and passes tokenwise eventually', () => {
  const small = ditModelCost({ latentSize: 32, patchSize: 2, depth: 28, width: 1152, heads: 16 });
  const large = ditModelCost({ latentSize: 128, patchSize: 2, depth: 28, width: 1152, heads: 16 });
  assert.ok(large.pairwiseShare > small.pairwiseShare);
  // Crossover when 2*N^2*d = 12*N*d^2, i.e. N = 6d.
  const cross = ditBlockCost({ tokens: 6 * 1152, width: 1152 });
  assert.ok(close(cross.macs.pairwise, cross.macs.tokenwise, 1e-12));
});

test('patch sweep is monotone: smaller patch, more tokens and MACs', () => {
  const rows = patchSweep({ latentSize: 64, depth: 12, width: 768, heads: 12 });
  assert.deepEqual(rows.map((r) => r.patchSize), [8, 4, 2, 1]);
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(rows[i].tokens > rows[i - 1].tokens);
    assert.ok(rows[i].macs > rows[i - 1].macs);
  }
});

test('UNet ladder: sizes halve, channels double, totals sum the rows', () => {
  const { rows, totals } = unetLadder({ latentSize: 64, baseChannels: 128, levels: 4 });
  assert.deepEqual(rows.map((r) => r.size), [64, 32, 16, 8]);
  assert.deepEqual(rows.map((r) => r.channels), [128, 256, 512, 1024]);
  // Activation elements per level: H^2*C halves each level (area /4, C x2).
  for (let i = 1; i < rows.length; i += 1) {
    assert.equal(rows[i].activationElements * 2, rows[i - 1].activationElements);
  }
  assert.equal(totals.macs, rows.reduce((sum, r) => sum + r.macs, 0));
  assert.equal(totals.skipBytesFp16, rows.reduce((sum, r) => sum + r.skipBytesFp16, 0));
  // Decoder costs more than encoder at each level: skip concat doubles the
  // first conv's input channels.
  for (const row of rows) assert.ok(row.decoderMacs > row.encoderMacs);
});

test('UNet conv MACs are flat across levels when channels double', () => {
  // 9*H^2*C^2 with H halving and C doubling is constant per conv.
  const { rows } = unetLadder({ latentSize: 64, baseChannels: 128, levels: 4, channelCap: 64 });
  for (let i = 1; i < rows.length; i += 1) {
    assert.equal(rows[i].encoderMacs, rows[0].encoderMacs);
  }
});

test('receptive field: stacked 3x3 convs and strides', () => {
  assert.deepEqual(receptiveField([{ kernel: 3 }, { kernel: 3 }, { kernel: 3 }]), { field: 7, jump: 1 });
  const withStride = receptiveField([{ kernel: 3, stride: 2 }, { kernel: 3 }]);
  assert.equal(withStride.field, 7); // 3 + 2*2
  assert.equal(withStride.jump, 2);
  const bottleneck = unetBottleneckField({ levels: 4, blocksPerLevel: 2 });
  assert.ok(bottleneck.field > 64, `field ${bottleneck.field} should cover a 64 latent`);
  assert.equal(bottleneck.jump, 8);
});

test('adaLN-Zero at alpha=0 is the identity; alpha=1 is the full residual', () => {
  const x = [1, -2, 0.5];
  const sub = [10, 10, 10];
  assert.deepEqual(adaLNZeroResidual(x, sub, 0), x);
  assert.deepEqual(adaLNZeroResidual(x, sub, 1), [11, 8, 10.5]);
});

test('invalid inputs throw', () => {
  assert.throws(() => ditModelCost({ latentSize: 32, patchSize: 3, depth: 12, width: 384, heads: 6 }), RangeError);
  assert.throws(() => unetLadder({ latentSize: 8, levels: 6 }), RangeError);
  assert.throws(() => ditBlockCost({ tokens: 0, width: 384 }), RangeError);
});
