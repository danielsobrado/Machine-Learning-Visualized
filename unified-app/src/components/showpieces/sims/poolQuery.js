import {
  boundaryY, runStrategy,
} from '../../../animations/active-learning/activeLearningModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Pool scatter from the lesson model: unlabelled points faint, queried
// points gold in query order, planted boundary dashed. Margin queries
// hug the boundary; switch to BALD with outliers present and the gold
// points jump to the far ring instead.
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
  let run = null;

  const rebuild = () => {
    run = runStrategy(params.strategy, {
      outlierShare: params.outlierPct / 100,
      init: 10,
      budget: 80,
    });
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.strategy === params.strategy && next.outlierPct === params.outlierPct) return;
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
      const extent = params.outlierPct > 0 ? 4.4 : 2.3;
      const px = (x) => 30 + ((x + extent) / (2 * extent)) * (width - 60);
      const py = (y) => 44 + (1 - (y + extent) / (2 * extent)) * (height - 84);
      const queriedSet = new Set(run.queried);
      const reveal = Math.min(run.queried.length, Math.floor((clock / 5) * run.queried.length) + 1);

      context.strokeStyle = palette.steel;
      context.setLineDash([5, 4]);
      context.beginPath();
      for (let i = 0; i <= 40; i += 1) {
        const x = -2.3 + (4.6 * i) / 40;
        if (i === 0) context.moveTo(px(x), py(boundaryY(x)));
        else context.lineTo(px(x), py(boundaryY(x)));
      }
      context.stroke();
      context.setLineDash([]);

      for (const p of run.pool) {
        if (queriedSet.has(p)) continue;
        context.globalAlpha = p.outlier ? 0.55 : 0.3;
        context.fillStyle = p.outlier ? palette.rose : (p.label ? palette.sky : palette.mint);
        context.beginPath();
        context.arc(px(p.x), py(p.y), p.outlier ? 2.4 : 1.8, 0, 2 * Math.PI);
        context.fill();
      }
      run.queried.slice(0, reveal).forEach((p, i) => {
        context.globalAlpha = 0.95;
        context.fillStyle = palette.gold;
        context.beginPath();
        context.arc(px(p.x), py(p.y), i === reveal - 1 ? 5 : 3.4, 0, 2 * Math.PI);
        context.fill();
      });
      context.globalAlpha = 1;
      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.fillText('Uncertainty spends labels where the boundary is, or where the outliers are', 14, 20);
      context.fillStyle = palette.steel;
      context.fillText(
        'gold points are queried labels in order, from the lesson pool model; dashed is the planted boundary',
        14, height - 12,
      );
    },
    readouts: () => [
      {
        label: 'Labels to 95% test accuracy',
        value: run.labelsTo(0.95) === null ? 'not by 80' : `${run.labelsTo(0.95)} labels`,
      },
      {
        label: 'Test accuracy at 80 labels',
        value: `${(run.final * 100).toFixed(1)}%`,
      },
      {
        label: 'Queries spent on outliers',
        value: `${(run.outlierShareQueried * 100).toFixed(0)}%`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
