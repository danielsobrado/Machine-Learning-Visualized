import { planMultimodal } from '../../../animations/multimodal-llm/multimodalModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * The seeded synthetic scene as a plate: patch tokens on the left
 * (brightness is exact patch coverage of the planted objects), the
 * connector's output tokens in the middle, the answer on the right.
 * Gold ribbons carry the small object's surviving evidence; rose marks
 * the glyph stroke whose coverage is a few percent of a patch. Switch
 * the connector to pooling and the middle column thins while the small
 * object's ribbon fades; switch to a resampler and the middle column
 * is capped at Q however fine the grid gets. Readouts are the lesson
 * model's paired measurements, not this one scene.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 512);
  const glow = createGlowField(gl, 4096);
  let params = { ...initial };
  const build = () => planMultimodal({
    seed: config.seed,
    grid: Math.round(params.grid),
    connector: params.connector,
    queries: config.queries,
    pool: config.pool,
    prior: params.prior,
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  const patchPos = (p) => [
    -1.35 + ((p.i + 0.5) / plan.grid - 0.5) * config.patchSpread,
    ((p.j + 0.5) / plan.grid - 0.5) * config.patchSpread * 1.6,
    0,
  ];
  const shownConnectorTokens = () => Math.min(config.maxShownTokens, plan.plan.visualTokens);
  const tokenPos = (i, count) => [
    0,
    count <= 1 ? 0 : ((i + 0.5) / count - 0.5) * config.spread,
    0,
  ];
  const answerPos = [1.35, 0, 0];

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (Math.round(next.grid) !== Math.round(params.grid)
        || next.connector !== params.connector
        || next.prior !== params.prior) {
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
      const tokens = shownConnectorTokens();
      const signalPatches = plan.patches.filter((p) => p.signal > 0.02);
      signalPatches.forEach((patch, idx) => {
        const from = patchPos(patch);
        const mid = tokenPos(idx % tokens, tokens);
        const colour = patch.owner === 'glyph' ? colours.rose
          : patch.owner === 'small' ? colours.gold : colours.sky;
        ribbons.add({
          from, to: mid, colour,
          alpha: 0.25 + 0.65 * patch.signal,
          width: 1.5 + 5 * patch.signal,
          lift: 0.1, grown,
        });
      });
      for (let i = 0; i < tokens; i += 1) {
        const mid = tokenPos(i, tokens);
        glow.add(mid, colours.mint, 16, 0.8);
        ribbons.add({
          from: mid, to: answerPos, colour: colours.mint,
          alpha: 0.3, width: 2, lift: -0.1,
          grown: Math.max(0, grown * 1.4 - 0.4),
        });
      }
      plan.patches.forEach((patch) => {
        const colour = patch.owner === 'glyph' ? colours.rose
          : patch.owner === 'small' ? colours.gold
            : patch.owner === 'large' ? colours.sky : colours.steel;
        const strength = 0.12 + 0.88 * patch.signal;
        glow.add(patchPos(patch), blend(colours.night, colour, strength),
          patch.signal > 0.5 ? 13 : 8, strength);
      });
      const smallRate = plan.byObject.small.rate;
      glow.add(answerPos, smallRate > 0.5 ? colours.mint : colours.rose, 36, 0.95);
      beginScene(gl, colours.night);
      ribbons.draw(view, { time: clock, pixelRatio: size?.pixelRatio ?? 1 });
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 120, Math.max(120, x)), Math.min(size.height - 14, Math.max(14, y)), {
            font: `600 13px ${fontFamily}`, night: palette.night, colour,
          });
        };
        label([-1.35, 1.0, 0], `${plan.grid}x${plan.grid} patches`, palette.ice);
        label([0, 1.0, 0], `${plan.plan.visualTokens.toLocaleString()} connector tokens`, palette.ice);
        label([1.35, 0.3, 0], 'answer', palette.ice);
        label([0, -1.02, 0],
          `small object ${(smallRate * 100).toFixed(0)}% · glyph ${(plan.byObject.glyph.rate * 100).toFixed(0)}% · hallucination ${(plan.hallucination * 100).toFixed(0)}%`,
          palette.gold);
      }
    },
    readouts() {
      return [
        { label: 'Small-object accuracy', value: `${(plan.byObject.small.rate * 100).toFixed(1)}%` },
        { label: 'Visual tokens', value: plan.plan.inSequence ? plan.plan.visualTokens.toLocaleString() : `${plan.plan.visualTokens} (side)` },
        { label: 'Hallucination when absent', value: `${(plan.hallucination * 100).toFixed(1)}%` },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
