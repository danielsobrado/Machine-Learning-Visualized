import React from 'react';
import ProbabilityDistributionsAnimation from './index.jsx';
import CountFamilyLab from './CountFamilyLab.jsx';
import DistributionAuditLab from './DistributionAuditLab.jsx';

export default function ProbabilityDistributionsWithCountFamilies() {
  return (
    <>
      <ProbabilityDistributionsAnimation />
      <div className="nb-lesson mt-6">
        <CountFamilyLab />
        <DistributionAuditLab />
      </div>
    </>
  );
}
