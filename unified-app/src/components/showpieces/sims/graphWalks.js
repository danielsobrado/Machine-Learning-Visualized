import {
  N, algebraicConnectivity, bfs, components, mainEdges, walkCounts,
} from '../../../animations/graph-theory-basics/graphModel.js';
import { createRandom } from '../../terrain/terrainModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Exact planted graph from the lesson model: two triangles joined by a
// bridge. Node size and labels are row 0 of A^k -- walks of length k
// from vertex 0, revisits allowed -- and lambda2 of the Laplacian is
// read from the same model. Removing the bridge disconnects the graph:
// far walks drop to zero and lambda2 hits exactly 0. Mint dots are
// seeded points along edges, paired across control changes; decoration
// only, they feed no readout.
const FIELD_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float vignette = exp(-length(uv - 0.5) * 1.4);
  vec3 color = uNight * (0.85 + 0.5 * vignette);
  outColor = vec4(color, 1.0);
}`;

const SECONDS = 7;
const DOTS = 120;
const POS = [[0.24, 0.30], [0.14, 0.66], [0.34, 0.66], [0.66, 0.66], [0.86, 0.66], [0.76, 0.30]];

function buildState(params, seed) {
  const edges = mainEdges(params.bridge);
  const walks = walkCounts(N, edges, params.k)[0];
  const spec = algebraicConnectivity(N, edges);
  const hops = bfs(N, edges, 0).dist;
  const random = createRandom(seed);
  const dots = [];
  for (let i = 0; i < DOTS; i += 1) {
    const [u, v] = edges[Math.floor(random() * edges.length)];
    dots.push([u, v, random()]);
  }
  return { edges, walks, spec, hops, dots, groups: components(N, edges).length };
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const seed = config?.seed ?? 23;
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = buildState(params, seed);

  const progress = () => Math.min(1, Math.max(0, clock / SECONDS));

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.k === params.k && next.bridge === params.bridge) return;
      params = next;
      clock = 0;
      state = buildState(params, seed);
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

      const xOf = (i) => POS[i][0] * width;
      const yOf = (i) => POS[i][1] * height;
      const t = progress();
      const ease = 1 - Math.exp(-3 * t);

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        params.bridge
          ? `Walks of length ${params.k} from vertex 0: row 0 of A^${params.k}, revisits allowed`
          : `Bridge removed: no walk reaches the far triangle, lambda2 = 0`,
        width * 0.06, 26,
      );

      // Edges, bridge in gold when present.
      for (const [u, v] of state.edges) {
        const isBridge = u === 2 && v === 3;
        context.strokeStyle = isBridge ? palette.gold : palette.sky;
        context.lineWidth = isBridge ? 3 : 1.6;
        context.beginPath();
        context.moveTo(xOf(u), yOf(u));
        context.lineTo(xOf(v), yOf(v));
        context.stroke();
      }
      if (!params.bridge) {
        context.strokeStyle = palette.rose;
        context.lineWidth = 1.6;
        context.setLineDash([5, 5]);
        context.beginPath();
        context.moveTo(xOf(2), yOf(2));
        context.lineTo(xOf(3), yOf(3));
        context.stroke();
        context.setLineDash([]);
      }

      // Seeded dots drifting along edges (decoration, paired by seed).
      context.fillStyle = palette.mint;
      const shown = Math.floor(t * DOTS);
      for (let i = 0; i < shown; i += 1) {
        const [u, v, f] = state.dots[i];
        const g = (f + t * 0.35) % 1;
        context.beginPath();
        context.arc(xOf(u) + (xOf(v) - xOf(u)) * g, yOf(u) + (yOf(v) - yOf(u)) * g, 1.8, 0, 2 * Math.PI);
        context.fill();
      }

      // Nodes sized by exact walk count.
      for (let i = 0; i < N; i += 1) {
        const r = 13 + Math.min(16, state.walks[i] * 2.2) * ease;
        context.fillStyle = i === 0 ? palette.gold : palette.paper;
        context.beginPath();
        context.arc(xOf(i), yOf(i), r, 0, 2 * Math.PI);
        context.fill();
        context.fillStyle = palette.night;
        context.font = `600 12px ${fontFamily}`;
        context.textAlign = 'center';
        context.fillText(`${i}`, xOf(i), yOf(i) + 4);
        context.fillStyle = palette.steel;
        context.font = `12px ${fontFamily}`;
        context.fillText(
          `walks ${state.walks[i]}, hops ${state.hops[i] === Infinity ? 'none' : state.hops[i]}`,
          xOf(i), yOf(i) + r + 16,
        );
      }
      context.textAlign = 'left';

      const lines = params.bridge
        ? [
          `lambda2 = ${state.spec.lambda2.toFixed(3)} > 0: one component, barely -- the bridge is the whole connection.`,
          'Walk counts grow with k while hop distances stay put: walks revisit, paths do not.',
        ]
        : [
          'Zero multiplicity of the Laplacian spectrum is 2: two components, counted exactly.',
          'Every vertex is even-degree here, yet no Euler trail covers both triangles.',
        ];
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      lines.forEach((line, i) => {
        context.fillText(line, width * 0.06, height - 38 + i * 17);
      });
    },
    readouts: () => [
      {
        label: 'Walks from vertex 0',
        value: `Row 0 of A^${params.k} = (${state.walks.join(', ')}); at shipped k = 3 with bridge that is (2, 3, 4, 1, 1, 1) and 82 walks in total`,
      },
      {
        label: 'Spectral connectivity',
        value: params.bridge
          ? `lambda2 = ${state.spec.lambda2.toFixed(3)}, zero multiplicity 1: connected through one bridge, conductance 1/7`
          : 'lambda2 = 0 exactly, zero multiplicity 2: two components, and no walk or trail crosses',
      },
      {
        label: 'Walks are not paths',
        value: 'Vertex 2 is one hop from 0 yet collects 4 walks of length 3; BFS hops stay (0, 1, 1, 2, 3, 3) however large k grows',
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
