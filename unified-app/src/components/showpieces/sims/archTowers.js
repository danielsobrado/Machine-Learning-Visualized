import { planTowers } from '../../../animations/frontier-llm-architecture-overview/architectureModel.js';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * Disclosed frontier architectures as towers, segmented by where the
 * parameters live, computed from published configs by the lesson model.
 * Gold is what a token actually touches (active experts); dim sky is
 * the inactive expert mass an MoE stores but skips. Heights are
 * sqrt-scaled. The closed model is an empty plinth: no config is
 * published, so there is nothing honest to draw.
 */
const SEGMENT_COLOUR = {
  embedding: 'mint',
  attention: 'ice',
  dense: 'violet',
  activeExperts: 'gold',
  inactiveExperts: 'sky',
};

export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const boxes = createBoxField(gl, 256);
  const glow = createGlowField(gl, 512);
  let params = { ...initial };
  const build = () => planTowers({
    metric: params.metric,
    context: Math.round(params.contextK) * 1024,
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  const xOf = (i) => (i - (plan.towers.length - 1) / 2) * config.spacing;
  const baseY = -0.85;

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.metric !== params.metric
        || Math.round(next.contextK) !== Math.round(params.contextK)) {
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
      const grown = finished ? 1 : 1 - Math.exp(-clock * 1.6);
      boxes.clear();
      glow.clear();
      plan.towers.forEach((tower, i) => {
        const x = xOf(i);
        // Plinth for every model; the closed one stays empty.
        boxes.add([x, baseY - 0.05, 0], [0.42, 0.05, 0.42],
          blend(colours.night, tower.disclosed ? colours.ice : colours.rose, 0.35), 0.15);
        if (!tower.disclosed) {
          glow.add([x, baseY + 0.12, 0], colours.rose, 16, 0.5 + 0.3 * Math.sin(clock * 2));
          return;
        }
        const towerH = tower.height * config.maxHeight * grown;
        if (plan.metric === 'total') {
          let y = baseY;
          for (const seg of tower.segments) {
            const h = towerH * (seg.value / tower.total);
            if (h < 0.004) continue;
            const dim = seg.id === 'inactiveExperts';
            boxes.add([x, y + h / 2, 0], [0.34, h, 0.34],
              blend(colours.night, colours[SEGMENT_COLOUR[seg.id]], dim ? 0.32 : 0.85),
              dim ? 0.12 : 0.55);
            y += h;
          }
        } else {
          const colour = plan.metric === 'active' ? colours.gold : colours.ice;
          boxes.add([x, baseY + towerH / 2, 0], [0.34, Math.max(towerH, 0.01), 0.34],
            blend(colours.night, colour, 0.85), 0.55);
        }
        // Token stream rising past the active part of each tower.
        for (let p = 0; p < 10; p += 1) {
          const f = (clock * 0.25 + p / 10 + i * 0.13) % 1;
          glow.add([x, baseY + f * Math.max(towerH, 0.05), 0.26],
            colours.gold, 12, 0.5 * Math.sin(Math.PI * f));
        }
      });
      beginScene(gl, colours.night);
      boxes.draw(view);
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 80, Math.max(80, x)), Math.min(size.height - 14, Math.max(14, y)), {
            font: `600 12px ${fontFamily}`, night: palette.night, colour,
          });
        };
        plan.towers.forEach((tower, i) => {
          const top = tower.disclosed ? baseY + tower.height * config.maxHeight + 0.14 : baseY + 0.3;
          const text = tower.disclosed
            ? `${tower.name} ${plan.metric === 'kv'
              ? `${tower.kvAtContextGB.toFixed(1)} GB KV`
              : `${tower.value.toFixed(0)}B`}`
            : 'closed: undisclosed';
          label([xOf(i), top, 0], text, tower.disclosed ? palette.ice : palette.rose);
        });
        label([0, baseY - 0.22, 0],
          plan.metric === 'total'
            ? 'gold = active experts · dim = stored but skipped · heights sqrt-scaled'
            : 'heights sqrt-scaled · closed model has no published config',
          palette.gold);
      }
    },
    readouts() {
      const v3 = plan.towers.find((t) => t.id === 'deepseek-v3');
      const dense = plan.towers.find((t) => t.id === 'qwen3-32b');
      const oss = plan.towers.find((t) => t.id === 'gpt-oss-120b');
      return [
        { label: 'DeepSeek-V3 active share', value: `${(v3.activeShare * 100).toFixed(1)}% of ${v3.total.toFixed(0)}B` },
        { label: 'KV per token, dense 32B vs gpt-oss', value: `${dense.kvPerTokenKiB.toFixed(0)} vs ${oss.kvPerTokenKiB.toFixed(0)} KiB` },
        { label: 'Closed frontier config', value: 'undisclosed' },
      ];
    },
    dispose() { boxes.dispose(); glow.dispose(); },
  };
}
