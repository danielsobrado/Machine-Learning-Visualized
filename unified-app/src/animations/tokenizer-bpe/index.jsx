import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  BASE_VOCAB, HELDOUT, TRAIN_CORPUS, compareSchemes, decodeTokens, displayToken,
  encode, greedyLongestEncode, pretokenize, tokenId, trainBPE, vocabSweep,
} from './bpeModel';

const MAX_MERGES = 320;
const fmt = (x, digits = 2) => (x === null || x === undefined ? '—' : x.toFixed(digits));
const chips = (tokens) => tokens.map(displayToken).join(' | ') || '(empty)';

export default function TokenizerBpeAnimation() {
  const [mergeLimit, setMergeLimit] = useState(192);
  const [digitChunk, setDigitChunk] = useState(3);
  const [text, setText] = useState('the tokenizer merges common pieces');
  const [heldoutId, setHeldoutId] = useState('english');

  const trained = useMemo(
    () => trainBPE(TRAIN_CORPUS, MAX_MERGES, { digitChunk }),
    [digitChunk],
  );
  const { merges, history } = trained;
  const vocab = BASE_VOCAB + mergeLimit;

  const encoded = useMemo(
    () => encode(text, merges, { digitChunk, mergeLimit }),
    [text, merges, digitChunk, mergeLimit],
  );
  const greedy = useMemo(
    () => greedyLongestEncode(text, merges, { digitChunk, mergeLimit }),
    [text, merges, digitChunk, mergeLimit],
  );
  const roundTrips = decodeTokens(encoded.tokens) === text;

  const heldout = HELDOUT.find((h) => h.id === heldoutId);
  const comparison = useMemo(
    () => compareSchemes(heldout.text, merges, { digitChunk, mergeLimit }),
    [heldout, merges, digitChunk, mergeLimit],
  );
  const sweep = useMemo(
    () => vocabSweep([256, 320, 384, 448, 512, 576], { digitChunk }),
    [digitChunk],
  );

  const whitespace = ['hello', ' hello', '  hello', 'hello\nworld', 'the theatre']
    .map((sample) => ({
      sample,
      pieces: pretokenize(sample, digitChunk),
      tokens: encode(sample, merges, { digitChunk, mergeLimit }).tokens,
    }));
  const numbers = ['2024', '2025', '2026', '1234567', '42']
    .map((sample) => ({
      sample,
      tokens: encode(sample, merges, { digitChunk, mergeLimit }).tokens,
    }));
  const special = encode('<|endoftext|>', merges, { digitChunk, mergeLimit });
  const lastMerge = history[mergeLimit - 1];
  const firstMerges = history.slice(0, 6);
  const rareMerges = history.slice(Math.max(0, mergeLimit - 4), mergeLimit);

  return (
    <div className="space-y-6">
      <Plate
        label="Training"
        title="BPE is compression learned from pair counts"
        note="This page trains real byte-level BPE on a small weighted corpus (mostly English, some Spanish, German, code and numbers) every time you move a control. The base vocabulary is all 256 bytes, so there is no unknown token: any valid Unicode text encodes and decodes back exactly. Each merge takes the most frequent adjacent pair inside pretokens, adds it as one new token, and recounts. Ties break lexicographically by byte pair here; other implementations break ties by first sighting and produce a different, equally valid vocabulary with different IDs. The showpiece plate above runs the same training on your own text."
      >
        <Formula lines={[
          'vocab = 256 bytes + merges learned',
          'merge* = argmax over adjacent pairs of weighted count',
          'encode: repeatedly merge the lowest-rank pair present',
        ]} />
        <ControlBench label="Tokenizer">
          <Slider
            label="Merges kept (vocab = 256 + this)"
            value={mergeLimit}
            min={0}
            max={MAX_MERGES}
            step={16}
            onChange={setMergeLimit}
            help={`vocabulary ${vocab}`}
          />
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Digit pretoken chunk</span></span>
            <select
              value={String(digitChunk)}
              onChange={(e) => setDigitChunk(e.target.value === 'inf' ? Infinity : Number(e.target.value))}
              className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
            >
              <option value="1">1 digit (place value preserved)</option>
              <option value="3">up to 3 digits</option>
              <option value="inf">unlimited digit run</option>
            </select>
            <span className="nb-slider-help">Pretokenization is a hard boundary: merges never cross it, so this choice is baked into the vocabulary.</span>
          </label>
        </ControlBench>
        <Readouts
          items={[
            {
              label: 'First merges learned',
              value: firstMerges.map((h) => displayToken(h.token)).join('  '),
              detail: firstMerges.map((h) => `${displayToken(h.token)}×${h.pairCount}`).join(', '),
            },
            {
              label: 'Last merge kept',
              value: lastMerge ? `${displayToken(lastMerge.token)} (rank ${lastMerge.rank})` : 'none — pure bytes',
              detail: lastMerge
                ? `pair count ${lastMerge.pairCount} in training; early merges fire hundreds of times, late ones are near-glitch tokens`
                : 'every byte is its own token',
            },
            {
              label: 'Embedding table at hidden 4096',
              value: `${((vocab * 4096) / 1e6).toFixed(1)}M params`,
              detail: 'vocab × hidden; double it if the output head is untied. This is the price of every merge.',
            },
            {
              label: 'Rarest merges kept',
              value: rareMerges.map((h) => displayToken(h.token)).join('  ') || '—',
              detail: 'trained tokens this rare get few gradient updates and can behave like glitch tokens',
            },
          ]}
        />
        <Note label="Overlapping pairs">
          In &ldquo;aaa&rdquo; the pair (a, a) occurs twice, but one merge pass
          produces &ldquo;aa&rdquo; + &ldquo;a&rdquo; and saves only one token.
          Pair counts and tokens saved are different numbers; the training
          history on this page tracks both.
        </Note>
      </Plate>

      <Plate
        label="Encoding"
        title="Encoding replays merge ranks, it does not recount"
        note="Type anything. The text is pretokenized, split into bytes, and then the lowest-rank merge present is applied again and again. Frequencies in your text are irrelevant, and the result is not greedy longest-match: with the shipped vocabulary, 'tokenizer' encodes as token|iz|er by rank order, while longest-match would give token|ize|r. The merge list is the tokenizer."
      >
        <ControlBench label="Your text">
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Text to encode</span></span>
            <input
              value={text}
              maxLength={90}
              onChange={(e) => setText(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1.5 font-mono text-sm"
              aria-label="Text to encode"
            />
          </label>
        </ControlBench>
        <Readouts
          items={[
            { label: 'Pretokens', value: encoded.pieces.map((p) => displayToken(p)).join(' | ') || '(empty)', detail: 'merges never cross these boundaries' },
            {
              label: `BPE tokens (${encoded.tokens.length})`,
              value: chips(encoded.tokens),
              detail: `ids ${encoded.tokens.map((t) => tokenId(t, merges)).join(', ')}`,
            },
            {
              label: 'Greedy longest-match (different algorithm)',
              value: chips(greedy),
              detail: greedy.join('\u0000') === encoded.tokens.join('\u0000')
                ? 'agrees here — try "tokenizer" or "merges"'
                : 'disagrees: rank order, not length, decides',
            },
            {
              label: 'Round trip decode(encode(text))',
              value: roundTrips ? 'exact' : 'MISMATCH',
              detail: 'byte fallback guarantees this for valid Unicode, emoji and rare scripts included',
            },
            {
              label: 'Merges applied, in rank order',
              value: encoded.trace.slice(0, 10).map((t) => `#${t.rank} ${displayToken(t.token)}`).join('  ') || 'none',
              detail: encoded.trace.length > 10 ? `… ${encoded.trace.length} total` : `${encoded.trace.length} total`,
            },
          ]}
        />
      </Plate>

      <Plate
        label="Vocabulary size"
        title="Every merge buys shorter sequences with embedding rows"
        note="The sweep retrains once and truncates the merge list at each vocabulary size, then encodes the same held-out set. Compression gains shrink fast: the first 64 merges save far more held-out tokens than the next 256, while the embedding table grows linearly and most late merges never fire on held-out text at all. Bigger vocabulary is a trade, not a free win — and at real scale (32k–256k) the same curve decides."
      >
        {sweep.map((row) => (
          <BarTrack
            key={row.vocab}
            label={`vocab ${row.vocab}: held-out tokens`}
            value={`${row.heldoutTokens} tokens, ${fmt(row.bytesPerToken)} bytes/token, ${(row.embeddingParams / 1e6).toFixed(2)}M embedding params, ${Math.round(row.deadShare * 100)}% of merges unused here`}
            width={(row.heldoutTokens / sweep[0].heldoutTokens) * 100}
            tone={row.vocab === vocab ? 'accent' : 'warning'}
          />
        ))}
        <Readouts
          items={[
            {
              label: 'Marginal saving, last step',
              value: sweep.at(-1).savedPerThousandParams === null
                ? '—'
                : `${fmt(sweep.at(-1).savedPerThousandParams, 3)} tokens per 1k params`,
              detail: 'held-out tokens saved per thousand extra embedding parameters',
            },
            {
              label: 'Attention pairs scale with tokens²',
              value: `${sweep[0].heldoutTokens ** 2} → ${sweep.at(-1).heldoutTokens ** 2}`,
              detail: 'on this held-out set, pure bytes vs largest vocabulary shown',
            },
          ]}
        />
      </Plate>

      <Plate
        label="Fertility"
        title="The corpus decides whose text is cheap"
        note="Fertility is tokens per word. This toy corpus is English-heavy, so English held-out text is near one token per word while Spanish, German and especially unseen Finnish fragment several times more — the same text costs more context, more compute and often worse quality. Code fragments on punctuation, and emoji or rare-script characters fall back to raw UTF-8 bytes. A word-level tokenizer would be shorter still where it knows the words, and helpless where it does not."
      >
        <ControlBench label="Held-out sample">
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Sample</span></span>
            <select
              value={heldoutId}
              onChange={(e) => setHeldoutId(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
            >
              {HELDOUT.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
            </select>
            <span className="nb-slider-help">{heldout.text}</span>
          </label>
        </ControlBench>
        <Readouts
          items={[
            { label: 'BPE tokens', value: String(comparison.bpeTokens), detail: chips(comparison.tokens) },
            { label: 'Fertility', value: `${fmt(comparison.fertility.tokensPerWord)} tokens/word`, detail: `${fmt(comparison.fertility.bytesPerToken)} bytes/token` },
            { label: 'Byte tokens (no merges)', value: String(comparison.bytes), detail: `${comparison.codePoints} code points; bytes ≥ code points outside ASCII` },
            {
              label: 'Word tokens',
              value: String(comparison.words),
              detail: comparison.unknownWords
                ? `${comparison.unknownWords} of ${comparison.words} words unseen in training → <unk>, information lost`
                : 'all words seen in training — word level wins only inside its vocabulary',
            },
          ]}
        />
        {HELDOUT.map((h) => {
          const c = compareSchemes(h.text, merges, { digitChunk, mergeLimit });
          return (
            <BarTrack
              key={h.id}
              label={`${h.label} fertility`}
              value={`${fmt(c.fertility.tokensPerWord)} tokens/word`}
              width={Math.min(100, (c.fertility.tokensPerWord / 7) * 100)}
              tone={h.id === heldoutId ? 'accent' : 'warning'}
            />
          );
        })}
      </Plate>

      <Plate
        label="Boundaries"
        title="Whitespace and digits are tokenization decisions"
        note="A single leading space attaches to the following word, so 'hello' and '␣hello' are different tokens, and a double space breaks the pattern entirely. Newlines are their own pretokens. Digits show the same trap: with unlimited digit runs, merges learn chunks like '23456' that misalign place value across numbers; chunking digits to at most three, or one, keeps alignment consistent at the cost of more tokens. Change the digit chunk control above and watch '1234567' change."
      >
        <Readouts
          items={[
            ...whitespace.map(({ sample, pieces, tokens }) => ({
              label: JSON.stringify(sample),
              value: chips(tokens),
              detail: `pretokens: ${pieces.map((p) => displayToken(p)).join(' | ')}`,
            })),
            ...numbers.map(({ sample, tokens }) => ({
              label: sample,
              value: chips(tokens),
              detail: `${tokens.length} tokens`,
            })),
            {
              label: 'Text spelling a special token',
              value: chips(special.tokens),
              detail: 'ordinary text never produces a reserved special ID; specials are inserted by the harness, not parsed from text',
            },
          ]}
        />
        <NoteRow>
          <Note label="Glitch tokens">
            Merges learned from rare or junk substrings create tokens the model
            barely trains on. They sit in the vocabulary, cost an embedding
            row, and can produce strange behaviour when they do appear. The
            rarest merges readout above is this effect at toy scale.
          </Note>
          <Note label="Determinism is not portability">
            Same merges, same text, same tokens — always. But a different
            tie-break, pretoken regex or normalization gives a different
            tokenizer whose IDs mean nothing to a model trained with another.
            The vocabulary, merges and pretokenization ship together or not
            at all.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          &ldquo;A token is roughly a word, and a bigger vocabulary is always
          better.&rdquo; On this page English runs near one token per word
          only because the corpus paid for it; Finnish pays several times
          more, digits and spaces follow rules of their own, and each extra
          merge past the first few dozen buys almost no compression while
          adding embedding rows and rare, undertrained tokens. BPE is a
          compression budget allocated by pair frequency — spend it where
          your text actually is.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/tokenization">Tokenization</a> ·{' '}
          <a className="font-bold underline" href="/animation/embeddings">Embeddings</a> ·{' '}
          <a className="font-bold underline" href="/animation/clip-encoder">CLIP encoder</a> ·{' '}
          <a className="font-bold underline" href="/animation/t5-encoder">T5 encoder</a> ·{' '}
          <a className="font-bold underline" href="/animation/transformer-token-generation">Token generation</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="tokenizer-bpe" title="BPE tokenizer check" />
    </div>
  );
}
