import {
  ACTIONS, CLIFFS, OPTIMAL, START, runMcts,
} from '../../../animations/model-based-rl-mcts/planningModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The real UCT search tree from the lesson model, growing node by node in
// breadth order. Edge width is visit count, gold is the most-visited path
// from the root, rose marks branches that step onto a cliff cell (the
// phantom shortcut when the corrupted simulator is selected). Readouts
// price the chosen action exactly against the known optimum, so search in
// the wrong model visibly buys a worse action.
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
  let run = null;
  let layout = [];

  const rebuild = () => {
    run = runMcts({
      simulations: params.simulations,
      c: params.c,
      seed: 7,
      corrupt: params.simulator === 'corrupt',
    });
    // Layout: x by depth, y by leaf order (depth-first), parents centred
    // over their children. Only the first levels are drawn; deeper nodes
    // would be ink, and the visit counts live near the root anyway.
    const drawn = run.tree.filter((node) => node.depth <= 6);
    const children = new Map();
    drawn.forEach((node) => {
      if (node.parent >= 0) {
        if (!children.has(node.parent)) children.set(node.parent, []);
        children.get(node.parent).push(node.id);
      }
    });
    const yOf = new Map();
    let leaf = 0;
    const assign = (id) => {
      const kids = children.get(id) || [];
      if (kids.length === 0) { yOf.set(id, leaf); leaf += 1; return; }
      kids.forEach(assign);
      yOf.set(id, (yOf.get(kids[0]) + yOf.get(kids[kids.length - 1])) / 2);
    };
    assign(0);
    const maxDepth = Math.max(1, ...drawn.map((node) => node.depth));
    // Gold path: repeatedly follow the most-visited edge from the root.
    const gold = new Set([0]);
    let cursor = 0;
    for (;;) {
      const kids = (children.get(cursor) || [])
        .map((id) => drawn.find((node) => node.id === id))
        .filter(Boolean);
      if (kids.length === 0) break;
      const best = kids.reduce((a, b) => (b.edgeVisits > a.edgeVisits ? b : a));
      gold.add(best.id);
      cursor = best.id;
    }
    layout = drawn.map((node, order) => ({
      ...node,
      order,
      x: node.depth / maxDepth,
      y: leaf <= 1 ? 0.5 : yOf.get(node.id) / (leaf - 1),
      gold: gold.has(node.id),
      cliff: CLIFFS.includes(node.state),
    }));
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.simulations === params.simulations
        && next.c === params.c
        && next.simulator === params.simulator) return;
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
      const shown = Math.max(1, Math.floor((clock / 6) * layout.length));
      const px = (node) => 46 + node.x * (width - 110);
      const py = (node) => 44 + node.y * (height - 92);
      const byId = new Map(layout.map((node) => [node.id, node]));
      layout.slice(0, shown).forEach((node) => {
        if (node.parent < 0) return;
        const parent = byId.get(node.parent);
        if (!parent) return;
        context.beginPath();
        context.moveTo(px(parent), py(parent));
        context.lineTo(px(node), py(node));
        context.strokeStyle = node.cliff ? palette.rose : node.gold ? palette.gold : palette.sky;
        context.globalAlpha = node.gold || node.cliff ? 0.9 : 0.35;
        context.lineWidth = Math.min(5, 0.6 + Math.sqrt(node.edgeVisits) * 0.35);
        context.stroke();
      });
      layout.slice(0, shown).forEach((node) => {
        context.beginPath();
        context.arc(px(node), py(node), node.gold ? 3.6 : 2.2, 0, Math.PI * 2);
        context.fillStyle = node.cliff ? palette.rose : node.gold ? palette.gold : palette.ice;
        context.globalAlpha = 0.95;
        context.fill();
      });
      context.globalAlpha = 1;
      context.font = `600 12px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        params.simulator === 'corrupt'
          ? 'UCT in the corrupted model: rose is the phantom cliff shortcut'
          : 'UCT in the true simulator: gold is the most-visited path, rose steps on the cliff',
        14, 20,
      );
      context.fillStyle = palette.steel;
      context.fillText(
        `root visits ${run.rootStats.map((s) => `${ACTIONS[s.action]}:${s.visits}`).join(' ')} · edge width is visits · tabular toy, heuristic rollouts`,
        14, height - 10,
      );
    },
    readouts: () => [
      { label: 'Simulations', value: String(params.simulations) },
      {
        label: `Chosen ${ACTIONS[run.chosen]} true value`,
        value: run.chosenTrueQ.toFixed(3),
      },
      {
        label: `Optimal ${ACTIONS[OPTIMAL.policy[START]]} exact value`,
        value: OPTIMAL.V[START].toFixed(3),
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
