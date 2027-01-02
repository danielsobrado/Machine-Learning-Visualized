import {
  countingFacts,
} from '../../../animations/combinatorics/combinatoricsModel.js';
import { createRandom } from '../../terrain/terrainModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Counting tree for ordered selections, from the lesson model. Each
// level multiplies the leaf count by the choices remaining (n, n-1,
// ...); gold leaves are ordered selections P(n, k), and grouping them
// by their underlying set divides by exactly k! to give C(n, k). The
// drawn tree is truncated for legibility (at most 7 children per node,
// 4 levels) and says so; every readout is the exact BigInt count from
// the model, and seeded mint dots travelling the branches are
// decoration only.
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
const DOTS = 70;
const MAX_CHILDREN = 7;
const MAX_LEVELS = 4;

function buildState(params, seed) {
  const facts = countingFacts({
    n: params.n, k: Math.min(params.k, params.n), people: params.people,
  });
  const random = createRandom(seed);
  const dots = Array.from({ length: DOTS }, () => [random(), random()]);
  return { facts, dots };
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const seed = config?.seed ?? 41;
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = buildState(params, seed);

  const progress = () => Math.min(1, Math.max(0, clock / SECONDS));
  const fmtBig = (v) => v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.n === params.n && next.k === params.k && next.people === params.people) return;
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

      const left = width * 0.07;
      const right = width * 0.93;
      const top = height * 0.18;
      const bottom = height * 0.78;
      const levels = Math.min(params.k, MAX_LEVELS);
      const t = progress();

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `Ordered selections: each level multiplies by the choices left (n = ${params.n}, k = ${params.k})`,
        left, 26,
      );

      // Truncated tree: node positions per level, revealed level by level.
      let parents = [{ x: (left + right) / 2, y: top }];
      const allNodes = [parents];
      for (let level = 0; level < levels; level += 1) {
        const choices = params.n - level;
        const children = Math.min(choices, MAX_CHILDREN);
        const y = top + ((level + 1) / levels) * (bottom - top);
        const nodes = [];
        const total = parents.length * children;
        parents.forEach((parent, pi) => {
          for (let c = 0; c < children; c += 1) {
            const index = pi * children + c;
            const x = total === 1
              ? (left + right) / 2
              : left + (index / (total - 1)) * (right - left);
            nodes.push({ x, y, parent });
          }
        });
        allNodes.push(nodes);
        parents = nodes;
        if (parents.length > 400) break;
      }

      const reveal = t * (allNodes.length - 1);
      for (let level = 1; level < allNodes.length; level += 1) {
        const alpha = Math.min(1, Math.max(0, reveal - (level - 1)));
        if (alpha <= 0) continue;
        context.globalAlpha = 0.25 + 0.55 * alpha;
        context.strokeStyle = level === allNodes.length - 1 ? palette.gold : palette.sky;
        context.lineWidth = 1;
        context.beginPath();
        for (const node of allNodes[level]) {
          context.moveTo(node.parent.x, node.parent.y);
          context.lineTo(node.x, node.y);
        }
        context.stroke();
        context.globalAlpha = 1;
        context.fillStyle = level === allNodes.length - 1 ? palette.gold : palette.mint;
        for (const node of allNodes[level]) {
          context.beginPath();
          context.arc(node.x, node.y, level === allNodes.length - 1 ? 2.4 : 2, 0, 2 * Math.PI);
          context.fill();
        }
        context.font = `11.5px ${fontFamily}`;
        context.fillStyle = palette.steel;
        const choices = params.n - (level - 1);
        context.fillText(
          `x ${choices} choices${choices > MAX_CHILDREN ? ` (${MAX_CHILDREN} drawn)` : ''}`,
          right - 150, allNodes[level][0].y - 6,
        );
      }
      context.fillStyle = palette.paper;
      context.beginPath();
      context.arc(allNodes[0][0].x, allNodes[0][0].y, 3.5, 0, 2 * Math.PI);
      context.fill();

      // Seeded dots drifting down the plate (decoration, paired by seed).
      context.fillStyle = palette.mint;
      const shown = Math.floor(t * DOTS);
      for (let i = 0; i < shown; i += 1) {
        const [u, v] = state.dots[i];
        context.globalAlpha = 0.5;
        context.beginPath();
        context.arc(left + u * (right - left), top + ((v + t * 0.35) % 1) * (bottom - top), 1.6, 0, 2 * Math.PI);
        context.fill();
      }
      context.globalAlpha = 1;

      context.font = `11.5px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        `Leaves P(${params.n}, ${params.k}) = ${fmtBig(state.facts.ordered)} ordered; grouping by set divides by ${params.k}! = ${fmtBig(state.facts.orderFactor)} to C = ${fmtBig(state.facts.unordered)}`,
        left, height - 26,
      );
    },
    readouts: () => [
      {
        label: 'Order costs exactly k!',
        value: `P(${params.n}, ${params.k}) = ${fmtBig(state.facts.ordered)} ordered selections against C(${params.n}, ${params.k}) = ${fmtBig(state.facts.unordered)} sets; ratio exactly ${params.k}! = ${fmtBig(state.facts.orderFactor)}`,
      },
      {
        label: 'Pairs collide sooner than intuition',
        value: `${params.people} people make ${state.facts.birthday.pairs} pairs; exact collision probability ${state.facts.birthday.exact.toFixed(5)} against approximation ${state.facts.birthday.approx.toFixed(5)} (underestimates by ${Math.abs(state.facts.birthday.approxError).toFixed(5)})`,
      },
      {
        label: 'Counting a class, priced by its log',
        value: `2^20 = 1,048,576 labelings of 20 features; uniform-convergence price n = 3,833 against 1,060 for one hypothesis at eps = 0.05, delta = 0.01, about 138.6 samples per feature`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
