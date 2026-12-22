import { createBuffer, createProgram, createVertexArray } from '../../terrain/glKit.js';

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

const spriteFragment = (side) => `#version 300 es
precision highp float;
precision highp sampler2D;
in vec3 vColour;
flat in int vRow;
in float vNear;
uniform sampler2D uImages;
uniform vec2 uFog;
out vec4 outColor;
float ink(ivec2 cell) {
  if (min(cell.x, cell.y) < 0 || max(cell.x, cell.y) >= ${side}) return 0.0;
  return texelFetch(uImages, ivec2(cell.y * ${side} + cell.x, vRow), 0).r;
}
void main() {
  vec2 p = gl_PointCoord * ${side}.0 - 0.5;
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

// Draws small square pictures as points in space. Pictures hold side x side brightness values in 0..1.
export function createSpriteCloud(gl, { side, count }) {
  const sprite = createProgram(gl, SPRITE_VERTEX, spriteFragment(side));
  const positions = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  const positionBuffer = createBuffer(gl, positions.byteLength, gl.DYNAMIC_DRAW);
  const colourBuffer = createBuffer(gl, colours.byteLength, gl.DYNAMIC_DRAW);
  const vertexArray = createVertexArray(gl, [[0, 3, positionBuffer], [1, 3, colourBuffer]]);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST));
  [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE));

  return {
    positions,
    setColours(list) {
      list.forEach((colour, index) => colours.set(colour, index * 3));
      gl.bindBuffer(gl.ARRAY_BUFFER, colourBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, colours);
    },
    setPictures(values) {
      const bytes = Uint8Array.from(values, (value) => Math.round(Math.min(1, Math.max(0, value)) * 255));
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, side * side, count, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
    },
    draw(view, { size, fog }) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(sprite.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(sprite.uniform.uImages, 0);
      gl.uniformMatrix4fv(sprite.uniform.uCamera, false, view.matrix);
      gl.uniform1f(sprite.uniform.uSize, size);
      gl.uniform2f(sprite.uniform.uFog, ...fog);
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
      gl.bindVertexArray(vertexArray);
      gl.drawArrays(gl.POINTS, 0, count);
    },
    dispose() {
      gl.deleteProgram(sprite.program);
      [positionBuffer, colourBuffer].forEach((item) => gl.deleteBuffer(item));
      gl.deleteVertexArray(vertexArray);
      gl.deleteTexture(texture);
    },
  };
}
