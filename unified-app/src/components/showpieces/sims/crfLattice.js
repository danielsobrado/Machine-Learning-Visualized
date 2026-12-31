import {
  GOLD, HERO_EMISSIONS, LABELS, TOKENS, evaluateCorpus, forwardBackward,
  generateCorpus, independentDecode, invalidPositions, isValidBIO, viterbi,
} from '../../../animations/conditional-random-fields/crfModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's exact lattice for the hero sentence: node glow is
// the forward-backward marginal, edge width the pair marginal, the gold
// polyline the Viterbi path and rose crosses the independent argmax
// where it breaks BIO. Emissions are planted encoder stand-ins and the
// corpus readouts are the seeded synthetic corpus, disclosed in the
// caption; motion is a left-to-right reveal, numbers are exact.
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
  const corpusStats = evaluateCorpus(generateCorpus());
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const scale = Number(params.transitionScale ?? 1);
    const decoder = String(params.decoder ?? 'viterbi');
    const fb = forwardBackward(HERO_EMISSIONS, { transitionScale: scale });
    const vit = viterbi(HERO_EMISSIONS, { transitionScale: scale }).path;
    const marginal = fb.marginals.map((row) => row.indexOf(Math.max(...row)));
    const independent = independentDecode(HERO_EMISSIONS);
    const shown = decoder === 'marginal' ? marginal
      : decoder === 'independent' ? independent : vit;
    state = { scale, decoder, fb, vit, marginal, independent, shown };
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.transitionScale === params.transitionScale && next.decoder === params.decoder) return;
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
      const progress = Math.min(1, Math.max(0, (clock - 0.3) / (SECONDS - 1.2)));
      const eased = 1 - (1 - progress) ** 3;
      const reveal = eased * TOKENS.length;

      const left = width * 0.14;
      const colW = (width * 0.82) / (TOKENS.length - 1);
      const top = height * 0.2;
      const rowH = (height * 0.58) / (LABELS.length - 1);
      const x = (t) => left + t * colW;
      const y = (j) => top + j * rowH;
      const labelColors = [palette.steel, palette.mint ?? '#5fd6a8', palette.sky ?? '#7dd3fc',
        palette.gold, palette.coral ?? '#fb7185'];

      // Pair-marginal edges, revealed column by column.
      state.fb.pairMarginals.forEach((pair, t) => {
        if (reveal < t + 0.5) return;
        pair.forEach((row, i) => row.forEach((p, j) => {
          if (p < 0.02) return;
          context.strokeStyle = palette.sky ?? palette.steel;
          context.globalAlpha = 0.08 + 0.5 * p;
          context.lineWidth = 0.5 + 5 * p;
          context.beginPath();
          context.moveTo(x(t), y(i));
          context.lineTo(x(t + 1), y(j));
          context.stroke();
        }));
      });
      context.globalAlpha = 1;

      // Chosen decoder path.
      const pathColor = state.decoder === 'viterbi' ? palette.gold : palette.rose ?? '#fb7185';
      context.strokeStyle = pathColor;
      context.lineWidth = 2.5;
      context.setLineDash(state.decoder === 'viterbi' ? [] : [6, 4]);
      context.beginPath();
      state.shown.forEach((j, t) => {
        if (t === 0) context.moveTo(x(t), y(j));
        else context.lineTo(x(t), y(j));
      });
      context.stroke();
      context.setLineDash([]);

      // Nodes: glow sized by exact marginal.
      TOKENS.forEach((token, t) => {
        const shownHere = reveal >= t;
        context.fillStyle = palette.paper;
        context.globalAlpha = shownHere ? 1 : 0.25;
        context.font = `600 13px ${fontFamily}`;
        context.textAlign = 'center';
        context.fillText(token, x(t), height * 0.11);
        context.font = `11px ${fontFamily}`;
        context.fillStyle = palette.steel;
        context.fillText(LABELS[GOLD[t]], x(t), height * 0.92);
        LABELS.forEach((label, j) => {
          const p = state.fb.marginals[t][j];
          const r = 3 + 13 * p;
          context.globalAlpha = (shownHere ? 1 : 0.2) * (0.25 + 0.75 * p);
          context.fillStyle = labelColors[j];
          context.beginPath();
          context.arc(x(t), y(j), r, 0, Math.PI * 2);
          context.fill();
          if (p > 0.08 && shownHere) {
            context.globalAlpha = 1;
            context.fillStyle = palette.night;
            context.font = `600 10.5px ${fontFamily}`;
            context.fillText(p.toFixed(2), x(t), y(j) + 3.5);
          }
        });
        context.globalAlpha = 1;
      });

      // Independent argmax invalid positions get a rose cross.
      context.strokeStyle = palette.rose ?? '#fb7185';
      context.lineWidth = 2;
      invalidPositions(state.independent).forEach((t) => {
        const j = state.independent[t];
        const r = 9;
        context.beginPath();
        context.moveTo(x(t) - r, y(j) - r);
        context.lineTo(x(t) + r, y(j) + r);
        context.moveTo(x(t) + r, y(j) - r);
        context.lineTo(x(t) - r, y(j) + r);
        context.stroke();
      });

      context.textAlign = 'right';
      context.font = `12px ${fontFamily}`;
      LABELS.forEach((label, j) => {
        context.fillStyle = labelColors[j];
        context.fillText(label, left - 14, y(j) + 4);
      });
      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.font = `600 13px ${fontFamily}`;
      const title = state.decoder === 'viterbi'
        ? 'Viterbi: the best whole sequence is the gold labelling'
        : state.decoder === 'marginal'
          ? 'Marginal argmax: best per token, invalid as a sequence'
          : 'Independent argmax: locally plausible, invalid BIO';
      context.fillText(title, width * 0.05, 26);
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        'Exact marginals (node size) and pair marginals (edge width); rose crosses mark independent-argmax BIO breaks. Bottom row: gold.',
        width * 0.05, height - 14,
      );
    },
    readouts: () => {
      const pct = (v) => `${(100 * v).toFixed(1)}%`;
      const shownValid = isValidBIO(state.shown);
      return [
        {
          label: `${state.decoder} decode of the hero sentence`,
          value: `${state.shown.map((i) => LABELS[i]).join(' ')} (${shownValid ? 'valid BIO' : 'invalid BIO'})`,
        },
        {
          label: 'Seeded corpus invalid sequences (400 sequences)',
          value: `independent ${pct(corpusStats.independent.invalidRate)} · marginal ${pct(corpusStats.marginal.invalidRate)} · Viterbi ${pct(corpusStats.viterbi.invalidRate)}`,
        },
        {
          label: 'Token accuracy vs exact match (corpus)',
          value: `marginal ${pct(corpusStats.marginal.tokenAccuracy)} tokens / ${pct(corpusStats.marginal.exactMatch)} exact · Viterbi ${pct(corpusStats.viterbi.tokenAccuracy)} / ${pct(corpusStats.viterbi.exactMatch)}`,
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
