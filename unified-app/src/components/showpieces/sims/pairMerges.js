import { hashSeed } from '../../terrain/terrainModel.js';
import { createBoxField } from './boxField.js';
import { displayToken, planMerges } from '../../../animations/tokenizer-bpe/bpeModel.js';
import { createOrbit } from './camera.js';
import { beginOverlay, beginScene, blend, rgbPalette, smooth } from './scene.js';
import { addTile, flowRows, wallWidth, wallZoom, writeOnTile } from './tileText.js';

const TOKEN_COLOURS = ['gold', 'mint', 'violet', 'coral', 'sky', 'rose', 'lime', 'orchid'];

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const boxes = createBoxField(gl, config.maxLetters);
  let params = initialParams;
  let frames;
  let time = 0;
  let clock = 0;
  let size = { width: 16, height: 10 };
  let layout;

  const arrange = () => {
    const { spots, rows } = flowRows(frames[0].words.map((word) => word.length * config.letter), {
      maxWidth: wallWidth(size, config.wall), gap: config.letter * 0.9, rowGap: config.rowGap,
    });
    layout = { spots, middle: ((rows - 1) * config.rowGap) / 2, zoom: wallZoom(rows * config.rowGap, config.wall) };
  };
  const load = () => {
    const text = params.text.trim() ? params.text : config.fallback;
    frames = planMerges(text, params.merges ?? config.maxMerges);
    time = 0;
    arrange();
  };
  load();
  const last = () => Math.max(1, frames.length - 1);
  const frame = () => Math.min(frames.length - 1, Math.floor(time + 1e-6));
  const tokenCount = (index) => frames[index].words.reduce((sum, word) => sum + word.length, 0);
  const tokenColour = (token) => (token.length === 1
    ? blend(colours.night, colours.steel, 0.7)
    : colours[TOKEN_COLOURS[hashSeed(token) % TOKEN_COLOURS.length]]);
  const depthOf = (token) => config.depth * (0.5 + 0.55 * (token.length - 1));

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
      arrange();
    },
    setParams(next) {
      if (JSON.stringify(next) === JSON.stringify(params)) return;
      params = next;
      load();
    },
    restart() { time = 0; },
    finish() { time = last(); },
    progress: () => time / last(),
    seek(fraction) { time = fraction * last(); },
    update(seconds) {
      clock += seconds;
      time = Math.min(last(), time + seconds / config.secondsPerMerge);
      return time < last();
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ zoom: layout.zoom, yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const now = frame();
      const upcoming = frames[now + 1]?.pair;
      const phase = time - now;
      const joining = smooth((phase - 0.45) / 0.45);
      const written = [];
      boxes.clear();
      frames[now].words.forEach((word, index) => {
        const { x: middle, y } = layout.spots[index];
        let cursor = middle - (word.reduce((sum, token) => sum + token.length, 0) * config.letter) / 2;
        for (let item = 0; item < word.length; item += 1) {
          const pairs = upcoming && word[item] === upcoming[0] && word[item + 1] === upcoming[1];
          const parts = pairs ? [word[item], word[item + 1]] : [word[item]];
          const whole = parts.join('');
          parts.forEach((token, part) => {
            const width = token.length * config.letter;
            const inset = config.letter * 0.1;
            // The gap between the two halves closes as they fuse.
            const left = cursor + (part === 1 ? inset * (1 - joining) : inset);
            const right = cursor + width - (pairs && part === 0 ? inset * (1 - joining) : inset);
            const mix = pairs ? joining : 0;
            const depth = depthOf(token) + (depthOf(whole) - depthOf(token)) * mix;
            const colour = blend(tokenColour(token), tokenColour(whole), mix);
            const excited = pairs ? smooth(phase / 0.3) * (1 - joining * 0.6) : 0;
            const tile = { x: (left + right) / 2, y: y + layout.middle, width: right - left, height: config.height, depth };
            addTile(boxes, { ...tile, colour: blend(colour, [1, 1, 1], excited * 0.45), glow: 0.15 + excited });
            const shown = displayToken(token);
            const letters = shown.length === token.length ? [...shown] : Array(token.length).fill('·');
            letters.forEach((letter, k) => written.push({ text: letter, x: cursor + (k + 0.5) * config.letter, y: tile.y, height: config.height, depth }));
            cursor += width;
          });
          if (pairs) item += 1;
        }
      });
      beginScene(gl, colours.night);
      boxes.draw(view);
      beginOverlay(context, size);
      written.forEach((letter) => writeOnTile(context, orbit, { ...letter, colour: '#ffffff', night: palette.night, fontFamily }));
    },
    readouts() {
      const now = frame();
      const next = frames[now + 1];
      return [
        { label: 'Tokens', value: `${tokenCount(now)}, was ${tokenCount(0)}` },
        { label: 'Merges learned', value: `${now} of ${frames.length - 1}` },
        { label: 'Most common pair', value: next ? `${next.pair[0]} + ${next.pair[1]}, ${next.count} times` : 'Nothing repeats' },
      ];
    },
    dispose: () => boxes.dispose(),
  };
}
