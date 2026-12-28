import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { buildGloveAudit } from './gloveAuditModel.js';

export default function GloveAuditLab() {
  const [alpha, setAlpha] = useState(0.75);
  const [xMax, setXMax] = useState(100);
  const [windowSize, setWindowSize] = useState(10);
  const [scale, setScale] = useState(2);
  const [showAnswer, setShowAnswer] = useState(false);
  const a = useMemo(
    () => buildGloveAudit({ alpha, xMax, window: windowSize, corpusScale: scale }),
    [alpha, xMax, windowSize, scale],
  );
  const w = Object.fromEntries(a.weights.map((r) => [r.count, r.weight]));
  return (
    <Plate label="GloVe audit" title="Log counts, with the weighting priced"
      note="Exact numbers: the lesson's own f(x), the paper's ice/steam ratio table, 1/distance window counting, bias absorption under corpus scaling, and the PMI identity shared with SGNS. Neighbours: word2vec, embeddings, fasttext, bag-of-words.">
      <div className="grid gap-4 md:grid-cols-4">
        <Slider label="α (weighting power)" value={alpha} min={0.25} max={1.5} step={0.05} format={(v) => v.toFixed(2)} help="Paper default 0.75." onChange={setAlpha} />
        <Slider label="x_max" value={xMax} min={10} max={1000} step={10} format={(v) => `${v.toFixed(0)}`} help="Count where f(x) reaches 1. Paper default 100." onChange={setXMax} />
        <Slider label="Window" value={windowSize} min={2} max={15} step={1} format={(v) => `${v.toFixed(0)}`} help="Words each side, weighted 1/distance." onChange={setWindowSize} />
        <Slider label="Corpus copies" value={scale} min={1} max={100} step={1} format={(v) => `${v.toFixed(0)}×`} help="Duplicate the corpus this many times." onChange={setScale} />
      </div>
      <Readouts columns={4} items={[
        { label: 'f(x) is a trust budget', value: `f(1)=${w[1].toFixed(3)} · f(10)=${w[10].toFixed(3)} · f(100)=${w[100].toFixed(3)} · f(10k)=${w[10000].toFixed(3)}`, detail: `At the paper defaults a pair seen once carries weight 0.032 against 1 for a pair seen 100+ times: with the same residual it contributes 32× less loss and gradient. Raising α to 1 cuts f(1) to 0.010 (rare pairs trusted 3× less again); raising x_max to 1000 drops f(100) from 1 to 0.18. α and x_max are not cosmetic — they set whose residuals the vectors must fit` },
        { label: 'Zero counts get no vote', value: 'X=0 → excluded, not pushed apart', detail: 'The objective sums over nonzero entries only, because log 0 is undefined and f(0)=0. A pair that never co-occurs receives no direct gradient pulling its vectors apart — unlike SGNS negative sampling, which explicitly trains random pairs down. Whatever separation GloVe shows for unseen pairs is a side effect of other pairs. Most of the V×V table is zeros, so most pairs are in this unconstrained class' },
        { label: 'The ratio identity needs the biases', value: `(w_ice−w_steam)·w̃_solid = log ${a.ratio.value.toFixed(1)} = ${a.ratio.log.toFixed(2)}`, detail: 'From the paper table P(solid|ice)=1.9×10⁻⁴, P(solid|steam)=2.2×10⁻⁵ (ratio 8.6 from the rounded values, 8.9 unrounded). Subtracting two exact-fit equations gives the log ratio only if the bias difference absorbs log(X_ice/X_steam), i.e. biases track log row-sums. The identity is a statement about vector differences dotted with a context vector, not about cosines of the final summed vectors' },
        { label: 'Distance weighting, not window counting', value: `window ${windowSize}: weighted ${a.distance.weightedTotal.toFixed(2)} vs unweighted ${a.distance.unweightedTotal}`, detail: `The original counting increments X_ij by 1/distance, so a neighbour ${windowSize} words away adds ${a.distance.farWeight.toFixed(2)}, not 1. A centre word collects 2·H_${windowSize} = ${a.distance.weightedTotal.toFixed(2)} weighted counts from a full window, not ${a.distance.unweightedTotal}. Counting every in-window pair as +1 (as this lesson's panel originally did) silently upweights far, topical neighbours relative to adjacent ones` },
      ]} />
      <Readouts columns={4} items={[
        { label: 'Biases absorb corpus size', value: `${scale}× corpus → target +${a.bias.targetShift.toFixed(2)}, dots unchanged`, detail: `Duplicating the corpus multiplies every count by ${scale}, adding log ${scale} = ${a.bias.targetShift.toFixed(2)} to every target. Splitting that between b_i and b̃_j (+${a.bias.perBias.toFixed(2)} each) fits it exactly with identical dot products. So vector geometry is blind to corpus scale, and a frequent word's large bias is mostly log-frequency bookkeeping, not meaning. Biases are also unidentified up to b_i+t, b̃_j−t` },
        { label: 'Same shifted PMI as SGNS', value: `PMI ${a.pmiExample.pmi.toFixed(2)} → GloVe dot ${a.pmiExample.gloveDot.toFixed(2)} · SGNS k=5 dot ${a.pmiExample.sgnsDotK5.toFixed(2)}`, detail: 'For #(i,j)=100, #i=1000, #j=2000 in 100k pairs, PMI = log 5 = 1.61. With biases at log marginals the GloVe dot is log X_ij − log X_i − log X_j = PMI − log N = −9.90; SGNS targets PMI − log k. Both factorise shifted PMI — the shift differs (corpus size vs negative count) and GloVe hides it in the biases, which is why raw GloVe dots are large-negative while cosines still work' },
        { label: 'Why W + W̃', value: 'averaging halves noise variance', detail: 'A symmetric window makes X symmetric, so W and W̃ are two estimates of the same vectors from transposed data. If each carries independent noise of variance s² per coordinate, their average has s²/2. The published sum W+W̃ is exactly twice that average, so every cosine is unchanged — the gain is variance reduction, not extra information. Using W alone throws half the estimate away' },
        { label: 'What the weighting cannot fix', value: 'one row per spelling, again', detail: 'GloVe inherits the static-embedding walls from the word2vec audit: polysemy is averaged into one vector, OOV words have no row, and the matrix must be rebuilt when the corpus changes — there is no streaming update, because every count and both biases are global. The weighted least squares is also non-convex in (W, W̃) jointly, so different seeds land in different rotations; only relative geometry is comparable across runs' },
      ]} />
      <Formula lines={[
        'J = Σ_{X_ij>0} f(X_ij) (w_i·w̃_j + b_i + b̃_j − log X_ij)²,  f(x) = min(1, (x/x_max)^α)',
        'counts increment by 1/distance inside a symmetric window; X symmetric ⇒ W, W̃ interchangeable, final vector W + W̃',
        '(w_i − w_j)·w̃_k = log(P(k|i)/P(k|j)) when biases absorb log row-sums; dot ≈ PMI − log N vs SGNS PMI − log k',
        'zero counts are excluded, never pushed apart; corpus scale is absorbed by the biases',
      ]} />
      <Note tone="accent" label="Check" title="You duplicate your corpus 10 times and retrain GloVe from the same seed. What happens to the learned dot products?">
        <p>{showAnswer
          ? 'Nothing, ideally: every count grows 10×, every target log X_ij grows by log 10 ≈ 2.30, and the two biases absorb it (+1.15 each). The geometry is unchanged — corpus size lives in the biases, not the vectors. In practice f(x) also shifts, since counts cross x_max sooner, so the weighting of rare pairs changes slightly.'
          : 'Use the corpus-copies readout: what exactly grows when counts grow, and which parameters can absorb it?'}</p>
        <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
      </Note>
    </Plate>
  );
}
