import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGnnLab } from '../animations/graph-neural-networks/gnnModel.js';

// Claims made by the registered showpiece at its shipped settings
// (showpieces.yaml: communities, GCN, residual 0).
test('showpiece defaults: shallow wins, layer 16 oversmooths', () => {
  const a = buildGnnLab({ dataset: 'communities', method: 'gcn', residual: 0 });
  assert.ok(a.series[2].accuracy > 0.95, `layer2 ${a.series[2].accuracy}`);
  assert.ok(a.series[16].accuracy < 0.65, `layer16 ${a.series[16].accuracy}`);
  assert.ok(a.series[16].energy < a.series[0].energy / 100);
  assert.ok(a.series[16].rank < 1.1, `rank ${a.series[16].rank}`);
});

test('showpiece failure mode: heterophily inverts, residual rescues depth', () => {
  const hetero = buildGnnLab({ dataset: 'heterophily', method: 'gcn', residual: 0 });
  assert.ok(hetero.series[1].accuracy < 0.35, `layer1 ${hetero.series[1].accuracy}`);
  const residual = buildGnnLab({ dataset: 'communities', method: 'gcn', residual: 0.2 });
  assert.ok(residual.series[16].accuracy > 0.95);
});
