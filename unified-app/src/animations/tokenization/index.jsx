import React, { useMemo, useState } from 'react';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import { HELDOUT, planTokenization } from './tokenizationModel';

const pct = (x, d = 0) => `${(x * 100).toFixed(d)}%`;
const fmt = (x) => (x >= 1e9 ? `${(x / 1e9).toFixed(2)}B`
  : x >= 1e6 ? `${(x / 1e6).toFixed(1)}M`
    : x >= 1e3 ? `${(x / 1e3).toFixed(1)}k` : `${Math.round(x)}`);

export default function TokenizationAnimation() {
  const [merges, setMerges] = useState(192);
  const [lineId, setLineId] = useState('english');
  const line = HELDOUT.find((h) => h.id === lineId) ?? HELDOUT[0];
  const plan = useMemo(
    () => planTokenization({ merges, text: line.text }),
    [merges, line],
  );
  const english = plan.fertility.find((r) => r.id === 'english');
  const finnish = plan.fertility.find((r) => r.id === 'finnish');

  return (
    <div className="space-y-6">
      <Plate
        label="Granularity"
        title="Subwords are a coverage bargain, not a meaning unit"
        note="A model reads token ids, so text must first be cut into pieces from a fixed vocabulary. Whole words are shortest but any unseen word collapses to [UNK] — distinct names, typos and languages become the same id, and the information is gone before the model starts. Characters and bytes cover everything and pay in sequence length: attention pairs grow with the square of the token count. Subwords sit between: common strings get one id, rare strings are spelled out from pieces, and nothing need be unknown. Every scheme below is trained on the same mostly-English toy corpus and graded on the same held-out lines, so the counts compare schemes, not data. The old version of this page simulated subwords by halving long words and suffix-matching; everything here is computed."
      >
        <Formula lines={[
          'fertility = tokens / words        (a property of tokenizer × text)',
          'attention pairs ∝ tokens²        KV cache ∝ tokens',
          'embedding table = vocab × dim    (paid once, in parameters)',
        ]} />
        <ControlBench label="Scheme comparison">
          <Slider label="BPE merges" value={merges} min={0} max={320} step={32} onChange={setMerges} help="vocabulary is 256 bytes + merges" />
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Held-out line</span></span>
            <select value={lineId} onChange={(e) => setLineId(e.target.value)} className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm">
              {HELDOUT.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
            </select>
            <span className="nb-slider-help">{line.text}</span>
          </label>
        </ControlBench>
        {plan.schemes.map((scheme) => (
          <BarTrack
            key={scheme.id}
            label={`${scheme.label} — ${scheme.count} tokens, fertility ${scheme.fertility.toFixed(2)}, vocab ${scheme.vocabSize.toLocaleString()}`}
            value={`${scheme.count}`}
            width={Math.min(100, (scheme.count / Math.max(...plan.schemes.map((s) => s.count))) * 100)}
            tone={scheme.id === 'bpe' ? 'warn' : 'accent'}
          />
        ))}
        <Readouts items={[
          {
            label: 'Word scheme on this line',
            value: `${pct(plan.schemes[0].unknownShare)} unknown`,
            detail: `${plan.schemes[0].unknownDistinct} distinct words collapsed to one [UNK] id`,
          },
          {
            label: 'BPE pieces',
            value: plan.schemes[3].display.join(' | '),
            detail: '␣ marks a leading space inside the token',
          },
          {
            label: 'WordPiece-style pieces',
            value: plan.schemes[4].tokens.join(' | '),
            detail: `${plan.schemes[4].unknownWords} whole words discarded to [UNK]`,
          },
          {
            label: 'Unigram pieces',
            value: plan.schemes[5].tokens.join(' | '),
            detail: `▁ marks word start; EM-trained, Viterbi-decoded, vocab ${plan.unigram.vocabSize.toLocaleString()}`,
          },
        ]} />
        <Note label="Three ways to choose pieces">
          BPE applies merges in learned rank order. WordPiece greedily takes
          the longest vocabulary match and discards the whole word if any
          position fails. Unigram scores every segmentation with a
          probability model and takes the most probable. Same corpus, three
          different cuts — none of them is the word's true morphology.
        </Note>
      </Plate>

      <Plate
        label="Fertility"
        title="The training language sets the price of every other language"
        note="Merges are bought where the training text is. A corpus that is mostly English spends its vocabulary on English strings, so Spanish, German and especially an unseen language like Finnish are spelled out in near-single bytes. That is not a property of Finnish; train on Finnish and English pays instead. The plate above shows the same held-out lines as token tiles. Fertility is also why token-priced APIs and context windows are not language-neutral: the same document costs more, fits less, and attends over more positions outside the training language."
      >
        {plan.fertility.map((row) => (
          <BarTrack
            key={row.id}
            label={`${row.label} — fertility ${row.fertility.toFixed(2)} (${row.bpeTokens} tokens / ${row.words} words)`}
            value={`${row.fertility.toFixed(2)}`}
            width={(row.fertility / finnish.fertility) * 100}
            tone={row.id === 'english' ? 'warn' : row.id === 'finnish' ? 'bad' : 'accent'}
          />
        ))}
        <Readouts items={[
          { label: 'English fertility', value: english.fertility.toFixed(2), detail: 'tokens per word, held out' },
          { label: 'Finnish fertility', value: finnish.fertility.toFixed(2), detail: 'unseen language, same tokenizer' },
          {
            label: 'Cost ratio',
            value: `${(finnish.fertility / english.fertility).toFixed(1)}×`,
            detail: 'per word, before attention squares it',
          },
          {
            label: 'Word scheme, Finnish',
            value: `${pct(finnish.wordUnknownShare)} unknown`,
            detail: 'every word is [UNK]; subwords at least spell it',
          },
        ]} />
      </Plate>

      <Plate
        label="Vocabulary size"
        title="Each merge buys fewer tokens than the last"
        note="Growing the vocabulary shortens sequences with diminishing returns, while the embedding table grows linearly and rare tokens get fewer training updates each. The sweep below is exact on the held-out lines: token count falls as merges accumulate, but the last merges save a handful of tokens for thousands of parameters. Real vocabularies (32k–256k) sit far along this curve, where the trade is against table size, output-projection cost per token, and how thinly training data is spread over rows."
      >
        {plan.sweep.map((row) => (
          <BarTrack
            key={row.merges}
            label={`${row.merges} merges (vocab ${row.vocab}) — ${row.heldoutTokens} held-out tokens, ${row.bytesPerToken.toFixed(2)} bytes/token`}
            value={`${row.heldoutTokens}`}
            width={(row.heldoutTokens / plan.sweep[0].heldoutTokens) * 100}
            tone={row.merges === merges ? 'warn' : 'accent'}
          />
        ))}
        <Readouts items={[
          {
            label: 'First 32 merges save',
            value: `${plan.sweep[0].heldoutTokens - plan.sweep[1].heldoutTokens} tokens`,
            detail: 'on the held-out lines',
          },
          {
            label: 'Last 64 merges save',
            value: `${plan.sweep[5].heldoutTokens - plan.sweep[6].heldoutTokens} tokens`,
            detail: 'same lines, twice the merges',
          },
          {
            label: 'Table at vocab 128k, dim 4096',
            value: fmt(128000 * 4096),
            detail: 'parameters before any layer; tying saves a second table',
          },
        ]} />
      </Plate>

      <Plate
        label="Reversibility"
        title="Byte-level round-trips; normalisation does not"
        note="A byte-level tokenizer can represent any valid Unicode string and decode it back exactly — composed and decomposed café, emoji, rare scripts, tabs and double spaces all survive. The losses happen before tokenization, in normalisation: lowercasing, whitespace collapsing and NFC composition each map distinct strings to one form, and no decoder can undo them. Word and WordPiece schemes lose information at encoding time instead, whenever [UNK] replaces a word."
      >
        <Readouts items={plan.roundTrips.map((row) => ({
          label: JSON.stringify(row.text),
          value: row.exact ? 'exact round-trip' : 'LOSSY',
          detail: `${row.bpeTokens} BPE tokens; normalisation ${row.normalisationLossy ? `would rewrite it to ${JSON.stringify(row.normalised)}` : 'leaves it unchanged'}`,
        }))} />
      </Plate>

      <Plate
        label="Boundaries and glitches"
        title="Spaces and case are part of the token"
        note="Because merges learn strings as they appear, a leading space, a double space, capitalisation and digit grouping all change the cut — which is why a trailing space in a prompt can change the answer, why models miscount letters inside a merged token, and why arithmetic on long numbers is fragile when digit chunks shift with length. The other failure is the glitch token: a vocabulary entry the fine-tuning data never uses keeps an untrained embedding, so the model behaves unpredictably when it appears. In this toy most of the vocabulary never occurs in held-out text; in real models the famous cases are tokens frequent in pretraining corpora but absent from instruction tuning."
      >
        <Readouts items={plan.boundary.map((row) => ({
          label: `${row.label}: ${JSON.stringify(row.text)}`,
          value: `${row.count} tokens`,
          detail: row.display.join(' | '),
        }))} />
        <NoteRow>
          <Note label="Glitch share in the toy">
            {`${plan.glitch.neverInHeldout} of ${plan.glitch.vocabSize} vocabulary tokens (${pct(plan.glitch.neverShare)}) never occur in the held-out lines. A token with no training signal is a hole in the embedding table, whatever its id.`}
          </Note>
          <Note label="Letters are invisible">
            Inside a merged token there are no letter positions to count.
            Letter-counting and reversal tasks fail exactly where the word
            is one or two tokens, and succeed where it is spelled out.
          </Note>
        </NoteRow>
      </Plate>

      <Plate
        label="Context and cost"
        title="Fertility is squared by attention"
        note="Token count sets three bills at once: the context window fills, the KV cache grows linearly, and prefill attention pairs grow quadratically. Scaling each held-out line's fertility to a 10,000-word document at a 32-layer, 8-KV-head shape shows the spread. This is the concrete sense in which tokenizer choice is a systems decision, not a preprocessing detail — and why changing tokenizer after training is not an option: every embedding row and output logit belongs to the old ids."
      >
        <Readouts items={plan.cost.map((row) => ({
          label: row.label,
          value: `${row.tokensPer10kWords.toLocaleString()} tokens / 10k words`,
          detail: `${row.costRatioVsEnglish.toFixed(2)}× English tokens, ${fmt(row.attentionPairs)} attention pairs, ${(row.kvBytes / 1e9).toFixed(2)} GB KV`,
        }))} />
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          &ldquo;A token is about three quarters of a word.&rdquo; That is an
          English average for one tokenizer family. Fertility is a property
          of the tokenizer and the text together: here it runs from{' '}
          {english.fertility.toFixed(2)} tokens per English word to{' '}
          {finnish.fertility.toFixed(2)} per Finnish word with the same
          vocabulary, and code and numbers sit elsewhere again. Quote a
          token count only with its tokenizer attached.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/tokenizer-bpe">BPE tokenizer</a> ·{' '}
          <a className="font-bold underline" href="/animation/bert">BERT</a> ·{' '}
          <a className="font-bold underline" href="/animation/embeddings">Embeddings</a> ·{' '}
          <a className="font-bold underline" href="/animation/long-context-frontier-models">Long context</a> ·{' '}
          <a className="font-bold underline" href="/animation/transformer">Transformer</a>
        </p>
      </Plate>
    </div>
  );
}
