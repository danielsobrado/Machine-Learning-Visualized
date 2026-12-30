import { SEQUENCE_LENGTH, TARGET_POS, buildSsmLab } from '../../../animations/state-space-models/ssmModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// State ribbon of the real diagonal SSM: rows are modes (slow at top),
// columns are time. The gold column is the marked target; in selective
// mode the state written there survives the distractors, in fixed-Delta
// mode it is overwritten. Imports the lesson model so readouts cannot drift.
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

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let lab = null;

  const rebuild = () => {
    lab = buildSsmLab({
      delta: params.delta,
      stateSize: Math.round(params.stateSize),
      mode: params.mode,
    });
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.delta === params.delta && next.stateSize === params.stateSize
        && next.mode === params.mode) return;
      params = next;
      rebuild();
    },
    restart() { clock = 0; },
    finish() { clock = 10; },
    update(seconds) { clock += seconds; return true; },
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
      const stateSize = Math.round(params.stateSize);
      const left = 56;
      const top = 44;
      const cellW = (width - left - 24) / SEQUENCE_LENGTH;
      const cellH = Math.min(16, (height - top - 96) / stateSize);
      const revealed = Math.min(SEQUENCE_LENGTH, Math.floor((clock / 6) * SEQUENCE_LENGTH) + 1);
      const stateMax = Math.max(0.01, ...lab.main.states.flatMap((row) => row.map(Math.abs)));

      for (let t = 0; t < revealed; t += 1) {
        for (let n = 0; n < stateSize; n += 1) {
          const v = lab.main.states[t][n];
          context.globalAlpha = Math.min(1, Math.abs(v) / stateMax) * 0.95 + 0.04;
          context.fillStyle = v >= 0 ? palette.sky : palette.rose;
          context.shadowColor = context.fillStyle;
          context.shadowBlur = Math.abs(v) / stateMax > 0.6 ? 6 : 0;
          context.fillRect(left + t * cellW, top + n * cellH, Math.max(1, cellW - 1), Math.max(1, cellH - 1));
        }
      }
      context.shadowBlur = 0;
      context.globalAlpha = 1;
      // Marked target column and the scan frontier.
      context.strokeStyle = palette.gold;
      context.lineWidth = 2;
      context.strokeRect(left + TARGET_POS * cellW - 1, top - 3, cellW + 2, stateSize * cellH + 6);
      context.strokeStyle = palette.paper;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(left + revealed * cellW, top - 6);
      context.lineTo(left + revealed * cellW, top + stateSize * cellH + 6);
      context.stroke();
      // Input strip: distractors dim, target gold.
      lab.inputs.forEach((x, t) => {
        if (t >= revealed) return;
        const h = Math.abs(x) * 22;
        context.fillStyle = t === TARGET_POS ? palette.gold : palette.steel;
        context.globalAlpha = t === TARGET_POS ? 1 : 0.55;
        context.fillRect(left + t * cellW, top + stateSize * cellH + 34 - h, Math.max(1, cellW - 1), h);
      });
      context.globalAlpha = 1;

      context.font = `600 12px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(`state by mode and time · gold column = marked target · ${params.mode === 'lti' ? 'fixed Delta: distractors overwrite' : 'selective Delta: write, then freeze'}`, 14, 20);
      context.fillStyle = palette.steel;
      context.fillText('rows are modes, slow at top · bars below are the input stream', 14, height - 10);
    },
    readouts: () => [
      { label: 'Selective recall RMSE', value: lab.selective.recallRmse.toFixed(3) },
      { label: 'Fixed-Delta recall RMSE', value: lab.lti.recallRmse.toFixed(3) },
      { label: 'Slowest half-life', value: `${lab.slowestHalfLife.toFixed(0)} steps` },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
