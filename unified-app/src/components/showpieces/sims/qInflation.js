import {
  fitOffline, generateDataset, optimalQ,
} from '../../../animations/offline-rl/offlineRlModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Q estimates at the cliff-edge state from the lesson model, iteration by
// iteration: naive fitted Q inflates the never-seen leap above advance,
// a CQL-style penalty pushes it honestly negative. Outlines are true Q*.
const FIELD_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float vignette = exp(-length(uv - 0.5) * 1.4);
  vec3 color = uNight * (0.85 + 0.5 * vignette);
  vec2 grid = abs(fract(uv * vec2(48.0, 28.0)) - 0.5);
  float line = 1.0 - smoothstep(0.46, 0.5, max(grid.x, grid.y));
  color += vec3(0.45, 0.65, 0.85) * line * 0.04;
  outColor = vec4(color, 1.0);
}`;

const LABELS = ['retreat (in data)', 'advance (in data)', 'leap (never in data)'];

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let fit = null;
  const optimal = optimalQ();

  const rebuild = () => {
    const { data } = generateDataset({ episodes: 200, seed: 7, quality: 'medium' });
    fit = fitOffline(data, { alpha: params.alpha });
  };
  rebuild();

  // Replay inflation: interpolate Q(6, leap) through the recorded history,
  // other actions shown at their final values.
  const leapAt = () => {
    const h = fit.history;
    const pos = Math.min(1, clock / 5) * (h.length - 1);
    const i = Math.floor(pos);
    const frac = pos - i;
    const a = h[i].leapQ6;
    const b = h[Math.min(h.length - 1, i + 1)].leapQ6;
    return { value: a + (b - a) * frac, iteration: i + 1 };
  };

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.alpha === params.alpha) return;
      params = next;
      clock = 0;
      rebuild();
    },
    restart() { clock = 0; },
    finish() { clock = 10; },
    update(seconds) { clock += seconds; return clock < 6; },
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
      const leap = leapAt();
      const estimates = [fit.Q[6][0], fit.Q[6][1], leap.value];
      const zeroY = height * 0.62;
      const scale = (height * 0.42) / 1.6;
      const barW = (width - 160) / 3;

      context.strokeStyle = palette.steel;
      context.beginPath();
      context.moveTo(40, zeroY);
      context.lineTo(width - 40, zeroY);
      context.stroke();

      estimates.forEach((q, a) => {
        const x = 80 + a * barW;
        const h = q * scale;
        context.globalAlpha = 0.9;
        context.fillStyle = a === 2 ? palette.rose : palette.sky;
        context.fillRect(x, zeroY - Math.max(h, 0), barW - 50, Math.abs(h) || 2);
        if (h < 0) context.fillRect(x, zeroY, barW - 50, Math.abs(h));
        // True Q* outline.
        const trueH = optimal.Q[6][a] * scale;
        context.globalAlpha = 1;
        context.strokeStyle = palette.gold;
        context.lineWidth = 2;
        context.strokeRect(
          x - 4,
          zeroY - Math.max(trueH, 0),
          barW - 42,
          Math.abs(trueH) || 2,
        );
        context.fillStyle = palette.paper;
        context.font = `600 12px ${fontFamily}`;
        context.textAlign = 'center';
        context.fillText(LABELS[a], x + (barW - 50) / 2, height - 30);
        context.fillText(
          `Q̂ ${q.toFixed(2)} · true ${optimal.Q[6][a].toFixed(2)}`,
          x + (barW - 50) / 2,
          zeroY - Math.max(h, trueH) - 10,
        );
      });

      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.font = `600 12px ${fontFamily}`;
      context.fillText(
        `State 6, one step from the goal: fitted-Q iteration ${leap.iteration} of 25, alpha ${params.alpha}`,
        14,
        20,
      );
      context.fillStyle = palette.steel;
      context.fillText(
        'rose bar is the extrapolated leap value; gold outlines are exact Q*. Raise alpha and watch it sink.',
        14,
        height - 12,
      );
    },
    readouts: () => [
      {
        label: 'Exact value of learned policy',
        value: `${fit.value.toFixed(2)} (optimum ${optimal.startValue.toFixed(2)})`,
      },
      {
        label: 'Q inflation, max Q̂ − Q*',
        value: fit.inflation.toFixed(2),
      },
      {
        label: 'States choosing an unseen action',
        value: `${fit.oodChosen} of 7`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
