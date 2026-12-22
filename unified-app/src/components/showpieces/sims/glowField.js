import { createBuffer, createProgram, createVertexArray } from '../../terrain/glKit.js';

const GLOW_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec4 aColour;
layout(location = 2) in float aSize;
uniform mat4 uCamera;
uniform float uPixelRatio;
out vec4 vColour;
void main() {
  gl_Position = uCamera * vec4(aPosition, 1.0);
  gl_PointSize = aSize * uPixelRatio / gl_Position.w;
  vColour = aColour;
}`;

const GLOW_FRAGMENT = `#version 300 es
precision highp float;
in vec4 vColour;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.22, 0.34, r);
  float halo = pow(max(0.0, 1.0 - r), 2.4) * 0.55;
  outColor = vec4(mix(vColour.rgb, vec3(1.0), core * 0.65), (core + halo) * vColour.a);
}`;

const FLOATS = 8;

export function createGlowField(gl, capacity) {
  const glow = createProgram(gl, GLOW_VERTEX, GLOW_FRAGMENT);
  const data = new Float32Array(capacity * FLOATS);
  const buffer = createBuffer(gl, data.byteLength, gl.DYNAMIC_DRAW);
  const stride = FLOATS * 4;
  const vertexArray = createVertexArray(gl, [
    [0, 3, buffer, 0, stride, 0],
    [1, 4, buffer, 0, stride, 12],
    [2, 1, buffer, 0, stride, 28],
  ]);
  let count = 0;

  return {
    clear() { count = 0; },
    add(position, colour, size, alpha = 1) {
      if (count >= capacity) return;
      const offset = count * FLOATS;
      data.set(position, offset);
      data.set(colour, offset + 3);
      data[offset + 6] = alpha;
      data[offset + 7] = size;
      count += 1;
    },
    draw(view, { pixelRatio, behind = false }) {
      if (behind) gl.disable(gl.DEPTH_TEST);
      else gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(glow.program);
      gl.uniformMatrix4fv(glow.uniform.uCamera, false, view.matrix);
      gl.uniform1f(glow.uniform.uPixelRatio, pixelRatio);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * FLOATS);
      gl.bindVertexArray(vertexArray);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.depthMask(true);
    },
    dispose() {
      gl.deleteProgram(glow.program);
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vertexArray);
    },
  };
}
