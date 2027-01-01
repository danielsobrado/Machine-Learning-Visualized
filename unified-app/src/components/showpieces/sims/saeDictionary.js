import {
  TOY, evaluateSae, featurePlane, oracleTopKFvu, toyData, trainSae,
} from '../../../animations/sparse-autoencoders/saeModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's real SAE dictionary learning to align with the
// planted feature directions. Gold rays are the 18 planted features
// (ground truth, shown for grading only -- training never sees them),
// blue rays are decoder directions interpolating from initialisation
// to the trained dictionary (playback easing, not a training
// trajectory), rose rays are dead latents that never fire on the
// eval set. Directions are projected onto the planted set's top two
// principal components; short rays point out of that plane. The
// variant control retrains the lesson model at the same seeds and
// budget: dense reconstructs without recovering, TopK recovers and
// strands dead latents, width 72 splits features and strands more.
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
const VARIANTS = {
  dense: { label: 'Dense (λ = 0)', config: { lambda: 0 } },
  l1: { label: 'L1 λ = 0.3', config: { lambda: 0.3 } },
  topk2: { label: 'TopK k = 2', config: { topK: 2 } },
  wide: { label: 'Width 72, TopK k = 3', config: { width: 72, topK: 3 } },
};

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const { dirs, evaluation } = toyData();
  const plane = featurePlane(dirs);
  const trueL0 = evaluation.a.reduce((sum, v) => sum + (v > 0 ? 1 : 0), 0) / evaluation.count;
  const oracleK2 = oracleTopKFvu(2);
  const cache = new Map();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const id = VARIANTS[params.variant] ? params.variant : 'topk2';
    if (!cache.has(id)) {
      const trained = trainSae(VARIANTS[id].config);
      cache.set(id, { trained, metrics: evaluateSae(trained) });
    }
    state = { id, ...cache.get(id) };
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.variant === params.variant) return;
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
      const eased = progress * progress * (3 - 2 * progress);
      const cx = width * 0.5;
      const cy = height * 0.44;
      const scale = Math.min(width, height) * 0.34;
      const ray = (v) => {
        const [px, py] = plane.project(v);
        return [cx + px * scale, cy - py * scale];
      };

      context.strokeStyle = palette.steel;
      context.globalAlpha = 0.35;
      context.lineWidth = 1;
      context.beginPath();
      context.arc(cx, cy, scale, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 1;

      // Planted features: the ground truth the dictionary is graded on.
      context.strokeStyle = palette.gold;
      context.lineWidth = 2.4;
      context.globalAlpha = 0.9;
      for (const f of dirs) {
        const [x2, y2] = ray(f);
        context.beginPath();
        context.moveTo(cx, cy);
        context.lineTo(x2, y2);
        context.stroke();
      }
      context.globalAlpha = 1;

      // Decoder directions, initialisation easing into trained.
      const { sae } = state.trained;
      const initial = state.trained.initialDec;
      for (let j = 0; j < sae.width; j += 1) {
        const dir = [];
        let n = 0;
        for (let k = 0; k < TOY.dims; k += 1) {
          const v = initial[j * TOY.dims + k] * (1 - eased)
            + sae.wDec[j * TOY.dims + k] * eased;
          dir.push(v);
          n += v * v;
        }
        n = Math.sqrt(n);
        if (!(n > 0)) throw new Error('saeDictionary: interpolated direction collapsed');
        const unit = dir.map((v) => v / n);
        const [x2, y2] = ray(unit);
        const dead = state.metrics.fired[j] === 0;
        context.strokeStyle = dead ? palette.rose : palette.sky;
        context.globalAlpha = dead ? 0.85 : 0.55;
        context.lineWidth = 1.3;
        context.beginPath();
        context.moveTo(cx, cy);
        context.lineTo(x2, y2);
        context.stroke();
        context.beginPath();
        context.arc(x2, y2, 2, 0, Math.PI * 2);
        context.fillStyle = dead ? palette.rose : palette.sky;
        context.fill();
      }
      context.globalAlpha = 1;

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `${VARIANTS[state.id].label}: decoder directions (blue, dead rose) learning the planted features (gold)`,
        width * 0.05, 26,
      );
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      const m = state.metrics;
      const lines = [
        `FVU ${(m.fvu * 100).toFixed(2)}% at L0 ${m.l0.toFixed(2)}; recovery ${m.recoveryMean.toFixed(3)} mean best cosine, ${m.recovered90}/${TOY.features} planted features above 0.9 (ground truth, eval only).`,
        `Dead latents ${m.dead}/${m.width}; splitting ${m.splitMean.toFixed(1)} latents per feature above cos 0.7; magnitude slope ${m.slopeMean.toFixed(2)}.`,
        state.id === 'dense'
          ? 'Dense reconstructs almost perfectly and names almost nothing: switch to TopK and watch blue rays snap onto gold.'
          : 'Switch variants: dense hides the failure inside FVU, width 72 splits features and strands dead capacity.',
        'Real SAE from the lesson model (same seeds and budget); motion is playback easing from init to trained, not a training trajectory.',
      ];
      lines.forEach((line, index) => {
        context.fillText(line, width * 0.05, height - 62 + index * 17);
      });
    },
    readouts: () => {
      const m = state.metrics;
      return [
        {
          label: 'Recovery against planted ground truth',
          value: `${VARIANTS[state.id].label}: ${m.recoveryMean.toFixed(3)} mean best cosine, ${m.recovered90}/${TOY.features} features above 0.9; dense control scores 0.792 with 1/${TOY.features} above 0.9 at FVU 0.02%`,
        },
        {
          label: 'Reconstruction beside its L0 price',
          value: `FVU ${(m.fvu * 100).toFixed(2)}% at L0 ${m.l0.toFixed(2)} (true mean L0 ${trueL0.toFixed(2)}); oracle true-code truncation at k=2 leaves FVU ${(oracleK2 * 100).toFixed(1)}%`,
        },
        {
          label: 'Dead and split capacity',
          value: `${m.dead}/${m.width} latents never fire on ${TOY.evalCount.toLocaleString()} eval samples; ${m.splitMean.toFixed(1)} latents per planted feature above cos 0.7; magnitude slope ${m.slopeMean.toFixed(2)}`,
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
