import terrain from '../../../config/terrain.yaml';
import { createBuffer, createProgram, createVertexArray, hexToRgb } from '../../terrain/glKit.js';
import { setSurfaceUniforms, withSurface } from '../../terrain/surfaceShader.js';
import { createRandom, createSurface, descend, measureRange, normalisedLoss } from '../../terrain/terrainModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createTraceField, pointAt } from './traceField.js';

const GROUND_VERTEX = `#version 300 es
precision highp float;
#include surface
layout(location = 0) in vec2 aPosition;
uniform mat4 uCamera;
uniform float uRelief;
out vec2 vPosition;
void main() {
  vPosition = aPosition;
  float height = (surfaceAt(aPosition).x - uRange.x) / (uRange.y - uRange.x);
  gl_Position = uCamera * vec4(aPosition.x, height * uRelief, -aPosition.y, 1.0);
}`;

const GROUND_FRAGMENT = `#version 300 es
precision highp float;
#include surface
#include isoline
in vec2 vPosition;
uniform vec3 uNight;
uniform float uRelief;
uniform float uAspect;
uniform float uPixelRatio;
out vec4 outColor;
void main() {
  vec3 surface = surfaceAt(vPosition);
  float span = uRange.y - uRange.x;
  float height = clamp((surface.x - uRange.x) / span, 0.0, 1.0);
  vec3 normal = normalize(vec3(-surface.yz * uRelief / span, 1.0));
  vec3 light = normalize(vec3(-0.55, 0.6, 0.7));
  float lit = clamp(dot(normal, light), 0.0, 1.0);
  vec3 color = rampAt(1.0 - height) * (0.35 + 0.95 * lit);
  float bands = height * 14.0;
  float line = isoline(bands, 1.1 * uPixelRatio);
  color += vec3(0.45, 0.78, 0.95) * line * (0.10 + 0.32 * lit);
  float rim = pow(1.0 - normal.z, 2.0);
  color += vec3(0.20, 0.45, 0.62) * rim * 0.35;
  vec2 edge = smoothstep(vec2(0.0), vec2(0.22), vec2(uAspect, 1.0) - abs(vPosition));
  outColor = vec4(mix(uNight, color, edge.x * edge.y), 1.0);
}`;

const ICE_LIFT = 0.006;
const HEAD_SIZE = 62;

function createGrid([columns, rows], aspect) {
  const positions = new Float32Array(columns * rows * 2);
  const indices = new Uint32Array((columns - 1) * (rows - 1) * 6);
  let cursor = 0;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const vertex = row * columns + column;
      positions[vertex * 2] = ((column / (columns - 1)) * 2 - 1) * aspect;
      positions[vertex * 2 + 1] = (row / (rows - 1)) * 2 - 1;
      if (row < rows - 1 && column < columns - 1) {
        indices.set([
          vertex, vertex + 1, vertex + columns,
          vertex + 1, vertex + columns + 1, vertex + columns,
        ], cursor);
        cursor += 6;
      }
    }
  }
  return { positions, indices };
}

export function planRuns({ surface, range, config, params, seed }) {
  const random = createRandom(seed);
  const { aspect, runs, steps, goldLoss } = config;
  const optimizer = { kind: 'momentum', rate: params.rate, beta: params.beta };
  return Array.from({ length: runs }, () => {
    const start = [(random() * 2 - 1) * aspect * 0.94, (random() * 2 - 1) * 0.94];
    const path = descend(surface, start, optimizer, steps, aspect);
    return { path, gold: normalisedLoss(surface, range, ...path[steps]) < goldLoss };
  });
}

