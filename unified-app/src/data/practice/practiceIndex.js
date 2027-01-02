// Which file holds the practice of each lesson. Files load on demand.
export const PRACTICE_FILES = Object.freeze({
  algebra: {
    load: () => import('./algebra.yaml'),
    lessons: [
      'matrix-multiplication', 'matrix-decompositions', 'fundamental-subspaces', 'least-squares-projection',
      'pseudoinverse', 'change-of-basis', 'condition-number', 'determinant-volume', 'projection-matrices',
      'low-rank-approximation', 'pca', 'eigenvalue', 'svd', 'qr-decomposition', 'taylor-series', 'complex-fourier', 'lagrange-kkt', 'graph-theory-basics', 'floating-point', 'matrix-calculus', 'manifolds',
    ],
  },
  attention: {
    load: () => import('./attention.yaml'),
    lessons: [
      'attention-mechanism', 'self-attention', 'attention-masks', 'positional-encoding', 'rope',
      'grouped-query-attention', 'kv-cache', 'flash-attention', 'spec-sparse-attention', 'turboquant',
      'native-sparse-attention', 'multi-head-latent-attention',
    ],
  },
  'core-ml': {
    load: () => import('./core-ml.yaml'),
    lessons: [
      'gradient-descent', 'optimization', 'linear-regression', 'train-validation-test-split', 'cross-validation',
      'data-leakage-deep-dive', 'feature-scaling-preprocessing', 'k-means', 'overfitting', 'logistic-regression',
      'classification-metrics', 'roc-pr-curves', 'calibration', 'bias-variance-tradeoff', 'regularization',
      'knn-naive-bayes-svm', 'tree-ensembles', 'time-series-forecasting-track', 'data-engineering-for-ml-track', 'dbscan', 'em-gaussian-mixtures', 'tsne-umap', 'active-learning', 'hyperparameter-search', 'spectral-clustering', 'anomaly-detection', 'second-order-optimization',
    ],
  },
  diffusion: {
    load: () => import('./diffusion.yaml'),
    lessons: [
      'diffusion-basics', 'diffusion-sampling', 'classifier-free-guidance', 'unet-vs-dit', 'sd3-overview',
      'flow-matching', 'diffusion-vae', 'tokenizer-bpe', 'clip-encoder', 't5-encoder', 'joint-attention', 'dit', 'gans', 'energy-based-models', 'consistency-models', 'normalizing-flows',
    ],
  },
  frontier: {
    load: () => import('./frontier.yaml'),
    lessons: [
      'qwen-hybrid-qsa', 'qwen-gated-residual', 'qwen-ngram-embedding', 'qwen-multimodal-moe', 'qwen-training-recipe',
      'qwen-reasoning-control', 'frontier-llm-architecture-overview', 'frontier-moe-systems', 'reasoning-rlvr-grpo',
      'test-time-compute-thinking-budgets', 'long-context-frontier-models', 'omni-multimodal-architectures',
      'diffusion-language-models', 'efficient-llm-serving', 'frontier-evaluation-safety',
      'tool-using-reasoning-models', 'agentic-coding-systems', 'jev-decision-models', 'speech-audio-models',
    ],
  },
  networks: {
    load: () => import('./networks.yaml'),
    lessons: [
      'relu', 'leaky-relu', 'softmax', 'optimizers', 'layer-normalization', 'lstm', 'conv2d', 'max-pooling',
      'conv-relu', 'neural-network', 'computation-graph-backprop', 'initialization', 'training-loop-dynamics',
      'dropout-batchnorm', 'gradient-problems', 'vae', 'graph-neural-networks', 'contrastive-learning', '3d-vision-geometry', 'detection-segmentation', 'masked-autoencoding',
    ],
  },
  nlp: {
    load: () => import('./nlp.yaml'),
    lessons: [
      'bag-of-words', 'word2vec', 'glove', 'fasttext', 'tokenization', 'embeddings',
    ],
  },
  probability: {
    load: () => import('./probability.yaml'),
    lessons: [
      'probability-distributions', 'conditional-probability', 'bayes-rule-ml', 'sampling-confidence-intervals',
      'hypothesis-testing-intuition', 'maximum-likelihood-estimation', 'loss-functions-likelihoods',
      'expected-value-variance', 'entropy', 'cross-entropy', 'cosine-similarity', 'spearman-correlation',
      'markov-chains', 'bloom-filter', 'pagerank', 'gaussian-processes', 'mcmc', 'kalman-filter', 'hidden-markov-models', 'conditional-random-fields', 'particle-filters', 'central-limit-theorem', 'concentration-inequalities', 'combinatorics', 'fisher-information', 'fdr-benjamini-hochberg', 'generating-functions', 'order-statistics',
    ],
  },
  reinforcement: {
    load: () => import('./reinforcement.yaml'),
    lessons: [
      'rl-foundations', 'mdp-formalism', 'value-iteration', 'policy-iteration', 'q-learning', 'rl-exploration',
      'policy-gradients', 'actor-critic', 'ppo-clipped-policy-gradient', 'reward-shaping', 'grpo-reasoning',
      'dapo-reasoning-rl', 'model-based-rl-mcts', 'offline-rl', 'reward-modelling', 'imitation-learning', 'multi-agent-games',
    ],
  },
  retrieval: {
    load: () => import('./retrieval.yaml'),
    lessons: [
      'rag', 'rag-chunking-context', 'rag-vector-indexing', 'rag-reranking-grounding', 'rag-failure-modes',
      'rag-retrieval-evaluation', 'multimodal-llm',
    ],
  },
  statistics: {
    load: () => import('./statistics.yaml'),
    lessons: [
      'model-debugging', 'model-interpretability', 'model-monitoring', 'model-fairness', 'uncertainty-estimation',
      'ml-security-robustness-track', 'ab-testing-foundations', 'power-sample-size', 'sequential-testing-peeking',
      'cuped-variance-reduction', 'confounding-simpsons-paradox', 'causal-graphs-dags', 'causal-discovery', 'treatment-effects',
      'propensity-scores', 'difference-in-differences', 'regression-discontinuity-synthetic-control', 'survival-analysis', 'differential-privacy',
    ],
  },
  transformers: {
    load: () => import('./transformers.yaml'),
    lessons: [
      'transformer', 'transformer-architecture-families', 'llm-training-objectives', 'transformer-token-generation',
      'sampling-strategies', 'coconut-latent-reasoning', 'residual-stream', 'bert', 'gpt2-comprehensive', 'moe',
      'fine-tuning', 'eagle-3-1-speculative-decoding', 'recommender-systems-ranking-track',
      'efficient-inference-compression-track', 'scaling-laws', 'state-space-models', 'distributed-training', 'meta-learning', 'in-context-learning', 'federated-learning', 'recommender-training', 'learning-to-rank', 'mech-interp-circuits', 'quantization-aware-training', 'data-curation-synthetic-data', 'sparse-autoencoders',
    ],
  },
});

const FILE_BY_LESSON = new Map(
  Object.values(PRACTICE_FILES).flatMap(({ load, lessons }) => lessons.map((lessonId) => [lessonId, load])),
);

export const hasPractice = (lessonId) => FILE_BY_LESSON.has(lessonId);

export async function loadPractice(lessonId) {
  const load = FILE_BY_LESSON.get(lessonId);
  if (!load) return null;
  return (await load()).default[lessonId];
}
