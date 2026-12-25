import { planFertility } from '../../../animations/tokenization/tokenizationModel.js';
import { createBoxField } from './boxField.js';
import { createGlowField } from './glowField.js';
import { createOrbit } from './camera.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * Held-out lines split by the lesson's own byte-level BPE, trained on a
 * mostly-English toy corpus. Each row is one line; tile width is the
 * token's byte length, so rows of similar byte length stretch to very
 * different token counts. Gold is the English line the merges were
 * learned for; rose is Finnish, a language the corpus never saw, cut
 * into near-single bytes. Drag the merges control: more merges shorten
 * every row, but the ratio between rows barely moves, because merges
 * are bought where the training text is. Readouts are exact fertilities
 * (tokens per word) from the same model file.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const boxes = createBoxField(gl, 512);
  const glow = createGlowField(gl, 512);
  let params = { ...initial };
  let plan = planFertility({ merges: params.merges });
  let clock = 0;
  let size = null;
  let finished = false;

  const rowColour = (id) => (id === 'english' ? colours.gold
    : id === 'finnish' ? colours.rose
      : id === 'emoji' ? colours.violet
        : colours.sky);

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.merges !== params.merges) {
        params = { ...next };
        plan = planFertility({ merges: params.merges });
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
      boxes.clear(); glow.clear();
      plan.rows.forEach((row, r) => {
        const z = (r - (plan.rows.length - 1) / 2) * config.rowGap;
        const colour = rowColour(row.id);
        let x = -config.span / 2;
        row.tokens.forEach((token, i) => {
          const width = Math.max(config.minTile, token.bytes * config.byteWidth);
          const reveal = Math.max(0, Math.min(1, grown * 1.6 - i * 0.02 - r * 0.04));
          const height = 0.05 + config.peakHeight * reveal;
          boxes.add(
            [x + width / 2, 0, z],
            [width * 0.88, height, config.rowGap * 0.62],
            blend([0.07, 0.17, 0.28], colour, 0.85),
            0.35 + 0.55 * reveal,
          );
          if (token.bytes >= 4) {
            glow.add([x + width / 2, height + 0.04, z], colour, 18, 0.5 * reveal);
          }
          x += width + config.gap;
        });
      });
      beginScene(gl, colours.night);
      boxes.draw(view);
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 200, Math.max(200, x)),
            Math.min(size.height - 14, Math.max(14, y)), {
              font: `600 13px ${fontFamily}`, night: palette.night, colour,
            });
        };
        const front = (plan.rows.length / 2) * config.rowGap + 0.15;
        label([0, 0, front], 'each row: one held-out line, tile width = token bytes', palette.ice);
        label([0, config.peakHeight + 0.3, -front + 0.2],
          'gold English · rose Finnish (unseen in training)', palette.gold);
      }
    },
    readouts() {
      return [
        { label: 'English fertility', value: `${plan.englishFertility.toFixed(2)} tokens/word` },
        { label: 'Finnish fertility', value: `${plan.finnishFertility.toFixed(2)} tokens/word` },
        { label: 'Same idea, cost ratio', value: `${plan.ratio.toFixed(1)}×` },
      ];
    },
    dispose() { boxes.dispose(); glow.dispose(); },
  };
}
