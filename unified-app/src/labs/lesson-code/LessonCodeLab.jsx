import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { usePractice } from '../../components/practice/usePractice';
import { createCodingRamp } from '../build/codingRamp';
import CodeFixLab from '../code-fix/CodeFixLab';
import { getLessonCodeLabExercises } from './lessonCodeLabs.js';

export default function LessonCodeLab({ lessonId, toolbarAction = <Link to="/labs">All labs</Link> }) {
  const practice = usePractice(lessonId);
  const exercises = useMemo(
    () => (practice === undefined ? [] : createCodingRamp(lessonId, getLessonCodeLabExercises(lessonId), practice?.build)),
    [lessonId, practice],
  );

  if (exercises.length === 0) return null;

  return (
    <section className="ua-lesson-code-lab" id="code-lab" aria-label="Lesson code lab">
      <CodeFixLab
        key={lessonId}
        exercises={exercises}
        progressScopeId={lessonId}
        toolbarAction={toolbarAction}
      />
    </section>
  );
}
