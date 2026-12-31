import {
  CLEAN, CORRUPTED, TOY, copyingAccuracy, forward,
} from '../../../animations/mech-interp-circuits/circuitsModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's real attention from the final position of D A B E A,
// computed by the constructed 3-head transformer at the chosen intervention.
// Gold arcs are the primary induction head, violet the backup: ablate the
// primary and the violet arc to the B position thickens as the backup
// sharpens -- the hydra effect, measured. Arc reveal is playback, not a
// model process; the weights are hand-wired, not trained.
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
const MODES = {
  intact: { sequence: CLEAN, ablate: [] },
  'no-primary': { sequence: CLEAN, ablate: ['primary'] },
  'no-both': { sequence: CLEAN, ablate: ['primary', 'backup'] },
  corrupted: { sequence: CORRUPTED, ablate: [] },
};

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let run = null;
  let accuracy = null;
  let mode = MODES.intact;

  const rebuild = () => {
    mode = MODES[params.mode] ?? MODES.intact;
    run = forward(mode.sequence, { ablate: mode.ablate });
    accuracy = copyingAccuracy({ ablate: mode.ablate });
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.mode === params.mode) return;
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
      const tokenX = (i) => width * (0.14 + i * 0.18);
      const tokenY = height * 0.74;
      const arc = (to, lift, weight, colour) => {
        const x1 = tokenX(4); const x2 = tokenX(to);
        context.strokeStyle = colour;
        context.globalAlpha = (0.2 + weight * 0.8) * progress;
        context.lineWidth = 0.6 + weight * 10;
        context.beginPath();
        context.moveTo(x1, tokenY - 30);
        context.quadraticCurveTo((x1 + x2) / 2, tokenY - 30 - lift, x2, tokenY - 30);
        context.stroke();
        context.globalAlpha = 1;
      };
      run.heads.primary.attention[4].forEach((weight, j) => {
        arc(j, height * (0.16 + (4 - j) * 0.055), weight, palette.gold);
      });
      run.heads.backup.attention[4].forEach((weight, j) => {
        arc(j, height * (0.09 + (4 - j) * 0.055), weight, palette.violet ?? '#a78bfa');
      });
      context.font = `600 20px ${fontFamily}`;
      context.textAlign = 'center';
      mode.sequence.forEach((token, i) => {
        context.fillStyle = i === 2 ? palette.gold : i === 4 ? (palette.violet ?? '#a78bfa') : palette.paper;
        context.fillText(TOY.tokens[token], tokenX(i), tokenY + 8);
        context.font = `12px ${fontFamily}`;
        context.fillStyle = palette.steel;
        context.fillText(i === 2 ? 'source' : i === 4 ? 'query' : `pos ${i}`, tokenX(i), tokenY + 30);
        context.font = `600 20px ${fontFamily}`;
      });
      context.textAlign = 'left';
      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.fillText('Attention from the final A: gold primary induction head, violet backup', width * 0.07, 26);
      context.fillStyle = palette.steel;
      context.font = `12px ${fontFamily}`;
      context.fillText(
        `Constructed 3-head toy, not trained. Prediction ${TOY.tokens[run.prediction]}, logit(B) - logit(A) = ${run.logitDiff.toFixed(2)}. Ablate the primary and the violet backup arc thickens.`,
        width * 0.07,
        height - 14,
      );
    },
    readouts: () => [
      {
        label: 'Logit difference logit(B) - logit(A), canonical prompt',
        value: `${run.logitDiff.toFixed(2)} (predicts ${TOY.tokens[run.prediction]})`,
      },
      {
        label: 'Backup attention to the B source position',
        value: `${Math.round(run.heads.backup.attention[4][2] * 100)}% (primary ${Math.round(run.heads.primary.attention[4][2] * 100)}%)`,
      },
      {
        label: 'Copying accuracy, 224 seeded prompts, same inputs per mode',
        value: `${Math.round(accuracy.accuracy * 100)}% (mean logit diff ${accuracy.meanLogitDiff.toFixed(2)})`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
