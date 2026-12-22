import { computeSoftmax } from '../../../data/softmaxModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';
import { createRandom } from '../../terrain/terrainModel.js';

const FIELD_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uPixelRatio;
uniform float uExtent;
uniform float uTemperature;
uniform vec2 uAxes[3];
uniform vec3 uColours[3];
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 p = (2.0 * gl_FragCoord.xy - uResolution) / min(uResolution.x, uResolution.y) * uExtent;
  vec3 z = vec3(dot(p, uAxes[0]), dot(p, uAxes[1]), dot(p, uAxes[2])) / uTemperature;
  z -= max(z.x, max(z.y, z.z));
  vec3 probability = exp(z);
  probability /= probability.x + probability.y + probability.z;
  float top = max(probability.x, max(probability.y, probability.z));
  float certainty = (top - 1.0 / 3.0) * 1.5;

  vec3 hue = uColours[0] * probability.x + uColours[1] * probability.y + uColours[2] * probability.z;
  vec3 color = mix(uNight * 1.2, hue, 0.16 + 0.60 * certainty);

  vec2 slope = vec2(dFdx(certainty), dFdy(certainty)) * min(uResolution.x, uResolution.y) * 0.16;
  vec3 normal = normalize(vec3(-slope, 1.0));
  float lit = dot(normal, normalize(vec3(-0.55, 0.62, 0.75)));
  color *= 0.42 + 0.86 * lit;

  float levels = top * 10.0;
  float line = 1.0 - smoothstep(0.2, 1.2, abs(fract(levels - 0.5) - 0.5) / max(fwidth(levels), 1e-5) / uPixelRatio);
  color = mix(color, vec3(1.0), line * 0.34 * step(fwidth(levels), 0.6) * smoothstep(0.0004, 0.004, fwidth(levels)));

  float second = top == probability.x ? max(probability.y, probability.z)
    : top == probability.y ? max(probability.x, probability.z) : max(probability.x, probability.y);
  float gap = (log(top) - log(second)) / max(fwidth(log(top) - log(second)), 1e-5);
  color += vec3(0.9, 0.96, 1.0) * 0.35 * exp(-gap / (1.6 * uPixelRatio));
  outColor = vec4(color, 1.0);
}`;

const CLASSES = ['cat', 'dog', 'fox'];
const COLOUR_NAMES = ['ice', 'gold', 'rose'];
// Unit axes 120 degrees apart, so the plane covers every score up to a shared offset.
const AXES = [0, 1, 2].map((index) => {
  const angle = -Math.PI / 2 + ((index + 1) * Math.PI * 2) / 3;
  return [Math.cos(angle), Math.sin(angle)];
});
const PROBE_RADIUS = 11;

export const scoresAt = ([x, y]) => AXES.map(([ax, ay]) => x * ax + y * ay);

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const vertexArray = gl.createVertexArray();
  const random = createRandom(21);
  let params = initialParams;
  let probe = [...config.start];
  let counts = [0, 0, 0];
  let flights = [];
  let owed = 0;
  let intro = 0;
  let size = null;
  let dragging = false;

  const temperature = () => {
    const eased = 1 - (1 - Math.min(1, intro)) ** 3;
    return config.introTemperature * (params.temperature / config.introTemperature) ** eased;
  };
  const probabilities = () => computeSoftmax(scoresAt(probe), temperature());
  const unit = () => Math.min(size.width, size.height) / 2 / config.extent;
  const toScreen = ([x, y]) => [size.width / 2 + x * unit(), size.height / 2 - y * unit()];
  const clear = () => {
    counts = [0, 0, 0];
    flights = [];
  };
  const port = (index) => {
    const [x, y] = AXES[index];
    return [
      size.width / 2 + x * Math.min(size.width * 0.42, size.height * 0.72),
      size.height / 2 - y * size.height * 0.40,
    ];
  };
  const launch = () => {
    let draw = random();
    const values = probabilities();
    const picked = values.findIndex((value) => {
      draw -= value;
      return draw <= 0;
    });
    flights.push({ picked: picked < 0 ? 2 : picked, age: 0, from: [...probe], bend: (random() - 0.5) * 90 });
  };

  return {
    resize(next) { size = next; },
    setParams(next) {
      params = next;
      intro = 1;
      clear();
    },
    act: clear,
    restart: clear,
    finish() { intro = 1; },
    pointer(kind, point) {
      if (kind === 'down') dragging = true;
      if (kind === 'cancel') dragging = false;
      if (!dragging) return false;
      if (kind === 'up') dragging = false;
      probe = [(point.x - size.width / 2) / unit(), (size.height / 2 - point.y) / unit()];
      intro = 1;
      clear();
      return true;
    },
    update(seconds) {
      intro = Math.min(1, intro + seconds / config.introSeconds);
      const total = counts[0] + counts[1] + counts[2];
      if (intro === 1 && total + flights.length < config.maxSamples) owed += seconds * config.samplesPerSecond;
      while (owed >= 1) {
        launch();
        owed -= 1;
      }
      flights = flights.filter((flight) => {
        flight.age += seconds / config.flightSeconds;
        if (flight.age < 1) return true;
        counts[flight.picked] += 1;
        return false;
      });
      return total < config.maxSamples;
    },
    draw() {
      const { width, height, pixelRatio } = size;
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.useProgram(field.program);
      gl.bindVertexArray(vertexArray);
      gl.uniform2f(field.uniform.uResolution, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform1f(field.uniform.uPixelRatio, pixelRatio);
      gl.uniform1f(field.uniform.uExtent, config.extent);
      gl.uniform1f(field.uniform.uTemperature, temperature());
      gl.uniform2fv(field.uniform.uAxes, AXES.flat());
      gl.uniform3fv(field.uniform.uColours, COLOUR_NAMES.flatMap((name) => hexToRgb(palette[name])));
      gl.uniform3fv(field.uniform.uNight, hexToRgb(palette.night));
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);
      context.globalCompositeOperation = 'lighter';
      flights.forEach(({ picked, age, from, bend }) => {
        const [x1, y1] = toScreen(from);
        const [x2, y2] = port(picked);
        const at = (t) => {
          const s = t * t * (3 - 2 * t);
          const lift = Math.sin(Math.PI * s) * bend;
          const length = Math.hypot(x2 - x1, y2 - y1) || 1;
          return [x1 + (x2 - x1) * s - ((y2 - y1) / length) * lift, y1 + (y2 - y1) * s + ((x2 - x1) / length) * lift];
        };
        const [x, y] = at(age);
        const [tx, ty] = at(Math.max(0, age - 0.09));
        context.strokeStyle = palette[COLOUR_NAMES[picked]];
        context.lineCap = 'round';
        context.lineWidth = 3;
        context.beginPath();
        context.moveTo(tx, ty);
        context.lineTo(x, y);
        context.stroke();
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.arc(x, y, 2.6, 0, Math.PI * 2);
        context.fill();
      });
      context.globalCompositeOperation = 'source-over';

      const values = probabilities();
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      CLASSES.forEach((name, index) => {
        const [x, y] = port(index);
        context.fillStyle = 'rgb(6 22 42 / 0.86)';
        context.beginPath();
        context.roundRect(x - 48, y - 31, 96, 62, 4);
        context.fill();
        context.fillStyle = palette[COLOUR_NAMES[index]];
        context.font = `680 16px ${fontFamily}`;
        context.fillText(name, x, y - 14);
        context.fillStyle = palette.paper;
        context.font = `640 17px ${fontFamily}`;
        context.fillText(`${(values[index] * 100).toFixed(1)}%`, x, y + 6);
        context.fillStyle = 'rgb(255 255 255 / 0.18)';
        context.fillRect(x - 38, y + 20, 76, 4);
        context.fillStyle = palette[COLOUR_NAMES[index]];
        context.fillRect(x - 38, y + 20, 76 * values[index], 4);
      });

      const [x, y] = toScreen(probe);
      context.beginPath();
      context.arc(x, y, PROBE_RADIUS, 0, Math.PI * 2);
      context.fillStyle = 'rgb(6 22 42 / 0.55)';
      context.fill();
      context.strokeStyle = '#ffffff';
      context.lineWidth = 2.5;
      context.stroke();
      context.beginPath();
      context.arc(x, y, 3, 0, Math.PI * 2);
      context.fillStyle = '#ffffff';
      context.fill();
    },
    readouts() {
      const total = counts[0] + counts[1] + counts[2];
      const observed = counts.map((count) => (total ? Math.round((100 * count) / total) : 0));
      return [
        { label: 'Scores', value: scoresAt(probe).map((score) => score.toFixed(1)).join(', ') },
        { label: 'Samples', value: total.toLocaleString('en') },
        { label: 'Sampled share', value: total ? observed.map((share) => `${share}%`).join(', ') : 'None yet' },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(vertexArray);
    },
  };
}
