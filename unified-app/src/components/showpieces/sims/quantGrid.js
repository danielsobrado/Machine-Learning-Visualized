import {
  TOY, buildQatLab, granularityExperiment, plantedWeightMatrix,
  quantizeSymmetric,
} from '../../../animations/quantization-aware-training/qatModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's planted weight matrix snapping to its quantization
// grid: eight channels, one planted 18x outlier (rose row). Under a single
// per-tensor scale the quiet channels collapse onto zero; per-channel
// scales let each row use its own grid. Seeded planted weights and exact
// quantization arithmetic, not a trained production model. The snap
// animation is playback; the end positions are the model's dequantized
// values. Axis is signed square-root so quiet channels stay visible next
// to the outlier.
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
const MATRIX = plantedWeightMatrix();
const MAX_ABS = Math.max(...MATRIX.flat().map((v) => Math.abs(v)));
const signedSqrt = (v) => Math.sign(v) * Math.sqrt(Math.abs(v) / MAX_ABS);

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const bits = Number(params.bits ?? 4);
    const granularity = String(params.granularity ?? 'per-tensor');
    const flat = quantizeSymmetric(MATRIX.flat(), bits);
    const rows = MATRIX.map((row, c) => (granularity === 'per-tensor'
      ? flat.dequantized.slice(c * TOY.channelWidth, (c + 1) * TOY.channelWidth)
      : quantizeSymmetric(row, bits).dequantized));
    const lab = buildQatLab();
    state = {
      bits,
      granularity,
      rows,
      gran: granularityExperiment(bits, MATRIX),
      sweep: lab.sweep.find((row) => row.bits === bits),
      fpAccuracy: lab.fpAccuracy,
    };
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.bits === params.bits && next.granularity === params.granularity) return;
      params = next;
      clock = 0;
      rebuild();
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
      const progress = Math.min(1, Math.max(0, (clock - 0.3) / (SECONDS - 1)));
      const eased = 1 - (1 - progress) ** 3;
      const { bits, granularity, rows } = state;
      const px = (v) => width * (0.5 + signedSqrt(v) * 0.42);
      const rowY = (c) => height * (0.16 + (c / (TOY.channels - 1)) * 0.62);
      // Zero line and per-row grid ticks at the row's own scale multiples.
      context.strokeStyle = palette.steel;
      context.globalAlpha = 0.5;
      context.beginPath();
      context.moveTo(px(0), height * 0.1);
      context.lineTo(px(0), height * 0.84);
      context.stroke();
      context.globalAlpha = 1;
      MATRIX.forEach((row, c) => {
        const y = rowY(c);
        const outlier = c === TOY.outlierChannel;
        context.fillStyle = outlier ? (palette.rose ?? '#f0609e') : palette.steel;
        context.font = `12px ${fontFamily}`;
        context.textAlign = 'left';
        context.fillText(outlier ? 'outlier channel' : `channel ${c}`, width * 0.03, y + 4);
        row.forEach((value, i) => {
          const target = rows[c][i];
          const shown = value + (target - value) * eased;
          // Ghost at the original position, dot at the snapped position.
          context.globalAlpha = 0.35;
          context.fillStyle = palette.steel;
          context.beginPath();
          context.arc(px(value), y, 2.4, 0, Math.PI * 2);
          context.fill();
          context.globalAlpha = 1;
          context.fillStyle = target === 0 && value !== 0
            ? (palette.rose ?? '#f0609e')
            : (outlier ? palette.gold : (palette.mint ?? '#5fd6a8'));
          context.beginPath();
          context.arc(px(shown), y, 3.2, 0, Math.PI * 2);
          context.fill();
        });
      });
      context.textAlign = 'left';
      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.fillText(
        `${bits}-bit ${granularity} grid: weights snap to the codes their scale allows (rose = rounded to zero)`,
        width * 0.06, 26,
      );
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        'Seeded planted matrix, one 18x outlier channel, signed square-root axis. Exact quantization arithmetic, not a trained model.',
        width * 0.06, height - 14,
      );
    },
    readouts: () => {
      const { bits, granularity, gran, sweep, fpAccuracy } = state;
      const pct = (v) => `${(100 * v).toFixed(1)}%`;
      return [
        {
          label: `Quiet channels under the ${granularity} scale`,
          value: granularity === 'per-tensor'
            ? `${pct(gran.quietZeroFractionPerTensor)} of quiet weights round to exactly zero at ${bits} bits`
            : `quiet-channel MSE ${gran.quietPerChannelMse.toExponential(2)} with their own scales`,
        },
        {
          label: 'Quiet-channel error, per-tensor vs per-channel',
          value: `${gran.quietPerTensorMse.toExponential(2)} vs ${gran.quietPerChannelMse.toExponential(2)} MSE`,
        },
        {
          label: `Toy network accuracy at ${bits} bits vs full precision ${pct(fpAccuracy)}`,
          value: `PTQ ${pct(sweep.ptq)} per-channel, ${pct(sweep.ptqPerTensor)} per-tensor, QAT ${pct(sweep.qat)}`,
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
