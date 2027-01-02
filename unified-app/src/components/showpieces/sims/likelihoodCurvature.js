import {
  expectedLogLik, fisherFacts, quadraticApprox,
} from '../../../animations/fisher-information/fisherModel.js';
import { createRandom } from '../../terrain/terrainModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Likelihood curvature from the lesson model: expected log-likelihood
// per draw (gold) against its quadratic Fisher approximation (sky
// dashed), truth p marked. Curvature at the peak is -I(p); the gap
// between curves away from the peak is the KL asymmetry the quadratic
// cannot see. Seeded mint dots are decoration only; readouts exact.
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
const DOTS = 60;

function buildState(params, seed) {
  const delta = Math.min(params.delta, 0.95 - params.p);
  const facts = fisherFacts({ p: params.p, n: params.n, delta });
  const random = createRandom(seed);
  const dots = Array.from({ length: DOTS }, () => [random(), random()]);
  return { facts, dots };
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const seed = config?.seed ?? 43;
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = buildState(params, seed);
  const progress = () => Math.min(1, Math.max(0, clock / SECONDS));

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.p === params.p && next.n === params.n && next.delta === params.delta) return;
      params = next;
      clock = 0;
      state = buildState(params, seed);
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
      const left = width * 0.08;
      const right = width * 0.94;
      const topY = height * 0.16;
      const bottomY = height * 0.8;
      const t = progress();
      const p = params.p;
      const peak = expectedLogLik(p, p);
      const qx = (q) => left + q * (right - left);
      const vy = (v) => topY + Math.min(1, (peak - v) * 1.6) * (bottomY - topY);

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `Expected log-likelihood per draw, truth p = ${p.toFixed(2)}: curvature at peak is -I(p)`,
        left, 26,
      );

      const drawCurve = (fn, style, dashed) => {
        context.strokeStyle = style;
        context.lineWidth = 2.2;
        context.setLineDash(dashed ? [6, 4] : []);
        context.beginPath();
        const steps = Math.max(2, Math.floor(120 * t));
        for (let i = 0; i <= steps; i += 1) {
          const q = 0.02 + (i / 120) * 0.96;
          const x = qx(q);
          const y = vy(fn(p, q));
          if (i === 0) context.moveTo(x, y); else context.lineTo(x, y);
        }
        context.stroke();
        context.setLineDash([]);
      };
      drawCurve(quadraticApprox, palette.sky, true);
      drawCurve(expectedLogLik, palette.gold, false);

      context.strokeStyle = palette.steel;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(qx(p), topY);
      context.lineTo(qx(p), bottomY);
      context.stroke();
      context.fillStyle = palette.gold;
      context.beginPath();
      context.arc(qx(p), vy(peak), 4, 0, 2 * Math.PI);
      context.fill();
      context.font = `11.5px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(`truth p = ${p.toFixed(2)}`, qx(p) + 8, topY + 12);
      context.fillText('gold exact, sky dashed quadratic Fisher approximation', left, bottomY + 22);

      context.fillStyle = palette.mint;
      const shown = Math.floor(t * DOTS);
      for (let i = 0; i < shown; i += 1) {
        const [u, v] = state.dots[i];
        context.globalAlpha = 0.45;
        context.beginPath();
        context.arc(left + u * (right - left), topY + ((v + t * 0.3) % 1) * (bottomY - topY), 1.6, 0, 2 * Math.PI);
        context.fill();
      }
      context.globalAlpha = 1;
      context.fillStyle = palette.steel;
      context.fillText(
        `I(p) = ${state.facts.bernoulli.infoPerObs.toFixed(4)} per draw; CRLB sd ${state.facts.bernoulli.crlbSd.toFixed(4)} at n = ${params.n}`,
        left, height - 24,
      );
    },
    readouts: () => [
      {
        label: 'Curvature is information',
        value: `I(p) = ${state.facts.bernoulli.infoPerObs.toFixed(4)} per draw at p = ${params.p.toFixed(2)}; total ${state.facts.bernoulli.infoTotal.toFixed(1)} at n = ${params.n}; CRLB variance ${state.facts.bernoulli.crlbVariance.toFixed(5)}, sd floor ${state.facts.bernoulli.crlbSd.toFixed(4)}, attained by the sample mean`,
      },
      {
        label: 'Quadratic is local, KL is asymmetric',
        value: `delta = ${state.facts.kl.delta.toFixed(2)}: exact KL ${state.facts.kl.exact.toFixed(6)} against quadratic ${state.facts.kl.approx.toFixed(6)} (ratio ${state.facts.kl.ratio.toFixed(4)}); reverse KL ${state.facts.kl.reverse.toFixed(6)}`,
      },
      {
        label: 'Failure mode: regularity',
        value: `Uniform(0, 2) at n = 10: naive bound 0.4000, unbiased max variance 0.0333, beats it exactly n + 2 = 12x because support depends on theta`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
