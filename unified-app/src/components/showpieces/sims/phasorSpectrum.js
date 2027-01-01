import {
  applyWindow, complex, cosineTone, dft, euler, leakage, magnitudes, rotate,
} from '../../../animations/complex-fourier/fourierModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Rotating phasor (left) and DFT spectrum bars (right), computed by
// the lesson model: z = 3+4i multiplied by the turning unit phasor
// e^{i theta} travels its |z| = 5 circle, while a cosine completing
// the chosen cycles in N=32 samples is windowed and transformed.
// Integer cycles + rectangular window: two mirror bars at N/2 = 16
// and residue elsewhere. Half-integer cycles leak across every bin;
// Hann cuts the far sidelobes and widens the main lobe. Readouts are
// the model's exact peak and leakage at the shipped controls.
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
const N = 32;

function buildState(params) {
  const spectrum = dft(applyWindow(cosineTone(N, params.cycles), params.window));
  const mags = magnitudes(spectrum);
  return {
    mags,
    peak: Math.max(...mags),
    leak: leakage(N, params.cycles, params.window),
    integer: Number.isInteger(params.cycles),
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
      if (next.cycles === params.cycles && next.window === params.window
        && next.angle === params.angle) return;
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

      // Left: complex plane, z rotating under the sweeping phasor.
      const cx = width * 0.2;
      const cy = height * 0.46;
      const scale = Math.min(width, height) * 0.045;
      const theta = (params.angle * Math.PI) / 180 + progress() * 2 * Math.PI;
      const z = complex(3, 4);
      const rotated = rotate(z, theta);
      const phasor = euler(theta);
      context.strokeStyle = palette.steel;
      context.lineWidth = 1;
      context.setLineDash([4, 3]);
      context.beginPath();
      context.arc(cx, cy, 5 * scale, 0, 2 * Math.PI);
      context.stroke();
      context.setLineDash([]);
      const arrow = (v, color, w) => {
        context.strokeStyle = color;
        context.lineWidth = w;
        context.beginPath();
        context.moveTo(cx, cy);
        context.lineTo(cx + v.re * scale, cy - v.im * scale);
        context.stroke();
        context.fillStyle = color;
        context.beginPath();
        context.arc(cx + v.re * scale, cy - v.im * scale, 4, 0, 2 * Math.PI);
        context.fill();
      };
      arrow(z, palette.sky, 2);
      arrow({ re: phasor.re * 5, im: phasor.im * 5 }, palette.rose, 1.5);
      arrow(rotated, palette.gold, 2.5);
      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText('z = 3+4i (sky) × e^{iθ} (rose) = gold, |z| = 5', width * 0.04, 26);

      // Right: spectrum bars, mirror half included.
      const left = width * 0.42;
      const right = width * 0.97;
      const top = height * 0.16;
      const bottom = height * 0.74;
      const barW = (right - left) / N;
      context.fillText(
        `|X[k]|, cos at ${params.cycles} cycles / ${N} samples, ${params.window} window`,
        left, 26,
      );
      state.mags.forEach((m, k) => {
        const h = state.peak === 0 ? 0 : (m / state.peak) * (bottom - top);
        const isPeak = k === state.leak.peakBin || k === (N - state.leak.peakBin) % N;
        context.fillStyle = isPeak ? palette.gold : palette.sky;
        context.fillRect(left + k * barW + 1, bottom - h, barW - 2, h);
      });
      context.strokeStyle = palette.steel;
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(left, bottom);
      context.lineTo(right, bottom);
      context.stroke();
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText('bin 0 (DC)', left, bottom + 16);
      context.fillText(`bin ${N / 2} (Nyquist)`, left + (right - left) / 2 - 30, bottom + 16);
      context.fillText(`bin ${N - 1}`, right - 42, bottom + 16);

      const lines = [
        `Peak |X| = ${state.peak.toFixed(3)}${state.integer && params.window === 'rect' ? ' = N/2 at bins k and N-k, residue elsewhere' : ''}; energy outside peak±1 bins ${(state.leak.outsideMainLobeShare * 100).toFixed(1)}%, far sidelobe ${state.leak.farSidelobeDb < -100 ? 'at residue level' : `${state.leak.farSidelobeDb.toFixed(1)} dB`}.`,
        'Exact arithmetic from the lesson model: half-integer cycles leak; Hann trades main-lobe width for sidelobes.',
      ];
      lines.forEach((line, i) => {
        context.fillText(line, width * 0.04, height - 38 + i * 17);
      });
    },
    readouts: () => [
      {
        label: 'Spectrum peak',
        value: `Cosine at ${params.cycles} cycles in N=${N}, ${params.window} window: peak |X| = ${state.peak.toFixed(3)}${state.integer && params.window === 'rect' ? ' = N/2, with the mirror bin equal and every other bin at floating-point residue' : ''}`,
      },
      {
        label: 'Leakage and sidelobes',
        value: `${(state.leak.outsideMainLobeShare * 100).toFixed(1)}% of complex-tone energy outside the peak bin and its neighbours; largest far sidelobe ${state.leak.farSidelobeDb < -100 ? 'at residue level (below -100 dB)' : `${state.leak.farSidelobeDb.toFixed(1)} dB below the peak`}`,
      },
      {
        label: 'Rotation is multiplication',
        value: `z = 3+4i has |z| = 5; multiplying by e^{iθ} at θ = ${params.angle}° rotates it without changing its length, and composing rotations adds angles`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
