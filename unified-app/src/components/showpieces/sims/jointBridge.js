import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createDenoiseRun, jointModel as model } from './denoiseRun.js';
import { addPatch, patchCentre } from './digitPanel.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';
import { planJoint } from '../../../animations/joint-attention/jointModel.js';

const HEAD_COLOURS = ['gold', 'rose', 'mint', 'violet'];

export function createSimulation({ gl, context, fontFamily, config, palette, params }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const run = createDenoiseRun(config, params);
  const plan = planJoint(config);
  const tokens = model.letters + model.patches;
  const boxes = createBoxField(gl, model.side ** 2 + tokens);
  const ribbons = createRibbonField(gl, model.heads * tokens);
  let focus = model.letters + config.focus;
  let clock = 0;
  let size = null;

  const isLetter = (token) => token < model.letters;
  const spot = (token) => (isLetter(token)
    ? [(token - (model.letters - 1) / 2) * config.letterGap, config.wordHeight, config.wordDepth]
    : patchCentre(model, token - model.letters, { centre: config.picture, pixel: config.pixel, gap: config.patchGap }));
  const weightsOf = (head) => run.frame().attention[Number(run.params().layer) - 1][head][focus];
  const wordShare = () => Array.from({ length: model.heads }, (_, head) => (
    [...weightsOf(head)].slice(0, model.letters).reduce((sum, weight) => sum + weight, 0)
  )).reduce((sum, share) => sum + share, 0) / model.heads;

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
    pointer(kind, point) {
      const gesture = orbit.pointer(kind, point);
      if (gesture !== 'tap') return gesture === 'drag';
      const distances = Array.from({ length: tokens }, (_, token) => {
        const [x, y] = orbit.project(spot(token));
        return Math.hypot(x - point.x, y - point.y);
      });
      const nearest = Math.min(...distances);
      if (nearest > config.tapRadius) return false;
      focus = distances.indexOf(nearest);
      return true;
    },
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const { word } = run.params();
      const received = new Array(tokens).fill(0);
      ribbons.clear();
      boxes.clear();
      HEAD_COLOURS.slice(0, model.heads).forEach((name, head) => weightsOf(head).forEach((weight, source) => {
        received[source] += weight / model.heads;
        if (weight < config.minWeight || source === focus) return;
        const [from, to] = [spot(source), spot(focus)];
        const lane = (head - (model.heads - 1) / 2) * 0.022;
        ribbons.add({
          from: [from[0] + lane, from[1], from[2] + 0.12], to: [to[0] + lane, to[1], to[2] + 0.12],
          colour: colours[name], alpha: 0.2 + 0.75 * weight, width: 1.2 + weight * config.ribbonWidth, lift: config.lift, bow: (head - 1.5) * 0.05,
        });
      }));
      run.frame().picture.forEach((pixels, position) => {
        const token = model.letters + position;
        const active = token === focus;
        addPatch(boxes, {
          pixels, patch: model.patch, pixel: config.pixel, depth: config.depth, centre: spot(token),
          colour: active ? colours.gold : colours.ice, dim: active ? 1 : 0.45 + Math.min(0.5, received[token] * 3),
        });
      });
      for (let letter = 0; letter < model.letters; letter += 1) {
        const [x, y, z] = spot(letter);
        const edge = config.letterGap * 0.8;
        boxes.add([x, y - edge / 2, z], [edge, edge, 0.08], letter === focus ? colours.gold : blend(colours.night, colours.sky, 0.45 + Math.min(0.55, received[letter] * 2)), received[letter]);
      }
      beginScene(gl, colours.night);
      boxes.draw(view);
      ribbons.draw(view, { time: clock, pixelRatio: size.pixelRatio, behind: true });

      beginOverlay(context, size);
      for (let letter = 0; letter < model.letters; letter += 1) {
        const [x, y, z] = spot(letter);
        const [sx, sy] = orbit.project([x, y, z + 0.05]);
        const [edge] = orbit.project([x + config.letterGap, y, z + 0.05]);
        const known = word[letter];
        drawLabel(context, known ?? 'blank', sx, sy, {
          font: `${known ? 720 : 520} ${Math.abs(edge - sx) * (known ? 0.5 : 0.22)}px ${fontFamily}`, night: palette.night, colour: known ? '#ffffff' : palette.ice,
        });
      }
    },
    readouts: () => [
      { label: 'Looking from', value: isLetter(focus) ? (run.params().word[focus] ? `letter ${run.params().word[focus]}` : 'a blank') : `patch ${focus - model.letters + 1}` },
      { label: 'Attention on the word', value: `${Math.round(wordShare() * 100)}%` },
      { label: 'SD3 image→text pairs', value: `${(plan.imageTextShare * 100).toFixed(1)}%` },
    ],
    dispose() {
      boxes.dispose();
      ribbons.dispose();
    },
  };
}
