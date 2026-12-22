import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createDenoiseRun, jointModel as model } from './denoiseRun.js';
import { addPatch, addPicture } from './digitPanel.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

const DIALS = ['shift', 'scale', 'gate', 'shift', 'scale', 'gate'];
const DIAL_COLOURS = { shift: 'mint', scale: 'violet', gate: 'rose' };

export function createSimulation({ gl, context, fontFamily, config, palette, params }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const run = createDenoiseRun(config, params);
  const sheets = model.layers + 1;
  const boxes = createBoxField(gl, sheets * model.patches * model.width + 4 * model.side ** 2 + model.layers * DIALS.length);
  let clock = 0;
  let size = null;

  const columnX = (token) => (token - (model.patches - 1) / 2) * config.columnGap;
  const sheetY = (sheet) => config.firstSheet + sheet * config.sheetGap;
  const topY = sheetY(sheets - 1) + config.sheetGap;
  const edge = (model.patches / 2) * config.columnGap;

  return {
    ...run.controls,
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    update(seconds) {
      clock += seconds;
      run.advance(seconds);
      return true;
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const { picture, clean, states, modulation } = run.frame();
      const front = (model.width / 2) * config.featureGap;
      // A pulse climbs from the noisy patches to the prediction on every step.
      const pulse = ((run.time() % 1) || (run.time() >= config.steps ? 1 : 0)) * (sheets + 1);
      boxes.clear();
      states.forEach((all, sheet) => {
        const rows = all.slice(model.letters);
        const peak = Math.max(...rows.map((state) => Math.max(...state.map(Math.abs))));
        const lit = Math.exp(-((pulse - sheet - 0.5) ** 2) * 1.6);
        rows.forEach((state, token) => state.forEach((raw, k) => {
          const strength = Math.min(1, (Math.abs(raw) / peak) * 1.7);
          boxes.add(
            [columnX(token), sheetY(sheet), (k - (model.width - 1) / 2) * config.featureGap],
            [config.columnGap * 0.7, 0.008 + strength * config.barHeight, config.featureGap * 0.76],
            blend(colours.night, raw > 0 ? colours.gold : colours.sky, (0.2 + 0.7 * strength) * (0.6 + 0.4 * lit)), strength * (0.15 + 0.85 * lit),
          );
        }));
      });
      picture.forEach((pixels, token) => addPatch(boxes, {
        pixels, patch: model.patch, pixel: config.columnGap * 0.4, depth: 0.05, centre: [columnX(token), 0, front], colour: colours.ice,
      }));
      clean.forEach((pixels, token) => addPatch(boxes, {
        pixels, patch: model.patch, pixel: config.columnGap * 0.4, depth: 0.05, centre: [columnX(token), topY, front], colour: colours.gold,
      }));
      addPicture(boxes, model, picture, { centre: [-edge - config.sideGap, 0.12, front], pixel: config.pixel, depth: 0.07, colour: colours.ice });
      addPicture(boxes, model, clean, { centre: [edge + config.sideGap, topY + 0.06, front], pixel: config.pixel, depth: 0.07, colour: colours.gold });
      modulation.forEach((values, block) => values.forEach((value, dial) => boxes.add(
        [-edge - 0.16 - (DIALS.length - 1 - dial) * config.dialGap, sheetY(block) + config.sheetGap * 0.42, front],
        [config.dialGap * 0.66, 0.012 + Math.min(1, value / config.dialPeak) * config.dialHeight, config.dialGap * 0.66], colours[DIAL_COLOURS[DIALS[dial]]], 0.6,
      )));
      beginScene(gl, colours.night);
      boxes.draw(view);

      beginOverlay(context, size);
      const label = (point, text, colour) => {
        const [x, y] = orbit.project(point);
        drawLabel(context, text, Math.min(size.width - 48, Math.max(48, x)), Math.min(size.height - 12, y), { font: `600 13px ${fontFamily}`, night: palette.night, colour });
      };
      const half = model.side * config.pixel * 0.5 + 0.07;
      label([-edge - config.sideGap, 0.12 - half, front], 'noisy picture', palette.ice);
      label([edge + config.sideGap, topY + 0.06 + half, front], 'best guess', palette.gold);
      for (let block = 0; block < model.layers; block += 1) label([edge + 0.2, sheetY(block + 1), front], `block ${block + 1}`, palette.ice);
      label([-edge - 0.16 - 2.5 * config.dialGap, sheetY(model.layers - 1) + config.sheetGap * 0.42 + config.dialHeight + 0.1, front], 'time and prompt', palette.rose);
    },
    readouts: () => {
      const gates = run.frame().modulation.flatMap((values) => [values[2], values[5]]);
      return [
        { label: 'Step', value: `${Math.floor(run.time() + 1e-6)} of ${config.steps}` },
        { label: 'Noise left', value: `${Math.round(run.frame().moment * 100)}%` },
        { label: 'Average gate', value: (gates.reduce((sum, value) => sum + value, 0) / gates.length).toFixed(2) },
      ];
    },
    dispose: () => boxes.dispose(),
  };
}
