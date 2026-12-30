import { buildScalingLab, isoFlopCurve, optimalAllocation, COEFFICIENTS } from '../../../animations/scaling-laws/scalingModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// IsoFLOP valleys for several compute budgets, minima joined by the frontier.
// Imports the lesson model so readouts cannot drift from the page.
const FIELD_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float vignette = exp(-length(uv - 0.5) * 1.4);
  vec3 color = uNight * (0.85 + 0.5 * vignette);
  vec2 grid = abs(fract(uv * vec2(40.0, 24.0)) - 0.5);
  float line = 1.0 - smoothstep(0.46, 0.5, max(grid.x, grid.y));
  color += vec3(0.45, 0.65, 0.85) * line * 0.045;
  outColor = vec4(color, 1.0);
}`;

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let lab = null;
  let curves = null;

  const rebuild = () => {
    lab = buildScalingLab({ logC: params.logC, ratio: 10 ** params.logRatio, coeffSet: params.coeffSet });
    const coeff = COEFFICIENTS[params.coeffSet];
    curves = [20, 21.5, 23, 24.5].map((e) => ({
      logC: e,
      points: isoFlopCurve(10 ** e, coeff),
      optimal: optimalAllocation(10 ** e, coeff),
    }));
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.logC === params.logC && next.logRatio === params.logRatio && next.coeffSet === params.coeffSet) return;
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
      const pad = 48;
      const plotW = width - 2 * pad;
      const plotH = height - 96;
      const px = (r) => pad + ((Math.log10(r) + 0.3) / 3) * plotW;
      const py = (l) => 34 + (1 - (l - 1.8) / 0.9) * plotH;
      const reveal = Math.min(1, clock / 2.5);

      // IsoFLOP valleys, larger budgets lower.
      curves.forEach((curve, ci) => {
        context.beginPath();
        curve.points.forEach((p, i) => {
          const x = px(p.ratio);
          const y = py(Math.min(p.loss, 2.7));
          if (i === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        });
        context.strokeStyle = palette.sky;
        context.globalAlpha = 0.25 + 0.2 * ci;
        context.lineWidth = 1.6;
        context.stroke();
        context.globalAlpha = 1;
        context.font = `600 11px ${fontFamily}`;
        context.fillStyle = palette.steel;
        context.fillText(`1e${curve.logC}`, px(0.6), py(Math.min(curve.points[2].loss, 2.7)) - 4);
      });

      // Frontier of minima, drawn in gold as the clock reveals it.
      context.beginPath();
      curves.forEach((curve, i) => {
        const x = px(curve.optimal.ratio);
        const y = py(curve.optimal.loss);
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.strokeStyle = palette.gold;
      context.globalAlpha = reveal;
      context.lineWidth = 2.2;
      context.setLineDash([5, 4]);
      context.stroke();
      context.setLineDash([]);
      curves.forEach((curve) => {
        context.beginPath();
        context.arc(px(curve.optimal.ratio), py(curve.optimal.loss), 4.5, 0, Math.PI * 2);
        context.fillStyle = palette.gold;
        context.fill();
      });
      context.globalAlpha = 1;

      // Chosen allocation on the selected budget curve, pulsing.
      const pulse = 5 + 1.6 * Math.sin(clock * 4);
      context.beginPath();
      context.arc(px(lab.chosen.ratio), py(Math.min(lab.chosen.loss, 2.7)), pulse, 0, Math.PI * 2);
      context.fillStyle = palette.rose;
      context.shadowColor = palette.rose;
      context.shadowBlur = 10;
      context.fill();
      context.shadowBlur = 0;

      context.font = `600 12px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(`C = 1e${params.logC.toFixed(2)} · optimum ${lab.optimal.ratio.toFixed(0)} tok/param · chosen ${lab.chosen.ratio.toFixed(0)}`, 14, 20);
      context.fillStyle = palette.steel;
      context.fillText('curves = isoFLOP loss vs tokens/parameter · gold = frontier of minima · rose = your split', 14, height - 10);
    },
    readouts: () => [
      { label: 'Optimal split', value: `${lab.optimal.ratio.toFixed(0)} tok/param` },
      { label: 'Chosen penalty', value: `+${lab.chosenPenalty.toFixed(3)} loss` },
      { label: 'Kaplan penalty', value: `+${lab.kaplanPenalty.toFixed(3)} loss` },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
