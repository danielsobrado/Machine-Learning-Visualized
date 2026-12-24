import { planTree } from '../../../animations/eagle-3-1-speculative-decoding/speculativeModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * A seeded draft tree from the lesson model: ribbons are draft branches,
 * the gold path is the accepted prefix of one real rejection-sampling
 * round, rose is the chain past the first rejection. Branch brightness
 * follows exact path probability under q. Controls re-plan the tree.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 512);
  const glow = createGlowField(gl, 1024);
  let params = { ...initial };
  let plan = planTree({
    alignment: params.alignment, gamma: Math.round(params.gamma),
    width: Math.round(params.width), seed: config.seed,
  });
  let clock = 0;
  let size = null;
  let finished = false;

  const layout = () => {
    const perDepth = new Map();
    const positions = new Map([[-1, [-1.35, 0, 0]]]);
    for (const node of plan.nodes) {
      const index = perDepth.get(node.depth) ?? 0;
      perDepth.set(node.depth, index + 1);
      const count = plan.width ** node.depth;
      positions.set(node.id, [
        -1.35 + node.depth * config.depthGap,
        ((index + 0.5) / count - 0.5) * config.spread,
        (node.branch - (plan.width - 1) / 2) * 0.06,
      ]);
    }
    return positions;
  };
  let positions = layout();
  const phase = () => (finished ? plan.gamma + 1 : (clock / config.stepSeconds) % (plan.gamma + 2));

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.alignment !== params.alignment
        || Math.round(next.gamma) !== Math.round(params.gamma)
        || Math.round(next.width) !== Math.round(params.width)) {
        params = { ...next };
        plan = planTree({
          alignment: params.alignment, gamma: Math.round(params.gamma),
          width: Math.round(params.width), seed: config.seed,
        });
        positions = layout();
        clock = 0;
        finished = false;
      }
    },
    update(seconds) { clock += seconds; return true; },
    finish() { finished = true; },
    restart() { clock = 0; finished = false; },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    progress: () => Math.min(1, phase() / (plan.gamma + 1)),
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const grown = phase();
      ribbons.clear();
      glow.clear();
      glow.add(positions.get(-1), colours.ice, 42, 0.95);
      for (const node of plan.nodes) {
        const from = positions.get(node.parent);
        const to = positions.get(node.id);
        const colour = node.onAcceptedPath
          ? colours.gold
          : node.beyondRejection ? colours.rose : colours.sky;
        const strength = node.onAcceptedPath ? 1 : 0.25 + Math.min(0.75, node.prob * 6);
        ribbons.add({
          from, to, colour, alpha: strength,
          width: node.onAcceptedPath ? 7 : 3.2,
          lift: 0.03, grown: Math.max(0, Math.min(1, grown - node.depth + 1)),
        });
        if (grown >= node.depth) {
          glow.add(to, blend(colours.night, colour, strength), node.onAcceptedPath ? 34 : 16, strength);
        }
      }
      // Particles stream along the accepted path.
      if (plan.accepted > 0) {
        const path = [positions.get(-1)];
        for (const node of plan.nodes) if (node.onAcceptedPath) path.push(positions.get(node.id));
        for (let p = 0; p < 90; p += 1) {
          const f = ((clock * 0.35 + p / 90) % 1) * (path.length - 1);
          const i = Math.min(path.length - 2, Math.floor(f));
          const t = f - i;
          glow.add(
            path[i].map((v, axis) => v + (path[i + 1][axis] - v) * t),
            colours.gold, 20, 0.75 * Math.sin(Math.PI * Math.min(1, f / (path.length - 1))),
          );
        }
      }
      beginScene(gl, colours.night);
      ribbons.draw(view, { time: clock, pixelRatio: size?.pixelRatio ?? 1 });
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 90, Math.max(90, x)), Math.min(size.height - 14, Math.max(14, y)), {
            font: `600 13px ${fontFamily}`, night: palette.night, colour,
          });
        };
        label([-1.35, 0.62, 0], 'verified prefix', palette.ice);
        label([0, -0.72, 0],
          `accepted ${plan.accepted} of ${plan.gamma} drafted · α = ${plan.alpha.toFixed(2)}`,
          palette.gold);
      }
    },
    readouts() {
      return [
        { label: 'α (acceptance)', value: plan.alpha.toFixed(3) },
        { label: 'Expected tokens', value: `${plan.tokens.toFixed(2)} chain · ${plan.treeTokens.toFixed(2)} tree` },
        { label: 'Nodes verified', value: `${plan.nodesVerified} for depth ${plan.gamma}` },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
