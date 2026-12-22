import {
  attentionMatrix,
  buildTokenProjections,
  entropy,
} from '../../../animations/self-attention/selfAttentionModel.js';
import { createBuffer, createProgram, createVertexArray, hexToRgb } from '../../terrain/glKit.js';

const RIBBON_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aEnds;
layout(location = 1) in vec2 aWidths;
layout(location = 2) in vec4 aStyle;
uniform vec2 uSize;
uniform vec2 uRows;
uniform float uSegments;
out vec2 vUv;
out vec4 vStyle;
void main() {
  float t = float(gl_VertexID >> 1) / uSegments;
  float side = float(gl_VertexID & 1);
  float ease = t * t * (3.0 - 2.0 * t);
  float centre = mix(aEnds.x, aEnds.y, ease);
  float width = mix(aWidths.x, aWidths.y, t);
  vec2 position = vec2(centre + (side - 0.5) * width, mix(uRows.x, uRows.y, t));
  gl_Position = vec4(position.x / uSize.x * 2.0 - 1.0, 1.0 - position.y / uSize.y * 2.0, 0.0, 1.0);
  vUv = vec2(side, t);
  vStyle = aStyle;
}`;

const RIBBON_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vStyle;
uniform float uTime;
uniform float uLength;
out vec4 outColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(cell), hash(cell + vec2(1, 0)), f.x), mix(hash(cell + vec2(0, 1)), hash(cell + vec2(1, 1)), f.x), f.y);
}
void main() {
  float across = abs(vUv.x - 0.5) * 2.0;
  float body = 1.0 - smoothstep(0.82, 1.0, across);
  vec2 stream = vec2(vUv.x * 5.0, vUv.y * uLength - uTime);
  float streak = noise(vec2(stream.x * 2.2, stream.y * 0.8)) * 0.6 + noise(vec2(stream.x * 5.0, stream.y * 2.1)) * 0.4;
  float spark = smoothstep(0.66, 0.9, noise(vec2(stream.x * 3.0, stream.y * 3.4)));
  float ends = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
  vec3 color = vStyle.rgb * (0.42 + 0.75 * streak) + vec3(1.0) * spark * 0.38;
  float rim = smoothstep(0.55, 0.95, across) * 0.35;
  outColor = vec4(color + vStyle.rgb * rim, body * vStyle.a * (0.55 + 0.45 * ends));
}`;

const FLOATS = 10;
const WORD_COLOURS = ['steel', 'gold', 'mint', 'violet', 'rose'];

