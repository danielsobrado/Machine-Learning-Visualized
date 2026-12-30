import { buildGpLab, samplePosteriorFunctions } from '../../../animations/gaussian-processes/gpModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Exact GP posterior on a known function: 95% band, seeded posterior draws,
// truth dashed, observations pinned, EI curve along the bottom with the next
// evaluation marked. Imports the lesson model so readouts cannot drift.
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
  let seed = config.seed;
  let size = null;
  let clock = 0;
  let lab = null;
  let samples = null;

  const rebuild = () => {
    lab = buildGpLab({ kernel: params.kernel, lengthscale: params.lengthscale, noise: params.noise });
    samples = samplePosteriorFunctions({
      kernel: params.kernel, lengthscale: params.lengthscale, noise: params.noise,
      count: config.draws, seed,
    });
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.kernel === params.kernel && next.lengthscale === params.lengthscale && next.noise === params.noise) return;
      params = next;
      rebuild();
    },
    act() { seed += 1; rebuild(); },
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
      const pad = 44;
      const plotW = width - 2 * pad;
      const plotH = height - 92;
      const px = (x) => pad + x * plotW;
      const py = (y) => 36 + plotH / 2 - y * (plotH / 3.4);
      const trace = (grid, values) => {
        context.beginPath();
        grid.forEach((g, i) => {
          if (i === 0) context.moveTo(px(g), py(values[i]));
          else context.lineTo(px(g), py(values[i]));
        });
      };

      // 95% band.
      context.beginPath();
      lab.grid.forEach((g, i) => {
        const y = py(lab.mean[i] + 1.96 * lab.sd[i]);
        if (i === 0) context.moveTo(px(g), y);
        else context.lineTo(px(g), y);
      });
      for (let i = lab.grid.length - 1; i >= 0; i -= 1) {
        context.lineTo(px(lab.grid[i]), py(lab.mean[i] - 1.96 * lab.sd[i]));
      }
      context.closePath();
      context.fillStyle = palette.sky;
      context.globalAlpha = 0.2;
      context.fill();
      context.globalAlpha = 1;

      // Posterior draws fade in one by one.
      samples.draws.forEach((draw, d) => {
        const alpha = Math.max(0, Math.min(1, clock * 1.4 - d * 0.35));
        if (alpha <= 0) return;
        trace(samples.grid, draw);
        context.strokeStyle = palette.violet;
        context.globalAlpha = 0.5 * alpha;
        context.lineWidth = 1.2;
        context.stroke();
      });
      context.globalAlpha = 1;

      trace(lab.grid, lab.truth);
      context.strokeStyle = palette.rose;
      context.setLineDash([5, 4]);
      context.lineWidth = 1.6;
      context.stroke();
      context.setLineDash([]);

      trace(lab.grid, lab.mean);
      context.strokeStyle = palette.ice;
      context.lineWidth = 2.6;
      context.shadowColor = palette.sky;
      context.shadowBlur = 8;
      context.stroke();
      context.shadowBlur = 0;

      lab.xs.forEach((x, i) => {
        context.beginPath();
        context.arc(px(x), py(lab.ys[i]), 4.5, 0, Math.PI * 2);
        context.fillStyle = palette.gold;
        context.fill();
      });

      // EI curve along the bottom, next evaluation marked and pulsing.
      const eiMax = Math.max(...lab.ei, 1e-9);
      const base = height - 30;
      context.beginPath();
      lab.grid.forEach((g, i) => {
        const y = base - (lab.ei[i] / eiMax) * 44;
        if (i === 0) context.moveTo(px(g), y);
        else context.lineTo(px(g), y);
      });
      context.strokeStyle = palette.rose;
      context.lineWidth = 1.8;
      context.stroke();
      const pulse = 3 + 1.6 * Math.sin(clock * 4);
      context.beginPath();
      context.moveTo(px(lab.nextX), 30);
      context.lineTo(px(lab.nextX), base);
      context.strokeStyle = palette.rose;
      context.globalAlpha = 0.55;
      context.setLineDash([3, 3]);
      context.stroke();
      context.setLineDash([]);
      context.globalAlpha = 1;
      context.beginPath();
      context.arc(px(lab.nextX), base - 44, pulse, 0, Math.PI * 2);
      context.fillStyle = palette.rose;
      context.fill();

      context.font = `600 12px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(`ℓ ${params.lengthscale.toFixed(2)} · σn ${params.noise.toFixed(2)} · next x ${lab.nextX.toFixed(2)}`, 14, 20);
      context.fillStyle = palette.steel;
      context.fillText('band = 95% posterior · violet = sampled functions · dashed rose = truth · rose curve = EI', 14, height - 10);
    },
    readouts: () => [
      { label: 'RMSE vs truth', value: lab.rmse.toFixed(3) },
      { label: '95% coverage', value: `${(lab.coverage95 * 100).toFixed(0)}%` },
      { label: 'BO regret vs random', value: `${lab.bo.boRegret.toFixed(3)} vs ${lab.bo.randomRegret.toFixed(3)}` },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