export function createSimulation({ gl, config, palette, params: initialParams }) {
  const surface = createSurface(terrain.surface);
  const range = measureRange(surface, config.aspect, terrain.render.normaliseSamples);
  const colours = { gold: hexToRgb(palette.gold), ice: hexToRgb(palette.ice), night: hexToRgb(palette.night) };
  const ground = createProgram(gl, withSurface(GROUND_VERTEX, surface, config.ramp), withSurface(GROUND_FRAGMENT, surface, config.ramp));
  const traces = createTraceField(gl, config.runs * config.steps);
  const heads = createGlowField(gl, config.runs);
  const times = Array.from({ length: config.steps + 1 }, (_, step) => step);

  const grid = createGrid(config.grid, config.aspect);
  const gridBuffer = createBuffer(gl, grid.positions);
  const indexBuffer = createBuffer(gl, grid.indices, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
  const groundArray = createVertexArray(gl, [[0, 2, gridBuffer]], indexBuffer);

  gl.useProgram(ground.program);
  setSurfaceUniforms(gl, ground.uniform, surface, config.ramp);

  let params = initialParams;
  let seed = 7;
  let runs = [];
  let time = 0;
  let size = { width: 1, height: 1, pixelRatio: 1 };
  const orbit = createOrbit(config.camera);

  const lossAt = ([x, y]) => normalisedLoss(surface, range, x, y);

  const place = ([x, y]) => [x, lossAt([x, y]) * config.relief + ICE_LIFT, -y];
  const plan = () => {
    runs = planRuns({ surface, range, config, params, seed })
      .map((run) => ({ ...run, points: run.path.map(place), colour: run.gold ? colours.gold : colours.ice }));
    traces.load(runs, times);
  };
  plan();

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams(next) {
      params = next;
      plan();
      time = 0;
    },
    act() {
      seed += 1;
      plan();
      time = 0;
    },
    restart() { time = 0; },
    finish() { time = config.steps; },
    progress: () => time / config.steps,
    seek(fraction) { time = fraction * config.steps; },
    update(seconds) {
      time = Math.min(config.steps, time + (seconds * config.steps) / config.seconds);
      return time < config.steps;
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const width = gl.drawingBufferWidth;
      const height = gl.drawingBufferHeight;
      const view = orbit.aim({ yawOffset: Math.sin((time / config.steps) * Math.PI) * config.camera.sway });

      gl.viewport(0, 0, width, height);
      gl.clearColor(...colours.night, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(true);

      gl.useProgram(ground.program);
      gl.uniformMatrix4fv(ground.uniform.uCamera, false, view.matrix);
      gl.uniform2f(ground.uniform.uRange, range.low, range.high);
      gl.uniform1f(ground.uniform.uRelief, config.relief);
      gl.uniform1f(ground.uniform.uAspect, config.aspect);
      gl.uniform1f(ground.uniform.uPixelRatio, size.pixelRatio);
      gl.uniform3fv(ground.uniform.uNight, colours.night);
      gl.bindVertexArray(groundArray);
      gl.drawElements(gl.TRIANGLES, grid.indices.length, gl.UNSIGNED_INT, 0);

      traces.draw(view, { time, tail: config.tailSteps, width: config.traceWidth, pixelRatio: size.pixelRatio });
      heads.clear();
      runs.forEach((run) => heads.add(pointAt(run, times, time), run.colour, HEAD_SIZE));
      heads.draw(view, { pixelRatio: size.pixelRatio });
    },
    readouts() {
      const gold = runs.filter((run) => run.gold).length;
      const meanLoss = runs.reduce((sum, run) => sum + lossAt([pointAt(run, times, time)[0], -pointAt(run, times, time)[2]]), 0) / runs.length;
      return [
        { label: 'Step', value: `${Math.round(time)} of ${config.steps}` },
        { label: 'Average loss', value: (meanLoss * terrain.chart.lossScale).toFixed(2) },
        { label: 'Reach the deepest basin', value: `${Math.round((100 * gold) / runs.length)}%` },
      ];
    },
    dispose() {
      gl.deleteProgram(ground.program);
      [gridBuffer, indexBuffer].forEach((buffer) => gl.deleteBuffer(buffer));
      gl.deleteVertexArray(groundArray);
      traces.dispose();
      heads.dispose();
    },
  };
}
