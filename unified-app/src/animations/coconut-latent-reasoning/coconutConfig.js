export const COCONUT_DEFAULTS = {
  branchWeight: 0.5,
  latentSteps: 2,
  reasoningSteps: 4,
  answerTokens: 2,
};

export const COCONUT_BRANCHES = [
  {
    id: 'route-a',
    label: 'Route A',
    vector: [1, 0, 0.15],
  },
  {
    id: 'route-b',
    label: 'Route B',
    vector: [0, 1, 0.15],
  },
];

export const COCONUT_VOCABULARY = [
  { token: 'choose-A', vector: [1, 0, 0] },
  { token: 'choose-B', vector: [0, 1, 0] },
  { token: 'compare', vector: [0.7, 0.7, 0] },
  { token: 'answer', vector: [0, 0, 1] },
];

export const COCONUT_SOURCES = [
  {
    label: 'Training Large Language Models to Reason in a Continuous Latent Space',
    href: 'https://arxiv.org/abs/2412.06769',
    note: 'Coconut feeds the previous last hidden state back as the next input embedding instead of decoding a word token.',
  },
];

// Paper-reported results (Hao et al. 2024, arXiv:2412.06769, GPT-2 scale).
// Coconut wins where search/planning dominates (ProsQA) and loses on GSM8k
// arithmetic; removing the curriculum collapses it. Tokens = generated tokens.
export const COCONUT_PAPER_RESULTS = [
  { task: 'GSM8k', cotAcc: 42.9, cotTokens: 25.0, coconutAcc: 34.1, coconutTokens: 8.2, noCurriculumAcc: 14.4 },
  { task: 'ProntoQA', cotAcc: 98.8, cotTokens: 92.5, coconutAcc: 99.8, coconutTokens: 9.0, noCurriculumAcc: 52.4 },
  { task: 'ProsQA', cotAcc: 77.5, cotTokens: 49.4, coconutAcc: 97.0, coconutTokens: 14.2, noCurriculumAcc: 76.1 },
];
