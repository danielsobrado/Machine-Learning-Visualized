import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SCENARIOS, buildCausalDiscoveryLab, equivalenceClass, fisherZ,
  interventionalCovariance, partialCorrelation, populationCovariance,
  replicateStudy, runPc, scoreRun,
} from './causalDiscoveryModel.js';

const lab = buildCausalDiscoveryLab();
const main = SCENARIOS.main;

test('population covariance of the planted SEM is exact', () => {
  const cov = populationCovariance(main);
  assert.ok(Math.abs(cov[0][1] - 0.8) < 1e-12);
  assert.ok(Math.abs(cov[0][2]) < 1e-12); // A independent of C
  assert.ok(Math.abs(cov[1][2]) < 1e-12); // B independent of C marginally
  assert.ok(Math.abs(cov[0][3] - 0.72) < 1e-12);
  // Conditioning on the collider D creates B-C dependence; conditioning
  // on the chain B removes A-D dependence.
  assert.ok(Math.abs(partialCorrelation(cov, 1, 2, [3])) > 0.3);
  assert.ok(Math.abs(partialCorrelation(cov, 0, 3, [1])) < 1e-12);
});

test('population PC recovers the CPDAG: v-structure compelled, A-B not', () => {
  const { population } = lab;
  assert.deepEqual(population.skeleton, [[0, 1], [1, 3], [2, 3]]);
  assert.deepEqual(population.directed, [[1, 3], [2, 3]]);
  assert.deepEqual(population.undirected, [[0, 1]]);
  assert.deepEqual(population.vStructures, [[1, 3, 2]]);
  assert.deepEqual(population.sepsets.get('0-3'), [1]);
  assert.deepEqual(population.sepsets.get('1-2'), []);
  assert.equal(lab.populationScore.precision, 1);
  assert.equal(lab.populationScore.recall, 1);
});

test('equivalence class has exactly two members differing on A-B', () => {
  assert.equal(lab.equivalenceClass.length, 2);
  const abDirections = lab.equivalenceClass.map(
    (member) => member.find(([i, j]) => (i === 0 && j === 1) || (i === 1 && j === 0)).join('->'),
  );
  assert.deepEqual(abDirections.sort(), ['0->1', '1->0']);
  // Every member keeps the compelled v-structure.
  lab.equivalenceClass.forEach((member) => {
    assert.ok(member.some(([i, j]) => i === 1 && j === 3));
    assert.ok(member.some(([i, j]) => i === 2 && j === 3));
  });
  // Brute force agrees when called directly.
  assert.equal(equivalenceClass([[0, 1], [1, 3], [2, 3]], [[1, 3, 2]], 4).length, 2);
  // A bare path with no v-structure has three equivalent orientations
  // (all but the collider), the textbook chain/fork equivalence.
  assert.equal(equivalenceClass([[0, 1], [1, 2]], [], 3).length, 3);
});

test('shipped sample run (n=500, alpha=0.01, seed 7) recovers the CPDAG', () => {
  assert.deepEqual(lab.shipped.skeleton, [[0, 1], [1, 3], [2, 3]]);
  assert.deepEqual(lab.shipped.directed, [[1, 3], [2, 3]]);
  assert.deepEqual(lab.shipped.undirected, [[0, 1]]);
});

test('Fisher-z: p-value falls with n at fixed partial correlation', () => {
  const small = fisherZ(0.3, 50, 0);
  const large = fisherZ(0.3, 500, 0);
  assert.ok(large.pValue < small.pValue);
  assert.ok(Math.abs(fisherZ(0, 500, 1).pValue - 1) < 1e-6);
});

test('replicates: small n loses edges, large alpha keeps spurious ones', () => {
  const [smallN, shipped, hugeN, bigAlpha, tinyAlpha] = lab.studies;
  assert.equal(shipped.exactSkeletonRate, 1);
  assert.ok(Math.abs(shipped.orientationAccuracy - 2 / 3) < 1e-9);
  assert.ok(smallN.recall < 0.95, `recall ${smallN.recall}`);
  assert.ok(smallN.exactSkeletonRate < 0.85);
  assert.ok(smallN.compelledWrongPerRun > 0.1);
  // Fixed alpha does not vanish with n: spurious edges persist at n=5000.
  assert.ok(hugeN.precision < 1 && hugeN.exactSkeletonRate < 1);
  assert.ok(bigAlpha.precision < 0.96, `precision ${bigAlpha.precision}`);
  assert.ok(bigAlpha.exactSkeletonRate < shipped.exactSkeletonRate);
  // Tiny alpha at small n deletes true edges instead.
  assert.ok(tinyAlpha.recall < 0.6, `recall ${tinyAlpha.recall}`);
});

test('faithfulness violation: cancelling paths hide a real edge', () => {
  assert.ok(Math.abs(lab.faithfulness.covAC) < 1e-12);
  // Given B the dependence is plainly there, but PC deleted A-C at level 0
  // and never re-adds it.
  assert.ok(Math.abs(lab.faithfulness.partialACgivenB + 0.447) < 0.001);
  assert.deepEqual(lab.faithfulness.pc.skeleton, [[0, 1], [1, 2]]);
  assert.equal(lab.faithfulness.score.recall, 2 / 3);
  // Worse, the empty sepset manufactures a v-structure A -> B <- C,
  // compelling C -> B against the truth.
  assert.ok(lab.faithfulness.pc.directed.some(([i, j]) => i === 2 && j === 1));
  assert.equal(lab.faithfulness.score.compelledWrong, 1);
});

test('latent confounder: PC keeps a spurious edge it cannot remove', () => {
  assert.ok(Math.abs(lab.latent.covXY - 0.81) < 1e-12);
  assert.deepEqual(lab.latent.pc.skeleton, [[0, 1], [1, 2]]);
  assert.equal(lab.latent.score.precision, 0.5);
  assert.equal(lab.latent.pc.directed.length, 0);
});

test('do(B) breaks the equivalence: A-B dependence vanishes', () => {
  const doCov = interventionalCovariance();
  assert.ok(Math.abs(lab.intervention.obsCovAB - 0.8) < 1e-12);
  assert.ok(Math.abs(doCov[0][1]) < 1e-12);
  // B still drives D under intervention, with the structural coefficient.
  assert.ok(Math.abs(doCov[1][3] - 0.9) < 1e-12);
});

test('sample PC is seeded and reproducible', () => {
  const a = runPc(main, { n: 200, alpha: 0.01, seed: 42 });
  const b = runPc(main, { n: 200, alpha: 0.01, seed: 42 });
  assert.deepEqual(a.skeleton, b.skeleton);
  assert.deepEqual(a.directed, b.directed);
  const study = replicateStudy(main, { n: 500, alpha: 0.01, replicates: 20 });
  assert.ok(study.precision > 0.9);
  assert.equal(scoreRun(main, a).truth, 3);
});
