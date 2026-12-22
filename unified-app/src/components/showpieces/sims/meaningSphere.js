import asset from '../assets/clip.json';
import { decodeTensor } from './asset.js';
import { createOrbit } from './camera.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, clamp01, drawLabel, rgbPalette } from './scene.js';
import { createSpriteCloud } from './spriteCloud.js';

const SIDE = 8;
const LABEL_COLOURS = ['gold', 'rose', 'mint', 'ice', 'violet', 'coral', 'sky', 'paper', 'lime', 'orchid'];
const CIRCLE_SEGMENTS = 48;

export function createSimulation({ gl, context, fontFamily, config, palette }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const { labels, words, steps, accuracy } = asset;
  const paths = { pictures: decodeTensor(asset.picturePath), words: decodeTensor(asset.wordPath) };
  const sprites = createSpriteCloud(gl, { side: SIDE, count: labels.length });
  sprites.setPictures(decodeTensor(asset.images));
  sprites.setColours(labels.map((label) => colours[LABEL_COLOURS[label]]));
  const lines = createRibbonField(gl, CIRCLE_SEGMENTS * 3 + labels.length);
  const last = steps.length - 1;
  let time = 0;
  let clock = 0;
  let size = null;

  const onSphere = (path, count, item, radius) => {
    const frame = Math.min(last - 1, Math.floor(time));
    const mix = time - frame;
    const spot = [0, 1, 2].map((axis) => {
      const from = path[(frame * count + item) * 3 + axis];
      return from + (path[((frame + 1) * count + item) * 3 + axis] - from) * mix;
    });
    const length = Math.hypot(...spot) || 1;
    return spot.map((value) => (value / length) * radius);
  };
  const wordAt = (word, radius) => onSphere(paths.words, words.length, word, radius);
  const similarity = () => labels.reduce((sum, label, index) => {
    const picture = onSphere(paths.pictures, labels.length, index, 1);
    const word = wordAt(label, 1);
    return sum + picture.reduce((inner, value, axis) => inner + value * word[axis], 0);
  }, 0) / labels.length;

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams() {},
    restart() { time = 0; },
    finish() { time = last; },
    progress: () => time / last,
    seek(fraction) { time = fraction * last; },
    update(seconds) {
      clock += seconds;
      time = Math.min(last, time + (seconds * last) / config.seconds);
      return true;
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: clock * config.camera.spin });
      labels.forEach((_, index) => sprites.positions.set(onSphere(paths.pictures, labels.length, index, config.radius), index * 3));
      lines.clear();
      for (let segment = 0; segment < CIRCLE_SEGMENTS; segment += 1) {
        const [a, b] = [segment, segment + 1].map((value) => (value / CIRCLE_SEGMENTS) * Math.PI * 2);
        [(t) => [Math.cos(t), 0, Math.sin(t)], (t) => [Math.cos(t), Math.sin(t), 0], (t) => [0, Math.cos(t), Math.sin(t)]].forEach((circle) => lines.add({
          from: circle(a).map((value) => value * config.radius), to: circle(b).map((value) => value * config.radius), colour: colours.steel, alpha: 0.28, width: 1.2,
        }));
      }
      labels.forEach((label, index) => {
        if (index % config.threadEvery) return;
        lines.add({
          from: onSphere(paths.pictures, labels.length, index, config.radius), to: wordAt(label, config.radius * 1.08), colour: colours[LABEL_COLOURS[label]], alpha: 0.3, width: 1.4,
        });
      });
      beginScene(gl, colours.night);
      lines.draw(view, { time: clock, pixelRatio: size.pixelRatio });
      const centre = Math.hypot(...view.eye);
      sprites.draw(view, { size: config.spriteSize * size.pixelRatio * Math.min(1, size.height / 560), fog: [centre - config.radius, centre + config.radius * 1.25] });

      beginOverlay(context, size);
      words
        .map((word, index) => ({ word, index, spot: orbit.project(wordAt(index, config.radius * 1.14)) }))
        .sort((left, right) => right.spot[2] - left.spot[2])
        .forEach(({ word, index, spot: [x, y, depth] }) => drawLabel(context, word, x, y, {
          font: `740 ${Math.round(22 - clamp01((depth - centre) / config.radius) * 8)}px ${fontFamily}`,
          night: palette.night,
          colour: palette[LABEL_COLOURS[index]],
          alpha: 0.35 + 0.65 * clamp01(0.5 - (depth - centre) / (config.radius * 1.2)),
        }));
    },
    readouts() {
      const frame = Math.min(last, Math.round(time));
      return [
        { label: 'Training step', value: steps[frame].toLocaleString('en') },
        { label: 'Closest word is right', value: `${Math.round(accuracy[frame] * 100)}%` },
        { label: 'Picture and word agree', value: similarity().toFixed(2) },
      ];
    },
    dispose() {
      sprites.dispose();
      lines.dispose();
    },
  };
}
