import { buildEmLab, responsibilities } from '../../../animations/em-gaussian-mixtures/emModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Exact EM breathing through its own snapshots: ellipses move and reshape
// iteration by iteration, points take responsibility colours, and the
// log-likelihood trace along the bottom only ever climbs. Imports the
// lesson model so readouts cannot drift from the page.
const FIELD_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float vignette = exp(-length(uv - 0.5) * 1.4);
  vec3 color = uNight * (0.85 + 0.5 * vignette);
  vec2 grid = abs(fract(uv * vec2(40.0, 24.0)) - 0.5);
  float line = 1.0 - smoothstep(0.46, 0.5, max(grid.x, grid.y));
  color += vec3(0.45, 0.65, 0.85) * line * 0.045;
  outColor = vec4(color, 1.0);
}`;

const lerp = (a, b, t) => a + (b - a) * t;

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const colors = [palette.sky, palette.rose, palette.mint, palette.gold, palette.violet];
  let params = initialParams;
  let size = null;
  let clock = 0;
  let lab = null;

  const rebuild = () => {
    lab = buildEmLab({
      dataset: params.dataset,
      k: Math.round(params.components),
      covarianceType: params.covarianceType,
    });
  };
  rebuild();

  const snapshotAt = () => {
    const snaps = lab.fit.snapshots;
    const span = Math.max(snaps.length - 1, 1);
    const progress = Math.min(clock / config.seconds, 1);
    const at = progress * span;
    const i = Math.min(Math.floor(at), span - 1);
    const t = Math.min(at - i, 1);
    const from = snaps[i];
    const to = snaps[Math.min(i + 1, span)];
    return {
      progress,
      weights: from.weights.map((w, j) => lerp(w, to.weights[j], t)),
      means: from.means.map((m, j) => [lerp(m[0], to.means[j][0], t), lerp(m[1], to.means[j][1], t)]),
      covs: from.covs.map((cov, j) => cov.map((row, a) => row.map((v, b) => lerp(v, to.covs[j][a][b], t)))),
      logLik: lerp(from.logLik, to.logLik, t),
    };
  };

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.dataset === params.dataset
        && next.covarianceType === params.covarianceType
        && next.components === params.components) return;
      params = next;
      clock = 0;
      rebuild();
    },
    restart() { clock = 0; },
    finish() { clock = config.seconds; },
    update(seconds) { clock += seconds; return clock < config.seconds + 1.5; },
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
      const plotH = height - 86;
      const px = (x) => width / 2 + x * (width / 7.2);
      const py = (y) => 30 + plotH / 2 - y * (plotH / 5.6);
      const snap = snapshotAt();
      const resp = responsibilities(lab.points, snap.weights, snap.means, snap.covs);

      lab.points.forEach((p, i) => {
        const top = resp[i].indexOf(Math.max(...resp[i]));
        context.beginPath();
        context.arc(px(p[0]), py(p[1]), 2 + 2.2 * resp[i][top], 0, Math.PI * 2);
        context.fillStyle = colors[top % colors.length];
        context.globalAlpha = 0.25 + 0.7 * resp[i][top];
        context.fill();
      });
      context.globalAlpha = 1;

      snap.means.forEach((mean, j) => {
        const cov = snap.covs[j];
        const tr = cov[0][0] + cov[1][1];
        const det = cov[0][0] * cov[1][1] - cov[0][1] ** 2;
        const disc = Math.sqrt(Math.max(0, (tr / 2) ** 2 - det));
        const rx = 2 * Math.sqrt(Math.max(tr / 2 + disc, 1e-9)) * (width / 7.2);
        const ry = 2 * Math.sqrt(Math.max(tr / 2 - disc, 1e-9)) * (plotH / 5.6);
        const angle = -0.5 * Math.atan2(2 * cov[0][1], cov[0][0] - cov[1][1]);
        context.beginPath();
        context.ellipse(px(mean[0]), py(mean[1]), Math.max(rx, 2), Math.max(ry, 2), angle, 0, Math.PI * 2);
        context.strokeStyle = colors[j % colors.length];
        context.lineWidth = 2;
        context.shadowColor = colors[j % colors.length];
        context.shadowBlur = 7;
        context.stroke();
        context.shadowBlur = 0;
        context.beginPath();
        context.arc(px(mean[0]), py(mean[1]), 3.6, 0, Math.PI * 2);
        context.fillStyle = colors[j % colors.length];
        context.fill();
      });

      // Log-likelihood trace: only ever climbs.
      const trace = lab.fit.trace;
      const lo = Math.min(...trace);
      const hi = Math.max(...trace);
      const base = height - 28;
      context.beginPath();
      trace.forEach((v, i) => {
        const x = 44 + (i / Math.max(trace.length - 1, 1)) * (width - 88);
        const y = base - ((v - lo) / Math.max(hi - lo, 1e-9)) * 40;
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.strokeStyle = palette.steel;
      context.globalAlpha = 0.45;
      context.lineWidth = 1.4;
      context.stroke();
      context.globalAlpha = 1;
      const upto = Math.max(1, Math.floor(snap.progress * (trace.length - 1)));
      context.beginPath();
      for (let i = 0; i <= upto; i += 1) {
        const x = 44 + (i / Math.max(trace.length - 1, 1)) * (width - 88);
        const y = base - ((trace[i] - lo) / Math.max(hi - lo, 1e-9)) * 40;
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.strokeStyle = palette.gold;
      context.lineWidth = 2;
      context.stroke();

      context.font = `600 12px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(`iteration ${(snap.progress * lab.fit.iterations).toFixed(0)} of ${lab.fit.iterations} · log-lik ${snap.logLik.toFixed(1)}`, 14, 20);
      context.fillStyle = palette.steel;
      context.fillText('ellipse = 2 sd · opacity = responsibility confidence · gold trace = log-likelihood, monotone', 14, height - 8);
    },
    readouts: () => [
      { label: 'ARI vs planted labels', value: lab.ari.toFixed(3) },
      { label: 'Log-likelihood', value: lab.fit.logLik.toFixed(1) },
      { label: 'BIC picks k', value: `${lab.bicPick} (truth ${lab.trueK})` },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
