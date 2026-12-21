export const MARKOV_PRESETS = [
  {
    id: 'weather',
    label: 'Ergodic weather',
    detail: 'Irreducible and aperiodic: every start converges to the same stationary distribution.',
    states: ['Sunny', 'Cloudy', 'Rainy'],
    matrix: [
      [0.7, 0.2, 0.1],
      [0.3, 0.4, 0.3],
      [0.2, 0.3, 0.5],
    ],
  },
  {
    id: 'absorbing',
    label: 'Two absorbing outcomes',
    detail: 'The chain is not irreducible, so the limiting distribution depends on where probability starts.',
    states: ['Start', 'Win', 'Lose'],
    matrix: [
      [0.0, 0.65, 0.35],
      [0.0, 1.0, 0.0],
      [0.0, 0.0, 1.0],
    ],
  },
  {
    id: 'periodic',
    label: 'Periodic flip',
    detail: 'A stationary distribution exists, but a point mass oscillates forever instead of converging to it.',
    states: ['Left', 'Right'],
    matrix: [
      [0, 1],
      [1, 0],
    ],
  },
  {
    id: 'reversible',
    label: 'Reversible path walk',
    detail: 'Detailed balance holds: pi_i P_ij = pi_j P_ji on every edge, so the chain looks the same run backwards.',
    states: ['Left', 'Middle', 'Right'],
    matrix: [
      [0.5, 0.5, 0],
      [0.25, 0.5, 0.25],
      [0, 0.5, 0.5],
    ],
  },
  {
    id: 'ruin',
    label: "Gambler's ruin (biased)",
    detail: 'Transient states 1-3 wander until absorption at 0 or 4. The fundamental matrix gives exact absorption odds and times.',
    states: ['0 (broke)', '1', '2', '3', '4 (rich)'],
    defaultStart: 2,
    matrix: [
      [1, 0, 0, 0, 0],
      [0.4, 0, 0.6, 0, 0],
      [0, 0.4, 0, 0.6, 0],
      [0, 0, 0.4, 0, 0.6],
      [0, 0, 0, 0, 1],
    ],
  },
  {
    id: 'reducible',
    label: 'Two closed classes',
    detail: 'Two separate communicating classes: stationary distributions are not unique, any mixture of the two class distributions works.',
    states: ['A1', 'A2', 'B1', 'B2'],
    matrix: [
      [0.8, 0.2, 0, 0],
      [0.3, 0.7, 0, 0],
      [0, 0, 0.6, 0.4],
      [0, 0, 0.5, 0.5],
    ],
  },
];

export const MARKOV_DEFAULTS = {
  presetId: 'weather',
  steps: 12,
  seed: 2026,
  laziness: 0,
  pathLength: 2000,
};
