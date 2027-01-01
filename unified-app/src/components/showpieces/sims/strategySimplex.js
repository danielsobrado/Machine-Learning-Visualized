import {
  RPS, RPS_ACTIONS, fictitiousPlay, regretMatching, strategyExploitability,
} from '../../../animations/multi-agent-games/gamesModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's exact self-play dynamics on the rock-paper-
// scissors strategy simplex. Gold is the time-average strategy
// spiralling into the uniform Nash centre; rose is the last iterate
// orbiting the corners. The method control switches between
// fictitious play (best response to empirical frequencies, seeded
// with one past rock) and regret matching (exact expected-regret
// updates from warm-start regrets), both imported from the lesson
// model so the plate cannot drift from the page. Playback time is
// log-scaled in steps so the early spiral is visible; positions are
// the model's exact strategies at those steps, not easing.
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
const STEPS = 10000;
const METHODS = {
  fictitious: {
    label: 'Fictitious play',
    run: () => fictitiousPlay({ steps: STEPS, traceEvery: 10 }),
  },
  regret: {
    label: 'Regret matching',
    run: () => regretMatching({ steps: STEPS, traceEvery: 10 }),
  },
};

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const cache = new Map();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const id = METHODS[params.method] ? params.method : 'regret';
    if (!cache.has(id)) cache.set(id, METHODS[id].run());
    state = { id, run: cache.get(id) };
  };
  rebuild();

  const currentIndex = () => {
    const progress = Math.min(1, Math.max(0, clock / SECONDS));
    const t = Math.exp(Math.log(1) + progress * Math.log(STEPS));
    const trace = state.run.trace;
    let index = trace.findIndex((d) => d.t >= t);
    if (index < 0) index = trace.length - 1;
    return index;
  };

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.method === params.method) return;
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
      const cx = width * 0.5;
      const top = height * 0.16;
      const base = height * 0.78;
      const half = Math.min(width * 0.34, (base - top) * 0.58);
      const corners = [[cx, top], [cx - half, base], [cx + half, base]];
      const point = (p) => [
        corners.reduce((sum, c, i) => sum + c[0] * p[i], 0),
        corners.reduce((sum, c, i) => sum + c[1] * p[i], 0),
      ];
      const trace = state.run.trace;
      const index = currentIndex();
      const shown = trace.slice(0, index + 1);
      const now = trace[index];

      context.strokeStyle = palette.steel;
      context.globalAlpha = 0.6;
      context.lineWidth = 1;
      context.beginPath();
      corners.forEach(([x, y], i) => {
        if (i === 0) context.moveTo(x, y); else context.lineTo(x, y);
      });
      context.closePath();
      context.stroke();
      context.globalAlpha = 1;

      const drawPath = (key, color, lineWidth, alpha) => {
        context.strokeStyle = color;
        context.globalAlpha = alpha;
        context.lineWidth = lineWidth;
        context.beginPath();
        shown.forEach((d, i) => {
          const [x, y] = point(d[key]);
          if (i === 0) context.moveTo(x, y); else context.lineTo(x, y);
        });
        context.stroke();
        context.globalAlpha = 1;
      };
      drawPath('last', palette.rose, 1.2, 0.5);
      drawPath('average', palette.gold, 2.2, 0.95);

      const dot = (p, color, r) => {
        const [x, y] = point(p);
        context.beginPath();
        context.arc(x, y, r, 0, Math.PI * 2);
        context.fillStyle = color;
        context.fill();
      };
      dot([1 / 3, 1 / 3, 1 / 3], palette.mint, 4);
      dot(now.last, palette.rose, 5);
      dot(now.average, palette.gold, 5);

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `${METHODS[state.id].label}: average strategy (gold) spirals to Nash, last iterate (rose) orbits`,
        width * 0.05, 26,
      );
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      RPS_ACTIONS.forEach((name, i) => {
        const [x, y] = corners[i];
        context.textAlign = i === 0 ? 'center' : (i === 1 ? 'right' : 'left');
        context.fillText(name, x + (i === 1 ? -6 : i === 2 ? 6 : 0), y + (i === 0 ? -8 : 16));
      });
      context.textAlign = 'left';
      const avgExpl = strategyExploitability(RPS, now.average);
      const lastExpl = strategyExploitability(RPS, now.last);
      const lines = [
        `Step ${now.t.toLocaleString()} of ${STEPS.toLocaleString()} (log-scaled playback): average exploitability ${avgExpl.toFixed(4)}, last-iterate exploitability ${lastExpl.toFixed(3)}.`,
        'Exact dynamics from the lesson model, no sampling: the average converges to the uniform Nash centre (mint), the iterate keeps cycling.',
        'Switch methods: fictitious play and regret matching spiral the same way, and both last iterates stay exploitable.',
      ];
      lines.forEach((line, i) => {
        context.fillText(line, width * 0.05, height - 48 + i * 17);
      });
    },
    readouts: () => {
      const { run } = state;
      const snap = run.snapshots[10000];
      return [
        {
          label: 'Average strategy exploitability (exact)',
          value: `${METHODS[state.id].label}: ${run.snapshots[100].averageExploitability.toFixed(3)} at 100 steps, ${run.snapshots[1000].averageExploitability.toFixed(3)} at 1,000, ${snap.averageExploitability.toFixed(4)} at 10,000 -- the average is the converged policy`,
        },
        {
          label: 'Last iterate exploitability (exact)',
          value: state.id === 'fictitious'
            ? 'Exactly 1 at every step: the last iterate is always a pure action, maximally exploitable while the average converges'
            : `Cycles between ${run.minLastExploitabilitySecondHalf.toFixed(2)} and ${run.maxLastExploitabilitySecondHalf.toFixed(2)} in the second half, visiting pure strategies at 1`,
        },
        {
          label: 'Why self-play win rate cannot grade this',
          value: 'Payoff of any strategy against itself is 0 by symmetry, pure rock included, while its exploitability is 1; grade against a best response instead',
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
