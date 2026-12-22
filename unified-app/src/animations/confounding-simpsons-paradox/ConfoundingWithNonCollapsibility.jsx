import React from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import ConfoundingSimpsonsParadoxAnimation from './index.jsx';
import NonCollapsibilityLab from './NonCollapsibilityLab.jsx';

export default function ConfoundingWithNonCollapsibility() {
  return (
    <>
      <ConfoundingSimpsonsParadoxAnimation />
      <div className="nb-lesson mt-6">
        <NonCollapsibilityLab />
        <AssessmentPanel lessonId="confounding-simpsons-paradox" title="Confounding and Simpson's paradox check" />
      </div>
    </>
  );
}
