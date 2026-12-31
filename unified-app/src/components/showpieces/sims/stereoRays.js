import {
  CAMERA, TOY, depthErrorPerPixel, plantedScene, quantizedDepthInterval,
  stereoPair,
} from '../../../animations/3d-vision-geometry/geometryModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's exact stereo geometry, top-down: two cameras, the
// planted scene, and rays to the hero point. The rose ring is the depth
// triangulated from disparity quantized to the chosen step, and the rose
// segment is the exact interval one step allows -- drag depth up and it
// stretches quadratically; drag baseline to zero and depth is undefined.
// Planted scene and exact pinhole arithmetic, not a trained depth model.
// Ray reveal is playback, not a model process.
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

const SECONDS = 6;
const SCENE = plantedScene();

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const baseline = Number(params.baseline ?? TOY.baseline);
    const depth = Number(params.depth ?? TOY.hero[2]);
    const step = Number(params.quant ?? 1);
    const hero = [TOY.hero[0], TOY.hero[1], depth];
    state = {
      baseline,
      depth,
      step,
      hero,
      pair: stereoPair(hero, baseline),
      quant: quantizedDepthInterval(depth, baseline, step),
      errorPerPixel: depthErrorPerPixel(depth, baseline),
    };
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.baseline === params.baseline
        && next.depth === params.depth && next.quant === params.quant) return;
      params = next;
      clock = 0;
      rebuild();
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
      const progress = Math.min(1, Math.max(0, (clock - 0.3) / (SECONDS - 1)));
      const { baseline, depth, hero, pair, quant } = state;
      // Top-down X-Z: X in [-2.2, 2.2] m, Z in [0, 14] m (hero may sit
      // beyond the plate at large depth; its ray still points at it).
      const px = (x) => width * (0.08 + ((x + 2.2) / 4.4) * 0.84);
      const pz = (z) => height * 0.88 - (Math.min(z, 14) / 14) * height * 0.72;
      const rayTo = (fromX, toX, toZ, colour, lineWidth) => {
        context.strokeStyle = colour;
        context.globalAlpha = 0.9;
        context.lineWidth = lineWidth;
        context.beginPath();
        context.moveTo(px(fromX), pz(0));
        context.lineTo(
          px(fromX + (toX - fromX) * progress),
          pz(toZ * progress),
        );
        context.stroke();
        context.globalAlpha = 1;
      };
      context.fillStyle = palette.steel;
      for (const point of SCENE.slice(1)) {
        context.globalAlpha = 0.55;
        context.beginPath();
        context.arc(px(point[0]), pz(point[2]), 2.2, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
      rayTo(0, hero[0], hero[2], palette.gold, 2);
      rayTo(baseline, hero[0], hero[2], palette.violet ?? '#a78bfa', 2);
      if (quant.near !== null && quant.far !== null && progress > 0.6) {
        const rayX = (z) => ((pair.left.u - CAMERA.cx) / CAMERA.focal) * z;
        context.strokeStyle = palette.rose ?? '#fb7185';
        context.globalAlpha = 0.45;
        context.lineWidth = 6;
        context.beginPath();
        context.moveTo(px(rayX(quant.near)), pz(quant.near));
        context.lineTo(px(rayX(quant.far)), pz(quant.far));
        context.stroke();
        context.globalAlpha = 1;
      }
      const dot = (x, z, colour, r = 5) => {
        context.fillStyle = colour;
        context.beginPath();
        context.arc(px(x), pz(z), r, 0, Math.PI * 2);
        context.fill();
      };
      dot(0, 0, palette.paper);
      dot(baseline, 0, palette.violet ?? '#a78bfa');
      if (progress > 0.6) dot(hero[0], hero[2], palette.gold, 6);
      if (quant.estimate !== null && quant.estimate <= 14 && progress > 0.6) {
        const estX = ((pair.left.u - CAMERA.cx) / CAMERA.focal) * quant.estimate;
        context.strokeStyle = palette.rose ?? '#fb7185';
        context.lineWidth = 2.4;
        context.beginPath();
        context.arc(px(estX), pz(quant.estimate), 8, 0, Math.PI * 2);
        context.stroke();
      }
      context.textAlign = 'left';
      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.fillText('Top-down: gold ray from the left camera, violet from the right, rose ring is triangulated depth', width * 0.06, 26);
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        baseline === 0
          ? 'Baseline zero: disparity 0 at every depth, triangulated depth undefined. Planted scene, exact pinhole arithmetic.'
          : `B = ${baseline.toFixed(2)} m, true depth ${depth.toFixed(1)} m, disparity ${pair.disparity.toFixed(1)} px. Planted scene, exact pinhole arithmetic, not a trained depth model.`,
        width * 0.06,
        height - 14,
      );
    },
    readouts: () => {
      const { baseline, depth, pair, quant, errorPerPixel, step } = state;
      return [
        {
          label: 'Disparity and triangulated depth vs ground truth',
          value: baseline === 0
            ? 'disparity 0 px, depth undefined'
            : `${pair.disparity.toFixed(1)} px measured in ${step} px steps, depth ${quant.estimate === null ? 'undefined' : `${quant.estimate.toFixed(2)} m`} (true ${depth.toFixed(1)} m)`,
        },
        {
          label: 'Depth interval one disparity step allows',
          value: quant.near === null
            ? 'undefined at zero baseline'
            : `[${quant.near.toFixed(2)}, ${quant.far === null ? 'unbounded' : quant.far.toFixed(2)}] m`,
        },
        {
          label: 'Depth error per pixel of disparity error, Z^2/(fB)',
          value: errorPerPixel === null
            ? 'undefined at zero baseline'
            : `${errorPerPixel.toFixed(3)} m/px at ${depth.toFixed(1)} m`,
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
