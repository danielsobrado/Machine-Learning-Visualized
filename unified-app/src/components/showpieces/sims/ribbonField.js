import { createBuffer, createProgram, createVertexArray } from '../../terrain/glKit.js';

const SEGMENTS = 28;
const FLOATS = 14;

const RIBBON_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aFrom;
layout(location = 1) in vec3 aTo;
layout(location = 2) in vec4 aColour;
layout(location = 3) in vec4 aShape;
uniform mat4 uCamera;
uniform vec2 uViewport;
out vec2 vUv;
out vec4 vColour;
out float vGrown;
vec4 place(float t) {
  vec3 p = mix(aFrom, aTo, t);
  float arch = sin(3.14159265 * t);
  return uCamera * vec4(p + vec3(0.0, aShape.y, aShape.z) * arch, 1.0);
}
void main() {
  float t = float(gl_VertexID >> 1) / ${SEGMENTS}.0;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  vec4 here = place(t);
  vec4 before = place(t - 0.01);
  vec4 after = place(t + 0.01);
  vec2 along = (after.xy / after.w - before.xy / before.w) * uViewport;
  vec2 across = length(along) > 1e-4 ? normalize(vec2(-along.y, along.x)) : vec2(1.0, 0.0);
  here.xy += across * side * aShape.x / uViewport * here.w;
  gl_Position = here;
  vUv = vec2(side, t);
  vColour = aColour;
  vGrown = aShape.w;
}`;

const RIBBON_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vColour;
in float vGrown;
uniform float uTime;
out vec4 outColor;
void main() {
  if (vUv.y > vGrown) discard;
  float edge = 1.0 - abs(vUv.x);
  float core = smoothstep(0.0, 0.55, edge);
  float pulse = pow(0.5 + 0.5 * sin((vUv.y * 3.0 - uTime * 1.4) * 6.2831853), 6.0);
  float tip = vGrown < 1.0 ? exp(-(vGrown - vUv.y) * 14.0) : 0.0;
  vec3 color = vColour.rgb * (0.65 + 0.55 * pulse) + vec3(1.0) * (pulse * 0.25 + tip * 0.7) * core;
  outColor = vec4(color, vColour.a * core);
}`;

export function createRibbonField(gl, capacity) {
  const ribbon = createProgram(gl, RIBBON_VERTEX, RIBBON_FRAGMENT);
  const data = new Float32Array(capacity * FLOATS);
  const buffer = createBuffer(gl, data.byteLength, gl.DYNAMIC_DRAW);
  const stride = FLOATS * 4;
  const vertexArray = createVertexArray(gl, [
    [0, 3, buffer, 1, stride, 0],
    [1, 3, buffer, 1, stride, 12],
    [2, 4, buffer, 1, stride, 24],
    [3, 4, buffer, 1, stride, 40],
  ]);
  let count = 0;

  return {
    clear() { count = 0; },
    add({ from, to, colour, alpha = 1, width, lift = 0, bow = 0, grown = 1 }) {
      if (count >= capacity || grown <= 0) return;
      data.set([...from, ...to, ...colour, alpha, width, lift, bow, grown], count * FLOATS);
      count += 1;
    },
    draw(view, { time, pixelRatio, behind = false }) {
      if (behind) gl.disable(gl.DEPTH_TEST);
      else gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(ribbon.program);
      gl.uniformMatrix4fv(ribbon.uniform.uCamera, false, view.matrix);
      gl.uniform2f(ribbon.uniform.uViewport, gl.drawingBufferWidth / pixelRatio, gl.drawingBufferHeight / pixelRatio);
      gl.uniform1f(ribbon.uniform.uTime, time);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * FLOATS);
      gl.bindVertexArray(vertexArray);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2, count);
      gl.depthMask(true);
    },
    dispose() {
      gl.deleteProgram(ribbon.program);
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vertexArray);
    },
  };
}
