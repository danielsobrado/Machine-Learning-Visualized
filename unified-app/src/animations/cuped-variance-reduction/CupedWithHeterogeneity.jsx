import React from 'react';
import CupedVarianceReductionAnimation from './index.jsx';
import HeterogeneityLab from './HeterogeneityLab.jsx';
import CupedAuditLab from './CupedAuditLab.jsx';

export default function CupedWithHeterogeneity() {
  return (
    <>
      <CupedVarianceReductionAnimation />
      <div className="nb-lesson mt-6">
        <HeterogeneityLab />
      </div>
      <div className="nb-lesson mt-6">
        <CupedAuditLab />
      </div>
    </>
  );
}
