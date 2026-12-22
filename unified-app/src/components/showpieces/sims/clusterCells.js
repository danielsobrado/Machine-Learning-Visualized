import { assign, assignmentChanges, inertia, updateCentroids } from '../../../animations/k-means/kMeansModel.js';
import { FULLSCREEN_VERTEX, createBuffer, createProgram, createVertexArray, hexToRgb } from '../../terrain/glKit.js';
import { createRandom } from '../../terrain/terrainModel.js';

const MAX_CLUSTERS = 8;
const COLOUR_NAMES = ['ice', 'gold', 'rose', 'mint', 'violet', 'coral', 'sky', 'steel'];

const CELL_FRAGMENT = `#version 300 es
precision highp float;
const int MAX = ${MAX_CLUSTERS};
uniform vec2 uResolution;
uniform float uScale;
uniform float uPixelRatio;
uniform int uCount;
uniform vec2 uCentres[MAX];
uniform vec3 uColours[MAX];
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 p = (gl_FragCoord.xy - uResolution * 0.5) / uScale;
  float nearest = 1e9;
  float second = 1e9;
  vec2 home = vec2(0.0);
  vec2 rival = vec2(0.0);
  vec3 hue = uNight;
  for (int i = 0; i < uCount; i++) {
    float d = distance(p, uCentres[i]);
    if (d < nearest) {
      second = nearest;
      rival = home;
      nearest = d;
      home = uCentres[i];
      hue = uColours[i];
    } else if (d < second) {
      second = d;
      rival = uCentres[i];
    }
  }
  // Distance to the bisector between the two closest centres, in pixels.
  float wall = (second * second - nearest * nearest) / max(2.0 * distance(home, rival), 1e-4) * uScale / uPixelRatio;
  vec3 color = mix(uNight, hue, 0.10 + 0.24 * exp(-nearest * 2.4));
  float rings = nearest * 11.0;
  float ring = 1.0 - smoothstep(0.0, 1.0, abs(fract(rings - 0.5) - 0.5) / fwidth(rings) / uPixelRatio);
  color += hue * ring * 0.17 * exp(-nearest * 1.2);
  color += hue * 0.42 * exp(-wall / 7.0) + vec3(0.8, 0.93, 1.0) * 0.55 * exp(-wall / 0.9);
  outColor = vec4(color, 1.0);
}`;

const POINT_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
layout(location = 1) in vec2 aState;
uniform vec2 uResolution;
uniform float uScale;
uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uColours[${MAX_CLUSTERS}];
out vec3 vColour;
out float vFlash;
void main() {
  gl_Position = vec4(aPosition * uScale / uResolution * 2.0, 0.0, 1.0);
  vFlash = exp(-max(0.0, uTime - aState.y) * 3.2) * step(0.0, uTime - aState.y);
  vColour = uColours[int(aState.x + 0.5)];
  gl_PointSize = (7.0 + 9.0 * vFlash) * uPixelRatio;
}`;

const POINT_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vColour;
in float vFlash;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float radius = mix(0.58, 0.40, vFlash);
  float core = 1.0 - smoothstep(radius - 0.16, radius, r);
  float halo = vFlash * pow(max(0.0, 1.0 - r), 2.0);
  outColor = vec4(mix(vColour, vec3(1.0), 0.15 + 0.75 * vFlash), core * 0.92 + halo * 0.6);
}`;

export function createBlobs({ blobs, points, dataSeed }) {
  const random = createRandom(dataSeed);
  const gaussian = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  return blobs.flatMap(([x, y, along, across, angle, share]) => (
    Array.from({ length: Math.round(points * share) }, () => {
      const u = gaussian() * along;
      const v = gaussian() * across;
      return [x + u * Math.cos(angle) - v * Math.sin(angle), y + u * Math.sin(angle) + v * Math.cos(angle)];
    })
  ));
}

