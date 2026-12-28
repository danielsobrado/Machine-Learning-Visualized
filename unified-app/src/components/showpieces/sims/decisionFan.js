import { buildJevLab, softmax } from '../../../animations/jev-decision-models/jevModel.js';
import { FULLSCREEN_VERTEX, createBuffer, createProgram, createVertexArray, hexToRgb } from '../../terrain/glKit.js';
import { createRandom } from '../../terrain/terrainModel.js';

// One shared state fans out in parallel to three typed heads. Bars are one
// illustrative state's distributions (logits in showpieces.yaml); readouts
// are measured by the lesson's trained toy pointer scorer on held-out
// synthetic decisions. This is not TypeSafe's Jev: its internals are closed.
const HEADS = [
  { id: 'choice', label: 'Choice · department', colour: 'ice', options: ['billing', 'technical', 'account', 'other'] },
  { id: 'score', label: 'Score · urgency 1–5', colour: 'gold', options: ['1', '2', '3', '4', '5'] },
  { id: 'noul', label: 'Noul · customer angry?', colour: 'rose', options: ['yes', 'no'] },
];

const FIELD_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec3 uNight;
uniform vec3 uGlow;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float glow = exp(-length((uv - vec2(0.14, 0.5)) * vec2(1.6, 1.1)) * 3.2);
  vec3 color = uNight * (0.9 + 0.35 * uv.x) + uGlow * glow * 0.35;
  vec2 grid = abs(fract(uv * vec2(36.0, 20.0)) - 0.5);
  float line = 1.0 - smoothstep(0.46, 0.5, max(grid.x, grid.y));
  color += vec3(0.45, 0.65, 0.85) * line * 0.05;
  outColor = vec4(color, 1.0);
}`;

const POINT_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
layout(location = 1) in vec3 aState;
uniform float uPixelRatio;
uniform vec3 uColours[3];
out vec3 vColour;
out float vAlpha;
void main() {
  gl_Position = vec4(aPosition * 2.0 - 1.0, 0.0, 1.0);
  vColour = uColours[int(aState.x + 0.5)];
  vAlpha = aState.y;
  gl_PointSize = (5.0 + 5.0 * aState.z) * uPixelRatio;
}`;

