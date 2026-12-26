import React, { useMemo, useState } from 'react';
import {
  denseMaskCompute,
  documentMaskExperiment,
  finiteBiasLeakage,
  paddingSideExperiment,
  slidingReceptiveField,
} from './attentionMaskModel.js';

const pct = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;

function Plate({ title, children }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4">
      <h4 className="text-sm font-black uppercase tracking-wide text-slate-600">{title}</h4>
      <div className="mt-2 space-y-2 text-sm leading-6 text-slate-700">{children}</div>
    </article>
  );
}

// Audit plates: exact seeded toy scores, identities are the lesson.
// Opus shell/practice/recall untouched; this is older-body content only.
export default function MaskAuditLab() {
  const [bias, setBias] = useState(-10);
  const [windowSize, setWindowSize] = useState(4);
  const [layers, setLayers] = useState(3);

  const leakage = useMemo(
    () => finiteBiasLeakage({ biases: [bias] }),
    [bias],
  );
  const padding = useMemo(() => paddingSideExperiment(), []);
  const documents = useMemo(() => documentMaskExperiment(), []);
  const field = useMemo(
    () => slidingReceptiveField({ windowSize, layers, sequenceLength: 64 }),
    [windowSize, layers],
  );
  const dense = useMemo(() => denseMaskCompute({ sequenceLength: 4096, headDim: 128 }), []);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">
        Visibility is not sparsity: measured mask behaviour
      </h3>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        Seeded toy scores, paired across every comparison below. The identities — exactly zero,
        exactly half, a reach of L·(W−1)+1 — are the lesson, not the particular scores.
      </p>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Plate title="A finite bias is a soft mask">
          <p>
            Additive and boolean masks are the same rule in two storages — but only −∞ (or a finite
            value large enough to underflow exp) blocks completely. With a blocked key scoring 5
            above the allowed key, leakage is sigmoid(gap + bias): it depends on the score gap,
            not the bias alone.
          </p>
          <label className="grid gap-2 font-bold text-slate-700" htmlFor="mask-bias">
            Additive bias on blocked key: {bias}
            <input id="mask-bias" type="range" min="-30" max="0" step="1" value={bias}
              onChange={(event) => setBias(Number(event.target.value))} />
          </label>
          <p className="font-mono text-slate-900">
            blocked weight = {leakage.rows[0].blockedWeight.toExponential(2)}
          </p>
          <p>
            Bias −10 still leaks {pct(finiteBiasLeakage().rows[1].blockedWeight, 2)} against a +5 gap;
            leakage under 10⁻⁶ needs bias below {leakage.biasFor1e6.toFixed(1)} at this gap.
            Kernels use −1e9 or dtype-min so exp underflows to exactly 0. A small finite bias
            (ALiBi-style) is deliberately soft: it tilts the distribution and zeroes nothing.
          </p>
          <p>
            Boolean conventions invert between APIs: Hugging Face <span className="font-mono">attention_mask</span> 1
            means keep, PyTorch SDPA boolean mask True means take part, but
            <span className="font-mono"> key_padding_mask</span> True means masked. Check which side of the gate
            your True sits on.
          </p>
        </Plate>

        <Plate title="Padding side decides whether pads leak">
          <p>
            Right padding + causal mask: real queries sit before the pads, so pad keys are future
            tokens — pad mass is exactly {pct(padding.right.causalNoPaddingMask.mean, 0)} even with no
            padding mask. Left padding (batched generation, so the last position is real) puts pads
            in every real query&apos;s past: without a padding mask they steal on
            average {pct(padding.left.causalNoPaddingMask.mean)} of the mass, up
            to {pct(padding.left.causalNoPaddingMask.max)} on one row. With the mask, exactly 0.
          </p>
          <p>
            Bidirectional attention leaks either way ({pct(padding.right.bidirectionalNoPaddingMask.mean)} right,{' '}
            {pct(padding.left.bidirectionalNoPaddingMask.mean)} left, seeded toy). And position ids must count
            real tokens only: left-padded rows need positions reset past the pads, or RoPE sees a
            phantom offset — the same bookkeeping class as the KV-cache position bug.
          </p>
        </Plate>

        <Plate title="Packed documents need a block mask">
          <p>
            Two 4-token documents packed into one 8-token row: causal masking alone allows{' '}
            {documents.causalPairs} pairs, of which {documents.crossPairs} cross the document boundary, and
            later-document rows put on average {pct(documents.meanCrossMassCausalOnly)} of their mass on the
            previous document (seeded toy). A block-diagonal same-document mask keeps{' '}
            {documents.blockPairs} pairs and cross-document mass is exactly 0.
          </p>
          <p>
            The mask is only half the fix: position ids must also reset at each document start, or
            the second document is encoded as if it continued the first.
          </p>
        </Plate>

        <Plate title="Sliding window: reach grows by W−1 per layer">
          <label className="grid gap-2 font-bold text-slate-700" htmlFor="mask-field-window">
            Window W: {windowSize} · layers L: {layers}
            <span className="flex gap-3">
              <input id="mask-field-window" type="range" min="1" max="16" step="1" value={windowSize}
                onChange={(event) => setWindowSize(Number(event.target.value))} />
              <input aria-label="Layers" type="range" min="1" max="12" step="1" value={layers}
                onChange={(event) => setLayers(Number(event.target.value))} />
            </span>
          </label>
          <p>
            One layer reads W keys including itself, so information travels at most W−1 positions
            per layer. After L layers the last of 64 tokens reaches back {field.measuredReach} tokens
            (earliest visible: position {field.earliestVisible + 1}) — exactly min(N, L·(W−1)+1),
            verified by boolean reachability. Residuals and MLPs are per-token and extend nothing;
            a global attention-sink token is the deliberate exception.
          </p>
          <p>
            W=4096 over 32 layers reaches 32·4095+1 = 131,041 tokens — full 128k context only
            because depth multiplies the window, and only for information that survives 32 hops of
            mixing.
          </p>
        </Plate>
      </div>

      <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
        <strong className="text-slate-950">A mask saves no dense compute.</strong> At N=4096 a dense
        kernel still forms all {dense.densePairs.toLocaleString()} scores
        ({(dense.scoreMatrixBytes / 1048576).toFixed(0)} MiB in bf16 per head), adds the mask and softmaxes
        the full square — {(dense.denseMacsQkAv / 1e9).toFixed(1)} GMACs for QKᵀ+AV whether or not half the
        pairs are causal-blocked ({pct(dense.causalShare)} allowed). The saving exists only in kernels
        that skip blocks: FlashAttention&apos;s causal tile skipping, block-sparse layouts, or a
        sliding-window kernel that never materialises the square. Masking is a correctness rule;
        sparsity is an implementation choice.
      </p>
    </section>
  );
}
