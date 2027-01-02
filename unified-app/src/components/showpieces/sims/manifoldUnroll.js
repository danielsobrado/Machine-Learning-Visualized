import {
  SHIPPED, neighbourOverlap, rollArcLength, rollEuclidean, rollGeodesic,
  rollPcaReport, seededRoll,
} from '../../../animations/manifolds/manifoldsModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Seeded Swiss roll from the lesson model unrolling into its exact
// isometric rectangle (s(theta), h). Colour is theta along the sheet, so
// adjacent layers that sit close in 3D land far apart when flat. The morph
// between the two layouts is display easing only; every readout is computed
// by the lesson model at the shipped seed. Unrolling error is zero by
// construction (known generating coordinates), disclosed in the caption.
const FIELD_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float vignette = exp(-length(uv - 0.5) * 1.4);
  vec3 color = uNight * (0.85 + 0.5 * vignette);
  outColor = vec4(color, 1.0);
}`;
const SECONDS = 7;
function buildState(params, seed) {
  const b = params.b;
  const samples = seededRoll(SHIPPED.rollN, seed, b);
  const theta = 2 * Math.PI;
  return {
    b,
    samples,
    pca: rollPcaReport(samples),
    overlap: neighbourOverlap(samples, SHIPPED.neighbours),
    layerEuclidean: rollEuclidean(theta, 1.5, theta + 2 * Math.PI, 1.5, b),
    layerGeodesic: rollGeodesic(theta, 1.5, theta + 2 * Math.PI, 1.5, b),
    arcLength: rollArcLength(2 * Math.PI * SHIPPED.rollTurns, b),
  };
}
export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const seed = config?.seed ?? SHIPPED.seed;
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = buildState(params, seed);
  const progress = () => Math.min(1, Math.max(0, clock / SECONDS));
  const eased = (t) => 1 - (1 - t) ** 3;
  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.b === params.b) return;
      params = next; clock = 0; state = buildState(params, seed);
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
      const t = eased(progress());
      const left = width * 0.06; const right = width * 0.96;
      const top = height * 0.18; const bottom = height * 0.82;
      const project = ([x, y, z]) => {
        const yaw = -0.6; const pitch = 0.45;
        const xr = x * Math.cos(yaw) - z * Math.sin(yaw);
        const zr = x * Math.sin(yaw) + z * Math.cos(yaw);
        const yr = y * Math.cos(pitch) - zr * Math.sin(pitch);
        const scale = Math.min(width, height) * 0.11;
        return [width * 0.5 + xr * scale, height * 0.55 - yr * scale];
      };
      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper; context.textAlign = 'left';
      context.fillText(
        t < 0.98
          ? `Seeded Swiss roll (n = ${SHIPPED.rollN}, seed ${seed}) unrolling: colour is theta along the sheet`
          : `Exact unrolling (s(theta), h): ${state.arcLength.toFixed(2)} x ${SHIPPED.rollHeight} sheet, zero error by construction`,
        left, 26,
      );
      if (t > 0.02) {
        context.strokeStyle = palette.steel; context.lineWidth = 1;
        context.globalAlpha = t * 0.8;
        context.strokeRect(left, top, right - left, bottom - top);
        context.globalAlpha = 1;
      }
      const thetaMax = 2 * Math.PI * SHIPPED.rollTurns;
      for (const sample of state.samples) {
        const [rx, ry] = project(sample.point);
        const fx = left + (sample.unrolled[0] / state.arcLength) * (right - left);
        const fy = bottom - (sample.unrolled[1] / SHIPPED.rollHeight) * (bottom - top);
        const frac = sample.theta / thetaMax;
        context.beginPath();
        context.arc(rx + (fx - rx) * t, ry + (fy - ry) * t, 2.4, 0, Math.PI * 2);
        context.fillStyle = frac < 0.5 ? palette.sky : palette.gold;
        context.globalAlpha = 0.55 + 0.45 * Math.abs(frac - 0.5) * 2;
        context.fill();
      }
      context.globalAlpha = 1;
      context.fillStyle = palette.steel;
      context.fillText(
        `adjacent layers: Euclidean gap ${state.layerEuclidean.toFixed(4)}, geodesic along sheet ${state.layerGeodesic.toFixed(3)} (ratio ${(state.layerGeodesic / state.layerEuclidean).toFixed(2)})`,
        left, height - 24,
      );
    },
    readouts: () => [
      { label: 'Intrinsic dimension 2, ambient 3', value: `seeded roll n = ${SHIPPED.rollN} unrolls exactly to a ${state.arcLength.toFixed(2)} x ${SHIPPED.rollHeight} rectangle (known generating coordinates, zero error by construction); global PCA variance is ${(state.pca.varianceExplained[0] * 100).toFixed(1)}/${(state.pca.varianceExplained[1] * 100).toFixed(1)}/${(state.pca.varianceExplained[2] * 100).toFixed(1)}% with 2-PC reconstruction RMSE ${state.pca.reconstructionRmse2d.toFixed(4)}` },
      { label: 'The shortcut is not the distance', value: `adjacent-layer points sit ${state.layerEuclidean.toFixed(4)} apart in 3D but ${state.layerGeodesic.toFixed(3)} apart along the sheet, ratio ${(state.layerGeodesic / state.layerEuclidean).toFixed(2)}; ambient closeness wires geodesic strangers together` },
      { label: 'Neighbour lists pay for folds', value: `only ${(state.overlap * 100).toFixed(1)}% of each point's ${SHIPPED.neighbours} Euclidean nearest neighbours are among its ${SHIPPED.neighbours} geodesic nearest neighbours at this layer gap; drag b smaller so layers sit closer and watch shortcuts take over` },
    ],
    dispose() { gl.deleteProgram(field.program); gl.deleteVertexArray(emptyArray); },
  };
}
