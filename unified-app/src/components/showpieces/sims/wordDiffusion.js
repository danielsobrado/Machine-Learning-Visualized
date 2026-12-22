import { DIFFUSION_T, alphaBars } from '../../../animations/diffusion-basics/diffusionBasicsModel.js';
import { createBuffer, createProgram, createVertexArray, hexToRgb } from '../../terrain/glKit.js';
import { createRandom } from '../../terrain/terrainModel.js';
import { samplerAlphas } from './diffusionModel.js';

// GPU twin of deterministicStep in diffusionModel.js.
const stepShader = (samples) => `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) in vec2 aPosition;
uniform sampler2D uSamples;
uniform float uAlpha;
uniform float uNextAlpha;
uniform float uBandwidth;
out vec2 vNext;
void main() {
  float signal = sqrt(uAlpha);
  float spread = uAlpha * uBandwidth * uBandwidth + 1.0 - uAlpha;
  float top = -1e30;
  for (int i = 0; i < ${samples}; i++) {
    vec2 d = aPosition - signal * texelFetch(uSamples, ivec2(i, 0), 0).xy;
    top = max(top, -dot(d, d) / (2.0 * spread));
  }
  float total = 0.0;
  vec2 mean = vec2(0.0);
  for (int i = 0; i < ${samples}; i++) {
    vec2 s = texelFetch(uSamples, ivec2(i, 0), 0).xy;
    vec2 d = aPosition - signal * s;
    float weight = exp(-dot(d, d) / (2.0 * spread) - top);
    total += weight;
    mean += weight * s;
  }
  mean /= total;
  vec2 clean = mean + signal * uBandwidth * uBandwidth / spread * (aPosition - signal * mean);
  vec2 noise = (aPosition - signal * clean) / sqrt(1.0 - uAlpha);
  vNext = sqrt(uNextAlpha) * clean + sqrt(1.0 - uNextAlpha) * noise;
  gl_Position = vec4(0.0);
}`;

const DISCARD_FRAGMENT = `#version 300 es
precision highp float;
out vec4 outColor;
void main() { outColor = vec4(0.0); }`;

