import { DIFFUSION_T, alphaBars } from '../../../animations/diffusion-basics/diffusionBasicsModel.js';
import { createRandom } from '../../terrain/terrainModel.js';
import { samplerAlphas } from './diffusionModel.js';
import { createParticleFlow } from './particleFlow.js';
import { rgbPalette } from './scene.js';
import { sampleWord } from './wordSampling.js';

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

export function createSimulation({ gl, fontFamily, config, palette, params: initialParams }) {
  const { particles, steps } = config;
  const flow = createParticleFlow(gl, { stepShader: stepShader(config.samples), particles, maxSteps: steps });
  const schedules = {};
  const alphas = (schedule) => {
    schedules[schedule] ??= samplerAlphas(alphaBars(schedule), steps);
    return schedules[schedule];
  };
  const colours = rgbPalette(palette);
  let params = initialParams;
  let seed = 1;
  let time = 0;

  const seedNoise = () => {
    const random = createRandom(seed);
    const noise = Float32Array.from({ length: particles * 2 }, () => (
      Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
    ));
    flow.start(noise);
    time = 0;
  };
  const loadWord = () => {
    const samples = sampleWord(params.word.trim(), config, fontFamily, 9);
    if (!samples) return;
    flow.setData(samples, 2, config.samples);
  };
  loadWord();
  seedNoise();

  const bakeTo = (step) => {
    const schedule = alphas(params.schedule);
    flow.bakeTo(step, (uniform, index) => {
      gl.uniform1f(uniform.uBandwidth, config.bandwidth);
      gl.uniform1f(uniform.uAlpha, schedule[index]);
      gl.uniform1f(uniform.uNextAlpha, schedule[index + 1]);
    });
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
      flow.draw({
        time,
        steps,
        scale: [1 / config.view, width / height / config.view],
        cold: colours.sky,
        warm: colours.gold,
        warmth: alphas(params.schedule)[Math.min(steps, Math.round(time))],
        night: colours.night,
        ghosts: config.ghosts,
        pointSize: config.pointSize * pixelRatio * Math.max(0.75, Math.min(1.25, width / 800)),
      });
    },
    readouts() {
      const clean = alphas(params.schedule)[Math.min(steps, Math.round(time))];
      return [
        { label: 'Timestep', value: String(Math.round(DIFFUSION_T * (1 - time / steps))) },
        { label: 'Signal', value: `${Math.round(Math.sqrt(clean) * 100)}%` },
        { label: 'Noise', value: `${Math.round(Math.sqrt(1 - clean) * 100)}%` },
      ];
    },
    dispose: () => flow.dispose(),
  };
}
