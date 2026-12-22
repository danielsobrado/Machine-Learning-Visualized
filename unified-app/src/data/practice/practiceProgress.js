import { PATH_LENGTH, pathQuestionId } from './practiceQuestions.js';

const isSolved = (lessonProgress, stage) => lessonProgress?.practice?.[pathQuestionId(stage)]?.solved === true;

export function summarizePath(lessonProgress) {
  const solved = Array.from({ length: PATH_LENGTH }, (_, stage) => isSolved(lessonProgress, stage));
  const next = solved.indexOf(false);
  return {
    solved,
    solvedCount: solved.filter(Boolean).length,
    nextStage: next === -1 ? null : next,
    firstTryCount: solved.filter((done, stage) => done && lessonProgress.practice[pathQuestionId(stage)].firstTry).length,
    complete: next === -1,
  };
}

export function recordPathAnswer(lessonProgress, stage, { correct, helped }) {
  const id = pathQuestionId(stage);
  const entry = lessonProgress.practice?.[id] ?? { tries: 0 };
  const counts = correct && !helped;
  return {
    ...lessonProgress,
    practice: {
      ...lessonProgress.practice,
      [id]: {
        ...entry,
        tries: entry.tries + 1,
        solved: entry.solved === true || counts,
        firstTry: entry.solved === true ? entry.firstTry : counts && entry.tries === 0,
      },
    },
  };
}
