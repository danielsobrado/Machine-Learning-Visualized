import { planFlash } from '../../../animations/flash-attention/flashAttentionModel.js';
import { createBoxField } from './boxField.js';
import { createGlowField } from './glowField.js';
import { createOrbit } from './camera.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * The tile grid of exact dense attention, streamed query-block by
 * query-block. Each tile is a Br x Bc block of scores computed in SRAM
 * and discarded; gold is the tile being computed, mint tiles are done,
 * rose tiles are causal-masked and never loaded. The grid is a scaled
 * picture (24 x 24 blocks); readouts are the lesson model's exact
 * traffic and causal accounting at the shipped shape.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const boxes = createBoxField(gl, 1024);
  const glow = createGlowField(gl, 64);
  let params = { ...initial };
  let plan = null;
  let clock = 0;
  let size = null;
  let finished = false;

  const rebuild = () => {
    plan = planFlash({
      n: Number(params.n),
      d: config.headDim,
      tileQ: params.tileQ,
      causal: params.causal === 'causal',
    });
  };
  rebuild();

  const grid = config.gridBlocks;
  const cell = config.span / grid;

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.n !== params.n || next.tileQ !== params.tileQ || next.causal !== params.causal) {
        params = { ...next };
        rebuild();
        clock = 0; finished = false;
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
      const causal = params.causal === 'causal';
      // Sweep in schedule order: query block outer, key block inner.
      const order = [];
      for (let qi = 0; qi < grid; qi += 1) {
        for (let kj = 0; kj < grid; kj += 1) {
          if (!(causal && kj > qi)) order.push([qi, kj]);
        }
      }
      const activeIndex = Math.min(order.length - 1, Math.floor(grown * order.length));
      const done = new Set(order.slice(0, activeIndex).map(([a, b]) => `${a},${b}`));
      const [activeQ, activeK] = order[activeIndex];

      boxes.clear(); glow.clear();
      for (let qi = 0; qi < grid; qi += 1) {
        for (let kj = 0; kj < grid; kj += 1) {
          const x = -config.span / 2 + (kj + 0.5) * cell;
          const z = -config.span / 2 + (qi + 0.5) * cell;
          const skipped = causal && kj > qi;
          const active = qi === activeQ && kj === activeK && !finished;
          const isDone = done.has(`${qi},${kj}`) || finished;
          const colour = skipped ? colours.rose
            : active ? colours.gold
              : isDone ? colours.mint : colours.sky;
          const height = skipped ? 0.03
            : active ? config.peakHeight
              : isDone ? config.peakHeight * 0.45 : 0.08;
          boxes.add(
            [x, 0, z],
            [cell * 0.86, height, cell * 0.86],
            blend([0.07, 0.17, 0.28], colour, skipped ? 0.35 : 0.85),
            skipped ? 0.25 : active ? 1 : 0.55,
          );
          if (active) glow.add([x, height + 0.05, z], colours.gold, 22, 0.8);
        }
      }
      beginScene(gl, colours.night);
      boxes.draw(view);
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 220, Math.max(220, x)),
            Math.min(size.height - 14, Math.max(14, y)), {
              font: `600 13px ${fontFamily}`, night: palette.night, colour,
            });
        };
        const front = config.span / 2 + 0.25;
        label([0, 0, front], 'query blocks down, key/value blocks across — tiles live in SRAM, then are discarded', palette.ice);
        label([0, config.peakHeight + 0.35, -front + 0.3],
          causal ? 'gold computing · mint done · rose causal, never loaded' : 'gold computing · mint done · every tile visited',
          palette.gold);
      }
    },
    readouts() {
      return [
        { label: 'HBM traffic vs standard', value: `${plan.traffic.trafficRatio.toFixed(2)}× less` },
        { label: 'Stored state', value: `${(plan.traffic.flashStoredBytes / 1024 ** 2).toFixed(1)} MiB, not ${(plan.traffic.standardStoredBytes / 1024 ** 2).toFixed(0)} MiB` },
        {
          label: 'Causal tiles skipped',
          value: params.causal === 'causal'
            ? `${plan.causalTiles.skipped.toLocaleString()} of ${(plan.causalTiles.visited + plan.causalTiles.skipped).toLocaleString()}`
            : 'none (full mask)',
        },
      ];
    },
    dispose() { boxes.dispose(); glow.dispose(); },
  };
}
