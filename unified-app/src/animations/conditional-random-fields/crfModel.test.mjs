import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GOLD, HERO_EMISSIONS, LABELS, TOY, bruteForce, buildCrfLab, forwardBackward,
  generateCorpus, gradient, independentDecode, invalidPositions, isValidBIO,
  labelBiasDemo, marginalDecode, sequenceScore, viterbi,
} from './crfModel.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('forward-backward partition and marginals match brute force over all 5^8 sequences', () => {
  const fb = forwardBackward(HERO_EMISSIONS);
  const brute = bruteForce(HERO_EMISSIONS);
  assert.ok(close(fb.logZ, brute.logZ, 1e-9), `${fb.logZ} vs ${brute.logZ}`);
  assert.ok(close(brute.probabilitySum, 1, 1e-9));
  fb.marginals.forEach((row, t) => {
    assert.ok(close(row.reduce((s, v) => s + v, 0), 1, 1e-9), `marginal row ${t} sums to 1`);
    row.forEach((p, j) => assert.ok(close(p, brute.marginals[t][j], 1e-9),
      `marginal[${t}][${LABELS[j]}] ${p} vs brute ${brute.marginals[t][j]}`));
  });
  // Pair marginals marginalise back to node marginals.
  fb.pairMarginals.forEach((pair, t) => {
    for (let i = 0; i < LABELS.length; i += 1) {
      const rowSum = pair[i].reduce((s, v) => s + v, 0);
      assert.ok(close(rowSum, fb.marginals[t][i], 1e-9), `pair row ${t},${i}`);
    }
    for (let j = 0; j < LABELS.length; j += 1) {
      const colSum = pair.reduce((s, row) => s + row[j], 0);
      assert.ok(close(colSum, fb.marginals[t + 1][j], 1e-9), `pair col ${t},${j}`);
    }
  });
});

test('hero: independent and marginal decodes are invalid BIO, Viterbi is gold', () => {
  const independent = independentDecode(HERO_EMISSIONS);
  assert.deepEqual(independent.map((i) => LABELS[i]),
    ['B-PER', 'I-PER', 'O', 'O', 'B-LOC', 'I-PER', 'I-PER', 'I-PER']);
  assert.equal(isValidBIO(independent), false);
  assert.deepEqual(invalidPositions(independent), [5]); // Joao I-PER then continues the phantom entity

  const marginal = marginalDecode(HERO_EMISSIONS);
  assert.equal(marginal[5], 2, 'marginal decode picks I-PER at "with"');
  assert.equal(isValidBIO(marginal), false);
  assert.deepEqual(invalidPositions(marginal), [5]);

  const best = viterbi(HERO_EMISSIONS);
  assert.deepEqual(best.path, GOLD);
  assert.ok(close(best.score, sequenceScore(HERO_EMISSIONS, GOLD)));
  assert.deepEqual(bruteForce(HERO_EMISSIONS).bestPath, GOLD);
  // Marginal at "with" really does favour I-PER over O, mixing worlds
  // where Lisbon is B-PER (marginal 0.414) with worlds where it is B-LOC.
  const { marginals } = forwardBackward(HERO_EMISSIONS);
  assert.ok(marginals[5][2] > marginals[5][0]);
  assert.ok(marginals[4][1] > 0.4 && marginals[4][3] > marginals[4][1]);
});

test('gradient is empirical minus expected counts', () => {
  const g = gradient(HERO_EMISSIONS, GOLD);
  const { pairMarginals, marginals } = forwardBackward(HERO_EMISSIONS);
  // B-PER -> I-PER occurs twice in gold.
  const expected = pairMarginals.reduce((s, pair) => s + pair[1][2], 0);
  assert.ok(close(g.transition[1][2], 2 - expected, 1e-12));
  assert.ok(g.transition[1][2] > 0, 'under-used gold transition gets positive gradient');
  // O -> I-PER never occurs in gold: gradient is minus its expected count.
  assert.ok(g.transition[0][2] < 0);
  // Emission gradient at "with": gold O is under-predicted, I-PER over.
  assert.ok(close(g.emission[5][0], 1 - marginals[5][0], 1e-12));
  assert.ok(g.emission[5][0] > 0.6 && g.emission[5][2] < -0.4);
  assert.ok(close(g.goldProbability, Math.exp(g.logLikelihood), 1e-12));
  assert.ok(g.goldProbability > 0.08 && g.goldProbability < 0.09);
});

