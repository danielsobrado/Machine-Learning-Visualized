import {
  RD_TAU, SC_PERIODS, SC_PRE, densityCounts, fitSynthetic, generateRd,
  generateSc, placeboSc, rdEstimate, rmspe, scMeanEffect, syntheticSeries,
} from '../../../animations/regression-discontinuity-synthetic-control/quasiModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson's two planted toys on one plate, imported from the lesson
// model so the plate cannot drift from the page. RD mode: seeded
// scatter around the cutoff with local-linear fits inside the chosen
// bandwidth; the stress control is the sorting share, and sorted
// units glow rose as they bunch above the cutoff. SC mode: treated
// unit against its synthetic donor blend; stress is donor
// contamination, and the bandwidth control sets the share of the
// pre-period used to fit weights. Playback reveals points / periods;
// every readout is the model's exact estimate at the shipped seed.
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
let cleanPlacebo = null;

function buildState(params) {
  if (params.mode === 'sc') {
    const panel = generateSc({ seed: 7, contamination: params.stress });
    const prePeriods = Math.round(12 + 12 * params.bandwidth);
    const fit = fitSynthetic(panel.donors, panel.treated, prePeriods);
    const synthetic = syntheticSeries(panel.donors, fit.weights);
    const gap = panel.treated.map((y, t) => y - synthetic[t]);
    if (!cleanPlacebo) cleanPlacebo = placeboSc(generateSc({ seed: 7 }));
    return {
      mode: 'sc',
      panel,
      synthetic,
      prePeriods,
      meanGap: gap.slice(SC_PRE).reduce((s, x) => s + x, 0) / (SC_PERIODS - SC_PRE),
      preRmspe: rmspe(panel.treated, synthetic, 0, SC_PRE),
      ratio: rmspe(panel.treated, synthetic, SC_PRE, SC_PERIODS)
        / rmspe(panel.treated, synthetic, 0, SC_PRE),
      effectiveDonors: 1 / fit.weights.reduce((s, w) => s + w * w, 0),
    };
  }
  const points = generateRd({ seed: 7, n: 900, manipulation: params.stress });
  return {
    mode: 'rd',
    points,
    estimate: rdEstimate(points, params.bandwidth),
    donut: rdEstimate(points, Math.max(params.bandwidth, 0.35), { donut: 0.1 }),
    density: densityCounts(points),
  };
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = buildState(params);

  const progress = () => Math.min(1, Math.max(0, clock / SECONDS));

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.mode === params.mode
        && next.bandwidth === params.bandwidth
        && next.stress === params.stress) return;
      params = next;
      clock = 0;
      state = buildState(params);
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
      const top = height * 0.16;
      const bottom = height * 0.76;
      const shown = progress();

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';

      if (state.mode === 'rd') {
        const px = (x) => left + ((x + 1) / 2) * (right - left);
        const py = (y) => bottom - ((y + 1) / 7) * (bottom - top);
        context.fillText(
          `Regression discontinuity: jump at the cutoff, planted ${RD_TAU}, bandwidth ${params.bandwidth.toFixed(2)}`,
          left, 26,
        );
        context.globalAlpha = 0.10;
        context.fillStyle = palette.sky;
        context.fillRect(px(-params.bandwidth), top, px(params.bandwidth) - px(-params.bandwidth), bottom - top);
        context.globalAlpha = 1;
        const count = Math.floor(state.points.length * shown);
        state.points.slice(0, count).forEach((p) => {
          context.beginPath();
          context.arc(px(p.x), py(Math.max(-1, Math.min(6, p.y))), p.moved ? 2.6 : 1.8, 0, Math.PI * 2);
          context.fillStyle = p.moved ? palette.rose : (p.treated ? palette.gold : palette.sky);
          context.globalAlpha = p.moved ? 0.95 : 0.55;
          context.fill();
        });
        context.globalAlpha = 1;
        context.strokeStyle = palette.paper;
        context.lineWidth = 1.5;
        context.beginPath();
        context.moveTo(px(0), top);
        context.lineTo(px(0), bottom);
        context.stroke();
        const segment = (fit, side, color) => {
          if (fit.intercept === null) return;
          context.strokeStyle = color;
          context.lineWidth = 2.5;
          context.beginPath();
          context.moveTo(px(0), py(fit.intercept));
          context.lineTo(
            px(side * params.bandwidth),
            py(fit.intercept + fit.slope * side * params.bandwidth),
          );
          context.stroke();
        };
        segment(state.estimate.left, -1, palette.sky);
        segment(state.estimate.right, 1, palette.gold);
        context.font = `12px ${fontFamily}`;
        context.fillStyle = palette.steel;
        context.fillText('control', px(0) - 52, top + 14);
        context.fillText('treated', px(0) + 8, top + 14);
        if (params.stress > 0) {
          context.fillStyle = palette.rose;
          context.fillText('rose: sorted units bunching above the cutoff', left, height - 58);
        }
      } else {
        const allY = [...state.panel.treated, ...state.synthetic];
        const yMin = Math.floor(Math.min(...allY)) - 1;
        const yMax = Math.ceil(Math.max(...allY)) + 1;
        const px = (t) => left + (t / (SC_PERIODS - 1)) * (right - left);
        const py = (y) => bottom - ((y - yMin) / (yMax - yMin)) * (bottom - top);
        context.fillText(
          `Synthetic control: treated (gold) vs donor blend (sky), weights fit on ${state.prePeriods} pre-periods`,
          left, 26,
        );
        const periods = Math.max(2, Math.floor(SC_PERIODS * shown));
        const drawLine = (series, color, lineWidth, alpha) => {
          context.strokeStyle = color;
          context.globalAlpha = alpha;
          context.lineWidth = lineWidth;
          context.beginPath();
          series.slice(0, periods).forEach((y, t) => {
            if (t === 0) context.moveTo(px(t), py(y));
            else context.lineTo(px(t), py(y));
          });
          context.stroke();
          context.globalAlpha = 1;
        };
        state.panel.donors.forEach((donor) => drawLine(donor, palette.steel, 0.7, 0.30));
        drawLine(state.synthetic, palette.sky, 2.5, 0.95);
        drawLine(state.panel.treated, palette.gold, 2.5, 0.95);
        context.strokeStyle = palette.paper;
        context.setLineDash([4, 3]);
        context.beginPath();
        context.moveTo(px(SC_PRE), top);
        context.lineTo(px(SC_PRE), bottom);
        context.stroke();
        context.setLineDash([]);
        context.font = `12px ${fontFamily}`;
        context.fillStyle = palette.steel;
        context.fillText('treatment', px(SC_PRE) + 6, top + 14);
        if (params.stress > 0) {
          context.fillStyle = palette.rose;
          context.fillText('contaminated donor pulls the blend up; the gap shrinks silently', left, height - 58);
        }
      }

      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      const lines = state.mode === 'rd'
        ? [
          `Estimate ${state.estimate.estimate === null ? 'undefined' : state.estimate.estimate.toFixed(2)} against planted ${RD_TAU}; density ratio ${state.density.ratio === null ? 'undefined' : state.density.ratio.toFixed(2)} either side of the cutoff.`,
          'Seeded toy from the lesson model: raise stress to sort units above the cutoff, widen bandwidth to trade bias for precision.',
        ]
        : [
          `Mean post gap ${state.meanGap.toFixed(2)} against planted ${scMeanEffect().toFixed(2)}; pre-RMSPE ${state.preRmspe.toFixed(3)}, post/pre ratio ${state.ratio.toFixed(1)}.`,
          'Seeded toy from the lesson model: stress contaminates the heaviest donor; bandwidth sets the pre-fit window share.',
        ];
      lines.forEach((line, i) => {
        context.fillText(line, left, height - 38 + i * 17);
      });
    },
    readouts: () => {
      if (state.mode === 'rd') {
        return [
          {
            label: 'RD jump estimate vs planted truth',
            value: `Local linear at h=${params.bandwidth.toFixed(2)}: ${state.estimate.estimate === null ? 'undefined (too few points in window)' : state.estimate.estimate.toFixed(2)} against planted ${RD_TAU}, from ${state.estimate.left.n} control and ${state.estimate.right.n} treated points`,
          },
          {
            label: 'Sorting diagnostic and donut repair',
            value: `Density ratio ${state.density.ratio === null ? 'undefined' : state.density.ratio.toFixed(2)} (${state.density.below} below, ${state.density.above} above); donut estimate ${state.donut.estimate === null ? 'undefined' : state.donut.estimate.toFixed(2)} excluding |x| < 0.1`,
          },
          {
            label: 'What bandwidth costs',
            value: '300 paired replications: RMSE 0.50 at h=0.05, 0.18 near h=0.5, 0.36 at h=1.0; global degree-6 polynomial RMSE 0.35 using every point',
          },
        ];
      }
      return [
        {
          label: 'Synthetic-control gap vs planted truth',
          value: `Mean post gap ${state.meanGap.toFixed(2)} against planted ${scMeanEffect().toFixed(2)}, weights fit on ${state.prePeriods} pre-periods, effective donors ${state.effectiveDonors.toFixed(1)} of 19`,
        },
        {
          label: 'Pre-fit and placebo rank',
          value: `Pre-RMSPE ${state.preRmspe.toFixed(3)}, post/pre ratio ${state.ratio.toFixed(1)}; clean-settings placebo rank ${cleanPlacebo.rank} of 20, p=${cleanPlacebo.pValue.toFixed(2)}`,
        },
        {
          label: 'The granularity floor',
          value: 'With 19 donors the smallest attainable rank p-value is 1/20 = 0.05, however large the gap; contamination shrinks the gap by donor weight times effect with no pre-fit warning',
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
