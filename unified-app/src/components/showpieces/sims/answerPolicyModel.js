import { groupAdvantages } from '../../../animations/grpo-reasoning/grpoModel.js';
import { clipGradientState, isDynamicSamplingGroup } from '../../../animations/dapo-reasoning-rl/dapoModel.js';
import { createRandom } from '../../terrain/terrainModel.js';

export function softmaxRow(logits) {
  const top = Math.max(...logits);
  const raised = logits.map((value) => Math.exp(value - top));
  const total = raised.reduce((sum, value) => sum + value, 0);
  return raised.map((value) => value / total);
}

/*
 * A table of answer probabilities, one row per question, trained by group-relative policy optimisation.
 * filterGroups: resample until every group mixes right and wrong. upperClip: ceiling for good answers.
 * exploit: a column the checker accepts although it is wrong.
 */
export function createAnswerPolicy(options) {
  const { questions, answers, groupSize, epochs, rate, lowerClip, upperClip, filterGroups, groupsPerUpdate, exploit, easiest, hardest, seed } = options;
  const random = createRandom(seed);
  const correct = Array.from({ length: questions }, (_, row) => (row * 7 + 3) % (exploit ? answers - 1 : answers));
  const logits = correct.map((right, row) => {
    const line = Array.from({ length: answers }, () => random() * 1.4);
    const wanted = easiest * (hardest / easiest) ** (row / (questions - 1));
    const others = line.reduce((sum, value, column) => sum + (column === right ? 0 : Math.exp(value)), 0);
    line[right] = Math.log((wanted * others) / (1 - wanted));
    if (exploit) line[answers - 1] = Math.log(options.exploitStart * others);
    return line;
  });
  let probabilities = logits.map(softmaxRow);
  let update = 0;
  let asked = 0;
  let latest = [];

  const accepts = (row, column) => column === correct[row] || (exploit && options.fooled && column === answers - 1);
  const sample = (row) => Array.from({ length: groupSize }, () => {
    let draw = random();
    const column = probabilities[row].findIndex((chance) => {
      draw -= chance;
      return draw <= 0;
    });
    return column < 0 ? answers - 1 : column;
  });

  return {
    correct,
    probabilities: () => probabilities,
    updates: () => update,
    asked: () => asked,
    latest: () => latest,
    accuracy: () => probabilities.reduce((sum, line, row) => sum + line[correct[row]], 0) / questions,
    passRate: () => probabilities.reduce((sum, line, row) => (
      sum + line.reduce((inner, chance, column) => inner + (accepts(row, column) ? chance : 0), 0)
    ), 0) / questions,
    advance() {
      const groups = [];
      const wasted = [];
      const limit = groupsPerUpdate * options.patience;
      for (let tries = 0; groups.length < groupsPerUpdate && tries < limit; tries += 1) {
        const row = Math.floor(random() * questions);
        const picks = sample(row);
        const rewards = picks.map((column) => Number(accepts(row, column)));
        asked += 1;
        const useful = isDynamicSamplingGroup(rewards);
        if (useful || !filterGroups) groups.push({ row, picks, rewards, useful });
        else wasted.push({ row, picks, rewards, useful });
      }
      latest = [...groups, ...wasted];
      const old = probabilities;
      for (let epoch = 0; epoch < epochs; epoch += 1) {
        const slopes = logits.map((line) => line.map(() => 0));
        groups.forEach(({ row, picks, rewards }) => {
          const { advantages } = groupAdvantages(rewards);
          picks.forEach((column, index) => {
            const ratio = probabilities[row][column] / old[row][column];
            if (advantages[index] === 0 || clipGradientState(ratio, advantages[index], lowerClip, upperClip).clippedActive) return;
            probabilities[row].forEach((chance, k) => {
              slopes[row][k] += (ratio * advantages[index] * (Number(k === column) - chance)) / groupSize;
            });
          });
        });
        slopes.forEach((line, row) => line.forEach((slope, k) => { logits[row][k] += rate * slope; }));
        probabilities = logits.map(softmaxRow);
      }
      update += 1;
    },
  };
}
