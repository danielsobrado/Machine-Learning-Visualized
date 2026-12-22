import { createAnswerPolicy } from './answerPolicyModel.js';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { beginOverlay, beginScene, blend, clamp01, drawLabel, rgbPalette } from './scene.js';

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const { questions, answers } = config.policy;
  const boxes = createBoxField(gl, config.fields.length * questions * answers);
  const samples = createGlowField(gl, config.maxSamples);
  let params = initialParams;
  let seed = config.policy.seed;
  let fields;
  let time;
  let clock = 0;
  let size = null;

  const begin = () => {
    fields = config.fields.map((field) => {
      const policy = createAnswerPolicy({
        ...config.policy,
        ...field.policy,
        seed,
        groupSize: params.group ?? config.policy.groupSize,
        ...(params.checker ? { fooled: params.checker === 'loose' } : {}),
      });
      return { ...field, policy, shown: policy.probabilities().map((line) => [...line]) };
    });
    time = 0;
  };
  begin();
  const over = () => fields[0].policy.updates() >= config.maxUpdates;
  const settle = (amount) => fields.forEach(({ shown, policy }) => policy.probabilities().forEach((line, row) => line.forEach((chance, column) => {
    shown[row][column] += (chance - shown[row][column]) * amount;
  })));
  const place = (offset, row, column) => [
    (column - (answers - 1) / 2) * config.cell[0] + offset, (row - (questions - 1) / 2) * config.cell[1],
  ];
  const offsetOf = (index) => (index - (fields.length - 1) / 2) * config.separation;
  const heightOf = (chance) => 0.012 + Math.sqrt(chance) * config.peakHeight;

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
      while (!over()) fields.forEach(({ policy }) => policy.advance());
      settle(1);
    },
    update(seconds) {
      clock += seconds;
      const pace = config.updatesPerSecond.slow
        + (config.updatesPerSecond.fast - config.updatesPerSecond.slow) * clamp01(fields[0].policy.updates() / config.warmupUpdates);
      const before = Math.floor(time);
      time += seconds * pace;
      for (let step = before; step < Math.floor(time) && !over(); step += 1) fields.forEach(({ policy }) => policy.advance());
      settle(1 - Math.exp(-seconds * config.easing));
      return !over();
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      boxes.clear();
      samples.clear();
      fields.forEach(({ policy, shown }, index) => {
        const exploitColumn = config.policy.exploit ? answers - 1 : -1;
        shown.forEach((line, row) => line.forEach((chance, column) => {
          const [x, z] = place(offsetOf(index), row, column);
          const right = column === policy.correct[row];
          const hue = right ? colours.gold : column === exploitColumn ? colours.rose : colours.sky;
          const strength = Math.sqrt(chance);
          boxes.add(
            [x, 0, z], [config.cell[0] * 0.86, heightOf(chance), config.cell[1] * 0.8],
            blend([0.07, 0.17, 0.28], hue, (right || column === exploitColumn ? 0.3 : 0.12) + 0.7 * strength), strength * 0.7,
          );
        }));
        const fade = over() ? 0 : 1 - (time % 1);
        policy.latest().slice(0, config.maxSamples / fields.length / config.policy.groupSize).forEach(({ row, picks, rewards, useful }) => picks.forEach((column, pick) => {
          const [x, z] = place(offsetOf(index), row, column);
          const colour = !useful ? colours.steel : rewards[pick] ? colours.gold : colours.rose;
          samples.add([x + (pick % 3 - 1) * 0.008, heightOf(shown[row][column]) + 0.02 + (1 - fade) * 0.12, z], colour, useful ? 44 : 30, fade * (useful ? 1 : 0.6));
        }));
      });
      beginScene(gl, colours.night);
      boxes.draw(view);
      samples.draw(view, { pixelRatio: size.pixelRatio });
      beginOverlay(context, size);
      const front = (questions / 2) * config.cell[1] + 0.08;
      fields.forEach(({ name }, index) => {
        const [x, y] = orbit.project([offsetOf(index), 0, front]);
        drawLabel(context, name ?? 'possible answers', x, Math.min(size.height - 14, y + 12), {
          font: `${name ? 700 : 560} ${name ? 16 : 13}px ${fontFamily}`, night: palette.night, colour: name ? palette.paper : palette.ice,
        });
      });
      [['easy questions', questions - 1.2, 1], ['hard questions', 0.4, -1]].forEach(([text], order) => {
        const [x, y] = orbit.project([offsetOf(0) - (answers / 2) * config.cell[0] - 0.06, 0, (order ? 1 : -1) * front * 0.75]);
        context.textAlign = 'left';
        drawLabel(context, text, Math.max(10, x - 60), y, { font: `560 13px ${fontFamily}`, night: palette.night, colour: palette.ice, alpha: 0.85 });
      });
      if (config.policy.exploit) {
        const [x, z] = place(offsetOf(0), 0, answers - 1);
        const [sx, sy] = orbit.project([x, config.peakHeight * 0.5 + 0.1, z]);
        context.textAlign = 'center';
        drawLabel(context, 'looks right, is wrong', Math.min(size.width - 80, sx), sy, { font: `620 13px ${fontFamily}`, night: palette.night, colour: palette.rose });
      }
    },
    readouts() {
      const percent = (value) => `${Math.round(value * 100)}%`;
      const rows = [{ label: 'Update', value: `${fields[0].policy.updates()} of ${config.maxUpdates}` }];
      if (config.policy.exploit) {
        const [{ policy }] = fields;
        return [...rows, { label: 'Passes the checker', value: percent(policy.passRate()) }, { label: 'Really correct', value: percent(policy.accuracy()) }];
      }
      return fields.length > 1
        ? fields.map(({ name, policy }) => ({ label: `${name}, ${policy.asked()} questions asked`, value: `${percent(policy.accuracy())} correct` }))
        : [...rows, { label: 'Answers correctly', value: percent(fields[0].policy.accuracy()) }, { label: 'Groups that taught something', value: percent(usefulShare(fields[0].policy)) }];
    },
    dispose() {
      boxes.dispose();
      samples.dispose();
    },
  };
}

function usefulShare(policy) {
  const groups = policy.latest();
  return groups.length ? groups.filter(({ useful }) => useful).length / groups.length : 0;
}
