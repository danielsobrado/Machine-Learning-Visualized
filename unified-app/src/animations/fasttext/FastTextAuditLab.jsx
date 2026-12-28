import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { buildFastTextAudit } from './fastTextAuditModel.js';

const gb = (bytes) => `${(bytes / 1e9).toFixed(2)} GB`;

export default function FastTextAuditLab() {
  const [letters, setLetters] = useState(7);
  const [distinct, setDistinct] = useState(5);
  const [buckets, setBuckets] = useState(2);
  const [dim, setDim] = useState(300);
  const [showAnswer, setShowAnswer] = useState(false);
  const a = useMemo(
    () => buildFastTextAudit({ letters, distinctMillions: distinct, bucketsMillions: buckets, dim }),
    [letters, distinct, buckets, dim],
  );
  return (
    <Plate label="fastText audit" title="Averaged pieces, hashed into a finite table"
      note="Exact numbers at the unsupervised defaults (minn=3, maxn=6, bucket=2M): piece counts, hash load, table memory, spelling overlap. Neighbours: word2vec, glove, embeddings, tokenization.">
      <div className="grid gap-4 md:grid-cols-4">
        <Slider label="Word length (letters)" value={letters} min={2} max={24} step={1} format={(v) => `${v.toFixed(0)}`} help="Pieces of size 3–6 over the boundary-marked word." onChange={setLetters} />
        <Slider label="Distinct n-grams (millions)" value={distinct} min={0.1} max={20} step={0.1} format={(v) => `${v.toFixed(1)}M`} help="Different pieces the corpus actually produces." onChange={setDistinct} />
        <Slider label="Hash buckets (millions)" value={buckets} min={0.25} max={10} step={0.25} format={(v) => `${v.toFixed(2)}M`} help="Library default 2M rows for all pieces." onChange={setBuckets} />
        <Slider label="Dimension" value={dim} min={50} max={300} step={10} format={(v) => `${v.toFixed(0)}`} help="Pretrained vectors ship at 300." onChange={setDim} />
      </div>
      <Readouts columns={4} items={[
        { label: 'Pieces grow linearly, weight shrinks', value: `${letters} letters → ${a.pieces} pieces, each weight ${(a.pieceWeightInVocab * 100).toFixed(1)}%`, detail: `With < > added, sizes 3–6 give ${letters}+${letters - 1}+${letters - 2}+${letters - 3} pieces (fewer for very short words). The implementation averages piece vectors plus the whole-word row — it does not sum, whatever the paper's notation suggests — so one piece of a ${letters}-letter word carries ${(a.pieceWeightInVocab * 100).toFixed(1)}% of the vector, against ${(a.shortPieceWeight * 100).toFixed(0)}% for a 3-letter word (${a.shortWordPieces} pieces + itself). Long words dilute every morpheme; that is the price of length-free averaging` },
        { label: 'Collisions are the design, not an accident', value: `load ${a.hash.load.toFixed(2)}/bucket · ${(a.hash.occupiedFraction * 100).toFixed(1)}% buckets occupied`, detail: `${distinct}M distinct pieces hashed into ${buckets}M buckets average ${a.hash.load.toFixed(2)} pieces per bucket, with about ${(a.hash.collidingPairs / 1e6).toFixed(2)}M colliding pairs expected. A given piece shares its row with an unrelated piece with probability about ${(a.hash.shareProbability * 100).toFixed(0)}%. Colliding pieces get identical vectors and identical gradients forever — the model cannot tell them apart. More buckets buy purity with memory, below` },
        { label: 'The bucket table is the memory', value: `1M words + ${buckets}M buckets × ${dim} = ${gb(a.memory.floatBytes)}`, detail: `Input matrix only, float32; training keeps an output matrix too. Product quantization (sub-dimension 2, one byte per pair of coordinates) cuts each row from ${dim * 4} to ${dim / 2} bytes: ${gb(a.memory.pqBytes)} total, an 8× saving, paid in reconstruction error on every row. Pruning (quantize with a cutoff) instead drops rare words and pieces outright — pruned pieces stop contributing, so OOV quality is what the cutoff spends` },
        { label: 'Boundary marks do real work', value: `her/where share ${a.boundary.shared} of ${a.boundary.firstTotal}/${a.boundary.secondTotal} pieces`, detail: 'The standalone word <her> has pieces <he, her, er> among its six; inside <where> only the bare her survives — <he and er> never occur there. Without boundary marks, prefixes and suffixes would be indistinguishable from middles, and morphology (which lives at edges) would blur. The marks cost two extra characters of pieces on every word' },
      ]} />
      <Readouts columns={4} items={[
        { label: 'Morphology sharing, measured', value: `unhappy/unhappiness share ${a.morphology.shared} pieces (Jaccard ${a.morphology.jaccard.toFixed(2)})`, detail: 'Fourteen of unhappy\u2019s 22 pieces recur in unhappiness, so an unseen inflected form starts close to its relatives — the whole point in morphologically rich languages. But sharing is spelling, not meaning: the shared pieces are exactly the ones carrying un- and happ-, and the differing suffix pieces must do all the semantic work of separating adjective from noun' },
        { label: 'False friends come free', value: `carpet/car share ${a.falseFriend.shared} pieces (Jaccard ${a.falseFriend.jaccard.toFixed(2)})`, detail: 'carpet contains <ca, car and <car — half of car\u2019s six pieces — so the vectors are pulled together by construction, and training must spend capacity pushing the other 15 pieces apart. cat/category and walk/walks are the same mechanism with opposite desirability. Nothing in the objective knows which sharing is morphology and which is coincidence' },
        { label: 'Typos are cheap, exactly', value: `one interior letter changes ${a.typoPiecesChanged} pieces`, detail: 'A letter sits in 3 trigrams, 4 four-grams, 5 five-grams and 6 six-grams: 18 pieces change, every other piece still matches. In a 10-letter word (34 pieces) over half the pieces survive a typo untouched, which is why misspellings land near the intended word. Near the edges fewer pieces contain the letter, so edge typos cost even less' },
        { label: 'The classifier is a bag, and subwords are off', value: 'supervised defaults: minn=maxn=0, wordNgrams=1', detail: 'train_supervised averages word (and hashed word-n-gram) vectors into one hidden vector and applies a linear layer. With the defaults there are no character pieces at all — typos are OOV unless you set minn/maxn yourself — and with wordNgrams=1, "dog bites man" and "man bites dog" have identical representations. wordNgrams=2 hashes bigrams into the same bucket table, buying local order at collision prices; nothing buys long-range structure' },
      ]} />
      <Formula lines={[
        'pieces = Σ_{n=3..6} max(0, L+3−n) for an L-letter word with < > boundary marks; vector = average of piece rows (+ whole-word row if in vocabulary)',
        'piece row = hash(piece) mod bucket, FNV-1a; load = distinct pieces / buckets, occupied ≈ 1 − e^{−load}',
        'memory = (vocab + bucket) × dim × 4 bytes; product quantization at dsub=2 stores dim/2 bytes per row',
        'supervised: hidden = average of word and hashed word-n-gram rows, linear head; subwords off unless minn/maxn set',
      ]} />
      <Note tone="accent" label="Check" title="Your corpus produces 10M distinct character n-grams and you keep the default 2M buckets. Roughly what fraction of pieces share their row with an unrelated piece?">
        <p>{showAnswer
          ? 'Almost all of them. Load is 10M/2M = 5 pieces per bucket, so a given piece escapes sharing with probability about e⁻⁵ ≈ 0.7% — over 99% share. That is normal fastText operation, not a misconfiguration: collisions act like a random tying of rare pieces, and the fix (more buckets) is paid linearly in memory.'
          : 'Use the load readout: what does load 5 per bucket imply for one chosen piece?'}</p>
        <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
      </Note>
    </Plate>
  );
}
