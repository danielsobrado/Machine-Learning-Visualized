const CHOICE_PROMPT = /^(in [^?]*, )?which\b|\bwhich (claim|statement|option|answer|of these)\b/i;

// "Which of these" prompts only make sense with their options. All others work better from memory.
export const needsChoices = ({ prompt }) => CHOICE_PROMPT.test(prompt);

// Reworded copies share one explanation, so each idea is kept once. Generated filler is left out.
export function buildRecallDeck(assessment) {
  if (assessment.source !== 'curated') return [];
  const seen = new Set();
  return assessment.quiz.filter(({ explanation }) => {
    if (seen.has(explanation)) return false;
    seen.add(explanation);
    return true;
  });
}

// New cards come first in their graded order, then the ones that were missed.
export function nextRecallCard(cards, recall = {}, skipId = null) {
  const open = cards.filter(({ id }) => recall[id] !== 'known');
  const others = open.filter(({ id }) => id !== skipId);
  const pool = others.length ? others : open;
  return pool.find(({ id }) => recall[id] === undefined) ?? pool[0] ?? null;
}
