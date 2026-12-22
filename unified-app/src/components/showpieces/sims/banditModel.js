import { epsilonGreedyProbabilities, thompsonPosterior, ucbBonus } from '../../../animations/rl-exploration/explorationModel.js';
import { createRandom } from '../../terrain/terrainModel.js';

export function createBandit({ means, noise, prior, epsilon, confidence, strategy, seed }) {
  const random = createRandom(seed);
  const gaussian = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const rewards = means.map(() => []);
  const best = Math.max(...means);
  let pulls = 0;
  let regret = 0;
  let wins = 0;
  const posterior = (arm) => thompsonPosterior(prior.mean, prior.spread, noise, rewards[arm]);
  const average = (arm) => (rewards[arm].length ? rewards[arm].reduce((sum, value) => sum + value, 0) / rewards[arm].length : prior.mean);
  const highest = (scores) => {
    const top = Math.max(...scores);
    const ties = scores.flatMap((score, arm) => (score === top ? [arm] : []));
    return ties[Math.floor(random() * ties.length)];
  };
  const choose = {
    greedy() {
      let draw = random();
      const chances = epsilonGreedyProbabilities(means.map((_, arm) => average(arm)), epsilon);
      const arm = chances.findIndex((chance) => {
        draw -= chance;
        return draw <= 0;
      });
      return arm < 0 ? means.length - 1 : arm;
    },
    ucb: () => highest(means.map((_, arm) => average(arm) + ucbBonus(confidence, pulls, rewards[arm].length))),
    thompson: () => highest(means.map((_, arm) => {
      const { mean, sd } = posterior(arm);
      return mean + sd * gaussian();
    })),
  };

  return {
    posterior,
    pulls: () => pulls,
    regret: () => regret,
    bestShare: () => (pulls ? wins / pulls : 0),
    counts: () => rewards.map(({ length }) => length),
    pull() {
      const arm = choose[strategy]();
      const reward = means[arm] + noise * gaussian();
      rewards[arm].push(reward);
      pulls += 1;
      regret += best - means[arm];
      wins += means[arm] === best ? 1 : 0;
      return { arm, reward };
    },
  };
}
