import assert from 'node:assert/strict';
import test from 'node:test';
import { runMetropolis } from '../animations/mcmc/mcmcModel.js';

// Claims made by the registered showpiece at its shipped settings
// (showpieces.yaml: proposalSd 1.2) and at the extremes its caption names.
test('showpiece defaults: chain visits both modes, ESS is small', () => {
  const a = runMetropolis({ proposalSd: 1.2 });
  assert.ok(a.switches > 0);
  assert.ok(a.ess < 20, `ESS ${a.ess}`);
  assert.ok(a.acceptance > 0.2 && a.acceptance < 0.4);
});

test('showpiece extremes: acceptance and exploration trade places', () => {
  const small = runMetropolis({ proposalSd: 0.15 });
  const big = runMetropolis({ proposalSd: 3 });
  assert.ok(small.acceptance > 0.8 && small.switches === 0 && small.rightShare === 0);
  assert.ok(big.acceptance < 0.15 && big.switches > 40);
  assert.ok(Math.abs(big.rightShare - 0.5) < 0.15);
});
