import {
  boundRows, dependenceFacts, tailCurve,
} from '../../../animations/concentration-inequalities/concentrationModel.js';
import { createRandom } from '../../terrain/terrainModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Exact binomial tail and every bound for the same event, from the
// lesson model, on a log scale against n. Gold is the exact tail;
// Chernoff (mint) and Bernstein (sky) track it, Hoeffding (paper,
// dashed) pays for worst-case variance, Chebyshev (rose) decays only
// polynomially and Markov (rose, dotted) does not decay at all. Mint
// dots are seeded points along the exact curve, decoration only, and
// feed no readout. The marker sits at the shipped n; dragging p
// toward 0.5 closes the Hoeffding gap, dragging eps widens the
// Bernstein bound term.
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
const DOTS = 90;
const CURVE_NS = Array.from({ length: 61 }, (_, i) => Math.round(10 ** (1 + (2 * i) / 60)));
const SERIES = [
  { id: 'markov', color: 'rose', width: 1.4, dash: [2, 5] },
  { id: 'chebyshev', color: 'rose', width: 1.6, dash: [] },
  { id: 'hoeffding', color: 'paper', width: 1.7, dash: [6, 4] },
  { id: 'bernstein', color: 'sky', width: 1.8, dash: [] },
  { id: 'chernoff', color: 'mint', width: 1.9, dash: [] },
  { id: 'exact', color: 'gold', width: 2.8, dash: [] },
];

function buildState(params, seed) {
  const curve = tailCurve(params.p, params.eps, CURVE_NS);
  const atMarker = boundRows(params.n, params.p, params.eps);
  const dependence = dependenceFacts(params.n, params.p, params.eps, 0.1);
  const random = createRandom(seed);
  const dots = Array.from({ length: DOTS }, () => random());
  return { curve, atMarker, dependence, dots };
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const seed = config?.seed ?? 29;
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = buildState(params, seed);

  const progress = () => Math.min(1, Math.max(0, clock / SECONDS));

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.n === params.n && next.p === params.p && next.eps === params.eps) return;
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

      const left = width * 0.09;
      const right = width * 0.94;
      const top = height * 0.16;
      const bottom = height * 0.80;
      const xOf = (n) => left + ((Math.log10(n) - 1) / 2) * (right - left);
      const yOf = (value) => {
        const log = Math.min(0, Math.max(-7, Math.log10(Math.max(value, 1e-12))));
        return top + (log / -7) * (bottom - top);
      };
      const t = progress();
      const revealN = 10 ** (1 + 2 * t);

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `P(mean >= p + eps) against n, log scale: p = ${params.p}, eps = ${params.eps}`,
        left, 26,
      );

      // Decade gridlines.
      context.font = `11px ${fontFamily}`;
      for (let power = 0; power >= -7; power -= 1) {
        const y = yOf(10 ** power);
        context.strokeStyle = palette.steel;
        context.globalAlpha = 0.25;
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(left, y);
        context.lineTo(right, y);
        context.stroke();
        context.globalAlpha = 1;
        context.fillStyle = palette.steel;
        context.textAlign = 'right';
        context.fillText(power === 0 ? '1' : `1e${power}`, left - 6, y + 4);
      }
      context.textAlign = 'center';
      for (const n of [10, 100, 1000]) {
        context.fillText(`n = ${n}`, xOf(n), bottom + 18);
      }
      context.textAlign = 'left';

      // Curves, revealed left to right as the plate plays.
      for (const series of SERIES) {
        context.strokeStyle = palette[series.color];
        context.lineWidth = series.width;
        context.setLineDash(series.dash);
        context.beginPath();
        let started = false;
        for (const point of state.curve) {
          if (point.n > revealN) break;
          const x = xOf(point.n);
          const y = yOf(point[series.id]);
          if (!started) { context.moveTo(x, y); started = true; } else context.lineTo(x, y);
        }
        context.stroke();
      }
      context.setLineDash([]);

      // Seeded dots along the exact curve (decoration, paired by seed).
      context.fillStyle = palette.mint;
      const shown = Math.floor(t * DOTS);
      for (let i = 0; i < shown; i += 1) {
        const n = 10 ** (1 + 2 * state.dots[i]);
        if (n > revealN) continue;
        const nearest = state.curve.reduce(
          (best, point) => (Math.abs(point.n - n) < Math.abs(best.n - n) ? point : best),
          state.curve[0],
        );
        context.beginPath();
        context.arc(xOf(nearest.n), yOf(nearest.exact) - 7, 1.7, 0, 2 * Math.PI);
        context.fill();
      }

      // Marker at the chosen n with the exact tail called out.
      const markerX = xOf(params.n);
      context.strokeStyle = palette.gold;
      context.globalAlpha = 0.55;
      context.setLineDash([3, 4]);
      context.beginPath();
      context.moveTo(markerX, top);
      context.lineTo(markerX, bottom);
      context.stroke();
      context.setLineDash([]);
      context.globalAlpha = 1;
      context.fillStyle = palette.gold;
      context.beginPath();
      context.arc(markerX, yOf(state.atMarker.exact), 4.5, 0, 2 * Math.PI);
      context.fill();
      context.font = `12px ${fontFamily}`;
      context.fillText(
        `n = ${params.n}: exact ${state.atMarker.exact.toFixed(4)}`,
        Math.min(markerX + 10, right - 150), yOf(state.atMarker.exact) - 10,
      );

      const legend = [
        ['gold', 'exact'], ['mint', 'Chernoff'], ['sky', 'Bernstein'],
        ['paper', 'Hoeffding = McDiarmid'], ['rose', 'Chebyshev / Markov'],
      ];
      context.font = `11.5px ${fontFamily}`;
      legend.forEach(([color, label], i) => {
        const x = left + i * ((right - left) / legend.length);
        context.fillStyle = palette[color];
        context.fillRect(x, height - 30, 16, 3);
        context.fillStyle = palette.steel;
        context.fillText(label, x + 21, height - 26);
      });
    },
    readouts: () => {
      const byId = Object.fromEntries(state.atMarker.rows.map((row) => [row.id, row]));
      return [
        {
          label: 'Exact tail at the marker',
          value: `n = ${params.n}, p = ${params.p}, eps = ${params.eps}: exact ${state.atMarker.exact.toFixed(5)}; Chernoff ${byId.chernoff.value.toFixed(4)} (${byId.chernoff.ratio.toFixed(1)}x loose), Bernstein ${byId.bernstein.value.toFixed(4)} (${byId.bernstein.ratio.toFixed(1)}x)`,
        },
        {
          label: 'What boundedness alone buys',
          value: `Hoeffding = McDiarmid ${byId.hoeffding.value.toFixed(4)} (${byId.hoeffding.ratio.toFixed(1)}x), Chebyshev ${byId.chebyshev.value.toFixed(3)} decaying as 1/n, Markov ${byId.markov.value.toFixed(3)} flat in n${byId.chebyshev.vacuous ? '; Chebyshev vacuous here' : ''}`,
        },
        {
          label: 'Independence is the load-bearing assumption',
          value: `At correlation rho = 0.1 the exact mixture tail floors at ${state.dependence.floor.toFixed(3)} however large n grows; perfect correlation at n = 100, eps = 0.2 gives tail 0.1 against a Hoeffding claim of 0.00034, false by 298x`,
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
