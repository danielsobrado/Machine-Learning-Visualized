import assert from 'node:assert/strict';
import {
  binaryEntropy,
  buildCoconutLab,
  curriculumLayout,
  mixVectors,
  nearestToken,
  projectionError,
} from './coconutModel.js';
import { COCONUT_BRANCHES, COCONUT_VOCABULARY } from './coconutConfig.js';

const close = (actual, expected, tolerance = 1e-10) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
};

close(binaryEntropy(0), 0);
close(binaryEntropy(1), 0);
close(binaryEntropy(0.5), 1);

const mixed = mixVectors([1, 0], [0, 1], 0.5);
close(mixed[0], mixed[1]);

const token = nearestToken([1, 0, 0], COCONUT_VOCABULARY);
assert.equal(token.token, 'choose-A');
close(projectionError([1, 0, 0], [1, 0, 0]), 0);

const layout = curriculumLayout({ reasoningSteps: 4, latentSteps: 2, answerTokens: 3 });
assert.equal(layout.latentCount, 4); // 2 steps x c=2 thoughts
assert.equal(layout.visibleReasoningCount, 2);
assert.equal(layout.supervisedCount, 5);
assert.equal(layout.totalReasoningComputeSteps, 8); // bot + 4 thoughts + eot + 2 written
assert.ok(layout.positions.slice(0, 6).every((position) => !position.supervised));

const lab = buildCoconutLab({
  branchA: COCONUT_BRANCHES[0],
  branchB: COCONUT_BRANCHES[1],
  vocabulary: COCONUT_VOCABULARY,
  branchWeight: 0.5,
  latentSteps: 2,
  reasoningSteps: 4,
  answerTokens: 2,
});
assert.equal(lab.delayedCommitment, true);
assert.ok(lab.routeASimilarity > 0);
assert.ok(lab.routeBSimilarity > 0);
assert.ok(lab.projectionError > 0);
assert.notDeepEqual(lab.latentFeedbackInput, lab.decodedFeedbackInput);

const committed = buildCoconutLab({
  branchA: COCONUT_BRANCHES[0],
  branchB: COCONUT_BRANCHES[1],
  vocabulary: COCONUT_VOCABULARY,
  branchWeight: 0.95,
  latentSteps: 1,
  reasoningSteps: 4,
  answerTokens: 1,
});
assert.equal(committed.delayedCommitment, false);
assert.equal(committed.decoded.token, 'choose-A');

console.log('coconutModel: all tests passed');

import { computeAccounting, searchLab } from './coconutModel.js';

// Superposition identity: unbounded, noiseless latent mass = greedy q^depth.
const base = searchLab({ depth: 4, branching: 3, signal: 0.6 });
close(base.carriedMass, 0.6 ** 4);
close(base.greedySuccess, base.carriedMass);
close(base.latentSuccess, base.greedySuccess); // no terminal evidence, no gain
assert.equal(base.frontierSize, 81);
assert.ok(base.entropyBits < base.maxEntropyBits && base.entropyBits > 5);

// Terminal evidence reweights the carried leaf: mass*L / (mass*L + 1-mass).
const ev = searchLab({ depth: 4, branching: 3, signal: 0.6, terminalEvidence: 20 });
close(ev.latentSuccess, (0.1296 * 20) / (0.1296 * 20 + 0.8704), 1e-9);
assert.ok(ev.latentSuccess > 0.74 && ev.latentSuccess < 0.76);
close(ev.sampleK(8), 1 - (1 - 0.1296) ** 8, 1e-9);

// Noise mixes toward uniform and erodes carried mass monotonically.
const noisy = searchLab({ depth: 4, branching: 3, signal: 0.6, noise: 0.05, terminalEvidence: 20 });
assert.ok(noisy.carriedMass < base.carriedMass);
assert.ok(noisy.latentSuccess < ev.latentSuccess);

// Capacity truncation concentrates mass when signal is good...
const capped = searchLab({ depth: 4, branching: 3, signal: 0.6, capacity: 8, terminalEvidence: 20 });
assert.equal(capped.frontierSize, 8);
assert.ok(capped.carriedMass > base.carriedMass);
// ...but drops the correct branch entirely when signal is below chance.
const dropped = searchLab({ depth: 4, branching: 3, signal: 0.25, capacity: 8, terminalEvidence: 20 });
assert.equal(dropped.carriedMass, 0);
assert.equal(dropped.latentSuccess, 0);
assert.ok(dropped.correctDroppedAt >= 1);

// Partial latent depth must still commit for the remaining steps.
const partial = searchLab({ depth: 4, branching: 3, signal: 0.6, latentDepth: 2, terminalEvidence: 20 });
close(partial.latentSuccess, 0.6 ** 4);

// Compute: latent saves generated tokens, thoughts remain serial positions.
const acct = computeAccounting({ depth: 4 });
assert.equal(acct.latent.positions, 14);
assert.equal(acct.latent.generatedTokens, 6);
assert.equal(acct.cot.positions, 36);
assert.equal(acct.sampledCot.positions, 288);

// Curriculum: c=2 thoughts per replaced step plus <bot>/<eot>.
const stage2 = curriculumLayout({ reasoningSteps: 4, latentSteps: 2, answerTokens: 2 });
assert.equal(stage2.latentCount, 4);
assert.equal(stage2.positions[0].label, '<bot>');
assert.equal(stage2.supervisedCount, 4);
assert.throws(() => searchLab({ depth: 0, branching: 3, signal: 0.6 }), RangeError);
console.log('coconut search lab: all tests passed');
