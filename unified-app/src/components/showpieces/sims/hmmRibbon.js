import {
  decode, evaluate, trueParams,
} from '../../../animations/hidden-markov-models/hmmModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// One seeded sequence from the lesson model: smoothed posterior heatmap
// over three states, gold dots on the planted truth, white Viterbi path.
// At the shipped defaults the white path leaves the brightest cell at
// about a fifth of positions: the best joint path is not the best guess
// at each step. Raise emission match and the disagreement collapses.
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

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let decoded = null;
  let metrics = null;
  const seed = config?.seed ?? 7;

  const rebuild = () => {
    const model = trueParams({
      emissionMatch: params.emissionMatch,
      selfTransition: params.selfTransition,
    });
    decoded = decode({ seed, length: params.length, params: model });
    metrics = evaluate({
      reps: 200,
      seed,
      length: params.length,
      emissionMatch: params.emissionMatch,
      selfTransition: params.selfTransition,
    });
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.emissionMatch === params.emissionMatch
        && next.selfTransition === params.selfTransition
        && next.length === params.length) return;
      params = next;
      clock = 0;
      rebuild();
    },
    restart() { clock = 0; },
    finish() { clock = 10; },
    update(seconds) { clock += seconds; return clock < 7; },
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
      const padL = 56; const padR = 20; const padT = 48; const padB = 44;
      const rowH = (height - padT - padB) / 3;
      const cellW = (width - padL - padR) / params.length;
      const cx = (t) => padL + (t + 0.5) * cellW;
      const cy = (s) => padT + s * rowH + rowH / 2;
      const reveal = Math.min(params.length, (clock / 5) * params.length);
      const stateColors = [palette.sky, palette.mint, palette.rose];

      for (let s = 0; s < 3; s += 1) {
        context.font = `600 12px ${fontFamily}`;
        context.textAlign = 'right';
        context.fillStyle = palette.steel;
        context.fillText(`state ${s}`, padL - 8, cy(s) + 4);
        for (let t = 0; t < Math.floor(reveal); t += 1) {
          context.globalAlpha = 0.06 + 0.9 * decoded.smoothed[t][s];
          context.fillStyle = stateColors[s];
          context.fillRect(padL + t * cellW, padT + s * rowH + 3, Math.max(cellW - 0.5, 1), rowH - 6);
        }
      }
      context.globalAlpha = 1;

      const whole = Math.floor(reveal);
      context.beginPath();
      for (let t = 0; t < whole; t += 1) {
        if (t === 0) context.moveTo(cx(t), cy(decoded.viterbiPath[t]));
        else context.lineTo(cx(t), cy(decoded.viterbiPath[t]));
      }
      context.strokeStyle = palette.paper;
      context.lineWidth = 2.5;
      context.stroke();

      for (let t = 0; t < whole; t += 1) {
        context.beginPath();
        context.arc(cx(t), cy(decoded.states[t]), 3, 0, Math.PI * 2);
        context.fillStyle = palette.gold;
        context.fill();
      }

      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.fillText('The best path is not the best guess at each step', 14, 20);
      context.fillStyle = palette.steel;
      context.fillText(
        'smoothed posterior heatmap · gold planted truth · paper Viterbi path; where it leaves the brightest cell, joint and marginal decoding disagree',
        14, height - 12,
      );
    },
    readouts: () => [
      { label: 'Smoothed accuracy (200 seq)', value: `${(metrics.smoothAccuracy * 100).toFixed(0)}%` },
      { label: 'Viterbi accuracy', value: `${(metrics.viterbiAccuracy * 100).toFixed(0)}%` },
      { label: 'Path vs marginal disagreement', value: `${(metrics.disagreementRate * 100).toFixed(0)}%` },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
