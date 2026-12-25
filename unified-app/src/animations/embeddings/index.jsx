import React, { useMemo, useState } from 'react';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  COST_EXAMPLES, lookupSparsity, nearest, planEmbeddings, tableCost,
} from './embeddingsModel';

const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const fmt = (x) => (x >= 1e9 ? `${(x / 1e9).toFixed(2)}B`
  : x >= 1e6 ? `${(x / 1e6).toFixed(1)}M`
    : x >= 1e3 ? `${(x / 1e3).toFixed(1)}k` : `${Math.round(x)}`);

export default function EmbeddingsAnimation() {
  const [dim, setDim] = useState(16);
  const [negatives, setNegatives] = useState(1);
  const [word, setWord] = useState('king');
  const plan = useMemo(() => planEmbeddings({ dim, negatives }), [dim, negatives]);
  const neighbours = useMemo(() => nearest(plan.factor.vectors, word, { count: 5 }), [plan, word]);
  const [vocabK, setVocabK] = useState(128);
  const [costDim, setCostDim] = useState(4096);
  const cost = tableCost({ vocab: vocabK * 1000, dim: costDim, tied: true });
  const sparsity = lookupSparsity({ vocab: vocabK * 1000, batchTokens: 8192, uniqueTokens: 3000 });

  return (
    <div className="space-y-6">
      <Plate
        label="Learned lookup"
        title="An embedding is a table row with a gradient"
        note="The layer itself does no arithmetic on meaning: token id 42 returns row 42. The rows start random and become useful only because training adjusts the rows that were used, in directions that reduce a loss defined elsewhere — next-token prediction in a language model, context prediction in Word2Vec, co-occurrence fitting in GloVe, contrastive matching in CLIP. The plate above is the real thing at small scale: 310 selected GloVe vectors (100 dimensions, Wikipedia + Gigaword) projected to three dimensions, so trust its similarity scores over its distances. The old version of this page hand-placed words on a plane, scattered unseeded 3D clusters and called the picture a semantic space; everything below is computed from a seeded synthetic corpus, disclosed as planted."
      >
        <Formula lines={[
          'embedding(id) = E[id]        E has shape [vocab, dim]',
          'gradient: only rows present in the batch receive an update',
          'similarity is a property of the trained table, not of the lookup',
        ]} />
        <Readouts items={[
          { label: 'Rows touched by one batch', value: pct(sparsity.touchedShare, 2), detail: `3,000 unique tokens of ${vocabK}k vocabulary` },
          { label: 'Untouched rows', value: fmt(sparsity.untouchedRows), detail: 'their gradient this step is exactly zero' },
          { label: 'Lookup work', value: `${fmt(sparsity.lookupRows)} rows`, detail: 'gather, not a vocab-sized matrix multiply' },
          { label: 'Toy corpus below', value: `${plan.sentences.toLocaleString()} sentences`, detail: `${plan.vocabSize} words, ${plan.pairs.toLocaleString()} co-occurrence pairs` },
        ]} />
      </Plate>

      <Plate
        label="Distributional training"
        title="Shared contexts pull vectors together"
        note="The toy corpus is planted: topic words share context words, relation pairs share role contexts, and “bank” appears in river and money contexts. Two routes learn from the identical counts. Shifted-PMI factorisation compresses the co-occurrence table directly (Levy & Goldberg: SGNS implicitly factorises PMI − log k, so the two are relatives, not rivals). SGNS instead trains by seeded stochastic gradient descent, pulling true centre–context pairs together and pushing sampled negatives apart. Neighbour purity is measured against the planted categories, so it is a real score on a disclosed toy, not a benchmark claim."
      >
        <ControlBench label="Training">
          <Slider label="Dimensions" value={dim} min={2} max={32} step={2} onChange={setDim} help="toy vocabulary is only 83 words" />
          <Slider label="Negatives k" value={negatives} min={1} max={5} step={1} onChange={setNegatives} help="shifts PMI by log k; toy PMI values are small" />
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Inspect neighbours of</span></span>
            <select value={word} onChange={(e) => setWord(e.target.value)} className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm">
              {['king', 'dog', 'france', 'bank', 'zebra', 'computer'].map((w) => <option key={w} value={w}>{w}</option>)}
            </select>
            <span className="nb-slider-help">from the factorised table at the settings above</span>
          </label>
        </ControlBench>
        <Readouts items={[
          { label: 'Neighbour purity, factorised', value: pct(plan.factorPurity), detail: 'top-5 neighbours sharing the planted category' },
          { label: 'Neighbour purity, SGNS', value: pct(plan.sgnsPurity), detail: `mean loss ${plan.sgnsLoss.toFixed(3)} after 12 epochs` },
          { label: `Nearest to “${word}”`, value: neighbours.map(({ word: w }) => w).join(', '), detail: neighbours.map(({ similarity }) => similarity.toFixed(2)).join(' · ') },
          { label: 'Rare word check', value: `zebra ×${plan.zebraFreq} vs dog ×${plan.dogFreq}`, detail: `zebra neighbours: ${plan.zebraNeighbours.join(', ')}` },
        ]} />
        <Note label="Frequency is data">
          Rare rows get few updates and noisy contexts. Zebra still lands near
          the animals here because its few contexts are clean; in real corpora
          rare-word vectors are the least reliable part of the table, and
          subword models exist largely to share statistics into them.
        </Note>
      </Plate>

      <Plate
        label="Dimension"
        title="More dimensions buy capacity, then buy noise"
        note="Truncating the factorisation to fewer dimensions is a hard information budget: reconstruction error of the shifted-PMI table falls monotonically, but neighbour purity does not have to follow, because the extra dimensions also fit sampling noise in the counts. In the toy, purity peaks before the largest width. Real tables use hundreds to thousands of dimensions because real vocabularies and relation sets are far larger — the trade-off is the same shape, at a different scale, and it is paid for in table size and search cost."
      >
        {plan.dims.map((row) => (
          <BarTrack
            key={row.dim}
            label={`${row.dim} dimensions — purity ${pct(row.purity, 0)}, table reconstruction error ${pct(row.relativeError, 0)}`}
            value={pct(row.energyShare, 0)}
            width={row.energyShare * 100}
            tone={row.dim === dim ? 'warning' : 'accent'}
          />
        ))}
        <Readouts items={[
          { label: 'Energy kept at current width', value: pct(plan.factor.energyShare), detail: 'share of shifted-PMI singular-value energy' },
          { label: 'Reconstruction error', value: pct(plan.factor.relativeError), detail: 'relative Frobenius error of the truncated table' },
        ]} />
      </Plate>

      <Plate
        label="Analogies"
        title="Arithmetic works until you grade it"
        note="king − man + woman ≈ queen is real in the GloVe plate above, and so are paris − france + japan ≈ tokyo and walked − walk + swim ≈ swam. The demo hides three things. First, the three input words are excluded from the search; without exclusion the nearest vector is often an input. Second, accuracy over a whole relation set is far below the famous examples. Third, the offset is only as consistent as the contexts that produced it. The toy grades 16 planted analogies (gender, capital, comparative, tense) exactly."
      >
        <Readouts items={[
          { label: 'Toy analogy accuracy, factorised', value: pct(plan.factorAnalogy, 0), detail: 'inputs excluded, as in every demo' },
          { label: 'Same, inputs allowed', value: pct(plan.factorAnalogyNoExclude, 0), detail: 'the exclusion is doing quiet work' },
          { label: 'Toy analogy accuracy, SGNS', value: pct(plan.sgnsAnalogy, 0), detail: 'same corpus, same 16 questions' },
          { label: 'Real GloVe plate', value: '4 of 4 shown', detail: 'selected examples — that selection is the point' },
        ]} />
        <NoteRow>
          <Note label="Nearest is not true">
            A neighbour list is evidence about training contexts, including
            their biases and accidents. It is not a definition, and similarity
            scores do not travel between models: direction 7 in one table has
            no relation to direction 7 in another, so changing the embedding
            model means re-embedding everything stored.
          </Note>
          <Note label="Hubs and frequency">
            Some vectors become neighbours of almost everything, and frequent
            words dominate raw dot products through their norms. Cosine,
            centring and frequency-aware scoring exist because the raw
            geometry is not a clean semantic map.
          </Note>
        </NoteRow>
      </Plate>

      <Plate
        label="Static vs contextual"
        title="One row cannot hold two senses"
        note="A static table gives “bank” one vector, so its neighbours mix both senses. Averaging in the surrounding context words moves the pooled vector to the right sense — which is the crude ancestor of what a transformer does properly, with attention-weighted, layer-by-layer mixing instead of a plain mean. Pooling has its own traps, measured below: mean pooling is exactly order-blind, and padding rows left in the average drag short sentences toward the pad vector."
      >
        <Readouts items={[
          { label: 'Static “bank” neighbours', value: plan.pooling.staticBankNeighbours.join(', '), detail: 'both senses in one list' },
          { label: 'Pooled with river context', value: plan.pooling.riverSense, detail: `margin ${plan.pooling.riverMargin.toFixed(2)} over the money centroid` },
          { label: 'Pooled with money context', value: plan.pooling.moneySense, detail: `margin ${plan.pooling.moneyMargin.toFixed(2)} over the river centroid` },
          { label: 'Mean-pool order effect', value: `cosine ${plan.pooling.orderCosine.toFixed(3)}`, detail: 'reordering the sentence changes nothing at all' },
          { label: 'Padding left in the mean', value: `cosine ${plan.pooling.padCosine.toFixed(2)}`, detail: 'one real token averaged with three pad rows' },
        ]} />
      </Plate>

      <Plate
        label="Vocabulary cost"
        title="The table can be the model"
        note="Parameters scale as vocab × dim, and a decoder also needs an output projection of the same shape unless the two are tied — sharing one matrix for input lookup and output logits, which saves a whole table and couples the two jobs. At large vocabularies this is not a detail: it decides model size, memory bandwidth per token and how much of the parameter budget is left for layers."
      >
        <ControlBench label="Table size">
          <Slider label="Vocabulary (thousands)" value={vocabK} min={16} max={256} step={16} onChange={setVocabK} />
          <Slider label="Dimensions" value={costDim} min={512} max={8192} step={512} onChange={setCostDim} />
        </ControlBench>
        <Readouts items={[
          { label: 'Table parameters', value: fmt(cost.params), detail: `${vocabK}k × ${costDim}` },
          { label: 'Stored at 2 bytes/number', value: `${cost.megabytes.toFixed(0)} MB`, detail: 'one table' },
          { label: 'Untied input + output', value: `${cost.untiedMegabytes.toFixed(0)} MB`, detail: `tying saves ${cost.savedByTying.toFixed(0)} MB here` },
          ...COST_EXAMPLES.map((example) => {
            const c = tableCost(example);
            return {
              label: example.label,
              value: fmt(c.params),
              detail: `${example.vocab.toLocaleString()} × ${example.dim}, ${c.megabytes.toFixed(0)} MB at 2 bytes`,
            };
          }),
        ]} />
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          &ldquo;The embedding layer understands the word.&rdquo; It returns a
          row. Whatever understanding exists was put there by the training
          objective and is only visible through the geometry it left behind —
          neighbours, offsets and failures included. Grade the geometry on a
          set, with inputs excluded and frequency accounted for, before
          believing a demo.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/cosine-similarity">Cosine similarity</a> ·{' '}
          <a className="font-bold underline" href="/animation/tokenizer-bpe">BPE tokenizer</a> ·{' '}
          <a className="font-bold underline" href="/animation/clip-encoder">CLIP dual encoder</a> ·{' '}
          <a className="font-bold underline" href="/animation/rag">RAG</a> ·{' '}
          <a className="font-bold underline" href="/animation/word2vec">Word2Vec</a> ·{' '}
          <a className="font-bold underline" href="/animation/glove">GloVe</a>
        </p>
      </Plate>
    </div>
  );
}