test('seeded corpus: structure fixes validity, marginal wins tokens, Viterbi wins exact', () => {
  const lab = buildCrfLab();
  const { independent, viterbi: vit, marginal } = lab.corpusStats;
  assert.ok(independent.invalidRate > 0.65, `independent invalid ${independent.invalidRate}`);
  assert.equal(vit.invalidRate, 0);
  assert.ok(marginal.invalidRate > 0 && marginal.invalidRate < 0.05);
  assert.ok(vit.tokenAccuracy > independent.tokenAccuracy + 0.05);
  assert.ok(marginal.tokenAccuracy > vit.tokenAccuracy,
    'marginal decoding maximises expected per-token accuracy');
  assert.ok(vit.exactMatch > marginal.exactMatch,
    'Viterbi maximises whole-sequence probability');
  assert.ok(lab.corpusStats.marginalViterbiDivergence > 0.2);
  // Held-out seed tells the same story.
  assert.ok(lab.heldOutStats.independent.invalidRate > 0.6);
  assert.equal(lab.heldOutStats.viterbi.invalidRate, 0);
});

test('transition scale sweep: none is independent argmax, too much drowns emissions', () => {
  const lab = buildCrfLab();
  const byScale = Object.fromEntries(lab.sweep.map((r) => [r.transitionScale, r]));
  assert.ok(close(byScale[0].invalidRate, lab.corpusStats.independent.invalidRate));
  assert.ok(close(byScale[0].tokenAccuracy, lab.corpusStats.independent.tokenAccuracy));
  assert.ok(byScale[0.5].tokenAccuracy > byScale[1].tokenAccuracy);
  assert.ok(byScale[2.5].tokenAccuracy < byScale[1].tokenAccuracy - 0.15);
  assert.ok(byScale[2.5].exactMatch < 0.25);
});

test('training transitions by empirical-minus-expected gradient generalises held-out', () => {
  const lab = buildCrfLab();
  const first = lab.trained.history[0];
  const last = lab.trained.history.at(-1);
  assert.equal(last.step, TOY.trainSteps);
  assert.ok(last.logLikelihood > first.logLikelihood + 1.2);
  assert.ok(last.tokenAccuracy > 0.97);
  assert.ok(lab.trainedHeldOut.tokenAccuracy > lab.plantedHeldOut.tokenAccuracy + 0.07);
  assert.ok(lab.trainedHeldOut.logLikelihood > lab.plantedHeldOut.logLikelihood + 1.2);
  assert.equal(lab.trainedHeldOut.invalidRate, 0);
  // Learned invalid transitions stay strongly negative, finitely.
  assert.ok(lab.trained.transitions[0][2] < -2.5);
  assert.ok(Number.isFinite(lab.trained.transitions[0][2]));
});

test('label bias: MEMM picks the mismatched deterministic path, CRF does not', () => {
  const demo = labelBiasDemo();
  assert.equal(demo.memm.picks, 'A');
  assert.ok(close(demo.memm.aPath, 0.5));
  assert.ok(demo.memm.bPath < 0.5 && demo.memm.bPath > 0.47);
  assert.equal(demo.crf.picks, 'B');
  assert.ok(demo.crf.bPath > 0.95);
  assert.ok(demo.crf.aPath < 0.01);
});

test('corpus generation is seeded and reproducible', () => {
  const a = generateCorpus(TOY.seed, 5);
  const b = generateCorpus(TOY.seed, 5);
  assert.deepEqual(a, b);
  const c = generateCorpus(TOY.heldOutSeed, 5);
  assert.notDeepEqual(a, c);
  a.forEach(({ gold }) => assert.ok(isValidBIO(gold)));
});
