import { CLASS_NAMES, planClipSphere } from '../../../animations/clip-encoder/clipModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, clamp01, drawLabel, rgbPalette } from './scene.js';

/*
 * The lesson's synthetic dual encoder, trained live: snapshots of the
 * two projections during symmetric-InfoNCE training, with held-out
 * image points (sky) and caption points (gold) projected from 8-d to
 * the sphere by a fixed seeded map. Lines join matched pairs; class
 * prompt embeddings sit slightly outside. Readouts are the measured
 * held-out retrieval and matched cosine from the same model file the
 * lesson uses, so plate and page cannot drift.
 */
const CIRCLE_SEGMENTS = 48;

export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const ribbons = createRibbonField(gl, CIRCLE_SEGMENTS * 3 + 96);
  const glow = createGlowField(gl, 256);
  let params = { ...initial };
  const build = () => planClipSphere({
    batch: Number(params.batch),
    scale: params.scale,
    duplicateRate: params.duplicates,
  });
  let plan = build();
  let time = 0;
  let clock = 0;
  let size = null;

  const at = (points, index) => {
    const last = plan.frames.length - 1;
    const frame = Math.min(last - 1, Math.floor(time));
    const mix = time - frame;
    const from = points(frame)[index];
    const to = points(frame + 1)[index];
    const spot = from.map((value, axis) => value + (to[axis] - value) * mix);
    const length = Math.hypot(...spot) || 1;
    return spot.map((value) => (value / length) * config.radius);
  };
  const imageAt = (i) => at((f) => plan.frames[f].images, i);
  const textAt = (i) => at((f) => plan.frames[f].texts, i);
  const promptAt = (i) => at((f) => plan.frames[f].prompts, i)
    .map((value) => value * 1.12);

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.batch !== params.batch || next.scale !== params.scale
        || next.duplicates !== params.duplicates) {
        params = { ...next };
        plan = build();
        time = 0;
      }
    },
    restart() { time = 0; },
    finish() { time = plan.frames.length - 1; },
    progress: () => time / (plan.frames.length - 1),
    seek(fraction) { time = fraction * (plan.frames.length - 1); },
    update(seconds) {
      clock += seconds;
      const last = plan.frames.length - 1;
      time = Math.min(last, time + (seconds * last) / config.seconds);
      return true;
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: clock * config.camera.spin });
      ribbons.clear();
      glow.clear();
      for (let segment = 0; segment < CIRCLE_SEGMENTS; segment += 1) {
        const [a, b] = [segment, segment + 1]
          .map((value) => (value / CIRCLE_SEGMENTS) * Math.PI * 2);
        [(t) => [Math.cos(t), 0, Math.sin(t)],
          (t) => [Math.cos(t), Math.sin(t), 0],
          (t) => [0, Math.cos(t), Math.sin(t)]].forEach((circle) => ribbons.add({
          from: circle(a).map((value) => value * config.radius),
          to: circle(b).map((value) => value * config.radius),
          colour: colours.steel, alpha: 0.28, width: 1.2,
        }));
      }
      plan.labels.forEach((_, index) => {
        if (index % config.threadEvery === 0) {
          ribbons.add({
            from: imageAt(index), to: textAt(index),
            colour: colours.gold, alpha: 0.35, width: 1.4,
          });
        }
        glow.add(imageAt(index), colours.sky, 16, 0.9);
        glow.add(textAt(index), colours.gold, 16, 0.9);
      });
      CLASS_NAMES.forEach((_, index) => {
        glow.add(promptAt(index), colours.mint, 22, 0.95);
      });
      beginScene(gl, colours.night);
      ribbons.draw(view, { time: clock, pixelRatio: size?.pixelRatio ?? 1 });
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const centre = Math.hypot(...view.eye);
        CLASS_NAMES
          .map((word, index) => ({ word, spot: orbit.project(promptAt(index)) }))
          .sort((left, right) => right.spot[2] - left.spot[2])
          .forEach(({ word, spot: [x, y, depth] }) => drawLabel(context, word, x, y, {
            font: `740 ${Math.round(20 - clamp01((depth - centre) / config.radius) * 7)}px ${fontFamily}`,
            night: palette.night,
            colour: palette.mint,
            alpha: 0.35 + 0.65 * clamp01(0.5 - (depth - centre) / (config.radius * 1.2)),
          }));
      }
    },
    readouts() {
      const { metrics } = plan;
      const step = plan.frames[Math.min(plan.frames.length - 1, Math.round(time))].step;
      return [
        { label: 'Training step', value: `${step} / ${plan.steps}` },
        { label: 'Exact caption found (R@1)', value: `${Math.round(metrics.imageToText * 100)}%` },
        { label: 'Matched cosine', value: metrics.matchedCosine.toFixed(2) },
      ];
    },
    dispose() {
      ribbons.dispose();
      glow.dispose();
    },
  };
}
