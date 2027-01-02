import {
  binomialPmf, chernoffBernoulli, cltCfError, pgfMoments, tailProb,
} from '../../../animations/generating-functions/generatingFunctionsModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Coefficient bars of (1-p+pz)^n from the lesson model: exact binomial
// probabilities by convolution. Gold bars are the centre, rose bars the
// tail past the threshold whose exact mass is priced against the
// Chernoff MGF bound. Drag n and watch the bars narrow like 1/sqrt(n)
// while the characteristic function approaches the Gaussian.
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
function buildState(params) {
  const n = Math.round(params.n);
  const threshold = Math.min(Math.round(params.threshold), n);
  const pmf = binomialPmf(n, params.p);
  const moments = pgfMoments(pmf);
  const tail = tailProb(pmf, threshold);
  const a = threshold / n;
  const chernoff = a > params.p && a < 1 ? chernoffBernoulli(n, params.p, a) : null;
  return { n, threshold, pmf, moments, tail, chernoff, clt: cltCfError(n) };
}
export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = buildState(params);
  const progress = () => Math.min(1, Math.max(0, clock / SECONDS));
  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.n === params.n && next.p === params.p && next.threshold === params.threshold) return;
      params = next; clock = 0; state = buildState(params);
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
      const topY = height * 0.16; const bottomY = height * 0.8;
      const t = progress();
      const maxP = Math.max(...state.pmf);
      const bw = (right - left) / (state.n + 1);
      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper; context.textAlign = 'left';
      context.fillText(`Coefficients of (1 - p + pz)^n, n = ${state.n}, p = ${params.p.toFixed(2)}: exact P(X = k) by convolution`, left, 26);
      const shown = Math.floor(t * (state.n + 1));
      for (let k = 0; k < shown; k += 1) {
        const h = (state.pmf[k] / maxP) * (bottomY - topY);
        context.fillStyle = k >= state.threshold ? palette.rose : palette.gold;
        context.globalAlpha = k >= state.threshold ? 1 : 0.85;
        context.fillRect(left + k * bw + 1, bottomY - h, Math.max(2, bw - 2), h);
      }
      context.globalAlpha = 1;
      context.strokeStyle = palette.sky; context.lineWidth = 1;
      const meanX = left + (state.moments.mean / (state.n + 1)) * (right - left);
      context.beginPath(); context.moveTo(meanX, topY); context.lineTo(meanX, bottomY); context.stroke();
      context.fillStyle = palette.sky;
      context.fillText(`mean G'(1) = ${state.moments.mean.toFixed(2)}`, Math.min(meanX + 8, right - 170), topY + 12);
      context.fillStyle = palette.steel;
      context.fillText('gold centre coefficients, rose tail past threshold; bar heights are exact probabilities, no sampling', left, bottomY + 22);
      context.fillText(`exact tail P(X >= ${state.threshold}) = ${state.tail.toExponential(3)}`
        + (state.chernoff ? `, Chernoff MGF bound ${state.chernoff.bound.toExponential(3)}` : ', threshold at/below mean: no upper Chernoff bound'), left, height - 24);
    },
    readouts: () => [
      { label: 'Derivatives at z = 1 are moments', value: `n = ${state.n}, p = ${params.p.toFixed(2)}: G'(1) = mean ${state.moments.mean.toFixed(3)}, G''(1) = E[X(X-1)] ${state.moments.factorial2.toFixed(3)}, variance ${state.moments.variance.toFixed(3)} from the coefficients themselves` },
      { label: 'Exact tail priced against Chernoff', value: state.chernoff
        ? `P(X >= ${state.threshold}) = ${state.tail.toExponential(3)} exact; minimising e^{-tna} M(t)^n gives ${state.chernoff.bound.toExponential(3)} at t* = ${state.chernoff.tStar.toFixed(3)}, ${(state.chernoff.bound / Math.max(state.tail, 1e-300)).toFixed(2)}x loose`
        : `P(X >= ${state.threshold}) = ${state.tail.toExponential(3)} exact; threshold is at or below the mean so the upper-tail Chernoff bound does not apply` },
      { label: 'Characteristic function nears Gaussian', value: `centred exponentials at n = ${state.n}: max |phi(t) - e^{-t^2/2}| on [-3, 3] is ${state.clt.maxError.toFixed(4)}; drag n up and watch it fall like 1/sqrt(n) while Cauchy, with no MGF, never joins` },
    ],
    dispose() { gl.deleteProgram(field.program); gl.deleteVertexArray(emptyArray); },
  };
}
