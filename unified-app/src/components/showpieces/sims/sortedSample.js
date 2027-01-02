import {
  minMaxCoverage, seededSortedSample, spacingMean, uniformOrderMean,
  uniformOrderVariance,
} from '../../../animations/order-statistics/orderStatisticsModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// One seeded sorted Uniform sample from the lesson model. Points fall in
// draw order, then the spacing bars (edges included) fill beneath them:
// gaps are exchangeable Dirichlet pieces with exact mean 1/(n+1), yet any
// single sample has a largest gap several times that mean. Dashed ticks
// are the exact expected positions k/(n+1); the rose point is rank k.
const FIELD_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float vignette = exp(-length(uv - 0.5) * 1.4);
  vec3 color = uNight * (0.85 + 0.5 * vignette);
  outColor = vec4(color, 1.0);
}`;
const SECONDS = 7;
function buildState(params, seed) {
  const n = Math.round(params.n);
  const k = Math.round(params.k);
  const sample = seededSortedSample(n, seed);
  return {
    n,
    k,
    sample,
    mean: uniformOrderMean(n, k),
    sd: Math.sqrt(uniformOrderVariance(n, k)),
    gapMean: spacingMean(n),
    coverage: minMaxCoverage(n),
  };
}
export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const seed = config?.seed ?? 67;
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = buildState(params, seed);
  const progress = () => Math.min(1, Math.max(0, clock / SECONDS));
  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.n === params.n && next.k === params.k) return;
      params = next; clock = 0; state = buildState(params, seed);
    },
    restart() { clock = 0; },
    finish() { clock = SECONDS; },
    update(seconds) { clock += seconds; return clock < SECONDS + 0.5; },
    draw() {
      const { width, height, pixelRatio } = size;
      const resolution = [gl.drawingBufferWidth, gl.drawingBufferHeight];
      gl.viewport(0, 0, ...resolution);
      gl.disable(gl.BLEND);
      gl.useProgram(field.program);
      gl.bindVertexArray(emptyArray);
      gl.uniform2f(field.uniform.uResolution, ...resolution);
      gl.uniform3fv(field.uniform.uNight, hexToRgb(palette.night));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);
      const left = width * 0.08; const right = width * 0.94;
      const lineY = height * 0.42; const barY = height * 0.66; const barH = height * 0.1;
      const xOf = (v) => left + v * (right - left);
      const t = progress();
      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper; context.textAlign = 'left';
      context.fillText(`Seeded sorted Uniform sample, n = ${state.n}, seed ${seed}: dashed ticks are exact expected positions k/(n+1)`, left, 26);
      context.strokeStyle = palette.steel; context.lineWidth = 1;
      context.beginPath(); context.moveTo(left, lineY); context.lineTo(right, lineY); context.stroke();
      context.setLineDash([3, 3]);
      for (let i = 1; i <= state.n; i += 1) {
        context.beginPath();
        context.moveTo(xOf(i / (state.n + 1)), lineY - 14);
        context.lineTo(xOf(i / (state.n + 1)), lineY + 14);
        context.stroke();
      }
      context.setLineDash([]);
      const shown = Math.floor(t * state.n);
      for (let i = 0; i < shown; i += 1) {
        context.beginPath();
        context.arc(xOf(state.sample.sorted[i]), lineY, i + 1 === state.k ? 8 : 5, 0, Math.PI * 2);
        context.fillStyle = i + 1 === state.k ? palette.rose : palette.gold;
        context.fill();
      }
      if (t > 0.55) {
        state.sample.spacings.forEach((s, i) => {
          const start = i === 0 ? 0 : state.sample.sorted[i - 1];
          const isLargest = s === state.sample.largestSpacing;
          context.fillStyle = isLargest ? palette.rose : palette.sky;
          context.globalAlpha = isLargest ? 1 : 0.7;
          context.fillRect(xOf(start), barY, Math.max(1, s * (right - left) - 1), barH);
        });
        context.globalAlpha = 1;
      }
      context.fillStyle = palette.steel;
      context.fillText(`rose point rank k = ${state.k}: observed ${state.sample.sorted[state.k - 1].toFixed(4)}, exact Beta mean ${state.mean.toFixed(4)}, sd ${state.sd.toFixed(4)}`, left, lineY - 30);
      context.fillText(`spacing bars (edges included, sum to 1): mean gap ${state.gapMean.toFixed(4)}, largest observed ${state.sample.largestSpacing.toFixed(4)} in rose`, left, barY + barH + 24);
      context.fillText('one seeded sample: gaps are exchangeable in distribution, unequal in any realisation', left, height - 24);
    },
    readouts: () => [
      { label: 'Every rank has a Beta law', value: `rank k = ${state.k} of n = ${state.n}: exact mean k/(n+1) = ${state.mean.toFixed(4)}, sd ${state.sd.toFixed(4)}; seeded observed ${state.sample.sorted[state.k - 1].toFixed(4)} (one sample, not an estimate)` },
      { label: 'Spacings are exchangeable, not equal', value: `${state.n + 1} Dirichlet gaps including both edges: exact mean ${state.gapMean.toFixed(4)} each, largest observed ${state.sample.largestSpacing.toFixed(4)} (${(state.sample.largestSpacing / state.gapMean).toFixed(2)}x mean); edge gaps share the middle gaps' law` },
      { label: 'Ranks alone give coverage', value: `a fresh draw lands in [min, max] with exact probability (n-1)/(n+1) = ${state.coverage.toFixed(4)} at n = ${state.n}; min-max is an interval with a price, not a bound on the possible` },
    ],
    dispose() { gl.deleteProgram(field.program); gl.deleteVertexArray(emptyArray); },
  };
}
