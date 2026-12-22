import { crossCorrelate2d, padInput } from '../../../animations/conv2d/conv2dModel.js';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, clamp01, drawLabel, rgbPalette } from './scene.js';

function rasterise(glyph, side, fontFamily) {
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.font = `800 ${side * 0.98}px ${fontFamily}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(glyph, side / 2, side * 0.55);
  const { data } = context.getImageData(0, 0, side, side);
  return Array.from({ length: side }, (_, row) => (
    Array.from({ length: side }, (__, column) => data[(row * side + column) * 4 + 3] / 255)
  ));
}

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const { side, span, gap } = config;
  const pitch = span / side;
  const cells = side * side;
  const orbit = createOrbit(config.camera);
  const boxes = createBoxField(gl, cells * 2);
  const beams = createRibbonField(gl, 12);
  const colours = rgbPalette(palette);
  let params = initialParams;
  let image = rasterise(config.glyph, side, fontFamily);
  let output;
  let peak;
  let time = 0;
  let clock = 0;
  let size = null;
  let painting = false;

  const kernel = () => config.kernels[params.kernel];
  const convolve = () => {
    output = crossCorrelate2d(padInput(image, 1), kernel());
    const reach = kernel().flat().reduce((sum, value) => sum + Math.abs(value), 0);
    peak = Math.max(reach * 0.25, ...output.map((row) => Math.max(...row.map(Math.abs))));
  };
  convolve();

  const place = (row, column) => [(column - (side - 1) / 2) * pitch, (row - (side - 1) / 2) * pitch];
  const cursor = () => Math.min(cells - 1, Math.floor(time * cells));
  const paint = (point) => {
    const hit = orbit.pick(point, config.inputHeight * 0.5);
    if (!hit) return false;
    const [column, row] = hit.map((value) => value / pitch + (side - 1) / 2);
    if (Math.max(Math.abs(hit[0]), Math.abs(hit[1])) > span / 2) return false;
    image = image.map((line, r) => line.map((value, c) => (
      Math.max(value, clamp01(config.brush + 0.5 - Math.hypot(r - row, c - column)))
    )));
    convolve();
    return true;
  };

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams(next) {
      params = next;
      convolve();
      time = 0;
    },
    act(id) {
      image = id === 'clear' ? image.map((row) => row.map(() => 0)) : rasterise(config.glyph, side, fontFamily);
      convolve();
      time = id === 'clear' ? 1 : 0;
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
    pointer(kind, point) {
      if (kind === 'down') painting = paint(point);
      if (painting) {
        if (kind === 'move') paint(point);
        if (kind === 'up' || kind === 'cancel') painting = false;
        return true;
      }
      return orbit.pointer(kind, point) === 'drag';
    },
    draw() {
      const at = cursor();
      const atRow = Math.floor(at / side);
      const atColumn = at % side;
      const sweeping = time < 1;
      const view = orbit.aim({ yawOffset: Math.sin(clock * 0.3) * config.camera.sway });

      boxes.clear();
      image.forEach((line, row) => line.forEach((value, column) => {
        const [x, z] = place(row, column);
        const inPatch = sweeping && Math.abs(row - atRow) <= 1 && Math.abs(column - atColumn) <= 1;
        boxes.add(
          [x, 0, z],
          [pitch * 0.86, 0.01 + value * config.inputHeight, pitch * 0.86],
          inPatch ? colours.gold : blend([0.07, 0.17, 0.27], colours.paper, value * 0.85),
          inPatch ? 0.8 : value * 0.25,
        );
      }));
      output.forEach((line, row) => line.forEach((value, column) => {
        const [x, z] = place(row, column);
        const index = row * side + column;
        const age = time * cells - index;
        const shown = sweeping ? clamp01(age / config.settleCells) : 1;
        const flash = sweeping && age > 0 ? Math.exp(-age / config.settleCells) : 0;
        const strength = Math.min(1, Math.abs(value) / peak);
        // Silent cells stay empty so the picture below remains visible.
        if (strength * shown < config.silence && flash < config.silence) return;
        const hue = value > 0 ? colours.gold : colours.sky;
        boxes.add(
          [x, gap, z],
          [pitch * 0.86, 0.01 + (value / peak) * config.outputHeight * shown, pitch * 0.86],
          blend(blend([0.05, 0.13, 0.22], hue, strength * shown), [1, 1, 1], flash * 0.7),
          strength * shown * 0.6 + flash,
        );
      }));

      beams.clear();
      const half = span / 2;
      [[-half, -half], [half, -half], [half, half], [-half, half]].forEach(([x, z], index, corners) => {
        const [nextX, nextZ] = corners[(index + 1) % corners.length];
        beams.add({ from: [x, gap, z], to: [nextX, gap, nextZ], colour: colours.ice, alpha: 0.5, width: 1.6 });
        beams.add({ from: [x, 0, z], to: [nextX, 0, nextZ], colour: colours.ice, alpha: 0.3, width: 1.2 });
      });
      if (sweeping) {
        const [x, z] = place(atRow, atColumn);
        [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]].forEach(([dx, dz]) => beams.add({
          from: [x + dx * pitch, config.inputHeight, z + dz * pitch],
          to: [x, gap, z],
          colour: colours.gold,
          alpha: 0.8,
          width: 3,
        }));
      }
      beginScene(gl, colours.night);
      boxes.draw(view);
      beams.draw(view, { time: clock * 1.5, pixelRatio: size.pixelRatio, behind: true });

      beginOverlay(context, size);
      const { night } = palette;
      const labelFont = `580 13px ${fontFamily}`;
      const edge = span / 2 + 0.1;
      const [inputX, inputY] = orbit.project([0, 0, edge]);
      const [outputX, outputY] = orbit.project([edge * 0.45, gap, -edge]);
      drawLabel(context, 'Picture', Math.max(36, inputX), Math.min(size.height - 14, inputY + 14), { font: labelFont, night, colour: palette.paper });
      drawLabel(context, 'Feature map', Math.min(size.width - 48, outputX), outputY - 12, { font: labelFont, night, colour: palette.gold });

      const cell = size.width < config.kernelCell.below ? config.kernelCell.narrow : config.kernelCell.wide;
      const patch = sweeping
        ? [-1, 0, 1].map((dr) => [-1, 0, 1].map((dc) => image[atRow + dr]?.[atColumn + dc] ?? 0))
        : null;
      kernel().forEach((line, row) => line.forEach((weight, column) => {
        const x = 18 + column * (cell + 3);
        const y = 18 + row * (cell + 3);
        const share = patch ? Math.abs(weight * patch[row][column]) : 0;
        context.globalAlpha = 0.28 + 0.6 * Math.min(1, share);
        context.fillStyle = weight >= 0 ? palette.gold : palette.sky;
        context.fillRect(x, y, cell, cell);
        context.globalAlpha = 1;
        context.fillStyle = '#ffffff';
        context.font = `640 13px ${fontFamily}`;
        context.fillText(Number.isInteger(weight) ? String(weight) : weight.toFixed(2), x + cell / 2, y + cell / 2 + 1);
      }));
    },
    readouts() {
      const at = cursor();
      const value = output[Math.floor(at / side)][at % side];
      const done = time >= 1;
      const strongest = output.flat().reduce((best, next) => (Math.abs(next) > Math.abs(best) ? next : best), 0);
      return [
        { label: 'Position', value: done ? 'All done' : `${Math.floor(at / side) + 1}, ${(at % side) + 1}` },
        { label: done ? 'Strongest response' : 'Weighted sum here', value: (done ? strongest : value).toFixed(2) },
        { label: 'Weights reused', value: `9 for ${cells.toLocaleString('en')} spots` },
      ];
    },
    dispose() {
      boxes.dispose();
      beams.dispose();
    },
  };
}
