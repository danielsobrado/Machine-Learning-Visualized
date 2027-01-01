import {
  berryEsseenBound, cauchyPdf, createRandom, ksDistance, meanDistribution,
  moments, normalPdf,
} from '../../../animations/central-limit-theorem/cltModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Exact sampling distribution of the standardised mean (blue stems,
// convolved by the lesson model, no simulation) against the normal
// limit shape (gold), with seeded sample-mean dots raining in from
// the same exact law. Skewed laws keep a visible shoulder at n = 30;
// the Cauchy choice shows the failure mode: its mean law is the same
// Cauchy density at every n while the naive normal prediction
// (sigma = 1, shrinking as 1/sqrt(n), labelled as the wrong claim)
// collapses. Readouts are the model's exact KS distance and
// Berry-Esseen bound at the shipped controls.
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
const DOTS = 240;

function buildState(params, seed) {
  const random = createRandom(seed);
  if (params.dist === 'cauchy') {
    const dots = Array.from({ length: DOTS }, () => Math.tan(Math.PI * (random() - 0.5)));
    return { cauchy: true, dots, ks: null, be: null, skewMean: null };
  }
  const mom = moments(params.dist);
  const se = mom.sd / Math.sqrt(params.n);
  const atoms = meanDistribution(params.dist, params.n)
    .map((a) => ({ z: (a.mean - mom.mean) / se, prob: a.prob }));
  const cdf = [];
  let acc = 0;
  for (const atom of atoms) { acc += atom.prob; cdf.push(acc); }
  const dots = Array.from({ length: DOTS }, () => {
    const u = random();
    let i = cdf.findIndex((c) => u < c);
    if (i < 0) i = atoms.length - 1;
    return atoms[i].z;
  });
  return {
    cauchy: false,
    atoms,
    dots,
    ks: ksDistance(params.dist, params.n),
    be: berryEsseenBound(params.dist, params.n),
    skewMean: mom.skewness / Math.sqrt(params.n),
    maxProb: Math.max(...atoms.map((a) => a.prob)),
  };
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const seed = config?.seed ?? 11;
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = buildState(params, seed);

  const progress = () => Math.min(1, Math.max(0, clock / SECONDS));

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.dist === params.dist && next.n === params.n) return;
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

      const left = width * 0.08;
      const right = width * 0.95;
      const top = height * 0.18;
      const bottom = height * 0.76;
      const xOf = (z) => left + ((z + 4) / 8) * (right - left);
      const shown = Math.floor(progress() * DOTS);

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        state.cauchy
          ? `Cauchy mean law at n = ${params.n}: identical at every n (rose); naive normal prediction shrinks (gold, wrong)`
          : `Exact law of the standardised mean, n = ${params.n} (sky stems) vs N(0,1) (gold); seeded sample means rain in`,
        left, 26,
      );

      if (state.cauchy) {
        // Exact Cauchy density of the mean (scale 1 at every n) and
        // the naive CLT prediction N(0, 1/n) it refutes.
        const peak = cauchyPdf(0);
        const plot = (fn, color, w) => {
          context.strokeStyle = color;
          context.lineWidth = w;
          context.beginPath();
          for (let i = 0; i <= 160; i += 1) {
            const z = -4 + (i / 160) * 8;
            const y = bottom - (fn(z) / peak) * (bottom - top);
            if (i === 0) context.moveTo(xOf(z), y); else context.lineTo(xOf(z), y);
          }
          context.stroke();
        };
        plot(cauchyPdf, palette.rose, 2.5);
        plot((z) => normalPdf(z * Math.sqrt(params.n)) * Math.sqrt(params.n), palette.gold, 2);
      } else {
        context.strokeStyle = palette.sky;
        context.lineWidth = 2;
        for (const atom of state.atoms) {
          if (Math.abs(atom.z) > 4) continue;
          const h = (atom.prob / state.maxProb) * (bottom - top);
          context.beginPath();
          context.moveTo(xOf(atom.z), bottom);
          context.lineTo(xOf(atom.z), bottom - h);
          context.stroke();
        }
        context.strokeStyle = palette.gold;
        context.lineWidth = 2;
        context.beginPath();
        for (let i = 0; i <= 160; i += 1) {
          const z = -4 + (i / 160) * 8;
          const y = bottom - (normalPdf(z) / normalPdf(0)) * (bottom - top);
          if (i === 0) context.moveTo(xOf(z), y); else context.lineTo(xOf(z), y);
        }
        context.stroke();
      }

      // Seeded dots along the axis, jittered vertically by index so
      // the pile-up shape is visible without a histogram bin choice.
      context.fillStyle = palette.mint;
      for (let i = 0; i < shown; i += 1) {
        const z = state.dots[i];
        if (Math.abs(z) > 4) continue;
        const y = bottom + 8 + (i % 5) * 5;
        context.beginPath();
        context.arc(xOf(z), y, 2.2, 0, 2 * Math.PI);
        context.fill();
      }

      context.strokeStyle = palette.steel;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(left, bottom);
      context.lineTo(right, bottom);
      context.stroke();
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(state.cauchy ? 'mean = -4' : 'z = -4', left, bottom + 42);
      context.fillText(state.cauchy ? 'mean = 0' : 'z = 0 (mu)', xOf(0) - 24, bottom + 42);
      context.fillText(state.cauchy ? 'mean = +4' : 'z = +4', right - 52, bottom + 42);

      const lines = state.cauchy
        ? [
          'Exact stability: P(|mean| > 1) = 0.50 and IQR = 2 at every n. No mean, no variance, no concentration.',
          'The gold curve is the claim the CLT cannot make here; finite variance is the missing hypothesis.',
        ]
        : [
          `Exact KS distance to normal ${state.ks.toFixed(4)}; Berry-Esseen bound ${state.be.toFixed(4)}; skewness of the mean ${state.skewMean.toFixed(3)}.`,
          'Stems are convolved exactly by the lesson model; dots are seeded draws from that same law.',
        ];
      lines.forEach((line, i) => {
        context.fillText(line, left, height - 38 + i * 17);
      });
    },
    readouts: () => (state.cauchy ? [
      {
        label: 'Cauchy mean does not concentrate',
        value: `At n = ${params.n} the mean is exactly Cauchy(0,1) again: P(|mean| > 1) = 0.50, IQR = 2, the same as n = 1`,
      },
      {
        label: 'Which hypothesis failed',
        value: 'Cauchy has no mean and no variance, so neither the LLN nor the CLT applies; the shrinking gold normal is the wrong claim',
      },
      {
        label: 'Contrast',
        value: 'Finite mean buys concentration (LLN); finite variance buys the normal shape at sqrt(n) rate (CLT)',
      },
    ] : [
      {
        label: 'Exact distance to normal',
        value: `KS distance ${state.ks.toFixed(4)} at n = ${params.n}, under the Berry-Esseen bound ${state.be.toFixed(4)}`,
      },
      {
        label: 'Skewness of the mean',
        value: `${state.skewMean.toFixed(3)} (population skewness divided by sqrt(n)); it is why the shoulder survives at this n`,
      },
      {
        label: 'What is exact, what is seeded',
        value: 'Stems are the convolved sampling law exactly; mint dots are seeded draws from that law, paired across control changes',
      },
    ]),
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
