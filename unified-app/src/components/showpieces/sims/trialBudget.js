import {
  BO_OPTIMUM, boSurface, runBO, runRandomBO,
} from '../../../animations/hyperparameter-search/hyperModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// GP-EI vs random search on the lesson 2-D surface, same seed and budget:
// teal BO trials appear one by one and cluster on the gold-ring optimum,
// rose random trials scatter. Bottom strip is the regret race (best true
// score so far vs trials spent). Switch the surrogate to misspecified
// (lengthscale 1.2, observation noise 0.3) and teal wanders while rose
// wins. Toy disclosure is in the caption.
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

const SECONDS = 6;

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let bo = null;
  let random = null;

  const rebuild = () => {
    const broken = params.surrogate === 'misspecified';
    bo = runBO({
      budget: params.trials,
      seed: 7001,
      noise: broken ? 0.3 : 0,
      lengthscale: broken ? 1.2 : 0.25,
    });
    random = runRandomBO({ budget: params.trials, seed: 7001 });
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.trials === params.trials && next.surrogate === params.surrogate) return;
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

      const plotW = width * 0.62;
      const plotH = height * 0.78;
      const top = height * 0.08;
      // Surface heat cells.
      const cells = 30;
      for (let i = 0; i < cells; i += 1) {
        for (let j = 0; j < cells; j += 1) {
          const v = Math.max(0, boSurface((i + 0.5) / cells, (j + 0.5) / cells) / BO_OPTIMUM.value);
          context.fillStyle = `rgba(90, 160, 230, ${(0.05 + 0.5 * v).toFixed(3)})`;
          context.fillRect(
            (i / cells) * plotW,
            top + plotH - ((j + 1) / cells) * plotH,
            plotW / cells + 1,
            plotH / cells + 1,
          );
        }
      }
      const px = (x) => x * plotW;
      const py = (y) => top + plotH - y * plotH;
      const shown = Math.max(1, Math.ceil((Math.min(clock, SECONDS) / SECONDS) * params.trials));

      random.points.slice(0, shown).forEach((p) => {
        context.globalAlpha = 0.8;
        context.fillStyle = palette.rose;
        context.beginPath();
        context.arc(px(p[0]), py(p[1]), 3.5, 0, Math.PI * 2);
        context.fill();
      });
      bo.points.slice(0, shown).forEach((p, i) => {
        context.globalAlpha = 1;
        context.fillStyle = palette.mint;
        context.beginPath();
        context.arc(px(p[0]), py(p[1]), i === shown - 1 ? 5.5 : 4, 0, Math.PI * 2);
        context.fill();
      });
      context.globalAlpha = 1;
      context.strokeStyle = palette.gold;
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(px(BO_OPTIMUM.at[0]), py(BO_OPTIMUM.at[1]), 9, 0, Math.PI * 2);
      context.stroke();

      // Regret race, right panel: log-ish scale capped at 0.6.
      const rx = width * 0.68;
      const rw = width * 0.29;
      const regretY = (r) => top + plotH - (Math.min(r, 0.6) / 0.6) * plotH;
      const raceX = (i) => rx + (i / Math.max(1, params.trials - 5)) * rw;
      const drawCurve = (curve, colour) => {
        context.strokeStyle = colour;
        context.lineWidth = 2;
        context.beginPath();
        curve.slice(0, Math.max(1, shown - 4)).forEach((r, i) => {
          if (i === 0) context.moveTo(raceX(i), regretY(r));
          else context.lineTo(raceX(i), regretY(r));
        });
        context.stroke();
      };
      context.strokeStyle = palette.steel;
      context.globalAlpha = 0.5;
      context.beginPath();
      context.moveTo(rx, top);
      context.lineTo(rx, top + plotH);
      context.lineTo(rx + rw, top + plotH);
      context.stroke();
      context.globalAlpha = 1;
      drawCurve(random.regretCurve, palette.rose);
      drawCurve(bo.regretCurve, palette.mint);

      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.font = `600 12px ${fontFamily}`;
      context.fillText(
        `Trial ${shown} of ${params.trials}: teal GP-EI, rose random, gold ring is ground truth`,
        14,
        20,
      );
      context.fillStyle = palette.steel;
      context.fillText('regret vs trials spent', rx, top - 6);
      context.fillText(
        params.surrogate === 'misspecified'
          ? 'misspecified surrogate: teal chases noise, rose wins the race.'
          : 'teal clusters on the peak; rose improves only by luck.',
        14,
        height - 12,
      );
    },
    readouts: () => [
      {
        label: 'GP-EI regret (ground truth priced)',
        value: `${bo.finalRegret.toFixed(3)} after ${params.trials} trials`,
      },
      {
        label: 'Random regret, same budget and start',
        value: random.finalRegret.toFixed(3),
      },
      {
        label: 'Cost',
        value: `${params.trials} trials each, optimum ${BO_OPTIMUM.value.toFixed(3)} known exactly`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
