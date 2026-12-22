import { createBuffer, createProgram, createVertexArray } from '../../terrain/glKit.js';

const MESH_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aLevel;
uniform mat4 uCamera;
out vec3 vNormal;
out vec2 vPlace;
out float vLevel;
out float vTone;
void main() {
  gl_Position = uCamera * vec4(aPosition, 1.0);
  vNormal = aNormal;
  vPlace = aPosition.xz;
  vLevel = aLevel.x;
  vTone = aLevel.y;
}`;

const MESH_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec2 vPlace;
in float vLevel;
in float vTone;
uniform vec3 uLow;
uniform vec3 uMiddle;
uniform vec3 uHigh;
uniform vec3 uNight;
uniform vec2 uHalf;
uniform float uBands;
uniform float uGround;
uniform float uPixelRatio;
out vec4 outColor;
void main() {
  float lit = clamp(dot(normalize(vNormal), normalize(vec3(-0.45, 0.8, 0.45))), 0.0, 1.0);
  vec3 color = vTone < 0.5 ? mix(uLow, uMiddle, vTone * 2.0) : mix(uMiddle, uHigh, vTone * 2.0 - 1.0);
  color *= mix(uGround, 1.0, smoothstep(0.0, 0.3, vLevel));
  color *= 0.35 + 0.75 * lit;
  float bands = vLevel * uBands;
  float line = 1.0 - smoothstep(0.0, uPixelRatio, abs(fract(bands - 0.5) - 0.5) / max(fwidth(bands), 1e-5));
  color += vec3(0.6, 0.85, 1.0) * line * 0.22;
  vec2 edge = smoothstep(vec2(0.0), uHalf * 0.12, uHalf - abs(vPlace));
  outColor = vec4(mix(uNight, color, edge.x * edge.y), 1.0);
}`;

const FLOATS = 8;

// A lit surface over [-halfX, halfX] x [-halfZ, halfZ]; levels in 0..1 set the height, tones in 0..1 the colour.
export function createHeightMesh(gl, { columns, rows, halfX, halfZ, relief }) {
  const mesh = createProgram(gl, MESH_VERTEX, MESH_FRAGMENT);
  const data = new Float32Array(columns * rows * FLOATS);
  const buffer = createBuffer(gl, data.byteLength, gl.DYNAMIC_DRAW);
  const indices = new Uint32Array((columns - 1) * (rows - 1) * 6);
  let cursor = 0;
  for (let row = 0; row < rows - 1; row += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      const vertex = row * columns + column;
      indices.set([vertex, vertex + columns, vertex + 1, vertex + 1, vertex + columns, vertex + columns + 1], cursor);
      cursor += 6;
    }
  }
  const indexBuffer = createBuffer(gl, indices, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
  const stride = FLOATS * 4;
  const vertexArray = createVertexArray(gl, [
    [0, 3, buffer, 0, stride, 0], [1, 3, buffer, 0, stride, 12], [2, 2, buffer, 0, stride, 24],
  ], indexBuffer);

  return {
    load(levels, tones = levels) {
      const at = (row, column) => levels[Math.min(rows - 1, Math.max(0, row)) * columns + Math.min(columns - 1, Math.max(0, column))];
      const stepX = (2 * halfX) / (columns - 1);
      const stepZ = (2 * halfZ) / (rows - 1);
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          const slopeX = ((at(row, column + 1) - at(row, column - 1)) * relief) / (2 * stepX);
          const slopeZ = ((at(row + 1, column) - at(row - 1, column)) * relief) / (2 * stepZ);
          const level = at(row, column);
          data.set([
            column * stepX - halfX, level * relief, row * stepZ - halfZ, -slopeX, 1, -slopeZ, level, tones[row * columns + column],
          ], (row * columns + column) * FLOATS);
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    },
    draw(view, { low, middle, high, night, bands, pixelRatio, ground = 1 }) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.useProgram(mesh.program);
      gl.uniformMatrix4fv(mesh.uniform.uCamera, false, view.matrix);
      gl.uniform3fv(mesh.uniform.uLow, low);
      gl.uniform3fv(mesh.uniform.uMiddle, middle);
      gl.uniform3fv(mesh.uniform.uHigh, high);
      gl.uniform3fv(mesh.uniform.uNight, night);
      gl.uniform2f(mesh.uniform.uHalf, halfX, halfZ);
      gl.uniform1f(mesh.uniform.uBands, bands);
      gl.uniform1f(mesh.uniform.uGround, ground);
      gl.uniform1f(mesh.uniform.uPixelRatio, pixelRatio);
      gl.bindVertexArray(vertexArray);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_INT, 0);
    },
    dispose() {
      gl.deleteProgram(mesh.program);
      [buffer, indexBuffer].forEach((item) => gl.deleteBuffer(item));
      gl.deleteVertexArray(vertexArray);
    },
  };
}
