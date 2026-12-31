import {
  alertsPer10k, buildAnomalyLab, precisionAtPrevalence,
} from '../../../animations/anomaly-detection/anomalyModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The alert stream at true prevalence. Points are drawn in prevalence
// proportion (900 events), scored by the lesson Mahalanobis model, and
// gold rings alert in score order at a 1% false-positive rate. At the
// shipped 0.1% prevalence there is about one rose anomaly in the plate
// and roughly ten gold rings, almost all on mint normals: AUC 0.997,
// precision 0.085. Raise prevalence to 5% and the same scorer, same
// threshold rule, produces a mostly-true alert stream.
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
const PREVALENCE = { p5: 0.05, p1: 0.01, p01: 0.001 };
let labCache = null;
function lab() {
  if (!labCache) labCache = buildAnomalyLab({ scorer: 'mahalanobis', kind: 'point' });
  return labCache;
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let sample = [];
  let stats = null;

  const rebuild = () => {
    const data = lab();
    const prevalence = PREVALENCE[params.prevalence] ?? 0.001;
    const total = 900;
    const nAnomaly = Math.max(1, Math.round(total * prevalence));
    const r = data.results.mahalanobis;
    sample = [
      ...data.normals.slice(0, total - nAnomaly).map((p, i) => ({
        p, label: 0, score: r.normalScores[i],
      })),
      ...data.anomalies.slice(0, nAnomaly).map((p, i) => ({
        p, label: 1, score: r.anomalyScores[i],
      })),
    ];
    const alerts = sample
      .filter((d) => d.score > data.threshold)
      .sort((a, b) => b.score - a.score);
    alerts.forEach((d, i) => { d.alertRank = i; });
    stats = {
      prevalence,
      auc: r.auc,
      precision: precisionAtPrevalence(r.tpr, r.fpr, prevalence),
      ...alertsPer10k(r.tpr, r.fpr, prevalence),
      alertCount: alerts.length,
      trueAlerts: alerts.filter((d) => d.label === 1).length,
    };
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.prevalence === params.prevalence) return;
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
      const plotW = width * 0.68;
      const plotH = height * 0.78;
      const top = height * 0.12;
      const px = (x) => 24 + ((x + 5) / 10) * (plotW - 48);
      const py = (y) => top + (1 - (y + 5) / 10) * plotH;
      const t = Math.min(1, Math.max(0, (clock - 0.6) / (SECONDS - 1.2)));
      const shownAlerts = Math.floor(t * stats.alertCount);

      sample.forEach((d) => {
        context.globalAlpha = d.label ? 0.95 : 0.55;
        context.fillStyle = d.label ? palette.rose : palette.mint;
        context.beginPath();
        context.arc(px(d.p[0]), py(d.p[1]), d.label ? 3.6 : 2.4, 0, Math.PI * 2);
        context.fill();
        if (d.alertRank !== undefined && d.alertRank < shownAlerts) {
          context.globalAlpha = 0.9;
          context.strokeStyle = palette.gold;
          context.lineWidth = 1.5;
          context.beginPath();
          context.arc(px(d.p[0]), py(d.p[1]), 6.2, 0, Math.PI * 2);
          context.stroke();
        }
      });
      context.globalAlpha = 1;

      // Right strip: true vs false alerts per 10,000 events, log-ish bars
      // on a shared linear scale so the false bar can dwarf the true one.
      const rx = width * 0.74;
      const rw = width * 0.22;
      const vmax = Math.max(stats.tp, stats.fp, 1);
      context.fillStyle = palette.steel;
      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'left';
      context.fillText('alerts per 10,000 events', rx, top - 10);
      [['true', stats.tp, palette.gold], ['false', stats.fp, palette.rose]].forEach(([label, v, colour], i) => {
        const y = top + 14 + i * 44;
        context.fillStyle = palette.paper;
        context.fillText(label, rx, y);
        context.fillStyle = colour;
        context.fillRect(rx, y + 6, Math.max(2, (v / vmax) * rw), 12);
        context.fillStyle = palette.paper;
        context.fillText(v.toFixed(1), rx + Math.max(2, (v / vmax) * rw) + 6, y + 17);
      });
      context.fillStyle = palette.steel;
      context.fillText(`precision ${stats.precision.toFixed(3)}`, rx, top + 118);
      context.fillText(`AUC ${stats.auc.toFixed(3)} (never moves)`, rx, top + 138);

      context.fillStyle = palette.paper;
      context.font = `600 12px ${fontFamily}`;
      context.fillText(
        `900 events at ${(stats.prevalence * 100).toFixed(stats.prevalence < 0.01 ? 1 : 0)}% prevalence: rose is a planted anomaly, gold rings alert`,
        14,
        20,
      );
      context.fillStyle = palette.steel;
      context.fillText(
        stats.prevalence <= 0.001
          ? 'about one true anomaly in the plate, and the rings land almost entirely on normals.'
          : 'same scorer, same threshold rule: rarity was the whole problem.',
        14,
        height - 12,
      );
    },
    readouts: () => [
      {
        label: 'Precision at this prevalence',
        value: `${stats.precision.toFixed(3)} (${stats.tp.toFixed(1)} true vs ${stats.fp.toFixed(0)} false per 10k)`,
      },
      {
        label: 'AUC (prevalence-blind)',
        value: `${stats.auc.toFixed(3)} at every prevalence`,
      },
      {
        label: 'Alerts in this plate',
        value: `${stats.alertCount} rings, ${stats.trueAlerts} on a planted anomaly`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
