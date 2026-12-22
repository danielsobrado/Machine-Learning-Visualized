import asset from '../assets/digits.json';
import { decodeTensor } from './asset.js';
import { createOrbit } from './camera.js';
import { fitPca, orthonormalise, reconstruct, varianceAlong } from './digitPcaModel.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette, smooth } from './scene.js';
import { createSpriteCloud } from './spriteCloud.js';

const SIDE = asset.side;
const PIXELS = SIDE * SIDE;
const LABEL_COLOURS = ['gold', 'rose', 'mint', 'ice', 'violet', 'coral', 'sky', 'paper', 'lime', 'orchid'];

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const pca = fitPca(decodeTensor(asset.images), PIXELS);
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const sprites = createSpriteCloud(gl, { side: SIDE, count: pca.count });
  sprites.setColours(asset.labels.map((label) => colours[LABEL_COLOURS[label]]));
  const { positions } = sprites;
  const axes = createRibbonField(gl, 3);

  const rawAxes = config.startPixels.map(([row, column]) => (
    Array.from({ length: PIXELS }, (_, pixel) => Number(pixel === row * SIDE + column))
  ));
  const principal = pca.components.slice(0, 3).map((component) => Array.from(component));
  // Choose signs so the turn from pixels to components is never a half rotation.
  const finalAxes = principal.map((axis, index) => {
    const overlap = axis.reduce((sum, value, i) => sum + value * rawAxes[index][i], 0);
    return overlap < 0 ? axis.map((value) => -value) : axis;
  });

  let params = initialParams;
  let time = 0;
  let clock = 0;
  let size = null;
  let basis;

  const uploadImages = () => sprites.setPictures(reconstruct(pca, params.kept));
  uploadImages();

  const turnTo = (next) => {
    time = next;
    const amount = smooth(time);
    basis = orthonormalise(rawAxes.map((axis, index) => blend(axis, finalAxes[index], amount)));
    for (let row = 0; row < pca.count; row += 1) {
      basis.forEach((axis, dimension) => {
        let sum = 0;
        for (let i = 0; i < PIXELS; i += 1) sum += axis[i] * pca.centred[row * PIXELS + i];
        positions[row * 3 + dimension] = sum * config.spread;
      });
    }
  };
  turnTo(0);
  const variancesInView = () => basis.reduce((sum, axis) => sum + varianceAlong(pca.covariance, axis), 0) / pca.total;

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams(next) {
      const changed = next.kept !== params.kept;
      params = next;
      if (changed) uploadImages();
    },
    restart() { turnTo(0); },
    finish() { turnTo(1); },
    progress: () => time,
    seek: turnTo,
    update(seconds) {
      clock += seconds;
      if (time < 1) turnTo(Math.min(1, time + seconds / config.seconds));
      return true;
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const reach = config.axisLength;
      axes.clear();
      [[reach, 0, 0], [0, reach * 0.8, 0], [0, 0, reach]].forEach((end) => axes.add({
        from: end.map((value) => -value), to: end, colour: colours.steel, alpha: 0.35, width: 1.4,
      }));
      beginScene(gl, colours.night);
      axes.draw(view, { time: 0, pixelRatio: size.pixelRatio });
      const centre = Math.hypot(...view.eye.map((value, axis) => value - config.camera.target[axis]));
      sprites.draw(view, {
        size: config.spriteSize * size.pixelRatio * Math.min(1, size.height / 560), fog: [centre - 0.9, centre + 1.5],
      });

      beginOverlay(context, size);
      const names = time < 0.5 ? ['one pixel', 'another pixel', 'a third pixel'] : ['component 1', 'component 2', 'component 3'];
      [[reach, 0, 0], [0, reach * 0.8, 0], [0, 0, reach]].forEach((end, index) => {
        const [x, y] = orbit.project(end);
        drawLabel(context, names[index], Math.min(size.width - 50, Math.max(50, x)), Math.max(16, y - 10), {
          font: `580 13px ${fontFamily}`, night: palette.night, colour: palette.ice, alpha: Math.abs(time - 0.5) * 2,
        });
      });
    },
    readouts() {
      const kept = pca.variances.slice(0, params.kept).reduce((sum, value) => sum + value, 0) / pca.total;
      return [
        { label: 'Variation you can see', value: `${Math.round(variancesInView() * 100)}%` },
        { label: 'Kept in each image', value: `${Math.round(kept * 100)}%` },
        { label: 'Numbers per image', value: `${params.kept} of ${PIXELS}` },
      ];
    },
    dispose() {
      sprites.dispose();
      axes.dispose();
    },
  };
}
