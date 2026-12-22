export const SHOWPIECE_SIMS = {
  'gradient-descent': () => import('./sims/descentSwarm.js'),
  'neural-network': () => import('./sims/liveNetwork.js'),
  'self-attention': () => import('./sims/attentionRibbons.js'),
  softmax: () => import('./sims/softmaxField.js'),
  'k-means': () => import('./sims/clusterCells.js'),
  'diffusion-basics': () => import('./sims/wordDiffusion.js'),
};
