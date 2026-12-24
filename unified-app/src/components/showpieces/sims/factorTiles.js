import {
  PRESETS, cholesky, factorCosts, lu, matMul, qr, residualNorm, svd, transpose,
  wilkinson,
} from '../../../animations/matrix-decompositions/decompositionModel.js';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * A (ice) splits into two factor plates whose tile heights are the exact
 * factor entries (log-scaled so Wilkinson growth stays on the plate),
 * computed by the lesson model. Switching method or matrix re-factors
 * for real: Cholesky on the indefinite preset fails at its pivot and the
 * second plate stays dark, because there is no factor to draw.
 */
export function planFactors(matrixId, method, size) {
  const A = matrixId === 'wilkinson'
    ? wilkinson(size)
    : PRESETS.find((p) => p.id === matrixId).A;
  if (method === 'lu') {
    const f = lu(A);
    return {
      A, left: f.L, right: f.U, leftName: 'L', rightName: 'U',
      ok: f.ok, growth: f.growth,
      residual: f.ok ? residualNorm(matMul(f.P, A), matMul(f.L, f.U)) : Infinity,
    };
  }
  if (method === 'qr') {
    const f = qr(A);
    return {
      A, left: f.Q, right: f.R, leftName: 'Q', rightName: 'R',
      ok: true, residual: f.residual, orthLoss: f.orthLoss,
    };
  }
  if (method === 'cholesky') {
    const f = cholesky(A);
    return {
      A, left: f.L, right: f.ok ? transpose(f.L) : null,
      leftName: 'L', rightName: 'Lᵀ', ok: f.ok,
      failedAt: f.failedAt, pivot: f.pivot,
      residual: f.ok ? f.residual : Infinity,
    };
  }
  const f = svd(A);
  const sigmaVt = f.sigma.map((s, i) => transpose(f.V)[i].map((v) => s * v));
  return {
    A, left: f.U, right: sigmaVt, leftName: 'U', rightName: 'ΣVᵀ',
    ok: true, residual: f.residual, kappa: f.kappa, sigma: f.sigma,
  };
}

export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const { gap, cell } = config;
  const boxes = createBoxField(gl, 3 * 16 * 16);
  const glow = createGlowField(gl, 220);
  let params = { ...initial };
  let plan = planFactors(params.matrix, params.method, Math.round(params.size));
  let clock = 0;
  let size = null;
  let finished = false;

  const steps = () => Math.max(plan.A.length, plan.A[0].length);
  const phase = () => (finished ? steps() : (clock / config.stepSeconds) % (steps() + 1.5));
  const height = (v) => 0.04 + Math.min(0.5, Math.log10(1 + Math.abs(v)) * 0.34);

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.matrix !== params.matrix || next.method !== params.method
        || Math.round(next.size) !== Math.round(params.size)) {
        params = { ...next };
        plan = planFactors(params.matrix, params.method, Math.round(params.size));
        clock = 0;
        finished = false;
      }
    },
    update(seconds) { clock += seconds; return true; },
    finish() { finished = true; },
    restart() { clock = 0; finished = false; },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    progress: () => Math.min(1, phase() / steps()),
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const active = Math.min(steps() - 1, Math.floor(phase()));
      const done = phase() >= steps();
      const plates = [
        { M: plan.A, x: -1.12, colour: colours.ice, name: 'A' },
        { M: plan.left, x: 0, colour: colours.sky, name: plan.leftName },
        { M: plan.right, x: 1.12, colour: plan.ok ? colours.gold : colours.rose, name: plan.rightName },
      ];
      boxes.clear();
      plates.forEach(({ M, x, colour }, plateIndex) => {
        if (!M) return;
        const rows = M.length;
        const cols = M[0].length;
        for (let i = 0; i < rows; i += 1) for (let j = 0; j < cols; j += 1) {
          const v = M[i][j];
          const revealed = plateIndex === 0 || done || Math.min(i, j) <= active;
          const hot = !done && plateIndex > 0 && Math.min(i, j) === active;
          boxes.add(
            [x + (j - (cols - 1) / 2) * gap, ((rows - 1) / 2 - i) * gap - cell / 2, 0],
            [cell, cell, revealed ? height(v) : 0.03],
            blend(colours.night, v < 0 ? colours.rose : colour, revealed ? (hot ? 1 : 0.55) : 0.12),
            revealed ? 0.35 + Math.min(1, Math.abs(v)) : 0.1,
          );
        }
      });
      glow.clear();
      if (!done && plan.ok) {
        const frac = phase() - Math.floor(phase());
        for (let p = 0; p < 160; p += 1) {
          const seed = ((p * 2654435761) % 1000) / 1000;
          const f = (frac + seed) % 1;
          const sx = -0.72;
          const ex = p % 2 === 0 ? -0.05 : 1.05;
          const sy = (seed - 0.5) * 0.9;
          const ey = (((seed * 7919) % 1) - 0.5) * 0.9;
          glow.add(
            [sx + (ex - sx) * f, sy + (ey - sy) * f + Math.sin(f * Math.PI) * 0.22, 0.14],
            p % 2 === 0 ? colours.sky : colours.gold,
            24,
            0.7 * Math.sin(f * Math.PI),
          );
        }
      }
      beginScene(gl, colours.night);
      boxes.draw(view);
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 70, Math.max(70, x)), Math.min(size.height - 14, Math.max(14, y)), {
            font: `600 13px ${fontFamily}`, night: palette.night, colour,
          });
        };
        label([-1.12, 0.72, 0], 'A', palette.ice);
        label([0, 0.72, 0], plan.leftName, palette.sky);
        label([1.12, 0.72, 0], plan.rightName, plan.ok ? palette.gold : palette.rose);
        label([0, -0.8, 0],
          plan.ok
            ? (done ? 'factors complete' : `elimination step ${active + 1}/${steps()}`)
            : `Cholesky fails at step ${plan.failedAt + 1}: pivot ${plan.pivot?.toFixed(2)} ≤ 0`,
          plan.ok ? palette.ice : palette.rose);
      }
    },
    readouts() {
      const cost = factorCosts(1000).find((r) => r.id === params.method);
      return [
        {
          label: 'Residual',
          value: plan.ok ? plan.residual.toExponential(1) : 'no factor exists',
        },
        {
          label: params.method === 'lu' ? 'Growth' : 'κ(A)',
          value: params.method === 'lu'
            ? `${plan.growth}×`
            : (plan.kappa ? plan.kappa.toPrecision(3) : '—'),
        },
        {
          label: 'Factor flops',
          value: cost ? `${(cost.factor / 1e9).toFixed(2)}G at n=1000` : '—',
        },
      ];
    },
    dispose() { boxes.dispose(); glow.dispose(); },
  };
}
