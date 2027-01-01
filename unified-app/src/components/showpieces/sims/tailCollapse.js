import {
  TOY, syntheticCollapse,
} from '../../../animations/data-curation-synthetic-data/dataCurationModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's exact seeded synthetic-data loop: 24 planted Zipf
// categories, gold outline for the original distribution, solid bars for
// the current generation, tail categories rose. Playback steps through
// generations 0 to 10; at the shipped 0% real mix the support falls from
// 24 to 11 categories and tail mass from 15.2% to 2.7%. Drag real mix to
// 20% and every category survives. Seeded sampling toy with a disclosed
// sharpening exponent, not a trained generator.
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
const GENERATIONS = 10;

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const realMix = Number(params.realMix ?? 0);
    const result = syntheticCollapse({ generations: GENERATIONS, realMix });
    state = { realMix, result };
  };
  rebuild();

  const generationAt = () => {
    const progress = Math.min(1, Math.max(0, (clock - 0.3) / (SECONDS - 1)));
    return Math.min(GENERATIONS, Math.floor(progress * (GENERATIONS + 1)));
  };

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.realMix === params.realMix) return;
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
      const generation = generationAt();
      const current = state.result.history[generation];
      const original = state.result.original;
      const maxP = Math.max(...original);
      const left = width * 0.07;
      const barW = (width * 0.86) / TOY.categories;
      const base = height * 0.84;
      const scale = (height * 0.58) / maxP;

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        `Generation ${generation} of ${GENERATIONS}: gold outline original, solid current, rose tail`,
        width * 0.06,
        26,
      );

      current.distribution.forEach((p, i) => {
        const x = left + i * barW;
        const tail = i >= TOY.categories / 2;
        context.fillStyle = tail ? (palette.rose ?? '#fb7185') : (palette.sky ?? '#38bdf8');
        context.globalAlpha = p > 0 ? 0.9 : 0;
        context.fillRect(x + 1, base - p * scale, barW - 3, Math.max(p * scale, p > 0 ? 1.5 : 0));
        context.globalAlpha = 0.9;
        context.strokeStyle = palette.gold;
        context.lineWidth = 1.2;
        context.strokeRect(x + 1, base - original[i] * scale, barW - 3, original[i] * scale);
      });
      context.globalAlpha = 1;
      context.strokeStyle = palette.steel;
      context.setLineDash([4, 4]);
      context.beginPath();
      context.moveTo(left + (TOY.categories / 2) * barW, height * 0.16);
      context.lineTo(left + (TOY.categories / 2) * barW, base);
      context.stroke();
      context.setLineDash([]);

      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        state.realMix > 0
          ? `${Math.round(state.realMix * 100)}% real data reseeds the tail: support ${current.support}/${TOY.categories}, tail mass ${(current.tailMass * 100).toFixed(1)}%. Seeded sampling toy, sharpening ${TOY.collapseSharpen}.`
          : `No real data: extinct categories never return. Support ${current.support}/${TOY.categories}, tail mass ${(current.tailMass * 100).toFixed(1)}% (was 15.2%). Seeded toy, not a trained generator.`,
        width * 0.06,
        height - 14,
      );
    },
    readouts: () => {
      const generation = generationAt();
      const current = state.result.history[generation];
      const end = state.result.history[GENERATIONS];
      return [
        {
          label: `Support at generation ${generation} (of ${TOY.categories} categories)`,
          value: `${current.support} live categories; generation ${GENERATIONS} ends at ${end.support}`,
        },
        {
          label: 'Tail mass vs original 15.2%',
          value: `${(current.tailMass * 100).toFixed(1)}% now, ${(end.tailMass * 100).toFixed(1)}% at generation ${GENERATIONS} (${Math.round(state.realMix * 100)}% real mix)`,
        },
        {
          label: 'Entropy vs original 3.68 bits',
          value: `${current.entropy.toFixed(2)} bits now, ${end.entropy.toFixed(2)} bits at generation ${GENERATIONS}`,
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
