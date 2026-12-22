import { Q_LEARNING_ACTIONS } from '../../../animations/q-learning/qLearningTrainingConfig.js';
import { bellmanBackup, synchronousSweep, zeroValues } from '../../../animations/value-iteration/valueIterationModel.js';
import { actionValue, improvePolicy } from '../../../animations/policy-iteration/policyIterationModel.js';
import { TILE } from './mazeModel.js';

const ACTION_IDS = Q_LEARNING_ACTIONS.map(({ id }) => id);
const keyOf = (row, column) => `${row},${column}`;
export const actionIndex = (id) => ACTION_IDS.indexOf(id);

/*
 * Turns a tile map into the { states, terminalStates, actions } model the planning lessons use.
 * With probability `slip` a move veers to one side. prizes maps tile characters to entry rewards.
 */
export function createGridMdp({ map, slip, prizes }) {
  const tiles = map.map((row) => [...row]);
  const open = tiles.flatMap((line, row) => line.flatMap((tile, column) => (tile === TILE.wall ? [] : [{ tile, row, column }])));
  const isTerminal = (tile) => prizes[tile] !== undefined;
  const land = (row, column, action) => {
    const { dr, dc } = Q_LEARNING_ACTIONS[action];
    const tile = tiles[row + dr]?.[column + dc] ?? TILE.wall;
    return tile === TILE.wall ? [row, column] : [row + dr, column + dc];
  };
  const actions = Object.fromEntries(open.filter(({ tile }) => !isTerminal(tile)).map(({ row, column }) => [
    keyOf(row, column),
    Object.fromEntries(ACTION_IDS.map((id, action) => {
      const outcomes = [[action, 1 - slip], [(action + 1) % 4, slip / 2], [(action + 3) % 4, slip / 2]];
      return [id, outcomes.filter(([, probability]) => probability > 0).map(([actual, probability]) => {
        const [nextRow, nextColumn] = land(row, column, actual);
        return { to: keyOf(nextRow, nextColumn), probability, reward: prizes[tiles[nextRow][nextColumn]] ?? 0 };
      })];
    })),
  ]));
  return {
    tiles,
    keyOf,
    model: {
      states: open.map(({ row, column }) => keyOf(row, column)),
      terminalStates: open.filter(({ tile }) => isTerminal(tile)).map(({ row, column }) => keyOf(row, column)),
      actions,
    },
  };
}

export function planByValueIteration(model, gamma, { tolerance, maxSweeps }) {
  const frames = [{ values: zeroValues(model), change: Infinity }];
  while (frames.length <= maxSweeps && frames.at(-1).change > tolerance) {
    const { values, residual } = synchronousSweep(model, frames.at(-1).values, gamma);
    frames.push({ values, change: residual });
  }
  return frames.map((frame) => ({
    ...frame,
    policy: Object.fromEntries(Object.keys(model.actions).map((state) => {
      const { actionId, value } = bellmanBackup(model, state, frame.values, gamma);
      return [state, value > 0 ? actionId : null];
    })),
  }));
}

export function planByPolicyIteration(model, gamma, { tolerance, sweepsPerRound, maxRounds, firstAction }) {
  const terminals = new Set(model.terminalStates);
  let policy = Object.fromEntries(Object.keys(model.actions).map((state) => [state, firstAction]));
  let values = zeroValues(model);
  const frames = [{ values, policy, phase: 'start', round: 1, changed: [] }];
  for (let round = 1; round <= maxRounds; round += 1) {
    let change = Infinity;
    for (let sweep = 0; change > tolerance; sweep += 1) {
      const previous = values;
      values = Object.fromEntries(model.states.map((state) => [
        state, terminals.has(state) ? 0 : actionValue(model, state, policy[state], previous, gamma),
      ]));
      change = Math.max(...model.states.map((state) => Math.abs(values[state] - previous[state])));
      if (sweep < sweepsPerRound || change <= tolerance) frames.push({ values, policy, phase: 'evaluate', round, changed: [] });
    }
    const improved = improvePolicy(model, policy, values, gamma);
    policy = improved.policy;
    frames.push({ values, policy, phase: improved.stable ? 'done' : 'improve', round, changed: improved.changes.map(({ state }) => state) });
    if (improved.stable) break;
  }
  return frames;
}
