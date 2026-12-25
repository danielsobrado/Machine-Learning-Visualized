// Pairing and kernel velocity live in the lesson model so the showpiece and
// the lesson body cannot drift; this shim keeps older imports working.
export {
  averageTravel,
  pairPoints,
  pairPointsDetailed,
  pairVelocity,
} from '../../../animations/flow-matching/flowMatchingModel.js';
