import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decodeTensor } from '../components/showpieces/sims/asset.js';
import { learnMerges } from '../components/showpieces/sims/bytePairModel.js';
import { createInfluence } from '../components/showpieces/sims/influenceModel.js';
import { createJointDiffusion } from '../components/showpieces/sims/jointDiffusionModel.js';
import { createLatentDecoder, neighbourLabel } from '../components/showpieces/sims/latentDecoder.js';
import { createMaskedWriter, isConsistent } from '../components/showpieces/sims/maskedTextModel.js';
import { averageTravel, pairPoints, pairVelocity } from '../components/showpieces/sims/pairedFlowModel.js';
import { averageLength, landedShare, samplePaths } from '../components/showpieces/sims/samplerModel.js';
import { corruptSpans } from '../components/showpieces/sims/spanCorruptionModel.js';
import { flowRows } from '../components/showpieces/sims/tileText.js';
import { createRandom } from '../components/terrain/terrainModel.js';

const asset = (name) => JSON.parse(fs.readFileSync(new URL(`../components/showpieces/assets/${name}.json`, import.meta.url), 'utf8'));

test('every sampler lands on the data and the random one travels furthest', () => {
  const runs = Object.fromEntries(['ddpm', 'ddim', 'flow'].map((method) => [method, samplePaths({ method, steps: 40, count: 300, seed: 3 })]));
  Object.entries(runs).forEach(([method, paths]) => assert.ok(landedShare(paths.map((path) => path.at(-1))) > 0.9, method));
  assert.ok(averageLength(runs.ddpm) > averageLength(runs.ddim) * 3);
});

test('near pairing shortens travel and a lone pair sets the velocity', () => {
  const random = createRandom(1);
  const cloud = () => Float32Array.from({ length: 200 }, () => random());
  const [from, to] = [cloud(), cloud()];
  assert.ok(averageTravel(pairPoints(from, to, 'nearest', 1, 20)) < averageTravel(pairPoints(from, to, 'random', 1, 20)) * 0.6);
  assert.deepEqual(pairVelocity([0.5, 0.5], 0.5, Float32Array.of(0, 0, 1, 1), 0.1), [1, 1]);
});

test('influence spreads one pixel per convolution and everywhere after attention', () => {
  const [unet, dit] = createInfluence(5).measure(8, 8);
  assert.equal(Math.round(unet[1].reach * 256), 9);
  assert.equal(Math.round(unet[2].reach * 256), 25);
  assert.equal(Math.round(dit[1].reach * 16), 1);
  assert.equal(dit[2].reach, 1);
});

test('merges take the most common pair first and never lose letters', () => {
  const frames = learnMerges('low lower lowest', 10);
  assert.deepEqual(frames[1].pair, ['l', 'o']);
  frames.forEach(({ words }) => assert.equal(words.map((word) => word.join('')).join(' '), 'low lower lowest'));
});

test('span corruption keeps every word exactly once', () => {
  const words = Array.from({ length: 17 }, (_, index) => `w${index}`);
  for (let seed = 1; seed < 40; seed += 1) {
    const { input, target, runs } = corruptSpans(words, { rate: 0.3, span: 2, seed });
    const seen = [...input, ...target].flatMap(({ word }) => (word === undefined ? [] : [word])).sort((a, b) => a - b);
    assert.deepEqual(seen, words.map((_, index) => index));
    assert.equal(target.at(-1).sentinel, runs);
  }
});

test('tiles never leave the wall', () => {
  const widths = [0.5, 0.8, 0.3, 0.9, 0.4];
  const { spots } = flowRows(widths, { maxWidth: 1.4, gap: 0.05, rowGap: 0.3 });
  spots.forEach(({ x }, index) => assert.ok(Math.abs(x) + widths[index] / 2 <= 0.7 + 1e-9));
});

test('decoded codes look like the digits encoded nearby', () => {
  const vae = asset('vae');
  const decode = createLatentDecoder(vae);
  const means = decodeTensor(vae.means);
  const picture = decode([means[0], means[1]]);
  assert.equal(picture.length, 64);
  assert.ok(picture.every((value) => value >= 0 && value <= 1));
  assert.ok(vae.labels.includes(neighbourLabel([means[0], means[1]], means, vae.labels, 9)));
});

test('writing one word at a time fits together, writing all at once does not', () => {
  const masked = asset('masked-text');
  const writer = createMaskedWriter(masked);
  const share = (passes) => {
    const random = createRandom(11);
    return Array.from({ length: 40 }, () => isConsistent(writer.write(passes, random).words, masked.rules)).filter(Boolean).length / 40;
  };
  assert.ok(share(8) > 0.9);
  assert.ok(share(1) < 0.1);
});

test('the miniature SD3 paints the digit it was asked for', () => {
  const model = createJointDiffusion(asset('mini-sd3'));
  const digits = asset('digits');
  const images = decodeTensor(digits.images);
  const average = Array.from({ length: 10 }, () => new Float32Array(64));
  const counts = new Array(10).fill(0);
  digits.labels.forEach((label, row) => {
    counts[label] += 1;
    average[label].forEach((_, pixel) => { average[label][pixel] += images[row * 64 + pixel]; });
  });
  const closest = (word, seed) => {
    const { picture } = model.startRun({ word, guidance: 2.5, steps: 24, seed }).frame(24);
    const pixels = new Float32Array(64);
    picture.forEach((patch, position) => patch.forEach((value, k) => { pixels[model.pixelIndex(position, k)] = (value + 1) / 2; }));
    const distances = average.map((sum, label) => sum.reduce((total, value, pixel) => total + (value / counts[label] - pixels[pixel]) ** 2, 0));
    return model.words[distances.indexOf(Math.min(...distances))];
  };
  const right = model.words.flatMap((word) => [1, 2].map((seed) => closest(word, seed) === word));
  assert.ok(right.filter(Boolean).length >= right.length * 0.8, `${right.filter(Boolean).length} of ${right.length}`);
});
