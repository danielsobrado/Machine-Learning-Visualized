import asset from '../assets/sorter.json';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, clamp01, drawLabel, rgbPalette, smooth } from './scene.js';
import { createSorter } from './sorterModel.js';
import { residualStats } from '../../../animations/transformer/transformerModel.js';

const HEAD_COLOURS = ['gold', 'rose', 'mint', 'violet'];
const SHEET_LABELS = ['Letters as numbers', 'After block 1', 'After block 2'];
const LONGEST = asset.maxLetters * 2 + 2;
const MIN_WEIGHT = 0.03;

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const sorter = createSorter(asset);
  const orbit = createOrbit(config.camera);
  const sheets = asset.layers + 1;
  const boxes = createBoxField(gl, sheets * LONGEST * asset.width);
  const ribbons = createRibbonField(gl, asset.layers * asset.heads * LONGEST);
  const colours = rgbPalette(palette);
  let params = initialParams;
  let trace;
  let peaks;
  let time = 0;
  let clock = 0;
  let size = null;

  // One beat lifts the whole word through the stack; each later beat writes one letter.
  const beats = () => trace.steps.length;
  const load = () => {
    const word = sorter.clean(params.word).length ? params.word : config.fallbackWord;
    trace = sorter.run(word);
    const { residuals } = trace.steps[trace.steps.length - 1];
    // One global scale across sheets, so residual-stream growth stays visible.
    const peak = Math.max(...residuals.flatMap((sheet) => sheet.flatMap((state) => [...state].map(Math.abs))));
    peaks = residuals.map(() => peak);
    time = 0;
  };
  load();

  const columnX = (column) => (column - (trace.symbols.length - 1) / 2) * config.columnGap;
  const sheetY = (sheet) => sheet * config.sheetGap;

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams(next) {
      const changed = next.word !== params.word;
      params = next;
      if (changed) load();
    },
    restart() { time = 0; },
    finish() { time = beats(); },
    progress: () => time / beats(),
    seek(fraction) { time = fraction * beats(); },
    update(seconds) {
      clock += seconds;
      time = Math.min(beats(), time + seconds / config.secondsPerLetter);
      return time < beats();
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const beat = Math.min(beats() - 1, Math.floor(time));
      const phase = time - beat;
      const step = trace.steps[beat];
      const newest = step.length - 1;
      const view = orbit.aim({ yawOffset: Math.sin(time * 0.35) * config.camera.sway });
      const rise = (sheet) => smooth((phase - sheet * 0.3) / 0.22);

      boxes.clear();
      step.residuals.forEach((states, sheet) => states.forEach((state, column) => {
        const settled = beat > 0 && column < newest;
        const shown = settled ? 1 : rise(sheet);
        const active = column === newest ? 1 : 0;
        for (let k = 0; k < asset.width; k += 1) {
          const value = state[k] / peaks[sheet];
          const strength = Math.min(1, Math.abs(value) * 1.6);
          const hue = value > 0 ? colours.gold : colours.sky;
          boxes.add(
            [columnX(column), sheetY(sheet), (k - (asset.width - 1) / 2) * config.dimensionGap],
            [config.columnGap * 0.62, 0.008 + strength * config.barHeight * shown, config.dimensionGap * 0.72],
            blend(colours.night, hue, (0.22 + 0.68 * strength) * (0.25 + 0.75 * shown) * (active ? 1.2 : 0.5)),
            strength * shown * (active ? 1 : 0.15),
          );
        }
      }));

      ribbons.clear();
      step.attention.forEach((heads, layer) => {
        const grown = clamp01((phase - 0.1 - layer * 0.3) / 0.2);
        heads.forEach((rows, head) => {
          if (params.head !== 'all' && Number(params.head) !== head + 1) return;
          const lane = ((head - (asset.heads - 1) / 2) / asset.heads) * asset.width * config.dimensionGap * 0.8;
          rows[newest].forEach((weight, source) => {
            if (weight < MIN_WEIGHT) return;
            ribbons.add({
              from: [columnX(source), sheetY(layer) + config.barHeight * 0.6, lane],
              to: [columnX(newest), sheetY(layer + 1), lane],
              colour: colours[HEAD_COLOURS[head]],
              alpha: 0.2 + 0.75 * weight,
              width: 1.2 + weight * config.ribbonWidth,
              lift: source === newest ? 0 : 0.1,
              grown,
            });
          });
        });
      });

      beginScene(gl, colours.night);
      boxes.draw(view);
      ribbons.draw(view, { time: clock, pixelRatio: size.pixelRatio, behind: true });

      beginOverlay(context, size);
      const front = (asset.width / 2) * config.dimensionGap + 0.12;
      const letterSize = Math.max(15, Math.min(26, size.width / 34));
      const font = `700 ${letterSize}px ${fontFamily}`;
      const { night } = palette;
      trace.symbols.slice(0, step.length).forEach((symbol, column) => {
        const [x, y] = orbit.project([columnX(column), -0.06, front]);
        const written = column > trace.letters.length;
        drawLabel(context, symbol, x, y + letterSize * 0.7, { font, night, colour: written ? palette.gold : palette.paper });
      });

      const popped = smooth((phase - 0.8) / 0.15);
      if (popped > 0) {
        const [x, y] = orbit.project([columnX(newest), sheetY(sheets - 1) + config.barHeight + 0.12, front * 0.4]);
        const symbol = trace.symbols[newest + 1] === '.' ? 'done' : trace.symbols[newest + 1];
        drawLabel(context, symbol, x, y - 14 * popped, {
          font: `760 ${letterSize * 1.35}px ${fontFamily}`, night, colour: palette.gold, alpha: popped,
        });
      }
      SHEET_LABELS.slice(0, sheets).forEach((label, sheet) => {
        const [x, y] = orbit.project([columnX(0) - config.columnGap * 0.7, sheetY(sheet), front]);
        context.textAlign = 'left';
        drawLabel(context, label, Math.max(12, x - 8), y - config.labelRise, {
          font: `560 13px ${fontFamily}`, night, colour: palette.ice, alpha: 0.9,
        });
      });
    },
    readouts() {
      const beat = Math.min(beats() - 1, Math.floor(time));
      const done = time >= beats() ? beats() : beat;
      const written = trace.symbols.slice(trace.letters.length + 1, trace.letters.length + 1 + done).filter((symbol) => symbol !== '.');
      return [
        { label: 'Written so far', value: written.join('') || 'Reading' },
        { label: 'Confidence', value: `${(trace.steps[beat].confidence * 100).toFixed(1)}%` },
        { label: 'Residual RMS growth', value: `×${residualStats(trace.steps[beat].residuals).growth.toFixed(2)}` },
      ];
    },
    dispose() {
      boxes.dispose();
      ribbons.dispose();
    },
  };
}
