import {
  graphShapes, modeCost, transposeTrap,
} from '../../../animations/matrix-calculus/matrixCalculusModel.js';
import { createRandom } from '../../terrain/terrainModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Gradient flow through a small computation graph, shapes from the
// lesson model: x (n) -> h = W1 x -> a = tanh(h) -> y = W2 a (m)
// -> scalar loss. Gold pulse travels forward carrying activations,
// mint pulse returns carrying cotangents whose shapes mirror the
// forward shapes; dW shapes match W. Seeded dots are decoration along
// the forward path and feed no readout.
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

function buildState(params, seed) {
  const graph = graphShapes(params.inputs, params.hidden, params.outputs);
  const cost = modeCost(params.inputs, params.outputs);
  const trap = transposeTrap();
  const random = createRandom(seed);
  const dots = Array.from({ length: 48 }, () => random());
  return { graph, cost, trap, dots };
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const seed = config?.seed ?? 37;
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = buildState(params, seed);

  const progress = () => Math.min(1, Math.max(0, clock / SECONDS));

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.inputs === params.inputs && next.hidden === params.hidden
        && next.outputs === params.outputs) return;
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

      const { graph, dots } = state;
      const columns = [
        { label: 'x', dim: graph.inputs, color: palette.sky },
        { label: 'h = W1 x', dim: graph.hidden, color: palette.mint },
        { label: 'a = tanh(h)', dim: graph.hidden, color: palette.mint },
        { label: 'y = W2 a', dim: graph.outputs, color: palette.gold },
        { label: 'loss', dim: 1, color: palette.rose },
      ];
      const t = progress();
      // First half: forward pulse; second half: backward pulse.
      const forwardT = Math.min(1, t * 2);
      const backwardT = Math.max(0, t * 2 - 1);
      const left = width * 0.10;
      const right = width * 0.92;
      const midY = height * 0.52;
      const xOf = (i) => left + (i / (columns.length - 1)) * (right - left);

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText('Shapes forward, cotangents back: gradients match their variables', left, 26);
      context.font = `11.5px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        `Gold activations forward, mint cotangents back; dW1 ${graph.hidden}x${graph.inputs}, dW2 ${graph.outputs}x${graph.hidden}`,
        left, 44,
      );

      // Edges, lit as each pulse passes.
      for (let i = 0; i < columns.length - 1; i += 1) {
        const segForward = forwardT * (columns.length - 1) - i;
        const segBackward = backwardT * (columns.length - 1) - (columns.length - 2 - i);
        context.strokeStyle = segBackward > 0 ? palette.mint
          : segForward > 0 ? palette.gold : palette.steel;
        context.globalAlpha = segForward > 0 || segBackward > 0 ? 0.95 : 0.35;
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(xOf(i) + 24, midY);
        context.lineTo(xOf(i + 1) - 24, midY);
        context.stroke();
        context.globalAlpha = 1;
      }

      columns.forEach((col, i) => {
        const cx = xOf(i);
        const tileH = Math.min(height * 0.52, col.dim * 13);
        const top = midY - tileH / 2;
        const reached = forwardT * (columns.length - 1) >= i;
        const returned = backwardT * (columns.length - 1) >= columns.length - 1 - i;
        context.fillStyle = returned ? palette.mint : col.color;
        context.globalAlpha = reached ? 0.92 : 0.35;
        for (let k = 0; k < col.dim; k += 1) {
          const h = tileH / col.dim;
          context.fillRect(cx - 20, top + k * h, 40, Math.max(3, h - 2));
        }
        context.globalAlpha = 1;
        context.font = `12px ${fontFamily}`;
        context.fillStyle = palette.paper;
        context.textAlign = 'center';
        context.fillText(col.label, cx, height - 34);
        context.fillStyle = palette.steel;
        context.fillText(`dim ${col.dim}`, cx, top - 10);
      });

      // Seeded dots along the forward path (decoration, paired by seed).
      context.fillStyle = palette.gold;
      const shown = Math.floor(forwardT * dots.length);
      for (let i = 0; i < shown; i += 1) {
        const x = left + dots[i] * (right - left);
        context.globalAlpha = 0.5;
        context.beginPath();
        context.arc(x, midY - 34 - (i % 5) * 5, 1.6, 0, 2 * Math.PI);
        context.fill();
      }
      context.globalAlpha = 1;
      context.textAlign = 'left';
      context.font = `11.5px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        backwardT > 0
          ? 'Backward: one reverse pass gives every gradient of the scalar loss.'
          : 'Forward: activations carry shapes; tangents would need one pass per input.',
        left, height - 14,
      );
    },
    readouts: () => {
      const { graph, cost, trap } = state;
      return [
        {
          label: 'Shapes are the contract',
          value: `x dim ${graph.inputs}, hidden ${graph.hidden}, y dim ${graph.outputs}; W1 ${graph.hidden}x${graph.inputs} and dW1 ${graph.hidden}x${graph.inputs}, W2 ${graph.outputs}x${graph.hidden} and dW2 ${graph.outputs}x${graph.hidden}, ${graph.parameters} parameters`,
        },
        {
          label: 'Forward against reverse passes',
          value: `Full Jacobian ${graph.outputs}x${graph.inputs}: forward ${cost.forwardPasses} passes, reverse ${cost.reversePasses} passes, cheaper ${cost.cheaper}; scalar-loss gradient: reverse 1 pass against forward ${graph.inputs}`,
        },
        {
          label: 'The silent transpose trap',
          value: `Square 3x3 layer: transposed gradient x delta^T has the right shape and cosine ${trap.cosine} with the true delta x^T, difference norm ${trap.differenceNorm.toFixed(3)}; shape checks pass, the loss stalls`,
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
