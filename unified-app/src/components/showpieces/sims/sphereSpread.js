import { trainContrastive } from '../../../animations/contrastive-learning/contrastiveModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Embeddings aligning and spreading during real InfoNCE training.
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

const CLASS_COLORS = ['gold', 'sky', 'rose', 'mint', 'violet', 'coral'];

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let lab = null;

  const rebuild = () => {
    lab = trainContrastive({
      tau: params.tau,
      batch: Math.round(params.batch),
      strength: params.strength,
      mode: params.mode,
    });
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.tau === params.tau && next.batch === params.batch
        && next.strength === params.strength && next.mode === params.mode) return;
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
      const cx = width / 2;
      const cy = height / 2 + 8;
      const radius = Math.min(width, height) / 2 - 52;
      context.beginPath();
      context.arc(cx, cy, radius, 0, Math.PI * 2);
      context.strokeStyle = palette.steel;
      context.globalAlpha = 0.5;
      context.setLineDash([4, 4]);
      context.stroke();
      context.setLineDash([]);
      context.globalAlpha = 1;

      // Interpolate between training snapshots (PCA-projected embeddings).
      const snaps = lab.snapshots;
      const progress = Math.min(1, clock / 6);
      const scaled = progress * (snaps.length - 1);
      const lo = Math.min(snaps.length - 2, Math.floor(scaled));
      const frac = scaled - lo;
      const ease = frac * frac * (3 - 2 * frac);
      const extent = Math.max(0.2, ...snaps.flatMap((s) => s.points.flatMap(([x, y]) => [Math.abs(x), Math.abs(y)])));
      const px = (x) => cx + (x / extent) * radius;
      const py = (y) => cy - (y / extent) * radius;
      snaps[lo].points.forEach(([x0, y0], i) => {
        const [x1, y1] = snaps[lo + 1].points[i];
        const x = x0 + (x1 - x0) * ease;
        const y = y0 + (y1 - y0) * ease;
        context.beginPath();
        context.arc(px(x), py(y), 3.4, 0, Math.PI * 2);
        context.fillStyle = palette[CLASS_COLORS[snaps[lo].labels[i]]] || palette.sky;
        context.shadowColor = context.fillStyle;
        context.shadowBlur = 7;
        context.fill();
      });
      context.shadowBlur = 0;

      const step = Math.round(snaps[lo].step + (snaps[lo + 1].step - snaps[lo].step) * ease);
      context.font = `600 12px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(`training step ${step} · colour = planted class (never shown)`, 14, 20);
      context.fillStyle = palette.steel;
      context.fillText('points = held-out embeddings, PCA to 2-D · same colours should gather, colours should spread apart', 14, height - 10);
    },
    readouts: () => [
      { label: 'Probe accuracy', value: `${(lab.probeAccuracy * 100).toFixed(0)}%` },
      { label: 'Loss vs floor', value: `${lab.loss.toFixed(2)} / ${lab.lossFloor.toFixed(2)}` },
      { label: 'Uniformity', value: lab.uniformity.toFixed(2) },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
