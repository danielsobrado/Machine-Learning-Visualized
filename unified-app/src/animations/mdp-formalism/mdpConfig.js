// A tiny known MDP, companion to the value-iteration lesson's Start/Bridge/
// Trap/Goal world. Goal is terminal: rewards for reaching it are paid on
// the transition into Goal, then the episode ends, so V(Goal) = 0 and Goal
// exposes no actions.
export const MDP_MODEL = {
  states: ['Crossroad', 'Bridge', 'Trap', 'Goal'],
  terminalStates: ['Goal'],
  actions: {
    Crossroad: {
      risky: [
        { to: 'Goal', probability: 0.4, reward: 12 },
        { to: 'Trap', probability: 0.6, reward: -4 },
      ],
      safe: [{ to: 'Bridge', probability: 1, reward: 1 }],
    },
    Bridge: {
      finish: [
        { to: 'Goal', probability: 0.8, reward: 8 },
        { to: 'Trap', probability: 0.2, reward: -3 },
      ],
      retreat: [{ to: 'Crossroad', probability: 1, reward: 0 }],
    },
    Trap: {
      recover: [
        { to: 'Bridge', probability: 0.6, reward: -1 },
        { to: 'Trap', probability: 0.4, reward: -2 },
      ],
    },
  },
};

// Fixed policies for the Bellman-expectation panel. A policy is a rule for
// choosing actions in every state; it is not part of the MDP tuple.
export const MDP_POLICIES = [
  {
    id: 'cautious',
    label: 'Cautious (deterministic)',
    policy: { Crossroad: 'safe', Bridge: 'finish', Trap: 'recover' },
  },
  {
    id: 'reckless',
    label: 'Reckless (deterministic)',
    policy: { Crossroad: 'risky', Bridge: 'finish', Trap: 'recover' },
  },
  {
    id: 'loopy',
    label: 'Loopy (deterministic)',
    policy: { Crossroad: 'safe', Bridge: 'retreat', Trap: 'recover' },
  },
  {
    id: 'uniform',
    label: 'Uniform random (stochastic)',
    policy: {
      Crossroad: { risky: 0.5, safe: 0.5 },
      Bridge: { finish: 0.5, retreat: 0.5 },
      Trap: { recover: 1 },
    },
  },
];

// Two histories that both arrive at Bridge, for the Markov-property panel.
export const MDP_HISTORIES = [
  'Crossroad --safe (+1)--> Bridge',
  'Crossroad --risky (-4)--> Trap --recover (-1)--> Bridge',
];

export const MDP_DEFAULTS = { state: 'Crossroad', actionId: 'risky', gamma: 0.85, seed: 31 };
