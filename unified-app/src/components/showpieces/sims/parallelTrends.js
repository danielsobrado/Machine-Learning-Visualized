import { panelMeans } from '../../../animations/difference-in-differences/didModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Treated and control group means from the lesson's exact panel, drawn
// period by period. Gold is the treated path, sky the control, dashed
// steel the treated counterfactual under parallel trends; the shaded gap
// after adoption is what DiD credits to treatment. Raise the trend
// violation and the pre-period lines quietly stop being parallel while
// the credited gap grows past the true ATT in the readouts.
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

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let panel = null;

  const rebuild = () => {
    panel = panelMeans({
      att: params.att,
      trendViolation: params.trendViolation,
      anticipation: params.anticipation,
    });
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.att === params.att
        && next.trendViolation === params.trendViolation
        && next.anticipation === params.anticipation) return;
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
      const padL = 46; const padR = 130; const padT = 44; const padB = 36;
      const yMin = 9.5; const yMax = 17;
      const px = (t) => padL + (t / (panel.periods - 1)) * (width - padL - padR);
      const py = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * (height - padT - padB);
      // Reveal progress in periods, eased.
      const reveal = Math.min(panel.periods - 1, (clock / 5) * (panel.periods - 1));

      const trace = (series, upto) => {
        context.beginPath();
        const whole = Math.floor(upto);
        for (let t = 0; t <= whole; t += 1) {
          if (t === 0) context.moveTo(px(t), py(series[t]));
          else context.lineTo(px(t), py(series[t]));
        }
        if (whole < panel.periods - 1 && upto > whole) {
          const frac = upto - whole;
          const v = series[whole] + (series[whole + 1] - series[whole]) * frac;
          context.lineTo(px(whole + frac), py(v));
        }
        context.stroke();
      };

      // Credited gap after adoption: treated minus counterfactual.
      if (reveal > panel.adopt - 0.5) {
        context.beginPath();
        const start = panel.adopt - 0.5;
        const end = Math.min(reveal, panel.periods - 1);
        const valueAt = (series, t) => {
          const lo = Math.floor(t); const hi = Math.min(panel.periods - 1, lo + 1);
          return series[lo] + (series[hi] - series[lo]) * (t - lo);
        };
        context.moveTo(px(start), py(valueAt(panel.treated, start)));
        for (let t = start; t <= end; t += 0.25) context.lineTo(px(t), py(valueAt(panel.treated, t)));
        for (let t = end; t >= start; t -= 0.25) context.lineTo(px(t), py(valueAt(panel.counterfactual, t)));
        context.closePath();
        context.fillStyle = palette.gold;
        context.globalAlpha = 0.16;
        context.fill();
        context.globalAlpha = 1;
      }

      // Adoption marker.
      context.beginPath();
      context.moveTo(px(panel.adopt - 0.5), padT - 8);
      context.lineTo(px(panel.adopt - 0.5), height - padB);
      context.strokeStyle = palette.steel;
      context.globalAlpha = 0.6;
      context.setLineDash([4, 4]);
      context.lineWidth = 1;
      context.stroke();
      context.setLineDash([]);
      context.globalAlpha = 1;

      context.lineWidth = 2;
      context.strokeStyle = palette.steel;
      context.setLineDash([6, 4]);
      trace(panel.counterfactual, reveal);
      context.setLineDash([]);
      context.strokeStyle = palette.sky;
      context.lineWidth = 2.5;
      trace(panel.control, reveal);
      context.strokeStyle = palette.gold;
      context.lineWidth = 3;
      trace(panel.treated, reveal);

      const dot = (series, color) => {
        series.forEach((v, t) => {
          if (t > reveal) return;
          context.beginPath();
          context.arc(px(t), py(v), 3.4, 0, Math.PI * 2);
          context.fillStyle = color;
          context.fill();
        });
      };
      dot(panel.control, palette.sky);
      dot(panel.treated, palette.gold);

      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.fillText('Group means diverge at adoption; the dashed line is the parallel-trends counterfactual', 14, 20);
      context.fillStyle = palette.gold;
      context.fillText('treated', px(7) + 8, py(panel.treated[7]) + 4);
      context.fillStyle = palette.sky;
      context.fillText('control', px(7) + 8, py(panel.control[7]) + 4);
      context.fillStyle = palette.steel;
      context.fillText('counterfactual', px(7) + 8, py(panel.counterfactual[7]) + 4);
      context.fillText('adoption', px(panel.adopt - 0.5) + 4, padT - 12);
      context.fillText(
        params.trendViolation === 0 && params.anticipation === 0
          ? 'pre-period lines are parallel; the shaded gap is the true ATT'
          : 'watch the pre-period: the lines are not parallel, so the gap overstates or understates the ATT',
        14, height - 12,
      );
    },
    readouts: () => [
      { label: 'DiD estimate', value: panel.did.toFixed(2) },
      { label: 'True ATT (planted)', value: panel.att.toFixed(2) },
      { label: 'Bias priced exactly', value: panel.totalBias.toFixed(2) },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
