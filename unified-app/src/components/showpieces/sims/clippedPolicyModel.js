import { createRandom } from '../../terrain/terrainModel.js';

const HILL_VARIANCE = 0.8;

// Reward climbs towards `edge`, then drops off a cliff.
export const rewardOf = (action, { edge, fall }) => (
  action > edge ? fall : Math.exp(-((action - edge) ** 2) / (2 * HILL_VARIANCE))
);

// Abramowitz and Stegun 7.1.26, accurate to 1.5e-7.
function normalBelow(z) {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const tail = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  return z > 0 ? 1 - tail / 2 : tail / 2;
}

// Exact average of rewardOf under a normal policy.
export function expectedReward(mean, logSpread, { edge, fall }) {
  const variance = Math.exp(2 * logSpread);
  const total = HILL_VARIANCE + variance;
  const centre = (mean * HILL_VARIANCE + edge * variance) / total;
  const spread = Math.sqrt((HILL_VARIANCE * variance) / total);
  const hill = Math.sqrt(HILL_VARIANCE / total) * Math.exp(-((mean - edge) ** 2) / (2 * total));
  return hill * normalBelow((edge - centre) / spread) + fall * normalBelow((mean - edge) / Math.sqrt(variance));
}

const logDensity = (action, mean, logSpread) => -0.5 * ((action - mean) / Math.exp(logSpread)) ** 2 - logSpread;

// Repeated epochs on one batch, with or without the PPO clip. Returns the policy after every batch.
export function climb({ start, batches, batchSize, epochs, rate, clip, bounds, settings, seed }) {
  const random = createRandom(seed);
  const gaussian = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  let [mean, logSpread] = start;
  const path = [[mean, logSpread]];
  for (let batch = 0; batch < batches; batch += 1) {
    const [oldMean, oldLogSpread] = [mean, logSpread];
    const actions = Array.from({ length: batchSize }, () => oldMean + Math.exp(oldLogSpread) * gaussian());
    const rewards = actions.map((action) => rewardOf(action, settings));
    const average = rewards.reduce((sum, value) => sum + value, 0) / batchSize;
    const deviation = Math.sqrt(rewards.reduce((sum, value) => sum + (value - average) ** 2, 0) / batchSize) + 1e-6;
    for (let epoch = 0; epoch < epochs; epoch += 1) {
      let slopeMean = 0;
      let slopeSpread = 0;
      const spread = Math.exp(logSpread);
      actions.forEach((action, index) => {
        const advantage = (rewards[index] - average) / deviation;
        const ratio = Math.exp(Math.min(8, logDensity(action, mean, logSpread) - logDensity(action, oldMean, oldLogSpread)));
        const stopped = clip !== null && (advantage > 0 ? ratio > 1 + clip : ratio < 1 - clip);
        if (stopped) return;
        const z = (action - mean) / spread;
        slopeMean += (ratio * advantage * z) / spread / batchSize;
        slopeSpread += (ratio * advantage * (z * z - 1)) / batchSize;
      });
      const limit = 4;
      mean = Math.min(bounds.mean[1], Math.max(bounds.mean[0], mean + rate * Math.max(-limit, Math.min(limit, slopeMean))));
      logSpread = Math.min(bounds.logSpread[1], Math.max(bounds.logSpread[0], logSpread + rate * Math.max(-limit, Math.min(limit, slopeSpread))));
    }
    path.push([mean, logSpread]);
  }
  return path;
}
