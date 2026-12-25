import { createRandom } from '../../terrain/terrainModel.js';
import {
  averageTravel,
  landingStats,
  pairPointsDetailed,
} from '../../../animations/flow-matching/flowMatchingModel.js';
import { createParticleFlow } from './particleFlow.js';
import { beginOverlay, rgbPalette } from './scene.js';
import { sampleWord } from './wordSampling.js';

// GPU twin of pairVelocity in flowMatchingModel.js, followed by one Euler step.
const stepShader = (pairs) => `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) in vec2 aPosition;
uniform sampler2D uSamples;
uniform float uMoment;
uniform float uStride;
uniform float uBandwidth;
out vec2 vNext;
void main() {
  float top = -1e30;
  for (int i = 0; i < ${pairs}; i++) {
    vec4 pair = texelFetch(uSamples, ivec2(i, 0), 0);
    vec2 d = aPosition - mix(pair.xy, pair.zw, uMoment);
    top = max(top, -dot(d, d));
  }
  float total = 0.0;
  vec2 velocity = vec2(0.0);
  for (int i = 0; i < ${pairs}; i++) {
    vec4 pair = texelFetch(uSamples, ivec2(i, 0), 0);
    vec2 d = aPosition - mix(pair.xy, pair.zw, uMoment);
    float weight = exp((-dot(d, d) - top) / (2.0 * uBandwidth * uBandwidth));
    total += weight;
    velocity += weight * (pair.zw - pair.xy);
  }
  vNext = aPosition + uStride * velocity / total;
  gl_Position = vec4(0.0);
}`;

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const { particles, maxSteps } = config;
  const flow = createParticleFlow(gl, { stepShader: stepShader(config.samples), particles, maxSteps });
  const colours = rgbPalette(palette);
  let params = initialParams;
  let words = {};
  let travel = 0;
  let pairingInfo = { swaps: 0, sweepsUsed: 0, capped: false };
  let stats = { chamfer: 0, excessLength: 0 };
  let clouds = null;
  let span = [0, 1];
  let time = 0;
  let size = null;

  // Measured on a CPU twin of the GPU integration: land a subset of starts
  // with the same pairs, steps and kernel, and score the landing.
  const measure = () => {
    const stride = Math.max(1, Math.floor(config.samples / config.measuredStarts));
    const starts = clouds.from.filter((_, index) => Math.floor(index / 2) % stride === 0);
    stats = landingStats(starts, clouds.pairs, params.steps, config.bandwidth, clouds.to);
  };

  const load = () => {
    words = { from: params.from.trim() || config.fallback.from, to: params.to.trim() || config.fallback.to };
    const fallbacks = [config.fallback.from, config.fallback.to];
    const [from, to] = [words.from, words.to].map((word, index) => (
      sampleWord(word, config, fontFamily, index + 3) ?? sampleWord(fallbacks[index], config, fontFamily, index + 3)
    ));
    const detailed = pairPointsDetailed(from, to, params.pairing, config.seed, config.sweeps);
    pairingInfo = detailed;
    clouds = { from, to, pairs: detailed.pairs };
    travel = averageTravel(detailed.pairs);
    measure();
    const random = createRandom(config.seed);
    const start = new Float32Array(particles * 2);
    for (let index = 0; index < particles; index += 1) {
      const sample = index % config.samples;
      [0, 1].forEach((axis) => { start[index * 2 + axis] = from[sample * 2 + axis] + (random() - 0.5) * config.jitter; });
    }
    const xs = from.filter((_, index) => index % 2 === 0);
    span = [Math.min(...xs), Math.max(...xs)];
    flow.setData(detailed.pairs, 4, config.samples);
    flow.start(start);
    time = 0;
  };
  load();
  const steps = () => params.steps;
  const moveTo = (next) => {
    time = Math.min(steps(), Math.max(0, next));
    flow.bakeTo(Math.min(steps(), Math.floor(time) + 1), (uniform, index) => {
      gl.uniform1f(uniform.uMoment, index / steps());
      gl.uniform1f(uniform.uStride, 1 / steps());
      gl.uniform1f(uniform.uBandwidth, config.bandwidth);
    });
  };

  return {
    resize(next) { size = next; },
    setParams(next) {
      const reload = next.from !== params.from || next.to !== params.to || next.pairing !== params.pairing;
      const restep = next.steps !== params.steps;
      params = next;
      if (reload) load();
      else if (restep) {
        measure();
        time = 0;
      }
    },
    restart() { time = 0; },
    finish() { moveTo(steps()); },
    progress: () => time / steps(),
    seek(fraction) { moveTo(fraction * steps()); },
    update(seconds) {
      moveTo(time + (seconds * steps()) / config.seconds);
      return time < steps();
    },
    draw() {
      if (!size) return;
      moveTo(time);
      const { width, height, pixelRatio } = size;
      flow.draw({
        time,
        steps: steps(),
        scale: [1 / config.view, width / height / config.view],
        cold: colours.gold,
        warm: colours.gold,
        warmth: 0,
        tint: { colour: colours.sky, span },
        flash: 0,
        night: colours.night,
        ghosts: config.ghosts,
        ghostGap: (steps() * config.trail) / config.ghosts,
        ghostAlpha: config.ghostAlpha,
        pointSize: config.pointSize * pixelRatio * Math.max(0.75, Math.min(1.25, width / 800)),
      });
      beginOverlay(context, size);
      context.font = `600 14px ${fontFamily}`;
      context.fillStyle = palette.ice;
      context.fillText(`${words.from} to ${words.to}`, width / 2, height - 20);
    },
    readouts: () => [
      { label: 'Landing error (chamfer)', value: stats.chamfer.toFixed(3) },
      { label: 'Extra path length', value: stats.excessLength.toFixed(3) },
      {
        label: 'Average pair travel',
        value: params.pairing === 'nearest'
          ? `${travel.toFixed(2)} (${pairingInfo.swaps} swaps${pairingInfo.capped ? ', cap hit' : ''})`
          : travel.toFixed(2),
      },
    ],
    dispose: () => flow.dispose(),
  };
}
