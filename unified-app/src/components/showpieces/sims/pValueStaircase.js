import {
  benjaminiHochberg, benjaminiYekutieli, bonferroni, evaluateRejections,
  generatePlanted,
} from '../../../animations/fdr-benjamini-hochberg/fdrModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// P-value staircase from the lesson model: sorted planted p-values
// (m = 200) against the BH critical line rank q / m. Gold points are
// true discoveries, rose points false ones (truth is known because
// the sample is planted and seeded; procedures never see it), steel
// points are not rejected. Watch where the staircase last touches
// the line: that rank is k*, and everything left of it is rejected,
// including points above their own step of the line.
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
const M = 200;

function buildState(params, seed) {
  const signals = Math.round(params.signals);
  const planted = generatePlanted({
    m0: M - signals, m1: signals, seed, dependence: params.dependence,
  });
  const bh = benjaminiHochberg(planted.pValues, params.q);
  const by = benjaminiYekutieli(planted.pValues, params.q);
  const bonf = bonferroni(planted.pValues, params.q);
  const rejected = new Set(bh.rejectedIndices);
  const points = bh.sorted.map((entry) => ({
    rank: entry.rank,
    p: entry.p,
    rejected: rejected.has(entry.index),
    isNull: planted.isNull[entry.index],
  }));
  return {
    bh, by, bonf, points,
    bhScore: evaluateRejections(bh.rejectedIndices, planted.isNull),
    byScore: evaluateRejections(by.rejectedIndices, planted.isNull),
    bonfScore: evaluateRejections(bonf.rejectedIndices, planted.isNull),
  };
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const seed = config?.seed ?? 59;
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = buildState(params, seed);
  const progress = () => Math.min(1, Math.max(0, clock / SECONDS));

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.q === params.q && next.signals === params.signals
        && next.dependence === params.dependence) return;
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
      const right = width * 0.94;
      const topY = height * 0.16;
      const bottomY = height * 0.8;
      const t = progress();
      const yMax = Math.max(0.02, params.q * 0.35);
      const xOf = (rank) => left + (rank / M) * (right - left);
      const yOf = (p) => bottomY - Math.min(1, p / yMax) * (bottomY - topY);

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `Sorted planted p-values (m = ${M}) against the BH line rank q / m, q = ${params.q.toFixed(2)}`,
        left, 26,
      );

      // BH critical line, drawn to the reveal front.
      context.strokeStyle = palette.sky;
      context.lineWidth = 2;
      context.setLineDash([6, 4]);
      context.beginPath();
      context.moveTo(xOf(0), yOf(0));
      context.lineTo(xOf(M * t), yOf(params.q * t));
      context.stroke();
      context.setLineDash([]);
      context.font = `11.5px ${fontFamily}`;
      context.fillStyle = palette.sky;
      context.fillText('BH line: rank x q / m', xOf(M * 0.55), yOf(params.q * 0.55) - 8);

      const shown = Math.floor(t * M);
      for (let i = 0; i < shown; i += 1) {
        const point = state.points[i];
        if (point.p > yMax && !point.rejected) continue;
        context.fillStyle = point.rejected
          ? (point.isNull ? palette.rose : palette.gold)
          : palette.steel;
        context.globalAlpha = point.rejected ? 1 : 0.55;
        context.beginPath();
        context.arc(xOf(point.rank), yOf(point.p), point.rejected ? 3.4 : 2, 0, 2 * Math.PI);
        context.fill();
      }
      context.globalAlpha = 1;

      if (state.bh.kStar > 0 && t * M >= state.bh.kStar) {
        context.strokeStyle = palette.gold;
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(xOf(state.bh.kStar), topY);
        context.lineTo(xOf(state.bh.kStar), bottomY);
        context.stroke();
        context.fillStyle = palette.gold;
        context.fillText(
          `k* = ${state.bh.kStar}: last touch, reject ranks 1..${state.bh.kStar}`,
          Math.min(xOf(state.bh.kStar) + 8, right - 210), topY + 12,
        );
      }
      context.fillStyle = palette.steel;
      context.fillText(
        'gold true discovery, rose false discovery (planted truth), steel not rejected; y-axis zoomed',
        left, bottomY + 22,
      );
      context.fillText(
        `BH rejects ${state.bhScore.rejections} (FDP ${state.bhScore.fdp.toFixed(3)} this run, power ${state.bhScore.power.toFixed(2)}); `
        + `Bonferroni ${state.bonfScore.rejections}, BY ${state.byScore.rejections}`,
        left, height - 24,
      );
    },
    readouts: () => [
      {
        label: 'Step-up reaches k*',
        value: `q = ${params.q.toFixed(2)}, m = ${M}: BH rejects ${state.bhScore.rejections} `
          + `(${state.bhScore.trueDiscoveries} true, ${state.bhScore.falseDiscoveries} false), `
          + `cutoff p = ${state.bh.cutoff.toFixed(5)}, power ${state.bhScore.power.toFixed(2)}`,
      },
      {
        label: 'This run is not the expectation',
        value: `realised FDP ${state.bhScore.fdp.toFixed(3)} against level q = ${params.q.toFixed(2)}: `
          + 'FDR control bounds E[FDP] over runs, so one run can sit above q without any procedure failing',
      },
      {
        label: 'FWER and arbitrary dependence cost power',
        value: `Bonferroni rejects ${state.bonfScore.rejections} (power ${state.bonfScore.power.toFixed(2)}), `
          + `Benjamini-Yekutieli ${state.byScore.rejections} (power ${state.byScore.power.toFixed(2)}), `
          + `against BH ${state.bhScore.rejections}: each stronger guarantee is paid in discoveries`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
