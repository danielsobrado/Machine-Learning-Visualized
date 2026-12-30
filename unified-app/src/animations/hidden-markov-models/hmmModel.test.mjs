import assert from 'node:assert/strict';
import test from 'node:test';
import {
  baumWelch, baumWelchExperiment, bruteForce, buildHmmLab, decode,
  durationExperiment, evaluate, forwardBackward, identifiabilityExperiment,
  naiveForward, pathLogProbability, permuteParams, simulate, trueParams,
  underflowExperiment, viterbi,
} from './hmmModel.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) < tol;

test('forward-backward and Viterbi match brute-force enumeration exactly', () => {
  const params = trueParams();
  const { observations } = simulate({ seed: 3, length: 8, params });
  const fb = forwardBackward(observations, params);
  const bf = bruteForce(observations, params);
  const vit = viterbi(observations, params);
  assert.ok(close(fb.logLikelihood, bf.logLikelihood, 1e-9),
    `${fb.logLikelihood} vs ${bf.logLikelihood}`);
  for (let t = 0; t < 8; t += 1) {
    assert.ok(close(fb.gamma[t].reduce((s, v) => s + v, 0), 1, 1e-12));
    assert.ok(close(fb.filtered[t].reduce((s, v) => s + v, 0), 1, 1e-12));
    for (let i = 0; i < 3; i += 1) {
      assert.ok(close(fb.gamma[t][i], bf.gamma[t][i], 1e-9));
    }
  }
  assert.deepEqual(vit.path, bf.bestPath);
  assert.ok(close(vit.logProbability, bf.bestLogProbability, 1e-9));
  // Viterbi score beats every other path, including the planted one.
  const { states } = simulate({ seed: 3, length: 8, params });
  assert.ok(vit.logProbability >= pathLogProbability(states, observations, params) - 1e-12);
  // Pairwise smoothed counts marginalise to gamma.
  for (let t = 0; t < 7; t += 1) {
    for (let i = 0; i < 3; i += 1) {
      const rowSum = fb.xi[t][i].reduce((s, v) => s + v, 0);
      assert.ok(close(rowSum, fb.gamma[t][i], 1e-9), `xi row ${t} ${i}`);
    }
  }
});

test('at shipped defaults smoothing beats filtering and Viterbi, and disagrees with marginal argmax', () => {
  const metrics = evaluate({ reps: 200, seed: 7 });
  assert.ok(metrics.filterAccuracy > 0.56 && metrics.filterAccuracy < 0.62,
    `filter ${metrics.filterAccuracy}`);
  assert.ok(metrics.smoothAccuracy > metrics.filterAccuracy + 0.03,
    `smooth ${metrics.smoothAccuracy}`);
  assert.ok(metrics.smoothAccuracy > metrics.viterbiAccuracy + 0.02,
    `viterbi ${metrics.viterbiAccuracy}`);
  assert.ok(metrics.viterbiAccuracy > metrics.filterAccuracy);
  // The best joint path is not the per-step best marginal: they differ at
  // about a fifth of positions at the defaults.
  assert.ok(metrics.disagreementRate > 0.15 && metrics.disagreementRate < 0.27,
    `disagreement ${metrics.disagreementRate}`);
  const chart = decode({ seed: 7 });
  assert.ok(chart.smoothAccuracy >= chart.viterbiAccuracy);
  assert.ok(chart.disagreement > 0);
});

test('emission separation and stickiness move accuracy the measured way', () => {
  const weak = evaluate({ reps: 200, seed: 7, emissionMatch: 0.4 });
  const strong = evaluate({ reps: 200, seed: 7, emissionMatch: 0.9 });
  assert.ok(weak.smoothAccuracy < 0.5, `weak ${weak.smoothAccuracy}`);
  assert.ok(strong.smoothAccuracy > 0.9, `strong ${strong.smoothAccuracy}`);
  assert.ok(weak.disagreementRate > strong.disagreementRate + 0.3);
  const sticky = evaluate({ reps: 200, seed: 7, selfTransition: 0.97 });
  const base = evaluate({ reps: 200, seed: 7 });
  assert.ok(sticky.smoothAccuracy > base.smoothAccuracy + 0.15);
  assert.ok(sticky.switchRate < base.switchRate / 3);
});

test('identical emission rows: posterior stays at stationary, likelihood is symbol counts only', () => {
  const ident = identifiabilityExperiment({ seed: 7 });
  assert.ok(ident.maxDeviation < 1e-12, `deviation ${ident.maxDeviation}`);
  assert.ok(close(ident.logLikelihood, ident.countLogLikelihood, 1e-9));
  assert.ok(close(ident.otherLogLikelihood, ident.otherCountLogLikelihood, 1e-9));
});

