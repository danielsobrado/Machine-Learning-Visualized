import { createBuffer, createProgram, createVertexArray } from '../../terrain/glKit.js';

const TRACE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aFrom;
layout(location = 1) in vec4 aTo;
layout(location = 2) in vec3 aColour;
uniform mat4 uCamera;
uniform vec2 uViewport;
uniform float uWidth;
uniform float uTime;
uniform float uTail;
uniform float uFaint;
out float vGlow;
out vec3 vColour;
out float vSide;
void main() {
  float along = float(gl_VertexID & 1);
  float side = float(gl_VertexID >> 1) * 2.0 - 1.0;
  float reached = clamp((uTime - aFrom.w) / max(aTo.w - aFrom.w, 1e-5), 0.0, 1.0);
  vec4 head = mix(aFrom, aTo, reached);
  vec4 a = uCamera * vec4(aFrom.xyz, 1.0);
  vec4 b = uCamera * vec4(head.xyz, 1.0);
  vec2 direction = (b.xy / b.w - a.xy / a.w) * uViewport;
  vec2 across = length(direction) > 1e-4 ? normalize(vec2(-direction.y, direction.x)) : vec2(0.0);
  vec4 position = along > 0.5 ? b : a;
  position.xy += across * side * uWidth / uViewport * position.w * 2.0;
  gl_Position = reached > 0.0 ? position : vec4(2.0, 2.0, 2.0, 1.0);
  float age = uTime - mix(aFrom.w, head.w, along);
  vGlow = uFaint + (1.0 - uFaint) * pow(clamp(1.0 - age / uTail, 0.0, 1.0), 1.6);
  vColour = aColour;
  vSide = side;
}`;

const TRACE_FRAGMENT = `#version 300 es
precision highp float;
in float vGlow;
in vec3 vColour;
in float vSide;
out vec4 outColor;
void main() {
  float core = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
  outColor = vec4(vColour, vGlow * core * 0.85);
}`;

const FLOATS = 11;

// Draws many timed paths. Point i of every path belongs to moment times[i].
export function createTraceField(gl, segmentCapacity) {
  const trace = createProgram(gl, TRACE_VERTEX, TRACE_FRAGMENT);
  const buffer = createBuffer(gl, segmentCapacity * FLOATS * 4, gl.DYNAMIC_DRAW);
  const stride = FLOATS * 4;
  const vertexArray = createVertexArray(gl, [
    [0, 4, buffer, 1, stride, 0],
    [1, 4, buffer, 1, stride, 16],
    [2, 3, buffer, 1, stride, 32],
  ]);
  let count = 0;

  return {
    load(paths, times) {
      const segments = paths.reduce((sum, { points }) => sum + points.length - 1, 0);
      const data = new Float32Array(segments * FLOATS);
      let cursor = 0;
      paths.forEach(({ points, colour }) => {
        for (let i = 0; i < points.length - 1; i += 1) {
          data.set(points[i], cursor);
          data[cursor + 3] = times[i];
          data.set(points[i + 1], cursor + 4);
          data[cursor + 7] = times[i + 1];
          data.set(colour, cursor + 8);
          cursor += FLOATS;
        }
      });
      count = segments;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    },
    draw(view, { time, tail, pixelRatio, width = 1.5, faint = 0.16 }) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(trace.program);
      gl.uniformMatrix4fv(trace.uniform.uCamera, false, view.matrix);
      gl.uniform2f(trace.uniform.uViewport, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform1f(trace.uniform.uWidth, width * pixelRatio);
      gl.uniform1f(trace.uniform.uTime, time);
      gl.uniform1f(trace.uniform.uTail, tail);
      gl.uniform1f(trace.uniform.uFaint, faint);
      gl.bindVertexArray(vertexArray);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.depthMask(true);
    },
    dispose() {
      gl.deleteProgram(trace.program);
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vertexArray);
    },
  };
}

export function pointAt({ points }, times, time) {
  let index = 0;
  while (index < times.length - 2 && times[index + 1] <= time) index += 1;
  const mix = Math.min(1, Math.max(0, (time - times[index]) / (times[index + 1] - times[index])));
  return points[index].map((value, axis) => value + (points[index + 1][axis] - value) * mix);
}
