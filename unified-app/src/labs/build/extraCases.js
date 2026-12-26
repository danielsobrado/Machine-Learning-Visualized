// Extra [arguments, result] cases for warm-ups whose own checks accept a wrong formula.
export const EXTRA_CASES = Object.freeze({
  'change-of-basis--basis-coordinate-one': [
    [[[3, 4], [0, 1]], 4],
    [[[2, 1], [0.6, 0.8]], 2],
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
  ],
  'maximum-likelihood-estimation--mle-loglik-term': [
    [[[1, 0, 1], 0.25], -3.0603],
    [[[1, 0, 1], 0.75], -1.9617],
  ],
  'kv-cache--kv-cache-append-step': [
    [[[1, 0], [[1, 0], [0, 1]], [[1, 0], [0, 1]], [[1, 0], [0, 1]], [], []], [1, 0]],
  ],
  'moe--moe-topk-indices': [
    [[[0.9, 0.1, 0.8, 0.2], 2], [0, 2]],
    [[[0.2, 0.8, 0.1, 0.9], 3], [3, 1, 0]],
  ],
});
