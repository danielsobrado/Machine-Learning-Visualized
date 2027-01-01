import {
  GROUND_TRUTH, TOY, buildDetectionLab, meanAveragePrecision, nms,
} from '../../../animations/detection-segmentation/detectionModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// The lesson model's exact planted scene: gold dashed ground truth, kept
// predictions solid in score order, suppressed predictions rose and
// faded. At the shipped NMS threshold 0.5 the second person -- found at
// score 0.92 -- is suppressed as if a duplicate; drag the threshold to
// 0.6 and both people survive while true duplicates still die. Planted
// boxes and scores, not a trained detector. Reveal order is playback by
// score rank, not a model process.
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
const LAB = buildDetectionLab();
const CLASS_KEY = { person: 'gold', car: 'sky', dog: 'mint' };

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = null;

  const rebuild = () => {
    const nmsThreshold = Number(params.nmsThreshold ?? 0.5);
    const result = nms(LAB.predictions, nmsThreshold);
    state = {
      nmsThreshold,
      kept: result.kept,
      suppressed: result.suppressed,
      keptIds: new Set(result.kept.map((p) => p.id)),
      mAP: meanAveragePrecision(result.kept, GROUND_TRUTH, 0.5).mAP,
      crowdKept: result.kept.some((p) => p.id === 'person-b-pred'),
    };
  };
  rebuild();

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.nmsThreshold === params.nmsThreshold) return;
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
      const sx = (x) => width * 0.07 + (x / TOY.width) * width * 0.86;
      const sy = (y) => height * 0.14 + (y / TOY.height) * height * 0.68;
      const box = (b) => [sx(b[0]), sy(b[1]), sx(b[2]) - sx(b[0]), sy(b[3]) - sy(b[1])];

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText('Planted scene: gold dashed ground truth, solid kept, rose suppressed', width * 0.06, 26);

      context.strokeStyle = palette.gold;
      context.setLineDash([6, 4]);
      context.lineWidth = 1.6;
      for (const gt of GROUND_TRUTH) {
        context.globalAlpha = 0.85;
        context.strokeRect(...box(gt.box));
      }
      context.setLineDash([]);
      context.globalAlpha = 1;

      const ordered = [...LAB.predictions].sort((a, b) => b.score - a.score);
      const reveal = Math.ceil(progress * ordered.length);
      ordered.slice(0, reveal).forEach((pred) => {
        const kept = state.keptIds.has(pred.id);
        context.strokeStyle = kept ? (palette[CLASS_KEY[pred.cls]] ?? palette.sky) : (palette.rose ?? '#fb7185');
        context.globalAlpha = kept ? 0.95 : 0.4;
        context.lineWidth = kept ? 2.4 : 1.6;
        context.strokeRect(...box(pred.box));
        context.font = `12px ${fontFamily}`;
        context.fillStyle = context.strokeStyle;
        context.fillText(
          `${pred.cls} ${pred.score.toFixed(2)}${kept ? '' : ' suppressed'}`,
          sx(pred.box[0]) + 4,
          sy(pred.box[3]) + 16,
        );
      });
      context.globalAlpha = 1;
      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText(
        state.crowdKept
          ? `NMS ${state.nmsThreshold.toFixed(2)}: both people survive, only duplicates suppressed. Planted boxes, exact IoU/NMS/AP, not a trained detector.`
          : `NMS ${state.nmsThreshold.toFixed(2)}: the second person (score 0.92, IoU 0.54 with the first) is suppressed as a duplicate. Planted boxes, exact arithmetic.`,
        width * 0.06,
        height - 14,
      );
    },
    readouts: () => [
      {
        label: 'Kept vs suppressed at this NMS threshold',
        value: `${state.kept.length} kept, ${state.suppressed.length} suppressed (${state.suppressed.map((p) => p.id).join(', ') || 'none'})`,
      },
      {
        label: 'mAP50 after NMS vs ground truth',
        value: `${state.mAP.toFixed(3)} (0.833 at threshold 0.5, 1.000 at 0.6)`,
      },
      {
        label: 'Crowd partner person-b (score 0.92)',
        value: state.crowdKept ? 'kept: both people reported' : 'suppressed: a found person deleted by NMS',
      },
    ],
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
