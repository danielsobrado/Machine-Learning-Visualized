import { planDials } from '../../../animations/positional-encoding/positionalModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * Sinusoidal pairs as clock helices: one helix per dimension pair, one point
 * per position at its exact angle. Ice points are inside the trained length,
 * rose points past it — slow pairs barely turn before training ends, so
 * their rose arc is angle space the model never saw. A gold marker sweeps
 * the positions. Extension method rescales the angles exactly as the
 * lesson model does.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 2048);
  const glow = createGlowField(gl, 4096);
  let params = { ...initial };
  const build = () => planDials({
    length: Math.round(params.length),
    trainLength: config.trainLength,
    dimension: config.dimension,
    base: config.base,
    method: params.method,
    pairs: config.pairs,
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  const rowZ = (row) => (row / Math.max(1, plan.dials.length - 1) - 0.5) * config.spread;
  const pointAt = (dial, row, position) => {
    const angle = plan.angleOf(dial, position);
    return [Math.cos(angle) * config.radius, Math.sin(angle) * config.radius, rowZ(row)];
  };

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (Math.round(next.length) !== Math.round(params.length) || next.method !== params.method) {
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
      const grown = finished ? 1 : Math.min(1, clock / config.stepSeconds);
      const sweep = Math.floor(grown * (plan.length - 1));
      const step = Math.max(1, Math.floor(plan.length / config.samples));
      ribbons.clear();
      glow.clear();
      plan.dials.forEach((dial, row) => {
        let previous = null;
        for (let p = 0; p < plan.length; p += step) {
          const point = pointAt(dial, row, p);
          const beyond = p >= plan.trainLength;
          const colour = beyond ? colours.rose : colours.sky;
          glow.add(point, blend(colours.night, colour, 0.85), beyond ? 15 : 13, 0.8);
          if (previous) {
            ribbons.add({
              from: previous, to: point, colour,
              alpha: 0.35, width: 2.2, lift: 0, grown: 1,
            });
          }
          previous = point;
        }
        glow.add(pointAt(dial, row, sweep), colours.gold, 30, 0.95);
        glow.add(pointAt(dial, row, 0), colours.ice, 20, 0.9);
      });
      beginScene(gl, colours.night);
      ribbons.draw(view, { time: clock, pixelRatio: size?.pixelRatio ?? 1 });
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 110, Math.max(110, x)), Math.min(size.height - 14, Math.max(14, y)), {
            font: `600 13px ${fontFamily}`, night: palette.night, colour,
          });
        };
        label([0, config.radius + 0.28, rowZ(0)], 'fast pair: a turn every ~6 positions', palette.ice);
        label([0, -config.radius - 0.28, rowZ(plan.dials.length - 1)], 'slow pair: rose arc is unseen angle', palette.rose);
        label([0, -config.radius - 0.55, 0],
          `position ${sweep} of ${plan.length} · trained to ${plan.trainLength} · neighbour cosine ${plan.neighbourCosine.toFixed(3)}`,
          palette.gold);
      }
    },
    readouts() {
      const scheme = plan.method === 'none' ? 'sinusoidal' : plan.method;
      return [
        { label: 'Neighbour cosine', value: plan.neighbourCosine.toFixed(3) },
        { label: 'Exact-position retrieval', value: `${(plan.retrieval[scheme] * 100).toFixed(0)}%` },
        { label: 'Positions past training', value: `${plan.beyondTrain} of ${plan.length}` },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
