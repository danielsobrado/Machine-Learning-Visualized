import { runMetropolis } from '../../../animations/mcmc/mcmcModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The real seeded Metropolis chain wandering the two-mode posterior.
// Small proposal sd accepts constantly and never leaves the left mode;
// large sd rejects most proposals but jumps modes. Imports the lesson
// model so readouts cannot drift.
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

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let lab = null;
  const rebuild = () => { lab = runMetropolis({ proposalSd: params.proposalSd }); };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.proposalSd === params.proposalSd) return;
      params = next;
      rebuild();
    },
    restart() { clock = 0; },
    finish() { clock = 10; },
    update(seconds) { clock += seconds; return true; },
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
      const cx = width / 2;
      const cy = height / 2 - 14;
      const scale = Math.min(width / 11, height / 5.2);
      const X = (x) => cx + x * scale;
      const Y = (y) => cy - y * scale;
      // Posterior modes.
      for (const m of [-2.5, 2.5]) {
        context.beginPath();
        context.ellipse(X(m), Y(0), 1.2 * scale, 1.2 * scale, 0, 0, Math.PI * 2);
        context.fillStyle = palette.sky;
        context.globalAlpha = 0.13;
        context.fill();
        context.globalAlpha = 1;
        context.setLineDash([4, 3]);
        context.strokeStyle = palette.sky;
        context.stroke();
        context.setLineDash([]);
      }
      const revealed = Math.min(lab.chain.length, Math.floor((clock / 6) * lab.chain.length) + 1);
      // Trail.
      context.beginPath();
      for (let i = 0; i < revealed; i += 2) {
        const p = lab.chain[i];
        if (i === 0) context.moveTo(X(p[0]), Y(p[1]));
        else context.lineTo(X(p[0]), Y(p[1]));
      }
      context.strokeStyle = palette.steel;
      context.globalAlpha = 0.5;
      context.stroke();
      context.globalAlpha = 1;
      for (let i = 0; i < revealed; i += 4) {
        const p = lab.chain[i];
        context.beginPath();
        context.arc(X(Math.max(-5.4, Math.min(5.4, p[0]))), Y(Math.max(-2.4, Math.min(2.4, p[1]))), 2.4, 0, Math.PI * 2);
        context.fillStyle = p[0] > 0 ? palette.rose : palette.sky;
        context.globalAlpha = 0.55;
        context.fill();
      }
      context.globalAlpha = 1;
      const cur = lab.chain[revealed - 1];
      context.beginPath();
      context.arc(X(cur[0]), Y(cur[1]), 6, 0, Math.PI * 2);
      context.fillStyle = palette.gold;
      context.shadowColor = palette.gold;
      context.shadowBlur = 12;
      context.fill();
      context.shadowBlur = 0;

      context.font = `600 12px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText('seeded Metropolis chain on the two-mode posterior · gold is the current draw', 14, 20);
      context.fillStyle = palette.steel;
      context.fillText('small proposal: accepts, crawls, one mode · large proposal: rejects, jumps modes', 14, height - 10);
    },
    readouts: () => [
      { label: 'Acceptance', value: `${(lab.acceptance * 100).toFixed(0)}%` },
      { label: 'ESS (x)', value: lab.ess.toFixed(0) },
      { label: 'Right-mode share (truth 50%)', value: `${(lab.rightShare * 100).toFixed(0)}%` },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
