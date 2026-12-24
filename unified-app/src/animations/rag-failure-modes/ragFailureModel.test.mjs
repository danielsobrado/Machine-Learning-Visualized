import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FAULTS, diagnose, probeDeltas, runFault, signatureMatrix,
} from './ragFailureModel.js';

const at = (fault, extra = {}) => runFault({ fault, severity: 0.7, k: 5, ...extra });
const probe = (fault, id, extra = {}) => probeDeltas({ fault, severity: 0.7, k: 5, ...extra })
  .find((p) => p.id === id);

test('control ceilings are ordered and high', () => {
  const c = at('none');
  assert.ok(c.corpus >= c.chunk && c.chunk >= c.pool - 0.01);
  assert.ok(c.context > 0.9 && c.answer > 0.88 && c.citation > 0.82);
  assert.ok(c.answer <= c.context + 0.02, 'answer cannot beat context ceiling by much');
});

test('identical inputs: rerunning a fault is deterministic', () => {
  assert.deepEqual(at('injection'), at('injection'));
  assert.equal(signatureMatrix({ severity: 0.7, k: 5 }).length, FAULTS.length);
});

test('missing and stale share answer rate but differ in wrong answers', () => {
  const missing = at('missing');
  const stale = at('stale');
  assert.ok(Math.abs(missing.answer - stale.answer) < 0.05);
  assert.ok(stale.wrong > missing.wrong + 0.3, 'stale text produces confident wrong answers');
  assert.ok(stale.staleInContext > 0.5);
  assert.ok(missing.abstain > stale.abstain + 0.3);
});

test('freshness filter cuts stale wrong answers without inventing correct ones', () => {
  const p = probe('stale', 'freshness');
  assert.ok(p.dWrong < -0.3);
  assert.ok(Math.abs(p.dAnswer) < 0.03);
});

test('chunk split: documents exist, intact chunks do not; overlap rescues', () => {
  const r = at('chunk-split');
  assert.equal(r.corpus, 1);
  assert.ok(r.chunk < 0.4);
  assert.ok(probe('chunk-split', 'overlap').dAnswer > 0.15);
  assert.ok(Math.abs(probe('missing', 'overlap').dAnswer) < 0.02);
});

test('vocabulary mismatch survives exact search, hybrid repairs it', () => {
  assert.ok(Math.abs(probe('vocab', 'exact-search').dAnswer) < 0.02);
  assert.ok(probe('vocab', 'hybrid').dAnswer > 0.3);
});

test('ANN loss is repaired by exact search, not by hybrid scoring', () => {
  const r = at('ann');
  assert.ok(r.pool < r.chunk - 0.08);
  assert.ok(probe('ann', 'exact-search').dAnswer > 0.05);
  assert.ok(Math.abs(probe('ann', 'hybrid').dAnswer) < 0.02);
});

test('truncation and crowding collapse context below pool; targeted probes repair', () => {
  const trunc = at('truncation');
  assert.ok(trunc.pool > 0.95 && trunc.context < trunc.pool - 0.3);
  assert.ok(probe('truncation', 'larger-k').dAnswer > 0.25);
  const crowd = at('crowding');
  assert.ok(crowd.duplicateShare > 0.4);
  assert.ok(probe('crowding', 'dedup').dAnswer > 0.05);
  assert.ok(Math.abs(probe('truncation', 'dedup').dAnswer) < 0.02);
});

test('lost-in-the-middle: evidence present, reorder repairs, larger k hurts', () => {
  const r = at('lost-middle');
  assert.ok(r.context > 0.9 && r.answer < 0.5);
  assert.ok(probe('lost-middle', 'reorder').dAnswer > 0.3);
  assert.ok(probe('lost-middle', 'larger-k').dAnswer < 0, 'more context dilutes further');
});

test('injection: larger k hurts, evidence-only hierarchy repairs', () => {
  const r = at('injection');
  assert.ok(r.context > 0.9 && r.injectionInContext > 0.5 && r.wrong > 0.4);
  assert.ok(probe('injection', 'larger-k').dAnswer < 0);
  assert.ok(probe('injection', 'evidence-only').dAnswer > 0.3);
});

test('generator ignoring evidence survives oracle chunk, not evidence-only constraint', () => {
  const r = at('ignore');
  assert.ok(r.context > 0.9 && r.answer < 0.4);
  assert.ok(probe('ignore', 'oracle-chunk').dAnswer < 0.12);
  assert.ok(probe('ignore', 'evidence-only').dAnswer > 0.4);
});

test('citation mismatch: answers right, citations wrong, verifier repairs citations only', () => {
  const r = at('citation');
  assert.ok(r.answer > 0.88 && r.citation < r.answer - 0.4);
  const p = probe('citation', 'citation-verifier');
  assert.ok(p.dCitation > 0.4);
  assert.ok(Math.abs(p.dAnswer) < 0.02);
});

test('unanswerable: abstention is correct, oracle injection is not a valid fix', () => {
  const r = at('unanswerable');
  assert.ok(r.corpus < 0.4);
  assert.ok(probe('unanswerable', 'abstain').dAnswer > 0.1);
  assert.ok(probe('unanswerable', 'oracle-doc').dAnswer < probe('unanswerable', 'abstain').dAnswer);
  // Abstention threshold costs coverage on the control.
  assert.ok(probe('none', 'abstain').dAnswer <= 0);
});

test('bigger k does not fix a missing document', () => {
  assert.ok(probe('missing', 'larger-k').dAnswer < 0.05);
  assert.ok(probe('missing', 'oracle-doc').dAnswer > 0.5);
});

test('verdict localizes every fault at default settings', () => {
  const expected = {
    none: 'No material fault',
    missing: 'Corpus (document missing)',
    stale: 'Corpus freshness (stale evidence)',
    'chunk-split': 'Chunking (evidence split)',
    vocab: 'Retrieval scoring (vocabulary mismatch)',
    ann: 'Index (ANN recall)',
    truncation: 'Context packing (truncation / top-k)',
    crowding: 'Context packing (duplicate crowding)',
    'lost-middle': 'Context ordering (lost in the middle)',
    injection: 'Generation trust (prompt injection)',
    ignore: 'Generation (evidence ignored)',
    citation: 'Citation stage',
    unanswerable: 'Unanswerable queries / abstention',
  };
  for (const [fault, verdict] of Object.entries(expected)) {
    assert.equal(diagnose({ fault, severity: 0.7, k: 5 }).verdict, verdict, fault);
  }
});

test('verdicts stay localized at severity 1 and k=3', () => {
  for (const fault of ['missing', 'stale', 'chunk-split', 'vocab', 'truncation',
    'lost-middle', 'injection', 'ignore', 'citation', 'unanswerable']) {
    const v = diagnose({ fault, severity: 1, k: 5 }).verdict;
    assert.ok(!v.startsWith('Upstream') && !v.startsWith('Downstream'), `${fault}: ${v}`);
    const v3 = diagnose({ fault, severity: 0.7, k: 3 }).verdict;
    assert.ok(!v3.startsWith('Upstream') && !v3.startsWith('Downstream'), `${fault} k=3: ${v3}`);
  }
});
