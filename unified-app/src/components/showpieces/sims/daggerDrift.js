import {
  TOY, bcCounts, buildImitationLab, evaluatePolicy, rollout, createRandom, runDagger,
} from '../../../animations/imitation-learning/imitationModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's planted lane gridworld: expert centre lane, BC
// trajectory drifting off-support, and the DAgger learner after the
// chosen number of aggregation rounds, all on one paired uniform stream.
// Exact DP costs from the lesson model; trajectories are seeded samples
// of the planted error model, not a trained policy network.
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

const SECONDS = 6;
const LAB = buildImitationLab();

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const rounds = Math.round(Number(params.daggerRounds ?? TOY.daggerRounds));
    const history = runDagger({ rounds });
    const last = history[history.length - 1];
    const uniforms = [];
    const stream = createRandom(TOY.seed + 1);
    for (let t = 0; t < TOY.horizon; t += 1) uniforms.push(stream());
    let i = 0;
    const daggerPath = rollout(last.counts, TOY.horizon, () => uniforms[i++]);
    state = {
      rounds,
      last,
      daggerPath,
      bcCost: evaluatePolicy(bcCounts()).cost,
    };
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.daggerRounds === params.daggerRounds) return;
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
      const progress = Math.min(1, Math.max(0, (clock - 0.3) / (SECONDS - 1)));
      const shown = Math.max(2, Math.ceil(progress * TOY.horizon));
      const left = width * 0.07;
      const right = width * 0.93;
      const midY = height * 0.52;
      const laneH = height * 0.055;
      const x = (t) => left + (t / (TOY.horizon - 1)) * (right - left);
      const y = (d) => midY - d * laneH;

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `Lane offset over ${TOY.horizon} steps: expert centre, BC drifts, DAgger after ${state.rounds} rounds recovers`,
        left,
        26,
      );

      for (let d = -TOY.halfWidth; d <= TOY.halfWidth; d += 1) {
        context.strokeStyle = d === 0 ? palette.paper : palette.steel;
        context.globalAlpha = d === 0 ? 0.8 : 0.25;
        context.lineWidth = d === 0 ? 1.6 : 0.7;
        context.beginPath();
        context.moveTo(left, y(d));
        context.lineTo(right, y(d));
        context.stroke();
      }
      context.globalAlpha = 1;

      const trace = (path, colour, widthPx) => {
        context.strokeStyle = colour;
        context.lineWidth = widthPx;
        context.beginPath();
        path.slice(0, shown).forEach((d, t) => {
          if (t === 0) context.moveTo(x(t), y(d));
          else context.lineTo(x(t), y(d));
        });
        context.stroke();
        const head = path[shown - 1];
        context.fillStyle = colour;
        context.beginPath();
        context.arc(x(shown - 1), y(head), 4, 0, Math.PI * 2);
        context.fill();
      };
      trace(LAB.expertPath, palette.paper, 2);
      trace(LAB.bcPath, palette.rose, 2.4);
      trace(state.daggerPath, palette.mint, 2.4);

      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      const lines = [
        `Exact expected cost at T = ${TOY.horizon}: BC ${state.bcCost.toFixed(2)} vs DAgger ${state.last.cost.toFixed(2)} after ${state.last.queries.toLocaleString()} expert queries`,
        `BC + same labels as demonstrations: ${state.last.bcExtraCost.toFixed(2)} -- coverage, not volume`,
        `Off-support time: BC ${(LAB.dagger[0].offSupport * 100).toFixed(1)}% vs DAgger ${(state.last.offSupport * 100).toFixed(1)}%`,
        'Planted error model, exact DP costs, seeded paired trajectories; not a trained network.',
      ];
      lines.forEach((line, index) => {
        context.fillText(line, left, height - 62 + index * 17);
      });
    },
    readouts: () => [
      {
        label: 'Exact expected cost, BC vs DAgger (T = 50)',
        value: `BC ${state.bcCost.toFixed(2)} vs DAgger ${state.last.cost.toFixed(2)} after ${state.rounds} rounds (${state.last.queries.toLocaleString()} expert queries)`,
      },
      {
        label: 'Paired control: BC with the same labels as demonstrations',
        value: `${state.last.bcExtraCost.toFixed(2)} -- the gain is labelling learner-visited states, not label volume`,
      },
      {
        label: 'Off-support time (covariate shift)',
        value: `BC ${(LAB.dagger[0].offSupport * 100).toFixed(1)}% vs DAgger ${(state.last.offSupport * 100).toFixed(1)}% of steps outside the demo support`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
