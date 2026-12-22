import { createRandom } from '../../terrain/terrainModel.js';

// Splits `total` items into `parts` non-empty runs at random places.
function split(total, parts, random) {
  const cuts = Array.from({ length: total - 1 }, (_, index) => index + 1);
  for (let index = cuts.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [cuts[index], cuts[other]] = [cuts[other], cuts[index]];
  }
  const edges = [0, ...cuts.slice(0, parts - 1).sort((a, b) => a - b), total];
  return edges.slice(1).map((edge, index) => edge - edges[index]);
}

/*
 * T5 span corruption: hides `rate` of the words in runs that average `span` words.
 * Returns the encoder input and decoder target as lists of { word } or { sentinel } items.
 */
export function corruptSpans(words, { rate, span, seed }) {
  const random = createRandom(seed);
  const hidden = Math.min(words.length - 1, Math.max(1, Math.round(words.length * rate)));
  const runs = Math.min(words.length - hidden, Math.max(1, Math.round(hidden / span)));
  const hiddenRuns = split(hidden, runs, random);
  const keptRuns = split(words.length - hidden, runs, random);
  const input = [];
  const target = [];
  let cursor = 0;
  hiddenRuns.forEach((length, run) => {
    for (let k = 0; k < keptRuns[run]; k += 1) input.push({ word: cursor + k });
    cursor += keptRuns[run];
    input.push({ sentinel: run });
    target.push({ sentinel: run });
    for (let k = 0; k < length; k += 1) target.push({ word: cursor + k });
    cursor += length;
  });
  target.push({ sentinel: runs });
  return { input, target, hidden, runs };
}
