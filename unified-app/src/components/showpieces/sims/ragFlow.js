import { planRag } from '../../../animations/rag/ragModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * The seeded RAG toy as a plate: the 40 nearest documents on the left,
 * the retrieved context in the middle, the answer on the right. Gold
 * ribbons are the chunks that enter the prompt; rose marks a chunk the
 * user may not see (only reachable with the access filter off) or a
 * stale index copy. Brightness follows the exact cosine score from the
 * lesson model. Readouts are the paired-query aggregates, not this one
 * sample query.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 256);
  const glow = createGlowField(gl, 1024);
  let params = { ...initial };
  const build = () => planRag({
    seed: config.seed,
    updateRate: params.updateRate,
    k: Math.round(params.k),
    accessFilter: params.filter === 'on',
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  const docPos = (i) => [-1.35, ((i + 0.5) / plan.shown.length - 0.5) * config.spread, 0];
  const ctxPos = (i, count) => [0, count <= 1 ? 0 : ((i + 0.5) / count - 0.5) * config.spread * 0.45, 0];
  const answerPos = [1.35, 0, 0];

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.updateRate !== params.updateRate
        || Math.round(next.k) !== Math.round(params.k)
        || next.filter !== params.filter) {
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
      const retrieved = plan.shown.filter((d) => d.retrieved);
      retrieved.forEach((doc, i) => {
        const from = docPos(plan.shown.indexOf(doc));
        const mid = ctxPos(i, retrieved.length);
        const colour = doc.forbidden || doc.stale ? colours.rose : colours.gold;
        ribbons.add({
          from, to: mid, colour, alpha: 0.85, width: doc.gold ? 6 : 3.5,
          lift: 0.12, grown,
        });
        ribbons.add({
          from: mid, to: answerPos, colour, alpha: 0.55, width: 3,
          lift: -0.12, grown: Math.max(0, grown * 1.4 - 0.4),
        });
        glow.add(mid, colour, 24, 0.95);
        for (let p = 0; p < 10; p += 1) {
          const t = (clock * 0.35 + p / 10) % 1;
          glow.add(
            from.map((v, axis) => v + (mid[axis] - v) * t),
            colour, 12, 0.5 * Math.sin(Math.PI * t),
          );
        }
      });
      plan.shown.forEach((doc, i) => {
        const colour = doc.forbidden ? colours.rose
          : doc.retrieved ? colours.gold : colours.sky;
        const strength = 0.15 + Math.min(0.85, Math.max(0, doc.score));
        glow.add(docPos(i), blend(colours.night, colour, strength),
          doc.gold ? 30 : doc.retrieved ? 22 : 11, strength);
      });
      glow.add(answerPos, plan.goldRetrieved ? colours.mint : colours.rose, 36, 0.95);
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
        label([-1.35, 0.98, 0], 'nearest documents', palette.ice);
        label([0, 0.62, 0], 'retrieved context', palette.ice);
        label([1.35, 0.3, 0], 'answer', palette.ice);
        const r = plan.results;
        label([0, -0.98, 0],
          `RAG ${(r.rag.accuracy * 100).toFixed(0)}% vs parametric ${(r.parametric.accuracy * 100).toFixed(0)}% · leaks ${(r.rag.leakRate * 100).toFixed(0)}%`,
          palette.gold);
      }
    },
    readouts() {
      const r = plan.results;
      return [
        { label: 'RAG / parametric accuracy', value: `${(r.rag.accuracy * 100).toFixed(1)}% / ${(r.parametric.accuracy * 100).toFixed(1)}%` },
        { label: 'Prompt tokens RAG / long context', value: `${Math.round(r.rag.avgTokens)} / ${Math.round(r.longContext.avgTokens).toLocaleString()}` },
        { label: 'Queries leaking a private chunk', value: `${(r.rag.leakRate * 100).toFixed(1)}%` },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
