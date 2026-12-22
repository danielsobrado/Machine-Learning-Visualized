import asset from '../assets/masked-text.json';
import { createRandom } from '../../terrain/terrainModel.js';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createMaskedWriter, isConsistent } from './maskedTextModel.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette, smooth } from './scene.js';
import { addTile, wallWidth, writeOnTile } from './tileText.js';

const COLUMNS = 4;

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const writer = createMaskedWriter(asset);
  const boxes = createBoxField(gl, writer.length * (config.candidates + 1));
  let params = initialParams;
  let random;
  let current;
  let tally;
  let time = 0;
  let clock = 0;
  let size = { width: 16, height: 10 };

  const passes = () => writer.length / Number(params.together);
  const next = () => {
    current = writer.write(passes(), random);
    time = 0;
  };
  const begin = () => {
    random = createRandom(config.seed);
    tally = { made: 0, good: 0 };
    next();
  };
  begin();
  const score = () => {
    tally.made += 1;
    tally.good += isConsistent(current.words, asset.rules) ? 1 : 0;
  };
  // A finished sentence stays readable for `rest` passes' worth of time.
  const duration = () => passes() * config.secondsPerPass;
  const over = () => tally.made >= config.sentences;

  return {
    resize(nextSize) {
      size = nextSize;
      orbit.resize(nextSize);
    },
    setParams(nextParams) {
      params = nextParams;
      begin();
    },
    restart: begin,
    finish() {
      while (!over()) {
        next();
        score();
      }
      time = duration() + config.restSeconds;
    },
    update(seconds) {
      clock += seconds;
      const before = time;
      time += seconds;
      if (before < duration() && time >= duration()) score();
      if (time >= duration() + config.restSeconds) {
        if (over()) return false;
        next();
      }
      return true;
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const slot = wallWidth(size, config.wall) / COLUMNS;
      const progress = Math.min(passes() - 1e-6, time / config.secondsPerPass);
      const pass = Math.floor(progress);
      const phase = progress - pass;
      const { tokens, probabilities, chosen } = current.frames[pass];
      const done = time >= duration();
      const good = done && isConsistent(current.words, asset.rules);
      const written = [];
      const notes = [];
      boxes.clear();
      for (let position = 0; position < writer.length; position += 1) {
        const x = ((position % COLUMNS) - (COLUMNS - 1) / 2) * slot;
        const y = (Math.floor(position / COLUMNS) ? -1 : 1) * config.rowOffset + config.rise;
        const landing = chosen.includes(position) ? smooth((phase - 0.55) / 0.3) : 0;
        const settled = tokens[position] !== writer.mask;
        const shown = settled ? 1 : landing;
        const finalColour = done ? (good ? colours.mint : colours.rose) : colours.gold;
        const tile = { x, y, width: slot * 0.92, height: config.height, depth: config.depth * (0.4 + 1.4 * shown) };
        addTile(boxes, { ...tile, colour: blend(blend(colours.night, colours.steel, 0.45), finalColour, shown * 0.85), glow: 0.1 + 0.5 * shown });
        const word = current.words[position];
        written.push({
          ...tile, text: shown > 0.4 ? word : 'hidden', colour: shown > 0.4 ? '#ffffff' : palette.steel, weight: shown > 0.4 ? 720 : 520,
          share: Math.min(config.fontShare, (slot * config.fitLetters) / (config.height * Math.max(6, word.length))),
        });
        if (shown > 0.99) continue;
        [...probabilities[position]]
          .map((chance, token) => ({ chance, token }))
          .sort((left, right) => right.chance - left.chance)
          .slice(0, config.candidates)
          .forEach(({ chance, token }, rank) => {
            const width = Math.max(0.012, chance * slot * 0.92);
            const top = y - config.height * 0.72 - (rank + 0.5) * config.candidateGap;
            addTile(boxes, { x: x - slot * 0.46 + width / 2, y: top, width, height: config.candidateGap * 0.72, depth: 0.03, colour: blend(colours.night, colours.sky, 0.4 + 0.6 * Math.sqrt(chance)), glow: chance * (1 - shown) });
            notes.push({ text: asset.vocabulary[token], x: x - slot * 0.43, y: top, alpha: (0.5 + 0.5 * Math.sqrt(chance)) * (1 - shown) });
          });
      }
      beginScene(gl, colours.night);
      boxes.draw(view);
      beginOverlay(context, size);
      written.forEach((tile) => writeOnTile(context, orbit, { ...tile, night: palette.night, fontFamily }));
      context.textAlign = 'left';
      notes.forEach(({ text, x, y, alpha }) => {
        const [sx, sy] = orbit.project([x, y, 0.04]);
        drawLabel(context, text, sx, sy, { font: `560 13px ${fontFamily}`, night: palette.night, colour: palette.paper, alpha });
      });
    },
    readouts: () => [
      { label: 'Runs of the model', value: `${passes()} per sentence` },
      { label: 'Sentences that fit together', value: `${tally.good} of ${tally.made}` },
      { label: 'In 1,000 test sentences', value: `${(asset.validity[passes()] * 100).toFixed(1)}%` },
    ],
    dispose: () => boxes.dispose(),
  };
}
