import asset from '../assets/digits.json';
import { createBuffer, createProgram, createVertexArray } from '../../terrain/glKit.js';
import { decodeTensor } from './asset.js';
import { createOrbit } from './camera.js';
import { fitPca, orthonormalise, reconstruct, varianceAlong } from './digitPcaModel.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette, smooth } from './scene.js';

const SIDE = asset.side;
const PIXELS = SIDE * SIDE;
const LABEL_COLOURS = ['gold', 'rose', 'mint', 'ice', 'violet', 'coral', 'sky', 'paper', 'lime', 'orchid'];

const SPRITE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aColour;
uniform mat4 uCamera;
uniform float uSize;
out vec3 vColour;
flat out int vRow;
out float vNear;
void main() {
  gl_Position = uCamera * vec4(aPosition, 1.0);
  gl_PointSize = uSize / gl_Position.w;
  vColour = aColour;
  vRow = gl_VertexID;
  vNear = gl_Position.w;
}`;

const SPRITE_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec3 vColour;
flat in int vRow;
in float vNear;
uniform sampler2D uImages;
uniform vec2 uFog;
out vec4 outColor;
float ink(ivec2 cell) {
  if (min(cell.x, cell.y) < 0 || max(cell.x, cell.y) >= ${SIDE}) return 0.0;
  return texelFetch(uImages, ivec2(cell.y * ${SIDE} + cell.x, vRow), 0).r;
}
void main() {
  vec2 p = gl_PointCoord * ${SIDE}.0 - 0.5;
  ivec2 cell = ivec2(floor(p));
  vec2 f = smoothstep(0.0, 1.0, fract(p));
  float value = mix(
    mix(ink(cell), ink(cell + ivec2(1, 0)), f.x),
    mix(ink(cell + ivec2(0, 1)), ink(cell + ivec2(1, 1)), f.x), f.y);
  float body = smoothstep(0.34, 0.52, value);
  if (body < 0.04) discard;
  float haze = 1.0 - smoothstep(uFog.x, uFog.y, vNear);
  outColor = vec4(vColour * (0.40 + 0.75 * haze) * (0.75 + 0.35 * value), body);
}`;

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const pca = fitPca(decodeTensor(asset.images), PIXELS);
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const sprite = createProgram(gl, SPRITE_VERTEX, SPRITE_FRAGMENT);
  const positions = new Float32Array(pca.count * 3);
  const positionBuffer = createBuffer(gl, positions.byteLength, gl.DYNAMIC_DRAW);
  const colourBuffer = createBuffer(gl, new Float32Array(asset.labels.flatMap((label) => colours[LABEL_COLOURS[label]])));
  const vertexArray = createVertexArray(gl, [[0, 3, positionBuffer], [1, 3, colourBuffer]]);
  const axes = createRibbonField(gl, 3);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST));
  [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE));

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

  const uploadImages = () => {
    const images = reconstruct(pca, params.kept);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const bytes = Uint8Array.from(images, (value) => Math.round(Math.min(1, Math.max(0, value)) * 255));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, PIXELS, pca.count, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
  };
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
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(sprite.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(sprite.uniform.uImages, 0);
      gl.uniformMatrix4fv(sprite.uniform.uCamera, false, view.matrix);
      gl.uniform1f(sprite.uniform.uSize, config.spriteSize * size.pixelRatio * Math.min(1, size.height / 560));
      const centre = Math.hypot(...view.eye.map((value, axis) => value - config.camera.target[axis]));
      gl.uniform2f(sprite.uniform.uFog, centre - 0.9, centre + 1.5);
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
      gl.bindVertexArray(vertexArray);
      gl.drawArrays(gl.POINTS, 0, pca.count);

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
      gl.deleteProgram(sprite.program);
      [positionBuffer, colourBuffer].forEach((item) => gl.deleteBuffer(item));
      gl.deleteVertexArray(vertexArray);
      gl.deleteTexture(texture);
      axes.dispose();
    },
  };
}
