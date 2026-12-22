import React, { useState } from 'react';
import { cardId, nextRecallCard } from '../../data/practice/recallDeck';

export default function RecallDeck({ cards, recall = {}, onProgress }) {
  const [activeId, setActiveId] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const card = cards.find((item) => cardId(item) === activeId) ?? nextRecallCard(cards, recall);
  const knownCount = cards.filter((item) => recall[cardId(item)] === 'known').length;

  const reveal = () => {
    setActiveId(cardId(card));
    setRevealed(true);
  };
  const grade = (result) => {
    const id = cardId(card);
    const next = nextRecallCard(cards, { ...recall, [id]: result }, id);
    onProgress((current) => ({ ...current, recall: { ...current.recall, [id]: result } }));
    setActiveId(next && cardId(next));
    setRevealed(false);
  };
  const restart = () => {
    onProgress((current) => ({ ...current, recall: {} }));
    setActiveId(null);
  };

  return (
    <div className="ua-recall">
      <p className="ua-recall-count">You know {knownCount} of {cards.length} cards.</p>
      {card ? (
        <article className="ua-practice-card">
          <h3>{card[0]}</h3>
          {revealed && <p className="ua-practice-note is-right" role="status">{card[1]}</p>}
          <div className="ua-practice-actions">
            {revealed ? (
              <>
                <button type="button" className="ua-practice-primary" onClick={() => grade('known')}>I knew it</button>
                <button type="button" onClick={() => grade('missed')}>Ask me again</button>
              </>
            ) : (
              <button type="button" className="ua-practice-primary" onClick={reveal}>Show the answer</button>
            )}
          </div>
        </article>
      ) : (
        <article className="ua-practice-card">
          <h3>You know every card of this lesson.</h3>
          <div className="ua-practice-actions"><button type="button" onClick={restart}>Start again</button></div>
        </article>
      )}
    </div>
  );
}
