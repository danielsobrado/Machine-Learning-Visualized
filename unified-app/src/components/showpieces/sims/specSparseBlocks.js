import { planSpecSparse } from '../../../animations/spec-sparse-attention/specSparseModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * The seeded spec-sparse toy as a plate: 32 context blocks on the left,
 * verifier rows on the right. Ribbons are each row's routed block set;
 * gold blocks are the Collect-2-Query guided set for the next draft,
 * rose marks a high-mass block the guidance missed. Ribbon brightness
 * follows the block's future dense mass from the lesson model.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 512);
  const glow = createGlowField(gl, 2048);
  let params = { ...initial };
  const build = () => planSpecSparse({
    pattern: params.pattern,
    k: Math.round(params.k),
    drift: params.drift,
    seed: config.seed,
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  const blockPos = (id) => [-1.3, ((id + 0.5) / plan.blocks.length - 0.5) * config.spread, 0];
  const rowPos = (i) => [1.3, ((i + 0.5) / plan.sets.length - 0.5) * config.spread * 0.62, 0];

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.pattern !== params.pattern
        || Math.round(next.k) !== Math.round(params.k)
        || next.drift !== params.drift) {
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
      ribbons.clear();
      glow.clear();
      plan.sets.forEach((set, row) => {
        glow.add(rowPos(row), colours.ice, 30, 0.9);
        for (const id of set) {
          const block = plan.blocks[id];
          const colour = block.guided ? colours.gold : colours.sky;
          const strength = 0.25 + Math.min(0.75, block.mass * 2.4);
          ribbons.add({
            from: blockPos(id), to: rowPos(row), colour,
            alpha: strength * 0.8,
            width: block.guided ? 5.5 : 3,
            lift: (row - plan.sets.length / 2) * 0.03,
            grown,
          });
        }
      });
      for (const block of plan.blocks) {
        const colour = block.missed ? colours.rose
          : block.guided ? colours.gold : colours.sky;
        const strength = 0.18 + Math.min(0.82, block.mass * 2.6);
        glow.add(blockPos(block.id), blend(colours.night, colour, strength),
          block.guided || block.missed ? 26 : 13, strength);
        if (block.guided) {
          for (let p = 0; p < 14; p += 1) {
            const t = (clock * 0.3 + p / 14) % 1;
            const target = rowPos(plan.sets.length - 1);
            glow.add(
              blockPos(block.id).map((v, axis) => v + (target[axis] - v) * t),
              colours.gold, 13, 0.55 * Math.sin(Math.PI * t),
            );
          }
        }
      }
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
        label([-1.3, 0.92, 0], 'KV blocks (gold = guided set)', palette.ice);
        label([1.3, 0.62, 0], 'verifier rows', palette.ice);
        label([0, -0.92, 0],
          `guided recall ${(plan.recall * 100).toFixed(0)}% · exact loads ${plan.loads.exact} vs naive ${plan.loads.naive}`,
          palette.gold);
      }
    },
    readouts() {
      return [
        { label: 'Guided recall', value: `${(plan.recall * 100).toFixed(1)}%` },
        { label: 'Block loads exact / naive', value: `${plan.loads.exact} / ${plan.loads.naive}` },
        { label: 'Shared-index extra error', value: `${(plan.sharedExtra * 100).toFixed(1)}%` },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
