import { gloveWeight } from './gloveModel.js';

// Exact audit quantities for GloVe (Pennington, Socher & Manning, 2014).
// No simulation: closed forms on fixed count examples, reusing the lesson's
// own weighting function so plate and objective panel cannot drift.
export function buildGloveAudit({ alpha = 0.75, xMax = 100, window = 10, corpusScale = 2 } = {}) {
  const counts = [1, 10, 100, 10000];
  const weights = counts.map((count) => ({ count, weight: gloveWeight(count, { alpha, xMax }) }));

  // Ratio identity on the paper's ice/steam table (rounded published values):
  // exact fit + biases absorbing log row-sums gives
  // (w_ice - w_steam) . w~_solid = log(P(solid|ice)/P(solid|steam)).
  const ratio = { pIce: 1.9e-4, pSteam: 2.2e-5 };
  ratio.value = ratio.pIce / ratio.pSteam;
  ratio.log = Math.log(ratio.value);

  // Symmetric window with the original 1/distance decrement: a centre word
  // collects sum_d 2/d weighted counts, not 2*window unweighted ones.
  let harmonic = 0;
  for (let d = 1; d <= window; d += 1) harmonic += 1 / d;
  const distance = {
    window,
    weightedTotal: 2 * harmonic,
    unweightedTotal: 2 * window,
    farWeight: 1 / window,
  };

  // Duplicating the corpus s times adds log(s) to every target log X_ij;
  // splitting it between the two biases leaves every dot product unchanged.
  const bias = { scale: corpusScale, targetShift: Math.log(corpusScale), perBias: Math.log(corpusScale) / 2 };

  // With biases at log marginals, dot = log X_ij - log X_i - log X_j
  // = PMI - log N. SGNS (word2vec lesson) targets PMI - log k instead.
  const pmiExample = { joint: 100, rowI: 1000, rowJ: 2000, total: 100000 };
  pmiExample.pmi = Math.log((pmiExample.joint * pmiExample.total) / (pmiExample.rowI * pmiExample.rowJ));
  pmiExample.gloveDot = Math.log(pmiExample.joint) - Math.log(pmiExample.rowI) - Math.log(pmiExample.rowJ);
  pmiExample.sgnsDotK5 = pmiExample.pmi - Math.log(5);

  // W and W~ estimate the same vectors (X is symmetric). If each carries
  // independent noise of variance s^2 per coordinate, the average W+W~ over 2
  // has noise variance s^2/2; the sum used in practice is 2x that average,
  // so cosines are identical.
  const sumVectors = { noiseVarianceRatio: 0.5, cosineScaleInvariant: true };

  return { weights, ratio, distance, bias, pmiExample, sumVectors };
}
