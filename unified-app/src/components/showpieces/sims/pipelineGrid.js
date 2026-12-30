import {
  evaluate, pipelineBubble, pipelineSchedule,
} from '../../../animations/distributed-training/distributedModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Pipeline schedule grid from the lesson accounting model: stages by
// time slots, filled cells working on a microbatch, dark cells the
// bubble. At the shipped defaults (8 stages, 8 microbatches) 47% of
// slots idle; raising microbatches shrinks the bubble toward 10%.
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
  let schedule = null;
  let metrics = null;

  const rebuild = () => {
    schedule = pipelineSchedule(params.stages, params.microbatches);
    metrics = evaluate({
      stages: params.stages,
      microbatches: params.microbatches,
      bandwidthGBs: params.bandwidthGBs,
    });
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.stages === params.stages
        && next.microbatches === params.microbatches
        && next.bandwidthGBs === params.bandwidthGBs) return;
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
      const slots = params.microbatches + params.stages - 1;
      const padL = 72; const padR = 20; const padT = 52; const padB = 48;
      const cellW = (width - padL - padR) / slots;
      const cellH = (height - padT - padB) / params.stages;
      const reveal = Math.min(slots, (clock / 5) * slots);
      const colors = [palette.sky, palette.mint, palette.rose, palette.gold];

      for (const row of schedule) {
        context.font = `600 12px ${fontFamily}`;
        context.textAlign = 'right';
        context.fillStyle = palette.steel;
        context.fillText(`stage ${row.stage}`, padL - 8, padT + row.stage * cellH + cellH / 2 + 4);
        row.cells.forEach((micro, t) => {
          if (t >= reveal) return;
          context.globalAlpha = micro >= 0 ? 0.9 : 0.16;
          context.fillStyle = micro >= 0 ? colors[row.stage % colors.length] : palette.steel;
          context.fillRect(
            padL + t * cellW + 0.5,
            padT + row.stage * cellH + 1,
            Math.max(cellW - 1, 1),
            Math.max(cellH - 2, 1),
          );
        });
      }
      context.globalAlpha = 1;
      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.fillText('Parallelism moves the bottleneck; it does not remove it', 14, 20);
      context.fillStyle = palette.steel;
      context.fillText(
        'pipeline schedule from the lesson accounting model; dark cells are the bubble, paid GPUs idling',
        14, height - 12,
      );
    },
    readouts: () => [
      {
        label: 'Pipeline bubble',
        value: `${(pipelineBubble(params.stages, params.microbatches) * 100).toFixed(0)}% idle`,
      },
      {
        label: 'Step efficiency at this bandwidth',
        value: `${(metrics.step.efficiency * 100).toFixed(0)}%`,
      },
      {
        label: 'ZeRO-3 state per GPU (70B, 64 GPUs)',
        value: `${metrics.memory.zero3.gb.toFixed(1)} GB`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
