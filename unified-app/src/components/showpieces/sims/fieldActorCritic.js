import { tdTarget } from '../../../animations/actor-critic/actorCriticModel.js';
import { createRandom } from '../../terrain/terrainModel.js';

const DIRECTIONS = Array.from({ length: 8 }, (_, index) => [Math.cos((index * Math.PI) / 4), Math.sin((index * Math.PI) / 4)]);

/*
 * One-step actor-critic on a continuous pond. Critic and actor are both linear in the same
 * grid of normalised Gaussian bumps, so learning in one place generalises to its surroundings.
 */
export function createActorCritic(settings) {
  const { halfX, halfY, columns, rows, agents, stride, goal, rocks, rewards, actorRate, criticRate, maxAge, seed } = settings;
  const random = createRandom(seed);
  const centres = Array.from({ length: columns * rows }, (_, index) => [
    ((index % columns) / (columns - 1)) * 2 * halfX - halfX,
    (Math.floor(index / columns) / (rows - 1)) * 2 * halfY - halfY,
  ]);
  const width = (2 * halfX) / (columns - 1);
  const critic = new Float64Array(centres.length);
  const actor = DIRECTIONS.map(() => new Float64Array(centres.length));

  const bumps = (x, y) => {
    const list = [];
    let total = 0;
    const nearColumn = ((x + halfX) / (2 * halfX)) * (columns - 1);
    const nearRow = ((y + halfY) / (2 * halfY)) * (rows - 1);
    for (let row = Math.max(0, Math.floor(nearRow) - 2); row <= Math.min(rows - 1, Math.floor(nearRow) + 3); row += 1) {
      for (let column = Math.max(0, Math.floor(nearColumn) - 2); column <= Math.min(columns - 1, Math.floor(nearColumn) + 3); column += 1) {
        const index = row * columns + column;
        const [cx, cy] = centres[index];
        const weight = Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (1.1 * width * width));
        total += weight;
        list.push([index, weight]);
      }
    }
    return list.map(([index, weight]) => [index, weight / total]);
  };
  const read = (weights, active) => active.reduce((sum, [index, weight]) => sum + weights[index] * weight, 0);
  const policy = (active) => {
    const logits = actor.map((weights) => read(weights, active));
    const top = Math.max(...logits);
    const raised = logits.map((value) => Math.exp(value - top));
    const total = raised.reduce((sum, value) => sum + value, 0);
    return raised.map((value) => value / total);
  };
  const inside = ([x, y], [cx, cy, radius]) => (x - cx) ** 2 + (y - cy) ** 2 < radius ** 2;
  const spawn = () => {
    let spot;
    do {
      spot = [(random() * 2 - 1) * halfX * 0.96, (random() * 2 - 1) * halfY * 0.94];
    } while (inside(spot, goal) || rocks.some((rock) => inside(spot, rock)));
    return { spot, trail: [spot], age: 0, surprise: 0 };
  };
  const crowd = Array.from({ length: agents }, spawn);
  const endings = [];
  let steps = 0;
  let surprise = 0;

  return {
    crowd,
    steps: () => steps,
    surprise: () => surprise,
    success: (window) => {
      const recent = endings.slice(-window);
      return recent.length ? recent.filter(Boolean).length / recent.length : 0;
    },
    value: (x, y) => read(critic, bumps(x, y)),
    heading(x, y) {
      const chances = policy(bumps(x, y));
      return DIRECTIONS.reduce(([dx, dy], [ux, uy], index) => [dx + ux * chances[index], dy + uy * chances[index]], [0, 0]);
    },
    advance(gamma) {
      let total = 0;
      crowd.forEach((agent, slot) => {
        const active = bumps(...agent.spot);
        const chances = policy(active);
        let draw = random();
        let action = chances.findIndex((chance) => {
          draw -= chance;
          return draw <= 0;
        });
        if (action < 0) action = DIRECTIONS.length - 1;
        const next = agent.spot.map((value, axis) => {
          const limit = axis ? halfY : halfX;
          return Math.min(limit, Math.max(-limit, value + DIRECTIONS[action][axis] * stride));
        });
        const won = inside(next, goal);
        const crashed = rocks.some((rock) => inside(next, rock));
        const terminal = won || crashed;
        const reward = won ? rewards.goal : crashed ? rewards.rock : rewards.step;
        const target = tdTarget({ reward, gamma, nextValue: terminal ? 0 : read(critic, bumps(...next)), terminal });
        const error = target - read(critic, active);
        active.forEach(([index, weight]) => {
          critic[index] += criticRate * error * weight;
          actor.forEach((weights, choice) => {
            weights[index] += actorRate * error * weight * (Number(choice === action) - chances[choice]);
          });
        });
        total += Math.abs(error);
        agent.surprise = error;
        agent.spot = next;
        agent.trail = [...agent.trail.slice(-settings.trail), next];
        agent.age += 1;
        if (terminal || agent.age > maxAge) {
          endings.push(won);
          crowd[slot] = spawn();
        }
      });
      surprise += (total / agents - surprise) * 0.03;
      steps += 1;
    },
  };
}
