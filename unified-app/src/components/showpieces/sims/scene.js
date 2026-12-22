import { hexToRgb } from '../../terrain/glKit.js';

export const clamp01 = (value) => Math.min(1, Math.max(0, value));
export const smooth = (value) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
export const blend = (from, to, amount) => from.map((value, index) => value + (to[index] - value) * amount);

export function rgbPalette(palette) {
  return Object.fromEntries(Object.entries(palette).map(([name, hex]) => [name, hexToRgb(hex)]));
}

export function beginScene(gl, night) {
  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
  gl.depthMask(true);
  gl.clearColor(...night, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
}

export function beginOverlay(context, { width, height, pixelRatio }) {
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);
  context.globalAlpha = 1;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
}

export function drawLabel(context, text, x, y, { font, colour, night, alpha = 1 }) {
  context.globalAlpha = alpha;
  context.font = font;
  context.lineJoin = 'round';
  context.lineWidth = 4;
  context.strokeStyle = night;
  context.strokeText(text, x, y);
  context.fillStyle = colour;
  context.fillText(text, x, y);
  context.globalAlpha = 1;
}
