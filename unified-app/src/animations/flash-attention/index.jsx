import React, { useMemo, useState } from 'react';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import { planFlash } from './flashAttentionModel';

const mb = (bytes) => (bytes >= 1024 ** 3
  ? `${(bytes / 1024 ** 3).toFixed(2)} GiB`
  : `${(bytes / 1024 ** 2).toFixed(1)} MiB`);
const pct = (x, digits = 1) => `${(x * 100).toFixed(digits)}%`;

export default function FlashAttentionAnimation() {
  const [logN, setLogN] = useState(13); // 8192
  const [d, setD] = useState(128);
  const [tileQ, setTileQ] = useState(128);
  const [causal, setCausal] = useState(true);
  const n = 2 ** logN;
  const plan = useMemo(
    () => planFlash({ n, d, tileQ, causal }),
    [n, d, tileQ, causal],
  );
  const { traffic } = plan;

  return (
    <div className="space-y-6">
      <Plate
        label="Exactness"
        title="Same attention, different schedule — the tiles never leave SRAM"
        note="FlashAttention is not an approximation and not sparse attention. It computes dense scaled dot-product attention exactly, but in tiles small enough to live in on-chip SRAM, keeping a running maximum, denominator and output accumulator per query row (online softmax) instead of writing the N×N score and probability matrices to HBM and reading them back. The plate above streams key/value tiles past one query block. Below, a real tiled implementation runs against the dense reference on identical seeded inputs — the old version of this page quoted invented speedups from panels that computed nothing; everything here is computed, and paper numbers are labelled as reported."
      >
        <Formula lines={[
          'm ← max(m, max tile scores)      l ← l·e^(m_old − m) + Σ e^(s − m)',
          'acc ← acc·e^(m_old − m) + Σ e^(s − m)·v        out = acc / l',
          'FLOPs = 4N²d either way — tiling moves bytes, not arithmetic',
        ]} />
        <Readouts items={[
          {
            label: 'Tiled vs dense, max difference',
            value: plan.exactness.toExponential(1),
            detail: 'seeded 64×16 head, 16×16 tiles, identical inputs',
          },
          {
            label: 'At extreme scores',
            value: plan.hotExactness.toExponential(1),
            detail: `largest score ${Math.round(plan.hotMaxScore)}; naive exp() overflows past ~709, the online schedule never exponentiates an unshifted score`,
          },
          {
            label: 'Rescales while streaming',
            value: `${plan.rescales}`,
            detail: 'each time a tile raises the running max, earlier partial sums shrink by e^(m_old − m)',
          },
          {
            label: 'Reported, not measured here',
            value: '2–4× vs baselines',
            detail: 'FlashAttention paper, A100, long sequences; FlashAttention-2 reports ~2× again. Speed depends on length, head dim and kernel',
          },
        ]} />
      </Plate>

      <Plate
        label="HBM traffic"
        title="The win is bytes not moved, and tile height sets its size"
        note={`Traffic model per head on stated hardware (${plan.hardware.name}: 164 KB shared memory per SM, ~2.0 TB/s HBM, 312 TFLOP/s bf16, ridge at ${traffic.ridgeIntensity} FLOP/byte). Standard unfused attention writes S, reads S, writes P, reads P: four passes over an N×N matrix. The tiled schedule reads Q once and re-reads K and V once per query block, so its traffic falls as the query tile grows taller — the ratio is about 2·tile/d. L2 reuse is ignored, so treat this as a model of the schedule, not a benchmark. Note the standard kernel's arithmetic intensity sits far below the ridge: it is waiting on memory, which is the whole problem FlashAttention attacks.`}
      >
        <ControlBench label="Shape">
          <Slider label="Sequence length" value={logN} min={10} max={15} step={1} onChange={setLogN} format={() => n.toLocaleString()} help="tokens per head" />
          <Slider label="Head dimension" value={d} min={32} max={256} step={32} onChange={setD} />
          <Slider label="Query tile height" value={tileQ} min={32} max={256} step={32} onChange={setTileQ} help="rows held in SRAM" />
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Mask</span></span>
            <select value={causal ? 'causal' : 'full'} onChange={(e) => setCausal(e.target.value === 'causal')} className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm">
              <option value="causal">Causal</option>
              <option value="full">Full (bidirectional)</option>
            </select>
            <span className="nb-slider-help">causal tiles above the diagonal are skipped</span>
          </label>
        </ControlBench>
        <BarTrack
          label={`Standard HBM traffic — ${mb(traffic.standardBytes)} per head`}
          value={mb(traffic.standardBytes)}
          width={100}
          tone="bad"
        />
        <BarTrack
          label={`Tiled HBM traffic — ${mb(traffic.flashBytes)} per head`}
          value={mb(traffic.flashBytes)}
          width={(traffic.flashBytes / traffic.standardBytes) * 100}
          tone="warn"
        />
        <Readouts items={[
          {
            label: 'Traffic ratio',
            value: `${traffic.trafficRatio.toFixed(2)}× less`,
            detail: `about 2·tile/d = ${(2 * tileQ / d).toFixed(2)} at this shape; taller tiles or smaller heads widen it`,
          },
          {
            label: 'Arithmetic intensity, standard → tiled',
            value: `${traffic.standardIntensity.toFixed(0)} → ${traffic.flashIntensity.toFixed(0)} FLOP/B`,
            detail: `ridge ${traffic.ridgeIntensity} FLOP/B on the stated A100; below it, memory is the bottleneck`,
          },
          {
            label: 'Score matrix if materialised',
            value: mb(traffic.scoreMatrixBytes),
            detail: 'per head, fp16; at 32k tokens that is 2 GiB for numbers used once',
          },
          {
            label: 'What the tiled kernel stores',
            value: mb(traffic.flashStoredBytes),
            detail: 'output plus one log-sum-exp per row — linear in N, not N²',
          },
        ]} />
        {plan.tileSweep.map((row) => (
          <BarTrack
            key={row.tileQ}
            label={`Query tile ${row.tileQ} — traffic ratio ${row.trafficRatio.toFixed(2)}×, largest K/V tile fitting SRAM ${row.largestTileK || 'none'}`}
            value={`${row.trafficRatio.toFixed(2)}×`}
            width={(row.flashBytes / plan.tileSweep[0].flashBytes) * 100}
            tone={row.tileQ === tileQ ? 'warn' : 'accent'}
          />
        ))}
      </Plate>

      <Plate
        label="SRAM tile sizing"
        title="The accumulator is fp32, and that is what bounds the tile"
        note="Tiles are sized by shared memory, not chosen freely. Q, K and V tiles sit in fp16, but the output accumulator and score tile are kept in fp32, so a tall query tile at head dim 128 cannot fit at all: the accumulator alone is half the SRAM. Real kernels split work across warps and keep scores in registers, which shifts the exact numbers, but the constraint is the same — tile shape is a hardware budget, and head dimension spends it."
      >
        <Readouts items={[
          {
            label: `Largest K/V tile beside query tile ${tileQ}, d=${d}`,
            value: plan.largestTileK ? `${plan.largestTileK} rows` : 'does not fit',
            detail: plan.largestTileK
              ? `footprint ${mb(plan.sram.bytes)} of ${mb(plan.sram.sramBytes)} shared memory`
              : 'Q tile plus fp32 accumulator already exceed 164 KB; shrink the query tile or the head',
          },
          {
            label: 'Query tile 256, d=128',
            value: 'impossible',
            detail: 'fp32 accumulator 128 KiB + Q tile 64 KiB, before K, V or scores',
          },
          {
            label: 'Query tile 128, d=128',
            value: 'K/V tile ≤ 64',
            detail: 'the classic FlashAttention-2 shape on A100 is in this neighbourhood',
          },
        ]} />
      </Plate>

      <Plate
        label="Causal skipping"
        title="Masked tiles are skipped whole, diagonal tiles are not"
        note="With a causal mask, tiles entirely above the diagonal contribute exactly zero and the kernel never loads them — roughly half the tiles at long lengths. Diagonal tiles are computed densely and masked inside, so a small share of computed pairs is wasted; that share shrinks as tiles get smaller relative to the sequence. This is the one place FlashAttention does reduce arithmetic, and it is the mask's doing, not the tiling's."
      >
        <Readouts items={[
          {
            label: 'Tiles visited / skipped',
            value: `${plan.causalTiles.visited.toLocaleString()} / ${plan.causalTiles.skipped.toLocaleString()}`,
            detail: `${plan.causalTiles.blocks}×${plan.causalTiles.blocks} tile grid at N=${n.toLocaleString()}, tile ${tileQ}`,
          },
          {
            label: 'Pairs computed vs dense',
            value: pct(plan.causalTiles.computedShare),
            detail: 'the other half is never loaded, let alone multiplied',
          },
          {
            label: 'Wasted inside diagonal tiles',
            value: pct(plan.causalTiles.wastedShare),
            detail: 'computed then masked; smaller tiles waste less and move more bytes',
          },
          {
            label: 'Mask',
            value: causal ? 'causal' : 'full',
            detail: causal ? 'skipping active in the exactness check above' : 'bidirectional: every tile is visited, nothing to skip',
          },
        ]} />
      </Plate>

      <Plate
        label="Backward pass"
        title="Recompute the scores instead of storing them"
        note="Training needs the attention probabilities again in the backward pass. The standard implementation keeps the whole N×N matrix in HBM for that. FlashAttention stores only the output and one log-sum-exp per row, then recomputes score tiles from Q and K in SRAM during backward. That is deliberately more arithmetic — one extra QKᵀ — bought because recomputing on chip is cheaper than reading the matrix back from HBM. It is the clearest sign of the regime: FLOPs are cheap, bytes are not."
      >
        <Readouts items={[
          {
            label: 'Extra arithmetic from recompute',
            value: `+${pct(plan.backward.extraFlopShare, 0)} FLOPs`,
            detail: 'one extra QKᵀ on a forward+backward of 12N²d',
          },
          {
            label: 'Stored for backward, standard',
            value: mb(plan.backward.storedStandardBytes),
            detail: 'the probability matrix, per head',
          },
          {
            label: 'Stored for backward, tiled',
            value: mb(plan.backward.storedFlashBytes),
            detail: 'output plus log-sum-exp per row',
          },
        ]} />
        <NoteRow>
          <Note label="When it does not help">
            Short sequences: the score matrix is tiny, traffic is not the
            bottleneck, and kernel launch and tiling overhead can eat the
            gain. Decode with one query row is a different regime again —
            there the KV cache read dominates, which is the serving and
            MLA lessons' territory, not this one's.
          </Note>
          <Note label="Not the same as">
            Sparse attention (skips pairs by design, changes the result),
            grouped-query attention (stores fewer KV heads), and KV-cache
            paging (where the cache lives). FlashAttention changes only
            the schedule of exact dense attention.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          &ldquo;FlashAttention makes attention linear.&rdquo; It does not:
          the FLOPs stay 4N²d and every required pair is still computed —
          here the tiled result matches dense to {plan.exactness.toExponential(1)}.
          What falls is HBM traffic (about 2·tile/d, {traffic.trafficRatio.toFixed(1)}×
          at this shape) and stored state (N² down to N). If a speedup
          claim does not state sequence length, head dimension and
          hardware, it is not a claim about FlashAttention.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/self-attention">Self-attention</a> ·{' '}
          <a className="font-bold underline" href="/animation/attention-masks">Attention masks</a> ·{' '}
          <a className="font-bold underline" href="/animation/kv-cache">KV cache</a> ·{' '}
          <a className="font-bold underline" href="/animation/multi-head-latent-attention">MLA</a> ·{' '}
          <a className="font-bold underline" href="/animation/efficient-llm-serving">Efficient serving</a>
        </p>
      </Plate>
    </div>
  );
}
