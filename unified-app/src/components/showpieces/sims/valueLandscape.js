import { Q_LEARNING_ACTIONS } from '../../../animations/q-learning/qLearningTrainingConfig.js';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { TILE, createMaze } from './mazeModel.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, clamp01, drawLabel, rgbPalette } from './scene.js';

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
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
  const boxes = createBoxField(gl, maze.rows * maze.columns + 1);
  const ribbons = createRibbonField(gl, config.maxEpisodeSteps + maze.rows * maze.columns);

  const { cell } = config;
  const place = (row, column) => [(column - (maze.columns - 1) / 2) * cell, (row - (maze.rows - 1) / 2) * cell];
  const level = (row, column) => {
    const tile = maze.tiles[row][column];
    if (tile === TILE.wall) return config.wallHeight;
    if (tile === TILE.goal) return config.valueHeight;
    if (tile === TILE.pit) return 0.02;
    return 0.03 + shown[row][column] * config.valueHeight;
  };
  const above = ([row, column], lift) => {
    const [x, z] = place(row, column);
    return [x, level(row, column) + lift, z];
  };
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
      // Tiles differ in height, so match the tap to the nearest visible tile top.
      const { row, column, distance } = maze.tiles
        .flatMap((line, r) => line.map((_, c) => {
          const [x, y] = orbit.project(above([r, c], 0));
          return { row: r, column: c, distance: Math.hypot(x - point.x, y - point.y) };
        }))
        .reduce((best, tile) => (tile.distance < best.distance ? tile : best));
      if (distance > config.tapRadius) return false;
      if (!maze.toggleWall(row, column)) return false;
      limit = maze.episode() + config.relearnEpisodes;
      return true;
    },
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      boxes.clear();
      maze.tiles.forEach((line, row) => line.forEach((tile, column) => {
        const [x, z] = place(row, column);
        const value = shown[row][column];
        const [colour, glow] = {
          [TILE.wall]: [[0.27, 0.38, 0.49], 0.1],
          [TILE.pit]: [colours.rose, 0.75 + 0.25 * Math.sin(clock * 3)],
          [TILE.goal]: [colours.gold, 1],
        }[tile] ?? [
          value < 0.5 ? blend([0.09, 0.22, 0.35], colours.sky, value * 2) : blend(colours.sky, colours.gold, value * 2 - 1),
          value * 0.7,
        ];
        boxes.add([x, 0, z], [cell * 0.92, level(row, column), cell * 0.92], colour, glow);
      }));
      const [ax, ay, az] = above(maze.agent(), 0.02);
      if (!finished()) boxes.add([ax, ay, az], [cell * 0.36, cell * 0.36, cell * 0.36], [1, 1, 1], 1);

      ribbons.clear();
      if (!finished()) {
        const trail = maze.trail().slice(-config.trailLength);
        trail.slice(1).forEach((spot, index) => ribbons.add({
          from: above(trail[index], 0.05), to: above(spot, 0.05), colour: colours.paper, alpha: 0.65 * ((index + 1) / trail.length), width: 2.6,
        }));
      }
      if (route) {
        route.slice(1).forEach((spot, index) => ribbons.add({
          from: above(route[index], 0.06), to: above(spot, 0.06), colour: colours.gold, alpha: finished() ? 1 : 0.5, width: finished() ? 6 : 3.5,
        }));
      }
      beginScene(gl, colours.night);
      boxes.draw(view);
      ribbons.draw(view, { time: clock, pixelRatio: size.pixelRatio, behind: true });

      beginOverlay(context, size);
      context.lineWidth = 1.8;
      context.lineCap = 'round';
      context.strokeStyle = '#ffffff';
      maze.tiles.forEach((line, row) => line.forEach((tile, column) => {
        const best = maze.best(row, column);
        if ((tile !== TILE.floor && tile !== TILE.start) || best <= 0.002) return;
        const { dr, dc } = Q_LEARNING_ACTIONS[maze.values[row][column].indexOf(best)];
        const [x, y, z] = above([row, column], 0.01);
        const reach = cell * 0.24;
        const [x1, y1] = orbit.project([x - dc * reach, y, z - dr * reach]);
        const [x2, y2] = orbit.project([x + dc * reach, y, z + dr * reach]);
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const head = Math.hypot(x2 - x1, y2 - y1) * 0.42;
        context.globalAlpha = 0.35 + 0.6 * shown[row][column];
        context.beginPath();
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
        [-0.6, 0.6].forEach((turn) => {
          context.moveTo(x2, y2);
          context.lineTo(x2 - Math.cos(angle + turn) * head, y2 - Math.sin(angle + turn) * head);
        });
        context.stroke();
      }));
      const mark = (tile, text, colour) => {
        const row = maze.tiles.findIndex((line) => line.includes(tile));
        const [x, y] = orbit.project(above([row, maze.tiles[row].indexOf(tile)], 0.12));
        drawLabel(context, text, x, y - 12, { font: `700 16px ${fontFamily}`, night: palette.night, colour });
      };
      mark(TILE.goal, 'goal', palette.gold);
      mark(TILE.start, 'start', palette.paper);
    },
    readouts: () => [
      { label: 'Attempt', value: `${Math.min(limit, maze.episode())} of ${limit}` },
      { label: 'Reached the goal lately', value: `${Math.round(maze.successRate(config.successWindow) * 100)}%` },
      { label: 'Best route', value: route ? `${route.length - 1} steps` : 'Not found yet' },
    ],
    dispose() {
      boxes.dispose();
      ribbons.dispose();
    },
  };
}
