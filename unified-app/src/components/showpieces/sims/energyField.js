import {
  TOY, TRUE_LOGITS, buildEbmLab, createRandom, energyGrid, gaussian,
  langevinStep, modeFractions,
} from '../../../animations/energy-based-models/energyBasedModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's real energy field and real Langevin particles:
// 240 seeded chains started inside mode 0, run 200 unadjusted Langevin
// steps on the true three-mode energy. Views change only eps or the
// temperature, so the same seeded starts show trapping, melting and
// discretisation-driven mixing. Every readout is computed by the
// lesson model against its grid ground truth.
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
const VIEWS = {
  trapped: { eps: 0.05, temperature: 1 },
  heated: { eps: 0.05, temperature: 4 },
  largeStep: { eps: 0.4, temperature: 1 },
};

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const lab = buildEbmLab();
  const grid = energyGrid(TRUE_LOGITS, 65, 3.2);
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const view = VIEWS[params.view] ? String(params.view) : 'trapped';
    const { eps, temperature } = VIEWS[view];
    const random = createRandom(TOY.seed + 909);
    let points = Array.from({ length: 240 }, () => [
      TOY.centers[0][0] + TOY.sigma * gaussian(random),
      TOY.centers[0][1] + TOY.sigma * gaussian(random),
    ]);
    const snapshots = [points];
    for (let step = 1; step <= 200; step += 1) {
      points = points.map((p) => langevinStep(p, TRUE_LOGITS, eps, random, temperature));
      if (step % 10 === 0) snapshots.push(points);
    }
    state = { view, eps, temperature, snapshots, fractions: modeFractions(points) };
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.view === params.view) return;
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
      const progress = Math.min(1, Math.max(0, (clock - 0.4) / (SECONDS - 1.4)));
      const frameFloat = progress * (state.snapshots.length - 1);
      const lo = Math.min(state.snapshots.length - 2, Math.floor(frameFloat));
      const frac = frameFloat - lo;
      const eased = frac * frac * (3 - 2 * frac);

      const plotW = width * 0.62;
      const plotH = height * 0.78;
      const originX = width * 0.19;
      const originY = height * 0.1;
      const px = (x) => originX + ((x + 3.2) / 6.4) * plotW;
      const py = (y) => originY + (1 - (y + 3.2) / 6.4) * plotH;

      // Energy field: gold basins at the modes fading into night.
      const cellW = plotW / grid.points;
      const cellH = plotH / grid.points;
      for (let j = 0; j < grid.points; j += 1) {
        for (let i = 0; i < grid.points; i += 1) {
          const e = grid.values[j * grid.points + i];
          const t = Math.min(1, Math.max(0, (e - 1) / 7));
          const glow = Math.exp(-t * 3.2);
          const r = Math.round(6 + glow * 249);
          const g = Math.round(22 + glow * 174);
          const b = Math.round(42 + glow * 50);
          context.fillStyle = `rgb(${r},${g},${b})`;
          const x = -3.2 + (6.4 * i) / (grid.points - 1);
          const y = -3.2 + (6.4 * j) / (grid.points - 1);
          context.fillRect(px(x) - cellW / 2, py(y) - cellH / 2, cellW + 0.6, cellH + 0.6);
        }
      }

      // Mode centres.
      TOY.centers.forEach((c, k) => {
        context.strokeStyle = palette.paper;
        context.lineWidth = 1.6;
        context.beginPath();
        context.arc(px(c[0]), py(c[1]), 7, 0, 2 * Math.PI);
        context.stroke();
        context.fillStyle = palette.paper;
        context.font = `600 12px ${fontFamily}`;
        context.textAlign = 'left';
        context.fillText(`mode ${k} w=${TOY.trueWeights[k]}`, px(c[0]) + 11, py(c[1]) + 4);
      });

      // Langevin particles, interpolated between exact snapshots.
      const from = state.snapshots[lo];
      const to = state.snapshots[lo + 1];
      context.fillStyle = palette.rose ?? '#f0609e';
      for (let i = 0; i < from.length; i += 1) {
        const x = from[i][0] + (to[i][0] - from[i][0]) * eased;
        const y = from[i][1] + (to[i][1] - from[i][1]) * eased;
        context.beginPath();
        context.arc(
          px(Math.max(-3.2, Math.min(3.2, x))),
          py(Math.max(-3.2, Math.min(3.2, y))),
          2.4, 0, 2 * Math.PI,
        );
        context.fill();
      }

      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.font = `600 13px ${fontFamily}`;
      context.fillText(
        state.view === 'heated'
          ? 'Same chains at T=4: the barrier melts, but this samples exp(-E/4), not the model'
          : state.view === 'largeStep'
            ? 'Same chains at eps=0.4: mixing by discretisation error, stationary spread inflated'
            : '240 Langevin chains from mode 0 at eps=0.05, T=1: the barrier wins for 200 steps',
        width * 0.04, 24,
      );
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      const step = Math.round(progress * 200);
      context.fillText(
        `Gold is low energy on the true three-mode field; step ${step} of 200. True mode masses 0.450 / 0.350 / 0.200.`,
        width * 0.04, height - 12,
      );
    },
    readouts: () => {
      const f3 = (v) => v.toFixed(3);
      const w = (a) => a.map(f3).join(' / ');
      const { training, negativePhase, stationary } = lab;
      return [
        {
          label: `Mode fractions after 200 steps (eps ${state.eps}, T=${state.temperature}) vs grid truth`,
          value: `${w(state.fractions)} vs ${w(lab.truth.modeMass)}`,
        },
        {
          label: 'Trained weights: exact / CD-1 / trapped persistent chains (true 0.450 / 0.350 / 0.200)',
          value: `${w(training.exact.weights)} · ${w(training.cd1.weights)} · ${w(training.pcdTrapped5.weights)}`,
        },
        {
          label: 'Negative phase: exact vs trapped chains; stationary spread at eps 0.6 vs truth',
          value: `${w(negativePhase.exact)} vs ${w(negativePhase.trapped5)}; spread ${f3(stationary[3].meanDist2)} vs ${f3(lab.trueMeanDist2)}`,
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
