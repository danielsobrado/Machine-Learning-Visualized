import {
  adapt, adaptWithRates, buildMetaLab, predict,
} from '../../../animations/meta-learning/metaLearningModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's real adaptation on its hero held-out sinusoid
// task: zero init, scalar-rate MAML and MAML with meta-learned
// per-coordinate inner rates, each morphing through its exact inner
// steps 0 to 5 on the same support points. Every readout is computed
// by the lesson model on the seeded held-out and shifted task sets.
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

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const lab = buildMetaLab();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const view = String(params.view ?? 'adaptation');
    const { hero, methods } = lab;
    const snapshots = (theta, rates) => [0, 1, 2, 3, 4, 5].map((steps) => (
      rates ? adaptWithRates(theta, hero.support, steps, rates) : adapt(theta, hero.support, steps)
    ));
    state = {
      view,
      hero,
      series: [
        { title: 'Zero init', color: palette.steel, thetas: snapshots(methods.zero.theta, null) },
        { title: 'MAML, scalar rate', color: palette.sky ?? '#7dd3fc', thetas: snapshots(methods.maml.theta, null) },
        { title: 'MAML + learned rates', color: palette.gold, thetas: snapshots(methods.mamlRates.theta, methods.mamlRates.rates) },
      ],
    };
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
      const stepFloat = progress * 5;
      const lo = Math.min(4, Math.floor(stepFloat));
      const frac = stepFloat - lo;
      const eased = frac * frac * (3 - 2 * frac);

      const px = (x) => width * 0.07 + ((x + 5) / 10) * width * 0.86;
      const py = (y) => height * 0.54 - y * height * 0.085;
      const drawCurve = (theta, color, lineWidth, alpha) => {
        context.globalAlpha = alpha;
        context.strokeStyle = color;
        context.lineWidth = lineWidth;
        context.beginPath();
        for (let i = 0; i <= 100; i += 1) {
          const x = -5 + i / 10;
          const y = predict(theta, x);
          if (i === 0) context.moveTo(px(x), py(y));
          else context.lineTo(px(x), py(y));
        }
        context.stroke();
        context.globalAlpha = 1;
      };

      // True task curve and support points.
      context.strokeStyle = palette.mint ?? '#5fd6a8';
      context.lineWidth = 2.5;
      context.beginPath();
      for (let i = 0; i <= 100; i += 1) {
        const x = -5 + i / 10;
        const y = state.hero.amplitude * Math.sin(x + state.hero.phase);
        if (i === 0) context.moveTo(px(x), py(y));
        else context.lineTo(px(x), py(y));
      }
      context.stroke();
      context.fillStyle = palette.paper;
      for (const point of state.hero.support) {
        context.beginPath();
        context.arc(px(point.x), py(point.y), 3.5, 0, 2 * Math.PI);
        context.fill();
      }

      state.series.forEach((series, index) => {
        const from = series.thetas[lo];
        const to = series.thetas[lo + 1];
        const theta = from.map((v, j) => v + (to[j] - v) * eased);
        drawCurve(series.thetas[0], series.color, 1.2, 0.35);
        drawCurve(theta, series.color, 2.4, 0.95);
        context.fillStyle = series.color;
        context.font = `600 12px ${fontFamily}`;
        context.textAlign = 'left';
        context.fillText(series.title, width * 0.07, height * 0.16 + index * 18);
      });

      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.font = `600 13px ${fontFamily}`;
      context.fillText(
        state.view === 'shift'
          ? 'Same methods, shifted task family: the init is a liability, the rates still transfer'
          : 'One support set, three ways of moving: learned rates jump, scalar rates crawl',
        width * 0.04, 24,
      );
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        `Hero held-out task (mint) with support dots; faint curve is each init, bright curve after ${Math.min(5, Math.round(stepFloat))} inner steps.`,
        width * 0.04, height - 12,
      );
    },
    readouts: () => {
      const f3 = (v) => v.toFixed(3);
      const { methods, proto, leakage } = lab;
      if (state.view === 'shift') {
        return [
          {
            label: 'Shifted tasks, true MSE at 0 steps (negative transfer)',
            value: `zero ${f3(methods.zero.shifted[0].trueMse)} · MAML ${f3(methods.maml.shifted[0].trueMse)} · learned rates ${f3(methods.mamlRates.shifted[0].trueMse)}`,
          },
          {
            label: 'Shifted tasks, true MSE after 5 steps',
            value: `zero ${f3(methods.zero.shifted[5].trueMse)} · MAML ${f3(methods.maml.shifted[5].trueMse)} · learned rates ${f3(methods.mamlRates.shifted[5].trueMse)}`,
          },
          {
            label: 'Prototype accuracy, shifted clusters (5-shot)',
            value: `identity metric ${f3(proto.shifted.proto)} · learned metric ${f3(proto.shifted.learned)}`,
          },
        ];
      }
      return [
        {
          label: 'Held-out true MSE after 1 / 5 inner steps',
          value: `zero ${f3(methods.zero.heldOut[1].trueMse)}/${f3(methods.zero.heldOut[5].trueMse)} · MAML ${f3(methods.maml.heldOut[1].trueMse)}/${f3(methods.maml.heldOut[5].trueMse)} · learned rates ${f3(methods.mamlRates.heldOut[1].trueMse)}/${f3(methods.mamlRates.heldOut[5].trueMse)}`,
        },
        {
          label: 'Scalar-rate methods after 5 steps (pooled / MAML / FOMAML / Reptile)',
          value: `${f3(methods.pooled.heldOut[5].trueMse)} / ${f3(methods.maml.heldOut[5].trueMse)} / ${f3(methods.fomaml.heldOut[5].trueMse)} / ${f3(methods.reptile.heldOut[5].trueMse)}`,
        },
        {
          label: 'Leakage inflation (reported query MSE, honest vs leaked)',
          value: `${f3(leakage.honestQuery)} vs ${f3(leakage.leakedQuery)}; 1-shot prototypes ${f3(proto[1].proto)} vs leaked ${f3(proto[1].leaked)}`,
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
