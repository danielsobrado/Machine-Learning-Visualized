import {
  TRUE_Q, TRUE_R, evaluate, simulateTrack, steadyState,
} from '../../../animations/kalman-filter/kalmanModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// One seeded track from the lesson model: planted truth in paper, filtered
// estimate in sky inside its own stated 95% band, RTS smoother dashed in
// mint, observations as rose dots. The shipped defaults assume q ten times
// too small, so the truth keeps escaping a band that claims 95% while the
// coverage readout says about 75%. The gap slider removes observations and
// the band honestly balloons; the smoother bridges it with future data.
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

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let track = null;
  let metrics = null;
  let steady = null;
  const seed = config?.seed ?? 7;

  const rebuild = () => {
    const qAssumed = TRUE_Q * 10 ** params.qRatioExp;
    const rAssumed = TRUE_R * 10 ** params.rRatioExp;
    track = simulateTrack({
      seed, qAssumed, rAssumed, gapLength: params.gapLength, outlierSigma: 6,
    });
    metrics = evaluate({ reps: 200, seed, qAssumed, rAssumed });
    steady = steadyState(qAssumed, rAssumed);
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.qRatioExp === params.qRatioExp
        && next.rRatioExp === params.rRatioExp
        && next.gapLength === params.gapLength) return;
      params = next;
      clock = 0;
      rebuild();
    },
    restart() { clock = 0; },
    finish() { clock = 10; },
    update(seconds) { clock += seconds; return clock < 7; },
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
      const padL = 40; const padR = 24; const padT = 44; const padB = 36;
      const values = [
        ...track.truth,
        ...track.filtered.map((v, t) => v + 1.96 * track.filteredSd[t]),
        ...track.filtered.map((v, t) => v - 1.96 * track.filteredSd[t]),
      ];
      const yMin = Math.min(...values);
      const yMax = Math.max(...values);
      const px = (t) => padL + (t / (track.truth.length - 1)) * (width - padL - padR);
      const py = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * (height - padT - padB);
      const reveal = Math.min(track.truth.length - 1, (clock / 5) * (track.truth.length - 1));

      const trace = (series, upto) => {
        context.beginPath();
        const whole = Math.floor(upto);
        for (let t = 0; t <= whole; t += 1) {
          if (t === 0) context.moveTo(px(t), py(series[t]));
          else context.lineTo(px(t), py(series[t]));
        }
        if (whole < series.length - 1 && upto > whole) {
          const frac = upto - whole;
          const v = series[whole] + (series[whole + 1] - series[whole]) * frac;
          context.lineTo(px(whole + frac), py(v));
        }
        context.stroke();
      };

      // Stated 95% band around the filtered estimate, up to the reveal.
      const whole = Math.floor(reveal);
      context.beginPath();
      for (let t = 0; t <= whole; t += 1) {
        const v = track.filtered[t] + 1.96 * track.filteredSd[t];
        if (t === 0) context.moveTo(px(t), py(v));
        else context.lineTo(px(t), py(v));
      }
      for (let t = whole; t >= 0; t -= 1) {
        context.lineTo(px(t), py(track.filtered[t] - 1.96 * track.filteredSd[t]));
      }
      context.closePath();
      context.fillStyle = palette.sky;
      context.globalAlpha = 0.16;
      context.fill();
      context.globalAlpha = 1;

      if (params.gapLength > 0 && reveal > 25) {
        context.fillStyle = palette.steel;
        context.globalAlpha = 0.12;
        context.fillRect(px(25), padT - 8, px(25 + params.gapLength) - px(25), height - padT - padB + 8);
        context.globalAlpha = 1;
        context.font = `600 11px ${fontFamily}`;
        context.fillStyle = palette.steel;
        context.textAlign = 'left';
        context.fillText('no observations', px(25) + 4, padT + 4);
      }

      context.lineWidth = 2;
      context.strokeStyle = palette.mint;
      context.setLineDash([6, 4]);
      trace(track.smoothed, reveal);
      context.setLineDash([]);
      context.strokeStyle = palette.sky;
      context.lineWidth = 2.5;
      trace(track.filtered, reveal);
      context.strokeStyle = palette.paper;
      context.lineWidth = 2.5;
      trace(track.truth, reveal);

      track.observations.forEach((obs, t) => {
        if (obs === null || t > reveal) return;
        context.beginPath();
        context.arc(px(t), py(obs), 2.6, 0, Math.PI * 2);
        context.fillStyle = palette.rose;
        context.globalAlpha = 0.8;
        context.fill();
        context.globalAlpha = 1;
      });

      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.fillText('Truth escapes a band that claims 95% when assumed Q is too small', 14, 20);
      context.fillStyle = palette.steel;
      context.fillText(
        'paper truth · sky filtered + stated band · mint dashed smoother (uses future) · rose observations, one 6σ outlier at t=30',
        14, height - 12,
      );
    },
    readouts: () => [
      { label: 'Filter RMSE (200 tracks)', value: metrics.rmseFilter.toFixed(2) },
      { label: 'Band coverage (claims 95%)', value: `${(metrics.coverageFilter * 100).toFixed(0)}%` },
      { label: 'Steady gain', value: steady.gain[0].toFixed(2) },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
