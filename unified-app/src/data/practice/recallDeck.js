// A card is identified by its question, so progress survives a new order of the cards.
export const cardId = ([question]) => question;

// New cards come first in their graded order, then the ones that were missed.
export function nextRecallCard(cards, recall = {}, skipId = null) {
  const open = cards.filter((card) => recall[cardId(card)] !== 'known');
  const others = open.filter((card) => cardId(card) !== skipId);
  const pool = others.length ? others : open;
  return pool.find((card) => recall[cardId(card)] === undefined) ?? pool[0] ?? null;
}
