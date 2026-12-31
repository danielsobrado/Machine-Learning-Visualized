import {
  buildLtrLab, ndcgOfRanking, rankedDocs,
} from '../../../animations/learning-to-rank/ltrModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's real ranked lists for the hero held-out query:
// ideal, the three graded-label objectives (or naive / clipped-IPS / IPS
// click models), and the logging policy that produced the clicks. Tile
// colour is graded relevance; every NDCG readout is computed by the
// lesson model on the seeded held-out queries. Motion is a top-down
// reveal; numbers are exact.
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
  const lab = buildLtrLab();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const source = String(params.source ?? 'graded');
    const columns = source === 'clicks'
      ? [
        { title: 'Ideal', list: lab.heroLists.ideal },
        { title: 'Naive clicks', list: lab.heroLists.clickNaive },
        {
          title: 'Clipped IPS',
          list: {
            ranked: rankedDocs(lab.clicks.clipped.w, lab.hero),
            ndcg5: ndcgOfRanking(rankedDocs(lab.clicks.clipped.w, lab.hero).map((d) => d.rel), 5),
          },
        },
        { title: 'IPS clicks', list: lab.heroLists.clickIps },
        { title: 'Logging policy', list: lab.heroLists.logging },
      ]
      : [
        { title: 'Ideal', list: lab.heroLists.ideal },
        { title: 'Pointwise', list: lab.heroLists.pointwise },
        { title: 'Pairwise', list: lab.heroLists.pairwise },
        { title: 'LambdaRank', list: lab.heroLists.lambdarank },
        { title: 'Logging policy', list: lab.heroLists.logging },
      ];
    state = { source, columns };
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.source === params.source) return;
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
      const reveal = eased * 12;

      const gradeColors = [palette.steel, palette.sky ?? '#7dd3fc', palette.gold, palette.mint ?? '#5fd6a8'];
      const colW = width / state.columns.length;
      const top = height * 0.2;
      const rowH = (height * 0.68) / 12;

      state.columns.forEach((column, c) => {
        const cx = colW * (c + 0.5);
        context.textAlign = 'center';
        context.fillStyle = palette.paper;
        context.font = `600 13px ${fontFamily}`;
        context.fillText(column.title, cx, height * 0.09);
        context.fillStyle = palette.steel;
        context.font = `11px ${fontFamily}`;
        context.fillText(`hero NDCG@5 ${column.list.ndcg5.toFixed(3)}`, cx, height * 0.14);
        column.list.ranked.forEach((doc, r) => {
          const shown = reveal >= r;
          context.globalAlpha = (shown ? 1 : 0.15) * (r < 5 ? 0.95 : 0.45);
          context.fillStyle = gradeColors[doc.rel];
          const w = colW * 0.78;
          context.beginPath();
          context.roundRect(cx - w / 2, top + r * rowH, w, rowH * 0.78, 3);
          context.fill();
          if (shown) {
            context.globalAlpha = 1;
            context.fillStyle = palette.night;
            context.font = `600 10.5px ${fontFamily}`;
            context.fillText(
              `${r + 1}. ${String.fromCharCode(65 + doc.id)} · grade ${doc.rel}`,
              cx, top + r * rowH + rowH * 0.55,
            );
          }
        });
        context.globalAlpha = 1;
      });

      context.textAlign = 'left';
      context.fillStyle = palette.paper;
      context.font = `600 13px ${fontFamily}`;
      context.fillText(
        state.source === 'clicks'
          ? 'Naive clicks learn the logging policy; IPS divides it out'
          : 'Same scorer, same data: the objective prices the swaps',
        width * 0.04, 24,
      );
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        'Hero held-out news query from the lesson model; tile colour is graded relevance 0-3, faded rows sit below position 5.',
        width * 0.04, height - 12,
      );
    },
    readouts: () => {
      const f3 = (v) => v.toFixed(3);
      if (state.source === 'clicks') {
        return [
          {
            label: 'Held-out NDCG@5, click-trained models',
            value: `naive ${f3(lab.clicks.naive.test.ndcg5)} · clipped IPS ${f3(lab.clicks.clipped.test.ndcg5)} · IPS ${f3(lab.clicks.ips.test.ndcg5)} · oracle ${f3(lab.clicks.oracle.test.ndcg5)}`,
          },
          {
            label: 'Popularity weight (true weight 0)',
            value: `naive ${lab.clicks.naive.w[3].toFixed(3)} · IPS ${lab.clicks.ips.w[3].toFixed(3)}`,
          },
          {
            label: 'Logging policy hero list',
            value: `NDCG@5 ${f3(lab.heroLists.logging.ndcg5)} against ideal 1.000`,
          },
        ];
      }
      return [
        {
          label: 'Held-out NDCG@5 by objective (300 queries)',
          value: `pointwise ${f3(lab.objectives.pointwise.test.ndcg5)} · pairwise ${f3(lab.objectives.pairwise.test.ndcg5)} · LambdaRank ${f3(lab.objectives.lambdarank.test.ndcg5)}`,
        },
        {
          label: 'Popularity weight (true weight 0, planted grade-1 correlation)',
          value: `pointwise ${lab.objectives.pointwise.w[3].toFixed(3)} · pairwise ${lab.objectives.pairwise.w[3].toFixed(3)} · LambdaRank ${lab.objectives.lambdarank.w[3].toFixed(3)}`,
        },
        {
          label: 'Traffic weighting trade (LambdaRank)',
          value: `traffic NDCG@5 ${f3(lab.weighting.query.test.trafficNdcg5)} to ${f3(lab.weighting.traffic.test.trafficNdcg5)}, macro ${f3(lab.weighting.query.test.ndcg5)} to ${f3(lab.weighting.traffic.test.ndcg5)}`,
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
