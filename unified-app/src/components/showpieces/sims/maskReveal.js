import { planMaskReveal } from '../../../animations/bert/bertModel.js';
import { createBoxField } from './boxField.js';
import { createGlowField } from './glowField.js';
import { createOrbit } from './camera.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * Seeded sentences under MLM corruption, imported from the lesson
 * model. Each row is one 20-token sentence; tiles rise where a token
 * was selected for prediction — gold literally [MASK], rose replaced
 * by a random token, mint selected but left unchanged. All three
 * carry loss, which is the lesson: selected (15%) is not masked
 * (12%). Readouts are exact expectations at the same settings beside
 * the drawn counts, and the future-mass readout is the bidirectional
 * attention toy from the same model file.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const boxes = createBoxField(gl, config.rows * 20);
  const glow = createGlowField(gl, config.rows * 20);
  let params = { ...initial };
  let seed = config.seed;
  const build = () => planMaskReveal({ rate: params.rate, seed, rows: config.rows });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.rate !== params.rate) {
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
      plan.sentences.forEach((sentence, row) => {
        sentence.cells.forEach((cell, col) => {
          const x = (col - (plan.tokensPerRow - 1) / 2) * config.cell;
          const z = (row - (config.rows - 1) / 2) * config.cell;
          const reveal = Math.max(0, Math.min(1, grown * 1.8 - col * 0.03 - row * 0.05));
          const selected = cell.kind !== 'visible';
          const height = selected
            ? 0.04 + config.peakHeight * reveal
            : 0.04;
          const colour = cell.kind === 'mask' ? colours.gold
            : cell.kind === 'random' ? colours.rose
              : cell.kind === 'unchanged' ? colours.mint
                : colours.steel;
          boxes.add(
            [x, 0, z],
            [config.cell * 0.82, height, config.cell * 0.82],
            blend([0.07, 0.17, 0.28], colour, selected ? 0.92 : 0.3),
            selected ? 0.8 : 0.18,
          );
          if (cell.kind === 'mask') {
            glow.add([x, height + 0.05, z], colours.gold, 26, 0.85 * reveal);
          }
        });
      });
      beginScene(gl, colours.night);
      boxes.draw(view);
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 190, Math.max(190, x)),
            Math.min(size.height - 14, Math.max(14, y)), {
              font: `600 13px ${fontFamily}`, night: palette.night, colour,
            });
        };
        const front = (config.rows / 2) * config.cell + 0.12;
        label([0, 0, front], 'each row: one sentence, tiles rise where loss is computed', palette.ice);
        label([0, config.peakHeight + 0.28, -front + 0.2],
          'gold [MASK] · rose random · mint unchanged', palette.gold);
      }
    },
    readouts() {
      return [
        { label: 'Selected (drawn / expected)', value: `${plan.drawnSelected} / ${plan.expected.selected.toFixed(0)}` },
        { label: 'Literally [MASK]', value: `${plan.drawnMask} of ${plan.total} tokens` },
        { label: 'Future attention mass', value: `${(plan.futureMass * 100).toFixed(0)}% vs 0% causal` },
      ];
    },
    dispose() { boxes.dispose(); glow.dispose(); },
  };
}
