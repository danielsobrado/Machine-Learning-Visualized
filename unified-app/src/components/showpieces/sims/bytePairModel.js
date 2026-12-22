// Byte-pair encoding on the letters of a short text. Merges never cross a space.
export function learnMerges(text, maxMerges) {
  let words = text.split(/\s+/).filter(Boolean).map((word) => [...word]);
  const frames = [{ words, pair: null, count: 0 }];
  while (frames.length <= maxMerges) {
    const counts = new Map();
    words.forEach((word) => word.slice(1).forEach((token, index) => {
      const key = `${word[index]} ${token}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }));
    const [key, count] = [...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best), ['', 1]);
    if (count < 2) break;
    const [left, right] = key.split(' ');
    words = words.map((word) => {
      const merged = [];
      for (let index = 0; index < word.length; index += 1) {
        if (word[index] === left && word[index + 1] === right) {
          merged.push(left + right);
          index += 1;
        } else {
          merged.push(word[index]);
        }
      }
      return merged;
    });
    frames.push({ words, pair: [left, right], count });
  }
  return frames;
}
