import React, { useMemo, useState } from 'react';
import InlineMathText from '../common/InlineMathText';
import { ASSESSMENT_LEVELS } from '../../data/assessmentQuality';
import { needsChoices, nextRecallCard } from '../../data/practice/recallDeck';

export default function RecallDeck({ deck, recall = {}, onProgress }) {
  const levels = useMemo(() => ASSESSMENT_LEVELS.filter((level) => deck.some((card) => card.level === level)), [deck]);
  const [level, setLevel] = useState(() => (
    levels.find((name) => deck.some((card) => card.level === name && recall[card.id] !== 'known')) ?? levels[0]
  ));
  const cards = useMemo(() => deck.filter((card) => card.level === level), [deck, level]);
  const [cardId, setCardId] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const card = cards.find(({ id }) => id === cardId) ?? nextRecallCard(cards, recall);
  const known = (name) => deck.filter((item) => item.level === name && recall[item.id] === 'known').length;

  const show = (name) => {
    setLevel(name);
    setCardId(null);
    setRevealed(false);
  };
  const grade = (result) => {
    const next = { ...recall, [card.id]: result };
    onProgress((current) => ({ ...current, recall: { ...current.recall, [card.id]: result } }));
    setCardId(nextRecallCard(cards, next, card.id)?.id ?? null);
    setRevealed(false);
  };
  const restart = () => {
    onProgress((current) => ({
      ...current, recall: Object.fromEntries(Object.entries(current.recall ?? {}).filter(([id]) => !cards.some((item) => item.id === id))),
    }));
    setCardId(null);
  };

  return (
    <div className="ua-recall">
      <div className="ua-recall-levels" role="group" aria-label="Level">
        {levels.map((name) => (
          <button type="button" key={name} aria-pressed={name === level} onClick={() => show(name)}>
            {name} <small>{known(name)}/{deck.filter((item) => item.level === name).length}</small>
          </button>
        ))}
      </div>

      {card ? (
        <article className="ua-practice-card ua-recall-card">
          <h3><InlineMathText>{card.prompt}</InlineMathText></h3>
          {needsChoices(card) && (
            <ul className="ua-recall-options">
              {card.choices.map((choice, index) => (
                <li key={choice} className={revealed && index === card.answerIndex ? 'is-right' : ''}><InlineMathText>{choice}</InlineMathText></li>
              ))}
            </ul>
          )}
          {revealed ? (
            <>
              <div className="ua-practice-note is-right" role="status">
                <p><strong><InlineMathText>{card.choices[card.answerIndex]}</InlineMathText></strong></p>
                <p><InlineMathText>{card.explanation}</InlineMathText></p>
              </div>
              <div className="ua-practice-actions">
                <button type="button" className="ua-practice-primary" onClick={() => grade('known')}>I knew it</button>
                <button type="button" onClick={() => grade('missed')}>Ask me again</button>
              </div>
            </>
          ) : (
            <div className="ua-practice-actions">
              <button type="button" className="ua-practice-primary" onClick={() => {
                setCardId(card.id);
                setRevealed(true);
              }}
              >
                Show the answer
              </button>
            </div>
          )}
        </article>
      ) : (
        <article className="ua-practice-card">
          <h3>You know every card at this level.</h3>
          <div className="ua-practice-actions"><button type="button" onClick={restart}>Start this level again</button></div>
        </article>
      )}
    </div>
  );
}
