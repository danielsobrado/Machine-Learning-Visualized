import React, { useState } from 'react';
import { checkNumber } from '../../data/practice/practiceQuestions';

export default function NumberQuestion({ question, onAnswer, onRetry, solvedBefore }) {
  const [text, setText] = useState('');
  const [verdict, setVerdict] = useState(null);
  const [shownSteps, setShownSteps] = useState(0);
  const { steps, unit, digits, needsRounding } = question;
  const allShown = shownSteps === steps.length;
  const done = verdict?.correct === true;

  const submit = (event) => {
    event.preventDefault();
    if (done) return;
    const result = checkNumber(question, text);
    setVerdict(result);
    if (result.valid) onAnswer({ correct: result.correct, helped: allShown });
  };

  return (
    <>
      <form className="ua-practice-number" onSubmit={submit}>
        <label>
          <span>Your answer</span>
          <span className="ua-practice-field">
            <input
              type="text"
              inputMode="text"
              autoComplete="off"
              value={text}
              readOnly={done}
              onChange={(event) => {
                setText(event.target.value);
                setVerdict(null);
              }}
            />
            {unit && <b>{unit}</b>}
          </span>
        </label>
        <button type="submit" className="ua-practice-primary" disabled={done || !text.trim()}>Check</button>
        {needsRounding && <small>Round to {digits} decimal {digits === 1 ? 'place' : 'places'}.</small>}
      </form>

      <div aria-live="polite">
        {verdict && !verdict.valid && <p className="ua-practice-note">Type a number, such as 0.25 or −3.</p>}
        {verdict?.valid && !verdict.correct && (
          <p className="ua-practice-note is-wrong"><strong>Not yet.</strong> {verdict.reason}</p>
        )}
        {done && (
          <p className="ua-practice-note is-right">
            <strong>Right, {question.shownAnswer}{unit}.</strong>
            {allShown && !solvedBefore && ' You saw the whole solution, so try it once more with new numbers.'}
          </p>
        )}
      </div>

      {(shownSteps > 0 || done) && (
        <ol className="ua-practice-steps">
          {steps.slice(0, done ? steps.length : shownSteps).map((step) => <li key={step}>{step}</li>)}
        </ol>
      )}

      <div className="ua-practice-actions">
        {!done && !allShown && (
          <button type="button" onClick={() => setShownSteps((count) => count + 1)}>
            {shownSteps === 0 ? 'Show the first step' : 'Show the next step'}
          </button>
        )}
        {(done || allShown) && <button type="button" onClick={onRetry}>Try new numbers</button>}
      </div>
    </>
  );
}
