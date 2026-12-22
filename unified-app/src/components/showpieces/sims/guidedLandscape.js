import {
  COMPONENTS, COMPONENT_STD, CONDITIONAL_INDEX, sampleGuided, sampleStats,
} from '../../../animations/classifier-free-guidance/classifierFreeGuidanceModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createHeightMesh } from './heightMesh.js';
import { beginOverlay, beginScene, drawLabel, rgbPalette } from './scene.js';
import { createTraceField, pointAt } from './traceField.js';

const bell = ([x, y], { mean }) => Math.exp(-((x - mean[0]) ** 2 + (y - mean[1]) ** 2) / (2 * COMPONENT_STD ** 2));

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const { scale, particles, steps } = config;
  const [columns, rows] = config.mesh;
  const [halfX, halfZ] = config.half;
  const mesh = createHeightMesh(gl, { columns, rows, halfX, halfZ, relief: config.relief });
  const traces = createTraceField(gl, particles * steps);
  const dots = createGlowField(gl, particles);
  const times = Array.from({ length: steps + 1 }, (_, step) => step / steps);
  const levels = new Float32Array(columns * rows);
  const tones = new Float32Array(columns * rows);
  for (let index = 0; index < levels.length; index += 1) {
    const point = [
      (((index % columns) / (columns - 1)) * 2 - 1) * (halfX / scale),
      -((Math.floor(index / columns) / (rows - 1)) * 2 - 1) * (halfZ / scale),
    ];
    const bells = COMPONENTS.map((component) => bell(point, component));
    levels[index] = bells.reduce((sum, value) => sum + value, 0);
    tones[index] = bells[CONDITIONAL_INDEX] / (levels[index] + 1e-9);
  }
  mesh.load(levels, tones);
  const heightAt = (point) => COMPONENTS.reduce((sum, component) => sum + bell(point, component), 0) * config.relief;

  let params = initialParams;
  let seed = config.seed;
  let paths;
  let stats;
  let time = 0;
  let clock = 0;
  let size = null;

  const begin = () => {
    const { samples, paths: raw } = sampleGuided({ w: params.guidance, count: particles, steps, seed, trajectories: particles });
    stats = sampleStats(samples);
    paths = raw.map((path) => ({
      // Particles rain down onto the landscape while the noise is removed.
      points: path.map(([x, y], step) => [
        x * scale, Math.max(heightAt([x, y]), 0) + 0.02 + config.dropHeight * (1 - times[step]) ** 1.5, -y * scale,
      ]),
      colour: colours.paper,
    }));
    traces.load(paths, times);
    time = 0;
  };
  begin();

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
    restart() { time = 0; },
    finish() { time = 1; },
    progress: () => time,
    seek(fraction) { time = fraction; },
    update(seconds) {
      clock += seconds;
      time = Math.min(1, time + seconds / config.seconds);
      return time < 1;
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      dots.clear();
      paths.forEach((path) => dots.add(pointAt(path, times, time), colours.paper, 36));
      beginScene(gl, colours.night);
      mesh.draw(view, {
        low: colours.sky, middle: colours.steel, high: colours.gold, night: colours.night, ground: config.ground, bands: config.bands, pixelRatio: size.pixelRatio,
      });
      traces.draw(view, { time, tail: config.tail, width: 1.3, faint: 0.05, pixelRatio: size.pixelRatio });
      dots.draw(view, { pixelRatio: size.pixelRatio });

      beginOverlay(context, size);
      COMPONENTS.forEach(({ mean }, index) => {
        const wanted = index === CONDITIONAL_INDEX;
        const [x, y] = orbit.project([mean[0] * scale, config.relief + 0.14, -mean[1] * scale]);
        drawLabel(context, wanted ? 'what you asked for' : 'something else', x, y, {
          font: `${wanted ? 700 : 560} 14px ${fontFamily}`, night: palette.night, colour: wanted ? palette.gold : palette.ice,
        });
      });
    },
    readouts: () => [
      { label: 'Close to what you asked', value: `${Math.round(stats.nearMode * 100)}%` },
      { label: 'Variety, real data is 0.64', value: stats.spread.toFixed(2) },
    ],
    dispose() {
      mesh.dispose();
      traces.dispose();
      dots.dispose();
    },
  };
}