test('naive forward underflows to exactly zero; scaled stays finite', () => {
  const under = underflowExperiment({ seed: 7 });
  assert.equal(under.naiveFinalSum, 0);
  assert.ok(under.firstDenormalStep > 500 && under.firstDenormalStep < 800,
    `denormal ${under.firstDenormalStep}`);
  assert.ok(under.firstZeroStep > under.firstDenormalStep
    && under.firstZeroStep < 900, `zero ${under.firstZeroStep}`);
  assert.ok(Number.isFinite(under.scaledLogLikelihood));
  assert.ok(close(under.logLikelihoodPerStep, -1.077, 0.01));
  // Short sequences: naive and scaled agree before underflow bites.
  const params = trueParams();
  const { observations } = simulate({ seed: 7, length: 50, params });
  const naive = naiveForward(observations, params);
  const scaled = forwardBackward(observations, params);
  assert.ok(close(Math.log(naive.finalSum), scaled.logLikelihood, 1e-6));
});

test('Baum-Welch log-likelihood is monotone and labels are arbitrary', () => {
  const bw = baumWelchExperiment({ seed: 7 });
  for (const fit of [bw.good, bw.permuted, bw.symmetric, bw.antiSticky]) {
    const h = fit.logLikelihoodHistory;
    for (let i = 1; i < h.length; i += 1) {
      assert.ok(h[i] >= h[i - 1] - 1e-9, `history step ${i}`);
    }
  }
  // Permuted init converges to the permuted model: identical likelihood,
  // raw accuracy collapses, aligned accuracy is unchanged.
  assert.ok(close(bw.good.logLikelihood, bw.permuted.logLikelihood, 1e-6),
    `${bw.good.logLikelihood} vs ${bw.permuted.logLikelihood}`);
  assert.ok(bw.permuted.rawAccuracy < 0.25, `raw ${bw.permuted.rawAccuracy}`);
  assert.ok(close(bw.good.alignedAccuracy, bw.permuted.alignedAccuracy, 1e-9));
  // Fitted likelihood beats the planted parameters on the same data:
  // Baum-Welch maximises likelihood, not closeness to truth.
  assert.ok(bw.good.logLikelihood > bw.trueLogLikelihood + 5);
  assert.ok(bw.good.fittedSelfTransition > 0.85,
    `fitted a ${bw.good.fittedSelfTransition}`);
  // Symmetric init never breaks symmetry and strands far below.
  assert.ok(bw.symmetric.logLikelihood < bw.good.logLikelihood - 25,
    `symmetric ${bw.symmetric.logLikelihood}`);
  assert.ok(close(bw.symmetric.fittedSelfTransition, 1 / 3, 1e-6));
  assert.ok(close(bw.symmetric.fittedEmissionMatch, 1 / 3, 1e-6));
  // Anti-sticky init reaches a near-equal basin given iterations.
  assert.ok(bw.antiSticky.logLikelihood > bw.good.logLikelihood - 3);
  // Random restarts are priced: spread is wide, few reach the best basin.
  assert.ok(bw.bestRestartLogLikelihood - bw.worstRestartLogLikelihood > 15);
  assert.ok(bw.reachedBest <= 3, `reached ${bw.reachedBest}`);
  assert.ok(bw.bestRestartLogLikelihood <= bw.good.logLikelihood + 0.5);
});

test('permuting parameters leaves likelihood unchanged for any sequence', () => {
  const params = trueParams({ emissionMatch: 0.7, selfTransition: 0.8 });
  const { observations } = simulate({ seed: 11, length: 40, params });
  const a = forwardBackward(observations, params).logLikelihood;
  const b = forwardBackward(observations, permuteParams(params, [2, 0, 1])).logLikelihood;
  assert.ok(close(a, b, 1e-9));
  const fit = baumWelch(observations, params, { iterations: 5 });
  assert.ok(fit.logLikelihood >= a - 1e-9);
});

test('geometric dwell cannot fit planted minimum dwell', () => {
  const dur = durationExperiment({ seed: 7 });
  assert.equal(dur.plantedBelowMin, 0);
  assert.ok(dur.meanDwell > 6.5 && dur.meanDwell < 8.5, `mean ${dur.meanDwell}`);
  // Mean-matched geometric still puts about 43% of dwells below the
  // planted minimum of 5, with its mode at dwell 1 where truth has none.
  assert.ok(dur.geometricBelowMin > 0.38 && dur.geometricBelowMin < 0.48,
    `below ${dur.geometricBelowMin}`);
  assert.ok(dur.geometricModeMass > 0.1);
  assert.ok(dur.totalVariation > 0.45, `tv ${dur.totalVariation}`);
  // Baum-Welch fitted on semi-Markov data inherits the shape mismatch.
  assert.ok(dur.fittedBelowMin > 0.6, `fitted below ${dur.fittedBelowMin}`);
});

test('buildHmmLab assembles the shipped defaults coherently', () => {
  const lab = buildHmmLab();
  assert.equal(lab.decoded.states.length, 60);
  assert.ok(lab.metrics.smoothAccuracy > lab.metrics.filterAccuracy);
  assert.ok(lab.identifiability.maxDeviation < 1e-12);
  assert.equal(lab.underflow.naiveFinalSum, 0);
  assert.ok(lab.baumWelch.good.logLikelihood > lab.baumWelch.symmetric.logLikelihood);
});
