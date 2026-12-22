export const SHOWPIECE_SIMS = {
  'gradient-descent': () => import('./sims/descentSwarm.js'),
  'neural-network': () => import('./sims/liveNetwork.js'),
  'self-attention': () => import('./sims/attentionRibbons.js'),
  softmax: () => import('./sims/softmaxField.js'),
  'k-means': () => import('./sims/clusterCells.js'),
  'diffusion-basics': () => import('./sims/wordDiffusion.js'),
  transformer: () => import('./sims/transformerStack.js'),
  conv2d: () => import('./sims/convolutionSweep.js'),
  embeddings: () => import('./sims/wordGalaxy.js'),
  pca: () => import('./sims/digitCloud.js'),
  'q-learning': () => import('./sims/valueLandscape.js'),
};
