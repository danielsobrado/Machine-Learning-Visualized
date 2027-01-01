import {
  TOY, WELL, runParticleFilter, simulateTruth,
} from '../../../animations/particle-filters/particleModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's magnitude-sensor double well: the exact posterior
// keeps half its mass in each well forever, but the particle cloud drifts
// by resampling noise until one well can go extinct. Particles are the
// real bootstrap filter (seed 39, same observations as the lesson page);
// the gold trace is the planted truth the filter never sees. Playback
// reveals steps in order; it is not a model process.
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
const { states, observations } = simulateTruth();

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const particles = Math.round(Number(params.particles ?? 50));
    const run = runParticleFilter({
      observations, particles, seed: 39, recordSnapshots: true,
    });
    state = { particles, run };
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.particles === params.particles) return;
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
      const progress = Math.min(1, Math.max(0, (clock - 0.3) / (SECONDS - 1)));
      const shown = Math.max(1, Math.ceil(progress * TOY.horizon));
      const left = width * 0.07;
      const right = width * 0.93;
      const midY = height * 0.5;
      const scaleY = height * 0.11;
      const x = (t) => left + (t / (TOY.horizon - 1)) * (right - left);
      const y = (v) => midY - v * scaleY;

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `Particle cloud (${state.particles} particles) vs exact 50/50 wells: watch one colour die`,
        left,
        26,
      );

      for (const level of [-WELL, 0, WELL]) {
        context.strokeStyle = level === 0 ? palette.steel : palette.paper;
        context.globalAlpha = level === 0 ? 0.35 : 0.55;
        context.lineWidth = level === 0 ? 0.8 : 1.2;
        context.beginPath();
        context.moveTo(left, y(level));
        context.lineTo(right, y(level));
        context.stroke();
      }
      context.globalAlpha = 1;
      context.font = `11px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(`+${WELL.toFixed(2)} well`, left, y(WELL) - 6);
      context.fillText(`-${WELL.toFixed(2)} well`, left, y(-WELL) + 16);

      // Particle snapshots up to the revealed step.
      for (let t = 0; t < shown; t += 1) {
        const cloud = state.run.snapshots[t];
        const alpha = 0.16 + 0.5 * (t / Math.max(1, shown - 1));
        for (const v of cloud) {
          context.globalAlpha = alpha;
          context.fillStyle = v > 0 ? palette.mint : palette.rose;
          context.beginPath();
          context.arc(x(t), y(Math.max(-3.4, Math.min(3.4, v))), 2.1, 0, Math.PI * 2);
          context.fill();
        }
      }
      context.globalAlpha = 1;

      // Planted truth, gold, revealed with the cloud.
      context.strokeStyle = palette.gold;
      context.lineWidth = 2.2;
      context.beginPath();
      states.slice(0, shown).forEach((v, t) => {
        if (t === 0) context.moveTo(x(t), y(v));
        else context.lineTo(x(t), y(v));
      });
      context.stroke();

      const step = state.run.history[shown - 1];
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      const lines = [
        `Step ${shown}/${TOY.horizon}: ESS ${step.ess.toFixed(0)} of ${state.particles}, right-well mass ${(step.rightMass * 100).toFixed(0)}% (exact posterior 50%)`,
        `Gold is the planted truth in the right well; the magnitude sensor cannot tell the wells apart.`,
        state.run.modeLost
          ? 'This run ends with one well extinct: confident, and in the wrong well half the time.'
          : `Both wells survive this run, from ${state.run.uniqueAncestors} founding ancestors; drag particles down to 50.`,
        'Real bootstrap filter on the lesson observations (seed 39); reveal is playback, not a model process.',
      ];
      lines.forEach((line, index) => {
        context.fillText(line, left, height - 62 + index * 17);
      });
    },
    readouts: () => [
      {
        label: 'Mode survival at the shipped particle count',
        value: state.run.modeLost
          ? `${state.particles} particles: one well extinct by step ${TOY.horizon}, exact posterior still 50/50`
          : `${state.particles} particles: right-well share ${(state.run.rightShare * 100).toFixed(0)}% at step ${TOY.horizon} (exact 50%), ${state.run.uniqueAncestors} founding ancestors left`,
      },
      {
        label: 'Effective sample size',
        value: `mean ESS ${state.run.meanEss.toFixed(0)} of ${state.particles}, worst step ${state.run.minEss.toFixed(0)}; without resampling ESS collapses to about 1 by step 9`,
      },
      {
        label: 'Mode loss over seeds (lesson measurement)',
        value: 'N = 50 loses a well in 25/40 seeds, N = 200 in 4/40; the sensor never prefers either well',
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
