import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { makeClients, runFedAvg } from '../animations/federated-learning/federatedModel.js';

// Claims made by the registered showpiece at its shipped settings, read
// from showpieces.yaml so retuning the controls can break this test.
const config = load(fs.readFileSync(new URL('../config/showpieces.yaml', import.meta.url), 'utf8'));
const controls = Object.fromEntries(
  config['federated-learning'].controls.map((c) => [c.id, c.value]),
);

test('showpiece defaults: drift is visible and the snap-back point misses w*', () => {
  assert.equal(controls.heterogeneity, 1);
  assert.equal(controls.epochs, 5);
  assert.equal(controls.byzantine, 'off');
  const clients = makeClients({ heterogeneity: controls.heterogeneity });
  const run = runFedAvg(clients, { epochs: controls.epochs, rounds: 12 });
  assert.ok(run.drift > 0.9, `drift ${run.drift}`);
  assert.ok(run.finalDist > 0.04 && run.finalDist < 0.06, `dist ${run.finalDist}`);
});

test('showpiece failure modes: more epochs settle worse, Byzantine drags the mean', () => {
  const clients = makeClients({ heterogeneity: controls.heterogeneity });
  const manyEpochs = runFedAvg(clients, { epochs: 20, rounds: 12 });
  const shipped = runFedAvg(clients, { epochs: controls.epochs, rounds: 12 });
  assert.ok(manyEpochs.finalDist > 2 * shipped.finalDist, `E20 ${manyEpochs.finalDist}`);
  const attacked = runFedAvg(clients, { epochs: controls.epochs, rounds: 12, byzantineScale: 15 });
  assert.ok(attacked.finalDist > 0.4, `attacked ${attacked.finalDist}`);
  const iid = runFedAvg(makeClients({ heterogeneity: 0 }), { epochs: 20, rounds: 12 });
  assert.ok(iid.finalDist < 1e-6 && iid.drift < 1e-9);
});
