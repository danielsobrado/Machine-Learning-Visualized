import {
  gemmCost, multiply, seededMatrix, tilingTraffic,
} from '../../../animations/matrix-multiplication/matmulModel.js';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * Tiles of A (sky) and B (mint) stream into C (gold). C cell height and glow
 * are its exact partial sum after the active k-tile, computed by the lesson
 * model from seeded matrices — the same numbers the lesson plate edits.
 * Readouts price the shape as a 4096-wide fp16 GEMM on the stated machine.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const { rows: maxRows, inner: K, cols: N, gap, cell } = config;
  const A = seededMatrix(maxRows, K, config.seed);
  const B = seededMatrix(K, N, config.seed + 4);
  const C = multiply(A, B);
  const maxAbs = Math.max(...C.flat().map(Math.abs));
  const boxes = createBoxField(gl, maxRows * K + K * N + maxRows * N);
  const glow = createGlowField(gl, 240);
  let params = { ...initial };
  let clock = 0;
  let size = null;
  let finished = false;

  const steps = () => Math.ceil(K / params.tile);
  const phase = () => (finished ? steps() : (clock / config.stepSeconds) % (steps() + 1.5));
  const partial = (i, j) => {
    const upto = Math.min(K, (Math.floor(Math.min(phase(), steps() - 1)) + 1) * params.tile);
    let sum = 0;
    for (let t = 0; t < (phase() >= steps() ? K : upto); t += 1) sum += A[i][t] * B[t][j];
    return sum;
  };

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.m !== params.m || next.tile !== params.tile || next.order !== params.order) {
        params = { ...next };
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
      const m = Math.round(params.m);
      const activeT = Math.min(steps() - 1, Math.floor(phase()));
      const done = phase() >= steps();
      const inTile = (t) => t >= activeT * params.tile && t < (activeT + 1) * params.tile;
      const ax = -1.12; const bx = 0; const cx = 1.12;
      const yOf = (i, count) => ((count - 1) / 2 - i) * gap;
      const xOf = (centre, j, count) => centre + (j - (count - 1) / 2) * gap;

      boxes.clear();
      for (let i = 0; i < m; i += 1) for (let t = 0; t < K; t += 1) {
        const hot = !done && inTile(t);
        boxes.add(
          [xOf(ax, t, K), yOf(i, m) - cell / 2, 0],
          [cell, cell, 0.05],
          blend(colours.night, colours.sky, hot ? 0.95 : 0.35),
          hot ? 1 : 0.25,
        );
      }
      for (let t = 0; t < K; t += 1) for (let j = 0; j < N; j += 1) {
        const hot = !done && inTile(t);
        boxes.add(
          [xOf(bx, j, N), yOf(t, K) * 0.62 + 0.42, -0.18],
          [cell, cell, 0.05],
          blend(colours.night, colours.mint, hot ? 0.95 : 0.35),
          hot ? 1 : 0.25,
        );
      }
      for (let i = 0; i < m; i += 1) for (let j = 0; j < N; j += 1) {
        const p = partial(i, j);
        const strength = Math.min(1, Math.abs(p) / maxAbs);
        boxes.add(
          [xOf(cx, j, N), yOf(i, m) - cell / 2, 0],
          [cell, cell, 0.05 + strength * 0.22],
          blend(colours.night, p >= 0 ? colours.gold : colours.rose, 0.25 + 0.75 * strength),
          0.2 + strength,
        );
      }

      glow.clear();
      if (!done) {
        const frac = phase() - Math.floor(phase());
        for (let p = 0; p < 180; p += 1) {
          const seed = ((p * 2654435761) % 1000) / 1000;
          const i = Math.floor(seed * m) % m;
          const j = Math.floor(((seed * 7919) % 1) * N) % N;
          const f = (frac + seed) % 1;
          const fromA = p % 2 === 0;
          const sx = fromA ? ax + (K / 2) * gap : xOf(bx, j, N);
          const sy = fromA ? yOf(i, m) : 0.05;
          const ex = xOf(cx, j, N);
          const ey = yOf(i, m);
          const mx = (sx + ex) / 2;
          const my = Math.max(sy, ey) + 0.34;
          glow.add(
            [
              (1 - f) ** 2 * sx + 2 * (1 - f) * f * mx + f ** 2 * ex,
              (1 - f) ** 2 * sy + 2 * (1 - f) * f * my + f ** 2 * ey,
              0.12,
            ],
            fromA ? colours.ice : colours.mint,
            26,
            0.75 * Math.sin(f * Math.PI),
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
          drawLabel(context, text, Math.min(size.width - 56, Math.max(56, x)), Math.min(size.height - 14, Math.max(14, y)), {
            font: `600 13px ${fontFamily}`, night: palette.night, colour,
          });
        };
        label([ax, (m / 2) * gap + 0.16, 0], `A ${m}×${K}`, palette.ice);
        label([bx, 0.86, -0.18], `B ${K}×${N}`, palette.mint);
        label([cx, (m / 2) * gap + 0.16, 0], `C ${m}×${N}`, palette.gold);
        label([0, -0.78, 0], done ? 'C complete' : `${params.order} · k-tile ${activeT + 1}/${steps()}`, palette.ice);
      }
    },
    readouts() {
      const cost = gemmCost({ m: Math.round(params.m), n: 4096, k: 4096 });
      const traffic = tilingTraffic({ m: 1024, n: 1024, k: 1024, tile: params.tile * 16 });
      return [
        { label: 'Intensity', value: `${cost.intensity.toFixed(1)} FLOP/B` },
        { label: 'Achieved', value: `${cost.achievedTflops.toFixed(1)} of 100 TFLOP/s` },
        { label: 'Tile reuse', value: `${traffic.reuse.toFixed(0)}× less traffic` },
      ];
    },
    dispose() { boxes.dispose(); glow.dispose(); },
  };
}
