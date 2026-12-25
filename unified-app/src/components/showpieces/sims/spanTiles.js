import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { beginOverlay, beginScene, blend, rgbPalette, smooth } from './scene.js';
import { corruptSpans } from '../../../animations/t5-encoder/t5Model.js';
import { addTile, flowRows, wallWidth, wallZoom, writeOnTile } from './tileText.js';

const SENTINEL_COLOURS = ['mint', 'violet', 'coral', 'sky', 'lime', 'orchid'];
const STAGES = 4;
const STAGE_NAMES = ['Read the sentence', 'Hide some runs', 'Leave numbered blanks', 'Write what is missing', 'Done'];

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const boxes = createBoxField(gl, config.maxWords * 3);
  let params = initialParams;
  let seed = config.seed;
  let words;
  let plan;
  let places;
  let time = 0;
  let clock = 0;
  let size = { width: 16, height: 10 };

  const sentinelText = (index) => (index < plan.runs ? `blank ${index + 1}` : 'end');
  const widthOf = (text) => text.length * config.letter + config.padding;
  const textOf = ({ word, sentinel }) => (word === undefined ? sentinelText(sentinel) : words[word]);
  const arrange = () => {
    const options = { maxWidth: wallWidth(size, config.wall), gap: config.gap, rowGap: config.rowGap };
    const lay = (items) => flowRows(items.map((item) => widthOf(textOf(item))), options);
    const original = lay(words.map((_, word) => ({ word })));
    const input = lay(plan.input);
    const target = lay(plan.target);
    const depth = Math.max(original.rows, input.rows) * config.rowGap;
    const total = depth + config.sectionGap + target.rows * config.rowGap;
    const top = total / 2 - config.rowGap / 2;
    const lift = (spots, offset) => spots.map(({ x, y }) => ({ x, y: y + offset }));
    places = {
      zoom: wallZoom(total + config.rowGap * 2, config.wall),
      original: lift(original.spots, top), input: lift(input.spots, top), target: lift(target.spots, top - depth - config.sectionGap),
      captions: [top + config.rowGap * 0.85, top - depth - config.sectionGap + config.rowGap * 0.85],
    };
  };
  const load = () => {
    words = params.text.trim().split(/\s+/).filter(Boolean).slice(0, config.maxWords);
    if (words.length < 3) words = config.fallback.split(' ');
    plan = corruptSpans(words, { rate: params.rate, span: params.span, seed });
    time = 0;
    arrange();
  };
  load();
  const mixSpot = (from, to, amount) => ({ x: from.x + (to.x - from.x) * amount, y: from.y + (to.y - from.y) * amount });

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
      arrange();
    },
    setParams(next) {
      params = next;
      load();
    },
    act() {
      seed += 1;
      load();
    },
    restart() { time = 0; },
    finish() { time = STAGES; },
    progress: () => time / STAGES,
    seek(fraction) { time = fraction * STAGES; },
    update(seconds) {
      clock += seconds;
      time = Math.min(STAGES, time + seconds / config.secondsPerStage);
      return time < STAGES;
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ zoom: places.zoom, yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const [marked, closing, writing] = [smooth(time - 0.7), smooth((time - 2) / 0.8), smooth((time - 2.6) / 1.2)];
      const written = [];
      boxes.clear();
      const show = (text, spot, colour, depth, scale = 1, glow = 0.25) => {
        if (scale < 0.02) return;
        const tile = { ...spot, width: widthOf(text) * scale, height: config.height * scale, depth };
        addTile(boxes, { ...tile, colour, glow });
        written.push({ text, x: spot.x, y: spot.y, height: tile.height, depth, share: config.fontShare });
      };
      plan.input.forEach((item, index) => {
        if (item.word === undefined) {
          show(textOf(item), places.input[index], colours[SENTINEL_COLOURS[item.sentinel % SENTINEL_COLOURS.length]], config.depth * 1.8, closing, 0.6);
        } else {
          show(textOf(item), mixSpot(places.original[item.word], places.input[index], closing), blend(colours.night, colours.sky, 0.75), config.depth);
        }
      });
      plan.target.forEach((item, index) => {
        if (item.word === undefined) {
          const colour = item.sentinel < plan.runs ? colours[SENTINEL_COLOURS[item.sentinel % SENTINEL_COLOURS.length]] : colours.steel;
          show(textOf(item), places.target[index], colour, config.depth * 1.8, writing, 0.6);
          return;
        }
        // Hidden words fall one after another.
        const fall = smooth((time - 1.1 - (index / plan.target.length) * 0.5) / 0.8);
        show(textOf(item), mixSpot(places.original[item.word], places.target[index], fall), blend(blend(colours.night, colours.sky, 0.75), colours.gold, marked), config.depth * (1 + marked), 1, 0.25 + 0.6 * marked);
      });
      beginScene(gl, colours.night);
      boxes.draw(view);
      beginOverlay(context, size);
      written.forEach((tile) => writeOnTile(context, orbit, { ...tile, colour: '#ffffff', night: palette.night, fontFamily }));
      [['what the encoder reads', closing], ['what the decoder must write', writing]].forEach(([text, alpha], section) => writeOnTile(context, orbit, {
        text, x: 0, y: places.captions[section], height: config.height, depth: 0, share: 0.5, weight: 560, colour: palette.ice, night: palette.night, alpha, fontFamily,
      }));
    },
    readouts: () => [
      { label: 'Now', value: STAGE_NAMES[Math.min(STAGES, Math.floor(time + 1e-6))] },
      { label: 'Words hidden', value: `${plan.hidden} of ${words.length}` },
      { label: 'Encoder reads', value: `${plan.input.length} pieces` },
    ],
    dispose: () => boxes.dispose(),
  };
}
