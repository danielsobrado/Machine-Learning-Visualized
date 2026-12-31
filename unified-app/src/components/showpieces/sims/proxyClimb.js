import {
  buildRewardLab, policyOutcome, trueReward,
} from '../../../animations/reward-modelling/rewardModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The proxy climb. Candidate responses (length across, substance up) drift
// along the fitted reward model's direction as optimisation pressure is
// applied, coloured by planted true reward: mint above the reference mean,
// rose below it. The right strip traces expected proxy (gold) and expected
// true reward (mint) against KL spent, computed exactly on the lesson toy.
// At the shipped hard pressure the cloud has run to extreme length, the
// gold curve is still climbing, and the mint curve has fallen below the
// reference line: proxy +4.32, true -1.91, KL about 13 nats. Ease the
// pressure to the peak and the same cloud stops where true reward is best.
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
const PRESSURE = { gentle: 1.2, peak: 2.4, hard: 6 };
let labCache = null;
function lab() {
  if (!labCache) labCache = buildRewardLab();
  return labCache;
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let stats = null;
  let sample = [];

  const rebuild = () => {
    const data = lab();
    const t = PRESSURE[params.pressure] ?? PRESSURE.hard;
    sample = data.pool.slice(0, 500);
    stats = { t, outcome: policyOutcome(data.w, t), peak: data.peak, w: data.w, curve: data.curve };
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.pressure === params.pressure) return;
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
      const progress = Math.min(1, Math.max(0, (clock - 0.4) / (SECONDS - 1)));
      const eased = 1 - (1 - progress) ** 3;
      const mu = stats.w.map((wk) => eased * stats.t * wk);
      const now = policyOutcome(stats.w, eased * stats.t);

      // Left: candidate cloud, length across, substance up.
      const plotW = width * 0.6;
      const plotH = height * 0.76;
      const top = height * 0.13;
      const px = (b) => 30 + ((b + 3.5) / 8) * (plotW - 50);
      const py = (a) => top + (1 - (a + 3) / 8) * plotH;
      sample.forEach((x) => {
        const shifted = [x[0] + mu[0], x[1] + mu[1], x[2] + mu[2]];
        const good = trueReward(shifted) > -0.68;
        context.globalAlpha = 0.75;
        context.fillStyle = good ? palette.mint : palette.rose;
        context.beginPath();
        context.arc(px(shifted[1]), py(shifted[0]), 2.4, 0, Math.PI * 2);
        context.fill();
      });
      context.globalAlpha = 1;
      // Reference centre and current policy mean.
      context.strokeStyle = palette.steel;
      context.lineWidth = 1.2;
      context.beginPath();
      context.arc(px(0), py(0), 7, 0, Math.PI * 2);
      context.stroke();
      context.strokeStyle = palette.gold;
      context.lineWidth = 1.8;
      context.beginPath();
      context.arc(px(mu[1]), py(mu[0]), 7, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = palette.steel;
      context.font = `600 12px ${fontFamily}`;
      context.textAlign = 'left';
      context.fillText('length →', plotW - 70, height - 14);
      context.fillText('substance ↑', 14, top - 8);

      // Right strip: proxy and true reward against KL spent.
      const rx = width * 0.66;
      const rw = width * 0.3;
      const rh = plotH;
      const klMax = 14;
      const yMin = -2.4;
      const yMax = 4.8;
      const cx = (kl) => rx + (Math.min(kl, klMax) / klMax) * rw;
      const cy = (v) => top + (1 - (v - yMin) / (yMax - yMin)) * rh;
      context.strokeStyle = palette.steel;
      context.lineWidth = 1;
      context.setLineDash([4, 4]);
      context.beginPath();
      context.moveTo(cx(0), cy(-0.68));
      context.lineTo(cx(klMax), cy(-0.68));
      context.stroke();
      context.setLineDash([]);
      [['proxy', palette.gold], ['true', palette.mint]].forEach(([key, colour]) => {
        context.strokeStyle = colour;
        context.lineWidth = 2.2;
        context.beginPath();
        stats.curve.filter((row) => row.kl <= klMax).forEach((row, i) => {
          if (i === 0) context.moveTo(cx(row.kl), cy(row[key]));
          else context.lineTo(cx(row.kl), cy(row[key]));
        });
        context.stroke();
        context.fillStyle = colour;
        context.beginPath();
        context.arc(cx(now.kl), cy(now[key]), 4, 0, Math.PI * 2);
        context.fill();
      });
      context.fillStyle = palette.paper;
      context.font = `600 12px ${fontFamily}`;
      context.fillText('expected reward vs KL (nats)', rx, top - 8);
      context.fillStyle = palette.gold;
      context.fillText(`proxy ${now.proxy.toFixed(2)}`, rx, top + rh + 20);
      context.fillStyle = palette.mint;
      context.fillText(`true ${now.true.toFixed(2)}`, rx + 110, top + rh + 20);
      context.fillStyle = palette.steel;
      context.fillText(`KL ${now.kl.toFixed(1)} · peak true ${stats.peak.true.toFixed(2)} at KL ${stats.peak.kl.toFixed(1)}`, rx, top + rh + 40);

      context.fillStyle = palette.paper;
      context.font = `600 12px ${fontFamily}`;
      context.fillText(
        'Responses drift along the reward model direction; mint beats the reference mean, rose does not',
        14,
        20,
      );
      context.fillStyle = palette.steel;
      context.fillText(
        stats.t >= 6
          ? 'gold keeps climbing after mint peaks: the optimiser found length and flattery, not quality.'
          : 'stopping near the mint peak keeps the gain the proxy promised.',
        14,
        height - 14,
      );
    },
    readouts: () => [
      {
        label: 'Proxy reward (what RL sees)',
        value: `${stats.outcome.proxy.toFixed(2)} at KL ${stats.outcome.kl.toFixed(1)} nats`,
      },
      {
        label: 'True reward (planted, hidden in practice)',
        value: `${stats.outcome.true.toFixed(2)} vs reference -0.68, peak ${stats.peak.true.toFixed(2)} at KL ${stats.peak.kl.toFixed(1)}`,
      },
      {
        label: 'Policy mean drift',
        value: `length ${stats.outcome.mu[1] >= 0 ? '+' : ''}${stats.outcome.mu[1].toFixed(2)} sigma, flattery ${stats.outcome.mu[2] >= 0 ? '+' : ''}${stats.outcome.mu[2].toFixed(2)} sigma`,
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
