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
  'matrix-multiplication--dot-product-two-pairs': [
    [[[[3, 2, 1]], [[5, 4], [7, 6], [9, 8]]], [[38, 32]]],
    [[[[1, 2, 3]], [[8, 9], [6, 7], [4, 5]]], [[32, 38]]],
  ],
  'matrix-multiplication--dot-product-loop-update': [
    [[[[2, 1], [1, 3]], [[3, 1, 2], [2, 4, 1]]], [[8, 6, 5], [9, 13, 5]]],
    [[[[3, 1], [1, 2]], [[1, 4, 2], [2, 1, 3]]], [[5, 13, 9], [5, 6, 8]]],
  ],
  'matrix-multiplication--matrix-cell-one-term': [
    [[[[5, 2], [3, 1]], [[1, 4], [6, 2]]], [[17, 24], [9, 14]]],
    [[[[1, 3], [2, 5]], [[2, 6], [4, 1]]], [[14, 9], [24, 17]]],
  ],
  'matrix-multiplication--matrix-cell-loop-update': [
    [[[[0, 1], [2, 0]], [[4, 3], [6, 5]]], [[6, 5], [8, 6]]],
    [[[[0, 2], [1, 0]], [[5, 6], [3, 4]]], [[6, 8], [5, 6]]],
  ],
  'matrix-multiplication--matrix-multiply-column-count': [
    [[[[2, 1], [4, 3]], [[2, 0, 1], [1, 1, 0]]], [[5, 1, 2], [11, 3, 4]]],
    [[[[3, 4], [1, 2]], [[0, 1, 1], [1, 0, 2]]], [[4, 3, 11], [2, 1, 5]]],
  ],
  'change-of-basis--basis-roundtrip': [
    [[[4, 3], [[0, 1], [1, 0]]], [4, 3]],
  ],
  'low-rank-approximation--low-rank-entry': [
    [[3, [1, 0], [3, 4], 0, 1], 12],
  ],
  'low-rank-approximation--low-rank-build': [
    [[2, [0, 1], [4, 3]], [[0, 0], [8, 6]]],
    [[3, [1, 0], [3, 4]], [[9, 12], [0, 0]]],
  ],
  'eigenvalue--eigen-matvec': [
    [[[[0, 3], [2, 0]], [5, 4]], [12, 10]],
  ],
  'eigenvalue--eigen-rayleigh-after-power': [
    [[[[0, 5], [2, 0]], [1, 1]], 2.4138],
  ],
  'eigenvalue--eigen-estimate': [
    [[[[0, 5], [2, 0]], [1, 1]], 2.4138],
  ],
  'svd--eigen-matvec': [
    [[[[0, 3], [2, 0]], [5, 4]], [12, 10]],
  ],
  'svd--eigen-rayleigh-after-power': [
    [[[[0, 5], [2, 0]], [1, 1]], 2.4138],
  ],
  'svd--eigen-estimate': [
    [[[[0, 5], [2, 0]], [1, 1]], 2.4138],
  ],
  'svd--low-rank-entry': [
    [[3, [1, 0], [3, 4], 0, 1], 12],
  ],
  'svd--low-rank-build': [
    [[2, [0, 1], [4, 3]], [[0, 0], [8, 6]]],
    [[3, [1, 0], [3, 4]], [[9, 12], [0, 0]]],
  ],
  'rope--rope-head-freq': [
    [[[1, 0, 0, 1], [1, 0], [0, 1]], [1, 0, -1, 0]],
  ],
  'grouped-query-attention--gqa-group-size': [
    [[[[2, 1], [4, 3]], 8, 2], [[2, 1], [2, 1], [2, 1], [2, 1], [4, 3], [4, 3], [4, 3], [4, 3]]],
    [[[[3, 4], [1, 2]], 8, 2], [[3, 4], [3, 4], [3, 4], [3, 4], [1, 2], [1, 2], [1, 2], [1, 2]]],
  ],
  'grouped-query-attention--gqa-group-index': [
    [[[[2], [1]], 4, 2], [[2], [2], [1], [1]]],
    [[[[1], [2]], 5, 2], [[1], [1], [1], [2], [2]]],
  ],
  'grouped-query-attention--gqa-expand-kv': [
    [[[[2, 1], [4, 3]], 4, 2], [[2, 1], [2, 1], [4, 3], [4, 3]]],
    [[[[3, 4], [1, 2]], 4, 2], [[3, 4], [3, 4], [1, 2], [1, 2]]],
  ],
  'kv-cache--kv-cache-attention-blend': [
    [[[0, 1], [[0, 1], [1, 0]], [[0, 1], [1, 0]], [[0, 1], [1, 0]], [[0, 1], [1, 0]], [[20, 10], [40, 30]]], [20.4011, 14.0111]],
  ],
  'kv-cache--kv-cache-generation': [
    [[[2, 1], [[0, 1], [1, 0]], [[0, 0.5], [0.5, 0]], [[0, 2], [2, 0]], [[1, 0.5]], [[4, 2]]], [2.825, 3.175]],
  ],
  'multi-head-latent-attention--mla-compression-bottleneck': [
    [[129, 128, 128], 0.0079],
    [[128, 129, 128], 0.0078],
  ],
  'multi-head-latent-attention--mla-compression-dense': [
    [[129, 128, 128], 0.0079],
    [[128, 129, 128], 0.0078],
  ],
  'multi-head-latent-attention--mla-compression-math': [
    [[129, 128, 128], 0.0079],
    [[128, 129, 128], 0.0078],
  ],
  'multi-head-latent-attention--mla-compression-full': [
    [[129, 128, 128], 0.0079],
    [[128, 129, 128], 0.0078],
  ],
  'feature-scaling-preprocessing--scale-standardize': [
    [[[30, 20, 10], 'standardize'], [1.2247, 0, -1.2247]],
  ],
  'feature-scaling-preprocessing--scale-minmax-transform': [
    [[[20, 15, 10, 5], 'minmax'], [1, 0.6667, 0.3333, 0]],
  ],
  'time-series-forecasting-track--forecast-smooth-roll': [
    [[[40, 30, 20, 10], 2, 0.25], 15],
    [[[10, 20, 30, 40], 3, 0.5], 30],
  ],
  'time-series-forecasting-track--forecast-smooth-exp': [
    [[[30, 20, 10], 2, 0.25], 23.125],
    [[[30, 20, 10], 2, 0.75], 13.125],
  ],
  'time-series-forecasting-track--forecast-smooth-blend': [
    [[[30, 20, 10], 2, 0.25], 19.0625],
    [[[30, 20, 10], 2, 0.75], 14.0625],
  ],
  'time-series-forecasting-track--forecast-smooth-full': [
    [[[30, 20, 10], 10, 0.25], 21.5625],
    [[[30, 20, 10], 10, 0.75], 16.5625],
  ],
  'unet-vs-dit--arch-token-concat-shape': [
    [[[128, 32, 32], [128, 32, 32], [[10, 9, 2, 1], [12, 11, 4, 3], [14, 13, 6, 5], [16, 15, 8, 7]], 2], [128, 32, 64]],
  ],
  'unet-vs-dit--arch-token-patchify': [
    [[[1, 1, 1], [1, 1, 1], [[10, 9, 2, 1], [12, 11, 4, 3], [14, 13, 6, 5], [16, 15, 8, 7]], 2], [[10, 9, 12, 11], [2, 1, 4, 3], [14, 13, 16, 15], [6, 5, 8, 7]]],
    [[[1, 1, 1], [1, 1, 1], [[7, 8, 15, 16], [5, 6, 13, 14], [3, 4, 11, 12], [1, 2, 9, 10]], 2], [[7, 8, 5, 6], [15, 16, 13, 14], [3, 4, 1, 2], [11, 12, 9, 10]]],
  ],
  'flow-matching--flow-step-interp': [
    [[2, 10, 0.25, 0, 0, 0.05], 4],
    [[2, 10, 0.75, 0, 0, 0.15], 8],
  ],
  'flow-matching--flow-step-velocity': [
    [[3, 10, 0.5, 0, 0, 0.1], 7],
    [[2, 11, 0.5, 0, 0, 0.1], 9],
  ],
  'flow-matching--flow-step-euler': [
    [[2, 10, 0.25, 2.25, 4, 0.05], 2.45],
    [[2, 10, 0.75, 0.75, 4, 0.15], 1.35],
  ],
  'diffusion-vae--vae-latent-scaling-multiply': [
    [[6], 1.0929],
  ],
  'diffusion-vae--vae-latent-scaling-return': [
    [[6], 1.0929],
  ],
  'diffusion-vae--vae-latent-scaling': [
    [[6], 1.0929],
  ],
  'clip-encoder--clip-l2-norm-div': [
    [[[4, 3]], [0.8, 0.6]],
  ],
  't5-encoder--t5-pad-attention-mask-cond': [
    [[[0, 0, 107, 42], 0], [0, 0, 1, 1]],
  ],
  't5-encoder--t5-pad-attention-mask': [
    [[[0, 0, 107, 42], 0], [0, 0, 1, 1]],
    [[[42, 107, 0, 0], 1], [1, 1, 1, 1]],
  ],
  'joint-attention--joint-attn-concat': [
    [[[[2], [1]], [[3]]], [[2], [1], [3]]],
  ],
  'joint-attention--joint-attn-modality-mask': [
    [[3, 3], ['text', 'text', 'text', 'image', 'image', 'image']],
    [[2, 4], ['text', 'text', 'image', 'image', 'image', 'image']],
  ],
  'frontier-llm-architecture-overview--frontier-weight-raw-params': [
    [[71, 2], 142],
    [[70, 3], 210],
  ],
  'frontier-llm-architecture-overview--frontier-weight-raw-bytes': [
    [[71, 2], 142],
    [[70, 3], 210],
  ],
  'frontier-llm-architecture-overview--frontier-weight-gb': [
    [[71, 2], 142],
    [[70, 3], 210],
  ],
  'frontier-llm-architecture-overview--frontier-weight-cancel': [
    [[71, 2], 142],
    [[70, 3], 210],
  ],
  'frontier-llm-architecture-overview--frontier-kv-bytes': [
    [[33, 8, 128, 2048, 2], 276824064],
    [[32, 9, 128, 2048, 2], 301989888],
  ],
  'frontier-moe-systems--moe-active-ratio': [
    [[13, 35, 2, 8], 21.75],
    [[12, 36, 2, 8], 21],
  ],
  'frontier-moe-systems--moe-active-expert-params': [
    [[13, 35, 2, 8], 21.75],
    [[12, 36, 2, 8], 21],
  ],
  'frontier-moe-systems--moe-active-base': [
    [[13, 35, 2, 8], 21.75],
    [[12, 36, 2, 8], 21],
  ],
  'frontier-moe-systems--moe-active-total': [
    [[13, 35, 2, 8], 21.75],
    [[12, 36, 2, 8], 21],
  ],
  'reasoning-rlvr-grpo--grpo-relative-advantage-mean': [
    [[[6, 4, 2]], [1.2247, 0, -1.2247]],
  ],
  'reasoning-rlvr-grpo--grpo-relative-advantage-center': [
    [[[6, 4, 2]], [2, 0, -2]],
  ],
  'reasoning-rlvr-grpo--grpo-relative-advantage': [
    [[[6, 4, 2]], [1.2247, 0, -1.2247]],
  ],
  'long-context-frontier-models--long-context-scale-factor': [
    [[257, 4096, 32768], 2056],
    [[256, 4097, 32768], 2047],
  ],
  'long-context-frontier-models--long-context-scale-direct': [
    [[257, 4096, 32768], 2056],
    [[256, 4097, 32768], 2047],
  ],
  'omni-multimodal-architectures--omni-fuse-vision-scale': [
    [[[2, 1], [4, 3], 0.25], [1, 0.75]],
    [[[2, 1], [4, 3], 0.75], [3, 2.25]],
  ],
  'omni-multimodal-architectures--omni-fuse-text-scale': [
    [[[2, 1], [4, 3], 0.25], [2.5, 1.5]],
    [[[2, 1], [4, 3], 0.75], [3.5, 2.5]],
  ],
  'omni-multimodal-architectures--omni-fuse-add': [
    [[[2, 1], [4, 3], 0.25], [2.5, 1.5]],
    [[[2, 1], [4, 3], 0.75], [3.5, 2.5]],
  ],
  'diffusion-language-models--diffusion-lm-mask-factor': [
    [[101, 50, 100], 51],
  ],
  'diffusion-language-models--diffusion-lm-mask-raw': [
    [[101, 90, 100], 91],
    [[100, 90, 101], 89],
  ],
  'efficient-llm-serving--serving-batch-ratio': [
    [[17, 32], 0.5313],
    [[16, 33], 0.4848],
  ],
  'efficient-llm-serving--serving-batch-utilization': [
    [[17, 32], 0.5313],
    [[16, 33], 0.4848],
  ],
  'frontier-evaluation-safety--eval-pass-at-k-base': [
    [[11, 2, 1], 0.1818],
    [[10, 3, 1], 0.3],
  ],
  'frontier-evaluation-safety--eval-pass-at-k-loop': [
    [[11, 2, 2], 0.3455],
    [[10, 3, 2], 0.5333],
  ],
  'frontier-evaluation-safety--eval-pass-at-k-accumulate': [
    [[11, 2, 2], 0.3455],
    [[10, 3, 2], 0.5333],
  ],
  'frontier-evaluation-safety--eval-pass-at-k': [
    [[11, 2, 2], 0.3455],
    [[10, 3, 2], 0.5333],
  ],
  'conv2d--conv2d-step-outdim': [
    [[33, 3, 1, 1, [[1, 2], [3, 4]], [[1, 0], [0, 1]]], 33],
    [[32, 4, 1, 1, [[1, 2], [3, 4]], [[1, 0], [0, 1]]], 31],
  ],
  'max-pooling--max-pooling-2d-top': [
    [[[[2, 3], [1, 5]]], 3],
  ],
  'max-pooling--max-pooling-2d-bottom': [
    [[[[2, 3], [1, 5]]], 5],
  ],
  'conv-relu--conv-relu-identity': [
    [[6], 6],
  ],
  'initialization--init-he-inverse-fanin': [
    [[5], 0.2],
  ],
  'initialization--init-he-variance': [
    [[5], 0.4],
  ],
  'initialization--init-he-std-calc': [
    [[513], 0.0624],
  ],
  'initialization--init-he-std': [
    [[513], 0.0624],
  ],
  'glove--glove-loss-pred': [
    [[[2, 1], [4, 3], 0.25, 0.1, 10], 11.35],
    [[[2, 1], [4, 3], 0.75, 0.3, 10], 12.05],
  ],
  'glove--glove-loss-diff': [
    [[[-0.2, 0.5], [0.4, 0.8], 0.05, 0.1, 10], -1.8326],
    [[[-0.2, 0.5], [0.4, 0.8], 0.15, 0.3, 10], -1.5326],
  ],
  'glove--glove-loss-square': [
    [[[-0.2, 0.5], [0.4, 0.8], 0.05, 0.1, 10], 3.3584],
    [[[-0.2, 0.5], [0.4, 0.8], 0.15, 0.3, 10], 2.3488],
  ],
  'glove--glove-loss-weighted': [
    [[[-0.2, 0.5], [0.4, 0.8], 0.05, 0.1, 10, 100, 0.375], 1.4162],
    [[[-0.2, 0.5], [0.4, 0.8], 0.15, 0.3, 10, 100, 0.95], 0.2635],
  ],
  'fasttext--fasttext-embed-ngrams': [
    [['apple', [], 4, 2, 4], ['<app', 'appl', 'pple', 'ple>']],
  ],
  'fasttext--fasttext-embed-sum': [
    [['apple', [[0.2, 0.1], [0.4, 0.3], [0.6, 0.5], [0.8, 0.7]], 4, 2, 3], [2.4, 1.9]],
    [['apple', [[0.7, 0.8], [0.5, 0.6], [0.3, 0.4], [0.1, 0.2]], 4, 2, 3], [2.1, 2.6]],
  ],
  'fasttext--fasttext-sum-vectors': [
    [[['app', 'ple'], [[0.2, 0.1], [0.4, 0.3], [0.6, 0.5], [0.8, 0.7]], 4, 2], [1.2, 1]],
    [[['app', 'ple'], [[0.7, 0.8], [0.5, 0.6], [0.3, 0.4], [0.1, 0.2]], 4, 2], [0.6, 0.8]],
  ],
  'probability-distributions--dist-value-gaussian-coeff': [
    [['gaussian', 0, 0, 0, 0, 2], 0.1995],
  ],
  'probability-distributions--dist-value-gaussian-pdf': [
    [['gaussian', 0, 0, 2, 0, 1], 0.054],
    [['gaussian', 0, 0, 1, 0, 2], 0.176],
  ],
  'conditional-probability--cond-chain-pab': [
    [[0.3, 0.75, 0.75, 0.6, 0.45], 0.4],
  ],
  'conditional-probability--cond-chain-joint-ab': [
    [[0.1, 0.25, 0.25, 0.2, 0.15], 0.05],
    [[0.3, 0.75, 0.75, 0.6, 0.45], 0.45],
  ],
  'conditional-probability--cond-chain-joint-abc': [
    [[0.1, 0.25, 0.25, 0.2, 0.15], 0.0075],
    [[0.3, 0.75, 0.75, 0.6, 0.45], 0.2025],
  ],
  'conditional-probability--cond-chain-report': [
    [[0.1, 0.25, 0.25, 0.2, 0.15], 0.4075],
    [[0.3, 0.75, 0.75, 0.6, 0.45], 0.6025],
  ],
  'bayes-rule-ml--bayes-posterior-numerator': [
    [[0.1, 0.45, 0.05], 0.045],
    [[0.3, 0.95, 0.15], 0.285],
  ],
  'bayes-rule-ml--bayes-posterior-denominator': [
    [[0.1, 0.45, 0.05], 0.09],
    [[0.3, 0.95, 0.15], 0.39],
  ],
  'bayes-rule-ml--bayes-posterior-ratio': [
    [[0.005, 0.495, 0.025], 0.0905],
    [[0.015, 0.95, 0.075], 0.1617],
  ],
  'maximum-likelihood-estimation--mle-loglik-term': [
    [[[1, 0, 1], 0.25], -3.0603],
    [[[1, 0, 1], 0.75], -1.9617],
  ],
  'maximum-likelihood-estimation--mle-loglik-full': [
    [[[1, 0, 1], 0.4], -2.3434],
    [[[1, 0, 1], 0.95], -3.0983],
  ],
  'spearman-correlation--spearman-rank-build': [
    [[[30, 20, 20, 10], [4, 3, 2, 1]], [4, 2.5, 2.5, 1]],
  ],
  'pagerank--pagerank-share': [
    [[[0.4, 0.6], [[1], [1, 0]], 0.425], [0.3, 0.7]],
  ],
  'pagerank--pagerank-teleport': [
    [[[0.5, 0.5], [[1], [1, 0]], 0.425], [0.3937, 0.6062]],
    [[[0.5, 0.5], [[0, 1], [1]], 0.95], [0.2625, 0.7375]],
  ],
  'rl-foundations--rl-return-discount': [
    [[[1, 1], 0.25], 1.25],
    [[[1, 1], 0.75], 1.75],
  ],
  'rl-foundations--rl-discount-chain-calc': [
    [[[4, 2, 1], 0.25], 4.5625],
    [[[4, 2, 1], 0.75], 6.0625],
  ],
  'mdp-formalism--mdp-transition-term': [
    [[[[0, 1]], [[[1, 0], [0, 1]]], [[[10, 0], [0, 20]]], [10, 5], 0.45, 2, 2, 0], 22.25],
    [[[[1, 0]], [[[1, 0], [0, 1]]], [[[10, 0], [0, 20]]], [10, 5], 0.95, 2, 2, 0], 19.5],
  ],
  'mdp-formalism--mdp-action-expectation': [
    [[[[0.5, 0.5]], [[[0.8, 0.2], [0.1, 0.9]]], [[[10, 0], [0, 20]]], [10, 5], 0.45, 2, 2, 0], 16.2625],
    [[[[0.5, 0.5]], [[[0.8, 0.2], [0.1, 0.9]]], [[[10, 0], [0, 20]]], [10, 5], 0.95, 2, 2, 0], 19.8875],
  ],
  'mdp-formalism--mdp-bellman-expectation-calc': [
    [[[[0, 1]], [[[0.8, 0.2], [0.1, 0.9]]], [[[10, 0], [0, 20]]], [10, 5], 0.45, 2, 2, 0], 20.475],
    [[[[1, 0]], [[[0.8, 0.2], [0.1, 0.9]]], [[[10, 0], [0, 20]]], [10, 5], 0.95, 2, 2, 0], 16.55],
  ],
  'value-iteration--vi-q-term': [
    [[[[[0.8, 0.2]]], [[[10, 0]]], [10, 5], 0, 0.45, 1, 2], 12.05],
    [[[[[0.8, 0.2]]], [[[10, 0]]], [10, 5], 0, 0.95, 1, 2], 16.55],
  ],
  'value-iteration--vi-q-value-calc': [
    [[[[[0.8, 0.2], [0.1, 0.9]]], [[[10, 0], [0, 20]]], [10, 5], 0, 0.45, 2, 2], 20.475],
    [[[[[0.8, 0.2], [0.1, 0.9]]], [[[10, 0], [0, 20]]], [10, 5], 0, 0.95, 2, 2], 23.225],
  ],
  'value-iteration--vi-backup-once': [
    [[[[[0.8, 0.2], [0.1, 0.9]]], [[[10, 0], [0, 20]]], [10, 5], 0, 0.45, 2, 2], 20.475],
    [[[[[0.8, 0.2], [0.1, 0.9]]], [[[10, 0], [0, 20]]], [10, 5], 0, 0.95, 2, 2], 23.225],
  ],
  'policy-iteration--pi-eval-term': [
    [[[1], [[[0.8, 0.2], [0.1, 0.9]]], [[[10, 0], [0, 20]]], [10, 5], 0, 0.45, 2, 2, false], 20.475],
    [[[1], [[[0.8, 0.2], [0.1, 0.9]]], [[[10, 0], [0, 20]]], [10, 5], 0, 0.95, 2, 2, false], 23.225],
  ],
  'policy-iteration--pi-eval-step-calc': [
    [[[0], [[[0.8, 0.2], [0.1, 0.9]]], [[[10, 0], [0, 20]]], [10, 5], 0, 0.45, 2, 2, false], 12.05],
    [[[0], [[[0.8, 0.2], [0.1, 0.9]]], [[[10, 0], [0, 20]]], [10, 5], 0, 0.95, 2, 2, false], 16.55],
  ],
  'rl-exploration--exploration-epsilon-greedy': [
    [[[1, 3, 2], [1, 1, 1], 0.2, 0.1, 3, 10], 3],
  ],
  'policy-gradients--pg-baseline-subtract': [
    [[1, 10, 11.25], -1.25],
    [[1, 10, 3.75], 6.25],
  ],
  'policy-gradients--pg-surrogate-multiply': [
    [[0.25, 2, 6], -1],
    [[0.75, 2, 6], -3],
  ],
  'policy-gradients--pg-surrogate-loss': [
    [[0.25, 10, 6], 1],
    [[0.75, 10, 6], 3],
  ],
  'reward-shaping--rs-shaped-reward-calc': [
    [[0, 2, 5, 0.45], 0.25],
    [[0, 2, 5, 0.95], 2.75],
  ],
  'reward-shaping--rs-add-raw': [
    [[1, 2, 5, 0.45], 1.25],
    [[1, 2, 5, 0.95], 3.75],
  ],
  'reward-shaping--rs-total-step-calc': [
    [[1, 5, 2, 0.45], -3.1],
    [[1, 5, 2, 0.95], -2.1],
  ],
  'grpo-reasoning--grpo-reasoning-mean': [
    [[[6, 4, 2]], [1.2247, 0, -1.2247]],
  ],
  'grpo-reasoning--grpo-reasoning-center': [
    [[[6, 4, 2]], [2, 0, -2]],
  ],
  'dapo-reasoning-rl--dapo-kl-penalty': [
    [[2, 0.4, 0.2, 0.25, -2, 2], 0.1733],
    [[2, 0.95, 0.6, 0.75, -2, 2], 0.3446],
  ],
  'dapo-reasoning-rl--dapo-adv-core': [
    [[2, 0.4, 0.2, 0.25, -2, 2], 1.8267],
    [[2, 0.95, 0.6, 0.75, -2, 2], 1.6554],
  ],
  'dapo-reasoning-rl--dapo-adv-safe': [
    [[2, 0, 0.4, 0.5, -2, 2], 2],
  ],
  'rag--retrieval-score-all-documents': [
    [[[0, 1], [[-1, 0], [0, 1], [1, 0]]], [0, 1, 0]],
  ],
  'rag-vector-indexing--retrieval-score-all-documents': [
    [[[0, 1], [[-1, 0], [0, 1], [1, 0]]], [0, 1, 0]],
  ],
  'multimodal-llm--multimodal-project-dot': [
    [[[2, 1], [[1, 0, 0.5], [2, 0.5, 0]], 3], [4, 0, 0]],
    [[[1, 2], [[0.5, 0, 1], [0, 0.5, 2]], 4], [0.5, 0, 0, 0]],
  ],
  'multimodal-llm--multimodal-project-loop': [
    [[[2, 1], [[1, 0, 0.5], [2, 0.5, 0]], 3], [4, 0.5, 1]],
  ],
  'multimodal-llm--multimodal-project-bias': [
    [[[2, 1], [[0, 0.5], [0.5, 0]], [-0.2, 0.1]], [0.3, 1.1]],
  ],
  'multimodal-llm--multimodal-project-batch-bias': [
    [[[[2, 1], [1, 2]], [[0, 1], [1, 0]], [-0.1, 0.1]], [[0.9, 2.1], [1.9, 1.1]]],
  ],
  'model-interpretability--shapley-sum-delta': [
    [[[0.2], 0.45, 0.2], 0.25],
    [[[0.2], 0.95, 0.6], 0.35],
  ],
  'model-fairness--fairness-rate-a': [
    [[[1, 1, 0, 1], ['A', 'A', 'B', 'B'], 'A', 'B'], 1],
  ],
  'model-fairness--fairness-rate-b': [
    [[[1, 1, 0, 1], ['A', 'A', 'B', 'B'], 'A', 'B'], 0.5],
  ],
  'ml-security-robustness-track--adv-perturb-step': [
    [[0.25, -3, 0.05], 0.2],
    [[0.75, -3, 0.15], 0.6],
  ],
  'transformer-architecture-families--transformer-ffn-dim': [
    [[4097, 4, false], 201424908],
    [[4096, 5, false], 234881024],
  ],
  'transformer-architecture-families--transformer-block-attn': [
    [[129, 4, false], 199692],
    [[128, 5, false], 229376],
  ],
  'transformer-architecture-families--transformer-block-ffn': [
    [[4097, 4, true], 156661086],
    [[4096, 5, true], 178954240],
  ],
  'coconut-latent-reasoning--coconut-latent-residual': [
    [[[2, 1], [20, 10], 1], [22, 11]],
  ],
  'coconut-latent-reasoning--coconut-latent-gate-weight': [
    [[[4, 2], [20, 10], 0.25], [9, 4.5]],
    [[[4, 2], [20, 10], 0.75], [19, 9.5]],
  ],
  'coconut-latent-reasoning--coconut-latent-gate': [
    [[[4, 2], [20, 10], 0.25], [8, 4]],
    [[[4, 2], [20, 10], 0.75], [16, 8]],
  ],
  'moe--moe-topk-indices': [
    [[[0.9, 0.1, 0.8, 0.2], 2], [0, 2]],
    [[[0.2, 0.8, 0.1, 0.9], 3], [3, 1, 0]],
  ],
  'fine-tuning--lora-down-project': [
    [[[3, 2], [[0, 1], [1, 0]], [[0, 2], [1, 0]], [0, 0], 4, 2], [12, 4]],
    [[[3, 2], [[0, 1], [1, 0]], [[0, 1], [2, 0]], [0, 0], 4, 2], [6, 8]],
  ],
  'fine-tuning--lora-rank-vector': [
    [[[1, 2], [[1, 1]], [[2]], [0], 3, 1], [18]],
    [[[1, 2], [[1, 1]], [[2]], [0], 2, 2], [6]],
  ],
  'fine-tuning--lora-up-project': [
    [[[1], [[2]], [[1]], [1], 4, 1], [9]],
    [[[1], [[2]], [[1]], [1], 3, 2], [4]],
  ],
  'fine-tuning--lora-scaling-factor': [
    [[[1], [[1]], [[2]], [0], 9, 2], [9]],
    [[[1], [[1]], [[2]], [0], 8, 3], [5.3333]],
  ],
  'fine-tuning--lora-forward-add': [
    [[[0, 1], [[0, 1], [1, 0]], [[2, 1], [4, 3]], [1, 1], 4, 2], [5, 9]],
    [[[0, 1], [[0, 1], [1, 0]], [[3, 4], [1, 2]], [1, 1], 4, 2], [7, 3]],
  ],
  'fine-tuning--lora-zero-rank': [
    [[[1], [[1]], [[1]], [6, 5], 8, 0], [6, 5]],
  ],
  'fine-tuning--lora-shape-guard': [
    [[[1], [[1]], [[2, 1]], [4, 3], 2, 1], [4, 3]],
  ],
  'eagle-3-1-speculative-decoding--eagle-token-salvage': [
    [[['a', 'b', 'c'], [0.7, 0.85, 0.9], 0.4], ['a', 'b', 'c']],
  ],
  'efficient-inference-compression-track--quantized-dot-scale': [
    [[[-5, 10], [30, 20], 0.05, 0.025], 0.0625],
    [[[-5, 10], [30, 20], 0.15, 0.075], 0.5625],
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
