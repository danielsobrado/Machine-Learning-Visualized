import { createOrbit } from './camera.js';
import { TILE, createMaze } from './mazeModel.js';
import { beginOverlay, beginScene, clamp01 } from './scene.js';
import { createTileWorld } from './tileWorld.js';

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  let params = initialParams;
  let seed = config.seed;
  let maze;
  let shown;
  let budget;
  let limit;
  let clock = 0;
  let route = null;
  let size = null;

  const begin = () => {
    maze = createMaze({ ...config, seed });
    shown = maze.tiles.map((line) => line.map(() => 0));
    budget = 0;
    limit = config.episodes;
    route = null;
  };
  begin();
  const tiles = createTileWorld({
    gl, config, palette, fontFamily,
    tileCapacity: maze.rows * maze.columns + 1,
    ribbonCapacity: config.maxEpisodeSteps + maze.rows * maze.columns,
  });
  const { boxes, ribbons, colours } = tiles;
  const world = {
    get tiles() { return maze.tiles; },
    value: (row, column) => shown[row][column],
    action: (row, column) => {
      const best = maze.best(row, column);
      return best > 0.002 ? maze.values[row][column].indexOf(best) : -1;
    },
  };
  const above = (spot, lift) => tiles.above(world, spot, lift);
  const finished = () => maze.episode() >= limit;
  // The first episodes play slowly enough to follow, later ones blur.
  const pace = () => config.stepsPerSecond.slow
    + (config.stepsPerSecond.fast - config.stepsPerSecond.slow) * clamp01(maze.episode() / config.warmupEpisodes) ** 2;
  const settle = (amount) => shown.forEach((line, row) => line.forEach((value, column) => {
    line[column] += (Math.max(0, maze.best(row, column)) - value) * amount;
  }));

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
    finish() {
      while (!finished()) maze.advance(params);
      settle(1);
      route = maze.plan();
    },
    update(seconds) {
      clock += seconds;
      budget += seconds * pace();
      while (budget >= 1 && !finished()) {
        maze.advance(params);
        budget -= 1;
      }
      settle(1 - Math.exp(-seconds * config.easing));
      route = maze.plan();
      if (finished()) budget = 0;
      return true;
    },
    pointer(kind, point) {
      const gesture = orbit.pointer(kind, point);
      if (gesture !== 'tap') return gesture === 'drag';
      const { row, column, distance } = tiles.nearestTile(orbit, world, point);
      if (distance > config.tapRadius) return false;
      if (!maze.toggleWall(row, column)) return false;
      limit = maze.episode() + config.relearnEpisodes;
      return true;
    },
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      tiles.begin();
      tiles.addTiles(world, clock);
      const [ax, ay, az] = above(maze.agent(), 0.02);
      if (!finished()) boxes.add([ax, ay, az], [config.cell * 0.36, config.cell * 0.36, config.cell * 0.36], [1, 1, 1], 1);

      if (!finished()) {
        const trail = maze.trail().slice(-config.trailLength);
        trail.slice(1).forEach((spot, index) => ribbons.add({
          from: above(trail[index], 0.05), to: above(spot, 0.05), colour: colours.paper, alpha: 0.65 * ((index + 1) / trail.length), width: 2.6,
        }));
      }
      if (route) {
        tiles.addRoute(world, route, { colour: colours.gold, alpha: finished() ? 1 : 0.5, width: finished() ? 6 : 3.5 });
      }
      beginScene(gl, colours.night);
      boxes.draw(view);
      ribbons.draw(view, { time: clock, pixelRatio: size.pixelRatio, behind: true });

      beginOverlay(context, size);
      tiles.drawArrows(context, orbit, world);
      tiles.label(context, orbit, world, tiles.find(world, TILE.goal), 'goal', palette.gold);
      tiles.label(context, orbit, world, tiles.find(world, TILE.start), 'start', palette.paper);
    },
    readouts: () => [
      { label: 'Attempt', value: `${Math.min(limit, maze.episode())} of ${limit}` },
      { label: 'Reached the goal lately', value: `${Math.round(maze.successRate(config.successWindow) * 100)}%` },
      { label: 'Best route', value: route ? `${route.length - 1} steps` : 'Not found yet' },
    ],
    dispose() {
      tiles.dispose();
    },
  };
}
