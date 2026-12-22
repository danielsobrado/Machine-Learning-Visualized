import { createRandom } from '../../terrain/terrainModel.js';

const squared = (from, to, i, j) => (from[i * 2] - to[j * 2]) ** 2 + (from[i * 2 + 1] - to[j * 2 + 1]) ** 2;

/*
 * Matches every start with one end. `nearest` keeps swapping partners while a swap shortens the
 * total squared distance, which approaches the optimal transport pairing.
 */
export function pairPoints(from, to, pairing, seed, sweeps) {
  const count = from.length / 2;
  const random = createRandom(seed);
  const partner = Array.from({ length: count }, (_, index) => index);
  for (let index = count - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [partner[index], partner[other]] = [partner[other], partner[index]];
  }
  if (pairing === 'nearest') {
    for (let sweep = 0, swaps = 1; sweep < sweeps && swaps > 0; sweep += 1) {
      swaps = 0;
      for (let a = 0; a < count; a += 1) {
        for (let b = a + 1; b < count; b += 1) {
          const now = squared(from, to, a, partner[a]) + squared(from, to, b, partner[b]);
          const swapped = squared(from, to, a, partner[b]) + squared(from, to, b, partner[a]);
          if (swapped < now - 1e-9) {
            [partner[a], partner[b]] = [partner[b], partner[a]];
            swaps += 1;
          }
        }
      }
    }
  }
  const pairs = new Float32Array(count * 4);
  for (let index = 0; index < count; index += 1) {
    pairs.set([from[index * 2], from[index * 2 + 1], to[partner[index] * 2], to[partner[index] * 2 + 1]], index * 4);
  }
  return pairs;
}

export function averageTravel(pairs) {
  let total = 0;
  for (let index = 0; index < pairs.length; index += 4) total += Math.hypot(pairs[index + 2] - pairs[index], pairs[index + 3] - pairs[index + 1]);
  return total / (pairs.length / 4);
}

// The velocity flow matching learns: the average direction of all pairs passing through this point now.
export function pairVelocity([x, y], moment, pairs, bandwidth) {
  const count = pairs.length / 4;
  const logits = Array.from({ length: count }, (_, index) => {
    const [ax, ay, bx, by] = pairs.subarray(index * 4, index * 4 + 4);
    return -((x - ax - moment * (bx - ax)) ** 2 + (y - ay - moment * (by - ay)) ** 2) / (2 * bandwidth ** 2);
  });
  const top = Math.max(...logits);
  let total = 0;
  const velocity = [0, 0];
  logits.forEach((logit, index) => {
    const weight = Math.exp(logit - top);
    total += weight;
    velocity[0] += weight * (pairs[index * 4 + 2] - pairs[index * 4]);
    velocity[1] += weight * (pairs[index * 4 + 3] - pairs[index * 4 + 1]);
  });
  return velocity.map((value) => value / total);
}
