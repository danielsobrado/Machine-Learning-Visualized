// Extra [arguments, result] cases for exercises whose own checks accept unfinished code.
export const EXTRA_CASES = Object.freeze({
  'rope--rope-pair-first': [
    [[[2, 1], [0.5], [0.25]], [0.75, 1]],
    [[[1, 2, 3, 4], [1, 0], [0, 1]], [1, 2, -4, 4]],
  ],
  'flash-attention--flash-scale-block': [
    [[{ max: 3, sum: 1, output: [2] }, 1, 2, [4]], { max: 3, sum: 1.2707, output: [2.5413] }],
    [[{ max: 0, sum: 1, output: [1] }, 2, 3, [5]], { max: 2, sum: 3.1353, output: [5.1353] }],
  ],
  'long-context-frontier-models--long-context-scale-floor': [
    [[100, 1000, 2555], 255],
    [[7, 3, 2], 4],
  ],
  'diffusion-language-models--diffusion-lm-mask-round': [
    [[10, 1, 4], 3],
    [[7, 1, 3], 2],
  ],
  'softmax--softmax-gradient-sum-zero': [
    [[[0.5, 0.25]], 0.75],
    [[[1, 2, 3]], 6],
  ],
  'loss-functions-likelihoods--softmax-gradient-sum-zero': [
    [[[0.5, 0.25]], 0.75],
    [[[1, 2, 3]], 6],
  ],
  'cross-entropy--softmax-gradient-sum-zero': [
    [[[0.5, 0.25]], 0.75],
    [[[1, 2, 3]], 6],
  ],
  'conv-relu--conv-relu-conditional': [
    [[-3], 0],
    [[-0.5], 0],
    [[2.5], 2.5],
  ],
  'policy-iteration--pi-tie-break': [
    [[[0], [[[1, 0], [1, 0]]], [[[1, 0], [5, 0]]], [0, 0], 0, 0.9, 2, 2, true], 1],
  ],
  'rl-exploration--exploration-ucb-unvisited': [
    [[[5, 1], [2, 0], 0, 0.5, 0, 20], 1],
    [[[1, 1.2], [1, 100], 0, 0.5, 0, 101], 0],
  ],
  'rl-exploration--exploration-ucb-score': [
    [[[3.4, 3.5], [2, 50], 0, 0.5, 0, 52, 2], 0],
    [[[0.2, 0.1], [90, 5], 0, 0.5, 0, 95, 1], 1],
  ],
  'actor-critic--ac-actor-loss-calc': [
    [[1, 0.5, 2, 0.9, -1.2, false], { delta: 2.3, loss: 2.76 }],
    [[2, 1, 5, 0.9, -0.5, true], { delta: 1, loss: 0.5 }],
  ],
  'recommender-systems-ranking-track--ranking-loss-margin-gap': [
    [[[1, 0], [1, 0], [1, 0], 1], 1],
    [[[1, 2], [1, 1], [2, 1], 1], 2],
  ],
  'recommender-systems-ranking-track--ranking-loss-hinge': [
    [[[1, 0], [5, 0], [1, 0], 1], 0],
    [[[1, 2], [1, 1], [2, 1], 1], 2],
  ],
});