export function planRibbons(weights, { width, barShare }) {
  const count = weights.length;
  const slot = width / count;
  const bar = slot * barShare;
  const received = weights[0].map((_, key) => weights.reduce((sum, row) => sum + row[key], 0));
  const widest = Math.max(...received);
  const keyCursor = received.map((total, key) => slot * (key + 0.5) - ((total / widest) * bar) / 2);
  const ribbons = [];
  weights.forEach((row, query) => {
    let queryCursor = slot * (query + 0.5) - bar / 2;
    row.forEach((weight, key) => {
      const keyWidth = (weight / widest) * bar;
      const queryWidth = weight * bar;
      ribbons.push({
        query,
        key,
        weight,
        keyCentre: keyCursor[key] + keyWidth / 2,
        queryCentre: queryCursor + queryWidth / 2,
        keyWidth,
        queryWidth,
      });
      keyCursor[key] += keyWidth;
      queryCursor += queryWidth;
    });
  });
  return ribbons;
}

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const projections = buildTokenProjections();
  const words = projections.map(({ token }) => token);
  const colours = WORD_COLOURS.map((name) => hexToRgb(palette[name]));
  const ribbon = createProgram(gl, RIBBON_VERTEX, RIBBON_FRAGMENT);
  const data = new Float32Array(words.length ** 2 * FLOATS);
  const buffer = createBuffer(gl, data.byteLength, gl.DYNAMIC_DRAW);
  const vertexArray = createVertexArray(gl, [
    [0, 4, buffer, 1, FLOATS * 4, 0],
    [1, 2, buffer, 1, FLOATS * 4, 16],
    [2, 4, buffer, 1, FLOATS * 4, 24],
  ]);

  let params = initialParams;
  let size = null;
  let clock = 0;
  const rows = () => attentionMatrix({
    projections,
    temperature: params.temperature,
    causal: params.mask === 'causal',
  });
  let target = rows();
  let shown = target.map(({ weights }) => [...weights]);
  let focus = words.map(() => 1);

  const ease = (amount) => {
    shown = shown.map((row, query) => row.map((value, key) => value + (target[query].weights[key] - value) * amount));
    focus = focus.map((value, query) => {
      const wanted = params.query === 'all' || words[query] === params.query ? 1 : config.dimmed;
      return value + (wanted - value) * amount;
    });
  };
  ease(1);

  return {
    resize(next) { size = next; },
    setParams(next) {
      params = next;
      target = rows();
    },
    restart() {},
    finish() { ease(1); },
    update(seconds) {
      clock += seconds;
      ease(1 - Math.exp(-seconds * config.easing));
      return true;
    },
    draw() {
      const { width, height, pixelRatio } = size;
      const top = 74;
      const bottom = height - 78;
      const ribbons = planRibbons(shown, { width, barShare: config.barShare });
      ribbons.forEach(({ query, key, keyCentre, queryCentre, keyWidth, queryWidth }, index) => {
        data.set([keyCentre, queryCentre, 0, 0, keyWidth, queryWidth, ...colours[key], focus[query]], index * FLOATS);
      });

      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clearColor(...hexToRgb(palette.night), 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(ribbon.program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      gl.uniform2f(ribbon.uniform.uSize, width, height);
      gl.uniform2f(ribbon.uniform.uRows, top, bottom);
      gl.uniform1f(ribbon.uniform.uSegments, config.segments);
      gl.uniform1f(ribbon.uniform.uTime, clock * config.flowSpeed * 8);
      gl.uniform1f(ribbon.uniform.uLength, height / 38);
      gl.bindVertexArray(vertexArray);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (config.segments + 1) * 2, ribbons.length);

      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      const wordSize = Math.min(24, Math.max(15, width / 38));
      const slot = width / words.length;
      const bar = slot * config.barShare;
      words.forEach((word, index) => {
        const x = slot * (index + 0.5);
        const keyRibbons = ribbons.filter(({ key }) => key === index);
        const keyBar = keyRibbons.reduce((sum, { keyWidth }) => sum + keyWidth, 0);
        context.font = `680 ${wordSize}px ${fontFamily}`;
        context.globalAlpha = 1;
        context.fillStyle = palette[WORD_COLOURS[index]];
        context.fillRect(x - keyBar / 2, top - 8, keyBar, 5);
        context.fillText(word, x, top - 32);
        context.globalAlpha = 0.35 + 0.65 * focus[index];
        context.fillStyle = palette.paper;
        context.fillText(word, x, bottom + 40);
        ribbons.filter(({ query }) => query === index).forEach(({ key, queryCentre, queryWidth }) => {
          context.fillStyle = palette[WORD_COLOURS[key]];
          context.fillRect(queryCentre - queryWidth / 2, bottom + 3, queryWidth, 7);
        });
        if (focus[index] > 0.6 && params.query !== 'all') {
          context.font = `620 13px ${fontFamily}`;
          ribbons.filter(({ query, weight }) => query === index && weight * bar > 30).forEach(({ queryCentre, weight }) => {
            context.fillStyle = palette.night;
            context.fillText(`${Math.round(weight * 100)}%`, queryCentre, bottom - 12);
          });
        }
      });
      context.globalAlpha = 1;
    },
    readouts() {
      const index = Math.max(0, words.indexOf(params.query));
      const all = params.query === 'all';
      const strongest = target
        .map((row, query) => ({ query, key: row.winnerIndex, weight: row.weights[row.winnerIndex] }))
        .filter(({ query }) => all || query === index)
        .reduce((best, row) => (row.weight > best.weight ? row : best));
      const bits = target
        .filter((_, query) => all || query === index)
        .reduce((sum, row, _, list) => sum + entropy(row.weights) / Math.LN2 / list.length, 0);
      return [
        { label: 'Strongest link', value: `${words[strongest.query]} to ${words[strongest.key]}` },
        { label: 'Weight', value: `${Math.round(strongest.weight * 100)}%` },
        { label: 'Spread', value: `${bits.toFixed(2)} bits` },
      ];
    },
    dispose() {
      gl.deleteProgram(ribbon.program);
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vertexArray);
    },
  };
}
