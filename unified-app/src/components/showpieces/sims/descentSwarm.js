import terrain from '../../../config/terrain.yaml';
import { createBuffer, createProgram, createVertexArray, hexToRgb } from '../../terrain/glKit.js';
import { setSurfaceUniforms, withSurface } from '../../terrain/surfaceShader.js';
import { createRandom, createSurface, descend, measureRange, normalisedLoss } from '../../terrain/terrainModel.js';
import { orbitMatrix } from './camera.js';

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

const TRACE_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aFrom;
layout(location = 1) in vec4 aTo;
layout(location = 2) in float aGold;
uniform mat4 uCamera;
uniform vec2 uViewport;
uniform float uWidth;
uniform float uTime;
uniform float uTail;
out float vGlow;
out float vGold;
out float vSide;
vec4 place(vec4 p) { return uCamera * vec4(p.x, p.z + 0.006, -p.y, 1.0); }
void main() {
  float along = float(gl_VertexID & 1);
  float side = float(gl_VertexID >> 1) * 2.0 - 1.0;
  float reached = clamp(uTime - aFrom.w, 0.0, 1.0);
  vec4 head = mix(aFrom, aTo, reached);
  vec4 a = place(aFrom);
  vec4 b = place(head);
  vec2 direction = (b.xy / b.w - a.xy / a.w) * uViewport;
  vec2 across = length(direction) > 1e-4 ? normalize(vec2(-direction.y, direction.x)) : vec2(0.0);
  vec4 position = along > 0.5 ? b : a;
  position.xy += across * side * uWidth / uViewport * position.w * 2.0;
  gl_Position = reached > 0.0 ? position : vec4(2.0, 2.0, 2.0, 1.0);
  float age = uTime - mix(aFrom.w, head.w, along);
  vGlow = 0.16 + 0.84 * pow(clamp(1.0 - age / uTail, 0.0, 1.0), 1.6);
  vGold = aGold;
  vSide = side;
}`;

const TRACE_FRAGMENT = `#version 300 es
precision highp float;
in float vGlow;
in float vGold;
in float vSide;
uniform vec3 uGold;
uniform vec3 uIce;
out vec4 outColor;
void main() {
  float core = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
  outColor = vec4(mix(uIce, uGold, vGold), vGlow * core * 0.85);
}`;

const HEAD_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aHead;
uniform mat4 uCamera;
uniform float uSize;
out float vGold;
void main() {
  gl_Position = uCamera * vec4(aHead.x, aHead.z + 0.012, -aHead.y, 1.0);
  gl_PointSize = uSize / gl_Position.w;
  vGold = aHead.w;
}`;

const HEAD_FRAGMENT = `#version 300 es
precision highp float;
in float vGold;
uniform vec3 uGold;
uniform vec3 uIce;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.22, 0.34, r);
  float halo = pow(max(0.0, 1.0 - r), 2.4) * 0.55;
  vec3 color = mix(uIce, uGold, vGold);
  outColor = vec4(mix(color, vec3(1.0), core * 0.65), core + halo);
}`;

