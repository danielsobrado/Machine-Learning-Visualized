import React from 'react';
import PowerSampleSizeAnimation from './index.jsx';
import MultiplicityPlanningLab from './MultiplicityPlanningLab.jsx';
import PowerAuditLab from './PowerAuditLab.jsx';

export default function PowerSampleSizeWithMultiplicity() {
  return (
    <>
      <PowerSampleSizeAnimation />
      <div className="nb-lesson">
        <MultiplicityPlanningLab />
        <PowerAuditLab />
      </div>
    </>
  );
}
