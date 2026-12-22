import { createOrbit } from './camera.js';
import { climb, expectedReward } from './clippedPolicyModel.js';
import { createGlowField } from './glowField.js';
import { createHeightMesh } from './heightMesh.js';
import { beginOverlay, beginScene, clamp01, drawLabel, rgbPalette } from './scene.js';
import { createTraceField, pointAt } from './traceField.js';

const LOW = [0.05, 0.09, 0.2];

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const { bounds, settings, halfX, halfZ, runs, batches } = config;
  const [columns, rows] = config.mesh;
  const mesh = createHeightMesh(gl, { columns, rows, halfX, halfZ, relief: config.relief });
  const traces = createTraceField(gl, runs * 2 * batches);
  const heads = createGlowField(gl, runs * 2);
  const times = Array.from({ length: batches + 1 }, (_, index) => index);
  const levelOf = (reward) => clamp01((reward - settings.fall) / (1 - settings.fall));
  const reach = (range, share) => range[0] + (range[1] - range[0]) * share;
  const share = (range, value) => (value - range[0]) / (range[1] - range[0]);
  mesh.load(Float32Array.from({ length: columns * rows }, (_, index) => levelOf(expectedReward(
    reach(bounds.mean, (index % columns) / (columns - 1)),
    reach(bounds.logSpread, Math.floor(index / columns) / (rows - 1)),
    settings,
  ))));

  let params = initialParams;
  let seed = config.seed;
  let climbers;
  let time = 0;
  let clock = 0;
  let size = null;

  const place = ([mean, logSpread]) => [
    (share(bounds.mean, mean) * 2 - 1) * halfX,
    levelOf(expectedReward(mean, logSpread, settings)) * config.relief + 0.012,
    (share(bounds.logSpread, logSpread) * 2 - 1) * halfZ,
  ];
  const begin = () => {
    climbers = [null, params.clip].flatMap((clip) => Array.from({ length: runs }, (_, run) => {
      const path = climb({ ...config, clip, epochs: params.epochs, seed: seed * 1000 + run });
      return {
        clipped: clip !== null, path, points: path.map(place), colour: clip === null ? colours.rose : colours.gold,
      };
    }));
    traces.load(climbers, times);
    time = 0;
  };
  begin();
  const average = (clipped) => {
    const group = climbers.filter((climber) => climber.clipped === clipped);
    const step = Math.min(batches, Math.round(time));
    return group.reduce((sum, { path }) => sum + expectedReward(...path[step], settings), 0) / group.length;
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
    act() {
      seed += 1;
      begin();
    },
    restart() { time = 0; },
    finish() { time = batches; },
    progress: () => time / batches,
    seek(fraction) { time = fraction * batches; },
    update(seconds) {
      clock += seconds;
      time = Math.min(batches, time + (seconds * batches) / config.seconds);
      return time < batches;
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      heads.clear();
      climbers.forEach((climber) => heads.add(pointAt(climber, times, time), climber.colour, 62));
      beginScene(gl, colours.night);
      mesh.draw(view, {
        low: LOW, middle: [0.08, 0.24, 0.4], high: [0.16, 0.44, 0.62], night: colours.night, bands: config.bands, pixelRatio: size.pixelRatio,
      });
      traces.draw(view, { time, tail: config.tail, width: 1.8, faint: 0.22, pixelRatio: size.pixelRatio });
      heads.draw(view, { pixelRatio: size.pixelRatio });

      beginOverlay(context, size);
      const label = (point, text, colour) => {
        const [x, y] = orbit.project(point);
        drawLabel(context, text, x, y, { font: `600 14px ${fontFamily}`, night: palette.night, colour });
      };
      label(place([settings.edge + 0.75, reach(bounds.logSpread, 0.25)]), 'cliff', palette.rose);
      const [x, y, z] = place(config.start);
      label([x, y + 0.12, z], 'start', palette.paper);
    },
    readouts: () => [
      { label: 'Batch', value: `${Math.round(time)} of ${batches}` },
      { label: 'Reward with the clip', value: average(true).toFixed(2) },
      { label: 'Reward without it', value: average(false).toFixed(2) },
    ],
    dispose() {
      mesh.dispose();
      traces.dispose();
      heads.dispose();
    },
  };
}