export function createSimulation({ gl, context, config, palette, params: initialParams }) {
  const points = createBlobs(config);
  const colours = COLOUR_NAMES.flatMap((name) => hexToRgb(palette[name]));
  const cells = createProgram(gl, FULLSCREEN_VERTEX, CELL_FRAGMENT);
  const dots = createProgram(gl, POINT_VERTEX, POINT_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const positionBuffer = createBuffer(gl, new Float32Array(points.flat()));
  const state = new Float32Array(points.length * 2);
  const stateBuffer = createBuffer(gl, state.byteLength, gl.DYNAMIC_DRAW);
  const dotArray = createVertexArray(gl, [[0, 2, positionBuffer], [1, 2, stateBuffer]]);

  let params = initialParams;
  let seed = 3;
  let size = null;
  let clock = 0;
  let phase;
  let phaseTime;
  let iteration;
  let switched;
  let centres;
  let previous;
  let assignments;
  let trails;

  const recolour = (next) => {
    switched = assignments ? assignmentChanges(assignments, next) : points.length;
    next.forEach((cluster, index) => {
      if (!assignments || assignments[index] !== cluster) {
        const wave = Math.hypot(points[index][0] - centres[cluster][0], points[index][1] - centres[cluster][1]);
        state[index * 2 + 1] = clock + Math.min(1, wave) * config.assignSeconds;
      }
      state[index * 2] = cluster;
    });
    assignments = next;
    gl.bindBuffer(gl.ARRAY_BUFFER, stateBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, state);
  };

  const begin = (starts) => {
    centres = starts;
    previous = starts;
    trails = starts.map((start) => [start]);
    assignments = null;
    iteration = 0;
    phase = 'assign';
    phaseTime = 0;
    recolour(assign(points, centres));
  };
  const randomStarts = () => {
    const random = createRandom(seed);
    return Array.from({ length: params.clusters }, () => [...points[Math.floor(random() * points.length)]]);
  };
  begin(randomStarts());

  // Returns false once an assignment pass changes nothing.
  const nextPhase = () => {
    phaseTime = 0;
    if (phase === 'assign') {
      if (iteration > 0 && switched === 0) return false;
      previous = centres;
      centres = updateCentroids(points, assignments, centres);
      trails.forEach((trail, index) => trail.push(centres[index]));
      iteration += 1;
      phase = 'move';
      return true;
    }
    phase = 'assign';
    recolour(assign(points, centres));
    return iteration < config.maxIterations;
  };

  const shownCentres = () => {
    if (phase !== 'move') return centres;
    const t = Math.min(1, phaseTime / config.moveSeconds);
    const eased = 1 - (1 - t) ** 3;
    return centres.map((centre, index) => centre.map((value, axis) => (
      previous[index][axis] + (value - previous[index][axis]) * eased
    )));
  };
  const scale = () => Math.min(size.width / (config.aspect * 2), size.height / 2);

  return {
    resize(next) { size = next; },
    setParams(next) {
      params = next;
      begin(randomStarts());
    },
    act() {
      seed += 1;
      begin(randomStarts());
    },
    restart() { begin(randomStarts()); },
    finish() { while (nextPhase()); clock += 10; },
    pointer(kind, point) {
      if (kind !== 'up') return false;
      const target = [(point.x - size.width / 2) / scale(), (size.height / 2 - point.y) / scale()];
      const [closest] = assign([target], centres);
      begin(centres.map((centre, index) => (index === closest ? target : centre)));
      return true;
    },
    update(seconds) {
      clock += seconds;
      phaseTime += seconds;
      const length = phase === 'assign' ? config.assignSeconds * 1.6 : config.moveSeconds;
      return phaseTime < length || nextPhase();
    },
    draw() {
      const { width, height, pixelRatio } = size;
      const moving = shownCentres();
      const packed = new Float32Array(MAX_CLUSTERS * 2);
      packed.set(moving.flat());
      const pixelScale = scale() * pixelRatio;
      const resolution = [gl.drawingBufferWidth, gl.drawingBufferHeight];

      gl.viewport(0, 0, ...resolution);
      gl.disable(gl.BLEND);
      gl.useProgram(cells.program);
      gl.bindVertexArray(emptyArray);
      gl.uniform2f(cells.uniform.uResolution, ...resolution);
      gl.uniform1f(cells.uniform.uScale, pixelScale);
      gl.uniform1f(cells.uniform.uPixelRatio, pixelRatio);
      gl.uniform1i(cells.uniform.uCount, moving.length);
      gl.uniform2fv(cells.uniform.uCentres, packed);
      gl.uniform3fv(cells.uniform.uColours, colours);
      gl.uniform3fv(cells.uniform.uNight, hexToRgb(palette.night));
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(dots.program);
      gl.uniform2f(dots.uniform.uResolution, ...resolution);
      gl.uniform1f(dots.uniform.uScale, pixelScale);
      gl.uniform1f(dots.uniform.uTime, clock);
      gl.uniform1f(dots.uniform.uPixelRatio, pixelRatio);
      gl.uniform3fv(dots.uniform.uColours, colours);
      gl.bindVertexArray(dotArray);
      gl.drawArrays(gl.POINTS, 0, points.length);

      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);
      const place = ([x, y]) => [width / 2 + x * scale(), height / 2 - y * scale()];
      moving.forEach((centre, index) => {
        const colour = palette[COLOUR_NAMES[index]];
        const path = [...trails[index].slice(0, phase === 'move' ? -1 : undefined), centre].map(place);
        context.lineJoin = 'round';
        context.beginPath();
        path.forEach(([x, y], step) => (step ? context.lineTo(x, y) : context.moveTo(x, y)));
        context.strokeStyle = palette.night;
        context.lineWidth = 6;
        context.stroke();
        context.strokeStyle = '#ffffff';
        context.lineWidth = 2.2;
        context.stroke();
        path.slice(0, -1).forEach(([x, y]) => {
          context.beginPath();
          context.arc(x, y, 3, 0, Math.PI * 2);
          context.fillStyle = '#ffffff';
          context.fill();
        });
        const [x, y] = path[path.length - 1];
        context.beginPath();
        context.arc(x, y, 12, 0, Math.PI * 2);
        context.fillStyle = palette.night;
        context.fill();
        context.strokeStyle = '#ffffff';
        context.lineWidth = 2.5;
        context.stroke();
        context.beginPath();
        context.arc(x, y, 5.5, 0, Math.PI * 2);
        context.fillStyle = colour;
        context.fill();
      });
    },
    readouts: () => [
      { label: 'Round', value: String(iteration) },
      { label: 'Points that switched', value: switched.toLocaleString('en') },
      { label: 'Total squared distance', value: inertia(points, assignments, centres).toFixed(1) },
    ],
    dispose() {
      [cells, dots].forEach(({ program }) => gl.deleteProgram(program));
      [positionBuffer, stateBuffer].forEach((buffer) => gl.deleteBuffer(buffer));
      [emptyArray, dotArray].forEach((array) => gl.deleteVertexArray(array));
    },
  };
}
