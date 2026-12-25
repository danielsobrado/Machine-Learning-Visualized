import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createDenoiseRun, jointModel as model } from './denoiseRun.js';
import { addPicture, patchCentre } from './digitPanel.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, drawLabel, rgbPalette } from './scene.js';
import { planSd3 } from '../../../animations/sd3-overview/sd3Model.js';

export function createSimulation({ gl, context, fontFamily, config, palette, params }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const run = createDenoiseRun(config, params);
  const boxes = createBoxField(gl, (config.echoes + 1) * model.side ** 2 + model.letters);
  const ribbons = createRibbonField(gl, model.letters * model.patches);
  let clock = 0;
  let size = null;

  const picture = { centre: config.picture, pixel: config.pixel };
  const letterSpot = (index, count) => [
    config.word[0], config.word[1] - (index - (count - 1) / 2) * config.letterGap, config.word[2],
  ];

  return {
    ...run.controls,
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    update(seconds) {
      clock += seconds;
      return run.advance(seconds);
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const { word } = run.params();
      const letters = [...word];
      const time = run.time();
      const step = Math.floor(time + 1e-6);
      boxes.clear();
      ribbons.clear();
      addPicture(boxes, model, run.frame().picture, { ...picture, depth: config.depth, colour: colours.gold });
      for (let echo = 1; echo <= config.echoes; echo += 1) {
        const past = step - echo * config.echoStride;
        if (past < 0) break;
        const back = echo - 1 + (time % config.echoStride) / config.echoStride + 0.5;
        addPicture(boxes, model, run.frame(past - (past % config.echoStride)).picture, {
          ...picture,
          centre: [picture.centre[0] + back * config.echoShift[0], picture.centre[1] + back * config.echoShift[1], picture.centre[2] + back * config.echoShift[2]],
          depth: config.depth * 0.5, colour: colours.ice, dim: 0.62 * (1 - echo / (config.echoes + 1)),
        });
      }
      letters.forEach((_, letter) => {
        const [x, y, z] = letterSpot(letter, letters.length);
        boxes.add([x, y - config.letterGap * 0.42, z], [config.letterGap * 0.84, config.letterGap * 0.84, 0.07], colours.sky, 0.25);
        for (let position = 0; position < model.patches; position += 1) {
          const weight = config.layers.reduce((sum, layer) => sum + run.attention(layer, model.letters + position, letter), 0) / config.layers.length;
          if (weight < config.minWeight) continue;
          const to = patchCentre(model, position, picture);
          ribbons.add({
            from: [x + config.letterGap * 0.42, y, z + 0.04], to: [to[0], to[1], to[2] + config.depth * 0.6],
            colour: colours.ice, alpha: Math.min(0.9, 0.12 + weight * 2.4), width: 1 + weight * config.ribbonWidth, lift: 0.12,
          });
        }
      });
      beginScene(gl, colours.night);
      boxes.draw(view);
      ribbons.draw(view, { time: clock, pixelRatio: size.pixelRatio });

      beginOverlay(context, size);
      letters.forEach((letter, index) => {
        const [x, y, z] = letterSpot(index, letters.length);
        const [sx, sy] = orbit.project([x, y, z + 0.04]);
        const [, below] = orbit.project([x, y - config.letterGap, z + 0.04]);
        drawLabel(context, letter, sx, sy, { font: `720 ${Math.abs(below - sy) * 0.62}px ${fontFamily}`, night: palette.night, colour: '#ffffff' });
      });
      const [x, y] = orbit.project([picture.centre[0], picture.centre[1] - model.side * config.pixel * 0.5 - 0.12, picture.centre[2]]);
      drawLabel(context, time >= config.steps ? 'finished picture' : 'picture so far', x, y + 6, { font: `600 14px ${fontFamily}`, night: palette.night, colour: palette.gold });
    },
    readouts: () => {
      const plan = planSd3(config);
      return [
        { label: 'Step', value: `${Math.floor(run.time() + 1e-6)} of ${config.steps}` },
        { label: 'Real SD3 tokens at 1024px', value: `${plan.imageTokens.toLocaleString('en')} image + ${plan.textTokens} text` },
        { label: 'Real forwards per picture', value: `${plan.forwards} (${plan.steps} steps, guidance doubles)` },
      ];
    },
    dispose() {
      boxes.dispose();
      ribbons.dispose();
    },
  };
}
