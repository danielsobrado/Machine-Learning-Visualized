import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  DEEPSEEK,
  absorptionCheck,
  cacheAccounting,
  decodeCoreMacs,
  makeToy,
  prefillMacs,
  queryCompression,
  rankBottleneck,
  ropeOnContentError,
} from './mlaModel';

const gb = (bytes) => `${(bytes / 1e9).toFixed(bytes / 1e9 < 10 ? 2 : 1)} GB`;
const gmacs = (macs) => (macs >= 1e12
  ? `${(macs / 1e12).toFixed(2)} TMACs`
  : `${(macs / 1e9).toFixed(2)} GMACs`);
const pct = (x, digits = 1) => `${(x * 100).toFixed(digits)}%`;

export default function MultiHeadLatentAttention() {
  const [latent, setLatent] = useState(16);
  const [contextPow, setContextPow] = useState(17);
  const [kvHeads, setKvHeads] = useState(8);

  const toy = useMemo(() => makeToy({ latent }), [latent]);
  const check = useMemo(() => absorptionCheck(toy), [toy]);
  const ropeError = useMemo(() => ropeOnContentError(toy), [toy]);
  const context = 2 ** contextPow;
  const v3 = DEEPSEEK.v3;
  const cache = useMemo(
    () => cacheAccounting(v3, { context, kvHeads }),
    [v3, context, kvHeads],
  );
  const decode = useMemo(() => decodeCoreMacs(v3, context), [v3, context]);
  const prefill = useMemo(() => prefillMacs(v3, 4096), [v3]);
  const queryComp = useMemo(() => queryCompression(v3), [v3]);
  const bottleneck = useMemo(() => rankBottleneck({}), []);
  const maxCache = cache.perToken.mha;

  return (
    <div className="space-y-6">
      <Plate
        label="The bottleneck"
        title="Cache one latent per token, not keys and values for every head"
        note="Multi-head latent attention (DeepSeek-V2, 2024) replaces the per-head KV cache with a low-rank bottleneck. Each hidden state is down-projected to one latent vector c, and only c is cached; per-head up-projections rebuild content keys and values from it. The plate above runs a seeded toy with real matrices — 8 heads of width 8, a latent you can resize — and every readout on this page is computed from those matrices or from the published DeepSeek dimensions. GQA shares whole KV heads between query heads; MLA shares a compressed state and lets each head read it through its own learned matrix, so heads stay distinct while the cache shrinks."
      >
        <Formula lines={[
          'c_t = W_DKV h_t                         (the only content cached)',
          'k_t,i = W_UK,i c_t ,  v_t,i = W_UV,i c_t   (rebuilt per head)',
          'cache per token per layer = d_c + d_rope   (DeepSeek: 512 + 64 = 576)',
        ]} />
        <ControlBench label="Toy latent width">
          <Slider label="Latent width d_c (toy)" value={latent} min={2} max={32} step={2} onChange={setLatent} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Toy cache, MLA', value: `${latent + toy.ropeDim} numbers`, detail: `latent ${latent} + shared RoPE key ${toy.ropeDim}, per token per layer` },
            { label: 'Toy cache, MHA', value: `${2 * toy.heads * toy.headDim} numbers`, detail: `2 × ${toy.heads} heads × width ${toy.headDim}` },
            { label: 'Compression', value: `${(2 * toy.heads * toy.headDim / (latent + toy.ropeDim)).toFixed(1)}×`, detail: 'in the toy; DeepSeek scale is below' },
          ]}
        />
        <Note label="A bet on low rank">
          The latent only helps if the keys and values a layer needs
          live near a low-dimensional subspace of the full
          heads × width space. Training learns the down- and
          up-projections jointly with everything else, so the model
          itself arranges for that to be true — this is an
          architectural bet, not a compression applied afterwards
          like quantization.
        </Note>
      </Plate>

      <Plate
        label="Absorption"
        title="The up-projection folds into the query, so decode never rebuilds keys"
        note="Rebuilding every head's keys from the latent at each decode step would cost more than it saves. It is also unnecessary. A score is a dot product, and dot products regroup: q · (W_UK c) = (W_UKᵀ q) · c. Absorb W_UK into the query once per token and scores are computed directly against the cached latents; absorb W_UV into the output projection and values are mixed in latent space, expanded once after the weighted sum. Both paths are computed below on identical seeded weights — explicit rebuild against absorbed — and they agree to machine precision, because they are the same arithmetic regrouped."
      >
        <Formula lines={[
          'q_i · k_j,i = q_i · (W_UK,i c_j) = (W_UK,iᵀ q_i) · c_j',
          'Σ_j a_j v_j,i = W_UV,i (Σ_j a_j c_j)     (mix first, expand once)',
        ]} />
        <Readouts
          items={[
            { label: 'Max attention-weight difference', value: check.maxWeightDiff.toExponential(1), detail: 'explicit rebuild vs absorbed, all heads and positions' },
            { label: 'Max output difference', value: check.maxOutputDiff.toExponential(1), detail: 'after the output projection; regrouping, not approximation' },
            { label: 'Cache read per decode step', value: `${latent + toy.ropeDim} / token`, detail: 'the latent and RoPE key; expanded K/V never materialise' },
          ]}
        />
        <Note label="Exact, but wider dots">
          Absorption is exact, yet the absorbed score is a dot
          product over the latent width instead of the head width.
          At DeepSeek scale that is 576 numbers per head against
          MHA's 128: the attention core does more arithmetic per
          cached token. What MLA buys is bytes — far fewer of them
          read from memory each step — and decode at long context
          is bound by memory traffic, not arithmetic. The compute
          plate below puts numbers on both sides.
        </Note>
      </Plate>

      <Plate
        label="Decoupled RoPE"
        title="Position gets its own small key, because rotation breaks absorption"
        note="RoPE rotates each key by an angle that depends on its position. Put that rotation on the content keys and the score becomes q · R_s W_UK c: the absorbed query would have to be W_UKᵀ R_sᵀ q, a different vector for every source position s, so nothing can be folded in once. The measured error below is what you get if you absorb anyway and ignore the rotation. DeepSeek's answer is to decouple: content keys carry no position at all, and a separate narrow RoPE key — 64 numbers, one copy shared by all heads, like MQA — is cached beside the latent and concatenated to each head's score. Position information survives; absorption survives; the cache grows by the width of one small key."
      >
        <Readouts
          items={[
            { label: 'Mean score error if RoPE is ignored', value: ropeError.meanError.toFixed(3), detail: 'toy scores, rotation on content keys, absorbed naively' },
            { label: 'Worst score error', value: ropeError.maxError.toFixed(3), detail: 'against typical score magnitudes near 1; not a rounding issue' },
            { label: 'Decoupled RoPE key cost', value: '+64 numbers', detail: 'DeepSeek scale, shared across all 128 heads, cached beside the 512 latent' },
          ]}
        />
        <Note label="Why not rotate the latent?">
          Rotating c itself has the same problem one level down:
          the rotation would sit between the down-projection and
          every up-projection, and each head would need its own
          position-dependent regrouping. Any position-dependent
          operation inside the compressed path defeats the fold.
          Keeping position outside the bottleneck is the whole
          design.
        </Note>
      </Plate>

      <Plate
        label="Cache accounting"
        title="576 numbers where MHA stores 32,768 — the cache of GQA with 2.25 groups"
        note="DeepSeek-V2 and V3 use 128 heads of width 128, a 512 latent and a 64 RoPE key. Per token per layer that is 576 cached numbers against MHA's 32,768, GQA's 2,048 at 8 KV heads, and MQA's 256. MLA's cache equals GQA with 2.25 KV heads — a group count GQA cannot even express — while every head keeps its own up-projection. The paper's headline 93.3% cache reduction compares DeepSeek-V2 against the earlier DeepSeek 67B, a different model; against MHA at V2's own shape the reduction is 98.2%. Both numbers are real; they answer different questions."
      >
        <ControlBench label="Context and GQA comparison">
          <Slider label="Context length" value={contextPow} min={10} max={17} step={1} onChange={setContextPow} format={() => `${(context / 1024).toFixed(0)}K`} />
          <Slider label="GQA KV heads" value={kvHeads} min={1} max={32} step={1} onChange={setKvHeads} />
        </ControlBench>
        {[
          ['MHA, 128 KV heads', cache.perToken.mha, cache.totalBytes.mha],
          [`GQA, ${kvHeads} KV heads`, cache.perToken.gqa, cache.totalBytes.gqa],
          ['MLA, 512 latent + 64 RoPE', cache.perToken.mla, cache.totalBytes.mla],
          ['MQA, 1 KV head', cache.perToken.mqa, cache.totalBytes.mqa],
        ].map(([label, elements, bytes]) => (
          <BarTrack
            key={label}
            label={`${label}: ${elements.toLocaleString()} numbers/token/layer`}
            value={gb(bytes)}
            width={Math.max(1.5, (elements / maxCache) * 100)}
            tone={label.startsWith('MLA') ? 'warning' : 'accent'}
          />
        ))}
        <Readouts
          items={[
            { label: `Total cache at ${(context / 1024).toFixed(0)}K context`, value: gb(cache.totalBytes.mla), detail: `MLA, ${v3.layers} layers, bf16, one sequence; MHA needs ${gb(cache.totalBytes.mha)}` },
            { label: 'MLA as a share of MHA', value: pct(cache.mlaVsMha, 2), detail: 'same head shape; the 93.3% headline is against DeepSeek 67B' },
            { label: 'Equivalent GQA groups', value: cache.equivalentGqaHeads.toFixed(2), detail: 'KV heads with the same cache; MLA heads still differ per head' },
          ]}
        />
      </Plate>

      <Plate
        label="Compute tradeoff"
        title="Fewer bytes read, more arithmetic per byte — a decode-shaped bargain"
        note="Absorbed MLA reads 576 numbers per cached token where MHA reads 32,768, but its attention core multiplies over the latent width: at DeepSeek scale the core does about 4.25× MHA's arithmetic per decode step, while materialising keys and values from the latent each step would cost over 100× the absorbed path. Prefill flips the balance again: projections dominate, MLA's down- plus up-projections are far cheaper than MHA's full K/V projections at this shape, but an absorbed prefill core over the latent width is the expensive option, which is why implementations materialise during prefill and absorb during decode. MLA is a memory-traffic optimisation that spends arithmetic; it wins exactly when decode is bandwidth-bound."
      >
        <Readouts
          items={[
            { label: 'Decode core, MHA', value: gmacs(decode.mha), detail: `one layer, ${(context / 1024).toFixed(0)}K cached tokens, scores + mixing` },
            { label: 'Decode core, MLA absorbed', value: gmacs(decode.mlaAbsorbed), detail: `${(decode.mlaAbsorbed / decode.mha).toFixed(2)}× MHA arithmetic, reading ${pct(cache.mlaVsMha, 1)} of the bytes` },
            { label: 'Decode core, MLA materialised', value: gmacs(decode.mlaMaterialized), detail: `${Math.round(decode.mlaMaterialized / decode.mlaAbsorbed)}× the absorbed path; absorption is not optional` },
            { label: 'Query absorption, once per token', value: gmacs(decode.queryAbsorption), detail: 'per layer; independent of context length' },
            { label: 'Prefill projections, 4K tokens', value: `${gmacs(prefill.mlaProjections)} vs ${gmacs(prefill.mhaProjections)}`, detail: 'MLA down+up against MHA K/V projections, one layer' },
            { label: 'Prefill core, absorbed vs MHA', value: `${gmacs(prefill.mlaAbsorbedCore)} vs ${gmacs(prefill.mhaCore)}`, detail: 'why prefill materialises instead of absorbing' },
          ]}
        />
        <Note label="When it does not pay">
          Short contexts, small batches on compute-rich hardware, or
          prefill-heavy workloads shrink the bandwidth saving while
          the wider dots remain. The cache saving also does not
          reduce weight memory: the up-projections are large
          matrices that stay resident. MLA trades one scarce
          resource for a cheaper one only in the regime where cache
          traffic is the binding constraint.
        </Note>
      </Plate>

      <Plate
        label="Rank bottleneck"
        title="What a narrow latent cannot say, measured against a planted spectrum"
        note="The bottleneck is a rank constraint: all heads' keys for a token are linear readouts of one c, so the key matrix across tokens has rank at most d_c. Below, a target key matrix with a planted decaying singular spectrum (decay 0.82 per component, labelled as planted — a trained model's spectrum is whatever training makes it) is approximated two ways at matched cache: best rank-d_c approximation, which is what an ideal latent could represent, and GQA head-sharing, which replaces each group's keys by their mean. On a spectrum that decays, the latent wins by a wide margin at equal cache; on a flat spectrum it would not. That decay is the bet MLA places, and training is what makes it pay."
      >
        {[4, 8, 16, 32].map((width) => (
          <BarTrack
            key={width}
            label={`Latent width ${width} (cache ${width + 4}): relative key error`}
            value={pct(bottleneck.mlaError(width))}
            width={bottleneck.mlaError(width) * 100}
            tone={width === 16 ? 'warning' : 'accent'}
          />
        ))}
        {[1, 2, 4].map((groups) => (
          <BarTrack
            key={groups}
            label={`GQA ${groups} KV head${groups > 1 ? 's' : ''} (cache ${2 * groups * 8}): relative key error`}
            value={pct(bottleneck.gqaError(groups))}
            width={bottleneck.gqaError(groups) * 100}
          />
        ))}
        <NoteRow>
          <Note label="Equal cache, different family">
            A latent of width 8 plus the RoPE key caches 12 numbers
            with {pct(bottleneck.mlaError(8))} relative key error;
            MQA caches 16 numbers and errs by{' '}
            {pct(bottleneck.gqaError(1))}. Sharing heads forces
            identical keys; sharing a latent only forces a common
            subspace. TransMLA makes the general claim precise: at
            equal cache, MLA can represent GQA, but not every MLA
            configuration is a GQA.
          </Note>
          <Note label="The failure mode">
            If a layer genuinely needs high-rank keys — many
            independent retrieval patterns that no narrow subspace
            spans — the latent becomes the ceiling and no
            up-projection recovers what the down-projection dropped.
            Widening d_c is the only fix, and it spends the saving.
          </Note>
        </NoteRow>
      </Plate>

      <Plate
        label="Query compression"
        title="Queries are compressed too, but for training memory, not cache"
        note="DeepSeek also low-rank-compresses queries through a 1536-wide latent. Queries are never cached, so this saves nothing at decode; it shrinks the activations stored for the backward pass during training, from 24,576 numbers per token per layer to 1,536. It also reduces query-projection parameters. Confusing the two compressions is common: KV compression is the inference story, query compression is a training-memory story, and only the first appears in the cache accounting."
      >
        <Readouts
          items={[
            { label: 'Query activation per token', value: `${queryComp.lowRankActivation.toLocaleString()} vs ${queryComp.fullActivation.toLocaleString()}`, detail: `${Math.round(queryComp.fullActivation / queryComp.lowRankActivation)}× smaller stored activation, per layer` },
            { label: 'Query projection parameters', value: `${(queryComp.lowRankParams / 1e6).toFixed(1)}M vs ${(queryComp.fullParams / 1e6).toFixed(1)}M`, detail: 'DeepSeek-V3 shape, per layer, content + RoPE query parts' },
            { label: 'Effect on KV cache', value: 'none', detail: 'queries are computed fresh each step and discarded' },
          ]}
        />
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “MLA compresses the cache and decompresses it when needed,
          like a zip file.” Nothing is decompressed at decode:
          absorption regroups the algebra so attention runs directly
          on the latent, exactly, with no reconstruction step and no
          approximation beyond the bottleneck the model was trained
          with. And the saving is bytes, not arithmetic — the
          absorbed core does more multiply-adds per token than MHA.
          MLA wins when memory traffic binds, which is long-context
          decode, and that conditional is part of the design.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/grouped-query-attention">Grouped-query attention</a> ·{' '}
          <a className="font-bold underline" href="/animation/rope">RoPE</a> ·{' '}
          <a className="font-bold underline" href="/animation/self-attention">Self-attention</a> ·{' '}
          <a className="font-bold underline" href="/animation/efficient-llm-serving">Efficient LLM serving</a> ·{' '}
          <a className="font-bold underline" href="/animation/frontier-llm-architecture-overview">Frontier architecture overview</a> ·{' '}
          <a className="font-bold underline" href="/animation/turboquant">TurboQuant</a> ·{' '}
          <a className="font-bold underline" href="/animation/native-sparse-attention">Native sparse attention</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="multi-head-latent-attention" title="MLA check" />
    </div>
  );
}
