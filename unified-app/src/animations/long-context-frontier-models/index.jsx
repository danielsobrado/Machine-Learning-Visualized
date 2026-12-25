import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  CONFIGS, attentionMacs, effectiveLength, extrapolationRows, kvBytes,
  positionSweep, promptCacheCost, ragCrossover, retrievalRate,
} from './longContextModel';

const pct = (x, d = 0) => `${(x * 100).toFixed(d)}%`;
const gib = (bytes) => (bytes == null ? 'undisclosed' : `${(bytes / 1024 ** 3).toFixed(2)} GiB`);
const tmac = (x) => (x == null ? 'undisclosed' : `${(x / 1e12).toFixed(1)} TMACs`);

export default function LongContextFrontierModels() {
  const [tokensPow, setTokensPow] = useState(12); // 4096 toy positions
  const [position, setPosition] = useState(0.5);
  const [similar, setSimilar] = useState(0.02);
  const [needles, setNeedles] = useState(3);
  const [contextPow, setContextPow] = useState(17); // 131072
  const [corpusPow, setCorpusPow] = useState(18); // 262144
  const [topK, setTopK] = useState(8);
  const [questions, setQuestions] = useState(20);

  const tokens = 2 ** tokensPow;
  const context = 2 ** contextPow;
  const corpus = 2 ** corpusPow;

  const positions = useMemo(
    () => positionSweep({ tokens, similarShare: similar, trials: 40 }),
    [tokens, similar],
  );
  const lengths = useMemo(
    () => effectiveLength({ position, similarShare: similar, trials: 32, threshold: 0.5 }),
    [position, similar],
  );
  const multi = useMemo(() => [1, 2, 3, 5].map((n) => ({
    n, ...retrievalRate({ tokens, position, needles: n, similarShare: similar, trials: 40 }),
  })), [tokens, position, similar]);
  const rag = useMemo(
    () => ragCrossover({ corpusTokens: corpus, topK, similarShare: similar }),
    [corpus, topK, similar],
  );
  const cache = useMemo(() => promptCacheCost({
    prefixTokens: context, suffixTokens: 500, questions,
  }), [context, questions]);
  const extra = useMemo(() => extrapolationRows(8192), []);

  return (
    <div className="space-y-6">
      <Plate
        label="Effective vs advertised"
        title="The window fits the needle long after attention stops finding it"
        note="An advertised context length is a capacity claim: the input fits and positions exist. Effective length is a retrieval claim: evidence at a given depth, among given distractors, actually wins attention. Below is a seeded attention toy — one query at the end, a planted needle key, random keys, semantic near-misses, and a planted primacy-plus-recency position bias standing in for what training produces. Scores, softmax mass and success (needle outranks every distractor) are computed exactly from those keys. It is a mechanism demonstration, not a measurement of any named model; real effective lengths must be measured per model and task."
      >
        <Formula lines={[
          'score = q·k + position bias(depth)     success: needle score > every distractor',
          'effective length = largest L with success ≥ threshold, at stated depth and distractor load',
        ]} />
        <ControlBench label="Toy context">
          <Slider label="Toy positions" value={tokensPow} min={9} max={15} step={1} onChange={setTokensPow} format={() => tokens.toLocaleString()} />
          <Slider label="Needle depth" value={position} min={0.02} max={0.98} step={0.02} onChange={setPosition} format={(v) => pct(v)} />
          <Slider label="Similar distractors" value={similar} min={0} max={0.1} step={0.005} onChange={setSimilar} format={(v) => pct(v, 1)} help="share of positions that are semantic near-misses" />
        </ControlBench>
        {positions.map((row) => (
          <BarTrack
            key={row.position}
            label={`Depth ${pct(row.position)} — success, needle mass ${pct(row.needleMass, 1)}`}
            value={pct(row.successRate)}
            width={row.successRate * 100}
            tone={row.position === 0.5 ? 'warning' : 'accent'}
          />
        ))}
        <Readouts items={[
          { label: 'Middle vs edge', value: `${pct(positions[3].successRate)} vs ${pct(positions[6].successRate)}`, detail: 'same needle, same length; only depth moves' },
          { label: 'Effective length at this depth', value: lengths.effective ? `${lengths.effective.toLocaleString()} toy positions` : 'below 512', detail: 'largest swept length keeping success ≥ 50%' },
          { label: 'No similar distractors', value: 'success jumps', detail: 'set the slider to 0: random keys rarely beat a planted needle; near-misses do' },
        ]} />
        <Note label="Why length alone degrades retrieval">
          Nothing in the toy gets worse per token as length grows.
          The maximum of more distractor scores simply rises, and
          softmax mass is shared among more near-misses. That is
          enough: at the middle depth, success falls from about
          72% at 512 positions to about 7% at 32,768, while a
          needle at the very end stays near 75–97%. A single
          needle test at one depth therefore certifies almost
          nothing about the window.
        </Note>
      </Plate>

      <Plate
        label="Multi-needle and distractors"
        title="More evidence can mean less success"
        note="Real tasks rarely need one fact. They need several, all of them, which is a conjunction: every needle must beat every distractor. Adding needles raises total needle attention mass while lowering the chance that all of them survive, because the weakest needle sets the margin. Semantic distractors — passages about the same entity with a different value — are the hard case, not random text."
      >
        <ControlBench label="Evidence count">
          <Slider label="Needles required" value={needles} min={1} max={5} step={1} onChange={setNeedles} format={(v) => `${v}`} />
        </ControlBench>
        {multi.map((row) => (
          <BarTrack
            key={row.n}
            label={`${row.n} needle${row.n > 1 ? 's' : ''} — all found, total needle mass ${pct(row.needleMass, 1)}`}
            value={pct(row.successRate)}
            width={row.successRate * 100}
            tone={row.n === needles ? 'warning' : 'accent'}
          />
        ))}
        <Note label="Evaluation consequence">
          Report success by depth, distractor similarity and
          number of required facts, not one average. An average
          over easy depths hides the middle exactly where long
          documents put most of their content.
        </Note>
      </Plate>

      <Plate
        label="Accounting from disclosed configs"
        title="Prefill is quadratic, KV is linear, decode re-reads all of it"
        note="These rows are arithmetic from published config.json files checked 2026-12-24, the same sources as the frontier-architecture lesson. The closed model publishes no architecture, so its row is undisclosed rather than a rumoured number. Note the config context is not always the advertised context: scaling methods and serving settings sit between the two, which is another reason to measure effective length instead of reading it off a headline."
      >
        <ControlBench label="Sequence length">
          <Slider label="Context tokens" value={contextPow} min={13} max={20} step={1} onChange={setContextPow} format={() => context.toLocaleString()} />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4">Model</th><th className="py-1 pr-4">Config context</th>
                <th className="py-1 pr-4">KV cache</th><th className="py-1 pr-4">Prefill attention</th>
                <th className="py-1 pr-4">Decode attention / token</th><th className="py-1">KV read / token</th>
              </tr>
            </thead>
            <tbody>
              {CONFIGS.map((config) => {
                const macs = attentionMacs(config, context);
                return (
                  <tr key={config.id}>
                    <td className="py-1 pr-4">{config.name} ({config.kind})</td>
                    <td className="py-1 pr-4">{config.configContext?.toLocaleString() ?? 'undisclosed'}</td>
                    <td className="py-1 pr-4">{gib(kvBytes(config, context))}</td>
                    <td className="py-1 pr-4">{tmac(macs?.prefill)}</td>
                    <td className="py-1 pr-4">{macs ? `${(macs.decodePerToken / 1e9).toFixed(1)} GMACs` : 'undisclosed'}</td>
                    <td className="py-1">{gib(macs?.kvReadPerDecodeToken)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Readouts items={[
          { label: 'Doubling context', value: 'prefill ×4, KV ×2', detail: 'causal pairs grow quadratically; cache and decode reads grow linearly' },
          { label: 'Sliding layers', value: 'stop growing', detail: 'gpt-oss half its layers cap at a 128-token window, so its cache grows at half rate' },
          { label: 'MLA latent', value: '576 numbers/token/layer', detail: 'DeepSeek-V3 caches a latent plus RoPE key instead of per-head K and V' },
        ]} />
      </Plate>

      <Plate
        label="Prompt caching and extrapolation"
        title="Caching saves prefill, not memory; longer than training is mostly unseen distances"
        note="A shared prefix — system prompt, document, codebase — can be prefilled once and reused across questions. That removes repeated quadratic prefill work. It does not shrink the KV cache that must stay resident, and decode still re-reads the whole cache for every generated token. Separately, extending past the training length means most causal pairs sit at relative distances never trained; position interpolation compresses angles to fit, trading neighbour resolution for range."
      >
        <ControlBench label="Repeated questions">
          <Slider label="Questions on one prefix" value={questions} min={1} max={100} step={1} onChange={setQuestions} format={(v) => `${v}`} />
        </ControlBench>
        <Readouts items={[
          { label: 'Prefill pairs saved', value: pct(cache.prefillSavedShare, 1), detail: `${context.toLocaleString()}-token prefix, 500-token question suffix` },
          { label: 'Total pairs saved incl. decode', value: pct(cache.totalSavedShare, 1), detail: 'decode re-reads the cache every output token, cached or not' },
          { label: 'KV memory saved', value: 'none', detail: 'the prefix cache is the memory; reuse is why it is kept' },
        ]} />
        {extra.map((row) => (
          <BarTrack
            key={row.factor}
            label={`${row.factor}× training length (${row.tokens.toLocaleString()}) — pairs at unseen distances`}
            value={pct(row.unseenShare)}
            width={row.unseenShare * 100}
            tone={row.factor >= 4 ? 'warning' : 'accent'}
          />
        ))}
        <Note label="Reading extrapolation claims">
          At 4× the training length, 56% of causal pairs are at
          relative distances the model never trained on; at 16×,
          88%. Scaling methods make those distances representable.
          Whether the model uses them well is the effective-length
          question again, answered by measurement at depth.
        </Note>
      </Plate>

      <Plate
        label="Chunking and RAG crossover"
        title="Retrieval trades a hard reading problem for a recall problem"
        note="Full context asks attention to find evidence among everything. RAG asks a retriever to put the gold chunk in the top-k, then asks the reader to find it among k chunks. Both stages are computed here on the same corpus: full-context success from the toy (corpus scaled 16:1 into toy positions, labelled), RAG success as recall@k times reader success. Neither stage sees the answer. Chunking is what makes the trade available: smaller chunks raise recall precision and cut reader tokens, but can split evidence across boundaries."
      >
        <ControlBench label="Corpus and retrieval">
          <Slider label="Corpus tokens" value={corpusPow} min={15} max={20} step={1} onChange={setCorpusPow} format={() => corpus.toLocaleString()} />
          <Slider label="Chunks retrieved (k)" value={topK} min={1} max={32} step={1} onChange={setTopK} format={(v) => `${v}`} />
        </ControlBench>
        <BarTrack label="Full context — needle found" value={pct(rag.fullSuccess)} width={rag.fullSuccess * 100} tone="warning" />
        <BarTrack label={`RAG recall@${topK} of ${rag.chunks.toLocaleString()} chunks`} value={pct(rag.recall)} width={rag.recall * 100} />
        <BarTrack label="RAG reader success given recall" value={pct(rag.readerSuccess)} width={rag.readerSuccess * 100} />
        <BarTrack label="RAG end to end" value={pct(rag.ragSuccess)} width={rag.ragSuccess * 100} tone="warning" />
        <Readouts items={[
          { label: 'Reader tokens', value: rag.readerTokens.toLocaleString(), detail: `${pct(rag.tokenRatio, 2)} of the corpus per question` },
          { label: 'Where RAG loses', value: 'recall ceiling', detail: 'evidence outside top-k cannot be recovered by a longer window' },
          { label: 'Where full context loses', value: 'distractor maximum', detail: 'and pays quadratic prefill plus linear KV on every question' },
        ]} />
        <NoteRow>
          <Note label="Check question">
            A vendor advertises 1M tokens and a needle test at
            90% depth. What three measurements decide whether to
            replace RAG with full context for your documents?
            Success at middle depths with similar distractors and
            all required facts; end-to-end accuracy against your
            recall@k ceiling; and cost per question including
            prefill, KV residency and decode reads, with and
            without prefix caching. The headline length answers
            none of them.
          </Note>
          <Note label="Cluster">
            <a className="font-bold underline" href="/animation/positional-encoding">Positional encoding</a> ·{' '}
            <a className="font-bold underline" href="/animation/rag">RAG</a> ·{' '}
            <a className="font-bold underline" href="/animation/efficient-llm-serving">Efficient serving</a> ·{' '}
            <a className="font-bold underline" href="/animation/multi-head-latent-attention">MLA</a> ·{' '}
            <a className="font-bold underline" href="/animation/frontier-llm-architecture-overview">Frontier architectures</a>
          </Note>
        </NoteRow>
      </Plate>

      <AssessmentPanel lessonId="long-context-frontier-models" title="Long-context systems check" />
    </div>
  );
}
