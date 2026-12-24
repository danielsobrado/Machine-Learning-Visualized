import { planSubspaces } from '../../../animations/fundamental-subspaces/subspacesModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * Domain (left) and codomain (right) planes from the lesson model's SVD
 * bases. The sky plane is Row(A), the rose line through it is Null(A);
 * gold plane is Col(A), rose line is Null(Aᵀ). x slides along the null
 * line as the control moves and Ax stays put; b lifts off the column
 * plane by exactly the left-null amount, which is the residual. Each
 * side is scaled to fit the plate; directions and ratios within a side
 * are exact.
 */
const embed = (v) => (v.length === 2 ? [v[0], v[1], 0] : v.slice(0, 3));
const mul = (v, s) => v.map((x) => x * s);
const plus = (a, b) => a.map((x, i) => x + b[i]);
const len = (v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));

export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 1024);
  const glow = createGlowField(gl, 512);
  let params = { ...initial };
  const build = () => planSubspaces(params.matrix, {
    nullAmount: params.nullAmount,
    leftAmount: params.leftAmount,
    eps: 10 ** params.epsLog,
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  const domainCentre = [-config.spread, 0, 0];
  const codomainCentre = [config.spread, 0, 0];

  function drawPlane(centre, basis, colour, alpha) {
    const [u, v] = basis.map(embed);
    const R = config.planeRadius;
    for (let i = -config.grid; i <= config.grid; i += 1) {
      const t = (i / config.grid) * R;
      const a = plus(centre, plus(mul(u, t), mul(v, -R)));
      const b = plus(centre, plus(mul(u, t), mul(v, R)));
      const c = plus(centre, plus(mul(u, -R), mul(v, t)));
      const d = plus(centre, plus(mul(u, R), mul(v, t)));
      ribbons.add({ from: a, to: b, colour, alpha, width: 1.6, lift: 0, grown: 1 });
      ribbons.add({ from: c, to: d, colour, alpha, width: 1.6, lift: 0, grown: 1 });
    }
  }

  function drawLine(centre, direction, colour, alpha, width = 3) {
    if (!direction) return;
    const d = embed(direction);
    ribbons.add({
      from: plus(centre, mul(d, -config.planeRadius * 1.25)),
      to: plus(centre, mul(d, config.planeRadius * 1.25)),
      colour, alpha, width, lift: 0, grown: 1,
    });
  }

  function drawVector(centre, vector, scaleFactor, colour, width = 4) {
    const tip = plus(centre, mul(embed(vector), scaleFactor));
    ribbons.add({ from: centre, to: tip, colour, alpha: 0.95, width, lift: 0, grown: 1 });
    glow.add(tip, colour, 30, 0.95);
    return tip;
  }

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.matrix !== params.matrix
        || next.nullAmount !== params.nullAmount
        || next.leftAmount !== params.leftAmount
        || next.epsLog !== params.epsLog) {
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
      const { info } = plan;
      ribbons.clear();
      glow.clear();

      // Domain: row plane (sky), null line (rose), x decomposed.
      if (info.rowBasis.length >= 2) drawPlane(domainCentre, info.rowBasis, colours.sky, 0.32 * grown);
      else if (info.rowBasis.length === 1) drawLine(domainCentre, info.rowBasis[0], colours.sky, 0.8);
      drawLine(domainCentre, plan.z, colours.rose, 0.85);
      const domainScale = config.planeRadius / Math.max(1.4, len(plan.x));
      const visibleTip = drawVector(domainCentre, plan.xVisible, domainScale, colours.sky);
      const xTip = drawVector(domainCentre, plan.x, domainScale, colours.ice);
      if (plan.z && Math.abs(params.nullAmount) > 0.01) {
        ribbons.add({
          from: visibleTip, to: xTip, colour: colours.rose, alpha: 0.9, width: 3, lift: 0, grown: 1,
        });
      }

      // Codomain: column plane (gold), left-null line (rose), Ax and b.
      if (info.colBasis.length >= 2) drawPlane(codomainCentre, info.colBasis, colours.gold, 0.3 * grown);
      else if (info.colBasis.length === 1) drawLine(codomainCentre, info.colBasis[0], colours.gold, 0.8);
      drawLine(codomainCentre, plan.y, colours.rose, 0.85);
      const codomainScale = config.planeRadius / Math.max(1.4, len(plan.b), len(plan.Ax));
      const axTip = drawVector(codomainCentre, plan.Ax, codomainScale, colours.gold);
      const bTip = drawVector(codomainCentre, plan.b, codomainScale, colours.ice);
      if (plan.y && Math.abs(params.leftAmount) > 0.01) {
        ribbons.add({
          from: axTip, to: bTip, colour: colours.rose, alpha: 0.95, width: 3.5, lift: 0, grown: 1,
        });
      }

      // The map itself: a faint bridge between the two centres.
      ribbons.add({
        from: domainCentre, to: codomainCentre,
        colour: blend(colours.night, colours.ice, 0.5),
        alpha: 0.35, width: 2, lift: 0.12, grown,
      });

      beginScene(gl, colours.night);
      ribbons.draw(view);
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 80, Math.max(80, x)),
            Math.min(size.height - 14, Math.max(14, y)), {
              font: `600 13px ${fontFamily}`, night: palette.night, colour,
            });
        };
        label(plus(domainCentre, [0, config.planeRadius + 0.22, 0]),
          `Row(A) dim ${info.dims.row} · Null(A) dim ${info.dims.null}`, palette.sky);
        label(plus(codomainCentre, [0, config.planeRadius + 0.22, 0]),
          `Col(A) dim ${info.dims.col} · Null(Aᵀ) dim ${info.dims.leftNull}`, palette.gold);
        label(plus(xTip, [0, 0.14, 0]), 'x', palette.ice);
        label(plus(axTip, [0, 0.14, 0]), 'Ax', palette.gold);
        label(plus(bTip, [0, -0.16, 0]), 'b', palette.ice);
        label([0, -config.planeRadius - 0.3, 0],
          plan.consistent
            ? 'b lies in Col(A): solvable'
            : `b off Col(A) by ${plan.residual.toFixed(2)}: no solution`,
          plan.consistent ? palette.ice : palette.rose);
      }
    },
    readouts() {
      const { info } = plan;
      return [
        {
          label: 'Rank and dims',
          value: `r=${info.rank} · null ${info.dims.null} · left-null ${info.dims.leftNull}`,
        },
        {
          label: 'Residual ||Ax − b||',
          value: plan.residual < 1e-9 ? '0 — solvable' : plan.residual.toFixed(3),
        },
        {
          label: 'Invisible part of x',
          value: plan.z ? plan.invisibleNorm.toFixed(2) : 'none — Null(A) = {0}',
        },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
