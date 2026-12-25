import React, { useMemo, useState } from 'react';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  CONFIGS, attentionInfluence, headParams, jointMaskToy, mlmAccounting,
  nspShortcut, parameterCount, pretrainingCompute, wordPiece,
} from './bertModel';

const fmt = (x) => (x >= 1e9 ? `${(x / 1e9).toFixed(2)}B`
  : x >= 1e6 ? `${(x / 1e6).toFixed(1)}M`
    : x >= 1e3 ? `${(x / 1e3).toFixed(1)}k` : `${Math.round(x)}`);
const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;

export default function BertAnimation() {
  const [n, setN] = useState(512);
  const [ratePct, setRatePct] = useState(15);
  const mlm = useMemo(() => mlmAccounting(n, { rate: ratePct / 100 }), [n, ratePct]);

  const [word, setWord] = useState('unaffable');
  const pieces = useMemo(() => wordPiece(word.trim() || 'unaffable'), [word]);

  const [topicNext, setTopicNext] = useState(90);
  const [topicRandom, setTopicRandom] = useState(10);
  const nsp = nspShortcut({ sameTopicNext: topicNext / 100, sameTopicRandom: topicRandom / 100 });

  const future = useMemo(() => attentionInfluence({ causal: false }), []);
  const causal = useMemo(() => attentionInfluence({ causal: true }), []);
  const joint = jointMaskToy({});

  const [configId, setConfigId] = useState('base');
  const config = CONFIGS.find((c) => c.id === configId);
  const params = useMemo(() => parameterCount(config), [config]);
  const pre = useMemo(() => pretrainingCompute(config), [config]);
  const [classes, setClasses] = useState(3);
  const heads = headParams(config, { classes });

  return (
    <div className="space-y-6">
      <Plate
        label="Bidirectional encoder"
        title="Read the whole sentence, then answer for every token"
        note="BERT (Devlin et al., 2018) is the encoder half of the transformer with no causal mask: every token's representation is built from both sides at once. That is exactly what classification, tagging and span extraction want, and exactly what generation cannot use — a left-to-right generator may not peek at the token it is about to produce. The plate above shows the training trick that makes bidirectional reading learnable: hide a few tokens, predict them from everything else. The old version of this page was nine static tabs with invented benchmark percentages and a fake WordPiece simulation; everything below is computed."
      >
        <Formula lines={[
          'input  = [CLS] token … token [SEP] token … token [SEP]',
          'vector(token) = token embedding + segment embedding + position embedding',
          'attention: no causal mask — row i may read every column j',
        ]} />
        <Readouts items={[
          { label: 'Future attention mass (toy, bidirectional)', value: pct(future.futureMass), detail: 'seeded 12-token attention layer computed in the page' },
          { label: 'Future mass, causal mask', value: pct(causal.futureMass), detail: 'exactly zero — that is the GPT bargain' },
          { label: 'Position table', value: '512 places', detail: 'learned vectors; position 513 has no vector to add' },
          { label: 'Segment embeddings', value: '2', detail: 'sentence A vs B, added to every token of each' },
        ]} />
      </Plate>

      <Plate
        label="Masked language modelling"
        title="15% selected, 12% masked, 15% judged"
        note="Selection, visible corruption and loss are three different sets, and conflating them is the standard BERT mistake. Of every 512 tokens, about 77 are selected for prediction; only about 61 literally show [MASK], about 8 show a random token and about 8 look untouched — yet all 77 carry loss, including the unchanged ones, which is what forces useful representations for ordinary tokens. The 80/10/10 split exists because fine-tuning inputs never contain [MASK]: mask everything selected and the model learns a skill for a token that later disappears. The cost of the objective is signal density: a causal LM gets a target at every position, BERT at 15% of them, so each pass teaches less per token in exchange for seeing both sides."
      >
        <ControlBench label="Corruption">
          <Slider label="Sequence length (tokens)" value={n} min={64} max={512} step={64} onChange={setN} />
          <Slider label="Share selected (%)" value={ratePct} min={5} max={50} step={5} onChange={setRatePct} help="paper: 15%" />
        </ControlBench>
        <Readouts items={[
          { label: 'Selected for prediction', value: mlm.selected.toFixed(1), detail: `${pct(ratePct / 100, 0)} of ${n} tokens, in expectation` },
          { label: 'Literally [MASK]', value: mlm.literalMask.toFixed(1), detail: `${pct(mlm.maskShareOfAll)} of all tokens` },
          { label: 'Random / unchanged', value: `${mlm.random.toFixed(1)} / ${mlm.unchanged.toFixed(1)}`, detail: 'both still carry loss' },
          { label: 'Loss targets', value: mlm.lossTargets.toFixed(1), detail: 'a causal LM would have one per position' },
        ]} />
        <BarTrack label="visible untouched" value={mlm.visibleUntouched.toFixed(0)} width={(mlm.visibleUntouched / n) * 100} />
        <BarTrack label="literal [MASK]" value={mlm.literalMask.toFixed(0)} width={(mlm.literalMask / n) * 100} tone="warning" />
        <Note label="Two masks at once are predicted independently">
          MLM scores each selected position from its own marginal. In a planted
          two-slot toy where the slots must agree 90% of the time, the product of
          marginals puts {pct(joint.impossibleMass, 0)} of its mass on mixed pairs
          that truly occur only {pct(joint.trueImpossibleMass, 0)} of the time
          (total-variation distance {joint.tv.toFixed(2)}). Filling several blanks
          jointly is not what the objective trains.
        </Note>
      </Plate>

      <Plate
        label="WordPiece"
        title="Greedy longest match, and failure is all-or-nothing"
        note="BERT's tokenizer is WordPiece: lowercase (uncased), split on whitespace and punctuation, then greedily take the longest vocabulary piece at each position, marking continuations with ##. If any position has no matching piece, the whole word becomes [UNK] — there is no partial credit and no byte fallback, unlike BPE. The vocabulary below is a small explicit stand-in so the algorithm is checkable; the greedy rule and the all-or-nothing failure are the real ones. Uncased vocabulary is 30,522 pieces, cased 28,996."
      >
        <ControlBench label="Word">
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Try a word</span></span>
            <input
              value={word}
              onChange={(e) => setWord(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
              aria-label="Word to tokenize"
            />
            <span className="nb-slider-help">toy vocabulary: un, ##aff, ##able, play, ##ing, token, ##ization, em, ##bed, ##ding(s), work, ##er, ##s, the, cat, sat</span>
          </label>
        </ControlBench>
        <Readouts items={[
          { label: 'Pieces', value: pieces.join(' '), detail: pieces[0] === '[UNK]' ? 'one unmatched position discards the whole word' : `${pieces.length} token${pieces.length === 1 ? '' : 's'} for one word` },
          { label: 'Vocabulary (uncased / cased)', value: '30,522 / 28,996', detail: 'embedding table is vocab × hidden width' },
        ]} />
      </Plate>

      <Plate
        label="Next sentence prediction"
        title="The pair objective a topic check can cheat"
        note="Original BERT also classified whether sentence B actually followed A, with half the pairs sampled at random. The flaw is in the negatives: a random sentence usually comes from a different document and topic, so topic overlap alone separates the classes without any coherence or order understanding. In the planted toy below, if 90% of true-next pairs share a topic and only 10% of random pairs do, a topic-only rule scores 90%. RoBERTa removed NSP and did better; ALBERT kept the pair task but sampled negatives from the same document (sentence-order prediction), where topic is uninformative by construction."
      >
        <ControlBench label="Topic overlap">
          <Slider label="Same topic, true next (%)" value={topicNext} min={50} max={100} step={5} onChange={setTopicNext} />
          <Slider label="Same topic, random pair (%)" value={topicRandom} min={0} max={50} step={5} onChange={setTopicRandom} />
        </ControlBench>
        <Readouts items={[
          { label: 'Topic-only accuracy', value: pct(nsp.topicOnlyAccuracy), detail: 'no order, no coherence, no reading of B' },
          { label: 'Same-document negatives', value: pct(nsp.sameDocumentAccuracy), detail: 'topic check is exactly chance; order must be learned' },
        ]} />
      </Plate>

      <Plate
        label="Scale, verified"
        title="110M and 340M, rebuilt from dimensions"
        note="Parameter counts below include every bias and layer-norm parameter. Encoder + pooler is what fine-tuning keeps; the pretraining total adds the MLM transform, the tied-vocabulary output bias and the NSP head, landing at 110.1M for base and 336.2M for large — the paper's rounded 110M / 340M. Note base: over a fifth of the model is the embedding table, which is why shrinking BERT runs into the vocabulary floor. Head width is 64 in both sizes; large buys depth and width, not wider heads."
      >
        <ControlBench label="Configuration">
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Model</span></span>
            <select value={configId} onChange={(e) => setConfigId(e.target.value)} className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm">
              {CONFIGS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <span className="nb-slider-help">{config.layers} layers, hidden {config.hidden}, {config.heads} heads × {params.headDim}, feed-forward {4 * config.hidden}</span>
          </label>
        </ControlBench>
        <Readouts items={[
          { label: 'Encoder + pooler', value: fmt(params.encoderPooler), detail: `${params.encoderPooler.toLocaleString()} parameters` },
          { label: 'Pretraining total', value: fmt(params.pretrainingTotal), detail: `reported ${fmt(config.reported)}` },
          { label: 'Embedding table', value: fmt(params.embeddings), detail: `${pct(params.embeddingShare)} of encoder + pooler` },
          { label: 'Per layer', value: fmt(params.perLayer), detail: `${config.layers} identical encoder layers` },
        ]} />
        {CONFIGS.map((c) => {
          const p = parameterCount(c);
          return (
            <BarTrack
              key={c.id}
              label={`${c.label} embeddings ${fmt(p.embeddings)} of ${fmt(p.encoderPooler)}`}
              value={pct(p.embeddingShare, 0)}
              width={p.embeddingShare * 100}
              tone={c.id === configId ? 'warning' : 'accent'}
            />
          );
        })}
      </Plate>

      <Plate
        label="Pretraining compute"
        title="A million steps, mostly at length 128"
        note="The recipe: BooksCorpus plus English Wikipedia (about 3.3B words), batch 256 sequences, 1M steps — but 90% of steps run at sequence length 128 and only the last 10% at 512, because attention cost grows with length while most learning does not need it. Average padded length is therefore 166 tokens, not 512. The 6·N·T estimate below counts padded tokens; the attention core is a small share at these lengths, which is why the length schedule saves less than intuition suggests and why later encoders could afford much longer training."
      >
        <Readouts items={[
          { label: 'Padded tokens seen', value: fmt(pre.paddedTokens), detail: `average length ${pre.avgSeqLen.toFixed(0)} over ${pre.steps.toLocaleString()} steps × ${pre.batch}` },
          { label: 'MLM loss targets', value: fmt(pre.lossTargets), detail: '15% of padded tokens carry a prediction loss' },
          { label: 'Compute estimate (6·N·T)', value: `${(pre.flops / 1e18).toFixed(1)} EFLOPs`, detail: 'estimate on padded tokens, not a measured bill' },
          { label: 'Attention-core share', value: `${pct(pre.coreShare128)} → ${pct(pre.coreShare512)}`, detail: 'length 128 vs 512, per-token MACs' },
        ]} />
      </Plate>

      <Plate
        label="Fine-tuning heads"
        title="One encoder, a head per task shape"
        note="Fine-tuning keeps the whole encoder and adds the smallest head that matches the output shape: pooled [CLS] for classification, the same matrix applied per token for tagging, two vectors for span start/end in extractive QA, one score per choice encoding for multiple choice. The new parameters are thousands against the encoder's hundred million — which is the point of pretraining, and also the risk: with so little labelled data, the encoder can forget or overfit, so fine-tuning uses tiny learning rates and few epochs, and results vary by seed more than benchmark tables admit."
      >
        <ControlBench label="Head">
          <Slider label="Classes" value={classes} min={2} max={50} step={1} onChange={setClasses} />
        </ControlBench>
        <Readouts items={[
          { label: 'Classification head', value: heads.classification.toLocaleString(), detail: `pooled [CLS], ${classes} classes with biases` },
          { label: 'Token classification', value: heads.tokenClassification.toLocaleString(), detail: 'same matrix, applied at every token' },
          { label: 'QA span head', value: heads.qaSpan.toLocaleString(), detail: 'start and end vectors over context tokens' },
          { label: 'Encoder being fine-tuned', value: fmt(heads.encoderPooler), detail: 'all of it updates; the head is a rounding error' },
        ]} />
        <NoteRow>
          <Note label="[CLS] is trained, not magic">
            The pooled vector exists because NSP and classification fine-tuning
            trained it. Raw [CLS] from a checkpoint never fine-tuned for
            sentence similarity is a poor sentence embedding; mean-pooling or
            a contrastively trained encoder (Sentence-BERT) is the fix.
          </Note>
          <Note label="512 is a wall">
            Learned positions stop at 512 WordPiece tokens. Longer documents
            must be chunked, truncated or handled by a different architecture;
            nothing in the checkpoint extrapolates.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          &ldquo;BERT masks 15% of tokens.&rdquo; It <em>selects</em> 15% for
          prediction and masks 80% of those, so 12% of tokens show [MASK],
          1.5% show a random token and 1.5% look untouched — while all 15%
          carry loss. Anyone debugging a masking implementation against
          &ldquo;15% [MASK]&rdquo; will chase a bug that is not there.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/t5-encoder">T5 encoder</a> ·{' '}
          <a className="font-bold underline" href="/animation/tokenizer-bpe">BPE tokenizer</a> ·{' '}
          <a className="font-bold underline" href="/animation/transformer-architecture-families">Transformer families</a> ·{' '}
          <a className="font-bold underline" href="/animation/attention-masks">Attention masks</a>
        </p>
      </Plate>
    </div>
  );
}
