import {
  RENOISE_TAUS, TOY, buildConsistencyLab, consistencyFunction,
  consistencySample, createRandom, gaussian, teacherSample,
} from '../../../animations/consistency-models/consistencyModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's own samplers on seeded noise: teacher probability-
// flow trajectories curve from noise into the four mixture modes over 18
// Euler steps, while the consistency function jumps straight to (near)
// the endpoint in one evaluation, or sharpens through renoise rounds.
// Exact seeded toy: analytic mixture teacher, random-feature consistency
// approximator fitted by distillation rounds, not a trained image model.
// Coordinates use an asinh compression so sigmaMax-scale starts and the
// mode-scale endpoints share one plate; motion along each path is
// playback, endpoints are the model's real outputs.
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
const PARTICLES = 90;
const compress = (v) => Math.asinh(v / 1.1);

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const lab = buildConsistencyLab();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const sampler = String(params.sampler ?? 'one-step');
    const round = Number(params.rounds ?? TOY.rounds);
    const f = consistencyFunction(lab.snapshots[round - 1]);
    const random = createRandom(TOY.seed ^ 0xbeef);
    const particles = Array.from({ length: PARTICLES }, () => {
      const z = [gaussian(random), gaussian(random)];
      const renoise = Array.from({ length: 7 }, () => [gaussian(random), gaussian(random)]);
      const teacher = teacherSample(z, 18, { trajectory: true });
      const start = [TOY.sigmaMax * z[0], TOY.sigmaMax * z[1]];
      let path;
      if (sampler === 'teacher') {
        path = teacher.points;
      } else if (sampler === 'multistep') {
        // Endpoint after each renoise round, joined as segments.
        path = [start];
        RENOISE_TAUS[4].forEach((_, i) => {
          path.push(consistencySample(f, z, RENOISE_TAUS[4].slice(0, i + 1), renoise));
        });
        path.splice(1, 0, consistencySample(f, z));
      } else {
        path = [start, consistencySample(f, z)];
      }
      return { path, teacherPath: teacher.points, endpoint: path[path.length - 1] };
    });
    const nfe = sampler === 'teacher' ? 18 : sampler === 'multistep' ? 4 : 1;
    const row = lab.sweep.find((r) => r.nfe === nfe);
    state = {
      sampler,
      round,
      particles,
      stats: sampler === 'teacher' ? row.teacher : row.consistency,
      teacher18: lab.sweep.find((r) => r.nfe === 18).teacher,
    };
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.sampler === params.sampler && next.rounds === params.rounds) return;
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
      const eased = 1 - (1 - progress) ** 3;
      const scale = Math.min(width, height) * 0.21;
      const px = (v) => width * 0.5 + compress(v) * scale;
      const py = (v) => height * 0.52 - compress(v) * scale;

      // True mode centers with 3-sd rings (ground truth, for reading).
      TOY.modes.forEach((mode) => {
        context.strokeStyle = palette.gold;
        context.globalAlpha = 0.75;
        context.beginPath();
        context.arc(px(mode.center[0]), py(mode.center[1]),
          Math.abs(px(mode.center[0] + 3 * TOY.componentSd) - px(mode.center[0])),
          0, Math.PI * 2);
        context.stroke();
        context.globalAlpha = 1;
        context.fillStyle = palette.gold;
        context.beginPath();
        context.arc(px(mode.center[0]), py(mode.center[1]), 3, 0, Math.PI * 2);
        context.fill();
      });

      const pointAt = (path, t) => {
        const scaled = t * (path.length - 1);
        const i = Math.min(path.length - 2, Math.floor(scaled));
        const frac = scaled - i;
        return [
          path[i][0] + (path[i + 1][0] - path[i][0]) * frac,
          path[i][1] + (path[i + 1][1] - path[i][1]) * frac,
        ];
      };

      state.particles.forEach((particle) => {
        // Faint teacher trajectory underneath, for contrast.
        context.strokeStyle = palette.steel;
        context.globalAlpha = 0.16;
        context.beginPath();
        particle.teacherPath.forEach((p, i) => {
          if (i === 0) context.moveTo(px(p[0]), py(p[1]));
          else context.lineTo(px(p[0]), py(p[1]));
        });
        context.stroke();
        // The chosen sampler's path, drawn up to the eased progress.
        context.strokeStyle = state.sampler === 'teacher'
          ? palette.sky ?? palette.steel : palette.mint ?? '#5fd6a8';
        context.globalAlpha = 0.55;
        context.beginPath();
        const head = pointAt(particle.path, eased);
        const steps = 24;
        for (let s = 0; s <= steps; s += 1) {
          const p = pointAt(particle.path, (s / steps) * eased);
          if (s === 0) context.moveTo(px(p[0]), py(p[1]));
          else context.lineTo(px(p[0]), py(p[1]));
        }
        context.stroke();
        context.globalAlpha = 1;
        context.fillStyle = palette.paper;
        context.beginPath();
        context.arc(px(head[0]), py(head[1]), 2.6, 0, Math.PI * 2);
        context.fill();
      });

      context.textAlign = 'left';
      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      const label = state.sampler === 'teacher'
        ? 'Teacher: 18 Euler steps curve into the modes'
        : state.sampler === 'multistep'
          ? `Consistency multistep: jump, renoise, re-apply (round ${state.round})`
          : `Consistency model: one jump to the endpoint (round ${state.round})`;
      context.fillText(label, width * 0.05, 26);
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        'Seeded toy mixture, gold rings are true modes (40/30/20/10%), asinh-compressed axes. Faint curves: teacher trajectories.',
        width * 0.05, height - 14,
      );
    },
    readouts: () => {
      const pct = (v) => `${(100 * v).toFixed(1)}%`;
      const { stats, teacher18, sampler } = state;
      return [
        {
          label: 'On a mode at this budget (paired noise, ground truth)',
          value: `${pct(stats.onModeFraction)} here vs ${pct(teacher18.onModeFraction)} for the 18-step teacher`,
        },
        {
          label: 'Mode shares vs true 40/30/20/10%',
          value: stats.shares.map((s) => pct(s)).join(' / '),
        },
        {
          label: sampler === 'teacher' ? 'Cost of the curve' : 'Cost of the jump',
          value: sampler === 'teacher'
            ? '18 denoiser evaluations per sample'
            : sampler === 'multistep'
              ? '4 evaluations: quality up, rarest mode drains'
              : '1 evaluation per sample, after distillation rounds',
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
