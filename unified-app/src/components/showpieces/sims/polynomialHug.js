import {
  TAYLOR_FUNCTIONS, radiusOfConvergence, remainderBound, taylorError,
  taylorValue, trueValue,
} from '../../../animations/taylor-series/taylorModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Taylor polynomial against its function, computed by the lesson
// model: the true curve (sky), the degree-n polynomial about 0
// (gold), the radius of convergence where one exists (rose), and a
// sweep marker grading the gap as it travels away from the centre.
// Inside the radius the gold curve hugs the sky one and the gap
// shrinks with degree; outside it (log(1+x) or 1/(1-x) past x=1)
// raising the degree tears the polynomial away faster. Readouts are
// the model's exact error and Lagrange bound at the shipped probe.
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
const X_LO = -1.5;
const X_HI = 3;
const Y_LO = -3;
const Y_HI = 4;

function buildState(params) {
  const radius = radiusOfConvergence(params.fn, 0);
  let bound = null;
  try {
    bound = remainderBound(params.fn, params.probe, 0, params.degree);
  } catch {
    bound = null; // interval crosses the pole: disclosed in readouts
  }
  return {
    radius,
    truth: trueValue(params.fn, params.probe),
    approx: taylorValue(params.fn, params.probe, 0, params.degree),
    error: taylorError(params.fn, params.probe, 0, params.degree),
    bound,
    inside: Math.abs(params.probe) < radius,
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
      if (next.fn === params.fn && next.degree === params.degree && next.probe === params.probe) return;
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
      const left = width * 0.07;
      const right = width * 0.96;
      const top = height * 0.16;
      const bottom = height * 0.74;
      const px = (x) => left + ((x - X_LO) / (X_HI - X_LO)) * (right - left);
      const py = (y) => bottom - ((Math.min(Y_HI, Math.max(Y_LO, y)) - Y_LO) / (Y_HI - Y_LO)) * (bottom - top);

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `${TAYLOR_FUNCTIONS[params.fn].label} (sky) vs degree-${params.degree} Taylor polynomial about 0 (gold)`,
        left, 26,
      );

      // Radius wall: past it, more terms diverge for log and inv.
      if (Number.isFinite(state.radius)) {
        context.strokeStyle = palette.rose;
        context.lineWidth = 1.5;
        context.setLineDash([5, 4]);
        context.beginPath();
        context.moveTo(px(state.radius), top);
        context.lineTo(px(state.radius), bottom);
        context.stroke();
        context.setLineDash([]);
        context.font = `12px ${fontFamily}`;
        context.fillStyle = palette.rose;
        context.fillText(`radius ${state.radius.toFixed(1)}: past here more terms diverge`, px(state.radius) + 6, top + 14);
      }

      const curve = (fn, color, widthPx) => {
        context.strokeStyle = color;
        context.lineWidth = widthPx;
        context.beginPath();
        let pen = false;
        const steps = 300;
        for (let i = 0; i <= steps; i += 1) {
          const x = X_LO + (i / steps) * (X_HI - X_LO);
          let y;
          try { y = fn(x); } catch { pen = false; continue; }
          if (!Number.isFinite(y)) { pen = false; continue; }
          if (pen) context.lineTo(px(x), py(y));
          else context.moveTo(px(x), py(y));
          pen = true;
        }
        context.stroke();
      };
      curve((x) => trueValue(params.fn, x), palette.sky, 2.5);
      curve((x) => taylorValue(params.fn, x, 0, params.degree), palette.gold, 2.5);

      // Centre and probe markers with the graded gap.
      context.strokeStyle = palette.steel;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(px(0), top);
      context.lineTo(px(0), bottom);
      context.stroke();
      context.fillStyle = palette.steel;
      context.font = `12px ${fontFamily}`;
      context.fillText('centre 0', px(0) + 4, bottom - 6);

      const sweepX = X_LO + progress() * (X_HI - X_LO);
      let sweepTruth = null;
      try { sweepTruth = trueValue(params.fn, sweepX); } catch { sweepTruth = null; }
      const sweepApprox = taylorValue(params.fn, sweepX, 0, params.degree);
      context.strokeStyle = palette.paper;
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(px(sweepX), top);
      context.lineTo(px(sweepX), bottom);
      context.stroke();
      if (sweepTruth !== null && Number.isFinite(sweepTruth)) {
        context.strokeStyle = palette.rose;
        context.lineWidth = 3;
        context.beginPath();
        context.moveTo(px(sweepX), py(sweepTruth));
        context.lineTo(px(sweepX), py(sweepApprox));
        context.stroke();
        context.fillStyle = palette.paper;
        const gap = Math.abs(sweepTruth - sweepApprox);
        context.fillText(
          `x=${sweepX.toFixed(2)}: gap ${gap < 0.01 ? gap.toExponential(1) : gap.toFixed(3)}`,
          Math.min(px(sweepX) + 8, right - 170), top + 30,
        );
      }

      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      const boundText = state.bound === null
        ? 'no Lagrange bound (interval crosses the pole)'
        : `Lagrange bound ${state.bound.toExponential(2)}`;
      const lines = [
        `Probe x=${params.probe.toFixed(2)} (${state.inside ? 'inside' : 'OUTSIDE'} the radius): true ${state.truth.toFixed(4)}, polynomial ${state.approx.toFixed(4)}, error ${state.error.toExponential(2)}, ${boundText}.`,
        'Exact arithmetic from the lesson model: raise the degree inside the radius to hug closer; past the rose wall it tears away faster.',
      ];
      lines.forEach((line, i) => {
        context.fillText(line, left, height - 38 + i * 17);
      });
    },
    readouts: () => [
      {
        label: 'Polynomial vs truth at the probe',
        value: `${TAYLOR_FUNCTIONS[params.fn].label} at x=${params.probe.toFixed(2)}, degree ${params.degree} about 0: true ${state.truth.toFixed(6)}, polynomial ${state.approx.toFixed(6)}, error ${state.error.toExponential(2)}`,
      },
      {
        label: 'Bound and radius',
        value: state.bound === null
          ? `Radius ${state.radius.toFixed(1)} and the probe is outside it: no Lagrange bound exists across the pole, and raising the degree grows the error`
          : `Lagrange bound ${state.bound.toExponential(2)} covers the error; radius ${Number.isFinite(state.radius) ? state.radius.toFixed(1) : 'infinite'}, probe ${state.inside ? 'inside' : 'outside'} it`,
      },
      {
        label: 'What the degree buys',
        value: state.inside
          ? 'Inside the radius each added term matches one more derivative at the centre and the error falls factorially once the terms turn'
          : 'Outside the radius the terms themselves grow: more terms is not a repair, recentring is',
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
