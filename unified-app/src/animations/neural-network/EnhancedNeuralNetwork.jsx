import React from 'react';
import BeginnerPath from './BeginnerPath.jsx';
import LegacyNeuralNetwork from './index';
import ExpressivityLab from './ExpressivityLab';
import SymmetryWidthLab from './SymmetryWidthLab';

export default function EnhancedNeuralNetwork() {
  return (
    <>
      <BeginnerPath />
      <LegacyNeuralNetwork />
      <ExpressivityLab />
      <SymmetryWidthLab />
    </>
  );
}
