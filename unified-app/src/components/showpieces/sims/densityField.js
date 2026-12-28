import { buildDbscanLab } from '../../../animations/dbscan/dbscanModel.js';
import { FULLSCREEN_VERTEX, createBuffer, createProgram, createVertexArray, hexToRgb } from '../../terrain/glKit.js';

// Real DBSCAN on seeded data with known labels. Core points glow in their
// cluster colour, border points are smaller, noise stays steel; the
// expansion wave flashes points by BFS depth from each cluster's first core.
const COLOUR_NAMES = ['ice', 'gold', 'rose', 'mint', 'violet', 'coral', 'sky', 'lime'];
const MAX_CLUSTERS = 8;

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

const POINT_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
layout(location = 1) in vec3 aState;
uniform vec2 uResolution;
uniform float uScale;
uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uColours[${MAX_CLUSTERS}];
uniform vec3 uNoise;
out vec3 vColour;
out float vFlash;
out float vRole;
void main() {
  gl_Position = vec4(aPosition * uScale / uResolution * 2.0, 0.0, 1.0);
  float label = aState.x;
  vColour = label < 0.0 ? uNoise : uColours[int(mod(label, ${MAX_CLUSTERS}.0))];
  vRole = aState.z;
  float wave = fract(uTime * 0.14);
  vFlash = exp(-abs(wave - aState.y) * 14.0);
  float base = vRole > 1.5 ? 8.5 : vRole > 0.5 ? 6.0 : 4.5;
  gl_PointSize = (base + 7.0 * vFlash) * uPixelRatio;
}`;

const POINT_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vColour;
in float vFlash;
in float vRole;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.4, 0.72, r);
  float halo = pow(max(0.0, 1.0 - r), 2.0) * (vRole > 1.5 ? 0.55 : 0.2);
  float alpha = vRole < 0.5 ? 0.5 : 0.95;
  outColor = vec4(mix(vColour, vec3(1.0), 0.15 + 0.7 * vFlash), (core * alpha + halo * (0.4 + vFlash)));
}`;

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const dots = createProgram(gl, POINT_VERTEX, POINT_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const colours = COLOUR_NAMES.flatMap((name) => hexToRgb(palette[name]));

  let params = initialParams;
  let seed = config.seed;
  let size = null;
  let clock = 0;
  let lab = null;
  let positionBuffer = null;
  let stateBuffer = null;
  let dotArray = null;

  const rebuild = () => {
    lab = buildDbscanLab({
      dataset: params.dataset,
      eps: params.eps,
      minPts: params.minPts,
      noiseShare: config.noiseShare,
      seed,
    });
    const maxDepth = Math.max(1, ...lab.depth);
    const positions = new Float32Array(lab.points.flat());
    const states = new Float32Array(lab.points.length * 3);
    lab.points.forEach((_, i) => {
      states[i * 3] = lab.labels[i];
      states[i * 3 + 1] = lab.depth[i] < 0 ? 2 : lab.depth[i] / maxDepth;
      states[i * 3 + 2] = lab.roles[i] === 'core' ? 2 : lab.roles[i] === 'border' ? 1 : 0;
    });
    if (positionBuffer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, stateBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, states, gl.STATIC_DRAW);
    } else {
      positionBuffer = createBuffer(gl, positions);
      stateBuffer = createBuffer(gl, states);
      dotArray = createVertexArray(gl, [[0, 2, positionBuffer], [1, 3, stateBuffer]]);
    }
  };
  rebuild();

  const scale = () => Math.min(size.width / (config.aspect * 2), size.height / 2);

  return {
    resize(next) { size = next; },
    setParams(next) { params = next; rebuild(); },
    act() { seed += 1; rebuild(); },
    restart() { clock = 0; },
    finish() { clock = 3; },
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

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(dots.program);
      gl.bindVertexArray(dotArray);
      gl.uniform2f(dots.uniform.uResolution, ...resolution);
      gl.uniform1f(dots.uniform.uScale, scale() * pixelRatio);
      gl.uniform1f(dots.uniform.uTime, clock);
      gl.uniform1f(dots.uniform.uPixelRatio, pixelRatio);
      gl.uniform3fv(dots.uniform.uColours, colours);
      gl.uniform3fv(dots.uniform.uNoise, hexToRgb(palette.steel));
      gl.drawArrays(gl.POINTS, 0, lab.points.length);
      gl.disable(gl.BLEND);

      // Overlay: eps neighbourhoods around a sample of core points.
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);
      const place = ([x, y]) => [width / 2 + x * scale(), height / 2 - y * scale()];
      const coreIndices = lab.points.map((_, i) => i).filter((i) => lab.roles[i] === 'core');
      const stride = Math.max(1, Math.floor(coreIndices.length / config.epsCircles));
      context.lineWidth = 1;
      coreIndices.filter((_, k) => k % stride === 0).forEach((i) => {
        const [x, y] = place(lab.points[i]);
        context.beginPath();
        context.arc(x, y, params.eps * scale(), 0, Math.PI * 2);
        context.strokeStyle = palette[COLOUR_NAMES[lab.labels[i] % MAX_CLUSTERS]];
        context.globalAlpha = 0.16;
        context.stroke();
      });
      context.globalAlpha = 1;
      context.font = `600 12px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(`eps ${params.eps.toFixed(2)} · minPts ${params.minPts}`, 14, 20);
      context.fillStyle = palette.steel;
      context.fillText('core glows · border smaller · noise steel', 14, height - 14);
    },
    readouts: () => [
      { label: 'Clusters found', value: String(lab.clusters) },
      { label: 'ARI vs ground truth', value: lab.ari.toFixed(3) },
      { label: 'Noise share', value: `${(lab.noiseFraction * 100).toFixed(1)}%` },
    ],
    dispose() {
      [field, dots].forEach(({ program }) => gl.deleteProgram(program));
      [positionBuffer, stateBuffer].forEach((buffer) => gl.deleteBuffer(buffer));
      [emptyArray, dotArray].forEach((array) => gl.deleteVertexArray(array));
    },
  };
}
