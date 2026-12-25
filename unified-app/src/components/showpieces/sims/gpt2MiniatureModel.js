import { createRandom } from '../../terrain/terrainModel.js';
import { sampleNext } from '../../../animations/gpt2-comprehensive/gpt2Model.js';
import { createTransformer } from './tinyTransformer.js';

/*
 * The showpiece's stand-in: the trained letter-sorting miniature (width
 * 32, 2 layers, 23,424 parameters), run autoregressively with the
 * lesson's own sampling code. It is not GPT-2 and holds none of GPT-2's
 * weights; what transfers is the mechanism — causal blocks, a
 * distribution over next tokens, temperature/top-p renormalisation, and
 * stopping at an end token. Differences from GPT-2 are stated in the
 * caption: ReLU MLP, separate Q/K/V without biases, untied head.
 */
// The asset is passed in so Node tests can load the JSON from disk while
// the browser sim imports it through the bundler.
export function generateMiniature(asset, { word, temperature = 0.7, topP = 0.9, seed = 7 }) {
  const forward = createTransformer(asset, { causal: true });
  const separator = asset.vocabulary.length - 2;
  const end = asset.vocabulary.length - 1;
  const cleanWord = (text) => [...String(text).toLowerCase()]
    .filter((letter) => {
      const index = asset.vocabulary.indexOf(letter);
      return index >= 0 && index < separator;
    })
    .slice(0, asset.maxLetters);
  const letters = cleanWord(word).length ? cleanWord(word) : cleanWord('learning');
  const tokens = [...letters.map((letter) => asset.vocabulary.indexOf(letter)), separator];
  const random = createRandom(seed);
  const steps = [];
  // One extra step beyond the letters lets the end token be sampled.
  for (let index = 0; index <= letters.length; index += 1) {
    const { logits, attention } = forward(tokens);
    const picked = sampleNext([...logits.at(-1)], { temperature, topP, random });
    steps.push({
      symbol: asset.vocabulary[picked.index],
      probability: picked.probability,
      keptMass: picked.keptMass,
      kept: picked.kept.map((entry) => ({
        symbol: asset.vocabulary[entry.index],
        probability: entry.probability,
        raw: entry.raw,
      })),
      attentionRowSum: attention[0][0].at(-1).reduce((sum, value) => sum + value, 0),
      done: picked.index === end,
    });
    tokens.push(picked.index);
    if (picked.index === end) break;
  }
  return {
    letters,
    steps,
    output: steps.filter((step) => !step.done).map((step) => step.symbol).join(''),
  };
}
