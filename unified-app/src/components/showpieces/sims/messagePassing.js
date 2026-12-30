import { buildGnnLab } from '../../../animations/graph-neural-networks/gnnModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Exact linear message passing on a planted graph: pulses travel the edges
// while node colours (embedding evidence) converge layer by layer toward
// one shared colour — oversmoothing. Imports the lesson model so readouts
// cannot drift from the page.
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

const lerp = (a, b, t) => a + (b - a) * t;

function blendHex(row, palette) {
  const total = Math.max(row[0] + row[1], 1e-9);
  const t = Math.min(1, Math.max(0, row[1] / total));
  const from = hexToRgb(palette.sky);
  const to = hexToRgb(palette.rose);
  const rgb = from.map((v, i) => Math.round(255 * lerp(v, to[i], t)));
  return `rgb(${rgb.join(',')})`;
}

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let lab = null;

  const rebuild = () => {
    lab = buildGnnLab({
      dataset: params.dataset,
      method: params.method,
      residual: params.residual,
    });
  };
  rebuild();

  const layerAt = () => {
    const progress = Math.min(clock / config.seconds, 1);
    const at = progress * 16;
    const i = Math.min(Math.floor(at), 15);
    return { progress, i, t: Math.min(at - i, 1), depth: at };
  };

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.dataset === params.dataset
        && next.method === params.method
        && next.residual === params.residual) return;
      params = next;
      clock = 0;
      rebuild();
    },
    restart() { clock = 0; },
    finish() { clock = config.seconds; },
    update(seconds) { clock += seconds; return clock < config.seconds + 1.5; },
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
      const plotH = height - 70;
      const px = (x) => width / 2 + x * (width / 5.6);
      const py = (y) => 34 + plotH / 2 - y * (plotH / 2.9);
      const { progress, i, t, depth } = layerAt();
      const H = lab.layers[i].map((row, node) => row.map((v, d) => lerp(v, lab.layers[i + 1][node][d], t)));
      const pos = lab.graph.positions;

      context.lineWidth = 1;
      for (const [u, v] of lab.graph.edges) {
        context.beginPath();
        context.moveTo(px(pos[u][0]), py(pos[u][1]));
        context.lineTo(px(pos[v][0]), py(pos[v][1]));
        context.strokeStyle = palette.steel;
        context.globalAlpha = 0.28;
        context.stroke();
      }
      context.globalAlpha = 1;

      // Message pulses: one per edge, travelling with the layer fraction.
      if (progress < 1) {
        lab.graph.edges.forEach(([u, v], e) => {
          const phase = (t + (e % 7) / 7) % 1;
          const x = lerp(px(pos[u][0]), px(pos[v][0]), phase);
          const y = lerp(py(pos[u][1]), py(pos[v][1]), phase);
          context.beginPath();
          context.arc(x, y, 2, 0, Math.PI * 2);
          context.fillStyle = palette.gold;
          context.globalAlpha = 0.75 * Math.sin(phase * Math.PI);
          context.fill();
        });
        context.globalAlpha = 1;
      }

      pos.forEach((p, node) => {
        context.beginPath();
        context.arc(px(p[0]), py(p[1]), 8, 0, Math.PI * 2);
        context.fillStyle = blendHex(H[node], palette);
        context.shadowColor = context.fillStyle;
        context.shadowBlur = 8;
        context.fill();
        context.shadowBlur = 0;
        context.strokeStyle = lab.graph.labels[node] === 0 ? palette.sky : palette.rose;
        context.lineWidth = 2;
        context.stroke();
      });

      // Energy trace along the bottom: only ever falls.
      const energies = lab.series.map((s) => Math.log10(Math.max(s.energy, 1e-6)));
      const lo = Math.min(...energies);
      const hi = Math.max(...energies);
      const base = height - 26;
      context.beginPath();
      energies.forEach((v, layer) => {
        const x = 44 + (layer / 16) * (width - 88);
        const y = base - ((v - lo) / Math.max(hi - lo, 1e-9)) * 34;
        if (layer === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.strokeStyle = palette.steel;
      context.globalAlpha = 0.45;
      context.lineWidth = 1.4;
      context.stroke();
      context.globalAlpha = 1;
      const upto = Math.max(1, Math.floor(progress * 16));
      context.beginPath();
      for (let layer = 0; layer <= upto; layer += 1) {
        const x = 44 + (layer / 16) * (width - 88);
        const y = base - ((energies[layer] - lo) / Math.max(hi - lo, 1e-9)) * 34;
        if (layer === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.strokeStyle = palette.gold;
      context.lineWidth = 2;
      context.stroke();

      const shown = lab.series[Math.round(depth)];
      context.font = `600 12px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(`layer ${depth.toFixed(1)} of 16 · accuracy ${(shown.accuracy * 100).toFixed(0)}% · energy ${shown.energy.toFixed(4)} · rank ${shown.rank.toFixed(2)}`, 14, 20);
      context.fillStyle = palette.steel;
      context.fillText('fill = embedding evidence · ring = planted label · gold trace = log Dirichlet energy', 14, height - 8);
    },
    readouts: () => [
      { label: 'Accuracy layer 2 → 16', value: `${(lab.series[2].accuracy * 100).toFixed(0)}% → ${(lab.series[16].accuracy * 100).toFixed(0)}%` },
      { label: 'Energy at layer 16', value: lab.series[16].energy.toFixed(4) },
      { label: 'Effective rank at 16', value: lab.series[16].rank.toFixed(2) },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
