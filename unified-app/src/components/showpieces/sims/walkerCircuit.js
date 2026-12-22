import { MARKOV_PRESETS } from '../../../animations/markov-chains/markovConfig.js';
import { isIrreducible, l1Distance, stationaryExact } from '../../../animations/markov-chains/markovModel.js';
import { createRandom } from '../../terrain/terrainModel.js';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette, smooth } from './scene.js';

const STATE_COLOURS = ['gold', 'ice', 'rose', 'mint', 'violet'];
const MAX_STATES = 5;

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const boxes = createBoxField(gl, MAX_STATES * 2);
  const arcs = createRibbonField(gl, MAX_STATES ** 2);
  const crowd = createGlowField(gl, config.walkers);
  let params = initialParams;
  let random;
  let chain;
  let steady;
  let walkers;
  let step;
  let phase;
  let clock = 0;
  let size = null;

  const begin = () => {
    random = createRandom(config.seed);
    chain = MARKOV_PRESETS.find(({ id }) => id === params.chain);
    steady = isIrreducible(chain.matrix) ? stationaryExact(chain.matrix) : null;
    const start = chain.defaultStart ?? 0;
    walkers = Array.from({ length: config.walkers }, () => ({
      from: start, to: start, delay: random() * config.stagger, spread: [random() - 0.5, random(), random() - 0.5],
    }));
    step = 0;
    phase = 1;
  };
  begin();
  const share = (key) => {
    const counts = chain.states.map(() => 0);
    walkers.forEach((walker) => { counts[walker[key]] += 1 / walkers.length; });
    return counts;
  };
  const hop = () => {
    walkers.forEach((walker) => {
      walker.from = walker.to;
      let draw = random();
      const next = chain.matrix[walker.from].findIndex((chance) => {
        draw -= chance;
        return draw <= 0;
      });
      walker.to = next < 0 ? walker.from : next;
    });
    step += 1;
    phase = 0;
  };
  const hub = (state) => {
    const angle = -Math.PI / 2 + (state / chain.states.length) * Math.PI * 2 + (chain.states.length === 2 ? Math.PI / 2 : 0);
    return [Math.cos(angle) * config.radius * 1.35, 0, Math.sin(angle) * config.radius];
  };

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams(next) {
      params = next;
      begin();
    },
    restart: begin,
    finish() {
      while (step < config.maxSteps) hop();
      phase = 1;
    },
    update(seconds) {
      clock += seconds;
      phase += seconds / config.stepSeconds;
      if (phase >= 1 + config.rest) {
        if (step >= config.maxSteps) return false;
        hop();
      }
      return true;
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const [before, after] = [share('from'), share('to')];
      const mix = smooth(phase);
      const heights = before.map((value, state) => (value + (after[state] - value) * mix) * config.columnHeight);
      boxes.clear();
      arcs.clear();
      crowd.clear();
      chain.states.forEach((_, state) => {
        const [x, , z] = hub(state);
        const colour = colours[STATE_COLOURS[state]];
        boxes.add([x, 0, z], [config.columnWidth, 0.02 + heights[state], config.columnWidth], blend(colours.night, colour, 0.75), 0.45);
        if (steady) {
          boxes.add([x, 0.02 + steady[state] * config.columnHeight, z], [config.columnWidth * 1.35, 0.012, config.columnWidth * 1.35], [1, 1, 1], 1);
        }
        chain.matrix[state].forEach((chance, next) => {
          if (chance <= 0 || next === state) return;
          arcs.add({
            from: hub(state), to: hub(next), colour, alpha: 0.3 + 0.5 * chance, width: 1.5 + chance * 12, lift: config.arcLift * 0.55, bow: next > state ? 0.14 : -0.14,
          });
        });
      });
      walkers.forEach(({ from, to, delay, spread }) => {
        const t = smooth((phase - delay) / (1 - config.stagger));
        const [a, b] = [hub(from), hub(to)];
        const arch = from === to ? 0 : Math.sin(t * Math.PI) * config.arcLift;
        const ground = (heights[from] * (1 - t) + heights[to] * t) + 0.04 + spread[1] * 0.1;
        crowd.add([
          a[0] + (b[0] - a[0]) * t + spread[0] * config.columnWidth * 1.1,
          ground + arch,
          a[2] + (b[2] - a[2]) * t + spread[2] * config.columnWidth * 1.1 + (from === to ? 0 : Math.sin(t * Math.PI) * (to > from ? 0.14 : -0.14)),
        ], blend(colours[STATE_COLOURS[from]], colours[STATE_COLOURS[to]], t), 26, 0.75);
      });
      beginScene(gl, colours.night);
      boxes.draw(view);
      arcs.draw(view, { time: clock * 0.6, pixelRatio: size.pixelRatio });
      crowd.draw(view, { pixelRatio: size.pixelRatio });

      beginOverlay(context, size);
      chain.states.forEach((name, state) => {
        const [x, , z] = hub(state);
        const [sx, sy] = orbit.project([x, 0, z + config.columnWidth]);
        const percent = Math.round((heights[state] / config.columnHeight) * 100);
        drawLabel(context, `${name}: ${percent}%`, sx, Math.min(size.height - 14, sy + 16), { font: `680 15px ${fontFamily}`, night: palette.night, colour: palette[STATE_COLOURS[state]] });
      });
    },
    readouts: () => [
      { label: 'Step', value: `${step} of ${config.maxSteps}` },
      { label: 'Gap to the steady mix', value: steady ? `${Math.round((l1Distance(share('to'), steady) / 2) * 100)}%` : 'No single one' },
    ],
    dispose() {
      boxes.dispose();
      arcs.dispose();
      crowd.dispose();
    },
  };
}
