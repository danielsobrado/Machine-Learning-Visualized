import { planNeedle } from '../../../animations/long-context-frontier-models/longContextModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * One seeded attention trial from the lesson model: context positions
 * along a ribbon, query at the right end. Gold cell holds the needle,
 * rose cells contain similar distractors, ribbon brightness is exact
 * softmax mass per block. Readouts are success rates over seeded
 * trials at the same settings, plus the edge-depth comparison.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 512);
  const glow = createGlowField(gl, 1024);
  let params = { ...initial };
  const build = () => planNeedle({
    tokens: Math.round(2 ** params.tokensPow),
    position: params.position,
    similarShare: params.similar,
    seed: config.seed,
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;
  const cellPos = (cell) => [-1.55 + cell.fraction * 2.7, 0, 0];
  const queryPos = [1.45, 0.55, 0];

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.tokensPow !== params.tokensPow || next.position !== params.position
        || next.similar !== params.similar) {
        params = { ...next }; plan = build(); clock = 0; finished = false;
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
      glow.add(queryPos, colours.ice, 42, 0.95);
      const maxMass = Math.max(...plan.cells.map((c) => c.mass), 1e-9);
      plan.cells.forEach((cell, i) => {
        const pos = cellPos(cell);
        const colour = cell.needle ? colours.gold
          : cell.similar ? colours.rose : colours.steel;
        const share = cell.mass / maxMass;
        glow.add(pos, blend(colours.night, colour, cell.needle ? 1 : 0.35 + 0.65 * share),
          cell.needle ? 34 : 10 + 22 * share, 0.9);
        if (cell.needle || share > 0.25) {
          ribbons.add({
            from: pos, to: queryPos, colour,
            alpha: cell.needle ? 0.95 : 0.25 + 0.6 * share,
            width: cell.needle ? 7 : 2 + 5 * share,
            lift: 0.25,
            grown: Math.max(0, Math.min(1, grown * 1.4 - i * 0.004)),
          });
        }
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
        label([-1.55, -0.45, 0], 'context start', palette.ice);
        label(queryPos, 'query', palette.ice);
        const needle = plan.cells.find((c) => c.needle);
        if (needle) {
          label([cellPos(needle)[0], 0.45, 0],
            `needle ${plan.success ? 'found' : 'lost'} on this draw`,
            plan.success ? palette.gold : palette.rose);
        }
      }
    },
    readouts() {
      return [
        { label: 'Success at this depth', value: `${(plan.exactSuccess * 100).toFixed(0)}%` },
        { label: 'Success at the end', value: `${(plan.edgeSuccess * 100).toFixed(0)}%` },
        { label: 'Needle attention mass', value: `${(plan.exactMass * 100).toFixed(1)}%` },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
