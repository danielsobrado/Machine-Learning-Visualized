import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOY, buildDataLab, contamination, dedupCorpus, decontaminate, jaccard,
  lshCandidateProb, minHashEstimate, minHashSignature, minHashStdErr,
  plantedPairs, qualityFilter, repeatedData, syntheticCollapse,
} from './dataCurationModel.js';

const lab = buildDataLab();
const close = (actual, expected, tol = 1e-9) => Math.abs(actual - expected) < tol;

test('planted pairs have exact known Jaccard and MinHash estimates near it', () => {
  const [exact, near, paraphrase, unrelated] = lab.pairs;
  assert.equal(exact.exact, 1);
  assert.equal(exact.estimate, 1);
  assert.ok(close(near.exact, 90 / 110));
  assert.ok(close(paraphrase.exact, 70 / 130));
  assert.ok(close(unrelated.exact, 5 / 195));
  for (const pair of lab.pairs) {
    assert.ok(Math.abs(pair.error) < 3 * Math.max(pair.stdErr, 0.01), pair.label);
  }
  assert.ok(close(near.estimate, 0.836, 0.002));
  assert.ok(close(paraphrase.estimate, 0.492, 0.002));
  assert.ok(close(minHashStdErr(0.5, 100), 0.05));
});

test('LSH banding candidate probability separates near-duplicates from unrelated', () => {
  assert.ok(lshCandidateProb(90 / 110, 16, 4) > 0.999);
  assert.ok(close(lshCandidateProb(70 / 130, 16, 4), 0.755, 0.002));
  assert.ok(lshCandidateProb(5 / 195, 16, 4) < 0.001);
  assert.equal(lshCandidateProb(0, 16, 4), 0);
  assert.equal(lshCandidateProb(1, 16, 4), 1);
});

test('dedup threshold decides whether paraphrase copies survive', () => {
  assert.equal(lab.dedup80.total, 200);
  assert.equal(lab.dedup80.kept, 140);
  assert.deepEqual(lab.dedup80.removedByKind, { 'exact copy': 30, 'near copy': 30 });
  assert.equal(lab.dedup80.keptParaphrases, 20);
  assert.equal(lab.dedup40.kept, 120);
  assert.equal(lab.dedup40.keptParaphrases, 0);
  assert.equal(dedupCorpus(1).kept, 170);
});

test('contamination inflates the expected score by exactly c(1 - skill)', () => {
  assert.ok(close(lab.contaminated.expected, 0.72));
  assert.ok(close(lab.contaminated.inflation, 0.12));
  assert.equal(lab.contaminated.contaminated, 60);
  assert.ok(close(lab.contaminated.seededScore, 0.705));
  assert.ok(close(contamination({ fraction: 0 }).expected, TOY.trueSkill));
  assert.ok(close(contamination({ fraction: 1 }).expected, 1));
});

test('decontamination shrinks but does not erase inflation', () => {
  assert.ok(close(lab.cleaned.residualFraction, 0.0432, 0.0002));
  assert.ok(close(lab.cleaned.expected, 0.617, 0.001));
  assert.ok(lab.cleaned.inflation > 0.015);
  assert.ok(close(lab.cleaned.remainingFraction, 0.695));
});

test('quality filter trades junk removal against tail retention', () => {
  const [, mild, shipped, aggressive] = lab.filterSweep;
  assert.equal(mild.kept, 816);
  assert.ok(close(mild.junkShare, 0.167, 0.002));
  assert.ok(close(mild.tailRetained, 0.9, 0.01));
  assert.equal(shipped.kept, 577);
  assert.ok(close(shipped.junkShare, 0.047, 0.002));
  assert.ok(close(shipped.tailRetained, 0.5, 0.01));
  assert.equal(aggressive.kept, 270);
  assert.equal(aggressive.junkShare, 0);
  assert.ok(close(aggressive.tailRetained, 0.1, 0.01));
  assert.ok(aggressive.topicEntropy < shipped.topicEntropy);
  assert.ok(mild.topicEntropy > lab.filterSweep[0].topicEntropy);
});

test('repeated epochs saturate far below fresh data', () => {
  assert.ok(close(repeatedData(1).effectiveMultiplier, 1));
  assert.ok(close(repeatedData(4).effectiveMultiplier, 1.875));
  assert.ok(close(repeatedData(4).valueRatio, 0.46875));
  assert.ok(close(repeatedData(16).effectiveMultiplier, 2, 0.001));
  assert.equal(repeatedData(4).ceiling, 2);
});

test('recursive synthetic data loses the tail; real mix and pure resampling do not', () => {
  const start = lab.collapse.history[0];
  const end = lab.collapse.history[10];
  assert.equal(start.support, 24);
  assert.ok(close(start.tailMass, 0.152, 0.001));
  assert.equal(end.support, 11);
  assert.ok(close(end.tailMass, 0.027, 0.001));
  assert.ok(end.entropy < start.entropy - 1.8);
  const mixedEnd = lab.collapseMixed.history[10];
  assert.equal(mixedEnd.support, 24);
  assert.ok(close(mixedEnd.tailMass, 0.104, 0.001));
  const pureEnd = lab.collapsePureResample.history[10];
  assert.equal(pureEnd.support, 21);
  assert.ok(pureEnd.entropy > 3.4);
});

test('collapse is seeded and reproducible', () => {
  const again = syntheticCollapse({ generations: 10, realMix: 0 });
  assert.deepEqual(again.history[10].distribution, lab.collapse.history[10].distribution);
});

test('undefined and invalid inputs throw instead of fabricating numbers', () => {
  assert.throws(() => jaccard([], []), /undefined/);
  assert.throws(() => minHashSignature([]), /undefined/);
  assert.throws(() => minHashEstimate([], []), /non-empty/);
  assert.throws(() => dedupCorpus(1.5), /\[0, 1\]/);
  assert.throws(() => contamination({ fraction: -0.1 }), /\[0, 1\]/);
  assert.throws(() => qualityFilter(1), /kept nothing/);
  assert.throws(() => repeatedData(0), /positive integer/);
  assert.throws(() => syntheticCollapse({ generations: -1 }), /non-negative/);
  assert.throws(() => syntheticCollapse({ realMix: 2 }), /\[0, 1\]/);
  assert.throws(() => plantedPairs(0), /positive integer/);
});
