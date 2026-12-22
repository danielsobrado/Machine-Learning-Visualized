import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createInfluence } from './influenceModel.js';
import { beginOverlay, beginScene, blend, clamp01, drawLabel, rgbPalette, smooth } from './scene.js';

const TOWERS = ['U-Net', 'DiT'];
const STAGES = [
  ['one pixel changes', 'convolution 1', 'convolution 2', 'half size', 'quarter size', 'half size', 'full size'],
  ['one pixel changes', 'cut into patches', 'attention 1', 'attention 2', 'attention 3'],
];
const FAINTEST = 5;

export function createSimulation({ gl, context, fontFamily, config, palette }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const influence = createInfluence(config.seed);
  const { side } = influence;
  const boxes = createBoxField(gl, 2 * STAGES[0].length * side * side);
  let pixel = [...config.pixel];
  let towers = influence.measure(...pixel);
  let time = 0;
  let clock = 0;
  let size = null;

  const levels = Math.max(...STAGES.map(({ length }) => length));
  const corner = (tower, count, row, column) => [
    ((column + 0.5) / count - 0.5) * config.extent + (tower - 0.5) * config.separation, ((row + 0.5) / count - 0.5) * config.extent,
  ];
  const planeY = (stage) => stage * config.stageGap;

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams() {},
    restart() { time = 0; },
    finish() { time = levels; },
    progress: () => time / levels,
    seek(fraction) { time = fraction * levels; },
    update(seconds) {
      clock += seconds;
      time = Math.min(levels, time + seconds / config.secondsPerStage);
      return true;
    },
    pointer(kind, point) {
      const gesture = orbit.pointer(kind, point);
      if (gesture !== 'tap') return gesture === 'drag';
      const nearest = [0, 1].flatMap((tower) => Array.from({ length: side * side }, (_, cell) => {
        const spot = [Math.floor(cell / side), cell % side];
        const [x, z] = corner(tower, side, ...spot);
        const [sx, sy] = orbit.project([x, 0.02, z]);
        return { spot, distance: Math.hypot(sx - point.x, sy - point.y) };
      })).reduce((best, item) => (item.distance < best.distance ? item : best));
      if (nearest.distance > config.tapRadius) return false;
      pixel = nearest.spot;
      towers = influence.measure(...pixel);
      time = 0;
      return true;
    },
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      boxes.clear();
      towers.forEach((stages, tower) => stages.forEach(({ side: count, change }, stage) => {
        const shown = smooth(time - stage);
        const tile = config.extent / count;
        change.forEach((value, cell) => {
          const [row, column] = [Math.floor(cell / count), cell % count];
          const [x, z] = corner(tower, count, row, column);
          // A logarithmic scale keeps faint influence visible.
          const strength = value > 0 ? clamp01(1 + Math.log10(value) / FAINTEST) * shown : 0;
          boxes.add(
            [x, planeY(stage), z], [tile * 0.88, 0.012 + strength * config.barHeight, tile * 0.88],
            blend([0.06, 0.15, 0.25], strength > 0.5 ? blend(colours.sky, colours.gold, strength * 2 - 1) : colours.sky, value > 0 ? 0.25 + 0.75 * Math.min(1, strength * 1.6) * shown : 0.1),
            strength,
          );
        });
      }));
      beginScene(gl, colours.night);
      boxes.draw(view);
      beginOverlay(context, size);
      STAGES.forEach((names, tower) => {
        names.forEach((name, stage) => {
          const alpha = clamp01(time - stage + 0.4);
          if (!alpha) return;
          const outward = (tower ? 1 : -1) * (config.extent / 2 + 0.04);
          const [x, y] = orbit.project([(tower - 0.5) * config.separation + outward, planeY(stage), config.extent / 2]);
          const narrow = size.width < config.narrow;
          context.textAlign = narrow ? 'center' : tower ? 'left' : 'right';
          if (narrow && stage !== Math.min(names.length - 1, Math.floor(time))) return;
          drawLabel(context, name, narrow ? (tower ? size.width * 0.76 : size.width * 0.24) : x, narrow ? size.height - 14 : y, {
            font: `560 13px ${fontFamily}`, night: palette.night, colour: palette.ice, alpha,
          });
        });
        context.textAlign = 'center';
        const [x, y] = orbit.project([(tower - 0.5) * config.separation, planeY(names.length - 1) + 0.24, 0]);
        drawLabel(context, TOWERS[tower], x, y - 18, { font: `720 17px ${fontFamily}`, night: palette.night, colour: palette.paper });
      });
    },
    readouts: () => {
      const stage = Math.min(levels - 1, Math.max(0, Math.floor(time)));
      return towers.map((stages, tower) => ({
        label: `${TOWERS[tower]}, picture reached`, value: `${Math.round(stages[Math.min(stages.length - 1, stage)].reach * 100)}%`,
      }));
    },
    dispose: () => boxes.dispose(),
  };
}
