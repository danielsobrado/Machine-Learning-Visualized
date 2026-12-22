import { createBuffer, createProgram, createVertexArray } from '../../terrain/glKit.js';

const DISCARD_FRAGMENT = `#version 300 es
precision highp float;
out vec4 outColor;
void main() { outColor = vec4(0.0); }`;

const POINT_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aFrom;
layout(location = 1) in vec2 aTo;
layout(location = 2) in vec2 aStart;
uniform vec2 uScale;
uniform float uMix;
uniform float uSize;
uniform float uTint;
uniform vec2 uTintSpan;
out float vTint;
out float vSpeed;
void main() {
  gl_Position = vec4(mix(aFrom, aTo, uMix) * uScale, 0.0, 1.0);
  gl_PointSize = uSize;
  vSpeed = length(aTo - aFrom);
  vTint = uTint * clamp((aStart.x - uTintSpan.x) / (uTintSpan.y - uTintSpan.x), 0.0, 1.0);
}`;

const POINT_FRAGMENT = `#version 300 es
precision highp float;
in float vSpeed;
in float vTint;
uniform vec3 uCold;
uniform vec3 uFar;
uniform vec3 uWarm;
uniform float uClean;
uniform float uAlpha;
uniform float uFlash;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float body = pow(max(0.0, 1.0 - r), 1.4);
  vec3 color = mix(uCold, uWarm, smoothstep(0.15, 0.95, uClean));
  color = mix(color, uFar, vTint);
  color = mix(color, vec3(1.0), uFlash * smoothstep(0.02, 0.12, vSpeed) * 0.5);
  outColor = vec4(color, body * uAlpha);
}`;

/*
 * Moves a cloud of 2D points through a sequence of steps on the GPU and keeps every step for scrubbing.
 * stepShader reads aPosition and the uSamples texture and writes vNext.
 */
export function createParticleFlow(gl, { stepShader, particles, maxSteps }) {
  const advance = createProgram(gl, stepShader, DISCARD_FRAGMENT, ['vNext']);
  const points = createProgram(gl, POINT_VERTEX, POINT_FRAGMENT);
  const frames = Array.from({ length: maxSteps + 1 }, () => createBuffer(gl, particles * 8, gl.DYNAMIC_COPY));
  const stepArrays = frames.map((frame) => createVertexArray(gl, [[0, 2, frame]]));
  const drawArrays = frames.slice(0, -1).map((frame, index) => (
    createVertexArray(gl, [[0, 2, frame], [1, 2, frames[index + 1]], [2, 2, frames[0]]])
  ));
  const feedback = gl.createTransformFeedback();
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST));
  [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE));
  let baked = 0;

  return {
    start(positions) {
      gl.bindBuffer(gl.ARRAY_BUFFER, frames[0]);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      baked = 0;
    },
    setData(values, channels, count) {
      const [internal, format] = channels === 4 ? [gl.RGBA32F, gl.RGBA] : [gl.RG32F, gl.RG];
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, count, 1, 0, format, gl.FLOAT, values);
      baked = 0;
    },
    bakeTo(step, setUniforms) {
      if (baked >= step) return;
      gl.useProgram(advance.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(advance.uniform.uSamples, 0);
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
      while (baked < step) {
        setUniforms(advance.uniform, baked);
        gl.bindVertexArray(stepArrays[baked]);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, frames[baked + 1]);
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArrays(gl.POINTS, 0, particles);
        gl.endTransformFeedback();
        baked += 1;
      }
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
      gl.disable(gl.RASTERIZER_DISCARD);
    },
    draw({ time, steps, scale, cold, warm, warmth, night, ghosts, ghostGap = 0.55, ghostAlpha = 0.13, pointSize, flash = 1, tint = null }) {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clearColor(...night, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(points.program);
      gl.uniform2f(points.uniform.uScale, ...scale);
      gl.uniform3fv(points.uniform.uCold, cold);
      gl.uniform3fv(points.uniform.uWarm, warm);
      gl.uniform1f(points.uniform.uClean, warmth);
      gl.uniform1f(points.uniform.uFlash, flash);
      gl.uniform1f(points.uniform.uTint, tint ? 1 : 0);
      gl.uniform3fv(points.uniform.uFar, tint?.colour ?? warm);
      gl.uniform2f(points.uniform.uTintSpan, ...(tint?.span ?? [0, 1]));
      for (let ghost = ghosts; ghost >= 0; ghost -= 1) {
        const moment = time - ghost * ghostGap;
        if (moment < 0) continue;
        const frame = Math.min(steps - 1, Math.floor(moment));
        const share = 1 - ghost / (ghosts + 1);
        gl.uniform1f(points.uniform.uMix, Math.min(1, moment - frame));
        gl.uniform1f(points.uniform.uSize, pointSize * (ghost ? 1 : 1.25));
        gl.uniform1f(points.uniform.uAlpha, ghost ? ghostAlpha * share : 0.62);
        gl.bindVertexArray(drawArrays[frame]);
        gl.drawArrays(gl.POINTS, 0, particles);
      }
    },
    dispose() {
      [advance, points].forEach(({ program }) => gl.deleteProgram(program));
      frames.forEach((frame) => gl.deleteBuffer(frame));
      [...stepArrays, ...drawArrays].forEach((array) => gl.deleteVertexArray(array));
      gl.deleteTransformFeedback(feedback);
      gl.deleteTexture(texture);
    },
  };
}
