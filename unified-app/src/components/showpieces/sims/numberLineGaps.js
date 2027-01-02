import {
  accumulationExample, gapRows,
} from '../../../animations/floating-point/floatingPointModel.js';
import { createRandom } from '../../terrain/terrainModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Representable floats near a magnitude, from the lesson model: three
// tick rows (fp16 mint, bf16 gold, fp32 sky) over a window of two bf16
// spacings each side. As the magnitude exponent grows the ticks thin
// out; the increment marker shows whether magnitude + increment
// survives rounding in each format. Mint dots are seeded decoration
// along the fp16 row and feed no readout. fp32 ticks are denser than
// pixels at this window and draw as a band, which is the point.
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
const ROWS = [
  { id: 'fp16', color: 'mint', label: 'fp16' },
  { id: 'bf16', color: 'gold', label: 'bf16' },
  { id: 'fp32', color: 'sky', label: 'fp32' },
];

function buildState(params, seed) {
  const gaps = gapRows(params.exponent, params.incrementExponent);
  const accumulation = accumulationExample();
  const random = createRandom(seed);
  const dots = Array.from({ length: DOTS }, () => random());
  return { gaps, accumulation, dots };
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const seed = config?.seed ?? 31;
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = buildState(params, seed);

  const progress = () => Math.min(1, Math.max(0, clock / SECONDS));

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.exponent === params.exponent
        && next.incrementExponent === params.incrementExponent) return;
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

      const { gaps } = state;
      const byId = Object.fromEntries(gaps.rows.map((row) => [row.id, row]));
      const halfWindow = 2 * byId.bf16.spacing;
      const left = width * 0.10;
      const right = width * 0.94;
      const xOf = (offset) => left + ((offset + halfWindow) / (2 * halfWindow)) * (right - left);
      const t = progress();
      const reveal = -halfWindow + 2 * halfWindow * t;

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `Representable floats near ${gaps.magnitude}: spacing doubles with magnitude`,
        left, 26,
      );
      context.font = `11.5px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        `Window ±${halfWindow} (two bf16 spacings); rose marker is magnitude + ${gaps.increment}`,
        left, 44,
      );

      ROWS.forEach((row, i) => {
        const y = height * (0.30 + i * 0.22);
        const info = byId[row.id];
        context.font = `12px ${fontFamily}`;
        context.fillStyle = palette[row.color];
        context.fillText(
          `${row.label}: spacing ${info.spacing.toExponential(1)}`
            + `${info.overflowed ? ' (magnitude overflows this format)' : ''}`
            + `, increment ${info.incrementSurvives ? 'survives' : 'vanishes'}`,
          left, y - 16,
        );
        context.strokeStyle = palette.steel;
        context.globalAlpha = 0.35;
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(left, y);
        context.lineTo(right, y);
        context.stroke();
        context.globalAlpha = 1;

        const count = Math.floor(halfWindow / info.spacing);
        context.strokeStyle = palette[row.color];
        if (count > 90) {
          // Denser than pixels: a band, revealed left to right.
          context.lineWidth = 3;
          context.beginPath();
          context.moveTo(left, y);
          context.lineTo(xOf(Math.min(reveal, halfWindow)), y);
          context.stroke();
        } else {
          context.lineWidth = 1.8;
          for (let k = -count; k <= count; k += 1) {
            const offset = k * info.spacing;
            if (offset > reveal) break;
            context.beginPath();
            context.moveTo(xOf(offset), y - (k === 0 ? 13 : 9));
            context.lineTo(xOf(offset), y + (k === 0 ? 13 : 9));
            context.stroke();
          }
        }

        // Where magnitude + increment lands after rounding.
        const landed = info.incrementKept;
        if (landed <= reveal) {
          context.fillStyle = palette.rose;
          context.beginPath();
          context.arc(xOf(landed), y, 4, 0, 2 * Math.PI);
          context.fill();
        }
      });

      // Seeded dots along the fp16 row (decoration, paired by seed).
      const fp16Y = height * 0.30;
      context.fillStyle = palette.mint;
      const shown = Math.floor(t * DOTS);
      for (let i = 0; i < shown; i += 1) {
        const offset = (state.dots[i] * 2 - 1) * halfWindow;
        if (offset > reveal) continue;
        context.beginPath();
        context.arc(xOf(offset), fp16Y - 22, 1.6, 0, 2 * Math.PI);
        context.fill();
      }

      context.font = `11.5px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        'Centre tick is the magnitude itself; a solid band means ticks denser than pixels.',
        left, height - 22,
      );
    },
    readouts: () => {
      const { gaps, accumulation } = state;
      const byId = Object.fromEntries(gaps.rows.map((row) => [row.id, row]));
      return [
        {
          label: 'Spacing at the shipped magnitude',
          value: `Near ${gaps.magnitude}: fp16 spacing ${byId.fp16.spacing}, bf16 spacing ${byId.bf16.spacing}, fp32 spacing ${byId.fp32.spacing.toExponential(2)}; adding ${gaps.increment} survives in fp16 and fp32 and vanishes in bf16`,
        },
        {
          label: 'Range against resolution',
          value: 'fp16 max 65504 with epsilon 9.8e-4; bf16 max 3.39e38 with epsilon 0.0078125; fp32 max 3.40e38 with epsilon 1.19e-7. Exact integers end at bf16 256, fp16 2048, fp32 16777216',
        },
        {
          label: 'Why accumulation stays fp32',
          value: `100 updates of -0.001 from weight 1: bf16 storage stays ${accumulation.bf16.toFixed(3)}, fp16 reaches ${accumulation.fp16.toFixed(4)}, fp32 master reaches ${accumulation.fp32.toFixed(6)} against exact 0.9`,
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
