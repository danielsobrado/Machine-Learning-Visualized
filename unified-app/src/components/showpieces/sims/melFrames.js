import {
  TOY, burstCapture, melSpectrogram, synthesize, tokenBudget, vowelAccuracy,
} from '../../../animations/speech-audio-models/speechAudioModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson's real log-mel spectrogram of the planted waveform (seeded
// formant vowels plus a 30 ms burst), computed by the lesson model at
// the chosen hop and SNR, revealed left to right. Raising the hop
// visibly thins the burst to one smeared column; lowering SNR fills the
// bands with noise. The reveal is playback, not a model process.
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

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let mel = null;
  let segments = null;
  let capture = null;
  let accuracy = null;
  let budget = null;

  const rebuild = () => {
    const hopMs = Number(params.hopMs ?? 10);
    const snrDb = Number(params.snrDb ?? 20);
    const synth = synthesize({ snrDb: snrDb >= 30 ? Infinity : snrDb });
    segments = synth.segments;
    mel = melSpectrogram(synth.samples, { windowMs: 25, hopMs });
    capture = burstCapture({ hopMs });
    accuracy = vowelAccuracy({ snrDb: snrDb >= 30 ? Infinity : snrDb, replicates: 2 });
    budget = tokenBudget({ hopMs, downsample: 2 });
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.hopMs === params.hopMs && next.snrDb === params.snrDb) return;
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
      const left = width * 0.07;
      const top = height * 0.16;
      const plotW = width * 0.86;
      const plotH = height * 0.62;
      const frames = mel.logMel.length;
      const visible = Math.max(1, Math.floor(frames * progress));
      const flat = mel.logMel.flat();
      const lo = Math.min(...flat);
      const hi = Math.max(...flat);
      const cellW = plotW / frames;
      const cellH = plotH / TOY.melBins;
      for (let f = 0; f < visible; f += 1) {
        for (let band = 0; band < TOY.melBins; band += 1) {
          const t = Math.max(0, Math.min(1, (mel.logMel[f][band] - lo) / (hi - lo || 1)));
          context.fillStyle = `rgb(${Math.round(10 + 240 * t)}, ${Math.round(24 + 160 * t * t)}, ${Math.round(64 + 120 * (1 - t))})`;
          context.fillRect(
            left + f * cellW,
            top + (TOY.melBins - 1 - band) * cellH,
            cellW + 0.6,
            cellH + 0.6,
          );
        }
      }
      const durationMs = segments[segments.length - 1].endMs;
      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'center';
      segments.forEach((segment) => {
        const cx = left + (((segment.startMs + segment.endMs) / 2) / durationMs) * plotW;
        context.fillStyle = segment.kind === 'burst' ? palette.gold : palette.paper;
        context.fillText(segment.label, cx, top + plotH + 18);
        context.strokeStyle = palette.steel;
        context.globalAlpha = 0.35;
        context.beginPath();
        context.moveTo(left + (segment.startMs / durationMs) * plotW, top);
        context.lineTo(left + (segment.startMs / durationMs) * plotW, top + plotH);
        context.stroke();
        context.globalAlpha = 1;
      });
      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.fillText('Log-mel spectrogram of the planted waveform; gold t is a 30 ms burst', left, 22);
      context.fillStyle = palette.steel;
      context.fillText(
        'Seeded synthetic vowels, real STFT and mel filterbank from the lesson model. Raise the hop and the burst thins to one column.',
        left,
        height - 14,
      );
    },
    readouts: () => [
      {
        label: 'Encoder tokens per second (x2 downsampling)',
        value: `${budget.tokensPerSecond}/s (${Math.round(budget.tokens)} per 30 s)`,
      },
      {
        label: 'Frame centres inside the 30 ms burst',
        value: `${capture.framesInside} (peak log-energy ${capture.burstPeakLogEnergy.toFixed(2)})`,
      },
      {
        label: 'Vowel template accuracy at this SNR',
        value: `${Math.round(accuracy.accuracy * 100)}% of ${accuracy.total} planted frames`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
