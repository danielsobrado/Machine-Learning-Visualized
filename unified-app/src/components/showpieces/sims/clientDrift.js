import { makeClients, runFedAvg } from '../../../animations/federated-learning/federatedModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// FedAvg on the lesson model: each round the broadcast model (navy dot)
// splits into 20 client copies that drift toward their planted local
// optima (sky discs), then averaging snaps them back to one model. The
// gold ring is the exact global optimum. Raise heterogeneity or local
// epochs and the spokes lengthen while the snap-back point settles further
// from the ring; switch the Byzantine client on and the mean is dragged
// away outright. Toy disclosure is in the caption: 2-D quadratics.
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

const ROUNDS = 12;
const SECONDS = 6;

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let clients = null;
  let run = null;

  const rebuild = () => {
    clients = makeClients({ heterogeneity: params.heterogeneity });
    run = runFedAvg(clients, {
      epochs: params.epochs,
      rounds: ROUNDS,
      byzantineScale: params.byzantine === 'on' ? 15 : 0,
    });
  };
  rebuild();

  // Phase within the replay: round r occupies an equal slice; the first
  // 70% is local drift, the last 30% is the averaging snap-back.
  const frame = () => {
    const pos = Math.min(0.999, clock / SECONDS) * ROUNDS;
    const round = Math.floor(pos);
    const phase = pos - round;
    const entry = run.history[round];
    const prevW = round === 0 ? [-2.2, -1.6] : run.history[round - 1].w;
    return { round, phase, entry, prevW };
  };

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.heterogeneity === params.heterogeneity
        && next.epochs === params.epochs
        && next.byzantine === params.byzantine) return;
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
      const px = (x) => ((x + 3.2) / 6.4) * width;
      const py = (y) => height - ((y + 2.4) / 4.8) * height;
      const { round, phase, entry, prevW } = frame();
      const driftT = Math.min(1, phase / 0.7);
      const ease = 1 - (1 - driftT) ** 3;
      const snapT = phase <= 0.7 ? 0 : (phase - 0.7) / 0.3;

      // Client optima.
      clients.forEach((c) => {
        context.globalAlpha = 0.55;
        context.fillStyle = palette.sky;
        context.beginPath();
        context.arc(px(c.centre[0]), py(c.centre[1]), 3 + c.samples / 50, 0, Math.PI * 2);
        context.fill();
      });
      context.globalAlpha = 1;

      // Drifting client copies, then snap-back to the averaged model.
      entry.locals.forEach((l, j) => {
        const drifted = [
          prevW[0] + (l.w[0] - prevW[0]) * ease,
          prevW[1] + (l.w[1] - prevW[1]) * ease,
        ];
        const shown = [
          drifted[0] + (entry.w[0] - drifted[0]) * snapT,
          drifted[1] + (entry.w[1] - drifted[1]) * snapT,
        ];
        const isByzantine = params.byzantine === 'on' && j === 0;
        context.strokeStyle = isByzantine ? palette.rose : palette.steel;
        context.globalAlpha = isByzantine ? 0.95 : 0.45;
        context.beginPath();
        context.moveTo(px(prevW[0]), py(prevW[1]));
        context.lineTo(px(shown[0]), py(shown[1]));
        context.stroke();
        context.fillStyle = isByzantine ? palette.rose : palette.mint;
        context.beginPath();
        context.arc(px(shown[0]), py(shown[1]), isByzantine ? 5 : 3.5, 0, Math.PI * 2);
        context.fill();
      });
      context.globalAlpha = 1;

      // Exact optimum and current averaged model.
      context.strokeStyle = palette.gold;
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(px(run.optimum[0]), py(run.optimum[1]), 9, 0, Math.PI * 2);
      context.stroke();
      const modelW = snapT > 0 || phase > 0.7 ? entry.w : prevW;
      context.fillStyle = palette.paper;
      context.beginPath();
      context.arc(px(modelW[0]), py(modelW[1]), 5, 0, Math.PI * 2);
      context.fill();

      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.font = `600 12px ${fontFamily}`;
      context.fillText(
        `Round ${round + 1} of ${ROUNDS}: ${phase <= 0.7 ? 'clients drift to local optima' : 'averaging snaps them back'} · gold ring is exact w*`,
        14,
        20,
      );
      context.fillStyle = palette.steel;
      context.fillText(
        params.byzantine === 'on'
          ? 'rose spoke is the Byzantine client; the plain mean follows it away from w*.'
          : 'longer spokes mean more drift; watch where the snap-back point settles relative to the ring.',
        14,
        height - 12,
      );
    },
    readouts: () => [
      {
        label: 'Distance to exact optimum w*',
        value: `${run.finalDist.toFixed(3)} after ${ROUNDS} rounds`,
      },
      {
        label: 'Client drift, mean ‖wᵢ − w‖',
        value: run.drift.toFixed(2),
      },
      {
        label: 'Communication cost',
        value: `${ROUNDS} rounds × 20 clients, data moved 0`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
