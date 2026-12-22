import { MDP_MODEL, MDP_POLICIES } from '../../../animations/mdp-formalism/mdpConfig.js';
import { createRandom } from '../../terrain/terrainModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, drawLabel, rgbPalette } from './scene.js';

const STATE_COLOURS = { Crossroad: 'ice', Bridge: 'mint', Trap: 'rose', Goal: 'gold' };

const choices = (policy, state) => (typeof policy[state] === 'string' ? { [policy[state]]: 1 } : policy[state] ?? {});

// Every future up to `depth` steps, as nodes that own a slice of total probability.
export function growTree({ model, policy, start, depth, prune }) {
  const root = { state: start, probability: 1, reward: 0, level: 0, slice: [0, 1], children: [] };
  const nodes = [root];
  let layer = [root];
  for (let level = 1; level <= depth; level += 1) {
    layer = layer.flatMap((parent) => {
      let cursor = parent.slice[0];
      const span = parent.slice[1] - parent.slice[0];
      Object.entries(choices(policy, parent.state)).forEach(([action, chance]) => {
        (model.actions[parent.state]?.[action] ?? []).forEach(({ to, probability, reward }) => {
          const share = chance * probability;
          const child = {
            state: to, probability: parent.probability * share, share, reward, level, parent, slice: [cursor, cursor + span * share], children: [],
          };
          cursor += span * share;
          if (child.probability >= prune) parent.children.push(child);
        });
      });
      return parent.children;
    });
    nodes.push(...layer);
  }
  return { root, nodes };
}

export function exactValue({ model, policy, start, gamma, sweeps }) {
  let values = Object.fromEntries(model.states.map((state) => [state, 0]));
  for (let sweep = 0; sweep < sweeps; sweep += 1) {
    values = Object.fromEntries(model.states.map((state) => [state,
      Object.entries(choices(policy, state)).reduce((sum, [action, chance]) => (
        sum + chance * (model.actions[state]?.[action] ?? []).reduce((inner, { to, probability, reward }) => (
          inner + probability * (reward + gamma * values[to])), 0)
      ), 0),
    ]));
  }
  return values[start];
}

function pick(entries, random) {
  let draw = random();
  return entries.find(([, chance]) => {
    draw -= chance;
    return draw <= 0;
  }) ?? entries.at(-1);
}

export function rollout({ model, policy, start, gamma, random, maxSteps }) {
  let state = start;
  let total = 0;
  const visited = [];
  for (let step = 0; step < maxSteps && model.actions[state]; step += 1) {
    const [action] = pick(Object.entries(choices(policy, state)), random);
    const outcomes = model.actions[state][action];
    const [outcome] = pick(outcomes.map((item) => [item, item.probability]), random);
    total += gamma ** step * outcome.reward;
    visited.push(outcome.to);
    state = outcome.to;
  }
  return { total, visited };
}

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const ribbons = createRibbonField(gl, config.capacity);
  const orbs = createGlowField(gl, config.capacity + config.sparks);
  const random = createRandom(config.seed);
  let params = initialParams;
  let tree;
  let value;
  let sparks;
  let runs;
  let total;
  let latest;
  let owed = 0;
  let grown = 0;
  let clock = 0;
  let size = null;

  const setting = () => ({
    model: MDP_MODEL, policy: MDP_POLICIES.find(({ id }) => id === params.policy).policy, start: config.start, gamma: params.gamma,
  });
  const begin = () => {
    tree = growTree({ ...setting(), depth: config.depth, prune: config.prune });
    value = exactValue({ ...setting(), sweeps: config.sweeps });
    sparks = [];
    runs = 0;
    total = 0;
    latest = null;
    grown = 0;
  };
  begin();
  const place = ({ level, slice }) => {
    const middle = (slice[0] + slice[1]) / 2 - 0.5;
    const fan = level / config.depth;
    return [
      (level / config.depth - 0.5) * config.length,
      -middle * config.height * (0.25 + 0.75 * fan),
      Math.sin(middle * Math.PI * 2) * config.bend * fan,
    ];
  };
  const launch = () => {
    const { total: score, visited } = rollout({ ...setting(), random, maxSteps: config.rolloutSteps });
    const path = [tree.root];
    visited.forEach((state) => {
      const options = path.at(-1).children.filter((child) => child.state === state);
      if (options.length) path.push(options[Math.floor(random() * options.length)]);
    });
    sparks.push({ path, age: 0, score });
  };

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams(next) {
      params = next;
      begin();
    },
    restart: begin,
    finish() {
      grown = config.depth;
      while (runs < config.maxRuns) {
        total += rollout({ ...setting(), random, maxSteps: config.rolloutSteps }).total;
        runs += 1;
      }
    },
    update(seconds) {
      clock += seconds;
      grown = Math.min(config.depth, grown + seconds * config.levelsPerSecond);
      if (grown === config.depth && runs + sparks.length < config.maxRuns) owed += seconds * config.runsPerSecond;
      while (owed >= 1) {
        launch();
        owed -= 1;
      }
      sparks = sparks.filter((spark) => {
        spark.age += seconds * config.sparkSpeed;
        if (spark.age < spark.path.length - 1) return true;
        runs += 1;
        total += spark.score;
        latest = spark.score;
        return false;
      });
      return runs < config.maxRuns;
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      ribbons.clear();
      orbs.clear();
      tree.nodes.forEach((node) => {
        const shown = Math.min(1, Math.max(0, grown - node.level + 1));
        if (shown <= 0) return;
        const discount = params.gamma ** node.level;
        const strength = Math.sqrt(node.probability);
        const colour = colours[STATE_COLOURS[node.state]];
        if (node.parent) {
          ribbons.add({
            from: place(node.parent), to: place(node), colour, alpha: 0.12 + 0.75 * discount, width: 0.8 + strength * config.branchWidth, grown: shown,
          });
        }
        if (shown === 1) orbs.add(place(node), colour, 40 + 130 * strength, 0.25 + 0.75 * discount);
      });
      sparks.forEach(({ path, age }) => {
        const step = Math.floor(age);
        const mix = age - step;
        const [a, b] = [place(path[step]), place(path[step + 1] ?? path[step])];
        orbs.add(a.map((v, axis) => v + (b[axis] - v) * mix), [1, 1, 1], 60);
      });
      beginScene(gl, colours.night);
      ribbons.draw(view, { time: clock * 0.5, pixelRatio: size.pixelRatio, behind: true });
      orbs.draw(view, { pixelRatio: size.pixelRatio, behind: true });

      beginOverlay(context, size);
      const taken = [];
      tree.nodes
        .filter(({ level, probability }) => level <= grown && probability > config.labelAbove)
        .sort((left, right) => right.probability - left.probability)
        .forEach((node) => {
          const [x, y] = orbit.project(place(node));
          if (taken.some(([tx, ty]) => Math.abs(tx - x) < 62 && Math.abs(ty - y) < 26)) return;
          taken.push([x, y]);
          drawLabel(context, node.state, x, y - 17, {
            font: `620 13px ${fontFamily}`, night: palette.night, colour: palette[STATE_COLOURS[node.state]], alpha: 0.45 + 0.55 * params.gamma ** node.level,
          });
        });
    },
    readouts: () => [
      { label: 'Latest run', value: latest === null ? 'None yet' : latest.toFixed(1) },
      { label: `Average of ${runs.toLocaleString('en')} runs`, value: runs ? (total / runs).toFixed(2) : 'None yet' },
      { label: 'Exact value', value: value.toFixed(2) },
    ],
    dispose() {
      ribbons.dispose();
      orbs.dispose();
    },
  };
}