const POINT_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vColour;
in float vAlpha;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.35, 0.75, r);
  float halo = pow(max(0.0, 1.0 - r), 2.0);
  outColor = vec4(mix(vColour, vec3(1.0), core * 0.7), (core * 0.9 + halo * 0.45) * vAlpha);
}`;

const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

export function headDistributions(config, params) {
  return HEADS.map((head) => {
    const logits = [...config.logits[head.id]];
    if (head.id === 'choice' && params.extraOptions > 0) {
      logits.push(...Array(params.extraOptions).fill(config.extraLogit));
    }
    const probs = softmax(logits, params.temperature);
    const shown = probs.slice(0, head.options.length);
    return { ...head, probs: shown, extraMass: probs.slice(head.options.length).reduce((s, v) => s + v, 0), top: Math.max(...shown) };
  });
}

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const dots = createProgram(gl, POINT_VERTEX, POINT_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const random = createRandom(config.seed);
  const count = config.particles;
  const seeds = Array.from({ length: count }, () => ({
    head: Math.floor(random() * 3),
    phase: random(),
    speed: 0.75 + random() * 0.5,
    jitter: (random() - 0.5) * 0.05,
    size: random(),
  }));
  const positions = new Float32Array(count * 2);
  const states = new Float32Array(count * 3);
  const positionBuffer = createBuffer(gl, positions.byteLength, gl.DYNAMIC_DRAW);
  const stateBuffer = createBuffer(gl, states.byteLength, gl.DYNAMIC_DRAW);
  const dotArray = createVertexArray(gl, [[0, 2, positionBuffer], [1, 3, stateBuffer]]);
  const colours = HEADS.flatMap((head) => hexToRgb(palette[head.colour]));

  let params = initialParams;
  let size = null;
  let clock = 0;
  let heads = headDistributions(config, params);
  let lab = buildJevLab(params);

  const headY = (i) => [0.78, 0.5, 0.22][i];
  const place = (seed) => {
    const t = (seed.phase + clock * config.flowSpeed * seed.speed) % 1;
    const gate = heads[seed.head].top >= params.threshold;
    // State node -> head -> gate -> act lane (right) or escalate lane (bottom).
    const stops = gate
      ? [[0.13, 0.5], [0.42, headY(seed.head)], [0.72, headY(seed.head)], [0.97, headY(seed.head)]]
      : [[0.13, 0.5], [0.42, headY(seed.head)], [0.72, headY(seed.head)], [0.9, 0.06]];
    const segment = Math.min(2, Math.floor(t * 3));
    const local = ease(t * 3 - segment);
    const [x0, y0] = stops[segment];
    const [x1, y1] = stops[segment + 1];
    return {
      x: lerp(x0, x1, local),
      y: lerp(y0, y1, local) + seed.jitter * Math.sin(t * Math.PI),
      alpha: Math.sin(Math.min(1, t * 1.15) * Math.PI) ** 0.5,
    };
  };

  const refresh = () => {
    heads = headDistributions(config, params);
    lab = buildJevLab(params);
  };

  return {
    resize(next) { size = next; },
    setParams(next) { params = next; refresh(); },
    restart() { clock = 0; },
    finish() { clock = 2.5; },
    update(seconds) { clock += seconds; return true; },
    draw() {
      const { width, height, pixelRatio } = size;
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.disable(gl.BLEND);
      gl.useProgram(field.program);
      gl.bindVertexArray(emptyArray);
      gl.uniform2f(field.uniform.uResolution, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform3fv(field.uniform.uNight, hexToRgb(palette.night));
      gl.uniform3fv(field.uniform.uGlow, hexToRgb(palette.sky));
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      seeds.forEach((seed, i) => {
        const p = place(seed);
        positions[i * 2] = p.x;
        positions[i * 2 + 1] = p.y;
        states[i * 3] = seed.head;
        states[i * 3 + 1] = p.alpha;
        states[i * 3 + 2] = seed.size;
      });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(dots.program);
      gl.bindVertexArray(dotArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
      gl.bindBuffer(gl.ARRAY_BUFFER, stateBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, states);
      gl.uniform1f(dots.uniform.uPixelRatio, pixelRatio);
      gl.uniform3fv(dots.uniform.uColours, colours);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.disable(gl.BLEND);

      // Overlay: labels, probability bars and the abstention gate.
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);
      const X = (u) => u * width;
      const Y = (v) => (1 - v) * height;
      context.font = `600 12px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'center';
      context.fillText('shared state', X(0.13), Y(0.5) - 26);
      context.beginPath();
      context.arc(X(0.13), Y(0.5), 13, 0, Math.PI * 2);
      context.fillStyle = palette.sky;
      context.fill();
      context.strokeStyle = '#ffffff';
      context.lineWidth = 2;
      context.stroke();

      heads.forEach((head, i) => {
        const y = Y(headY(i));
        const colour = palette[head.colour];
        context.textAlign = 'left';
        context.fillStyle = palette.paper;
        context.fillText(head.label, X(0.3), y - 30);
        const barX = X(0.74);
        const barW = X(0.22);
        let cursor = barX;
        head.probs.forEach((p, k) => {
          const w = Math.max(1, p * barW);
          context.fillStyle = k === head.probs.indexOf(head.top) ? colour : palette.steel;
          context.globalAlpha = k === head.probs.indexOf(head.top) ? 0.95 : 0.45;
          context.fillRect(cursor, y - 9, w, 18);
          cursor += w;
        });
        if (head.extraMass > 0.001) {
          context.globalAlpha = 0.8;
          context.fillStyle = palette.rose;
          context.fillRect(cursor, y - 9, head.extraMass * barW, 18);
        }
        context.globalAlpha = 1;
        context.fillStyle = palette.paper;
        const winner = head.options[head.probs.indexOf(head.top)];
        context.fillText(`${winner} ${(head.top * 100).toFixed(0)}%`, barX, y + 26);
        // Gate marker: gold when acting, rose when escalating.
        context.beginPath();
        context.arc(X(0.72), y, 6, 0, Math.PI * 2);
        context.fillStyle = head.top >= params.threshold ? palette.gold : palette.rose;
        context.fill();
      });
      context.textAlign = 'center';
      context.fillStyle = palette.rose;
      context.fillText('escalate', X(0.9), Y(0.06) + 22);
      context.fillStyle = palette.gold;
      context.fillText(`act if confidence ≥ ${params.threshold.toFixed(2)}`, X(0.85), 18);
    },
    readouts: () => [
      { label: 'Held-out accuracy', value: `${(lab.current.accuracy * 100).toFixed(0)}%` },
      { label: 'Log loss / ECE', value: `${lab.current.logLoss.toFixed(2)} / ${lab.calibration.ece.toFixed(3)}` },
      { label: 'Coverage at threshold', value: `${(lab.abstain.coverage * 100).toFixed(0)}% act · cost ${lab.abstain.expectedCost.toFixed(2)}` },
    ],
    dispose() {
      [field, dots].forEach(({ program }) => gl.deleteProgram(program));
      [positionBuffer, stateBuffer].forEach((buffer) => gl.deleteBuffer(buffer));
      [emptyArray, dotArray].forEach((array) => gl.deleteVertexArray(array));
    },
  };
}
