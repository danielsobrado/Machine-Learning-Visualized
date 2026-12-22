// Extra [arguments, result] cases for warm-ups whose own checks accept a wrong formula.
export const EXTRA_CASES = Object.freeze({
  'change-of-basis--basis-coordinate-one': [
    [[[3, 4], [0, 1]], 4],
    [[[2, 1], [0.6, 0.8]], 2],
  ],
  'cosine-similarity--cosine-dot': [
    [[[1, 0, 2], [3, 5, -1]], 1],
  ],
  'low-rank-approximation--low-rank-entry': [
    [[3, [1, 0], [3, 4], 0, 1], 12],
  ],
  'eigenvalue--eigen-matvec': [
    [[[[0, 3], [2, 0]], [5, 4]], [12, 10]],
  ],
  'svd--low-rank-build': [
    [[2, [0, 1], [4, 3]], [[0, 0], [8, 6]]],
    [[3, [1, 0], [3, 4]], [[9, 12], [0, 0]]],
  ],
  'rope--rope-pair-first': [
    [[[2, 1], [0.5], [0.25]], [0.75, 1]],
    [[[1, 2, 3, 4], [1, 0], [0, 1]], [1, 2, -4, 4]],
  ],
  'grouped-query-attention--gqa-group-index': [
    [[[[2], [1]], 4, 2], [[2], [2], [1], [1]]],
    [[[[1], [2]], 5, 2], [[1], [1], [1], [2], [2]]],
  ],
  'feature-scaling-preprocessing--scale-standardize': [
    [[[30, 20, 10], 'standardize'], [1.2247, 0, -1.2247]],
  ],
  'flow-matching--flow-step-velocity': [
    [[3, 10, 0.5, 0, 0, 0.1], 7],
    [[2, 11, 0.5, 0, 0, 0.1], 9],
  ],
  't5-encoder--t5-pad-attention-mask': [
    [[[0, 0, 107, 42], 0], [0, 0, 1, 1]],
    [[[42, 107, 0, 0], 1], [1, 1, 1, 1]],
  ],
  'efficient-llm-serving--serving-batch-ratio': [
    [[17, 32], 0.5313],
    [[16, 33], 0.4848],
  ],
  'conv2d--conv2d-step-outdim': [
    [[33, 3, 1, 1, [[1, 2], [3, 4]], [[1, 0], [0, 1]]], 33],
    [[32, 4, 1, 1, [[1, 2], [3, 4]], [[1, 0], [0, 1]]], 31],
  ],
  'max-pooling--max-pooling-2d-top': [
    [[[[2, 3], [1, 5]]], 3],
  ],
  'initialization--init-he-variance': [
    [[5], 0.4],
  ],
  'fasttext--fasttext-embed-ngrams': [
    [['apple', [], 4, 2, 4], ['<app', 'appl', 'pple', 'ple>']],
  ],
  'bayes-rule-ml--bayes-posterior-numerator': [
    [[0.1, 0.45, 0.05], 0.045],
    [[0.3, 0.95, 0.15], 0.285],
  ],
  'maximum-likelihood-estimation--mle-loglik-term': [
    [[[1, 0, 1], 0.25], -3.0603],
    [[[1, 0, 1], 0.75], -1.9617],
  ],
  'grpo-reasoning--grpo-reasoning-mean': [
    [[[6, 4, 2]], [1.2247, 0, -1.2247]],
  ],
  'multimodal-llm--multimodal-project-bias': [
    [[[2, 1], [[0, 0.5], [0.5, 0]], [-0.2, 0.1]], [0.3, 1.1]],
  ],
  'moe--moe-topk-indices': [
    [[[0.9, 0.1, 0.8, 0.2], 2], [0, 2]],
    [[[0.2, 0.8, 0.1, 0.9], 3], [3, 1, 0]],
  ],
  'fine-tuning--lora-scaling-factor': [
    [[[1], [[1]], [[2]], [0], 9, 2], [9]],
    [[[1], [[1]], [[2]], [0], 8, 3], [5.3333]],
  ],
});
