import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from 'js-yaml';
import { decodeTensor } from '../components/showpieces/sims/asset.js';
import { fitPca, orthonormalise, reconstruct } from '../components/showpieces/sims/digitPcaModel.js';
import { createLexicon } from '../components/showpieces/sims/embeddingModel.js';
import { createMaze } from '../components/showpieces/sims/mazeModel.js';
import { createSorter } from '../components/showpieces/sims/sorterModel.js';

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const config = load(read('../config/showpieces.yaml'));
const asset = (name) => JSON.parse(read(`../components/showpieces/assets/${name}.json`));

test('the shipped transformer sorts letters in JavaScript as it did in training', () => {
  const sorter = createSorter(asset('sorter'));
  ['learning', 'zebra', 'attends', 'aaab', 'qwerty', 'model', 'ba'].forEach((word) => {
    const { output, letters } = sorter.run(word);
    assert.equal(output, [...letters].sort().join(''), word);
  });
  const { steps } = sorter.run('learning');
  steps.at(-1).attention.flat(2).forEach((row) => {
    assert.ok(Math.abs(row.reduce((sum, weight) => sum + weight, 0) - 1) < 1e-6);
  });
});

test('each configured analogy resolves to the expected word in all 100 dimensions', () => {
  const lexicon = createLexicon(asset('glove'));
  const expected = { royal: 'queen', capital: 'tokyo', tense: 'swam', compare: 'smaller' };
  Object.entries(config.embeddings.sim.analogies).forEach(([id, relation]) => {
    assert.equal(lexicon.analogy(relation).ranked[0].word, expected[id]);
  });
  assert.ok(lexicon.neighbours(lexicon.indexOf('coffee'), 5).some(({ word }) => word === 'tea'));
});

test('digit PCA is orthonormal, ordered, and lossless with every component', () => {
  const { images: tensor, side } = asset('digits');
  const images = decodeTensor(tensor);
  const pca = fitPca(images, side * side);
  const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
  assert.ok(Math.abs(dot(pca.components[0], pca.components[0]) - 1) < 1e-9);
  assert.ok(Math.abs(dot(pca.components[0], pca.components[1])) < 1e-9);
  pca.variances.slice(1).forEach((value, index) => assert.ok(value <= pca.variances[index] + 1e-12));
  const restored = reconstruct(pca, side * side);
  assert.ok(images.every((value, index) => Math.abs(value - restored[index]) < 1e-6));
  const [first, second] = orthonormalise([[1, 1, 0], [1, 0, 0]]);
  assert.ok(Math.abs(dot(first, second)) < 1e-12);
});

test('the maze agent finds a route within its attempts and adapts to a new wall', () => {
  const { sim, controls } = config['q-learning'];
  const params = Object.fromEntries(controls.filter(({ type }) => type === 'range').map(({ id, value }) => [id, value]));
  const maze = createMaze(sim);
  while (maze.episode() < sim.episodes) maze.advance(params);
  const route = maze.plan();
  assert.ok(route, 'no route learned');

  const [row, column] = route[Math.floor(route.length / 2)];
  assert.ok(maze.toggleWall(row, column));
  const limit = maze.episode() + sim.relearnEpisodes;
  while (maze.episode() < limit) maze.advance(params);
  const detour = maze.plan();
  assert.ok(!detour || detour.every(([r, c]) => r !== row || c !== column));
});
