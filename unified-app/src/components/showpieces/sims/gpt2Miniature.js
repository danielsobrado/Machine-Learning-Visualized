import { configById, countWeights, kvCacheInfo } from '../../../animations/gpt2-comprehensive/gpt2Model.js';
import asset from '../assets/sorter.json';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { generateMiniature } from './gpt2MiniatureModel.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';

/*
 * A trained miniature, not GPT-2: the letter sorter (width 32, 2 layers)
 * generates its sorted output one token at a time through the lesson's
 * own temperature/top-p sampling. Bars are the renormalised candidate
 * probabilities at the current step; gold is the token the seeded draw
 * picked. Readouts quote the real GPT-2 small numbers beside it so the
 * stand-in is never mistaken for the subject.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const boxes = createBoxField(gl, 64);
  let params = { ...initial };
  let run = generateMiniature(asset, params);
  let clock = 0;
  let size = null;
  let finished = false;

  const small = configById('small');
  const stepAt = () => Math.min(run.steps.length - 1, Math.floor(clock / config.stepSeconds));
  const rebuild = () => {
    run = generateMiniature(asset, params);
    clock = 0;
    finished = false;
  };

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.word !== params.word || next.temperature !== params.temperature
        || next.topP !== params.topP || next.seed !== params.seed) {
        params = { ...next };
        rebuild();
      }
    },
    update(seconds) {
      clock += seconds;
      return clock < run.steps.length * config.stepSeconds;
    },
    finish() { finished = true; clock = run.steps.length * config.stepSeconds; },
    restart() { clock = 0; finished = false; },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    progress: () => (finished ? 1 : Math.min(1, clock / (run.steps.length * config.stepSeconds))),
    seek(fraction) { clock = fraction * run.steps.length * config.stepSeconds; finished = false; },
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const step = run.steps[stepAt()];
      const shown = step.kept.slice(0, 10);
      const grown = finished ? 1 : Math.min(1, (clock % config.stepSeconds) / (config.stepSeconds * 0.6) + 0.25);
      boxes.clear();
      shown.forEach((entry, i) => {
        const x = (i - (shown.length - 1) / 2) * config.spacing;
        const height = Math.max(0.02, entry.probability * config.barHeight * grown);
        const picked = entry.symbol === step.symbol;
        boxes.add([x, config.baseY + height / 2, 0], [config.spacing * 0.62, height, 0.22],
          picked ? colours.gold : blend(colours.night, colours.ice, 0.55), picked ? 0.75 : 0.4);
      });
      // Plinth marking probability 1.0 would reach barHeight; baseline rule.
      boxes.add([0, config.baseY - 0.03, 0], [shown.length * config.spacing, 0.015, 0.3],
        blend(colours.night, colours.ice, 0.5), 0.35);
      beginScene(gl, colours.night);
      boxes.draw(view);
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 110, Math.max(110, x)),
            Math.min(size.height - 14, Math.max(14, y)), {
              font: `600 12px ${fontFamily}`, night: palette.night, colour,
            });
        };
        const written = run.steps.slice(0, stepAt() + 1).filter((entry) => !entry.done)
          .map((entry) => entry.symbol).join('');
        label([0, config.baseY + config.barHeight + 0.28, 0],
          `${run.letters.join('')} > ${written}${step.done ? '.' : ''}   next: '${step.symbol}' at ${(step.probability * 100).toFixed(1)}% after renormalising`,
          palette.gold);
        shown.forEach((entry, i) => {
          const x = (i - (shown.length - 1) / 2) * config.spacing;
          label([x, config.baseY - 0.22, 0], entry.symbol, palette.ice);
        });
        label([0, config.baseY - 0.48, 0],
          `kept mass ${(step.keptMass * 100).toFixed(1)}% before renormalising · miniature, not GPT-2 weights`,
          palette.ice);
      }
    },
    readouts() {
      const step = run.steps[stepAt()];
      return [
        { label: 'Next-token probability', value: `${(step.probability * 100).toFixed(1)}% for '${step.symbol}'` },
        { label: 'GPT-2 small parameters', value: countWeights(small).total.toLocaleString('en-US') },
        { label: 'KV cache at 1,024', value: `${kvCacheInfo(small, 1024, 2).mebibytes} MiB in fp16` },
      ];
    },
    dispose() { boxes.dispose(); },
  };
}
