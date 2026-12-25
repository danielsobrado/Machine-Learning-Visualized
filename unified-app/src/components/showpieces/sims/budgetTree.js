import { planBudgetTree } from '../../../animations/test-time-compute-thinking-budgets/ttcModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * One seeded medium problem split into parallel attempts at a fixed
 * total budget, from the lesson model. Gold attempts are correct,
 * rose are the leading wrong answer, steel are scattered wrong
 * answers. The bright ringed attempt is the verifier's pick (highest
 * score, correctness unseen); labels report the exact population
 * accuracies at the same settings, so the single drawn problem is
 * never mistaken for the expectation.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 512);
  const glow = createGlowField(gl, 1024);
  let params = { ...initial };
  const build = () => planBudgetTree({
    budget: Math.round(params.budget),
    samples: Math.round(params.samples),
    dPrime: params.dPrime,
    seed: config.seed,
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  const attemptPos = (i) => [
    1.25,
    plan.attempts.length <= 1
      ? 0
      : ((i + 0.5) / plan.attempts.length - 0.5) * config.spread,
    (i % 2 ? 1 : -1) * 0.08,
  ];
  const kindColour = (kind) => (kind === 'correct'
    ? colours.gold
    : kind === 'leading-wrong' ? colours.rose : colours.steel);

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (Math.round(next.budget) !== Math.round(params.budget)
        || Math.round(next.samples) !== Math.round(params.samples)
        || next.dPrime !== params.dPrime) {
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
    progress: () => (finished ? 1 : Math.min(1, clock / config.seconds)),
    draw() {
      const view = orbit.aim({
        yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway,
      });
      const grown = finished ? 1 : Math.min(1, clock / config.seconds);
      ribbons.clear();
      glow.clear();
      const root = [-1.3, 0, 0];
      glow.add(root, colours.ice, 44, 0.95);

      plan.attempts.forEach((attempt, i) => {
        const to = attemptPos(i);
        const colour = kindColour(attempt.kind);
        const picked = attempt.id === plan.verifierPickId;
        ribbons.add({
          from: root, to, colour,
          alpha: picked ? 0.95 : 0.45,
          width: picked ? 7 : 3,
          lift: 0.12,
          grown: Math.max(0, Math.min(1, grown * 1.3 - i * 0.02)),
        });
        if (grown > 0.55) {
          glow.add(to, blend(colours.night, colour, 0.9), picked ? 40 : 22, 0.95);
          if (picked) glow.add(to, colours.paper, 16, 0.9);
        }
      });
      // Tokens stream from the problem into the attempts.
      for (let p = 0; p < 110; p += 1) {
        const attempt = plan.attempts[p % plan.attempts.length];
        const to = attemptPos(attempt.id);
        const f = (clock * 0.3 + p / 110) % 1;
        glow.add(
          root.map((v, axis) => v + (to[axis] - v) * f),
          kindColour(attempt.kind), 15, 0.55 * Math.sin(Math.PI * f),
        );
      }

      beginScene(gl, colours.night);
      ribbons.draw(view, { time: clock, pixelRatio: size?.pixelRatio ?? 1 });
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 130, Math.max(130, x)),
            Math.min(size.height - 14, Math.max(14, y)), {
              font: `600 13px ${fontFamily}`, night: palette.night, colour,
            });
        };
        label([-1.3, 0.55, 0], 'one problem', palette.ice);
        label([1.25, config.spread * 0.58, 0],
          `${plan.attempts.length} attempts × ${Math.round(plan.length).toLocaleString()} tokens`,
          palette.gold);
        label([0, -config.spread * 0.62, 0],
          `verifier pick ${plan.verifierCorrect ? 'correct' : 'wrong'} · majority ${plan.majorityCorrect ? 'correct' : 'wrong'} on this draw`,
          plan.verifierCorrect ? palette.gold : palette.rose);
      }
    },
    readouts() {
      return [
        { label: 'Serial, same budget', value: `${(plan.exact.serial * 100).toFixed(1)}%` },
        { label: 'Majority, exact', value: `${(plan.exact.majority * 100).toFixed(1)}%` },
        { label: 'Verifier, exact', value: `${(plan.exact.verifier * 100).toFixed(1)}%` },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