const FLOATS_PER_SEGMENT = 9;
const DRAG_YAW = 0.006;
const DRAG_PITCH = 0.005;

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
  const trace = createProgram(gl, TRACE_VERTEX, TRACE_FRAGMENT);
  const heads = createProgram(gl, HEAD_VERTEX, HEAD_FRAGMENT);

  const grid = createGrid(config.grid, config.aspect);
  const gridBuffer = createBuffer(gl, grid.positions);
  const indexBuffer = createBuffer(gl, grid.indices, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
  const groundArray = createVertexArray(gl, [[0, 2, gridBuffer]], indexBuffer);
  const segmentCount = config.runs * config.steps;
  const segmentBuffer = createBuffer(gl, segmentCount * FLOATS_PER_SEGMENT * 4, gl.DYNAMIC_DRAW);
  const stride = FLOATS_PER_SEGMENT * 4;
  const traceArray = createVertexArray(gl, [
    [0, 4, segmentBuffer, 1, stride, 0],
    [1, 4, segmentBuffer, 1, stride, 16],
    [2, 1, segmentBuffer, 1, stride, 32],
  ]);
  const headData = new Float32Array(config.runs * 4);
  const headBuffer = createBuffer(gl, headData.byteLength, gl.DYNAMIC_DRAW);
  const headArray = createVertexArray(gl, [[0, 4, headBuffer]]);

  gl.useProgram(ground.program);
  setSurfaceUniforms(gl, ground.uniform, surface, config.ramp);

  let params = initialParams;
  let seed = 7;
  let runs = [];
  let time = 0;
  let size = { width: 1, height: 1, pixelRatio: 1 };
  let { yaw, pitch } = config.camera;
  let grabbed = null;

  const lossAt = ([x, y]) => normalisedLoss(surface, range, x, y);

  const plan = () => {
    runs = planRuns({ surface, range, config, params, seed });
    const data = new Float32Array(segmentCount * FLOATS_PER_SEGMENT);
    let cursor = 0;
    runs.forEach(({ path, gold }) => {
      const heights = path.map((point) => lossAt(point) * config.relief);
      for (let step = 0; step < config.steps; step += 1) {
        data.set([
          ...path[step], heights[step], step,
          ...path[step + 1], heights[step + 1], step + 1,
          gold ? 1 : 0,
        ], cursor);
        cursor += FLOATS_PER_SEGMENT;
      }
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, segmentBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
  };
  plan();

  const headPoint = ({ path }) => {
    const step = Math.min(config.steps - 1, Math.floor(time));
    const mix = time - step;
    return path[step].map((value, axis) => value + (path[step + 1][axis] - value) * mix);
  };

  return {
    resize(next) { size = next; },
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
    pointer(kind, point) {
      if (kind === 'down') grabbed = point;
      if (kind === 'up' || kind === 'cancel') grabbed = null;
      if (kind !== 'move' || !grabbed) return false;
      yaw -= (point.x - grabbed.x) * DRAG_YAW;
      pitch = Math.min(config.camera.maxPitch, Math.max(config.camera.minPitch, pitch + (point.y - grabbed.y) * DRAG_PITCH));
      grabbed = point;
      return true;
    },
    draw() {
      const width = gl.drawingBufferWidth;
      const height = gl.drawingBufferHeight;
      const aspect = width / height;
      const { distance, target, fieldOfView, sway } = config.camera;
      const camera = orbitMatrix({
        yaw: yaw + Math.sin((time / config.steps) * Math.PI) * sway,
        pitch,
        target,
        fieldOfView,
        aspect,
        distance: distance * Math.max(1, config.camera.fitAspect / aspect),
      });

      gl.viewport(0, 0, width, height);
      gl.clearColor(...colours.night, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(true);

      gl.useProgram(ground.program);
      gl.uniformMatrix4fv(ground.uniform.uCamera, false, camera);
      gl.uniform2f(ground.uniform.uRange, range.low, range.high);
      gl.uniform1f(ground.uniform.uRelief, config.relief);
      gl.uniform1f(ground.uniform.uAspect, config.aspect);
      gl.uniform1f(ground.uniform.uPixelRatio, size.pixelRatio);
      gl.uniform3fv(ground.uniform.uNight, colours.night);
      gl.bindVertexArray(groundArray);
      gl.drawElements(gl.TRIANGLES, grid.indices.length, gl.UNSIGNED_INT, 0);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.useProgram(trace.program);
      gl.uniformMatrix4fv(trace.uniform.uCamera, false, camera);
      gl.uniform2f(trace.uniform.uViewport, width, height);
      gl.uniform1f(trace.uniform.uWidth, config.traceWidth * size.pixelRatio);
      gl.uniform1f(trace.uniform.uTime, time);
      gl.uniform1f(trace.uniform.uTail, config.tailSteps);
      gl.uniform3fv(trace.uniform.uGold, colours.gold);
      gl.uniform3fv(trace.uniform.uIce, colours.ice);
      gl.bindVertexArray(traceArray);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, segmentCount);

      runs.forEach((run, index) => {
        const point = headPoint(run);
        headData.set([point[0], point[1], lossAt(point) * config.relief, run.gold ? 1 : 0], index * 4);
      });
      gl.bindBuffer(gl.ARRAY_BUFFER, headBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, headData);
      gl.useProgram(heads.program);
      gl.uniformMatrix4fv(heads.uniform.uCamera, false, camera);
      gl.uniform1f(heads.uniform.uSize, 62 * size.pixelRatio);
      gl.uniform3fv(heads.uniform.uGold, colours.gold);
      gl.uniform3fv(heads.uniform.uIce, colours.ice);
      gl.bindVertexArray(headArray);
      gl.drawArrays(gl.POINTS, 0, runs.length);
      gl.depthMask(true);
    },
    readouts() {
      const gold = runs.filter((run) => run.gold).length;
      const meanLoss = runs.reduce((sum, run) => sum + lossAt(headPoint(run)), 0) / runs.length;
      return [
        { label: 'Step', value: `${Math.round(time)} of ${config.steps}` },
        { label: 'Average loss', value: (meanLoss * terrain.chart.lossScale).toFixed(2) },
        { label: 'Reach the deepest basin', value: `${Math.round((100 * gold) / runs.length)}%` },
      ];
    },
    dispose() {
      [ground, trace, heads].forEach(({ program }) => gl.deleteProgram(program));
      [gridBuffer, indexBuffer, segmentBuffer, headBuffer].forEach((buffer) => gl.deleteBuffer(buffer));
      [groundArray, traceArray, headArray].forEach((array) => gl.deleteVertexArray(array));
    },
  };
}
