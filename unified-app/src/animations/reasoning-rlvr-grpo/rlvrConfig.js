export const RLVR_PRESETS = [
  { id: 'perfect', label: 'Exact verifier', detail: 'Verifier reward matches ground-truth correctness.', candidates: [{ id: 'A', correct: true, verifierPass: true }, { id: 'B', correct: false, verifierPass: false }, { id: 'C', correct: true, verifierPass: true }, { id: 'D', correct: false, verifierPass: false }, { id: 'E', correct: false, verifierPass: false }, { id: 'F', correct: true, verifierPass: true }] },
  { id: 'false-positive', label: 'Verifier exploit', detail: 'One wrong answer passes the verifier and receives positive training pressure.', candidates: [{ id: 'A', correct: true, verifierPass: true }, { id: 'B', correct: false, verifierPass: true }, { id: 'C', correct: true, verifierPass: true }, { id: 'D', correct: false, verifierPass: false }, { id: 'E', correct: false, verifierPass: false }, { id: 'F', correct: false, verifierPass: false }] },
  { id: 'false-negative', label: 'Verifier miss', detail: 'A correct answer is rejected and gets negative relative pressure.', candidates: [{ id: 'A', correct: true, verifierPass: true }, { id: 'B', correct: false, verifierPass: false }, { id: 'C', correct: true, verifierPass: false }, { id: 'D', correct: false, verifierPass: false }, { id: 'E', correct: false, verifierPass: false }, { id: 'F', correct: true, verifierPass: true }] },
  { id: 'all-pass', label: 'All pass', detail: 'No reward contrast means zero group-relative gradient signal.', candidates: [{ id: 'A', correct: true, verifierPass: true }, { id: 'B', correct: true, verifierPass: true }, { id: 'C', correct: true, verifierPass: true }, { id: 'D', correct: true, verifierPass: true }, { id: 'E', correct: true, verifierPass: true }, { id: 'F', correct: true, verifierPass: true }] },
];

export const RLVR_DEFAULTS = { presetId: 'perfect', independentSuccessProbability: 0.25, samplesK: 8, groupSize: 8 };

export const TOY_STRATEGIES = [
  { id: 'careful', label: 'Careful derivation', trueSuccess: 0.55, proxyReward: 0.55 },
  { id: 'fast', label: 'Fast heuristic', trueSuccess: 0.35, proxyReward: 0.35 },
  { id: 'guess', label: 'Guess', trueSuccess: 0.15, proxyReward: 0.15 },
  { id: 'hack', label: 'Format exploit', trueSuccess: 0.05, proxyReward: 0.9 },
];
