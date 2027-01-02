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
  'gans--gan-discriminator-loss': [
    [[[0.8, 0.6], [0.3]], 0.7237],
    [[[0.25], [0.75, 0.5]], 2.4260],
  ],
  'gans--gan-generator-loss': [
    [[[0.2, 0.4], false], 1.2629],
    [[[0.2, 0.4], true], -0.3670],
  ],
  'gans--gan-coverage': [
    [[[0.3, 0.01, 0.3, 0.01], 0.02], 2],
    [[[0.05, 0.05, 0.05], 0.1], 0],
  ],
  'gans--gan-gradient-scale': [
    [[0.2, true], 0.2],
    [[0.2, false], 0.8],
  ],
  'causal-discovery--pc-partial-correlation': [
    [[0.2, 0.5, 0.5], -0.0667],
    [[0.9, 0.3, 0.3], 0.8901],
  ],
  'causal-discovery--pc-fisher-z': [
    [[0.3, 500, 0], 6.9003],
    [[-0.2, 50, 2], -1.3600],
  ],
  'causal-discovery--pc-v-structure': [
    [[['B'], 'D'], true],
    [[['B', 'D'], 'D'], false],
  ],
  'causal-discovery--pc-skeleton-score': [
    [[[[0, 1], [0, 2]], [[0, 1], [1, 2]]], [0.5, 0.5]],
    [[[[2, 1]], [[1, 2], [0, 1]]], [1, 0.5]],
  ],
  'survival-analysis--survival-km-step': [
    [[0.8, 10, 50], 0.64],
    [[0.5, 5, 5], 0],
  ],
  'survival-analysis--survival-risk-set': [
    [[[[2, 1], [3, 0], [3, 1]], 3], 2],
    [[[[0.5, 1], [9, 0]], 1], 1],
  ],
  'survival-analysis--survival-cif-increment': [
    [[0.8, 2, 20], 0.08],
    [[0.25, 1, 5], 0.05],
  ],
  'survival-analysis--survival-hazard-ratio': [
    [[-0.5108], 0.6000],
    [[0.6931], 1.9999],
  ],
  'recommender-training--rec-dot-score': [
    [[[2, -1], [3, 4], 0.5], 2.5],
    [[[0.5, 0.5], [2, 2], -2], 0],
  ],
  'recommender-training--rec-popularity-weight': [
    [[3], 2.8284],
    [[255], 64],
  ],
  'recommender-training--rec-logq-logit': [
    [[0, -0.6931], 0.6931],
    [[1.5, -2.3026], 3.8026],
  ],
  'recommender-training--rec-cold-mean-pool': [
    [[[[2, 4], [4, 8]]], [3, 6]],
    [[[[1, 1, 1]]], [1, 1, 1]],
  ],
  'speech-audio-models--speech-frames-per-second': [
    [[5], 200],
    [[25], 40],
  ],
  'speech-audio-models--speech-tokens-per-minute': [
    [[20, 2], 1500],
    [[10, 4], 1500],
  ],
  'speech-audio-models--speech-frequency-resolution': [
    [[10], 100],
    [[40], 25],
  ],
  'speech-audio-models--speech-wer-from-counts': [
    [[1, 1, 1, 6], 0.5],
    [[0, 0, 0, 5], 0],
  ],
  'mech-interp-circuits--circuit-logit-difference': [
    [[[0.5, 2.5, 1], 1, 2], 1.5],
    [[[3, 1], 0, 1], 2],
  ],
  'mech-interp-circuits--circuit-patch-recovery': [
    [[0, -1, 3], 0.25],
    [[5, 1, 3], 2],
  ],
  'mech-interp-circuits--circuit-backup-gain': [
    [[0.25, 1], 4],
    [[2, 1], 0.5],
  ],
  'mech-interp-circuits--circuit-compensation-share': [
    [[4, 1], 0.75],
    [[1, 0.5], 0.5],
  ],
  '3d-vision-geometry--vision-project-u': [
    [[0, 5, 800, 320], 320],
    [[2.4, 12, 800, 320], 480],
  ],
  '3d-vision-geometry--vision-disparity': [
    [[800, 0.12, 12], 8],
    [[800, 0.5, 6], 66.6667],
  ],
  '3d-vision-geometry--vision-depth-error': [
    [[12, 800, 0.12], 1.5],
    [[6, 800, 0.24], 0.1875],
  ],
  '3d-vision-geometry--vision-alpha-weight': [
    [[1, 3, 1], 0.9502],
    [[0.25, 0, 2], 0],
  ],
  'quantization-aware-training--qat-step-size': [
    [[0.9, 3], 0.3],
    [[2.54, 8], 0.02],
  ],
  'quantization-aware-training--qat-dequantize-weight': [
    [[-0.9, 0.45714285714285713, 7], -0.9142857142857143],
    [[0.2, 0.5, 1], 0],
  ],
  'quantization-aware-training--qat-ste-gradient': [
    [[0.7, 1, 1], 0.7],
    [[0.7, -1.5, 1], 0],
  ],
  'quantization-aware-training--qat-zero-fraction': [
    [[[0, 1, 0, 2]], 0.5],
    [[[0.5, -0.5]], 0],
  ],
  'consistency-models--cm-boundary-blend': [
    [[-2, 0.5, 1, 0], -2],
    [[4, 2, 0.25, 0.75], 2.5],
  ],
  'consistency-models--cm-consistency-loss': [
    [[[0, 0], [1, 1]], 2],
    [[[1.6, 1.6], [1.6, 1.1]], 0.25],
  ],
  'consistency-models--cm-renoise-point': [
    [[[0, 0], 0.5, [2, -2]], [1, -1]],
    [[[1, 1], 4, [0.25, 0.5]], [2, 3]],
  ],
  'consistency-models--cm-share-error': [
    [[[0.5, 0.5], [0.75, 0.25]], 0.5],
    [[[1, 0], [0.5, 0.5]], 1],
  ],
  'conditional-random-fields--crf-transition-score': [
    [[[[0.3, -3.5], [0.9, 0.1]], 0, 1], -3.5],
    [[[[0.3, -3.5], [0.9, 0.1]], 1, 0], 0.9],
  ],
  'conditional-random-fields--crf-logsumexp-two': [
    [[0, 0], 0.6931471805599453],
    [[1, 1], 1.6931471805599454],
  ],
  'conditional-random-fields--crf-valid-pair': [
    [[3, 2], false],
    [[2, 2], true],
  ],
  'conditional-random-fields--crf-gradient-count': [
    [[2, 1.5], 0.5],
    [[0, 0.25], -0.25],
  ],
  'learning-to-rank--ltr-dcg-term': [
    [[2, 1], 3],
    [[3, 3], 3.5],
  ],
  'learning-to-rank--ltr-ranknet-loss': [
    [[1], 0.31326168751822286],
    [[-2], 2.1269280110429727],
  ],
  'learning-to-rank--ltr-ips-target': [
    [[0.1, 2], 0.17411011265922483],
    [[0.05, 5], 0.1811949159194239],
  ],
  'learning-to-rank--ltr-query-weight': [
    [[25, 5], 0.2],
    [[50, 1], 0.02],
  ],
  'meta-learning--meta-inner-step': [
    [[2, 1, 0.5], 1.5],
    [[0, -2, 0.25], 0.5],
  ],
  'meta-learning--meta-prototype-distance': [
    [[[2, 0], [0, 0], [0.5, 3]], 2],
    [[[1, 1, 1], [0, 0, 0], [1, 2, 3]], 6],
  ],
  'meta-learning--meta-negative-transfer': [
    [[0.022, 0.961], -0.939],
    [[7.405, 4.086], 3.319],
  ],
  'meta-learning--meta-episode-split': [
    [[[10, 11], [12, 13, 14]], 0],
    [[[10, 11, 12], [12, 10]], 2],
  ],
  'energy-based-models--ebm-density-ratio': [
    [[0, 1], 2.718282],
    [[2, 0], 0.135335],
  ],
  'energy-based-models--ebm-langevin-step': [
    [[0, 0, 0.04, 1], 0.2],
    [[2, -1, 0.25, 0], 2.125],
  ],
  'energy-based-models--ebm-negative-phase': [
    [[0.35, 0.2], 0.15],
    [[0.1, 0.4], -0.3],
  ],
  'energy-based-models--ebm-mode-coverage': [
    [[[0.6, 0.4], [0.5, 0.5]], 0.1],
    [[[1, 0, 0], [0.45, 0.35, 0.2]], 0.55],
  ],
  'second-order-optimization--so-newton-step-1d': [
    [[3, 6, 2], 0],
    [[0, -4, 2], 2],
  ],
  'second-order-optimization--so-damped-step-1d': [
    [[3, 2, 1], 1],
    [[1, 0, 4], 0.25],
  ],
  'second-order-optimization--so-condition-number': [
    [[[50, 2]], 25],
    [[[-8, 2]], 4],
  ],
  'second-order-optimization--so-saddle-check': [
    [[[4, -2, 1]], true],
    [[[4, 2, 1]], false],
  ],
  'data-curation-synthetic-data--curate-intersection-size': [
    [[[5, 5, 6], [5, 7]], 1],
    [[[], [1, 2]], 0],
  ],
  'data-curation-synthetic-data--curate-union-size': [
    [[[1, 1, 2], [2, 3]], 3],
    [[[], []], 0],
  ],
  'data-curation-synthetic-data--curate-contaminated-score': [
    [[0.5, 0.5], 0.75],
    [[0.1, 0.9], 0.91],
  ],
  'data-curation-synthetic-data--curate-tail-retention': [
    [[50, 200], 0.25],
    [[0, 0], null],
  ],
  'detection-segmentation--detect-intersection-area': [
    [[[0, 0, 10, 10], [5, 0, 15, 10]], 50],
    [[[0, 0, 10, 10], [10, 0, 20, 10]], 0],
  ],
  'detection-segmentation--detect-mask-iou': [
    [[17, 38, 39], 0.2833333333333333],
    [[0, 10, 10], 0],
  ],
  'detection-segmentation--detect-precision': [
    [[3, 1], 0.75],
    [[0, 2], 0],
  ],
  'detection-segmentation--detect-point-coverage': [
    [[8, 32], 0.0625],
    [[24, 32], 0.5625],
  ],
  'masked-autoencoding--mae-visible-count': [
    [[64, 0.5], 32],
    [[196, 0], 196],
  ],
  'masked-autoencoding--mae-masked-mse': [
    [[[0, 0], [3, 4], [0, 1]], 12.5],
    [[[1, 2], [1, 2], []], null],
  ],
  'masked-autoencoding--mae-entropy': [
    [[[0.25, 0.25, 0.25, 0.25]], 1.3862943611198906],
    [[[1, 0]], 0],
  ],
  'masked-autoencoding--mae-max-usage': [
    [[[[1, 0], [1, 0]]], 1],
    [[[]], null],
  ],
  'imitation-learning--imitation-bc-loss': [
    [[[0.5, 0.5]], 0.6931471805599453],
    [[[]], null],
  ],
  'imitation-learning--imitation-compound-scales': [
    [[0.01, 100], { linear: 1, quadratic: 100 }],
    [[0.05, 10], { linear: 0.5, quadratic: 5 }],
  ],
  'imitation-learning--imitation-occupancy-tv': [
    [[[0.25, 0.75], [0.75, 0.25]], 0.5],
    [[[1], [1]], 0],
  ],
  'imitation-learning--imitation-off-support': [
    [[[0.2, 0.3, 0.5], [2]], 0.5],
    [[[0.5, 0.5], [0, 1]], 0],
  ],
  'particle-filters--pf-normalize-weights': [
    [[[1, 3]], [0.25, 0.75]],
    [[[]], null],
  ],
  'particle-filters--pf-ess': [
    [[[0.5, 0.5]], 2],
    [[[]], null],
  ],
  'particle-filters--pf-mode-mass': [
    [[[-1, 1], [1, 3]], 0.75],
    [[[2, 3], [0.5, 0.5]], 1],
  ],
  'particle-filters--pf-offspring-expected': [
    [[0.25, 100], { mean: 25, variance: 18.75 }],
    [[0, 100], { mean: 0, variance: 0 }],
  ],
  'normalizing-flows--nf-coupling-forward': [
    [[[0, 1], 0.5, -0.25], [-0.25, 1]],
    [[[2, -1], 0, 0], [2, -1]],
  ],
  'normalizing-flows--nf-coupling-inverse': [
    [[[-0.25, 1], 0.5, -0.25], [0, 1]],
    [[[2, -1], 0, 0], [2, -1]],
  ],
  'normalizing-flows--nf-log-det': [
    [[[1, -1, 0.5]], 0.5],
    [[[]], 0],
  ],
  'normalizing-flows--nf-bridge-share': [
    [[[[0, 0], [3, 0]], 0.5], 0.5],
    [[[], 0.5], null],
  ],
  'sparse-autoencoders--sae-encode': [
    [[[3, 1], [[1, 0], [0, 1]], [-1, 0], [1, 1]], [1, 0]],
    [[[0, 0], [[1, 1]], [0.25], [0, 0]], [0.25]],
  ],
  'sparse-autoencoders--sae-l1-shrink': [
    [[0.8, 0.2], 0.7],
    [[0.05, 1], 0],
  ],
  'sparse-autoencoders--sae-dead-share': [
    [[[0, 2, 0, 5]], 0.5],
    [[[]], null],
  ],
  'sparse-autoencoders--sae-split-count': [
    [[[0.9, 0.75, 0.2]], 2],
    [[[]], 0],
  ],

  'multi-agent-games--games-best-response': [
    [[[[1, -1], [-1, 1]], [0.7, 0.3]], 0],
    [[[[0, -1, 1], [1, 0, -1], [-1, 1, 0]], [0.2, 0.2, 0.6]], 0],
  ],
  'multi-agent-games--games-exploitability': [
    [[[[1, -1], [-1, 1]], [0.7, 0.3], 0], 0.4],
    [[[[0, -1, 1], [1, 0, -1], [-1, 1, 0]], [0.6, 0.2, 0.2], 0], 0.4],
  ],
  'multi-agent-games--games-average-strategy': [
    [[[[1, 0], [0, 1]]], [0.5, 0.5]],
    [[[]], null],
  ],
  'multi-agent-games--games-mixture': [
    [[[[1, 0], [0, 1]], [3, 1]], [0.75, 0.25]],
    [[[[0.5, 0.5]], [2]], [0.5, 0.5]],
  ],

  'regression-discontinuity-synthetic-control--quasi-rd-jump': [
    [[1, 3], 2],
    [[2.5, 2.5], 0],
  ],
  'regression-discontinuity-synthetic-control--quasi-density-ratio': [
    [[20, 19], 0.95],
    [[0, 5], null],
  ],
  'regression-discontinuity-synthetic-control--quasi-synthetic-gap': [
    [[[10, 12], [[8, 9], [12, 13]], [0.5, 0.5]], [0, 1]],
    [[[5, 7], [[5, 5]], [1]], [0, 2]],
  ],
  'regression-discontinuity-synthetic-control--quasi-placebo-p': [
    [[16.2, [2.68, 2.15, 1.84]], 0.25],
    [[3, []], 1],
  ],

  'differential-privacy--dp-sensitivity-mean': [
    [[100, 200], 0.5],
    [[10, 4], 2.5],
  ],
  'differential-privacy--dp-laplace-scale': [
    [[1, 0.5], 2],
    [[0.5, 2], 0.25],
  ],
  'differential-privacy--dp-basic-composition': [
    [[[0.1, 0.2, 0.3]], 0.6000000000000001],
    [[[]], 0],
  ],
  'differential-privacy--dp-amplified-epsilon': [
    [[1, 1], 1],
    [[1, 0], 0],
  ],


  'taylor-series--taylor-exp-coefficient': [
    [[0], 1],
    [[4], 0.041666666666666664],
  ],
  'taylor-series--taylor-linear-model': [
    [[2, 3, 0], 2],
    [[2, 3, 0.5], 3.5],
  ],
  'taylor-series--taylor-remainder-bound': [
    [[1, 1.5, 5], 0.0158203125],
    [[2, 0.5, 0], 1],
  ],
  'taylor-series--taylor-quadratic-model': [
    [[1, -2, 2, 1], 0],
    [[0, 0, 4, 0.5], 0.5],
  ],

  'complex-fourier--complex-multiply': [
    [[1, 2, 3, 4], [-5, 10]],
    [[0, 1, 0, 1], [-1, 0]],
  ],
  'complex-fourier--complex-modulus': [
    [[6, 8], 10],
    [[0, -3], 3],
  ],
  'complex-fourier--dft-dc-bin': [
    [[[1, 2, 3]], 6],
    [[[-1, 1, -1, 1]], 0],
  ],
  'complex-fourier--hann-weight': [
    [[0, 32], 0],
    [[16, 32], 1],
  ],

  'central-limit-theorem--mean-standard-error': [
    [[1.7078, 30], 1.7078 / Math.sqrt(30)],
    [[0.3, 100], 0.03],
  ],
  'central-limit-theorem--standardize-mean': [
    [[3.5, 3.5, 1.7078, 30], 0],
    [[0.1, 0.65, 2.1743, 10], (0.1 - 0.65) / (2.1743 / Math.sqrt(10))],
  ],
  'central-limit-theorem--effective-sample-size': [
    [[30, 0.1], 30 / 3.9],
    [[50, 0], 50],
  ],
  'central-limit-theorem--sample-size-for-margin': [
    [[1, 0.98], 4],
    [[0.3, 0.1], 35],
  ],


  'lagrange-kkt--kkt-stationarity': [
    [[-0.8, -0.8, 0.8, 1, 1], 0],
    [[3, 4, 0, 1, 0], 5],
  ],
  'lagrange-kkt--multiplier-from-excess': [
    [[1, 2], 0.5],
    [[-3, 1.5], 0],
  ],
  'lagrange-kkt--complementary-slackness': [
    [[2, 0], 0],
    [[0, 5], 0],
  ],
  'lagrange-kkt--penalty-violation': [
    [[2, 1.25, 36], 2 / 46],
    [[0, 1.25, 4], 0],
  ],

  'graph-theory-basics--vertex-degree': [
    [[[1, 0, 1, 1]], 3],
    [[[0, 0]], 0],
  ],
  'graph-theory-basics--edges-from-degree-sum': [
    [[30], 15],
    [[2], 1],
  ],
  'graph-theory-basics--closed-walks-two': [
    [[5], 5],
    [[1], 1],
  ],
  'graph-theory-basics--bridge-conductance': [
    [[2, 8], 0.25],
    [[1, 4], 0.25],
  ],

  'concentration-inequalities--markov-bound': [
    [[0.2, 0.2], 0.5],
    [[0.05, 0.15], 0.25],
  ],
  'concentration-inequalities--hoeffding-bound': [
    [[100, 0.1], Math.exp(-2)],
    [[50, 0.2], Math.exp(-4)],
  ],
  'concentration-inequalities--union-bound': [
    [[1000, 0.0005], 0.5],
    [[10, 0.2], 2],
  ],
  'concentration-inequalities--hoeffding-sample-size': [
    [[0.1, 0.01], 231],
    [[0.02, 0.05], 3745],
  ],

  'floating-point--spacing-at-exponent': [
    [[10, 23], 2 ** -13],
    [[4, 10], 2 ** -6],
  ],
  'floating-point--exact-integer-limit': [
    [[52], 2 ** 53],
    [[10], 2048],
  ],
  'floating-point--log-sum-exp': [
    [[[0, 0]], Math.log(2)],
    [[[2, 1, 0]], 2.4076059644443804],
  ],
  'floating-point--loss-scale-headroom': [
    [[1], 65504],
    [[16384], 3.998046875],
  ],
  'matrix-calculus--quadratic-gradient': [
    [[[[0, 2], [0, 0]], [1, 1]], [2, 2]],
    [[[[1, 0], [0, 3]], [2, -1]], [4, -6]],
  ],
  'matrix-calculus--linear-layer-vjp': [
    [[[[2, 0], [0, 3]], [1, 1]], [2, 3]],
    [[[[1, 2, 3]], [4]], [4, 8, 12]],
  ],
  'matrix-calculus--cheaper-mode': [
    [[5, 5], 'tie'],
    [[2, 9], 'forward'],
  ],
  'matrix-calculus--softmax-vjp': [
    [[[0.25, 0.75], [1, 0]], [0.1875, -0.1875]],
    [[[1], [7]], [0]],
  ],

  'combinatorics--ordered-selections': [
    [[10, 3], 720],
    [[5, 5], 120],
  ],
  'combinatorics--unordered-selections': [
    [[10, 3], 120],
    [[13, 3], 286],
  ],
  'combinatorics--birthday-pairs': [
    [[10], 45],
    [[60], 1770],
  ],
  'combinatorics--labelings-count': [
    [[0], 1],
    [[30], 1073741824],
  ],

  'fisher-information--fisher-bernoulli': [
    [[0.25], 5.333333333333333],
    [[0.2], 6.25],
  ],
  'fisher-information--crlb-variance': [
    [[0.5, 25], 0.01],
    [[0.2, 80], 0.002],
  ],
  'fisher-information--logit-info': [
    [[0.25], 0.1875],
    [[0.2], 0.16],
  ],
  'fisher-information--natural-gradient-step': [
    [[0.5, 4], 1],
    [[0.2, 10], 1.6],
  ],
  'fdr-benjamini-hochberg--bh-threshold': [
    [[3, 50, 0.1], 0.006],
    [[10, 100, 0.05], 0.005],
  ],
  'fdr-benjamini-hochberg--bonferroni-threshold': [
    [[50, 0.1], 0.002],
    [[1000, 0.05], 0.00005],
  ],
  'fdr-benjamini-hochberg--harmonic-factor': [
    [[4], 2.0833333333333335],
    [[1], 1],
  ],
  'fdr-benjamini-hochberg--storey-pi0': [
    [[30, 100, 0.5], 0.6],
    [[90, 200, 0.25], 0.6],
  ],
  'generating-functions--pgf-mean-binomial': [
    [[5, 0.4], 2],
    [[100, 0.1], 10],
  ],
  'generating-functions--factorial-moment-binomial': [
    [[5, 0.4], 3.2],
    [[20, 0.3], 34.2],
  ],
  'generating-functions--poisson-pgf-coeff': [
    [[1, 1], 0.36787944117144233],
    [[5, 0], 0.006737946999085467],
  ],
  'generating-functions--chernoff-exponent': [
    [[100, 0.5, 0.6], 0.13351367725131674],
    [[50, 0.2, 0.4], 0.005340257332066906],
  ],
  'order-statistics--expected-order-statistic': [
    [[4, 2], 0.4],
    [[99, 90], 0.9],
  ],
  'order-statistics--spacing-mean': [
    [[4], 0.2],
    [[19], 0.05],
  ],
  'order-statistics--quantile-variance': [
    [[0.9, 100, 0.5], 0.0036],
    [[0.5, 400, 0.25], 0.01],
  ],
  'order-statistics--german-tank-estimate': [
    [[100, 4], 124],
    [[60, 5], 71],
  ],
  'manifolds--geodesic-distance': [
    [[3, 1.0471975511965976], 3.141592653589793],
    [[0.5, 2], 1],
  ],
  'manifolds--chord-distance': [
    [[1, 1.0471975511965976], 1],
    [[5, 3.141592653589793], 10],
  ],
  'manifolds--chart-distortion': [
    [[0], 1],
    [[-60], 2],
  ],
  'manifolds--layer-gap': [
    [[0.1], 0.6283185307179586],
    [[0.25], 1.5707963267948966],
  ],
});
