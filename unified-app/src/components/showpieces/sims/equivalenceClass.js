import {
  SCENARIOS, equivalenceClass, replicateStudy, runPc, scoreRun,
} from '../../../animations/causal-discovery/causalDiscoveryModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The CPDAG PC actually returns on the planted graph A -> B -> D <- C,
// run live from the lesson model (Fisher-z tests, sepsets, v-structure,
// Meek rules, seed 7). The v-structure at D compels B -> D and C -> D in
// mint; A-B stays gold and undirected because A <- B is Markov equivalent.
// Bars at right are exact over 200 seeded replicates at the chosen n:
// more data repairs the skeleton, never the missing arrow.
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
const POS = [[0.10, 0.38], [0.28, 0.38], [0.46, 0.68], [0.46, 0.38]];

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let result = null;
  let score = null;
  let members = [];
  let study = null;

  const rebuild = () => {
    const n = Number(params.n ?? 500);
    result = runPc(SCENARIOS.main, { n, alpha: 0.01, seed: 7 });
    score = scoreRun(SCENARIOS.main, result);
    members = equivalenceClass(result.skeleton, result.vStructures, 4);
    study = replicateStudy(SCENARIOS.main, { n, alpha: 0.01, replicates: 200 });
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.n === params.n) return;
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
      const progress = Math.min(1, Math.max(0, (clock - 0.4) / (SECONDS - 1)));
      const px = (i) => POS[i][0] * width;
      const py = (i) => POS[i][1] * height;

      const drawEdge = (i, j, directed, color, alpha) => {
        const x1 = px(i); const y1 = py(i); const x2 = px(j); const y2 = py(j);
        const dx = x2 - x1; const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        const ux = dx / len; const uy = dy / len;
        context.globalAlpha = alpha;
        context.strokeStyle = color;
        context.lineWidth = 2.6;
        if (!directed) context.setLineDash([7, 5]);
        context.beginPath();
        context.moveTo(x1 + ux * 22, y1 + uy * 22);
        context.lineTo(x2 - ux * 26, y2 - uy * 26);
        context.stroke();
        context.setLineDash([]);
        if (directed) {
          const ex = x2 - ux * 26; const ey = y2 - uy * 26;
          context.beginPath();
          context.moveTo(ex, ey);
          context.lineTo(ex - uy * 7 - ux * 13, ey + ux * 7 - uy * 13);
          context.moveTo(ex, ey);
          context.lineTo(ex + uy * 7 - ux * 13, ey - ux * 7 - uy * 13);
          context.stroke();
        }
        context.globalAlpha = 1;
      };

      // Skeleton first, then compelled arrows, then the undirected edge
      // pulses: the arrow data cannot give.
      const skeletonAlpha = Math.min(1, progress * 3);
      result.skeleton.forEach(([i, j]) => drawEdge(i, j, false, palette.steel, 0.35 * skeletonAlpha));
      const orientAlpha = Math.min(1, Math.max(0, (progress - 0.33) * 3));
      result.directed.forEach(([i, j]) => drawEdge(i, j, true, palette.mint, orientAlpha));
      const pulse = 0.65 + 0.35 * Math.sin(clock * 3);
      result.undirected.forEach(([i, j]) => drawEdge(i, j, false, palette.gold, orientAlpha * pulse));

      SCENARIOS.main.nodes.forEach((name, i) => {
        context.fillStyle = palette.night;
        context.strokeStyle = palette.paper;
        context.lineWidth = 1.6;
        context.beginPath();
        context.arc(px(i), py(i), 20, 0, Math.PI * 2);
        context.fill();
        context.stroke();
        context.fillStyle = palette.paper;
        context.font = `600 16px ${fontFamily}`;
        context.textAlign = 'center';
        context.fillText(name, px(i), py(i) + 6);
      });

      // Replicate bars: skeleton quality improves with n; the compelled
      // share is capped by equivalence.
      const bx = width * 0.62;
      const bw = width * 0.30;
      const bars = [
        ['skeleton precision', study.precision, palette.ice],
        ['skeleton recall', study.recall, palette.ice],
        ['exact skeleton rate', study.exactSkeletonRate, palette.sky],
        ['true edges compelled', study.orientationAccuracy, palette.gold],
      ];
      context.fillStyle = palette.paper;
      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'left';
      context.fillText(`200 seeded replicates, n=${study.n}, alpha=0.01`, bx, height * 0.16);
      bars.forEach(([label, value, color], k) => {
        const by = height * 0.24 + k * height * 0.15;
        context.fillStyle = palette.steel;
        context.fillText(label, bx, by);
        context.fillStyle = color;
        context.fillRect(bx, by + 6, value * bw * Math.min(1, progress * 1.5), 12);
        context.strokeStyle = palette.steel;
        context.lineWidth = 1;
        context.strokeRect(bx, by + 6, bw, 12);
        context.fillStyle = palette.paper;
        context.fillText(`${(value * 100).toFixed(0)}%`, bx + bw + 8, by + 16);
      });

      context.fillStyle = palette.paper;
      context.font = `600 12px ${fontFamily}`;
      context.fillText(
        'PC on A -> B -> D <- C: mint arrows are compelled, gold A-B is not',
        14, 20,
      );
      context.fillStyle = palette.steel;
      context.fillText(
        'A <- B implies the same independencies: no observational n orients it.',
        14, height - 14,
      );
    },
    readouts: () => [
      {
        label: 'Skeleton edges correct (seed 7 run)',
        value: `${score.tp}/3 true edges found, precision ${(score.precision * 100).toFixed(0)}%, recall ${(score.recall * 100).toFixed(0)}%`,
      },
      {
        label: 'Orientations compelled',
        value: `${score.compelledCorrect}/3 true arrows compelled, ${score.undirected} left undirected`,
      },
      {
        label: 'Markov equivalence class size',
        value: `${members.length} DAGs fit the same independencies`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
