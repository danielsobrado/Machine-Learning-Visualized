import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  attentionExperiment, distortionSweep, innerProductExperiment, kvMemory,
  mixedBits, outlierExperiment,
} from './turboquantModel';

const fmt = (x, digits = 3) => Number(x).toFixed(digits);
const gib = (bytes) => `${fmt(bytes / 1024 ** 3, 2)} GiB`;

export default function TurboQuantAnimation() {
  const [bits, setBits] = useState(3);
  const [spike, setSpike] = useState(10);
  const [contextLog, setContextLog] = useState(16);

  const sweep = useMemo(() => distortionSweep({ d: 64, trials: 300 }), []);
  const outlier = useMemo(
    () => outlierExperiment({ bits, spike, trials: 200 }),
    [bits, spike],
  );
  const inner = useMemo(
    () => innerProductExperiment({ bits, rho: 0.6, trials: 500 }),
    [bits],
  );
  const attention = useMemo(
    () => attentionExperiment({ bits, queries: 16 }),
    [bits],
  );
  const context = 2 ** contextLog;
  const memory = useMemo(
    () => kvMemory({ context, bits: bits + 0.5, method: 'prod' }),
    [context, bits],
  );
  const memoryMse = useMemo(
    () => kvMemory({ context, bits, method: 'mse' }),
    [context, bits],
  );

  return (
    <div className="space-y-6">
      <Plate
        label="TurboQuant"
        title="Rotate first, then rounding is predictable"
        note="A random rotation sends every unit vector to the same coordinate distribution — Beta, concentrating to N(0, 1/d) — whatever the vector was. So one Lloyd–Max codebook per bit-width, computed once from that known distribution, is near-optimal for every coordinate of every vector: no calibration data, no per-channel scales. Below, seeded vectors with outlier channels are quantized for real, against a naive absmax scalar quantizer at the same bits. The showpiece plate above draws the same cloud before and after rotation, with the codebook bin boundaries."
      >
        <Formula lines={[
          'y = Πx,  Π random orthogonal  ⇒  each yᵢ ~ Beta → N(0, 1/d)',
          'quantize each yᵢ to the nearest Lloyd–Max centroid, rotate back',
          'D_mse ≤ (√3·π/2)·4^(−b) ≈ 2.72·4^(−b),  and no quantizer beats 4^(−b)',
        ]} />
        <ControlBench label="Quantizer">
          <Slider label="Bits per coordinate" value={bits} min={1} max={4} step={1} onChange={setBits} />
          <Slider label="Outlier channel scale" value={spike} min={1} max={30} step={1} onChange={setSpike} format={(v) => `${v}×`} />
        </ControlBench>
        <Readouts
          items={[
            {
              label: 'Largest coordinate, before → after rotation',
              value: `${fmt(outlier.maxCoordBefore, 2)} → ${fmt(outlier.maxCoordAfter, 2)}`,
              detail: `unit vectors in d=64, 4 of 64 channels at ${spike}× scale`,
            },
            {
              label: `Distortion ||x − x̂||² at ${bits} bits, naive absmax`,
              value: fmt(outlier.naive.distortion),
              detail: 'the outlier sets the range; small coordinates round to a few levels',
            },
            {
              label: 'Distortion, rotated Lloyd–Max',
              value: fmt(outlier.rotated.distortion),
              detail: `${fmt(outlier.naive.distortion / outlier.rotated.distortion, 1)}× lower on the same vectors and bits`,
            },
            {
              label: 'Score error ||q·x̂ − q·x||, naive → rotated',
              value: `${fmt(outlier.naive.scoreRmse)} → ${fmt(outlier.rotated.scoreRmse)}`,
              detail: 'random unit queries, same seeded vectors',
            },
          ]}
        />
        {sweep.map((row) => (
          <BarTrack
            key={row.bits}
            label={`${row.bits}-bit measured D_mse (paper ${row.paper}, bound ${fmt(row.lowerBound, 4)})`}
            value={`${fmt(row.distortion, 4)} · ${fmt(row.ratioToBound, 2)}× bound`}
            width={row.distortion * 240}
            tone={row.bits === bits ? 'accent' : 'warning'}
          />
        ))}
        <Note label="What the sweep says">
          Measured distortion on 300 seeded unit vectors tracks the paper&rsquo;s
          constants (0.36, 0.117, 0.03, 0.009) and sits 1.4–2.5× above the
          information-theoretic floor 4^(−b) — inside the proven ≈2.72×.
          Each extra bit divides distortion by roughly four. That is the
          rate–distortion claim, and it holds for the worst-case vector, not
          just friendly data, because rotation erases the vector&rsquo;s shape.
        </Note>
      </Plate>

      <Plate
        label="Inner products"
        title="MSE-optimal shrinks scores; QJL on the residual unbiases them"
        note="Attention reads keys only through q·k, and the MSE quantizer is biased for exactly that: its estimate is systematically shrunk toward zero (at 1 bit, by the factor 2/π). TurboQuant_prod spends the last bit differently — (b−1) bits of MSE stage plus a 1-bit QJL sign sketch of the residual, whose correction has expectation exactly the residual. Same total bits, measured over 500 seeded pairs with true inner product 0.6, fresh QJL projection each trial."
      >
        <Formula lines={[
          'x̂_mse:  E⟨y, x̂⟩ = c·⟨y, x⟩ with c < 1   (c = 2/π at b = 1)',
          'x̂_prod = x̂_mse(b−1) + √(π/2)/d · ||r|| · Sᵀ sign(Sr),   r = x − x̂_mse(b−1)',
          'E over S of the correction is r exactly  ⇒  E⟨y, x̂_prod⟩ = ⟨y, x⟩',
        ]} />
        <Readouts
          items={[
            {
              label: `MSE quantizer at ${bits} bits: mean estimate`,
              value: fmt(inner.mse.mean),
              detail: `true 0.600, bias ${fmt(inner.mse.bias)}, rmse ${fmt(inner.mse.rmse)}`,
            },
            {
              label: 'Prod quantizer, same bits: mean estimate',
              value: fmt(inner.prod.mean),
              detail: `bias ${fmt(inner.prod.bias)}, rmse ${fmt(inner.prod.rmse)} — unbiased, but noisier`,
            },
            {
              label: 'Naive absmax, same bits (isotropic vectors)',
              value: fmt(inner.naive.mean),
              detail: `bias ${fmt(inner.naive.bias)}, rmse ${fmt(inner.naive.rmse)} — fine here; it fails on outliers, above`,
            },
            {
              label: 'Shrinkage factor of the MSE stage',
              value: fmt(sweep[bits - 1].shrinkage),
              detail: 'E⟨x, x̂⟩ for unit x; every score is scaled toward zero by about this',
            },
          ]}
        />
        <Note label="Unbiased is not the same as lower error">
          The prod estimator&rsquo;s rmse is worse than the MSE stage&rsquo;s at
          the same bits — it traded variance for zero bias. That trade pays
          when scores are compared or accumulated, where a systematic shrink
          acts like a temperature change on every logit, while zero-mean
          noise partly cancels. Judge by what the consumer of the numbers
          does with bias, not by rmse alone.
        </Note>
      </Plate>

      <Plate
        label="Attention, measured"
        title="Score slope is the fingerprint of bias"
        note="256 keys with outlier channels and one planted relevant key per query, keys quantized once under one shared rotation and projection as in a real cache. The regression slope of estimated on true scores exposes shrinkage that mean error hides, because most keys are near-orthogonal to the query and contribute near-zero error either way."
      >
        <Readouts
          items={['naive', 'mse', 'prod'].map((method) => ({
            label: { naive: 'Naive absmax', mse: 'TurboQuant_mse', prod: 'TurboQuant_prod' }[method],
            value: `slope ${fmt(attention[method].slope)}`,
            detail: `score rmse ${fmt(attention[method].scoreRmse, 4)}, top-1 agreement ${fmt(attention[method].top1 * 100, 0)}%, softmax mass on true top key ${fmt(attention[method].massRatio, 3)}× full precision`,
          }))}
        />
        <Note label="Reading the slopes">
          MSE slope below 1 is the shrinkage acting on logits — attention
          gets flatter than the model computed. Prod slope sits at 1 with
          larger per-score noise. Naive slope above 1 at low bits is the
          outlier range inflating the few large coordinates. Top-1 agreement
          can look identical while the mass ratio quietly drifts; ranking
          alone is a weak quality metric.
        </Note>
      </Plate>

      <Plate
        label="KV cache accounting"
        title="Effective bits include the scalars you still store"
        note="Exact accounting for 32 layers, 8 KV heads, head dimension 128, keys and values. Per cached vector the method stores the codes plus fp16 scalars — the vector norm, and for prod the residual norm too. The codebook and rotation are shared across the whole cache and amortise to nothing; per-vector scalars do not, and they bite hardest at low bits and small head dimension."
      >
        <ControlBench label="Cache">
          <Slider label="Context length" value={contextLog} min={12} max={17} step={1} onChange={setContextLog} format={() => `${context.toLocaleString()} tokens`} />
        </ControlBench>
        <Readouts
          items={[
            {
              label: 'FP16 cache',
              value: gib(memory.fp16Bytes),
              detail: `${memory.vectors.toLocaleString()} cached vectors`,
            },
            {
              label: `TurboQuant_mse at ${bits} bits`,
              value: gib(memoryMse.bytes),
              detail: `${fmt(memoryMse.effectiveBits, 2)} effective bits per value incl. norm, ${fmt(memoryMse.ratio, 2)}× smaller`,
            },
            {
              label: `TurboQuant_prod at ${bits + 0.5} bits (mixed precision)`,
              value: gib(memory.bytes),
              detail: `${fmt(memory.effectiveBits, 2)} effective bits incl. both norms, ${fmt(memory.ratio, 2)}× smaller`,
            },
            {
              label: 'Shared codebook + rotation',
              value: `${(memory.sharedBytes / 1024).toFixed(0)} KiB once`,
              detail: 'not per vector — this is what data-oblivious buys over learned codebooks',
            },
            {
              label: 'Mixed precision arithmetic',
              value: `${fmt(mixedBits(32, 4, 128, 3), 2)} bits`,
              detail: '32 outlier channels at 4 bits, 96 at 3, head dim 128 — how fractional bit-widths are built',
            },
          ]}
        />
        <Note label="Reported results, labelled as such">
          The paper reports quality-neutral KV-cache quantization at 3.5 bits
          per channel and marginal degradation at 2.5 bits, on
          Llama-3.1-8B-Instruct and Ministral-7B-Instruct long-context
          benchmarks. Those are measurements of those models and tasks, not
          constants of the method — the distortion bounds above are the part
          that transfers. Product quantization can beat it on a fixed dataset
          with a learned codebook; it cannot quantize a vector it has never
          seen the distribution of, which is the online setting here.
        </Note>
      </Plate>

      <Plate label="Failure modes" title="Where the picture breaks">
        <NoteRow>
          <Note label="Small dimension">
            The Beta-to-Gaussian concentration and near-independence of
            coordinates are high-dimensional facts. At d = 8 the codebook is
            mismatched and distortion sits well above the sweep above; the
            method is built for head dimensions like 64–128.
          </Note>
          <Note label="Bias hides in averages">
            Mean score error near zero proves nothing — most scores are near
            zero. Check the slope of estimated against true, or the mean at
            a fixed nonzero inner product, before calling an estimator
            unbiased.
          </Note>
          <Note label="Overhead at low bits">
            Two fp16 norms on a d = 64 vector add 0.5 effective bits. A
            &ldquo;2-bit&rdquo; cache that forgets its scalars is a 2.5-bit
            cache; quote effective bits.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          &ldquo;Lowest reconstruction error means best attention.&rdquo; The
          inner-product plate refutes it: the MSE quantizer reconstructs
          best and still shrinks every logit by a fixed factor, flattening
          attention, while the noisier unbiased estimator keeps the score
          scale exact. For keys, the dot product is the product — measure
          bias and slope, not only ||x − x̂||.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/kv-cache">KV cache</a> ·{' '}
          <a className="font-bold underline" href="/animation/efficient-llm-serving">Efficient LLM serving</a> ·{' '}
          <a className="font-bold underline" href="/animation/native-sparse-attention">Native sparse attention</a> ·{' '}
          <a className="font-bold underline" href="/animation/multi-head-latent-attention">Multi-head latent attention</a>
        </p>
        <p className="mt-2 text-sm text-slate-600">
          Source: Zandieh, Daliri, Hadian, Mirrokni, &ldquo;TurboQuant: Online
          Vector Quantization with Near-optimal Distortion Rate&rdquo;,
          arXiv:2504.19874.
        </p>
      </Plate>

      <AssessmentPanel lessonId="turboquant" title="TurboQuant check" />
    </div>
  );
}
