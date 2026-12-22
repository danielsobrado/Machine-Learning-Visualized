import { Q_LEARNING_ACTIONS } from '../../../animations/q-learning/qLearningTrainingConfig.js';
import { createRandom } from '../../terrain/terrainModel.js';
import { createOrbit } from './camera.js';
import { actionIndex, createGridMdp, planByValueIteration } from './gridMdp.js';
import { TILE } from './mazeModel.js';
import { beginOverlay, beginScene } from './scene.js';
import { createTileWorld } from './tileWorld.js';

const NEAR_PRIZE = 'n';

// Which prize a perfectly steady walker reaches from every open tile.
export function destinations({ tiles, keyOf }, policy) {
  return tiles.flatMap((line, row) => line.flatMap((tile, column) => {
    if (tile !== TILE.floor) return [];
    let [r, c] = [row, column];
    for (let step = 0; step < tiles.length * line.length; step += 1) {
      const { dr, dc } = Q_LEARNING_ACTIONS[actionIndex(policy[keyOf(r, c)])] ?? { dr: 0, dc: 0 };
      [r, c] = [r + dr, c + dc];
      if (tiles[r][c] !== TILE.floor) return [tiles[r][c]];
    }
    return [null];
  }));
}

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const random = createRandom(config.seed);
  const grid = createGridMdp({ map: config.map, slip: 0, prizes: config.prizes });
  const open = grid.tiles.flatMap((line, row) => line.flatMap((tile, column) => (tile === TILE.floor ? [[row, column]] : [])));
  const spawn = () => ({ at: open[Math.floor(random() * open.length)], next: null, age: random() });
  const walkers = Array.from({ length: config.walkers }, spawn);
  let params = initialParams;
  let policy;
  let shown = {};
  let wanted = {};
  let share;
  let clock = 0;
  let size = null;

  const solve = () => {
    const frames = planByValueIteration(grid.model, params.gamma, config);
    ({ policy, values: wanted } = frames.at(-1));
    const ends = destinations(grid, policy);
    share = ends.filter((tile) => tile === TILE.goal).length / ends.length;
  };
  solve();
  const settle = (amount) => {
    shown = Object.fromEntries(Object.entries(wanted).map(([key, value]) => {
      const before = shown[key] ?? 0;
      return [key, before + (value - before) * amount];
    }));
  };
  settle(1);

  const world = {
    tiles: grid.tiles,
    value: (row, column) => (grid.tiles[row][column] === NEAR_PRIZE
      ? config.nearHeight
      : (shown[grid.keyOf(row, column)] ?? 0) / config.prizes[TILE.goal]),
    action: (row, column) => actionIndex(policy[grid.keyOf(row, column)]),
  };
  const tiles = createTileWorld({
    gl, config, palette, fontFamily, tileCapacity: config.map.length * config.map[0].length + config.walkers, ribbonCapacity: 1,
  });

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams(next) {
      params = next;
      solve();
    },
    restart() {},
    finish() { settle(1); },
    update(seconds) {
      clock += seconds;
      settle(1 - Math.exp(-seconds * config.easing));
      walkers.forEach((walker) => {
        walker.age += seconds * config.stepsPerSecond;
        while (walker.age >= 1) {
          walker.age -= 1;
          const at = walker.next ?? walker.at;
          const move = Q_LEARNING_ACTIONS[actionIndex(policy[grid.keyOf(...at)])];
          if (!move) {
            Object.assign(walker, spawn(), { age: 0 });
          } else {
            walker.at = at;
            walker.next = [at[0] + move.dr, at[1] + move.dc];
          }
        }
      });
      return true;
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      tiles.begin();
      tiles.addTiles(world, clock);
      const side = config.cell * 0.24;
      walkers.forEach(({ at, next, age }) => {
        const from = tiles.above(world, at, 0);
        const to = next ? tiles.above(world, next, 0) : from;
        const hop = Math.sin(age * Math.PI) * 0.05;
        const spot = from.map((value, axis) => value + (to[axis] - value) * age);
        tiles.boxes.add([spot[0], spot[1] + hop, spot[2]], [side, side, side], [1, 1, 1], 0.8);
      });
      beginScene(gl, tiles.colours.night);
      tiles.boxes.draw(view);
      beginOverlay(context, size);
      tiles.drawArrows(context, orbit, world);
      tiles.label(context, orbit, world, tiles.find(world, TILE.goal), `+${config.prizes[TILE.goal]}`, palette.gold);
      tiles.label(context, orbit, world, tiles.find(world, NEAR_PRIZE), `+${config.prizes[NEAR_PRIZE]}`, palette.mint);
    },
    readouts: () => [
      { label: 'Head for the big prize', value: `${Math.round(share * 100)}% of tiles` },
      { label: 'A reward 10 steps away', value: `counts ${Math.round(params.gamma ** 10 * 100)}%` },
    ],
    dispose: () => tiles.dispose(),
  };
}
