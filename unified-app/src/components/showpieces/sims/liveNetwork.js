import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';
import { createDataset, createNetwork, createTrainer, lossAndGradient } from './networkModel.js';

const fieldShader = (hidden) => `#version 300 es
precision highp float;
const int H = ${hidden};
uniform vec4 uTile;
uniform float uExtent;
uniform float uPixelRatio;
uniform int uLayer;
uniform int uUnit;
uniform vec2 uW1[H];
uniform float uB1[H];
uniform float uW2[H * H];
uniform float uB2[H];
uniform float uW3[H];
uniform float uB3;
uniform vec3 uCold;
uniform vec3 uWarm;
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 p = ((gl_FragCoord.xy - uTile.xy) / uTile.zw * 2.0 - 1.0) * uExtent;
  float value;
  if (uLayer == 0) {
    value = clamp(p[uUnit], -1.0, 1.0);
  } else {
    float first[H];
    for (int i = 0; i < H; i++) first[i] = tanh(dot(uW1[i], p) + uB1[i]);
    if (uLayer == 1) {
      value = first[uUnit];
    } else {
      float second[H];
      float total = uB3;
      for (int j = 0; j < H; j++) {
        float sum = uB2[j];
        for (int i = 0; i < H; i++) sum += uW2[j * H + i] * first[i];
        second[j] = tanh(sum);
        total += uW3[j] * second[j];
      }
      value = uLayer == 2 ? second[uUnit] : tanh(total * 0.5);
    }
  }
  float strength = abs(value);
  vec3 hue = value > 0.0 ? uWarm : uCold;
  vec3 color = mix(uNight * 1.5, hue, 0.08 + 0.44 * pow(strength, 0.85));
  float slope = max(fwidth(value), 1e-5);
  if (uLayer == 3) {
    float steps = value * 5.0;
    float line = 1.0 - smoothstep(0.0, 1.2 * uPixelRatio, abs(fract(steps - 0.5) - 0.5) / max(fwidth(steps), 1e-5));
    color = mix(color, vec3(1.0), line * 0.14);
    float edge = abs(value) / slope;
    color += vec3(1.0, 0.96, 0.88) * (0.95 * exp(-edge / (1.1 * uPixelRatio)) + 0.30 * exp(-edge / (7.0 * uPixelRatio)));
  } else {
    color += vec3(1.0) * 0.55 * exp(-abs(value) / slope / uPixelRatio);
  }
  outColor = vec4(color, 1.0);
}`;

const NARROW = 640;
const FULL_CIRCLE = Math.PI * 2;

function planLayout({ width, height }, hidden) {
  const inset = 20;
  if (width < NARROW) {
    const gap = 5;
    const tile = (width - inset * 2 - gap * (hidden - 1)) / hidden;
    const rowGap = 26;
    const output = Math.min(width - inset * 2, height - inset * 2 - (tile + rowGap) * 2);
    const row = (index) => Array.from({ length: hidden }, (_, unit) => ({
      x: inset + unit * (tile + gap),
      y: inset + output + rowGap + index * (tile + rowGap),
      size: tile,
    }));
    return { vertical: true, layers: [[], row(1), row(0), [{ x: (width - output) / 2, y: inset, size: output }]] };
  }
  const gap = 8;
  const tile = Math.min(58, (height - inset * 2 - gap * (hidden - 1)) / hidden);
  const output = Math.min(height - inset * 2, width * 0.5);
  const columnHeight = tile * hidden + gap * (hidden - 1);
  const free = width - inset * 2 - output - tile * 3;
  const column = (index, count) => Array.from({ length: count }, (_, unit) => ({
    x: inset + index * (tile + free / 3),
    y: (height - columnHeight) / 2 + (hidden - count) * 0.5 * (tile + gap) + unit * (tile + gap),
    size: tile,
  }));
  return {
    vertical: false,
    layers: [
      column(0, 2),
      column(1, hidden),
      column(2, hidden),
      [{ x: width - inset - output, y: (height - output) / 2, size: output }],
    ],
  };
}

