import { createTransformer, softmax } from './tinyTransformer.js';

export function createSorter(asset) {
  const { vocabulary, maxLetters } = asset;
  const forward = createTransformer(asset, { causal: true });
  const separator = vocabulary.length - 2;
  const end = vocabulary.length - 1;

  const clean = (word) => [...word.toLowerCase()].filter((letter) => {
    const index = vocabulary.indexOf(letter);
    return index >= 0 && index < separator;
  }).slice(0, maxLetters);

  return {
    vocabulary,
    clean,
    run(word) {
      const letters = clean(word);
      const tokens = [...letters.map((letter) => vocabulary.indexOf(letter)), separator];
      const steps = [];
      for (let index = 0; index <= letters.length; index += 1) {
        const { logits, ...trace } = forward(tokens);
        const pass = { ...trace, probabilities: softmax([...logits.at(-1)]) };
        const next = pass.probabilities.indexOf(Math.max(...pass.probabilities));
        steps.push({ ...pass, length: tokens.length, next, confidence: pass.probabilities[next] });
        tokens.push(next);
        if (next === end) break;
      }
      return {
        letters,
        steps,
        symbols: tokens.map((token) => vocabulary[token]),
        output: steps.map(({ next }) => next).filter((token) => token < separator).map((token) => vocabulary[token]).join(''),
      };
    },
  };
}
