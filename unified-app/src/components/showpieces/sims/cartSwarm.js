import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { LIMITS, createSwarm } from './cartPoleModel.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, clamp01, drawLabel, rgbPalette } from './scene.js';

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const boxes = createBoxField(gl, config.carts * 2 + config.maxUpdates);
  const poles = createRibbonField(gl, config.carts);
  let params = initialParams;
  let seed = config.seed;
  let swarm;
  let owed;
  let falls;
  let clock = 0;
  let size = null;

  const begin = () => {
    swarm = createSwarm({ ...config, rate: params.rate, seed });
    falls = new Array(config.carts).fill(0);
    owed = 0;
  };
  begin();
  const over = () => swarm.updates() >= config.maxUpdates;
  const pace = () => config.stepsPerSecond.slow
    + (config.stepsPerSecond.fast - config.stepsPerSecond.slow) * clamp01(swarm.updates() / config.warmupUpdates);

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams(next) {
      params = next;
      begin();
    },
    act() {
      seed += 1;
      begin();
    },
    restart: begin,
    finish() { while (!over()) swarm.advance(); },
    update(seconds) {
      clock += seconds;
      owed += seconds * pace();
      while (owed >= 1 && !over()) {
        swarm.advance();
        owed -= 1;
      }
      swarm.lanes().forEach(({ alive }, lane) => {
        falls[lane] = alive ? 0 : Math.min(1, falls[lane] + seconds * 4);
      });
      return !over();
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      boxes.clear();
      poles.clear();
      const deep = config.carts * config.laneGap;
      const span = config.trackLength / (2 * LIMITS.position);
      swarm.lanes().forEach(({ state: [x, , angle], alive, steps }, lane) => {
        const z = (lane - (config.carts - 1) / 2) * config.laneGap;
        const life = clamp01(steps / config.maxSteps);
        const tone = alive ? blend(colours.sky, colours.gold, Math.sqrt(life)) : blend(colours.rose, colours.night, 0.35 + 0.4 * falls[lane]);
        const cart = Math.max(-1, Math.min(1, x / LIMITS.position)) * LIMITS.position * span;
        const lean = angle + Math.sign(angle) * falls[lane] * (Math.PI / 2 - Math.abs(angle)) * (steps < config.maxSteps ? 1 : 0);
        boxes.add([0, -0.012, z], [config.trackLength, 0.008, 0.012], [0.16, 0.28, 0.4], 0);
        boxes.add([cart, 0, z], [0.13, 0.06, config.laneGap * 0.6], tone, alive ? 0.7 : 0.05);
        const foot = [cart, 0.06, z];
        poles.add({
          from: foot,
          to: [cart + Math.sin(lean) * config.poleLength, Math.max(0.02, 0.06 + Math.cos(lean) * config.poleLength), z],
          colour: tone,
          alpha: alive ? 1 : 0.45,
          width: 5,
        });
      });
      swarm.history().forEach((average, index) => {
        const height = (average / config.maxSteps) * config.chartHeight;
        boxes.add(
          [(index / config.maxUpdates - 0.5) * config.trackLength, 0, -deep / 2 - 0.16],
          [(config.trackLength / config.maxUpdates) * 0.8, 0.01 + height, 0.03],
          blend(colours.sky, colours.gold, average / config.maxSteps), 0.4,
        );
      });
      beginScene(gl, colours.night);
      boxes.draw(view);
      poles.draw(view, { time: 0, pixelRatio: size.pixelRatio, behind: true });
      beginOverlay(context, size);
      const [x, y] = orbit.project([-config.trackLength / 2, config.chartHeight * 0.5, -deep / 2 - 0.16]);
      context.textAlign = 'left';
      drawLabel(context, 'time balanced, update by update', Math.max(12, x), y, {
        font: `560 13px ${fontFamily}`, night: palette.night, colour: palette.ice, alpha: 0.85,
      });
    },
    readouts() {
      const history = swarm.history();
      return [
        { label: 'Policy update', value: `${swarm.updates()} of ${config.maxUpdates}` },
        { label: 'Still standing', value: `${swarm.lanes().filter(({ alive }) => alive).length} of ${config.carts}` },
        { label: 'Average time balanced', value: history.length ? `${(history.at(-1) * 0.02).toFixed(1)} s` : 'First try' },
      ];
    },
    dispose() {
      boxes.dispose();
      poles.dispose();
    },
  };
}
