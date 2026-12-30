import {
  makeDataset, runTsne, runUmap, trustworthiness,
} from '../../../animations/tsne-umap/tsneModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The real seeded embedding settling from its PCA initialisation to the
// final picture, coloured by planted label. Imports the lesson model so
// readouts cannot drift. UMAP-style uses exact all-pairs repulsion
// (disclosed in the caption), not negative sampling.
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
    const data = makeDataset(params.dataset, 7);
    const run = params.method === 'umap'
      ? runUmap({ points: data.points, perplexity: params.perplexity })
      : runTsne({ points: data.points, perplexity: params.perplexity });
    lab = { data, run, trust: trustworthiness(data.points, run.Y, 5) };
  };
  rebuild();

  const frameAt = (t) => {
    const snaps = lab.run.snapshots;
    const pos = Math.min(1, Math.max(0, t)) * (snaps.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(snaps.length - 1, lo + 1);
    const frac = pos - lo;
    return snaps[lo].Y.map((p, i) => [
      p[0] + (snaps[hi].Y[i][0] - p[0]) * frac,
      p[1] + (snaps[hi].Y[i][1] - p[1]) * frac,
    ]);
  };

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.perplexity === params.perplexity
        && next.method === params.method
        && next.dataset === params.dataset) return;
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
      const Y = frameAt(clock / 6);
      // Scale by the final frame so settling motion is honest, not renormalised.
      const finalY = lab.run.Y;
      const xs = finalY.map((p) => p[0]);
      const ys = finalY.map((p) => p[1]);
      const spanX = Math.max(...xs) - Math.min(...xs) || 1;
      const spanY = Math.max(...ys) - Math.min(...ys) || 1;
      const scale = Math.min((width - 70) / spanX, (height - 80) / spanY);
      const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
      const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
      const colours = [palette.sky, palette.rose, palette.mint, palette.gold];
      Y.forEach((p, i) => {
        context.beginPath();
        context.arc(
          width / 2 + (p[0] - cx) * scale,
          height / 2 - (p[1] - cy) * scale,
          3.2, 0, Math.PI * 2,
        );
        context.fillStyle = colours[lab.data.labels[i] % colours.length];
        context.globalAlpha = 0.8;
        context.fill();
      });
      context.globalAlpha = 1;
      context.font = `600 12px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText('seeded embedding settling from PCA init · colour is the planted label', 14, 20);
      context.fillStyle = palette.steel;
      context.fillText('neighbours are preserved; gaps, areas and densities are not', 14, height - 10);
    },
    readouts: () => [
      { label: 'Trustworthiness (k=5)', value: lab.trust.toFixed(3) },
      { label: params.method === 'umap' ? 'Cross-entropy' : 'KL(P‖Q)', value: lab.run.loss.toFixed(3) },
      { label: params.method === 'umap' ? 'n_neighbors' : 'Perplexity', value: String(params.perplexity) },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
