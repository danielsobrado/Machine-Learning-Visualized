import { Q_LEARNING_ACTIONS } from '../../../animations/q-learning/qLearningTrainingConfig.js';
import { createBoxField } from './boxField.js';
import { createRibbonField } from './ribbonField.js';
import { TILE } from './mazeModel.js';
import { blend, drawLabel, rgbPalette } from './scene.js';

const FLOOR = [0.09, 0.22, 0.35];
const WALL = [0.27, 0.38, 0.49];

/*
 * Draws a grid world as lit tiles whose height and colour follow a value in 0..1.
 * A world is { tiles, value(row, column), action(row, column) -> index or -1, flash?(row, column), offset? }.
 */
export function createTileWorld({ gl, config, palette, fontFamily, tileCapacity, ribbonCapacity }) {
  const boxes = createBoxField(gl, tileCapacity);
  const ribbons = createRibbonField(gl, ribbonCapacity);
  const colours = rgbPalette(palette);
  const { cell } = config;

  const place = (world, row, column) => [
    (column - (world.tiles[0].length - 1) / 2) * cell + (world.offset ?? 0),
    (row - (world.tiles.length - 1) / 2) * cell,
  ];
  const level = (world, row, column) => {
    const tile = world.tiles[row][column];
    if (tile === TILE.wall) return config.wallHeight;
    if (tile === TILE.goal) return config.valueHeight;
    if (tile === TILE.pit) return 0.02;
    return 0.03 + Math.min(1, Math.max(0, world.value(row, column))) * config.valueHeight;
  };
  const above = (world, [row, column], lift) => {
    const [x, z] = place(world, row, column);
    return [x, level(world, Math.round(row), Math.round(column)) + lift, z];
  };

  return {
    boxes,
    ribbons,
    colours,
    place,
    above,
    begin() {
      boxes.clear();
      ribbons.clear();
    },
    addTiles(world, clock) {
      world.tiles.forEach((line, row) => [...line].forEach((tile, column) => {
        const [x, z] = place(world, row, column);
        const value = Math.min(1, Math.max(0, world.value(row, column)));
        const [colour, glow] = {
          [TILE.wall]: [WALL, 0.1],
          [TILE.pit]: [colours.rose, 0.75 + 0.25 * Math.sin(clock * 3)],
          [TILE.goal]: [colours.gold, 1],
        }[tile] ?? [
          value < 0.5 ? blend(FLOOR, colours.sky, value * 2) : blend(colours.sky, colours.gold, value * 2 - 1),
          value * 0.7,
        ];
        const flash = world.flash?.(row, column) ?? 0;
        boxes.add([x, 0, z], [cell * 0.92, level(world, row, column), cell * 0.92], blend(colour, [1, 1, 1], flash), glow + flash);
      }));
    },
    addRoute(world, route, style) {
      route.slice(1).forEach((spot, index) => ribbons.add({
        from: above(world, route[index], 0.06), to: above(world, spot, 0.06), ...style,
      }));
    },
    drawArrows(context, orbit, world) {
      context.lineWidth = 1.8;
      context.lineCap = 'round';
      context.strokeStyle = '#ffffff';
      world.tiles.forEach((line, row) => [...line].forEach((tile, column) => {
        const action = world.action(row, column);
        if ((tile !== TILE.floor && tile !== TILE.start) || action < 0) return;
        const { dr, dc } = Q_LEARNING_ACTIONS[action];
        const [x, y, z] = above(world, [row, column], 0.01);
        const reach = cell * 0.24;
        const [x1, y1] = orbit.project([x - dc * reach, y, z - dr * reach]);
        const [x2, y2] = orbit.project([x + dc * reach, y, z + dr * reach]);
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const head = Math.hypot(x2 - x1, y2 - y1) * 0.42;
        context.globalAlpha = 0.4 + 0.55 * Math.min(1, Math.max(0, world.value(row, column)));
        context.beginPath();
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
        [-0.6, 0.6].forEach((turn) => {
          context.moveTo(x2, y2);
          context.lineTo(x2 - Math.cos(angle + turn) * head, y2 - Math.sin(angle + turn) * head);
        });
        context.stroke();
      }));
      context.globalAlpha = 1;
    },
    label(context, orbit, world, spot, text, colour) {
      const [x, y] = orbit.project(above(world, spot, 0.12));
      drawLabel(context, text, x, y - 12, { font: `700 16px ${fontFamily}`, night: palette.night, colour });
    },
    find(world, tile) {
      const row = world.tiles.findIndex((line) => line.includes(tile));
      return [row, world.tiles[row].indexOf(tile)];
    },
    nearestTile(orbit, world, point) {
      return world.tiles
        .flatMap((line, row) => [...line].map((_, column) => {
          const [x, y] = orbit.project(above(world, [row, column], 0));
          return { row, column, distance: Math.hypot(x - point.x, y - point.y) };
        }))
        .reduce((best, tile) => (tile.distance < best.distance ? tile : best));
    },
    dispose() {
      boxes.dispose();
      ribbons.dispose();
    },
  };
}
