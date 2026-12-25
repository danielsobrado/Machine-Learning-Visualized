import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  CHECKED, PRESETS, ROUTING_DEFAULTS, TOKENS, accountingFor, clampTopK,
  combinations, distillToy, epForPreset, presetById, presetRouting, simulate,
} from './frontierMoeModel.js';

const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;
const B = (v) => (v === null || v === undefined ? 'undisclosed' : `${v.toFixed(v < 1 ? 3 : 1)}B`);
const undisclosed = (v) => v ?? 'undisclosed';

function Choice({ label, options, value, onChange }) {
  return (
    <div>
      <span className="nb-label">{label}</span>
      <div className="mt-1 flex flex-wrap gap-1">
        {options.map((option) => (
          <button
            key={String(option.id)}
            type="button"
            aria-pressed={value === option.id}
            onClick={() => onChange(option.id)}
            className={`rounded border px-2 py-1 text-sm font-bold ${value === option.id
              ? 'border-orange-600 bg-orange-600 text-white'
              : 'border-slate-300 bg-white text-slate-700'}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function FrontierMoeSystems() {
  const [presetId, setPresetId] = useState('deepseek-v3');
  const preset = presetById(presetId);
  const routing0 = presetRouting(preset);
  const [topK, setTopK] = useState(8);
  const [shared, setShared] = useState(1);
  const [gamma, setGamma] = useState(ROUTING_DEFAULTS.gamma);
  const [capacityFactor, setCapacityFactor] = useState(ROUTING_DEFAULTS.capacityFactor);
  const [skew, setSkew] = useState(ROUTING_DEFAULTS.skew);
  const [gpus, setGpus] = useState(8);
  const [bandwidth, setBandwidth] = useState(100); // GB/s
  const [latencyUs, setLatencyUs] = useState(5);
  const [alpha, setAlpha] = useState(0.6);
  const [temperature, setTemperature] = useState(2);

  // Selecting a preset restores its own routing shape — including the
  // toy's top-2, no shared expert — never another model's.
  const choosePreset = (id) => {
    setPresetId(id);
    const shape = presetRouting(presetById(id));
    if (shape) {
      setTopK(shape.topK);
      setShared(shape.shared);
    }
  };

  const acct = useMemo(
    () => accountingFor(preset, { topK, shared }),
    [preset, topK, shared],
  );
  const ep = useMemo(
    () => epForPreset(preset, { topK, gpus, bandwidthGBs: bandwidth, latencyUs }),
    [preset, topK, gpus, bandwidth, latencyUs],
  );
  const toy = useMemo(
    () => simulate({ ...ROUTING_DEFAULTS, gamma, capacityFactor, skew }),
    [gamma, capacityFactor, skew],
  );
  const unbalanced = useMemo(() => simulate({ ...ROUTING_DEFAULTS, gamma: 0 }), []);
  const balanced = useMemo(() => simulate({ ...ROUTING_DEFAULTS, gamma: 3 }), []);
  const distill = useMemo(() => distillToy({ alpha, temperature }), [alpha, temperature]);
  const shownLoads = useMemo(
    () => toy.loads.map((load, e) => ({ load, kept: toy.kept[e], e }))
      .sort((a, b) => b.load - a.load).slice(0, 12),
    [toy],
  );
  const qwen = presetById('qwen3-235b');
  const epTop8 = epForPreset(qwen, { topK: 8 });
  const epTop1 = epForPreset(qwen, { topK: 1 });

  return (
    <div className="nb-lesson">
      <Plate
        label="Frontier MoE systems"
        title="Three design points, one accounting"
        note={`Every parameter figure below is rebuilt from published configs (checked ${CHECKED}) with the same paramBreakdown as the architecture overview lesson — embeddings, attention, dense layers and every expert layer counted, so totals land on the vendors' reported numbers instead of near them. Routing behaviour comes from the MoE lesson's seeded toy (${TOKENS.toLocaleString()} tokens, known ground truth), labelled as a toy. What a vendor has not disclosed is printed as undisclosed.`}
      >
        <ControlBench label="Preset">
          <Choice
            label="Model"
            value={presetId}
            onChange={choosePreset}
            options={PRESETS.map((p) => ({ id: p.id, label: p.name }))}
          />
          {routing0 && (
            <>
              <Slider
                label="Routed experts per token (top-k)"
                value={clampTopK(topK, routing0.experts)}
                min={1}
                max={routing0.experts}
                step={1}
                onChange={(v) => setTopK(clampTopK(v, routing0.experts))}
                format={(v) => `${v} of ${routing0.experts}`}
                help="Counterfactual: same published dimensions, wider or narrower routing. Clamped at the expert count."
              />
              <Slider
                label="Shared experts"
                value={shared}
                min={0}
                max={2}
                step={1}
                onChange={setShared}
                format={(v) => `${v}`}
                help="Always-on experts every token uses, on top of the routed top-k."
              />
            </>
          )}
        </ControlBench>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-left">
                <th className="py-2 pr-3">Model</th>
                <th className="py-2 pr-3">Layers</th>
                <th className="py-2 pr-3">Experts</th>
                <th className="py-2 pr-3">Computed total / active</th>
                <th className="py-2 pr-3">Active share</th>
                <th className="py-2 pr-3">Reported</th>
                <th className="py-2">Balancer</th>
              </tr>
            </thead>
            <tbody>
              {PRESETS.map((p) => (
                <tr key={p.id} className="border-b border-slate-200">
                  <td className="py-2 pr-3 font-semibold">{p.name}</td>
                  <td className="py-2 pr-3 tabular-nums">
                    {p.config
                      ? `${p.config.layers} (${p.config.denseLayers} dense + ${p.config.moeLayers} MoE)`
                      : 'undisclosed'}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">
                    {p.config
                      ? `${p.config.experts} + ${p.config.sharedExperts} shared, top-${p.config.topK}`
                      : 'undisclosed'}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">
                    {p.breakdown ? `${B(p.breakdown.total)} / ${B(p.breakdown.active)}` : 'undisclosed'}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">
                    {p.breakdown ? pct(p.breakdown.activeShare, 2) : 'undisclosed'}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">
                    {p.reported.totalB
                      ? `${p.reported.totalB}B / ${p.reported.activeB}B`
                      : 'undisclosed'}
                  </td>
                  <td className="py-2">{undisclosed(p.notes.balancer)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs leading-5 text-slate-600">
          Sources: {PRESETS.filter((p) => p.config).map((p) => `${p.name} — ${p.source}`).join('; ')}.
          Active includes embedding + lm_head, which some vendors exclude; that convention gap is why
          computed active sits slightly above reported. Norms and biases are rounding.
        </p>

        {acct ? (
          <Readouts items={[
            {
              label: `${preset.name} at top-${acct.topK} + ${acct.shared} shared`,
              value: `${B(acct.active)} active`,
              detail: `${pct(acct.activeShare, 2)} of ${B(acct.total)} total — the share used per token, not saved`,
            },
            {
              label: 'Inactive expert mass',
              value: B(acct.inactiveExperts),
              detail: 'stored and resident, skipped by this token',
            },
            {
              label: 'Weights in bf16',
              value: `${(acct.total * 2).toFixed(0)} GB`,
              detail: 'sparsity cuts FLOPs, not memory',
            },
            {
              label: 'Expert combinations per layer',
              value: combinations(routing0.experts, acct.topK).toExponential(2),
              detail: `C(${routing0.experts}, ${acct.topK}) routed sets a token can pick`,
            },
          ]} />
        ) : (
          <p className="mt-3 text-sm leading-6 text-slate-700">
            No config is published for a closed frontier model, so there is no honest total, active
            count or expert shape to show. Any figure in a blog post is a rumour; this page prints
            undisclosed instead.
          </p>
        )}

        <NoteRow>
          <Note label="Design points" title="Sparsity three ways">
            <p>
              DeepSeek-V3: {presetById('deepseek-v3').notes.designPoint}. Qwen3-235B:{' '}
              {qwen.notes.designPoint}. Maverick: {presetById('llama4-maverick').notes.designPoint}.
              Same bargain — dense-class compute, far larger memory — reached by granularity,
              loss-side balancing, or layer alternation.
            </p>
          </Note>
          <Note label="Reading the share" title="5.58% is used, not saved">
            <p>
              The active share is the fraction of parameters a token touches. Calling it
              “compute saved” inverts it: V3 spends about 5.58% of a same-size dense model's
              weight FLOPs per token, and pays for the other 94% in resident memory and routing.
            </p>
          </Note>
        </NoteRow>
      </Plate>

      <Plate
        label="1 · Balancing"
        title="Bias correction vs auxiliary loss, measured on a seeded toy"
        note={`Seeded toy from the MoE lesson: ${TOKENS.toLocaleString()} tokens from 6 latent domains, 32 experts, top-2, capacity = mean load. Experts are not semantic departments — measured purity (dominant-domain share of an expert's kept tokens) is ${pct(toy.purity)} at the current settings, a soft partition, not a maths desk and a code desk.`}
      >
        <ControlBench label="Router controls">
          <Slider label="Bias correction γ" value={gamma} min={0} max={3} step={0.1}
            onChange={setGamma} format={(v) => v.toFixed(1)}
            help="Aux-loss-free balancing (DeepSeek): after each batch, overloaded experts get a routing-score penalty. Gate weights and the main loss are untouched." />
          <Slider label="Capacity factor" value={capacityFactor} min={0.5} max={2} step={0.05}
            onChange={setCapacityFactor} format={(v) => v.toFixed(2)}
            help="Per-expert token cap = factor × mean load. Overflow assignments are dropped." />
          <Slider label="Domain / popularity skew" value={skew} min={0} max={2} step={0.1}
            onChange={setSkew} format={(v) => v.toFixed(1)}
            help="How uneven token domains and expert popularity are." />
        </ControlBench>
        <Readouts items={[
          { label: 'Assignments dropped', value: pct(toy.dropRate), detail: `${toy.dropped.toLocaleString()} of ${toy.assignments.toLocaleString()}` },
          { label: 'Tokens fully dropped', value: pct(toy.fullyDroppedRate), detail: 'reached no routed expert' },
          { label: 'Max / mean load', value: `${toy.maxMean.toFixed(2)}×`, detail: `cap ${toy.capacity} vs mean ${toy.mean.toFixed(0)}` },
          { label: 'Straggler ratio', value: `${toy.straggler.toFixed(2)}×`, detail: 'busiest of 8 GPUs vs mean' },
          { label: 'Quality proxy', value: toy.quality.toFixed(3), detail: 'against known affinity ground truth' },
          { label: 'Aux balance loss', value: toy.auxLoss.toFixed(3), detail: 'Switch form E·Σ f·P, minimum ≈ 1' },
          { label: 'Dead experts', value: `${toy.dead} / 32`, detail: 'under 10% of mean load' },
          { label: 'Expert purity', value: pct(toy.purity), detail: 'dominant-domain share of kept tokens' },
        ]} />
        <p className="mt-3 text-sm leading-6 text-slate-700">
          At the shipped defaults (γ = 0) the router collapses: {pct(unbalanced.dropRate)} of
          assignments drop, {pct(unbalanced.fullyDroppedRate)} of tokens reach no expert, max/mean
          load is {unbalanced.maxMean.toFixed(2)}×, aux loss {unbalanced.auxLoss.toFixed(3)},{' '}
          {unbalanced.dead} experts are dead and purity is {pct(unbalanced.purity)}. Turning bias
          correction to γ = 3 on the same seeded tokens cuts dropping to {pct(balanced.dropRate)}{' '}
          and max/mean to {balanced.maxMean.toFixed(2)}×, and quality rises from{' '}
          {unbalanced.quality.toFixed(3)} to {balanced.quality.toFixed(3)} — balancing is not
          cosmetic, it is where the dropped tokens go.
        </p>
        <div className="mt-2 grid gap-x-8 gap-y-1 md:grid-cols-2">
          {shownLoads.map(({ load, kept, e }) => (
            <BarTrack key={e} label={`E${e}`} value={`${load} (${kept} kept)`}
              width={(load / toy.maxLoad) * 100} tone={load > toy.capacity ? 'accent' : 'muted'} />
          ))}
        </div>
        <Formula lines={[
          'capacity = ceil(capacityFactor · tokens · k / experts)',
          'bias_e ← bias_e − γ · (share_e − 1/E)   after each batch (aux-loss-free, DeepSeek-V3)',
          'L_aux = E · Σ_e f_e · P_e   (auxiliary loss; Qwen3 computes it over the global batch)',
        ]} />
        <NoteRow>
          <Note label="Two balancers" title="Where the pressure lives">
            <p>
              An auxiliary loss (Qwen3's global-batch version) adds a gradient term that competes
              with the language-modelling loss; computing it over the global batch rather than each
              micro-batch stops it forcing every sequence to spread evenly. Bias correction
              (DeepSeek-V3) instead moves only the routing scores, so the gate weights a token
              actually mixes with are never distorted. This toy simulates the bias mechanism; the
              aux loss above is the measured value of that quantity, not a simulated aux-trained
              router.
            </p>
          </Note>
          <Note label="Undisclosed" title="Maverick's balancer">
            <p>
              Meta does not publish Maverick's load-balancing method or gating function, so the
              table says undisclosed rather than guessing “probably an aux loss”. The same applies
              to any closed model, where even the expert count is unknown.
            </p>
          </Note>
        </NoteRow>
      </Plate>

      <Plate
        label="2 · Expert parallelism"
        title="All-to-all traffic at real dimensions"
        note="Experts are sharded across GPUs, so each MoE layer dispatches every routed assignment's hidden vector to wherever its expert lives and combines the result back. Bytes below use the selected preset's real hidden size and MoE-layer count; shared experts are assumed local and not dispatched. Latency is charged once per MoE layer, bandwidth on the total bytes — depth and routing width tax different terms."
      >
        <ControlBench label="Network controls">
          <Slider label="GPUs (expert parallel)" value={gpus} min={1} max={64} step={1}
            onChange={setGpus} format={(v) => `${v}`}
            help="Fraction (G−1)/G of assignments cross devices under uniform placement." />
          <Slider label="Bandwidth" value={bandwidth} min={10} max={900} step={10}
            onChange={setBandwidth} format={(v) => `${v} GB/s`}
            help="Effective all-to-all bandwidth, not the link's headline rate." />
          <Slider label="Latency per MoE layer" value={latencyUs} min={0} max={50} step={1}
            onChange={setLatencyUs} format={(v) => `${v} µs`}
            help="Dispatch + combine round trip, lumped. Multiplied by the MoE-layer count." />
        </ControlBench>
        {ep && acct ? (
          <Readouts items={[
            {
              label: 'Dispatch + combine per MoE layer',
              value: `${(ep.perLayerBytes / 1e6).toFixed(1)} MB`,
              detail: `${TOKENS.toLocaleString()} tokens, top-${acct.topK}, d = ${preset.config.hidden}, bf16`,
            },
            {
              label: `Across ${preset.config.moeLayers} MoE layers`,
              value: `${(ep.totalBytes / 1e9).toFixed(2)} GB`,
              detail: 'per forward pass over this token batch',
            },
            {
              label: 'Time: bytes / bandwidth',
              value: `${(ep.bandwidthSeconds * 1000).toFixed(2)} ms`,
              detail: `at ${bandwidth} GB/s effective`,
            },
            {
              label: 'Time: latency × layers',
              value: `${(ep.latencySeconds * 1000).toFixed(2)} ms`,
              detail: `${latencyUs} µs × ${preset.config.moeLayers} MoE layers`,
            },
            {
              label: 'Total communication time',
              value: `${(ep.seconds * 1000).toFixed(2)} ms`,
              detail: 'before any expert compute; overlap can hide part of it',
            },
          ]} />
        ) : (
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Undisclosed architecture, undisclosed traffic: without a hidden size, expert count and
            layer count there is nothing to multiply.
          </p>
        )}
        <Formula lines={[
          'bytes per layer = tokens · k · d_model · bytes/elem · 2 (dispatch + combine) · (G−1)/G',
          'time = total bytes / bandwidth + latency · MoE layers',
        ]} />
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Routing width is a network decision. At Qwen3-235B's dimensions (d = 4096,{' '}
          {TOKENS.toLocaleString()} tokens, 8 GPUs) top-8 moves{' '}
          {(epTop8.perLayerBytes / 1e6).toFixed(1)} MB per layer against top-1's{' '}
          {(epTop1.perLayerBytes / 1e6).toFixed(1)} MB — eight times the bytes for the same token
          batch, before Maverick's alternation halves the number of MoE layers that pay it at all.
          Latency does not shrink with k; it shrinks with fewer MoE layers or fewer, larger
          messages. And imbalance compounds it: the layer finishes when the busiest GPU finishes,
          a {toy.straggler.toFixed(2)}× straggler ratio in the toy above.
        </p>
      </Plate>

      <Plate
        label="3 · Distillation"
        title="Soft targets carry what hard labels cannot"
        note="Meta reports Maverick was co-distilled from the larger Behemoth teacher with dynamically weighted soft and hard targets; whether its router was distilled is undisclosed. The toy below is seeded and tiny: a teacher's logits over 12 classes for 48 contexts, a student squeezed through a rank-2 bottleneck so it cannot copy the teacher exactly, trained by gradient descent for a fixed 300 steps."
      >
        <ControlBench label="Distillation controls">
          <Slider label="Soft-target weight α" value={alpha} min={0} max={1} step={0.05}
            onChange={setAlpha} format={(v) => v.toFixed(2)}
            help="α = 0 is hard argmax labels only; α = 1 is pure KL to the teacher distribution." />
          <Slider label="Temperature T" value={temperature} min={0.5} max={4} step={0.5}
            onChange={setTemperature} format={(v) => v.toFixed(1)}
            help="Softens both distributions; the KL term is scaled by T² as usual." />
        </ControlBench>
        <Readouts items={[
          {
            label: 'KL(teacher ‖ student)',
            value: `${distill.before.kl.toFixed(3)} → ${distill.after.kl.toFixed(3)}`,
            detail: 'nats, measured at T = 1 before and after training',
          },
          {
            label: 'Top-1 agreement with teacher',
            value: `${pct(distill.before.agreement, 0)} → ${pct(distill.after.agreement, 0)}`,
            detail: 'rank-2 student cannot match a full-rank teacher exactly',
          },
        ]} />
        <Formula lines={[
          'L = α · T² · KL(teacher_T ‖ student_T) + (1 − α) · CE(hard label)',
        ]} />
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Try α = 0: agreement with the teacher still rises, but KL gets worse than at
          initialisation — hard labels teach the argmax and nothing about the runner-up structure,
          so the student grows overconfident in the wrong places. Soft targets are the part of
          distillation that transfers the teacher's uncertainty, which is why a co-distillation
          recipe weights the two terms instead of picking one.
        </p>
      </Plate>

      <Plate label="Check" title="The misconceptions this page refuses">
        <p className="text-sm leading-6 text-slate-700">
          “5.5% active means 94.5% saved and experts are topic departments.” The share is what a
          token <em>uses</em>; the rest is resident memory, all-to-all traffic and a balancing
          problem, and measured expert purity in the toy is {pct(toy.purity)} — a soft partition
          of token space. “Closed frontier models are about X billion with Y experts” is not a
          fact either: undisclosed means undisclosed, for totals, balancers and router
          distillation alike.
        </p>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Cluster: <a className="font-bold underline" href="/animation/moe">Mixture of Experts</a>{' '}
          (the seeded routing toy this page reuses) ·{' '}
          <a className="font-bold underline" href="/animation/frontier-llm-architecture-overview">
            Frontier LLM architecture overview
          </a>{' '}
          (the config accounting reused here) ·{' '}
          <a className="font-bold underline" href="/animation/efficient-llm-serving">
            Efficient LLM serving
          </a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="frontier-moe-systems" title="Frontier MoE systems check" />
    </div>
  );
}
