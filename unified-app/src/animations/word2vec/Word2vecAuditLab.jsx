import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { buildWord2vecAudit } from './word2vecAuditModel.js';

export default function Word2vecAuditLab() {
  const [k, setK] = useState(5);
  const [windowSize, setWindowSize] = useState(5);
  const [freqPercent, setFreqPercent] = useState(1);
  const [showAnswer, setShowAnswer] = useState(false);
  const a = useMemo(() => buildWord2vecAudit({ k, window: windowSize, freqPercent }), [k, windowSize, freqPercent]);
  const the = a.noise[0]; const quokka = a.noise.at(-1);
  return (
    <Plate label="Word2vec audit" title="Shifted PMI, with the shifts priced"
      note="Exact numbers: Levy–Goldberg SGNS optimum on a fixed count example, the lesson's own noise counts, Mikolov subsampling and dynamic window, the panel's hand-placed analogy vectors. Neighbours: embeddings, bag-of-words, glove, fasttext, tokenization.">
      <div className="grid gap-4 md:grid-cols-3">
        <Slider label="Negative samples k" value={k} min={1} max={25} step={1} format={(v) => `${v.toFixed(0)}`} help="Noise pairs per observed pair." onChange={setK} />
        <Slider label="Window c" value={windowSize} min={2} max={10} step={1} format={(v) => `${v.toFixed(0)}`} help="Max distance each side; actual radius is random." onChange={setWindowSize} />
        <Slider label="Word frequency" value={freqPercent} min={0.01} max={5} step={0.01} format={(v) => `${v.toFixed(2)}%`} help="Share of corpus, for subsampling at t = 10⁻⁵." onChange={setFreqPercent} />
      </div>
      <Readouts columns={4} items={[
        { label: 'SGNS optimum is shifted PMI', value: `PMI ${a.sgns.pmi.toFixed(2)} → dot ${a.sgns.optimum.toFixed(2)} at k=${k}`, detail: 'For the count example #(w,c)=100, #w=1000, #c=2000 in 100k pairs, PMI = log 5 = 1.61. With unlimited dimensions and exact optimisation the dot product converges to PMI − log k: at k=5 that is exactly 0, at k=25 it is −1.61. k is not just a speed knob — it moves every target score down by log k, which is why more negatives systematically shrink similarity calibration' },
        { label: 'The 3/4 power shifts the optimum too', value: `the +${the.shift.toFixed(2)} · quokka ${quokka.shift.toFixed(2)}`, detail: `PMI − log k assumes negatives drawn from the unigram distribution. Drawing from count^0.75 instead adds log(P(c)/P_noise(c)) to the optimum: frequent contexts like "the" (P ${(the.p*100).toFixed(1)}% vs noise ${(the.pn*100).toFixed(1)}%) get a small boost, rare ones like "quokka" are pushed down by 1.63. The exponent compresses a 1000:1 frequency ratio to 178:1 in sampling odds` },
        { label: 'Subsampling deletes the frequent', value: `keep ${(a.keep*100).toFixed(1)}% at ${freqPercent.toFixed(2)}% frequency`, detail: 'Mikolov keep-probability (√(f/t)+1)·t/f at t=10⁻⁵: a word at 1% of the corpus ("the"-like) survives only 3.3% of occurrences, at 0.1% it keeps 11%, at 0.01% 42%, at t itself 100%. This is separate from negative sampling: it changes which observed pairs exist at all, and it speeds training while making frequent words train mostly through the pairs that survive' },
        { label: 'Dynamic window is a distance weighting', value: `weights ${a.dyn.weights.map(w=>w.toFixed(1)).join(', ')} · ${a.dyn.expectedPairs} pairs/centre`, detail: `The radius R is drawn uniform on 1..c each centre, so a pair at distance d is trained with probability (c−d+1)/c — a triangular weighting favouring near neighbours, never stated as one. Expected pairs per centre is c+1 = ${a.dyn.expectedPairs}, not 2c = ${2*windowSize}: half the nominal window work never happens` },
      ]} />
      <Readouts columns={4} items={[
        { label: 'The analogy demo is exact by construction', value: `king−man+woman = (${a.analogy.v[0].toFixed(2)}, ${a.analogy.v[1].toFixed(2)}) = queen`, detail: `The panel's hand-placed vectors satisfy the analogy to the last decimal, and princess scores cos ${a.analogy.cosPrincess.toFixed(3)} against the result, effectively tying queen — the demo cannot distinguish them. Real embeddings only approximate this: analogy accuracy is an evaluation with the query words excluded (king itself scores cos ${a.analogy.cosKing.toFixed(2)} here), and including them inflates reported accuracy` },
        { label: 'One vector, two senses', value: `cos ${a.poly.cosToEachSense.toFixed(2)} to each sense`, detail: 'Averaging two orthogonal unit sense vectors ("bank" river/money) gives a vector of norm 0.71 pointing between them, cosine 0.71 to each — nearest neighbours of the average are often words related to neither sense cleanly. No dimension count fixes this: one row per spelling is the model. OOV is the same wall: a word below min_count has no row at all, unlike fastText subwords.' },
        { label: 'Input + output vectors', value: `${(a.cost.paramsBoth/1e6).toFixed(0)}M params at V=1M, d=300`, detail: 'Every word gets two vectors — centre (input) and context (output) — so the table is 2Vd, 600M numbers here. Keeping only input, or input+output summed, are different models with different neighbours; the choice is usually unreported. The dot product in the optimum above is centre·context, not input·input, which is what cosine similarity later compares' },
        { label: 'Cost per pair', value: `SGNS ${a.cost.sgnsScores} scores · HS depth ${a.cost.hierarchicalDepth} · softmax 1,000,000`, detail: 'Full softmax scores the whole vocabulary per pair. Hierarchical softmax walks a Huffman tree: about log2(V) ≈ 20 node decisions, frequent words shallower — but it optimises a different objective (a proper distribution), while SGNS with k negatives scores k+1 pairs and optimises shifted PMI. They are not interchangeable approximations of one another' },
      ]} />
      <Formula lines={[
        'SGNS optimum: v_w · u_c = PMI(w,c) − log k (+ log(P(c)/P_noise(c)) when noise ≠ unigram)',
        'noise ∝ count^0.75: a 1000:1 frequency ratio becomes 178:1 sampling odds',
        'subsample keep = (√(f/t)+1)·t/f; dynamic window weights distance d by (c−d+1)/c, E[pairs] = c+1',
        'analogy is approximate and evaluated excluding query words; one row per spelling caps polysemy and OOV',
      ]} />
      <Note tone="accent" label="Check" title="You raise negative samples from k=5 to k=25 to 'train harder'. What happens to the dot product a strongly associated pair is pushed towards?">
        <p>{showAnswer
          ? 'It drops by log(25/5) = log 5 ≈ 1.61. The SGNS optimum is PMI − log k, so k shifts every target score, not just the compute per pair. In the example above the pair goes from dot 0 at k=5 to −1.61 at k=25 despite identical co-occurrence counts.'
          : 'Use the SGNS readout: PMI is fixed by the counts; only k moves.'}</p>
        <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
      </Note>
    </Plate>
  );
}