export function createSimulation({ gl, context, config, palette, params: initialParams }) {
  const { hidden } = config;
  const field = createProgram(gl, FULLSCREEN_VERTEX, fieldShader(hidden));
  const vertexArray = gl.createVertexArray();
  const night = hexToRgb(palette.night);
  let params = initialParams;
  let seed = 5;
  let net;
  let data;
  let train;
  let latest;
  let step;
  let budget;
  let clock = 0;
  let layout = null;
  let size = null;

  const begin = () => {
    data = createDataset(params.dataset, config.points, config.noise, 3);
    net = createNetwork(hidden, seed);
    train = createTrainer(net, data, config.rate);
    latest = lossAndGradient(net, data);
    step = 0;
    budget = 0;
  };
  const advance = () => {
    latest = train();
    step += 1;
  };
  begin();

  const drawConnection = (from, to, weight) => {
    if (Math.abs(weight) < 0.08) return;
    const [x1, y1, x2, y2] = layout.vertical
      ? [from.x + from.size / 2, from.y, to.x + to.size / 2, to.y + to.size]
      : [from.x + from.size, from.y + from.size / 2, to.x, to.y + to.size / 2];
    context.beginPath();
    context.moveTo(x1, y1);
    if (layout.vertical) context.bezierCurveTo(x1, (y1 + y2) / 2, x2, (y1 + y2) / 2, x2, y2);
    else context.bezierCurveTo((x1 + x2) / 2, y1, (x1 + x2) / 2, y2, x2, y2);
    context.strokeStyle = weight > 0 ? palette.gold : palette.sky;
    context.globalAlpha = Math.min(0.85, 0.10 + Math.abs(weight) * 0.22);
    context.lineWidth = Math.min(4, 0.5 + Math.abs(weight) * 0.75);
    context.stroke();
  };

  return {
    resize(next) {
      size = next;
      layout = planLayout(next, hidden);
    },
    setParams(next) {
      params = next;
      begin();
    },
    act() {
      seed += 1;
      begin();
    },
    restart: begin,
    finish() { while (step < config.maxSteps) advance(); },
    update(seconds) {
      clock += seconds;
      budget = Math.min(config.maxSteps - step, budget + seconds * config.stepsPerSecond);
      while (budget >= 1) {
        advance();
        budget -= 1;
      }
      return step < config.maxSteps - 1;
    },
    draw() {
      const { width, height, pixelRatio } = size;
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(...night, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.useProgram(field.program);
      gl.bindVertexArray(vertexArray);
      gl.uniform2fv(field.uniform.uW1, net.w1);
      gl.uniform1fv(field.uniform.uB1, net.b1);
      gl.uniform1fv(field.uniform.uW2, net.w2);
      gl.uniform1fv(field.uniform.uB2, net.b2);
      gl.uniform1fv(field.uniform.uW3, net.w3);
      gl.uniform1f(field.uniform.uB3, net.b3[0]);
      gl.uniform1f(field.uniform.uExtent, config.extent);
      gl.uniform1f(field.uniform.uPixelRatio, pixelRatio);
      gl.uniform3fv(field.uniform.uCold, hexToRgb(palette.sky));
      gl.uniform3fv(field.uniform.uWarm, hexToRgb(palette.gold));
      gl.uniform3fv(field.uniform.uNight, night);
      layout.layers.forEach((tiles, layer) => tiles.forEach((tile, unit) => {
        const box = [tile.x, height - tile.y - tile.size, tile.size, tile.size].map((value) => Math.round(value * pixelRatio));
        gl.viewport(...box);
        gl.scissor(...box);
        gl.uniform4f(field.uniform.uTile, ...box);
        gl.uniform1i(field.uniform.uLayer, layer);
        gl.uniform1i(field.uniform.uUnit, unit);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }));

      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);
      context.setLineDash([10, 5]);
      context.lineDashOffset = -clock * 26;
      const [inputs, first, second, [output]] = layout.layers;
      first.forEach((to, i) => inputs.forEach((from, axis) => drawConnection(from, to, net.w1[i * 2 + axis])));
      second.forEach((to, j) => first.forEach((from, i) => drawConnection(from, to, net.w2[j * hidden + i])));
      second.forEach((from, j) => drawConnection(from, output, net.w3[j]));
      context.setLineDash([]);
      context.globalAlpha = 1;

      const dot = Math.max(2.6, output.size / 105);
      data.forEach(({ x, y, label }) => {
        context.beginPath();
        context.arc(
          output.x + ((x / config.extent + 1) / 2) * output.size,
          output.y + ((1 - y / config.extent) / 2) * output.size,
          dot, 0, FULL_CIRCLE,
        );
        context.fillStyle = label ? '#ffd98f' : '#8fdcff';
        context.fill();
        context.strokeStyle = palette.night;
        context.lineWidth = 1.4;
        context.stroke();
      });
    },
    readouts: () => [
      { label: 'Training step', value: step.toLocaleString('en') },
      { label: 'Loss', value: latest.loss.toFixed(3) },
      { label: 'Correct', value: `${Math.round(latest.accuracy * 100)}%` },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(vertexArray);
    },
  };
}
