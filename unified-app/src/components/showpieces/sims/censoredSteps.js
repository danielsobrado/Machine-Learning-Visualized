import {
  PLANTED, generateCohort, kaplanMeier, naiveEstimates, survivalAt, trueSurvival,
} from '../../../animations/survival-analysis/survivalAnalysisModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Kaplan-Meier steps from the lesson model on the planted hazards
// (control 0.10/month, treated 0.06/month, seed 7, 400 per arm) under
// seeded independent censoring at the chosen rate. Dashed curves are the
// exact planted survival; the gold and rose markers at month 12 are the
// naive complete-case and censored-as-alive estimates for the treated
// arm, walking away from truth as censoring rises while KM stays on it.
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

const SECONDS = 6;

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let arms = null;

  const rebuild = () => {
    const censorRate = Number(params.censorRate ?? PLANTED.censorRate);
    const cohort = generateCohort({ censorRate });
    arms = [0, 1].map((x) => {
      const subjects = cohort.filter((s) => s.x === x);
      const steps = kaplanMeier(subjects);
      const hazard = x === 1 ? PLANTED.treatedHazard : PLANTED.controlHazard;
      return {
        x, steps, hazard,
        kmTau: survivalAt(steps, PLANTED.tau),
        truthTau: trueSurvival(hazard, PLANTED.tau),
        naive: naiveEstimates(subjects),
      };
    });
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.censorRate === params.censorRate) return;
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
      const progress = Math.min(1, Math.max(0, (clock - 0.4) / (SECONDS - 1)));
      const revealT = progress * PLANTED.tau;
      const L = width * 0.09; const R = width * 0.86;
      const T = height * 0.16; const B = height * 0.84;
      const px = (t) => L + (t / PLANTED.tau) * (R - L);
      const py = (s) => T + (1 - s) * (B - T);

      context.strokeStyle = palette.steel;
      context.globalAlpha = 0.35;
      context.lineWidth = 1;
      [0, 0.25, 0.5, 0.75, 1].forEach((s) => {
        context.beginPath();
        context.moveTo(L, py(s));
        context.lineTo(R, py(s));
        context.stroke();
      });
      context.globalAlpha = 1;
      context.fillStyle = palette.steel;
      context.font = `600 11px ${fontFamily}`;
      context.textAlign = 'right';
      [0, 0.5, 1].forEach((s) => context.fillText(s.toFixed(1), L - 6, py(s) + 4));
      context.textAlign = 'center';
      [0, 4, 8, 12].forEach((t) => context.fillText(`${t} mo`, px(t), B + 16));

      const colors = [palette.rose, palette.mint];
      arms.forEach((arm) => {
        // Planted truth, dashed.
        context.strokeStyle = colors[arm.x];
        context.globalAlpha = 0.55;
        context.lineWidth = 1.6;
        context.setLineDash([5, 4]);
        context.beginPath();
        for (let i = 0; i <= 48; i += 1) {
          const t = (i / 48) * Math.min(revealT, PLANTED.tau);
          const X = px(t); const Y = py(trueSurvival(arm.hazard, t));
          if (i === 0) context.moveTo(X, Y); else context.lineTo(X, Y);
        }
        context.stroke();
        context.setLineDash([]);
        // KM steps, revealed left to right.
        context.globalAlpha = 1;
        context.lineWidth = 2.6;
        context.beginPath();
        context.moveTo(px(0), py(1));
        let prev = 1;
        for (const step of arm.steps.slice(1)) {
          if (step.t > revealT) break;
          context.lineTo(px(step.t), py(prev));
          context.lineTo(px(step.t), py(step.survival));
          prev = step.survival;
        }
        context.lineTo(px(Math.min(revealT, PLANTED.tau)), py(prev));
        context.stroke();
      });

      // Naive markers for the treated arm once the horizon is reached.
      if (progress > 0.92) {
        const treated = arms[1];
        const markers = [
          [treated.naive.completeCase, palette.gold, 'drop censored'],
          [treated.naive.censoredAsAlive, palette.violet, 'censored = alive'],
        ];
        markers.forEach(([value, color, label]) => {
          context.strokeStyle = color;
          context.lineWidth = 2.4;
          context.beginPath();
          context.arc(px(12), py(value), 6, 0, Math.PI * 2);
          context.stroke();
          context.fillStyle = color;
          context.textAlign = 'left';
          context.fillText(label, px(12) + 10, py(value) + 4);
        });
      }

      context.fillStyle = palette.paper;
      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'left';
      context.fillText('Kaplan-Meier steps on planted hazards; dashed is exact truth', 14, 20);
      context.fillStyle = palette.mint;
      context.fillText('treated h=0.06', L + 8, py(0.92));
      context.fillStyle = palette.rose;
      context.fillText('control h=0.10', L + 8, py(0.84));
      context.fillStyle = palette.steel;
      context.fillText(
        'Censored subjects stay in the risk set while observed; dropping them deletes survivors.',
        14, height - 14,
      );
    },
    readouts: () => [
      {
        label: 'Treated KM survival at month 12 (truth 0.487)',
        value: `${arms[1].kmTau.toFixed(3)} vs planted ${arms[1].truthTau.toFixed(3)}`,
      },
      {
        label: 'Naive complete-case, censored dropped',
        value: `${arms[1].naive.completeCase.toFixed(3)} on ${arms[1].naive.completeN} of 400 kept`,
      },
      {
        label: 'Censored before month 12 (treated arm)',
        value: `${arms[1].naive.censoredBeforeTau} of 400 (${(arms[1].naive.censoredBeforeTau / 4).toFixed(0)}%)`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
