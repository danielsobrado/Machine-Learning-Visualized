import React, { useState } from 'react';
import InlineMathText from '../common/InlineMathText';

export default function ChoiceQuestion({ question, onAnswer }) {
  const [picked, setPicked] = useState([]);
  const done = picked.some((index) => question.choices[index].correct);

  const pick = (index) => {
    setPicked((current) => [...current, index]);
    onAnswer({ correct: question.choices[index].correct, helped: false });
  };

  return (
    <>
      <ul className="ua-practice-choices">
        {question.choices.map(({ text, reason, correct }, index) => {
          const chosen = picked.includes(index);
          const tone = chosen ? (correct ? 'is-right' : 'is-wrong') : '';
          return (
            <li key={text}>
              <button type="button" className={tone} disabled={done || chosen} onClick={() => pick(index)}>
                <InlineMathText>{text}</InlineMathText>
              </button>
              {chosen && !correct && <p role="status">{reason}</p>}
            </li>
          );
        })}
      </ul>
      {done && (
        <p className="ua-practice-note is-right" role="status"><strong>Right.</strong> {question.why}</p>
      )}
    </>
  );
}
