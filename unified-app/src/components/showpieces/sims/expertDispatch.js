import { planDispatch } from '../../../animations/frontier-moe-systems/frontierMoeModel.js';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * Seeded routing toy on an 8-GPU grid: four experts per GPU, bar height
 * is routed load in units of the mean. Gold is kept work, rose stacked
 * on top is overflow dropped at capacity. Raising gamma (bias
 * correction) re-runs the same seeded tokens, so the bars level and the
 * rose caps shrink — measured, not animated into place.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const boxes = createBoxField(gl, 256);
  const glow = createGlowField(gl, 512);
  let params = { ...initial };
  const build = () => planDispatch({
    gamma: params.gamma,
    capacityFactor: params.capacityFactor,
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  const baseY = -0.8;
  const unit = config.unitHeight; // height of one mean-load

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.gamma !== params.gamma || next.capacityFactor !== params.capacityFactor) {
        params = { ...next };
        plan = build();
        clock = 0;
        finished = false;
      }
    },
    update(seconds) { clock += seconds; return true; },
    finish() { finished = true; },
    restart() { clock = 0; finished = false; },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    progress: () => (finished ? 1 : Math.min(1, clock / config.stepSeconds)),
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const grown = finished ? 1 : 1 - Math.exp(-clock * 1.6);
      boxes.clear();
      glow.clear();
      plan.gpus.forEach((gpu, g) => {
        const x = (g - (plan.gpus.length - 1) / 2) * config.spacing;
        // GPU plinth, brighter when this GPU is the straggler.
        const gpuMean = plan.gpus.reduce((s, o) => s + o.load, 0) / plan.gpus.length;
        const hot = gpu.load / gpuMean;
        boxes.add([x, baseY - 0.04, 0], [0.3, 0.04, 1.15],
          blend(colours.night, hot > 1.25 ? colours.rose : colours.ice, 0.4), 0.2);
        gpu.experts.forEach((expert, j) => {
          const z = (j - (gpu.experts.length - 1) / 2) * 0.3;
          const keptH = (expert.kept / plan.mean) * unit * grown;
          const dropH = (expert.dropped / plan.mean) * unit * grown;
          if (keptH > 0.005) {
            boxes.add([x, baseY + keptH / 2, z], [0.2, keptH, 0.2], colours.gold, 0.6);
          }
          if (dropH > 0.005) {
            boxes.add([x, baseY + keptH + dropH / 2, z], [0.2, dropH, 0.2], colours.rose, 0.75);
          }
          // Token stream arriving at the expert.
          for (let p = 0; p < 3; p += 1) {
            const f = (clock * 0.35 + p / 3 + expert.e * 0.07) % 1;
            glow.add(
              [x, baseY + 1.35 - f * (1.35 - keptH - dropH), z],
              expert.dropped > 0 ? colours.rose : colours.gold,
              10,
              0.45 * Math.sin(Math.PI * f),
            );
          }
        });
      });
      // Capacity line at capacityFactor × mean.
      const capY = baseY + plan.capacityFactor * unit * grown;
      boxes.add([0, capY, 0], [plan.gpus.length * config.spacing, 0.012, 1.15],
        blend(colours.night, colours.ice, 0.55), 0.35);
      beginScene(gl, colours.night);
      boxes.draw(view);
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 90, Math.max(90, x)), Math.min(size.height - 14, Math.max(14, y)), {
            font: `600 12px ${fontFamily}`, night: palette.night, colour,
          });
        };
        label([0, baseY + 1.55, 0],
          `γ = ${plan.gamma.toFixed(1)} · dropped ${(plan.dropRate * 100).toFixed(1)}% · quality ${plan.quality.toFixed(3)}`,
          palette.gold);
        label([0, baseY - 0.24, 0],
          '8 GPUs × 4 experts · gold kept · rose dropped overflow · line = capacity',
          palette.ice);
      }
    },
    readouts() {
      return [
        { label: 'Assignments dropped', value: `${(plan.dropRate * 100).toFixed(1)}%` },
        { label: 'Quality proxy', value: plan.quality.toFixed(3) },
        { label: 'Straggler ratio', value: `${plan.straggler.toFixed(2)}× busiest GPU` },
      ];
    },
    dispose() { boxes.dispose(); glow.dispose(); },
  };
}
