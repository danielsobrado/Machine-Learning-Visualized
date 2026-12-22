import { createBandit } from './banditModel.js';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { beginOverlay, beginScene, blend, clamp01, drawLabel, rgbPalette } from './scene.js';

const ARM_COLOURS = ['ice', 'mint', 'violet', 'sky', 'coral', 'rose', 'lime', 'orchid'];

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const { means, bins, low, high } = config;
  const boxes = createBoxField(gl, means.length * (bins + 1));
  const drops = createGlowField(gl, config.maxDrops);
  const bestArm = means.indexOf(Math.max(...means));
  let params = initialParams;
  let seed = config.seed;
  let bandit;
  let shapes;
  let falling;
  let heat;
  let owed;
  let clock = 0;
  let size = null;

  const begin = () => {
    bandit = createBandit({ ...config, strategy: params.strategy, seed });
    shapes = means.map((_, arm) => bandit.posterior(arm));
    heat = means.map(() => 0);
    falling = [];
    owed = 0;
  };
  begin();
  const over = () => bandit.pulls() >= config.maxPulls;
  const alongX = (value) => ((value - low) / (high - low) - 0.5) * config.width;
  const alongZ = (arm) => (arm - (means.length - 1) / 2) * config.laneGap;
  const settle = (amount) => means.forEach((_, arm) => {
    const { mean, sd } = bandit.posterior(arm);
    shapes[arm] = { mean: shapes[arm].mean + (mean - shapes[arm].mean) * amount, sd: shapes[arm].sd + (sd - shapes[arm].sd) * amount };
  });

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams(next) {
      params = next;
      begin();
    },
    act() {
      seed += 1;
      begin();
    },
    restart: begin,
    finish() {
      while (!over()) bandit.pull();
      settle(1);
    },
    update(seconds) {
      clock += seconds;
      owed += seconds * (config.pullsPerSecond.slow + (config.pullsPerSecond.fast - config.pullsPerSecond.slow) * clamp01(bandit.pulls() / config.warmupPulls));
      while (owed >= 1 && !over()) {
        const { arm, reward } = bandit.pull();
        falling.push({ arm, reward, age: 0 });
        heat[arm] = 1;
        owed -= 1;
      }
      falling = falling.filter((drop) => {
        drop.age += seconds / config.dropSeconds;
        return drop.age < 1;
      }).slice(-config.maxDrops);
      heat = heat.map((value) => value * Math.exp(-seconds * 3));
      settle(1 - Math.exp(-seconds * config.easing));
      return !over() || falling.length > 0;
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const step = (high - low) / bins;
      boxes.clear();
      means.forEach((truth, arm) => {
        const { mean, sd } = shapes[arm];
        const colour = colours[ARM_COLOURS[arm]];
        for (let bin = 0; bin < bins; bin += 1) {
          const x = low + (bin + 0.5) * step;
          // Height is relative to the sharpest belief so wide guesses look low and flat.
          const density = Math.exp(-((x - mean) ** 2) / (2 * sd * sd)) * Math.min(1, config.sharpest / sd);
          boxes.add(
            [alongX(x), 0, alongZ(arm)],
            [(config.width / bins) * 0.9, 0.012 + density * config.peakHeight, config.laneGap * 0.62],
            blend([0.07, 0.17, 0.28], colour, 0.12 + 0.88 * Math.sqrt(density)),
            density * 0.6 + heat[arm] * 0.35,
          );
        }
        boxes.add([alongX(truth), 0, alongZ(arm) + config.laneGap * 0.4], [0.014, arm === bestArm ? 0.2 : 0.1, 0.014], colours.gold, 1);
      });
      drops.clear();
      falling.forEach(({ arm, reward, age }) => drops.add(
        [alongX(Math.min(high, Math.max(low, reward))), config.dropHeight * (1 - age * age), alongZ(arm)], colours[ARM_COLOURS[arm]], 60, 1 - age * 0.4,
      ));
      beginScene(gl, colours.night);
      boxes.draw(view);
      drops.draw(view, { pixelRatio: size.pixelRatio });

      beginOverlay(context, size);
      const counts = bandit.counts();
      means.forEach((_, arm) => {
        const [x, y] = orbit.project([alongX(low) - 0.05, 0, alongZ(arm)]);
        drawLabel(context, `${counts[arm]}`, Math.max(22, x - 16), y, {
          font: `${arm === bestArm ? 740 : 560} 14px ${fontFamily}`, night: palette.night, colour: arm === bestArm ? palette.gold : palette.paper,
        });
      });
      const [x, y] = orbit.project([alongX(means[bestArm]), 0.26, alongZ(bestArm)]);
      drawLabel(context, 'best machine', x, y - 8, { font: `600 13px ${fontFamily}`, night: palette.night, colour: palette.gold });
    },
    readouts: () => [
      { label: 'Pulls', value: `${bandit.pulls()} of ${config.maxPulls}` },
      { label: 'Spent on the best machine', value: `${Math.round(bandit.bestShare() * 100)}%` },
      { label: 'Reward missed', value: bandit.regret().toFixed(1) },
    ],
    dispose() {
      boxes.dispose();
      drops.dispose();
    },
  };
}
