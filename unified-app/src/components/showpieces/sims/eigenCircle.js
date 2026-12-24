import { matVec, planEigen } from '../../../animations/eigenvalue/eigenvalueModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, drawLabel, rgbPalette } from './scene.js';

/*
 * Unit circle (ice) and its image under A (gold), from the lesson model.
 * Eigenvector lines are drawn where real ones exist: gold for the first,
 * rose for the second; a defective matrix gets one line, a complex pair
 * gets none because no real direction is invariant. The sky test vector
 * is carried through repeated applications of A (renormalised to the
 * circle for direction); readouts report the true growth and the
 * alignment |cos(Ax, x)|, which is 1 exactly on an eigenvector.
 */
const lift = (v, z = 0) => [v[0], v[1], z];
const fmtLambda = (e) => (e.im === 0
  ? e.re.toFixed(2)
  : `${e.re.toFixed(2)}${e.im > 0 ? '+' : '−'}${Math.abs(e.im).toFixed(2)}i`);

export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 2048);
  const glow = createGlowField(gl, 512);
  let params = { ...initial };
  const build = () => planEigen(params.matrix, {
    angleDeg: params.angle,
    power: params.power,
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  // Scale so both circle and image fit: image radius is ||A||.
  const scaleFor = () => {
    let maxR = 1;
    for (let i = 0; i < 72; i += 1) {
      const t = (i / 72) * Math.PI * 2;
      const y = matVec(plan.A, [Math.cos(t), Math.sin(t)]);
      maxR = Math.max(maxR, Math.hypot(y[0], y[1]));
    }
    return config.radius / maxR;
  };

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.matrix !== params.matrix || next.angle !== params.angle || next.power !== params.power) {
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
      const s = scaleFor();
      const { info } = plan;
      ribbons.clear();
      glow.clear();

      // Axes.
      for (const dir of [[1, 0], [0, 1]]) {
        ribbons.add({
          from: lift(dir.map((x) => -x * config.radius * 1.08)),
          to: lift(dir.map((x) => x * config.radius * 1.08)),
          colour: colours.ice, alpha: 0.18, width: 1.4, lift: 0, grown: 1,
        });
      }

      // Unit circle and its image, segment by segment.
      const seg = config.segments;
      for (let i = 0; i < seg; i += 1) {
        const t0 = (i / seg) * Math.PI * 2;
        const t1 = ((i + 1) / seg) * Math.PI * 2;
        const u0 = [Math.cos(t0), Math.sin(t0)];
        const u1 = [Math.cos(t1), Math.sin(t1)];
        ribbons.add({
          from: lift(u0.map((x) => x * s)), to: lift(u1.map((x) => x * s)),
          colour: colours.ice, alpha: 0.55, width: 2, lift: 0, grown,
        });
        const y0 = matVec(plan.A, u0);
        const y1 = matVec(plan.A, u1);
        ribbons.add({
          from: lift(y0.map((x) => x * s)), to: lift(y1.map((x) => x * s)),
          colour: colours.gold, alpha: 0.9, width: 2.6, lift: 0, grown,
        });
        // Faint spokes every few segments show where points travel.
        if (i % config.spokeEvery === 0) {
          ribbons.add({
            from: lift(u0.map((x) => x * s)), to: lift(y0.map((x) => x * s)),
            colour: colours.sky, alpha: 0.22, width: 1.4, lift: 0, grown,
          });
        }
      }

      // Eigenvector lines (only real ones exist to draw).
      const lineColours = [colours.gold, colours.rose];
      info.eigenvectors.forEach((v, i) => {
        if (!v) return;
        const reach = config.radius * 1.12;
        ribbons.add({
          from: lift(v.map((x) => -x * reach)), to: lift(v.map((x) => x * reach)),
          colour: lineColours[i], alpha: 0.95, width: 3.4, lift: 0, grown: 1,
        });
        const tip = matVec(plan.A, v);
        glow.add(lift(tip.map((x) => x * s)), lineColours[i], 26, 0.95);
      });

      // Test vector trajectory under repeated A (direction on the circle).
      plan.trajectory.forEach((v, i) => {
        const p = lift(v.map((x) => x * s));
        glow.add(p, i === 0 ? colours.ice : colours.sky, i === plan.trajectory.length - 1 ? 34 : 18, 0.95);
        if (i > 0) {
          ribbons.add({
            from: lift(plan.trajectory[i - 1].map((x) => x * s)), to: p,
            colour: colours.sky, alpha: 0.85, width: 2.6, lift: 0.02, grown,
          });
        }
      });

      beginScene(gl, colours.night);
      ribbons.draw(view);
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 90, Math.max(90, x)),
            Math.min(size.height - 14, Math.max(14, y)), {
              font: `600 13px ${fontFamily}`, night: palette.night, colour,
            });
        };
        label([0, config.radius + 0.24, 0],
          `λ = ${info.eigenvalues.map(fmtLambda).join(', ')} · ${info.kind.replaceAll('-', ' ')}`,
          palette.gold);
        const last = plan.trajectory[plan.trajectory.length - 1];
        label(lift(last.map((x) => x * s)).map((x, i) => (i === 1 ? x + 0.16 : x)),
          `A^${params.power}x direction`, palette.sky);
        label([0, -config.radius - 0.3, 0],
          info.kind === 'complex'
            ? 'no real eigenvector: every direction turns'
            : info.defective
              ? 'one eigenvector for a double eigenvalue'
              : `alignment |cos(Ax, x)| = ${plan.alignment.toFixed(3)}`,
          info.kind === 'complex' || info.defective ? palette.rose : palette.ice);
      }
    },
    readouts() {
      const { info } = plan;
      return [
        {
          label: 'Eigenvalues',
          value: info.eigenvalues.map(fmtLambda).join(', '),
        },
        {
          label: 'Alignment |cos(Ax, x)|',
          value: plan.alignment.toFixed(4),
        },
        {
          label: `Growth ||A^${params.power}x||`,
          value: plan.growth.toExponential(2),
        },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
