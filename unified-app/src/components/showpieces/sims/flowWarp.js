import {
  TOY, createRandom, flowForwardStates, flowMetrics, gaussian, trainFlow,
} from '../../../animations/normalizing-flows/flowModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's trained coupling flow warping a seeded base Gaussian
// cloud (and grid) into the two planted modes, layer by layer. Rose
// particles end in the bridge strip |x| < 0.5, where the target keeps only
// 0.70% of its mass: the topology tax a continuous invertible map pays.
// Depth is a choice control; each depth is the lesson's real trained flow
// (same seed and base draws), and interpolation between layer states is
// playback easing, not a model process.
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
const PARTICLES = 900;

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const depth = Number(params.depth ?? 2);
    const flow = trainFlow({ layers: depth, width: 8 });
    const random = createRandom(4242);
    const trajectories = Array.from({ length: PARTICLES }, () => (
      flowForwardStates(flow, [gaussian(random), gaussian(random)])
    ));
    const gridLines = [];
    for (let g = -2.4; g <= 2.401; g += 0.6) {
      for (const vertical of [true, false]) {
        const line = [];
        for (let t = -2.7; t <= 2.701; t += 0.18) {
          const states = flowForwardStates(flow, vertical ? [g, t] : [t, g]);
          line.push(states);
        }
        gridLines.push(line);
      }
    }
    state = { depth, flow, trajectories, gridLines, metrics: flowMetrics(flow) };
  };
  rebuild();

  const interpolate = (states, progress) => {
    const scaled = progress * (states.length - 1);
    const index = Math.min(states.length - 2, Math.floor(scaled));
    const frac = scaled - index;
    const eased = frac * frac * (3 - 2 * frac);
    return [
      states[index][0] + (states[index + 1][0] - states[index][0]) * eased,
      states[index][1] + (states[index + 1][1] - states[index][1]) * eased,
    ];
  };

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.depth === params.depth) return;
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
      const cx = width * 0.5;
      const cy = height * 0.46;
      const scaleX = width * 0.135;
      const scaleY = height * 0.17;
      const px = (x) => cx + Math.max(-3.3, Math.min(3.3, x)) * scaleX;
      const py = (y) => cy - Math.max(-2.2, Math.min(2.2, y)) * scaleY;

      // Bridge strip and planted modes.
      context.fillStyle = palette.rose;
      context.globalAlpha = 0.1;
      context.fillRect(px(-TOY.bridgeHalfWidth), py(2.2),
        px(TOY.bridgeHalfWidth) - px(-TOY.bridgeHalfWidth), py(-2.2) - py(2.2));
      context.globalAlpha = 1;
      context.strokeStyle = palette.gold;
      context.setLineDash([4, 3]);
      context.lineWidth = 1.4;
      for (const mx of [-TOY.modeX, TOY.modeX]) {
        context.beginPath();
        context.ellipse(px(mx), py(0), TOY.modeSd * scaleX, TOY.modeSd * scaleY, 0, 0, Math.PI * 2);
        context.stroke();
      }
      context.setLineDash([]);

      // Warping grid.
      context.strokeStyle = palette.steel;
      context.globalAlpha = 0.35;
      context.lineWidth = 0.7;
      for (const line of state.gridLines) {
        context.beginPath();
        line.forEach((states, i) => {
          const [x, y] = interpolate(states, progress);
          if (i === 0) context.moveTo(px(x), py(y));
          else context.lineTo(px(x), py(y));
        });
        context.stroke();
      }
      context.globalAlpha = 1;

      // Particles, coloured by where they end: rose is bridge mass.
      for (const states of state.trajectories) {
        const [x, y] = interpolate(states, progress);
        const finalX = states[states.length - 1][0];
        context.globalAlpha = 0.6;
        context.fillStyle = Math.abs(finalX) < TOY.bridgeHalfWidth
          ? palette.rose
          : (finalX < 0 ? palette.sky : palette.mint);
        context.beginPath();
        context.arc(px(x), py(y), 2, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `Depth ${state.depth} coupling flow: one Gaussian cloud warped into two modes`,
        width * 0.05, 26,
      );
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      const m = state.metrics;
      const lines = [
        `Layer ${Math.min(state.depth, Math.floor(progress * state.depth) + (progress > 0 ? 1 : 0))} of ${state.depth}: rose particles end in the bridge strip, gold ellipses are the planted modes.`,
        `Exact scores: KL ${m.kl.toFixed(4)} nats, bridge mass ${(m.bridge * 100).toFixed(2)}% against target ${(m.bridgeTarget * 100).toFixed(2)}%, centre density ${m.centreRatio.toFixed(1)}x target.`,
        state.depth < 8
          ? 'Raise depth and watch the rose bridge thin -- it never quite closes.'
          : 'Even at depth 8 the bridge stays above target: topology, not training.',
        'Real trained flow from the lesson model (seed 7, same base draws); motion between layers is playback easing.',
      ];
      lines.forEach((line, index) => {
        context.fillText(line, width * 0.05, height - 62 + index * 17);
      });
    },
    readouts: () => [
      {
        label: 'Bridge mass at the shipped depth',
        value: `depth ${state.depth}: ${(state.metrics.bridge * 100).toFixed(2)}% of mass in the bridge strip, target ${(state.metrics.bridgeTarget * 100).toFixed(2)}%; depth 8 thins it to 0.85%, never to target`,
      },
      {
        label: 'Exact likelihood beside sample quality',
        value: `KL ${state.metrics.kl.toFixed(4)} nats and centre density ${state.metrics.centreRatio.toFixed(1)}x target; ${(state.metrics.lowDensityShare * 100).toFixed(1)}% of samples land where target density is below 0.02`,
      },
      {
        label: 'Mode coverage',
        value: `left-mode sample share ${(state.metrics.leftShare * 100).toFixed(1)}% against a true 50%: forward-KL training covers both modes, unlike GAN collapse`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
