import { qLearningTarget, qUpdate } from '../../../animations/q-learning/qLearningModel.js';
import { Q_LEARNING_ACTIONS } from '../../../animations/q-learning/qLearningTrainingConfig.js';
import { createRandom } from '../../terrain/terrainModel.js';

export const TILE = { floor: '.', wall: '#', pit: '~', start: 'S', goal: 'G' };

// bonus(from, next, terminal) adds an optional shaping reward to every move.
export function createMaze({ map, alpha, rewards, maxEpisodeSteps, seed, bonus = () => 0 }) {
  const random = createRandom(seed);
  const tiles = map.map((row) => [...row]);
  const rows = tiles.length;
  const columns = tiles[0].length;
  const start = tiles.flatMap((line, row) => line.map((tile, column) => ({ tile, row, column }))).find(({ tile }) => tile === TILE.start);
  const values = tiles.map((line) => line.map(() => Q_LEARNING_ACTIONS.map(() => 0)));
  let agent = [start.row, start.column];
  let trail = [agent];
  let episode = 0;
  const outcomes = [];

  const step = ([row, column], action) => {
    const { dr, dc } = Q_LEARNING_ACTIONS[action];
    const next = [row + dr, column + dc];
    const tile = tiles[next[0]]?.[next[1]] ?? TILE.wall;
    return tile === TILE.wall ? { next: [row, column], tile: TILE.floor } : { next, tile };
  };
  const greedy = (options) => {
    const best = Math.max(...options);
    const ties = options.flatMap((value, action) => (value === best ? [action] : []));
    return ties[Math.floor(random() * ties.length)];
  };
  const beginEpisode = (reached) => {
    outcomes.push(reached);
    episode += 1;
    agent = [start.row, start.column];
    trail = [agent];
  };

  return {
    tiles,
    rows,
    columns,
    values,
    agent: () => agent,
    trail: () => trail,
    episode: () => episode,
    best: (row, column) => Math.max(...values[row][column]),
    toggleWall(row, column) {
      const tile = tiles[row]?.[column];
      if (tile !== TILE.floor && tile !== TILE.wall) return false;
      tiles[row][column] = tile === TILE.wall ? TILE.floor : TILE.wall;
      values[row][column].fill(0);
      beginEpisode(false);
      return true;
    },
    advance({ epsilon, gamma }) {
      const options = values[agent[0]][agent[1]];
      const action = random() < epsilon ? Math.floor(random() * options.length) : greedy(options);
      const { next, tile } = step(agent, action);
      const terminal = tile === TILE.goal || tile === TILE.pit;
      const reward = tile === TILE.goal ? rewards.goal : tile === TILE.pit ? rewards.pit : rewards.step;
      const shaped = reward + bonus(agent, next, { terminal, gamma });
      const target = qLearningTarget({ reward: shaped, gamma, nextActionValues: values[next[0]][next[1]], terminal });
      options[action] = qUpdate({ current: options[action], target, alpha });
      agent = next;
      trail.push(next);
      if (terminal || trail.length > maxEpisodeSteps) beginEpisode(tile === TILE.goal);
    },
    successRate(window) {
      const recent = outcomes.slice(-window);
      return recent.length ? recent.filter(Boolean).length / recent.length : 0;
    },
    // Follows the best known action from the start; null when that never reaches the goal.
    plan() {
      const path = [[start.row, start.column]];
      const seen = new Set();
      while (path.length <= rows * columns) {
        const [row, column] = path[path.length - 1];
        if (tiles[row][column] === TILE.goal) return path;
        const key = row * columns + column;
        const best = Math.max(...values[row][column]);
        if (seen.has(key) || best <= 0) return null;
        seen.add(key);
        const { next, tile } = step([row, column], values[row][column].indexOf(best));
        if (tile === TILE.pit) return null;
        path.push(next);
      }
      return null;
    },
  };
}
