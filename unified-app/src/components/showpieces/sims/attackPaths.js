import { planAttackPaths } from '../../../animations/ml-security-robustness-track/securityModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * Seeded test points projected onto the two signal coordinates, with
 * the actual PGD attack paths from the lesson model. Gold points are
 * class +1, ice class -1; a rose ribbon means the attack flipped the
 * prediction, steel means it survived. The pale line is the local
 * boundary normal at the origin (the true boundary is curved and
 * lives in 8-D; the caption says so). Switching the attack to
 * adaptive targets the quantized pipeline instead.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 256);
  const glow = createGlowField(gl, 512);
  let params = { ...initial };
  const build = () => planAttackPaths({ epsilon: params.epsilon, seed: config.seed, points: config.points });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;
  const place = ([x, y]) => [x * config.scale, y * config.scale, 0];

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.epsilon !== params.epsilon || next.attack !== params.attack) {
        params = { ...next };
        if (next.epsilon !== plan.epsilon) plan = build();
        clock = 0; finished = false;
      }
    },
    update(seconds) { clock += seconds; return true; },
    finish() { finished = true; },
    restart() { clock = 0; finished = false; },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    progress: () => (finished ? 1 : Math.min(1, clock / config.seconds)),
    draw() {
      const view = orbit.aim({
        yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway,
      });
      const grown = finished ? 1 : Math.min(1, clock / config.seconds);
      ribbons.clear(); glow.clear();
      // Local boundary line: w.x + b = 0 in the projection.
      const { w, b } = plan.boundary;
      const norm = Math.hypot(w[0], w[1]) || 1;
      const foot = [(-b * w[0]) / (norm * norm), (-b * w[1]) / (norm * norm)];
      const dir = [-w[1] / norm, w[0] / norm];
      ribbons.add({
        from: place([foot[0] - dir[0] * 3.2, foot[1] - dir[1] * 3.2]),
        to: place([foot[0] + dir[0] * 3.2, foot[1] + dir[1] * 3.2]),
        colour: colours.ice, alpha: 0.5, width: 2, lift: 0, grown: 1,
      });
      plan.paths.forEach((path, i) => {
        const adaptive = params.attack === 'adaptive';
        const end = adaptive ? path.adaptiveEnd : path.pgdEnd;
        const flipped = adaptive ? path.adaptiveFlipped : path.pgdFlipped;
        const colour = path.y > 0 ? colours.gold : colours.ice;
        glow.add(place(path.x), colour, 16, path.cleanCorrect ? 0.9 : 0.35);
        ribbons.add({
          from: place(path.x), to: place(end),
          colour: flipped ? colours.rose : colours.steel,
          alpha: flipped ? 0.95 : 0.4,
          width: flipped ? 4 : 2,
          lift: 0.12,
          grown: Math.max(0, Math.min(1, grown * 1.5 - i * 0.01)),
        });
        glow.add(place(end), flipped ? colours.rose : blend(colours.night, colour, 0.6),
          flipped ? 22 : 12, 0.9 * grown);
      });
      beginScene(gl, colours.night);
      ribbons.draw(view, { time: clock, pixelRatio: size?.pixelRatio ?? 1 });
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 150, Math.max(150, x)),
            Math.min(size.height - 14, Math.max(14, y)), {
              font: `600 13px ${fontFamily}`, night: palette.night, colour,
            });
        };
        label(place([foot[0] + dir[0] * 2.6, foot[1] + dir[1] * 2.6]), 'decision boundary (local)', palette.ice);
        label([0, -1.55, 0], 'rose path = attack flipped the prediction', palette.rose);
      }
    },
    readouts() {
      return [
        { label: 'Clean accuracy', value: `${(plan.clean * 100).toFixed(0)}%` },
        { label: 'Robust, standard PGD', value: `${(plan.standardRobust * 100).toFixed(0)}%` },
        { label: 'Quantized: naive → adaptive', value: `${(plan.quantizedNaive * 100).toFixed(0)}% → ${(plan.quantizedAdaptive * 100).toFixed(0)}%` },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
