import { errorBound } from '../../../animations/value-iteration/valueIterationModel.js';
import { createOrbit } from './camera.js';
import { actionIndex, createGridMdp, planByPolicyIteration, planByValueIteration } from './gridMdp.js';
import { TILE } from './mazeModel.js';
import { beginOverlay, beginScene } from './scene.js';
import { createTileWorld } from './tileWorld.js';

const PHASES = { start: 'Start', evaluate: 'Evaluate', improve: 'Improve', done: 'Finished' };

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const sweeping = config.method === 'value-iteration';
  let params = initialParams;
  let grid;
  let frames;
  let peak;
  let time = 0;
  let clock = 0;
  let size = null;

  const plan = () => {
    grid = createGridMdp({ map: config.map, slip: params.slip ?? config.slip, prizes: config.prizes });
    frames = sweeping
      ? planByValueIteration(grid.model, params.gamma, config)
      : planByPolicyIteration(grid.model, params.gamma, { ...config, firstAction: params.first });
    peak = Math.max(...Object.values(frames.at(-1).values));
    time = 0;
  };
  plan();

  const last = () => frames.length - 1;
  const frame = () => frames[Math.min(last(), Math.floor(time + 1e-6))];
  const world = {
    get tiles() { return grid.tiles; },
    value(row, column) {
      const key = grid.keyOf(row, column);
      const from = frame();
      const to = frames[Math.min(last(), Math.floor(time) + 1)];
      const mix = Math.min(1, (time % 1) * 1.5);
      const a = from.values[key] ?? 0;
      return Math.max(0, a + ((to.values[key] ?? 0) - a) * mix) / peak;
    },
    action: (row, column) => actionIndex(frame().policy[grid.keyOf(row, column)]),
    flash: (row, column) => (frame().changed?.includes(grid.keyOf(row, column)) ? 0.75 * (1 - (time % 1)) : 0),
  };
  const tiles = createTileWorld({
    gl, config, palette, fontFamily, tileCapacity: config.map.length * config.map[0].length, ribbonCapacity: 1,
  });

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams(next) {
      params = next;
      plan();
    },
    restart() { time = 0; },
    finish() { time = last(); },
    progress: () => time / last(),
    seek(fraction) { time = fraction * last(); },
    update(seconds) {
      clock += seconds;
      time = Math.min(last(), time + seconds * config.framesPerSecond);
      return time < last();
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      tiles.begin();
      tiles.addTiles(world, clock);
      beginScene(gl, tiles.colours.night);
      tiles.boxes.draw(view);
      beginOverlay(context, size);
      tiles.drawArrows(context, orbit, world);
      tiles.label(context, orbit, world, tiles.find(world, TILE.goal), 'goal', palette.gold);
    },
    readouts() {
      const now = frame();
      if (sweeping) {
        const index = Math.min(last(), Math.floor(time + 1e-6));
        return [
          { label: 'Sweep', value: `${index} of ${last()}` },
          { label: 'Biggest change', value: index ? now.change.toFixed(3) : 'None yet' },
          { label: 'Error is at most', value: index ? errorBound(now.change, params.gamma).toFixed(2) : 'Unknown' },
        ];
      }
      return [
        { label: 'Round', value: `${now.round} of ${frames.at(-1).round}` },
        { label: 'Doing now', value: PHASES[now.phase] },
        { label: 'Arrows changed', value: String(now.changed.length) },
      ];
    },
    dispose: () => tiles.dispose(),
  };
}
