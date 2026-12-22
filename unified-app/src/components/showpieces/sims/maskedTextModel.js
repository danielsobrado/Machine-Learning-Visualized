import { createTransformer, softmax } from './tinyTransformer.js';

const thirdPerson = (verb) => `${verb}${/(sh|ch|s|x)$/.test(verb) ? 'es' : 's'}`;

// Checks the agreements the training sentences always kept.
export function isConsistent([first, adjective, noun, verb, preposition, article, placeAdjective, place], rules) {
  return rules.subjects.some((group) => {
    const many = group.plural ?? group.nouns.map((word) => `${word}s`);
    const single = rules.one[first]?.includes(adjective) && group.nouns.includes(noun) && group.verbs.map(thirdPerson).includes(verb);
    const several = rules.many.includes(first) && rules.adjectives.includes(adjective) && many.includes(noun) && group.verbs.includes(verb);
    return (single || several) && group.prepositions.includes(preposition) && article === 'the'
      && rules.places.includes(placeAdjective) && group.places.includes(place);
  });
}

export function createMaskedWriter(asset) {
  const { vocabulary, length } = asset;
  const forward = createTransformer(asset, { causal: false });
  const mask = vocabulary.length;
  const beliefs = (tokens) => forward(tokens).logits.map((row) => softmax([...row]));

  return {
    length,
    mask,
    // Every pass guesses all hidden words together, then keeps the guesses it is most sure of.
    write(passes, random) {
      let tokens = new Array(length).fill(mask);
      const frames = [];
      for (let pass = 0; pass < passes; pass += 1) {
        const probabilities = beliefs(tokens);
        const guesses = probabilities.map((row) => {
          let draw = random();
          const token = row.findIndex((chance) => {
            draw -= chance;
            return draw <= 0;
          });
          return token < 0 ? row.length - 1 : token;
        });
        const quota = Math.round((length * (pass + 1)) / passes) - Math.round((length * pass) / passes);
        const chosen = tokens
          .map((token, position) => ({ position, open: token === mask, chance: probabilities[position][guesses[position]] }))
          .filter(({ open }) => open)
          .sort((left, right) => right.chance - left.chance)
          .slice(0, quota)
          .map(({ position }) => position);
        frames.push({ tokens, probabilities, chosen });
        tokens = tokens.map((token, position) => (chosen.includes(position) ? guesses[position] : token));
      }
      return { frames, words: tokens.map((token) => vocabulary[token]), tokens };
    },
  };
}
