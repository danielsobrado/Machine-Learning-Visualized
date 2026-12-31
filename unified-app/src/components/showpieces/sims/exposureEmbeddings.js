import {
  PLANTED, evaluateModel, generateWorld, trainLogisticMF,
} from '../../../animations/recommender-training/recommenderTrainingModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Trained item embeddings (first two of three dimensions) from the lesson
// model on the planted world, gold for the most popular quarter of items.
// Switching the negative definition retrains from the same seed and init:
// unobserved-as-negative inflates popular items, exposed-only negatives
// do not. Points reveal from the centre; final positions are the trained
// embeddings, the straight-line reveal is not the SGD path.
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
  let world = null;
  let model = null;
  let evaluation = null;
  let popularSet = null;

  const rebuild = () => {
    const exposureAlpha = Number(params.exposureAlpha ?? PLANTED.exposureAlpha);
    const negatives = params.negatives ?? 'unobserved';
    world = generateWorld({ exposureAlpha });
    model = trainLogisticMF(world, { negatives });
    evaluation = evaluateModel(model, world);
    popularSet = new Set(
      world.popularity.map((z, i) => [z, i]).sort((a, b) => b[0] - a[0])
        .slice(0, world.items / 4).map(([, i]) => i),
    );
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.negatives === params.negatives
        && next.exposureAlpha === params.exposureAlpha) return;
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
      const ease = 1 - (1 - progress) ** 3;
      const cx = width * 0.5;
      const cy = height * 0.52;
      const extent = Math.max(
        ...model.itemFactors.map((f) => Math.max(Math.abs(f[0]), Math.abs(f[1]))),
        ...model.userFactors.map((f) => Math.max(Math.abs(f[0]), Math.abs(f[1]))),
        0.5,
      );
      const scale = (Math.min(width, height) * 0.4) / extent;
      const px = (v) => cx + v * scale * ease;
      const py = (v) => cy - v * scale * ease;

      context.strokeStyle = palette.steel;
      context.globalAlpha = 0.3;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(cx, height * 0.1);
      context.lineTo(cx, height * 0.9);
      context.moveTo(width * 0.08, cy);
      context.lineTo(width * 0.92, cy);
      context.stroke();
      context.globalAlpha = 1;

      // User factors, faint.
      context.fillStyle = palette.steel;
      model.userFactors.forEach((f) => {
        context.globalAlpha = 0.35;
        context.beginPath();
        context.arc(px(f[0]), py(f[1]), 2.2, 0, Math.PI * 2);
        context.fill();
      });
      context.globalAlpha = 1;
      // Item factors: gold popular quarter, sky the rest; radius by bias.
      model.itemFactors.forEach((f, i) => {
        const popular = popularSet.has(i);
        context.fillStyle = popular ? palette.gold : palette.sky ?? palette.mint;
        context.globalAlpha = popular ? 0.95 : 0.75;
        const radius = 3 + Math.max(0, model.itemBias[i]) * 1.6;
        context.beginPath();
        context.arc(px(f[0]), py(f[1]), radius, 0, Math.PI * 2);
        context.fill();
      });
      context.globalAlpha = 1;

      context.fillStyle = palette.paper;
      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'left';
      context.fillText('Trained item embeddings; gold = most popular quarter, size = item bias', 14, 20);
      context.fillStyle = palette.steel;
      context.fillText(
        'Popularity is planted independent of preference; only exposure carries it into the logs.',
        14, height - 14,
      );
    },
    readouts: () => [
      {
        label: 'NDCG@10 against planted preference',
        value: evaluation.ndcg.toFixed(3),
      },
      {
        label: 'Top-10 slots held by popular quarter',
        value: `${(evaluation.popularShare * 100).toFixed(0)}% (25% if popularity-blind)`,
      },
      {
        label: 'Score slope on planted popularity',
        value: `${evaluation.popularitySlope.toFixed(2)} (0 if exposure left no trace)`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
