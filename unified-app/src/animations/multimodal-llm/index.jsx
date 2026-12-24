import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  OBJECTS, alignmentCurve, evaluateConnector, forgettingCurve,
  patchTokens, priorSweep, sequenceCost, stageAccounting,
} from './multimodalModel';

const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const GRIDS = [16, 24, 48, 72];
const CONNECTORS = [
  ['projector', 'MLP projector'],
  ['pooling', 'Pooling + projector'],
  ['qformer', 'Q-Former / resampler'],
  ['cross', 'Cross-attention'],
];

export default function MultimodalLlmAnimation() {
  const [gridStep, setGridStep] = useState(1);
  const [connector, setConnector] = useState('projector');
  const [queries, setQueries] = useState(32);
  const [pool, setPool] = useState(2);
  const [prior, setPrior] = useState(2);
  const [details, setDetails] = useState(48);

  const grid = GRIDS[gridStep];
  const rows = useMemo(() => CONNECTORS.map(([id, label]) => ({
    id, label, ...evaluateConnector({ grid, connector: id, queries, pool, details }),
  })), [grid, queries, pool, details]);
  const current = rows.find((r) => r.id === connector);
  const sweepSmall = useMemo(() => priorSweep({ size: 1 / 28, grid }), [grid]);
  const sweepLarge = useMemo(() => priorSweep({ size: 1 / 3, grid }), [grid]);
  const align = useMemo(() => alignmentCurve({}), []);
  const forget = useMemo(() => forgettingCurve({}), []);
  const stages = useMemo(() => stageAccounting({}), []);

  const tiling = [
    ['224px, patch 14', patchTokens({ resolution: 224 })],
    ['336px, patch 14', patchTokens({ resolution: 336 })],
    ['672px (2x2 tiles of 336)', patchTokens({ resolution: 336, tiles: 4 })],
    ['2x2 tiles + thumbnail', patchTokens({ resolution: 336, tiles: 4, thumbnail: true })],
    ['1008px native, patch 14', patchTokens({ resolution: 1008 })],
  ];

  return (
    <div className="space-y-6">
      <Plate
        label="The connector"
        title="The image becomes tokens, and the connector decides what survives"
        note="A vision-language model is three parts: a vision encoder that cuts the image into patch tokens, a connector that translates those tokens into the language model's space, and the language model itself. This page owns the middle part. The toy is a seeded synthetic scene with planted objects of known size; patch coverage, token counts and costs are exact arithmetic, and the reader that turns surviving evidence into an answer is a labelled stand-in, not a trained model. The question in every measurement asks about one of the scene's details, so a connector that dropped that detail can only guess from the language prior."
      >
        <Formula lines={[
          'patch tokens N = (resolution / patch)^2 per tile; tiling multiplies N, attention pairs grow as (N + text)^2',
          'object smaller than a patch: strongest patch signal = covered fraction of that patch, at best (size/patch)^2',
          'projector: N tokens in sequence · pooling: N/m^2, signal diluted m^2 · Q-Former: Q tokens, at most Q details carried',
          'answer ~ sigmoid(evidence gain x surviving coverage - language prior)',
        ]} />
        <ControlBench label="Encoder and connector">
          <Slider label="Patch grid" value={gridStep} min={0} max={GRIDS.length - 1} step={1} onChange={setGridStep} format={() => `${grid}x${grid}`} help={`${grid * grid} patch tokens before the connector`} />
          <Slider label="Resampler queries Q" value={queries} min={8} max={128} step={8} onChange={setQueries} />
          <Slider label="Pooling block" value={pool} min={2} max={4} step={1} onChange={setPool} format={(v) => `${v}x${v}`} />
          <Slider label="Details in scene" value={details} min={8} max={160} step={8} onChange={setDetails} help="distinct things a question might ask about" />
        </ControlBench>
        <div className="flex flex-wrap gap-2">
          {CONNECTORS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={connector === id}
              onClick={() => setConnector(id)}
              className={`rounded border px-3 py-1 text-sm ${connector === id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <Readouts items={[
          { label: 'Visual tokens in sequence', value: current.plan.inSequence ? current.plan.visualTokens.toLocaleString() : '0 (cross-attended)', detail: current.plan.note },
          { label: 'Detail recall bound', value: pct(current.plan.detailRecall, 0), detail: `of ${details} details can reach the LLM` },
          { label: 'Visual KV cache', value: `${(current.cost.visualKvBytes / 1e6).toFixed(1)} MB`, detail: '32 layers, 8 KV heads, fp16' },
        ]} />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Connector</th><th className="py-1 pr-4">Tokens</th>
                {OBJECTS.map((o) => <th key={o.id} className="py-1 pr-4">{o.label}</th>)}
              </tr>
            </thead>
            <tbody className="font-mono">
              {rows.map((row) => (
                <tr key={row.id} className={`border-b border-slate-200 ${row.id === connector ? 'font-semibold' : ''}`}>
                  <td className="py-1 pr-4 font-sans">{row.label}</td>
                  <td className="py-1 pr-4">{row.plan.inSequence ? row.plan.visualTokens.toLocaleString() : `${row.plan.visualTokens} (side)`}</td>
                  {OBJECTS.map((o) => <td key={o.id} className="py-1 pr-4">{pct(row.byObject[o.id].rate)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="Reading the table">
          At the default 24x24 grid the projector answers the small-object
          question {pct(rows[0].byObject.small.rate, 0)} of the time and the
          glyph question only {pct(rows[0].byObject.glyph.rate, 0)} — the
          glyph stroke covers about {pct(rows[0].byObject.glyph.meanCoverage, 0)} of
          its strongest patch, so the evidence is diluted before any
          language model sees it. Pooling quarters the tokens and roughly
          halves small-object accuracy; large objects barely notice.
          The Q-Former row is capped by counting, not by vision: with
          {' '}{queries} queries and {details} details, at most
          {' '}{pct(Math.min(1, queries / details), 0)} of details can be
          carried, however sharp the encoder is. Raise Q past the detail
          count and the cap lifts; the sequence cost stays fixed, which
          is the whole point of a resampler at high resolution.
        </Note>
      </Plate>

      <Plate
        label="Resolution and tiling"
        title="Fine detail is bought with tokens, quadratically"
        note="OCR and small objects fail at 336px not because the language model is weak but because a glyph stroke is a few percent of one patch. The fixes all spend tokens: higher native resolution, or tiling the image into crops each encoded at base resolution (plus a thumbnail for global layout). Attention pairs and KV cache grow with the square and the first power of sequence length respectively, so the connector choice above decides whether that spend lands in the text sequence at all."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Encoding</th><th className="py-1 pr-4">Visual tokens</th>
                <th className="py-1 pr-4">Attention pairs (with 128 text)</th><th className="py-1">Visual KV</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {tiling.map(([label, tokens]) => {
                const cost = sequenceCost({ visualTokens: tokens });
                return (
                  <tr key={label} className="border-b border-slate-200">
                    <td className="py-1 pr-4 font-sans">{label}</td>
                    <td className="py-1 pr-4">{tokens.toLocaleString()}</td>
                    <td className="py-1 pr-4">{(cost.attentionPairs / 1e6).toFixed(2)}M</td>
                    <td className="py-1">{(cost.visualKvBytes / 1e6).toFixed(0)} MB</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="space-y-2">
          {GRIDS.map((g) => {
            const e = evaluateConnector({ grid: g, connector: 'projector' });
            return (
              <BarTrack
                key={g}
                label={`${g}x${g} grid (${(g * g).toLocaleString()} tokens) — small object / glyph`}
                value={`${pct(e.byObject.small.rate, 0)} / ${pct(e.byObject.glyph.rate, 0)}`}
                width={e.byObject.small.rate * 100}
              />
            );
          })}
        </div>
        <Note label="The trade">
          Going from a 16x16 to a 48x48 grid takes the small object from
          about half to nearly always, and the glyph from hopeless to
          coin-flip; 72x72 is what makes text strokes legible in this
          toy. That is 25x the visual tokens of the 16x16 grid. Tiling
          buys the same patch density with a fixed encoder, at the price
          of objects split across tile boundaries and a thumbnail that
          must carry global layout. A resampler caps the sequence cost
          but reintroduces the detail-counting bound from the first plate.
        </Note>
      </Plate>

      <Plate
        label="Grounding"
        title="When evidence is thin, the language prior answers instead"
        note="Hallucination in a vision-language model is often just the prior winning: the question suggests a typical object, the image evidence for or against it is weak after patch dilution and compression, and the fluent answer follows the text. The sweep holds the image fixed and strengthens a conflicting prior. Correct-when-present falls; yes-when-absent — the hallucination rate — rises on the same knob. Large objects resist because their coverage, hence evidence, is saturated."
      >
        <ControlBench label="Prior conflict">
          <Slider label="Language prior strength" value={prior} min={0} max={5} step={0.5} onChange={setPrior} format={(v) => v.toFixed(1)} help="how strongly the question expects the typical answer" />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Prior</th><th className="py-1 pr-4">Small object: correct when present</th>
                <th className="py-1 pr-4">Large object: correct when present</th><th className="py-1">Hallucination: yes when absent</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {sweepSmall.map((row, i) => (
                <tr key={row.prior} className={`border-b border-slate-200 ${row.prior === prior ? 'font-semibold' : ''}`}>
                  <td className="py-1 pr-4">{row.prior.toFixed(0)}</td>
                  <td className="py-1 pr-4">{pct(row.correctWhenPresent)}</td>
                  <td className="py-1 pr-4">{pct(sweepLarge[i].correctWhenPresent)}</td>
                  <td className="py-1">{pct(row.hallucinationWhenAbsent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="What fixes it">
          Anything that raises surviving evidence: resolution, less
          pooling, a connector that keeps the relevant patch. Anything
          that weakens the prior's vote: training with absent-object and
          counterfactual questions, where the typical answer is wrong.
          Prompting alone moves along this curve; it does not change the
          evidence term. A model that answers small-object questions
          confidently at low resolution is reporting its prior, and the
          absent column is the price.
        </Note>
      </Plate>

      <Plate
        label="Training stages"
        title="Freeze first: alignment is a small problem, forgetting is not"
        note="The standard recipe trains in stages. First only the connector, on image-caption pairs, with encoder and LLM frozen — the connector learns to translate vision features into a space the LLM already reads. Then instruction tuning unfreezes the LLM (often keeping vision frozen), and only sometimes is everything trained. The alignment toy is exact ridge regression onto a rotated target space; the forgetting toy is a labelled stand-in where full fine-tuning drifts text embeddings the text task never asked to move."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Stage</th><th className="py-1 pr-4">Frozen</th>
                <th className="py-1 pr-4">Trainable</th><th className="py-1">Adam state + grads</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {stages.map((s) => (
                <tr key={s.id} className="border-b border-slate-200">
                  <td className="py-1 pr-4 font-sans">{s.label}</td>
                  <td className="py-1 pr-4 font-sans">{s.frozen}</td>
                  <td className="py-1 pr-4">{(s.trainable / 1e9).toFixed(2)}B</td>
                  <td className="py-1">{(s.optimizerBytes / 1e9).toFixed(1)} GB</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-2">
          {align.map((row) => (
            <BarTrack
              key={row.pairs}
              label={`Alignment pairs ${row.pairs} — projector test MSE per dim`}
              value={row.msePerDim.toFixed(3)}
              width={Math.min(100, row.msePerDim * 220)}
              tone="warn"
            />
          ))}
          {forget.map((row) => (
            <BarTrack
              key={row.drift}
              label={`LLM embedding drift ${row.drift.toFixed(2)} — text-only retrieval`}
              value={pct(row.textAccuracy)}
              width={row.textAccuracy * 100}
            />
          ))}
        </div>
        <Note label="Why the order matters">
          The projector has about {(stages[0].projector / 1e6).toFixed(0)}M
          parameters and the alignment error is near its noise floor
          within a few dozen pairs per dimension in the toy — translation
          is cheap because both sides already know their own modality.
          Unfreezing the LLM is where capability and damage both live:
          instruction following needs it, and the drift rows show text
          retrieval paying for updates it never requested. Freezing is
          not caution for its own sake; it is choosing which parameters
          are allowed to forget.
        </Note>
        <Note label="Check yourself">
          A model reads documents badly at 336px. A colleague proposes a
          bigger language model. What does this page predict, and what
          is the cheaper test? Answer: the glyph evidence is diluted to
          a few percent of a patch before the LLM runs, so a bigger LLM
          mostly gets a stronger prior over the same thin evidence —
          hallucination column, not accuracy. The cheap test is
          resolution or tiling: if accuracy jumps with patch density,
          the bottleneck was the connector input, not the reader.
        </Note>
        <Note label="Siblings">
          This page owns the vision-language connector. clip-encoder
          covers contrastive image-text alignment, omni-multimodal
          architectures the token budgets when audio and video join,
          qwen-multimodal-moe one family's routed design, embeddings
          the token space being translated into, and attention-masks
          how visual and text tokens may attend to each other.
        </Note>
      </Plate>

      <AssessmentPanel lessonId="multimodal-llm" title="Multimodal LLM check" />
    </div>
  );
}
