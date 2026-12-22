import { trueSamples } from '../../../animations/diffusion-sampling/diffusionSamplingModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { averageLength, landedShare, samplePaths } from './samplerModel.js';
import { beginOverlay, beginScene, drawLabel, rgbPalette } from './scene.js';
import { createTraceField, pointAt } from './traceField.js';

const METHOD_COLOURS = { ddpm: 'coral', ddim: 'ice', flow: 'mint' };

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const traces = createTraceField(gl, config.paths * config.maxSteps);
  const dots = createGlowField(gl, config.paths + config.realPoints);
  const place = (share, [x, y]) => [(share - 0.5) * config.length, y * config.scale, x * config.scale];
  const real = trueSamples(config.realPoints, config.seed).map((point) => place(1, point));
  let params = initialParams;
  let seed = config.seed;
  let paths;
  let times;
  let landed;
  let travelled;
  let time = 0;
  let clock = 0;
  let size = null;

  const begin = () => {
    const raw = samplePaths({ ...params, count: config.paths, seed });
    times = Array.from({ length: params.steps + 1 }, (_, step) => step / params.steps);
    paths = raw.map((path) => ({
      points: path.map((point, step) => place(times[step], point)), colour: colours[METHOD_COLOURS[params.method]],
    }));
    landed = landedShare(raw.map((path) => path.at(-1)));
    travelled = averageLength(raw);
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
      seed += 2;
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
      real.forEach((point) => dots.add(point, colours.gold, 17, 0.4));
      paths.forEach((path) => dots.add(pointAt(path, times, time), path.colour, 40));
      beginScene(gl, colours.night);
      traces.draw(view, { time, tail: config.tail, width: 1.5, faint: 0.2, pixelRatio: size.pixelRatio });
      dots.draw(view, { pixelRatio: size.pixelRatio });

      beginOverlay(context, size);
      [[0, 'pure noise', palette.ice], [1, 'real data', palette.gold]].forEach(([share, text, colour]) => {
        const [x, y] = orbit.project([(share - 0.5) * config.length, -config.scale * 3.1, 0]);
        drawLabel(context, text, Math.min(size.width - 45, Math.max(45, x)), Math.min(size.height - 14, y), {
          font: `620 14px ${fontFamily}`, night: palette.night, colour,
        });
      });
    },
    readouts: () => [
      { label: 'Step', value: `${Math.floor(time * params.steps + 1e-6)} of ${params.steps}` },
      { label: 'Average path length', value: travelled.toFixed(1) },
      { label: 'Land where real data lives', value: `${Math.round(landed * 100)}%` },
    ],
    dispose() {
      traces.dispose();
      dots.dispose();
    },
  };
}
