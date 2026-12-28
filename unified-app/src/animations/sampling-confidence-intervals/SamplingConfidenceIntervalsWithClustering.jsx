import React from 'react';
import CoreSamplingConfidenceIntervals from './index.jsx';
import ClusteredSamplingLab from './ClusteredSamplingLab.jsx';
import CoverageAuditLab from './CoverageAuditLab.jsx';

export default function SamplingConfidenceIntervalsWithClustering() {
  return (
    <>
      <CoreSamplingConfidenceIntervals />
      <div className="nb-lesson mt-6">
        <ClusteredSamplingLab />
        <CoverageAuditLab />
      </div>
    </>
  );
}
