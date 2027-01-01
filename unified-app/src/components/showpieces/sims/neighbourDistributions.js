import {
  COUNT_WITHOUT, laplacePdf, laplaceScale, laplaceSd, laplaceTv,
  membershipSuccess,
} from '../../../animations/differential-privacy/dpModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Neighbouring-dataset output distributions from the lesson model:
// the count with the target out (centre 72) versus in (centre 73)
// under Laplace noise at the chosen epsilon, plus an epsilon budget
// bar draining across the chosen number of queries under an even
// basic-composition split. Playback sweeps the released count across
// the axis and spends the budget query by query; every readout is
// the model's exact arithmetic at the shipped settings.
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
const TOTAL_EPSILON = 1;

function buildState(params) {
  const b = laplaceScale(1, params.epsilon);
  return {
    b,
    tv: laplaceTv(1, b),
    membership: membershipSuccess(params.epsilon),
    rmse: laplaceSd(b),
    perQueryEpsilon: TOTAL_EPSILON / params.queries,
    perQueryRmse: laplaceSd(laplaceScale(1, TOTAL_EPSILON / params.queries)),
  };
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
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
      if (next.epsilon === params.epsilon && next.queries === params.queries) return;
      params = next;
      clock = 0;
      state = buildState(params);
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
      const top = height * 0.18;
      const bottom = height * 0.68;
      const shown = progress();

      const halfWidth = Math.min(30, Math.max(6, 4 * state.b));
      const xLo = COUNT_WITHOUT + 0.5 - halfWidth;
      const xHi = COUNT_WITHOUT + 0.5 + halfWidth;
      const peak = laplacePdf(COUNT_WITHOUT, COUNT_WITHOUT, state.b);
      const px = (x) => left + ((x - xLo) / (xHi - xLo)) * (right - left);
      const py = (y) => bottom - (y / peak) * (bottom - top);

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `One record flips: noisy count centred ${COUNT_WITHOUT} (sky) vs ${COUNT_WITHOUT + 1} (gold), epsilon=${params.epsilon.toFixed(2)}`,
        left, 26,
      );

      const curve = (mu, color) => {
        context.strokeStyle = color;
        context.lineWidth = 2.5;
        context.beginPath();
        const steps = 160;
        for (let i = 0; i <= steps; i += 1) {
          const x = xLo + (i / steps) * (xHi - xLo);
          const cx = px(x);
          const cy = py(laplacePdf(x, mu, state.b));
          if (i === 0) context.moveTo(cx, cy);
          else context.lineTo(cx, cy);
        }
        context.stroke();
        // Fill under the curve at low alpha so the overlap reads.
        context.globalAlpha = 0.18;
        context.fillStyle = color;
        context.lineTo(px(xHi), bottom);
        context.lineTo(px(xLo), bottom);
        context.closePath();
        context.fill();
        context.globalAlpha = 1;
      };
      curve(COUNT_WITHOUT, palette.sky);
      curve(COUNT_WITHOUT + 1, palette.gold);

      // Sweep marker: a released count travelling across the axis,
      // with the density ratio at that output.
      const sweepX = xLo + shown * (xHi - xLo);
      const ratio = laplacePdf(sweepX, COUNT_WITHOUT + 1, state.b)
        / laplacePdf(sweepX, COUNT_WITHOUT, state.b);
      context.strokeStyle = palette.paper;
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(px(sweepX), top);
      context.lineTo(px(sweepX), bottom);
      context.stroke();
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.fillText(
        `released ${sweepX.toFixed(1)}: density ratio ${ratio.toFixed(2)} (bound e^epsilon=${Math.exp(params.epsilon).toFixed(2)})`,
        Math.min(px(sweepX) + 8, right - 300), top + 14,
      );
      context.fillStyle = palette.steel;
      context.fillText('target out', px(COUNT_WITHOUT) - 56, top + 14);
      context.fillText('target in', px(COUNT_WITHOUT + 1) + 8, top + 30);

      // Budget bar: total epsilon 1 draining across the queries.
      const barY = height * 0.78;
      const spent = Math.floor(shown * params.queries);
      context.fillStyle = palette.steel;
      context.fillText(
        `Budget epsilon=${TOTAL_EPSILON} split over ${params.queries} queries: ${spent} spent, per-query epsilon=${state.perQueryEpsilon.toFixed(3)}`,
        left, barY - 8,
      );
      const segment = (right - left) / params.queries;
      for (let i = 0; i < params.queries; i += 1) {
        context.fillStyle = i < spent ? palette.rose : palette.mint;
        context.globalAlpha = i < spent ? 0.9 : 0.55;
        context.fillRect(left + i * segment, barY, Math.max(1, segment - 2), 14);
      }
      context.globalAlpha = 1;

      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      const lines = [
        `Distributions ${state.tv.toFixed(3)} apart in total variation; attacker guessing the flipped bit succeeds ${state.membership.toFixed(3)} (coin flip 0.500, exact count 1.000).`,
        'Exact Laplace arithmetic from the lesson model: raise epsilon to separate the curves, raise queries to drain the budget faster.',
      ];
      lines.forEach((line, i) => {
        context.fillText(line, left, height - 38 + i * 17);
      });
    },
    readouts: () => [
      {
        label: 'Neighbouring distributions vs exact release',
        value: `Epsilon=${params.epsilon.toFixed(2)}, Laplace b=${state.b.toFixed(2)}, count RMSE ${state.rmse.toFixed(2)}; total variation ${state.tv.toFixed(3)} between centres ${COUNT_WITHOUT} and ${COUNT_WITHOUT + 1}`,
      },
      {
        label: 'What the attacker still gets',
        value: `Optimal membership guess succeeds ${state.membership.toFixed(3)} knowing everyone else exactly; odds multiplier bounded by e^epsilon=${Math.exp(params.epsilon).toFixed(2)} at every output`,
      },
      {
        label: 'Budget drain under basic composition',
        value: `${params.queries} queries sharing epsilon=${TOTAL_EPSILON}: per-query epsilon=${state.perQueryEpsilon.toFixed(3)}, per-query count RMSE ${state.perQueryRmse.toFixed(2)}; RDP accounting drains far slower for Gaussian queries`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
