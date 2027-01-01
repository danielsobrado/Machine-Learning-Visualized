import {
  TOY, buildMaeLab, maskSet, predictImage, reconstructionLoss,
} from '../../../animations/masked-autoencoding/maeModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's planted patch image: visible patches solid, masked
// patches first dark, then filled by the shape feature's reconstruction as
// playback runs. At the shipped 75% masking the shape feature beats texture
// copying on the paired sweep and the downstream probe is 0.987; drag to
// 15% and texture copying wins while the probe sits at chance. Planted
// patches and exact predictor arithmetic, not a trained ViT. Reveal order
// is playback, not a model process.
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
const LAB = buildMaeLab();

function patchColour(value) {
  const t = Math.max(-1, Math.min(1, value / 2.5));
  const mix = (from, to) => Math.round(from + (to - from) * Math.abs(t));
  return t >= 0
    ? `rgb(${mix(248, 217)},${mix(250, 119)},${mix(252, 6)})`
    : `rgb(${mix(248, 37)},${mix(250, 99)},${mix(252, 235)})`;
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const ratio = Number(params.maskingRatio ?? 0.75);
    const masked = maskSet(LAB.hero.permutation, ratio);
    const predicted = predictImage(LAB.hero.x, masked);
    const nearest = LAB.sweep.reduce((best, row) => (
      Math.abs(row.ratio - ratio) < Math.abs(best.ratio - ratio) ? row : best
    ), LAB.sweep[0]);
    state = {
      ratio,
      masked,
      predicted,
      nearest,
      textureLoss: reconstructionLoss(predicted.texturePrediction, LAB.hero.x, masked),
      shapeLoss: reconstructionLoss(predicted.shapePrediction, LAB.hero.x, masked),
    };
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.maskingRatio === params.maskingRatio) return;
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
      const cell = Math.min(width * 0.62, height * 0.72) / TOY.grid;
      const originX = width * 0.06;
      const originY = height * 0.16;
      const maskedOrder = LAB.hero.permutation.slice(0, state.masked.size);
      const revealed = new Set(maskedOrder.slice(0, Math.ceil(progress * maskedOrder.length)));

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `Planted patches at ${Math.round(state.ratio * 100)}% masking: solid visible, outlined masked, filled = shape reconstruction`,
        width * 0.06,
        26,
      );

      for (let i = 0; i < TOY.patches; i += 1) {
        const x = originX + (i % TOY.grid) * cell;
        const y = originY + Math.floor(i / TOY.grid) * cell;
        const masked = state.masked.has(i);
        context.globalAlpha = masked && !revealed.has(i) ? 0.25 : 0.95;
        context.fillStyle = masked && !revealed.has(i)
          ? palette.steel
          : patchColour(masked ? state.predicted.shapePrediction[i] : LAB.hero.x[i]);
        context.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        if (masked) {
          context.globalAlpha = 0.9;
          context.strokeStyle = palette.gold;
          context.lineWidth = 1.4;
          context.strokeRect(x + 1, y + 1, cell - 2, cell - 2);
        }
      }
      context.globalAlpha = 1;
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      const lines = [
        `Sweep at ${Math.round(state.nearest.ratio * 100)}%: texture MSE ${state.nearest.textureMse.toFixed(2)} vs shape MSE ${state.nearest.shapeMse.toFixed(2)}`,
        `Rewarded feature: ${state.nearest.chosen}; downstream probe ${state.nearest.chosenProbe.toFixed(3)}`,
        state.nearest.chosen === 'texture'
          ? 'Copying neighbours wins reconstruction; the probe stays at chance.'
          : 'Copying starves; shape wins and the probe carries the class.',
        'Planted toy, exact predictors, not a trained ViT.',
      ];
      lines.forEach((line, index) => {
        context.fillText(line, originX + TOY.grid * cell + width * 0.04, originY + 20 + index * 22);
      });
      context.fillText(
        `This image: texture MSE ${state.textureLoss.toFixed(2)} vs shape MSE ${state.shapeLoss.toFixed(2)} on masked patches.`,
        width * 0.06,
        height - 14,
      );
    },
    readouts: () => [
      {
        label: 'Rewarded feature at this masking ratio (paired sweep)',
        value: `${state.nearest.chosen} (texture MSE ${state.nearest.textureMse.toFixed(3)}, shape MSE ${state.nearest.shapeMse.toFixed(3)} at ${Math.round(state.nearest.ratio * 100)}% masking)`,
      },
      {
        label: 'Downstream linear probe on the rewarded feature',
        value: `${state.nearest.chosenProbe.toFixed(3)} (chance near 0.50 while texture wins, 0.987 at 75%, 0.792 at 95%)`,
      },
      {
        label: 'Visible patches the encoder runs on',
        value: `${state.nearest.visible} of 64 in the toy; 49 of 196 at 75% on a patch-16 ViT, attention pairs down 16x`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
