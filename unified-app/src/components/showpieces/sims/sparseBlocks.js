import { planBlocks } from '../../../animations/native-sparse-attention/nsaModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * The seeded NSA toy as a plate: eight context blocks on the left, the query
 * on the right. Ribbon brightness is block importance derived from the
 * compression branch; gold blocks are read in full, ice blocks only through
 * their summary, rose marks a signal block the ranking missed.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 256);
  const glow = createGlowField(gl, 1024);
  let params = { ...initial };
  let plan = planBlocks({
    pattern: params.pattern, topK: Math.round(params.topK),
    sharpness: params.sharpness, seed: config.seed,
  });
  let clock = 0;
  let size = null;
  let finished = false;

  const blockPos = (id) => [-1.25, ((id + 0.5) / plan.blocks.length - 0.5) * config.spread, 0];
  const queryPos = [1.25, 0, 0];

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.pattern !== params.pattern
        || Math.round(next.topK) !== Math.round(params.topK)
        || next.sharpness !== params.sharpness) {
        params = { ...next };
        plan = planBlocks({
          pattern: params.pattern, topK: Math.round(params.topK),
          sharpness: params.sharpness, seed: config.seed,
        });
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
      glow.add(queryPos, colours.ice, 44, 0.95);
      for (const block of plan.blocks) {
        const missed = block.hasSignal && !block.selected;
        const colour = missed ? colours.rose : block.selected ? colours.gold : colours.sky;
        const strength = 0.2 + Math.min(0.8, block.importance * 3);
        ribbons.add({
          from: blockPos(block.id), to: queryPos, colour,
          alpha: block.selected ? strength : strength * 0.45,
          width: block.selected ? 6.5 : 2.6,
          lift: (block.id - 3.5) * 0.035, grown,
        });
        glow.add(blockPos(block.id), blend(colours.night, colour, strength),
          block.selected ? 34 : 18, strength);
        if (block.selected) {
          for (let p = 0; p < 26; p += 1) {
            const t = (clock * 0.3 + p / 26) % 1;
            glow.add(
              blockPos(block.id).map((v, axis) => v + (queryPos[axis] - v) * t),
              colours.gold, 16, 0.65 * Math.sin(Math.PI * t),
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
          drawLabel(context, text, Math.min(size.width - 100, Math.max(100, x)), Math.min(size.height - 14, Math.max(14, y)), {
            font: `600 13px ${fontFamily}`, night: palette.night, colour,
          });
        };
        label([-1.25, 0.78, 0], 'context blocks (gold read in full)', palette.ice);
        label([1.25, 0.3, 0], 'query', palette.ice);
        label([0, -0.82, 0],
          `dense mass recalled ${(plan.recall * 100).toFixed(0)}% · gated error ${(plan.gatedError * 100).toFixed(0)}%`,
          palette.gold);
      }
    },
    readouts() {
      return [
        { label: 'Dense mass recalled', value: `${(plan.recall * 100).toFixed(1)}%` },
        { label: 'Gated output error', value: `${(plan.gatedError * 100).toFixed(1)}%` },
        { label: 'Tokens read', value: `${plan.reads} of ${plan.denseReads}` },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
