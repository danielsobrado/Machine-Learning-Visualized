import React from 'react';
import SequentialTestingPeekingAnimation from './index.jsx';
import FutilityStoppingLab from './FutilityStoppingLab.jsx';
import SequentialAuditLab from './SequentialAuditLab.jsx';

export default function SequentialTestingWithFutility() {
  return (
    <>
      <SequentialTestingPeekingAnimation />
      <FutilityStoppingLab />
      <SequentialAuditLab />
    </>
  );
}
