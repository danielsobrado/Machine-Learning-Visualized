import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { buildFineTuningAudit } from './fineTuningAuditModel.js';

export default function FineTuningAuditLab() {
  const [rank, setRank] = useState(16);
  const [lrScale, setLrScale] = useState(1);
  const [dup, setDup] = useState(30);
  const [minority, setMinority] = useState(5);
  const [overlap, setOverlap] = useState(20);
  const [showAnswer, setShowAnswer] = useState(false);
  const a = useMemo(() => buildFineTuningAudit({
    rank, lrScale, duplicateShare: dup / 100, minorityShare: minority / 100, overlapShare: overlap / 100,
  }), [rank, lrScale, dup, minority, overlap]);
  const m = a.memory;
  return (
    <Plate label="fine-tuning audit" title="Freeze most weights, price the rest"
      note="Exact accounting on a 7B-like geometry (32 layers, d=4096, four adapted matrices per layer), activations excluded and stated. Neighbours: bert, llm-training-objectives, optimizers, regularization.">
      <div className="grid gap-4 md:grid-cols-5">
        <Slider label="LoRA rank r" value={rank} min={4} max={64} step={4} format={(v) => `${v.toFixed(0)}`} help="Alpha held at 32, so scale is 32/r." onChange={setRank} />
        <Slider label="Peak learning rate (× reference)" value={lrScale} min={0.25} max={4} step={0.25} format={(v) => `${v.toFixed(2)}×`} help="5% linear warmup, cosine decay to zero." onChange={setLrScale} />
        <Slider label="Duplicate rows (%)" value={dup} min={0} max={90} step={5} format={(v) => `${v.toFixed(0)}%`} help="Share of 10,000 SFT rows that are copies." onChange={setDup} />
        <Slider label="Minority class (%)" value={minority} min={1} max={50} step={1} format={(v) => `${v.toFixed(0)}%`} help="Positive share of the training labels." onChange={setMinority} />
        <Slider label="Eval overlap (%)" value={overlap} min={0} max={50} step={5} format={(v) => `${v.toFixed(0)}%`} help="Benchmark items that leaked into training." onChange={setOverlap} />
      </div>
      <Readouts columns={4} items={[
        { label: 'Optimizer state is the memory', value: `full mixed ${m.fullMixedGB.toFixed(0)} GB · LoRA ${m.loraGB.toFixed(1)} GB · QLoRA ${m.qloraGB.toFixed(1)} GB`, detail: `At 16 bytes per parameter (fp32 master, gradient and two Adam moments) full fine-tuning needs ${m.fullMixedGB.toFixed(0)} GB before activations; pure bf16 Adam is 12 bytes, ${m.fullBf16GB.toFixed(0)} GB. LoRA still stores the frozen bf16 base, so its floor is 14 GB plus adapter state — any table showing LoRA training a 7B model in 10 GB has forgotten the base. QLoRA's 4-bit base is 3.5 GB before scales, adapters and activations` },
        { label: 'Rank buys capacity, alpha sets scale', value: `${(m.adapter / 1e6).toFixed(1)}M trainable (${(m.adapterFraction * 100).toFixed(2)}%), scale ${a.alphaScale.toFixed(2)}`, detail: `Rank ${rank} on four matrices per layer trains ${(m.adapter / 1e6).toFixed(1)}M parameters and stores as a ${m.adapterStorageMB.toFixed(0)} MB bf16 adapter. The update is (alpha/r)·BA, so doubling rank at fixed alpha halves the scale of every learned direction — rank and alpha are one knob seen from two sides, and raising rank without touching alpha can shrink the effective step` },
        { label: 'Forgetting is quadratic in drift', value: `drift ${a.forgetting.drift.toFixed(2)} → old-loss +${a.forgetting.oldLossIncrease.toFixed(3)}`, detail: 'Toy with exact shape: near an old-task optimum, loss rises with the square of parameter drift along old-sensitive directions. Warmup plus cosine decay makes mean learning rate half the peak, so drift tracks peak LR — and doubling peak LR quadruples the forgetting term, which is why fine-tuning learning rates are small and schedules decay. Frozen-base adapters constrain which directions can drift at all' },
        { label: 'Merging adapters can cancel', value: `aligned ${a.merge.aligned.toFixed(2)} · orthogonal ${a.merge.orthogonal.toFixed(2)} · opposed ${a.merge.opposed.toFixed(2)}`, detail: 'Two unit-norm adapter updates merged by addition: identical directions double, orthogonal ones grow by √2, and at cosine −0.5 they cancel back to unit norm. Merging is exact arithmetic, not free composition — adapters trained on conflicting styles interfere in proportion to their alignment, and the merged model must be evaluated, not assumed' },
      ]} />
      <Readouts columns={4} items={[
        { label: 'Duplicates are hidden epochs', value: `${a.data.unique.toFixed(0)} unique rows, ${a.data.effectiveEpochs.toFixed(1)} effective epochs`, detail: `With ${dup}% of 10,000 rows being copies, only ${a.data.unique.toFixed(0)} examples are distinct, and three nominal epochs revisit each unique example ${a.data.effectiveEpochs.toFixed(1)} times. Duplicates do not add coverage; they raise the memorization pressure on the copied patterns and shrink the validation signal if copies straddle the split` },
        { label: 'Imbalance moves the prior', value: `logit shift ${a.data.priorLogitShift.toFixed(2)}, class-weight ratio ${a.data.classWeightRatio.toFixed(0)}×`, detail: `At ${minority}% positives the training prior shifts every logit by log(${minority}/${100 - minority}) = ${a.data.priorLogitShift.toFixed(2)} against the minority class. Class weights or resampling can cancel the shift, but they spend effective sample size on repeated minority examples — the same duplicate economics as above. Report per-class metrics; accuracy hides this completely` },
        { label: 'Leakage inflates the score', value: `true 70% reads ${(a.data.observedAccuracy * 100).toFixed(1)}% at ${overlap}% overlap`, detail: 'If leaked benchmark items are answered from memory at 98% and the rest at a true 70%, the observed score is the mixture. No method choice repairs this: the benchmark stops being an independent test, and checkpoint selection on it selects for memorization. Deduplicate against eval sets, not only within training data' },
        { label: 'Checkpoint selection has a price', value: `best of 20 on n=500 inflates ≈${(a.selection.inflation * 100).toFixed(1)} points`, detail: `Validation accuracy on 500 items carries binomial noise sd ${(a.selection.sd * 100).toFixed(1)} points; picking the best of 20 checkpoints keeps the luckiest noise draw, worth about ${(a.selection.inflation * 100).toFixed(1)} points of phantom gain. Larger validation sets and fewer, predeclared comparisons are the fix — the same selection bias as peeking in sequential testing` },
      ]} />
      <Formula lines={[
        'memory: full mixed = 16 bytes/param (master+grad+Adam), bf16 Adam = 12, adapter trainable = 12, frozen base = 2 (bf16) or 0.5 (4-bit), activations excluded',
        'LoRA update = (alpha/r)·BA, rank at most r; merging adds updates, ‖u+v‖² = ‖u‖²+‖v‖²+2cos',
        'schedule mean LR = peak/2 for 5% warmup + cosine to zero; old-task loss increase ≈ drift²/2 near its optimum',
        'observed accuracy = overlap·memorized + (1−overlap)·true; prior logit shift = log(p/(1−p))',
      ]} />
      <Note tone="accent" label="Check" title="True accuracy is 70%, but 20% of the benchmark leaked into SFT data and is answered from memory at 98%. What score do you report?">
        <p>{showAnswer
          ? '75.6%: 0.2×98 + 0.8×70. The 5.6 phantom points belong to the leak, not the method — and a LoRA-vs-full comparison run on this benchmark mostly compares memorization.'
          : 'Mix the two populations by their shares.'}</p>
        <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
      </Note>
    </Plate>
  );
}