const POINT_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aFrom;
layout(location = 1) in vec2 aTo;
uniform vec2 uScale;
uniform float uMix;
uniform float uSize;
out float vSpeed;
void main() {
  gl_Position = vec4(mix(aFrom, aTo, uMix) * uScale, 0.0, 1.0);
  gl_PointSize = uSize;
  vSpeed = length(aTo - aFrom);
}`;

const POINT_FRAGMENT = `#version 300 es
precision highp float;
in float vSpeed;
uniform vec3 uCold;
uniform vec3 uWarm;
uniform float uClean;
uniform float uAlpha;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float body = pow(max(0.0, 1.0 - r), 1.4);
  vec3 color = mix(uCold, uWarm, smoothstep(0.15, 0.95, uClean));
  color = mix(color, vec3(1.0), smoothstep(0.02, 0.12, vSpeed) * 0.5);
  outColor = vec4(color, body * uAlpha);
}`;

function sampleWord(word, config, fontFamily, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 320;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  let fontSize = 260;
  const font = () => `800 ${fontSize}px ${fontFamily}`;
  context.font = font();
  fontSize *= Math.min(1, 900 / context.measureText(word).width);
  context.font = font();
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(word, 480, 165);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const ink = [];
  for (let index = 3; index < data.length; index += 4) {
    if (data[index] > 128) ink.push((index - 3) / 4);
  }
  if (!ink.length) return null;

  const xs = ink.map((pixel) => pixel % canvas.width);
  const ys = ink.map((pixel) => Math.floor(pixel / canvas.width));
  const bounds = (values) => values.reduce(([low, high], value) => [Math.min(low, value), Math.max(high, value)], [Infinity, -Infinity]);
  const [left, right] = bounds(xs);
  const [top, bottom] = bounds(ys);
  const scale = Math.min((config.halfWidth * 2) / (right - left), (config.maxHalfHeight * 2) / (bottom - top));
  const random = createRandom(seed);
  const samples = new Float32Array(config.samples * 2);
  // Stratified picks cover the word evenly with few samples.
  for (let index = 0; index < config.samples; index += 1) {
    const pick = Math.floor(((index + random()) / config.samples) * ink.length);
    samples[index * 2] = (xs[pick] - (left + right) / 2) * scale;
    samples[index * 2 + 1] = ((top + bottom) / 2 - ys[pick]) * scale;
  }
  return samples;
}

export function createSimulation({ gl, fontFamily, config, palette, params: initialParams }) {
  const { particles, steps } = config;
  const advance = createProgram(gl, stepShader(config.samples), DISCARD_FRAGMENT, ['vNext']);
  const points = createProgram(gl, POINT_VERTEX, POINT_FRAGMENT);
  const frames = Array.from({ length: steps + 1 }, () => createBuffer(gl, particles * 8, gl.DYNAMIC_COPY));
  const stepArrays = frames.map((frame) => createVertexArray(gl, [[0, 2, frame]]));
  const drawArrays = frames.slice(0, -1).map((frame, index) => createVertexArray(gl, [[0, 2, frame], [1, 2, frames[index + 1]]]));
  const feedback = gl.createTransformFeedback();
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST));
  [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE));

  const schedules = {};
  const alphas = (schedule) => {
    schedules[schedule] ??= samplerAlphas(alphaBars(schedule), steps);
    return schedules[schedule];
  };
  let params = initialParams;
  let seed = 1;
  let baked = 0;
  let time = 0;

  const seedNoise = () => {
    const random = createRandom(seed);
    const noise = Float32Array.from({ length: particles * 2 }, () => (
      Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
    ));
    gl.bindBuffer(gl.ARRAY_BUFFER, frames[0]);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, noise);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    baked = 0;
    time = 0;
  };
  const loadWord = () => {
    const samples = sampleWord(params.word.trim(), config, fontFamily, 9);
    if (!samples) return;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, config.samples, 1, 0, gl.RG, gl.FLOAT, samples);
  };
  loadWord();
  seedNoise();

  const bakeTo = (step) => {
    const schedule = alphas(params.schedule);
    if (baked >= step) return;
    gl.useProgram(advance.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(advance.uniform.uSamples, 0);
    gl.uniform1f(advance.uniform.uBandwidth, config.bandwidth);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
    while (baked < step) {
      gl.uniform1f(advance.uniform.uAlpha, schedule[baked]);
      gl.uniform1f(advance.uniform.uNextAlpha, schedule[baked + 1]);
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
  };
  const moveTo = (next) => {
    time = Math.min(steps, Math.max(0, next));
    bakeTo(Math.min(steps, Math.floor(time) + 1));
  };
  let size = null;

  return {
    resize(next) { size = next; },
    setParams(next) {
      const wordChanged = next.word !== params.word;
      params = next;
      if (wordChanged) loadWord();
      seedNoise();
    },
    act() {
      seed += 1;
      seedNoise();
    },
    restart() { time = 0; },
    finish() { moveTo(steps); },
    progress: () => time / steps,
    seek(fraction) { moveTo(fraction * steps); },
    update(seconds) {
      moveTo(time + (seconds * steps) / config.seconds);
      return time < steps;
    },
    draw() {
      bakeTo(1);
      const { width, height, pixelRatio } = size;
      const aspect = width / height;
      const clean = alphas(params.schedule)[Math.min(steps, Math.round(time))];
      const scale = 1 / config.view;
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clearColor(...hexToRgb(palette.night), 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(points.program);
      gl.uniform2f(points.uniform.uScale, scale, scale * aspect);
      gl.uniform3fv(points.uniform.uCold, hexToRgb(palette.sky));
      gl.uniform3fv(points.uniform.uWarm, hexToRgb(palette.gold));
      gl.uniform1f(points.uniform.uClean, clean);
      const pointSize = config.pointSize * pixelRatio * Math.max(0.75, Math.min(1.25, width / 800));
      for (let ghost = config.ghosts; ghost >= 0; ghost -= 1) {
        const moment = time - ghost * 0.55;
        if (moment < 0) continue;
        const frame = Math.min(steps - 1, Math.floor(moment));
        const share = 1 - ghost / (config.ghosts + 1);
        gl.uniform1f(points.uniform.uMix, Math.min(1, moment - frame));
        gl.uniform1f(points.uniform.uSize, pointSize * (ghost ? 1 : 1.25));
        gl.uniform1f(points.uniform.uAlpha, ghost ? 0.13 * share : 0.62);
        gl.bindVertexArray(drawArrays[frame]);
        gl.drawArrays(gl.POINTS, 0, particles);
      }
    },
    readouts() {
      const clean = alphas(params.schedule)[Math.min(steps, Math.round(time))];
      return [
        { label: 'Timestep', value: String(Math.round(DIFFUSION_T * (1 - time / steps))) },
        { label: 'Signal', value: `${Math.round(Math.sqrt(clean) * 100)}%` },
        { label: 'Noise', value: `${Math.round(Math.sqrt(1 - clean) * 100)}%` },
      ];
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
