import { demoSequence } from '../../../animations/in-context-learning/inContextLearningModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Posterior over 16 planted tasks as demonstrations accumulate, from the
// lesson model. Bars sharpen onto the true task (gold outline); raise
// the flipped-label share and the mass stalls or lands on a wrong task.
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
  let sequence = null;

  const rebuild = () => {
    sequence = demoSequence({ seed: 7, shots: 24, flipShare: params.flipPct / 100 });
  };
  rebuild();

  const frameAt = () => {
    const idx = Math.min(
      sequence.frames.length - 1,
      Math.floor((clock / 5) * sequence.frames.length),
    );
    return sequence.frames[idx];
  };

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.flipPct === params.flipPct) return;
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
      const frame = frameAt();
      const baseY = height - 52;
      const topY = 52;
      const barAreaW = width - 80;
      const barW = barAreaW / frame.posterior.length;

      frame.posterior.forEach((p, k) => {
        const x = 40 + k * barW;
        const h = Math.max(p * (baseY - topY), 2);
        context.globalAlpha = k === sequence.trueTask ? 1 : 0.75;
        context.fillStyle = k === sequence.trueTask ? palette.gold : palette.sky;
        context.fillRect(x + 2, baseY - h, barW - 4, h);
        if (k === sequence.trueTask) {
          context.globalAlpha = 1;
          context.strokeStyle = palette.paper;
          context.strokeRect(x + 2, baseY - h, barW - 4, h);
        }
      });
      context.globalAlpha = 1;
      context.strokeStyle = palette.steel;
      context.beginPath();
      context.moveTo(40, baseY);
      context.lineTo(width - 40, baseY);
      context.stroke();

      // Demonstration ticks accumulating under the axis.
      for (let i = 0; i < frame.n; i += 1) {
        context.fillStyle = palette.mint;
        context.beginPath();
        context.arc(44 + i * ((width - 88) / 23), baseY + 14, 3, 0, 2 * Math.PI);
        context.fill();
      }

      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.fillText('Demonstrations sharpen the task posterior; the weights never move', 14, 20);
      context.fillStyle = palette.steel;
      context.fillText(
        `gold bar is the planted true task ${sequence.trueTask}; ${frame.n} demonstrations shown, exact Bayes over 16 tasks (toy, not an LLM)`,
        14,
        height - 12,
      );
    },
    readouts: () => {
      const frame = frameAt();
      const final = sequence.frames[sequence.frames.length - 1];
      return [
        {
          label: 'Posterior on true task',
          value: `${frame.postTrue.toFixed(2)} after ${frame.n} demos`,
        },
        {
          label: 'Exact test MSE now',
          value: frame.mse.toFixed(3),
        },
        {
          label: 'MSE after all 24 demos (cost of flips)',
          value: final.mse.toFixed(3),
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
