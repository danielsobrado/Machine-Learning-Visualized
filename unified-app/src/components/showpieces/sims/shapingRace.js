import { potentialBonus } from '../../../animations/reward-shaping/rewardShapingModel.js';
import { createOrbit } from './camera.js';
import { TILE, createMaze } from './mazeModel.js';
import { beginOverlay, beginScene, clamp01 } from './scene.js';
import { createTileWorld } from './tileWorld.js';

// City-block closeness to the goal, ignoring walls: a hint, not a solution.
export function goalPotentials(map, scale) {
  const row = map.findIndex((line) => line.includes(TILE.goal));
  const column = map[row].indexOf(TILE.goal);
  const farthest = map.length + map[0].length;
  return map.map((line, r) => [...line].map((_, c) => scale * (1 - (Math.abs(r - row) + Math.abs(c - column)) / farthest)));
}

export function createShapedMaze(config, kind) {
  const potentials = goalPotentials(config.map, config.potentialScale);
  const at = ([row, column]) => potentials[row][column];
  const bonuses = {
    none: undefined,
    // Terminal states count as potential zero, which keeps the best route unchanged.
    potential: (from, next, { terminal, gamma }) => (terminal
      ? -at(from)
      : potentialBonus({ currentState: 0, nextState: 1, potentials: [at(from), at(next)], gamma })),
    // Pays for every step closer but never charges for stepping away again.
    naive: (from, next) => Math.max(0, at(next) - at(from)) * config.naiveWeight,
  };
  const maze = createMaze({ ...config, bonus: bonuses[kind] });
  const lift = kind === 'potential' ? at : () => 0;
  return { maze, worth: (row, column) => maze.best(row, column) + (maze.best(row, column) === 0 ? 0 : lift([row, column])) };
}

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  let params = initialParams;
  let sides;
  let budget;
  let clock = 0;
  let size = null;

  const begin = () => {
    sides = ['none', params.bonus].map((kind, index) => {
      const { maze, worth } = createShapedMaze({ ...config, seed: config.seed + index }, kind);
      const shown = maze.tiles.map((line) => line.map(() => 0));
      return {
        maze,
        worth,
        shown,
        solvedAt: null,
        steps: 0,
        world: {
          tiles: maze.tiles,
          offset: (index - 0.5) * config.separation,
          value: (row, column) => shown[row][column],
          action: (row, column) => {
            const best = maze.best(row, column);
            return best !== 0 ? maze.values[row][column].indexOf(best) : -1;
          },
        },
      };
    });
    budget = 0;
  };
  begin();
  const advance = (side) => {
    const before = side.maze.episode();
    side.maze.advance({ gamma: config.gamma, ...params });
    side.steps += 1;
    if (side.maze.episode() !== before && side.solvedAt === null && side.maze.plan()) side.solvedAt = side.steps;
  };
  const over = () => sides[0].steps >= config.maxSteps;
  const settle = (amount) => sides.forEach(({ shown, worth }) => shown.forEach((line, row) => line.forEach((value, column) => {
    line[column] += (Math.max(0, worth(row, column)) - value) * amount;
  })));
  const tiles = createTileWorld({
    gl, config, palette, fontFamily,
    tileCapacity: 2 * (config.map.length * config.map[0].length + 1),
    ribbonCapacity: 2 * config.map.length * config.map[0].length,
  });
  const names = () => ['Goal reward only', params.bonus === 'potential' ? 'With a fair hint' : 'With a careless hint'];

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
      while (!over()) sides.forEach(advance);
      settle(1);
    },
    update(seconds) {
      clock += seconds;
      const pace = config.stepsPerSecond.slow
        + (config.stepsPerSecond.fast - config.stepsPerSecond.slow) * clamp01(sides[0].steps / config.warmupSteps);
      budget += seconds * pace;
      while (budget >= 1 && !over()) {
        sides.forEach(advance);
        budget -= 1;
      }
      settle(1 - Math.exp(-seconds * config.easing));
      return !over();
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      tiles.begin();
      const side = config.cell * 0.4;
      sides.forEach(({ maze, world }) => {
        tiles.addTiles(world, clock);
        const route = maze.plan();
        if (route) tiles.addRoute(world, route, { colour: tiles.colours.gold, alpha: 1, width: 4.5 });
        const [x, y, z] = tiles.above(world, maze.agent(), 0.02);
        tiles.boxes.add([x, y, z], [side, side, side], [1, 1, 1], 1);
      });
      beginScene(gl, tiles.colours.night);
      tiles.boxes.draw(view);
      tiles.ribbons.draw(view, { time: clock, pixelRatio: size.pixelRatio, behind: true });
      beginOverlay(context, size);
      sides.forEach(({ world }, index) => {
        tiles.drawArrows(context, orbit, world);
        tiles.label(context, orbit, world, tiles.find(world, TILE.goal), 'goal', palette.gold);
        const front = config.map.length - 1;
        const [x, , z] = tiles.above(world, [front, Math.floor(config.map[0].length / 2)], 0);
        const [sx, sy] = orbit.project([x, 0, z + config.cell]);
        context.font = `680 15px ${fontFamily}`;
        context.fillStyle = index ? palette.gold : palette.ice;
        context.fillText(names()[index], sx, Math.min(size.height - 14, sy + 14));
      });
    },
    readouts: () => [
      ...sides.map(({ solvedAt }, index) => ({
        label: names()[index],
        value: solvedAt ? `solved at ${solvedAt.toLocaleString('en')}` : 'no route yet',
      })),
      { label: 'Moves so far', value: sides[0].steps.toLocaleString('en') },
    ],
    dispose: () => tiles.dispose(),
  };
}