// The missing line of these exercises changes no result, so learners write the whole function instead.
export const WHOLE_FUNCTION_TASKS = Object.freeze({
  'rope--rope-apply-head': {
    task: 'Write the whole rotation. Take x two values at a time. Pair number i turns by the angle whose cosine and sine are cos[i] and sin[i]. Return the turned values in the same order.',
    cases: [
      [[[1, 0], [0], [1]], [0, 1]],
      [[[1, 2, 3, 4], [1, 0], [0, 1]], [1, 2, -4, 3]],
    ],
  },
  'grouped-query-attention--gqa-mqa-edge': {
    task: 'Write the whole function. Give each query head the key/value head of its group. Neighbouring query heads share one, and the result has one entry per query head.',
    cases: [
      [[['a', 'b'], 4, 2], ['a', 'a', 'b', 'b']],
      [[[1, 2, 3], 6, 3], [1, 1, 2, 2, 3, 3]],
    ],
  },
  'cross-validation--kfold-split-full': {
    task: 'Write the whole split. Cut the indices 0 to n − 1 into k neighbouring folds and give the first folds one extra item when n does not divide evenly. Return fold foldIdx as valIndices and the rest as trainIndices.',
    cases: [
      [[5, 2, 0], { trainIndices: [3, 4], valIndices: [0, 1, 2] }],
      [[7, 3, 1], { trainIndices: [0, 1, 2, 5, 6], valIndices: [3, 4] }],
    ],
  },
  'feature-scaling-preprocessing--scale-features-full': {
    task: 'Write the whole function. "standardize" subtracts the mean and divides by the standard deviation. "minmax" maps the smallest value to 0 and the largest to 1. Constant columns become zeros, and any other method returns a copy.',
    cases: [
      [[[10, 20, 30], 'minmax'], [0, 0.5, 1]],
      [[[4, 4], 'standardize'], [0, 0]],
      [[[4, 4], 'minmax'], [0, 0]],
      [[[1, 2], 'none'], [1, 2]],
    ],
  },
  'k-means--kmeans-step-full': {
    task: 'Write one full k-means step. Label each point with its nearest centroid, move each centroid to the mean of its points (an empty one stays), and add up the squared distances to the new centroids as inertia.',
    cases: [
      [[[[0], [2], [10]], [[1], [9]]], { labels: [0, 0, 1], newCentroids: [[1], [10]], inertia: 2 }],
      [[[[0], [1]], [[0], [50]]], { labels: [0, 0], newCentroids: [[0.5], [50]], inertia: 0.5 }],
    ],
  },
  'knn-naive-bayes-svm--knn-empty-neighbors': {
    task: 'Write the whole vote. The labels are sorted from nearest to farthest. Return the most common label among the first k, or null when there are no neighbours.',
    cases: [
      [[['cat', 'dog', 'dog', 'cat', 'cat'], 3], 'dog'],
      [[['a', 'b', 'b', 'a', 'a'], 5], 'a'],
    ],
  },
  'tree-ensembles--ensemble-step-full': {
    task: 'Write both parts. gini is 1 minus the sum of squared class shares in counts. avg is the mean of the class probabilities over all trees.',
    cases: [
      [[[[1, 0], [0.5, 0.5]], [5, 5]], { gini: 0.5, avg: [0.75, 0.25] }],
      [[[[0.2, 0.8]], [9, 1]], { gini: 0.18, avg: [0.2, 0.8] }],
    ],
  },
  'data-engineering-for-ml-track--pipeline-clean-full': {
    task: 'Write both cleaning steps. imputed is arr with each missing value replaced by the median of the others. deduped keeps only the last row for each key.',
    cases: [
      [[[1, null, 3], [{ id: 1, v: 'a' }, { id: 1, v: 'b' }], 'id'], { imputed: [1, 2, 3], deduped: [{ id: 1, v: 'b' }] }],
      [[[5, null, 1, 2], [{ k: 1 }, { k: 2 }], 'k'], { imputed: [5, 2, 1, 2], deduped: [{ k: 1 }, { k: 2 }] }],
    ],
  },
  'classifier-free-guidance--cfg-cond-branch': {
    task: 'Write the whole step. delta is the conditional minus the unconditional prediction, and guided moves from the unconditional one by scale times delta. At scale 0, return delta 0.',
    cases: [
      [[0.8, 0.2, 3], { guided: 2, delta: 0.6 }],
      [[0.5, 0.7, 2], { guided: 0.3, delta: -0.2 }],
      [[0.8, 0.2, 0], { guided: 0.2, delta: 0 }],
    ],
  },
  'flow-matching--flow-step-full': {
    task: 'Write one Euler step. Move xt by dt times the velocity. When velocity is null, use the straight-line velocity from x0 to x1.',
    cases: [
      [[2, 10, 0.5, 6, null, 0.1], 6.8],
      [[0, 1, 0.2, 0.3, 2, 0.5], 1.3],
    ],
  },
  'joint-attention--joint-attn-sequence-full': {
    task: 'Write the last function with the helpers above it. Return the joined tokens as joint, their number as seqLen and the "text" or "image" tag of each as modalityMask.',
    cases: [
      [[[[1]], [[2], [3]]], { joint: [[1], [2], [3]], seqLen: 3, modalityMask: ['text', 'image', 'image'] }],
      [[[], [[4]]], { joint: [[4]], seqLen: 1, modalityMask: ['image'] }],
    ],
  },
  'long-context-frontier-models--long-context-scale-kv': {
    task: 'Write the whole estimate. Cache memory grows in proportion to context length. Return whole megabytes, rounded down.',
    cases: [
      [[256, 4096, 8192], 512],
      [[100, 1000, 2555], 255],
    ],
  },
  'omni-multimodal-architectures--omni-fuse-embeddings': {
    task: 'Write the whole blend. Each output value takes the share gate from vision and the rest from text.',
    cases: [
      [[[1, 2], [3, 4], 0.25], [1.5, 2.5]],
      [[[0, 10], [1, 20], 1], [1, 20]],
    ],
  },
  'diffusion-language-models--diffusion-lm-mask-ratio': {
    task: 'Write the whole schedule. At step t of T, the same share of the sequence is masked. Return a whole number of tokens.',
    cases: [
      [[10, 1, 4], 3],
      [[7, 1, 3], 2],
    ],
  },
  'frontier-evaluation-safety--eval-pass-at-k-edge': {
    task: 'Write pass@k from scratch. n samples were drawn and c of them are correct. Return the chance that at least one of k samples picked without replacement is correct.',
    cases: [
      [[10, 3, 1], 0.3],
      [[10, 3, 5], 0.9167],
      [[5, 0, 2], 0],
    ],
  },
  'fasttext--fasttext-embed-full': {
    task: 'Write the whole embedding. Put < and > around the word, cut it into pieces of n letters, hash each piece to a bucket and add up the bucket vectors. The hash starts at 5381, then for each letter multiplies by 33 and adds the letter code. Take it as (hash >>> 0) % numBuckets. An empty word gives zeros.',
    cases: [
      [['cat', [[0.1, 0.2], [0.3, 0.4], [0.5, 0.6], [0.7, 0.8]], 4, 2, 3], [0.7, 1]],
      [['go', [[0.1, 0.2], [0.3, 0.4], [0.5, 0.6], [0.7, 0.8]], 4, 2, 4], [0.3, 0.4]],
    ],
  },
  'bayes-rule-ml--bayes-posterior-full': {
    task: 'Write Bayes’ rule from scratch. Return the probability of the hypothesis after seeing the evidence. If the evidence is impossible, return 0.',
    cases: [
      [[0.01, 0.9, 0.05], 0.1538],
      [[0.5, 0.8, 0.2], 0.8],
      [[0.5, 0, 0], 0],
    ],
  },
  'maximum-likelihood-estimation--mle-loglik-empty': {
    task: 'Write the whole log-likelihood. data holds coin flips as 0 and 1, and p is the chance of 1. Return −Infinity when p is not strictly between 0 and 1.',
    cases: [
      [[[1, 1, 0], 0.5], -2.0794],
      [[[1, 0, 1, 1], 0.7], -2.274],
    ],
  },
  'markov-chains--markov-step-full': {
    task: 'Write both parts. nextDist is stateDist after one step of P, scaled so it adds up to 1. isStationary says whether one step leaves every entry of pi within tol. If pi has the wrong size, it is false.',
    cases: [
      [[[1, 0], [[0.7, 0.3], [0.4, 0.6]], [0.5714285714285714, 0.42857142857142855], 0.000001], { nextDist: [0.7, 0.3], isStationary: true }],
      [[[0.5, 0.5], [[0.7, 0.3], [0.4, 0.6]], [0.5, 0.5], 0.000001], { nextDist: [0.55, 0.45], isStationary: false }],
    ],
  },
  'pagerank--pagerank-normalize': {
    task: 'Write one full PageRank step. Each page splits its rank evenly over its links, and a page without links gives it to everyone. Then mix with the random jump, using damping d.',
    cases: [
      [[[0.5, 0.5], [[1], [0, 1]], 0.85], [0.2875, 0.7125]],
      [[[0.2, 0.3, 0.5], [[1, 2], [], [0]], 0.85], [0.56, 0.22, 0.22]],
    ],
  },
  'rl-foundations--rl-return-empty': {
    task: 'Write the whole return. Add up the rewards, with each step worth gamma times the one before.',
    cases: [
      [[[1, 1, 1], 0.5], 1.75],
      [[[0, 0, 10], 0.9], 8.1],
    ],
  },
  'policy-gradients--pg-zero-gradient': {
    task: 'Write the whole update signal. Scale the gradient of the log-probability by how much better the return was than the baseline.',
    cases: [
      [[0.5, 10, 4], 3],
      [[2, 1, 3], -4],
    ],
  },
  'reward-shaping--rs-zero-potential': {
    task: 'Write the shaped reward. Add the discounted potential of the next state and subtract the potential of the current one.',
    cases: [
      [[1, 2, 3, 0.9], 1.7],
      [[0, 5, 4, 1], -1],
    ],
  },
  'multimodal-llm--multimodal-projection-full': {
    task: 'Write the last function with the helpers above it. Project every patch and add the bias.',
    cases: [
      [[[[1], [2]], [[3]], [1]], [[4], [7]]],
      [[[[1, 2]], [[1, 0], [0, 1]], [5, 5]], [[6, 7]]],
    ],
  },
  'model-interpretability--shapley-sum-check': {
    task: 'Write the whole check. The attributions must add up to the prediction minus the baseline, within 0.00001.',
    cases: [
      [[[0.2, 0.3], 1, 0.5], true],
      [[[0.2, 0.3], 1, 0.4], false],
    ],
  },
  'model-fairness--fairness-audit-gap': {
    task: 'Write the whole audit. Compare how often each group gets the prediction 1 and return the size of the gap. A group without members has rate 0.',
    cases: [
      [[[1, 0, 1, 1], ['A', 'A', 'B', 'B'], 'A', 'B'], 0.5],
      [[[1, 1, 0], ['A', 'A', 'A'], 'A', 'B'], 0.6667],
    ],
  },
  'uncertainty-estimation--uncertainty-report-full': {
    task: 'Write both measures. entropy is the entropy in bits of a coin with probability p. variance is the sample variance of mcSamples, with n − 1 in the denominator and 0 for fewer than two samples.',
    cases: [
      [[0.5, [1, 2, 3]], { entropy: 1, variance: 1 }],
      [[1, [4]], { entropy: 0, variance: 0 }],
      [[0.2, [0, 2]], { entropy: 0.7219, variance: 2 }],
    ],
  },
  'ml-security-robustness-track--adv-perturb-full': {
    task: 'Write the whole attack step. Move x by epsilon in the direction of the sign of the gradient. A zero gradient changes nothing.',
    cases: [
      [[0.5, 10, 0.05], 0.55],
      [[0.5, -10, 0.1], 0.4],
      [[0.5, 0, 0.1], 0.5],
    ],
  },
  'coconut-latent-reasoning--coconut-latent-pass': {
    task: 'Write the whole update. Blend each hidden value with the thought. gate is the share that comes from the thought.',
    cases: [
      [[[1, 2], [3, 6], 0.5], [2, 4]],
      [[[0, 4], [1, 0], 0.25], [0.25, 3]],
    ],
  },
  'eagle-3-1-speculative-decoding--eagle-empty-draft': {
    task: 'Write the whole check. Accept draft tokens in order and stop at the first one whose confidence is below the threshold.',
    cases: [
      [[['a', 'b', 'c'], [0.9, 0.5, 0.95], 0.8], ['a']],
      [[[7, 8], [0.8, 0.9], 0.8], [7, 8]],
    ],
  },
});

// Halfway steps with nothing to see or test. The next step covers each of them.
export const SKIPPED_EXERCISES = new Set([
  'feature-scaling-preprocessing--scale-method-dispatch',
  'diffusion-vae--vae-latent-scaling-factor',
  'tokenizer-bpe--bpe-empty-corpus',
  'tokenizer-bpe--bpe-no-pairs',
  'clip-encoder--clip-l2-norm-sumsq',
  'clip-encoder--clip-l2-norm-sqrt',
  'dit--dit-time-embed',
  'agentic-coding-systems--agentic-apply-presence',
  'agentic-coding-systems--agentic-apply-index',
  'markov-chains--markov-normalize-next',
  'ml-security-robustness-track--adv-perturb-clip',
]);
