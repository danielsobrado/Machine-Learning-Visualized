import {
  TOY, buildSecondOrderLab, runQuadraticMethod, runSaddleMethod,
  saddleValue,
} from '../../../animations/second-order-optimization/secondOrderModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's real trajectories on its exact rotated quadratic
// (and, in the saddle view, on its exact saddle). Every method starts
// at the same point with the same 60-step budget; only the update
// differs. Motion interpolates the exact per-step iterates; readouts
// are computed by the lesson model.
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

const SECONDS = 6;
const METHODS = ['gd', 'diagonal', 'adam', 'newton'];

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const lab = buildSecondOrderLab();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const view = ['valley', 'blind', 'saddle'].includes(String(params.view))
      ? String(params.view) : 'valley';
    if (view === 'saddle') {
      state = {
        view,
        runs: Object.fromEntries(['newton', 'gd', 'damped', 'negativeCurvature'].map(
          (method) => [method, runSaddleMethod(method)],
        )),
      };
    } else {
      const angleDeg = view === 'blind' ? 45 : TOY.angleDeg;
      state = {
        view,
        angleDeg,
        runs: Object.fromEntries(METHODS.map(
          (method) => [method, runQuadraticMethod(method, { angleDeg })],
        )),
      };
    }
  };
  rebuild();

  const colors = () => ({
    gd: palette.gold ?? '#f5c542',
    diagonal: palette.mint ?? '#5eead4',
    adam: palette.violet ?? '#a78bfa',
    newton: palette.rose ?? '#f0609e',
    damped: palette.mint ?? '#5eead4',
    negativeCurvature: palette.violet ?? '#a78bfa',
  });

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.view === params.view) return;
      params = next;
      clock = 0;
      rebuild();
    },
    restart() { clock = 0; },
    finish() { clock = SECONDS; },
    update(seconds) { clock += seconds; return clock < SECONDS + 0.5; },
    draw() {
      if (!size) return;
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
      const progress = Math.min(1, Math.max(0, (clock - 0.4) / (SECONDS - 1.4)));
      const plotW = width * 0.62;
      const plotH = height * 0.78;
      const originX = width * 0.19;
      const originY = height * 0.1;
      const saddleView = state.view === 'saddle';
      const range = saddleView
        ? { x: [-1.1, 1.1], y: [-1.6, 1.6] }
        : { x: [-1, 3], y: [-1.5, 2.5] };
      const px = (x) => originX + ((x - range.x[0]) / (range.x[1] - range.x[0])) * plotW;
      const py = (y) => originY + (1 - (y - range.y[0]) / (range.y[1] - range.y[0])) * plotH;
      const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, v));

      if (saddleView) {
        // Exact saddle field: gold near the minima, night at high f.
        const cells = 56;
        const cellW = plotW / cells;
        const cellH = plotH / cells;
        for (let j = 0; j < cells; j += 1) {
          for (let i = 0; i < cells; i += 1) {
            const x = range.x[0] + ((i + 0.5) / cells) * (range.x[1] - range.x[0]);
            const y = range.y[0] + ((j + 0.5) / cells) * (range.y[1] - range.y[0]);
            const glow = Math.exp(-Math.max(0, saddleValue([x, y]) + 0.25) * 1.1);
            context.fillStyle = `rgb(${Math.round(6 + glow * 249)},${Math.round(22 + glow * 174)},${Math.round(42 + glow * 50)})`;
            context.fillRect(px(x) - cellW / 2, py(y) - cellH / 2, cellW + 0.6, cellH + 0.6);
          }
        }
        [[0, 1], [0, -1], [0, 0]].forEach(([x, y], k) => {
          context.strokeStyle = palette.paper;
          context.lineWidth = 1.6;
          context.beginPath();
          context.arc(px(x), py(y), 7, 0, 2 * Math.PI);
          context.stroke();
          context.fillStyle = palette.paper;
          context.font = `600 12px ${fontFamily}`;
          context.textAlign = 'left';
          context.fillText(k === 2 ? 'saddle' : 'minimum', px(x) + 11, py(y) + 4);
        });
      } else {
        const theta = (state.angleDeg * Math.PI) / 180;
        context.strokeStyle = palette.steel;
        context.lineWidth = 1;
        for (const c of [1, 5, 20, 80, 320]) {
          context.beginPath();
          for (let i = 0; i <= 72; i += 1) {
            const t = (i / 72) * 2 * Math.PI;
            const u = Math.sqrt((2 * c) / TOY.kappa) * Math.cos(t);
            const v = Math.sqrt(2 * c) * Math.sin(t);
            const x = TOY.optimum[0] + u * Math.cos(theta) - v * Math.sin(theta);
            const y = TOY.optimum[1] + u * Math.sin(theta) + v * Math.cos(theta);
            const cx = px(clamp(x, range.x));
            const cy = py(clamp(y, range.y));
            if (i === 0) context.moveTo(cx, cy); else context.lineTo(cx, cy);
          }
          context.stroke();
        }
        context.strokeStyle = palette.paper;
        context.lineWidth = 1.6;
        context.beginPath();
        context.arc(px(TOY.optimum[0]), py(TOY.optimum[1]), 7, 0, 2 * Math.PI);
        context.stroke();
        context.fillStyle = palette.paper;
        context.font = `600 12px ${fontFamily}`;
        context.textAlign = 'left';
        context.fillText('optimum', px(TOY.optimum[0]) + 11, py(TOY.optimum[1]) + 4);
      }

      // Trajectories: exact iterates, revealed step by step.
      const paletteByMethod = colors();
      const stepFloat = progress * TOY.budget;
      for (const [method, run] of Object.entries(state.runs)) {
        context.strokeStyle = paletteByMethod[method];
        context.lineWidth = method === 'newton' ? 2.6 : 1.9;
        context.beginPath();
        const upto = Math.min(run.path.length - 1, Math.floor(stepFloat));
        for (let i = 0; i <= upto; i += 1) {
          const [x, y] = run.path[i];
          const cx = px(clamp(x, range.x));
          const cy = py(clamp(y, range.y));
          if (i === 0) context.moveTo(cx, cy); else context.lineTo(cx, cy);
        }
        context.stroke();
        const head = run.path[upto];
        context.fillStyle = paletteByMethod[method];
        context.beginPath();
        context.arc(px(clamp(head[0], range.x)), py(clamp(head[1], range.y)), 3.4, 0, 2 * Math.PI);
        context.fill();
        context.font = `600 12px ${fontFamily}`;
        context.textAlign = 'left';
        context.fillText(method, px(clamp(head[0], range.x)) + 8, py(clamp(head[1], range.y)) - 6);
      }

      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.font = `600 13px ${fontFamily}`;
      context.fillText(
        saddleView
          ? 'Pure Newton converges to the saddle; damping and negative curvature escape'
          : state.view === 'blind'
            ? 'Valley at 45 degrees: the diagonal preconditioner is a scalar, blind to rotation'
            : 'Same start, same 60 steps: Newton one step, Adam fast then orbiting, GD crawling',
        width * 0.04, 24,
      );
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        saddleView
          ? `Exact saddle f = 5x^2 - 0.5y^2 + 0.25y^4 from (0.6, 0.08); step ${Math.round(stepFloat)} of ${TOY.budget}.`
          : `Exact rotated quadratic, kappa = ${TOY.kappa} at ${state.angleDeg} degrees; step ${Math.round(stepFloat)} of ${TOY.budget}.`,
        width * 0.04, height - 12,
      );
    },
    readouts: () => {
      const f3 = (v) => v.toFixed(3);
      if (state.view === 'saddle') {
        return [
          {
            label: 'Escape step (f < -0.24): Newton / GD / damped / negative curvature',
            value: ['newton', 'gd', 'damped', 'negativeCurvature']
              .map((m) => lab.saddle[m].escapedAt ?? 'never').join(' / '),
          },
          {
            label: 'Final f: Newton at the saddle vs the minima at -0.25',
            value: `${f3(lab.saddle.newton.finalValue)} vs ${f3(lab.saddle.damped.finalValue)}`,
          },
          {
            label: 'From exactly (0.6, 0): who escapes at all',
            value: 'only negative curvature (step '
              + `${lab.saddleExactStart.negativeCurvature.escapedAt})`,
          },
        ];
      }
      const angle = state.angleDeg;
      const sweep = lab.angleSweep.find((a) => a.angleDeg === angle);
      return [
        {
          label: `f after ${TOY.budget} steps: GD / diagonal / Adam / Newton`,
          value: METHODS.map((m) => f3(state.runs[m].finalValue)).join(' / '),
        },
        {
          label: 'Steps to f < 1e-4 at 30 degrees: GD / diagonal / Adam / Newton',
          value: METHODS.map((m) => lab.stepsToTolerance[m]).join(' / '),
        },
        {
          label: `Diagonal-preconditioned condition number at ${angle} degrees (raw ${TOY.kappa})`,
          value: sweep ? sweep.condition.diagonal.toFixed(1) : '—',
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
