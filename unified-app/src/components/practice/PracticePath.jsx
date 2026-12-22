import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import InlineMathText from '../common/InlineMathText';
import { summarizePath, recordPathAnswer } from '../../data/practice/practiceProgress';
import { PATH_LENGTH, PATH_STAGES, isNumeric, pathQuestionId, presentQuestion } from '../../data/practice/practiceQuestions';
import ChoiceQuestion from './ChoiceQuestion';
import NumberQuestion from './NumberQuestion';

export default function PracticePath({ lessonId, path, lessonProgress, onProgress }) {
  const summary = summarizePath(lessonProgress);
  const [stage, setStage] = useState(summary.nextStage ?? 0);
  const [turn, setTurn] = useState(() => lessonProgress.practice?.[pathQuestionId(summary.nextStage ?? 0)]?.tries ?? 0);
  const question = useMemo(() => presentQuestion(path[stage], turn), [path, stage, turn]);
  const Question = isNumeric(path[stage]) ? NumberQuestion : ChoiceQuestion;
  const isLast = stage === PATH_LENGTH - 1;

  const open = (index) => {
    setStage(index);
    setTurn(lessonProgress.practice?.[pathQuestionId(index)]?.tries ?? 0);
  };

  return (
    <section className="ua-practice" aria-label="Question path">
      <header>
        <h2>Five steps, from idea to decision</h2>
        <p>
          {summary.complete
            ? `All five solved, ${summary.firstTryCount} at the first try. Run any step again with new numbers.`
            : 'Each step builds on the one before. Solve all five to finish the lesson.'}
        </p>
      </header>

      <ol className="ua-practice-path">
        {PATH_STAGES.map((name, index) => (
          <li key={name} className={summary.solved[index] ? 'is-solved' : ''}>
            <button type="button" aria-current={index === stage ? 'step' : undefined} onClick={() => open(index)}>
              <i aria-hidden="true">{summary.solved[index] ? '✓' : index + 1}</i>
              <span>{name}</span>
              {summary.solved[index] && <span className="ua-visually-hidden">, solved</span>}
            </button>
          </li>
        ))}
      </ol>

      <article className="ua-practice-card" aria-label={PATH_STAGES[stage]}>
        <h3><InlineMathText>{question.ask}</InlineMathText></h3>
        <Question
          key={`${stage}-${turn}`}
          question={question}
          solvedBefore={summary.solved[stage]}
          onAnswer={(answer) => onProgress((current) => recordPathAnswer(current, stage, answer))}
          onRetry={() => setTurn((value) => value + 1)}
        />
        {summary.solved[stage] && (
          <footer>
            {isLast
              ? <Link className="ua-practice-primary" to={`/animation/${lessonId}/code`}>Now build it in code</Link>
              : <button type="button" className="ua-practice-primary" onClick={() => open(stage + 1)}>Next: {PATH_STAGES[stage + 1].toLowerCase()}</button>}
          </footer>
        )}
      </article>
    </section>
  );
}
