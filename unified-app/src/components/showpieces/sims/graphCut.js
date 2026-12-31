import {
  adjustedRandIndex, makeDataset, spectralCluster,
} from '../../../animations/spectral-clustering/spectralModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Planted moons/rings coloured by ground truth morph into their spectral
// embedding (first two Laplacian eigenvectors, NJW row-normalised), where
// the two communities separate into arcs a centroid can split. Sigma is
// the dial: shipped 0.15 gives ARI 1.00, pushing it up merges the graph
// and the embedding collapses back toward the raw shape. Toy disclosure
// is in the caption.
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
  let run = null;
  let truth = null;
  let ari = 0;

  const rebuild = () => {
    const data = makeDataset(params.dataset, 7);
    truth = data.labels;
    run = spectralCluster(data.points, { k: 2, sigma: params.sigma });
    run.points = data.points;
    ari = adjustedRandIndex(truth, run.labels);
    const agree = run.labels.filter((v, i) => (v === 0) === (truth[i] === 0)).length;
    run.flip = agree < truth.length / 2;
  };
  rebuild();

  const bounds = (pts) => {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  };

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.sigma === params.sigma && next.dataset === params.dataset) return;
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

      const t = Math.min(1, Math.max(0, (clock - 0.8) / (SECONDS - 1.6)));
      const ease = t * t * (3 - 2 * t);
      const plotW = width * 0.66;
      const plotH = height * 0.8;
      const top = height * 0.1;
      const [ax0, ax1, ay0, ay1] = bounds(run.points);
      const emb = run.embedding.map((row) => [row[0], row[1]]);
      const [bx0, bx1, by0, by1] = bounds(emb);
      const place = (p, b) => [
        24 + ((p[0] - b[0]) / Math.max(1e-9, b[1] - b[0])) * (plotW - 48),
        top + (1 - (p[1] - b[2]) / Math.max(1e-9, b[3] - b[2])) * plotH,
      ];
      const colours = [palette.mint, palette.rose];
      run.points.forEach((p, i) => {
        const a = place(p, [ax0, ax1, ay0, ay1]);
        const b = place(emb[i], [bx0, bx1, by0, by1]);
        const x = a[0] + (b[0] - a[0]) * ease;
        const y = a[1] + (b[1] - a[1]) * ease;
        context.globalAlpha = 0.9;
        context.fillStyle = colours[truth[i] % 2];
        context.beginPath();
        context.arc(x, y, 3.2, 0, Math.PI * 2);
        context.fill();
        // Ring marks points the spectral labels put in the other group.
        if (ease > 0.9 && (((run.labels[i] === 0) !== run.flip) !== (truth[i] === 0)) && ari < 0.99) {
          context.globalAlpha = 0.8;
          context.strokeStyle = palette.gold;
          context.lineWidth = 1.4;
          context.beginPath();
          context.arc(x, y, 5.6, 0, Math.PI * 2);
          context.stroke();
        }
      });
      context.globalAlpha = 1;

      // Eigenvalue strip, right panel: first seven eigenvalues as bars.
      const rx = width * 0.72;
      const rw = width * 0.24;
      const values = run.values.slice(0, 7).map((v) => Math.max(0, v));
      const vmax = Math.max(...values, 0.01);
      context.fillStyle = palette.steel;
      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'left';
      context.fillText('smallest Laplacian eigenvalues', rx, top - 8);
      values.forEach((v, i) => {
        const y = top + i * (plotH / 8);
        context.fillStyle = i < 2 ? palette.gold : palette.sky;
        context.fillRect(rx, y, Math.max(2, (v / vmax) * rw), 10);
        context.fillStyle = palette.paper;
        context.fillText(v.toFixed(4), rx + Math.max(2, (v / vmax) * rw) + 6, y + 10);
      });

      context.fillStyle = palette.paper;
      context.font = `600 12px ${fontFamily}`;
      context.fillText(
        ease < 0.05
          ? `${params.dataset} coloured by planted truth: no centroid splits this`
          : ease > 0.95
            ? 'spectral embedding: communities separate, k-means can finish'
            : 'morphing into the Laplacian eigenvector embedding…',
        14,
        20,
      );
      context.fillStyle = palette.steel;
      context.fillText(
        params.sigma > 0.4
          ? 'sigma too large: graph merges, embedding collapses, ARI falls.'
          : 'raise sigma to merge the graph and watch the separation die.',
        14,
        height - 12,
      );
    },
    readouts: () => [
      {
        label: 'Spectral ARI vs planted truth',
        value: `${ari.toFixed(3)} at sigma ${params.sigma.toFixed(2)}`,
      },
      {
        label: 'Relative eigengap suggestion',
        value: `k = ${run.eigengap.suggestedK} (ratio ${run.eigengap.suggestedRatio.toFixed(1)}x)`,
      },
      {
        label: 'Graph components',
        value: `${run.components} (zero-eigenvalue multiplicity)`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
