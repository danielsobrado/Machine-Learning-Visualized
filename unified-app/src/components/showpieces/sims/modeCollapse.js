import { MODES, NEAR_RADIUS, trainGan } from '../../../animations/gans/ganModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Mode collapse, counted. The generator cloud morphs through training
// snapshots (fixed evaluation latents, real small networks from the
// lesson model, seed 7) against the eight planted modes. In the shipped
// discriminator-heavy regime the cloud sharpens onto four alternating
// modes: precision rises to 86% on a mode while coverage halves. Switch
// to WGAN-GP at the same budget and all eight modes survive, blurrier.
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
  let run = null;

  const rebuild = () => {
    run = trainGan(params.regime ?? 'collapsed');
  };
  rebuild();

  const snapshotAt = (progress) => {
    const snaps = run.snapshots;
    const pos = progress * (snaps.length - 1);
    const i = Math.min(Math.floor(pos), snaps.length - 2);
    const t = pos - i;
    const eased = t * t * (3 - 2 * t);
    return { from: snaps[i], to: snaps[i + 1], eased };
  };

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.regime === params.regime) return;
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
      const { from, to, eased } = snapshotAt(progress);
      const step = Math.round(from.step + (to.step - from.step) * eased);

      const cx = width * 0.34;
      const cy = height * 0.54;
      const scale = Math.min(width, height) * 0.16;
      const px = (x) => cx + x * scale;
      const py = (y) => cy - y * scale;

      // Planted modes.
      MODES.forEach((m) => {
        context.strokeStyle = palette.steel;
        context.lineWidth = 1;
        context.setLineDash([3, 3]);
        context.beginPath();
        context.arc(px(m[0]), py(m[1]), NEAR_RADIUS * scale, 0, Math.PI * 2);
        context.stroke();
        context.setLineDash([]);
        context.fillStyle = palette.paper;
        context.beginPath();
        context.arc(px(m[0]), py(m[1]), 2.6, 0, Math.PI * 2);
        context.fill();
      });

      // Generator cloud, interpolated between snapshots.
      from.samples.forEach((a, i) => {
        const b = to.samples[i];
        const x = a[0] + (b[0] - a[0]) * eased;
        const y = a[1] + (b[1] - a[1]) * eased;
        const near = MODES.some((m) => Math.hypot(x - m[0], y - m[1]) < NEAR_RADIUS);
        context.globalAlpha = 0.75;
        context.fillStyle = near ? palette.mint : palette.rose;
        context.beginPath();
        context.arc(px(x), py(y), 2.4, 0, Math.PI * 2);
        context.fill();
      });
      context.globalAlpha = 1;

      // Per-mode shares at the final snapshot, right strip.
      const bx = width * 0.66;
      const bw = width * 0.24;
      context.fillStyle = palette.paper;
      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'left';
      context.fillText('final share per mode (tick: true 12.5%)', bx, height * 0.16);
      run.shares.forEach((share, k) => {
        const by = height * 0.22 + k * height * 0.085;
        context.fillStyle = share >= 0.02 ? palette.mint : palette.rose;
        context.fillRect(bx, by, Math.min(share / 0.25, 1) * bw, 12);
        context.strokeStyle = palette.paper;
        context.lineWidth = 1.4;
        context.beginPath();
        const tick = bx + (0.125 / 0.25) * bw;
        context.moveTo(tick, by - 3);
        context.lineTo(tick, by + 15);
        context.stroke();
        context.fillStyle = palette.steel;
        context.fillText(`${(share * 100).toFixed(1)}%`, bx + bw + 8, by + 11);
      });

      context.fillStyle = palette.paper;
      context.font = `600 12px ${fontFamily}`;
      context.fillText(
        `Generator cloud at step ${step}: mint landed on a planted mode, rose did not`,
        14,
        20,
      );
      context.fillStyle = palette.steel;
      context.fillText(
        run.covered < 8
          ? 'the cloud sharpens onto four modes: precision up, coverage halved.'
          : 'all eight modes survive: coverage kept, samples blurrier.',
        14,
        height - 14,
      );
    },
    readouts: () => [
      {
        label: 'Mode coverage (ground truth: 8 modes)',
        value: `${run.covered}/8 modes hold at least 2% of samples`,
      },
      {
        label: 'Precision (samples on a mode)',
        value: `${(run.nearFrac * 100).toFixed(0)}% within ${NEAR_RADIUS} of a planted mode`,
      },
      {
        label: 'Mode JS from uniform truth',
        value: `${run.modeJs.toFixed(4)} nats (0 is perfect shares)`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
