import { planGroup } from '../../../animations/grpo-reasoning/grpoModel.js';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * Seeded groups of sampled answers at one difficulty, imported from the
 * lesson model. Each row is one prompt's group; gold cells are correct,
 * rose wrong, steel rows are zero-variance groups that teach nothing.
 * Column height is the exact advantage magnitude under the chosen rule,
 * so switching GRPO to leave-one-out visibly rescales rare successes.
 * Readouts are exact population values at the same settings, not the
 * drawn sample's own averages.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const boxes = createBoxField(gl, config.rows * 16);
  const glow = createGlowField(gl, config.rows * 16);
  let params = { ...initial };
  let seed = config.seed;
  const build = () => planGroup({
    groupSize: Math.round(params.group),
    p: params.p,
    estimator: params.estimator,
    seed,
    rows: config.rows,
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.group !== params.group || next.p !== params.p
        || next.estimator !== params.estimator) {
        params = { ...next }; plan = build(); clock = 0; finished = false;
      }
    },
    act() { seed += 1; plan = build(); clock = 0; finished = false; },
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
      boxes.clear(); glow.clear();
      const maxAdvantage = Math.max(...plan.cells.map((c) => Math.abs(c.advantage)), 1e-9);
      plan.cells.forEach((cell, i) => {
        const x = (cell.col - (plan.groupSize - 1) / 2) * config.cell;
        const z = (cell.row - (plan.rows - 1) / 2) * config.cell;
        const reveal = Math.max(0, Math.min(1, grown * 1.6 - i * 0.004));
        const height = 0.02 + (Math.abs(cell.advantage) / maxAdvantage) * config.peakHeight * reveal;
        const colour = cell.zeroGroup ? colours.steel
          : cell.reward ? colours.gold : colours.rose;
        boxes.add(
          [x, 0, z],
          [config.cell * 0.82, height, config.cell * 0.82],
          blend([0.07, 0.17, 0.28], colour, cell.zeroGroup ? 0.35 : 0.9),
          cell.zeroGroup ? 0.15 : 0.75,
        );
        if (cell.reward && !cell.zeroGroup) {
          glow.add([x, height + 0.05, z], colours.gold, 30, 0.9 * reveal);
        }
      });
      beginScene(gl, colours.night);
      boxes.draw(view);
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 170, Math.max(170, x)),
            Math.min(size.height - 14, Math.max(14, y)), {
              font: `600 13px ${fontFamily}`, night: palette.night, colour,
            });
        };
        const front = (plan.rows / 2) * config.cell + 0.12;
        label([0, 0, front], 'each row: one prompt, sampled answers', palette.ice);
        label([0, config.peakHeight + 0.25, -front + 0.2],
          'height = advantage magnitude', palette.gold);
      }
    },
    readouts() {
      return [
        { label: 'Zero-signal groups', value: `${(plan.zeroSignalProb * 100).toFixed(0)}%` },
        { label: 'Expected gradient × truth', value: `${plan.ratioToTruth.toFixed(2)}×` },
        { label: 'Estimator sd', value: plan.estimatorSd.toFixed(3) },
      ];
    },
    dispose() { boxes.dispose(); glow.dispose(); },
  };
}
