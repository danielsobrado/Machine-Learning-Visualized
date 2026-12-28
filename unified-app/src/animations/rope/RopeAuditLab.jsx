import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { buildRopeAudit } from './ropeAuditModel.js';

export default function RopeAuditLab() {
  const [context, setContext] = useState(8192);
  const [scale, setScale] = useState(4);
  const [rotaryPercent, setRotaryPercent] = useState(100);
  const [showAnswer, setShowAnswer] = useState(false);
  const audit = useMemo(
    () => buildRopeAudit({ context, scale, rotaryPercent }),
    [context, scale, rotaryPercent],
  );
  const { spectrum, scaling, partial, pairing, precision, identity } = audit;

  return (
    <Plate
      label="RoPE audit"
      title="Relative, with a spectrum: wavelengths, scaling and precision"
      note="Exact numbers at head width d = 128, base 10000: closed-form spectrum and scaling ratios, a fixed pairing example, float-spacing identities. Neighbours: positional-encoding, self-attention, kv-cache, long-context-frontier-models."
    >
      <div className="grid gap-4 md:grid-cols-3">
        <Slider label="Context length" value={context} min={1024} max={131072} step={1024} format={(v) => v.toLocaleString()} help="Positions the head must tell apart." onChange={setContext} />
        <Slider label="Extension scale" value={scale} min={2} max={16} step={1} format={(v) => `${v.toFixed(0)}×`} help="Stretch factor for PI / NTK / YaRN." onChange={setScale} />
        <Slider label="Rotary dimensions" value={rotaryPercent} min={25} max={100} step={25} format={(v) => `${v.toFixed(0)}%`} help="Share of the head that rotates (partial RoPE)." onChange={setRotaryPercent} />
      </div>

      <Readouts columns={4} items={[
        { label: 'Frequency spectrum', value: `λ from 6.3 to ${Math.round(spectrum.lambdaLast).toLocaleString()}`, detail: `Pair 0 always turns once every 2π ≈ 6.3 positions (theta = 1 whatever the base); the slowest pair's wavelength is 2π·base^((d−2)/d) = ${Math.round(spectrum.lambdaLast).toLocaleString()}, not 2π·base. At context ${context.toLocaleString()}, ${spectrum.neverFullTurn} of ${spectrum.pairs} pairs never complete one turn — they are the long-range clocks, and their angles at the last position are untrained territory when context grows past training` },
        { label: 'Slowest pair at full context', value: `${spectrum.slowestTurns.toFixed(2)} turns`, detail: `Extrapolation failure is mostly these slow pairs entering angles never seen in training, while fast pairs have wrapped thousands of times. Raising the base (500,000 in Llama 3) stretches the slowest wavelength to about 2.56M — at 8k context it turns 0.003 times, so most pairs are nearly position-blind locally and the model must learn around that` },
        { label: 'Positional envelope', value: `mean cos: ${spectrum.envelopeAtOne.toFixed(2)} at offset 1 → ${spectrum.envelopeAtContext.toFixed(2)} at ${context.toLocaleString()}`, detail: 'Averaged over pairs with content aligned, the positional part of the score decays and oscillates with offset — RoPE has a soft long-term decay built in, but no monotone distance penalty like ALiBi: distant offsets can score higher than nearer ones when slow pairs come back into phase' },
        { label: 'Identity at a huge shift', value: `score change ${identity.scoreChange.toExponential(1)} · norm change ${identity.normChange.toExponential(1)}`, detail: `Shifting both positions by ${context.toLocaleString()} changes the score only at float64 rounding level, and rotation preserves norms exactly. The relative-only identity is algebra; long-context failure is statistical (unseen slow-pair angles) and numerical (below), never the formula breaking` },
      ]} />

      <Readouts columns={4} items={[
        { label: `Position interpolation, ${scale}×`, value: `neighbour angle 1 → ${scaling.piNeighbourAngle.toFixed(3)} rad`, detail: 'PI divides every position by the scale, so all angles land in the trained range — but neighbouring tokens now differ by a fraction of a radian in even the fastest pair. Local resolution is what PI spends; that is why it usually needs fine-tuning to recover' },
        { label: `NTK-aware base, ${scale}×`, value: `base 10,000 → ${Math.round(scaling.ntkBase).toLocaleString()}`, detail: `Raising the base by scale^(d/(d−2)) slows the slowest pair by exactly 1/${scale} (ratio ${scaling.ntkSlowestRatio.toFixed(3)}), a mid pair by ${scaling.ntkMidRatio.toFixed(2)}, and pair 0 not at all. Fast clocks keep neighbour resolution; slow clocks are stretched into the new context. One knob, frequency-dependent effect` },
        { label: `YaRN by parts, ${scale}×`, value: `${scaling.yarn.untouched} untouched · ${scaling.yarn.ramped} ramped · ${scaling.yarn.interpolated} interpolated`, detail: `Pairs turning many times in training (context/wavelength > 32) are not interpolated at all, pairs that barely turn (< 1) are fully interpolated, the rest blend. YaRN also multiplies attention logits by 0.1·ln(scale) + 1 = ${scaling.yarnAttentionScale.toFixed(3)} to counter the entropy growth of longer contexts — a temperature change hiding inside a position method` },
        { label: `Partial rotary, ${partial.rotaryDims} of 128 dims`, value: `${(partial.positionalShare * 100).toFixed(0)}% of dims carry position`, detail: 'Unrotated dimensions contribute the same dot product at every offset — position-blind content matching, which is sometimes the point (and why MLA keeps a small decoupled RoPE key). But the frequencies are defined over the rotary width, not the head width: halving rotary dims at fixed base changes every theta, not just the count' },
      ]} />

      <Readouts columns={3} items={[
        { label: 'Pairing convention bug', value: `interleaved ${pairing.interleaved.toFixed(3)} vs half-split ${pairing.halfSplit.toFixed(3)}`, detail: `Same q, k, positions and base; only the pairing of dimensions differs, and the score moves. Permuting the Q/K projection rows to match the other convention restores ${pairing.permuted.toFixed(3)} exactly. Converting a checkpoint between implementations without that permutation silently scrambles every head — no shape error, just worse text` },
        { label: 'Angle precision', value: `fast angle ${precision.fastAngle.toLocaleString()} rad · bf16 spacing ${precision.bf16Spacing}`, detail: `At the last position the fastest pair's angle is ${precision.fastAngle.toLocaleString()} radians. Adjacent bf16 values there are ${precision.bf16Spacing} radians apart — cos/sin of a bf16 angle is essentially random phase. Angles and inv_freq must be computed in fp32 (spacing ${precision.fp32Spacing.toExponential(1)} here) even when the model runs in bf16${precision.fp16Overflows ? '; the angle also overflows fp16 entirely (max 65,504)' : ''}` },
        { label: 'inv_freq precision', value: `slowest theta ${precision.thetaLast.toExponential(2)}`, detail: `Only about twice fp16's smallest normal (${precision.fp16MinNormal.toExponential(1)}) at base 10,000 — and at base 500,000 the slowest theta is ${precision.thetaLastLargeBase.toExponential(2)}, below it, so an fp16 inv_freq buffer stores those pairs as subnormals with a few bits of precision, or zero. The long-range clocks are exactly the ones low precision destroys first` },
      ]} />

      <Formula lines={[
        'theta_i = base^(−2i/d), wavelength λ_i = 2π/theta_i: λ runs 6.3 → 2π·base^((d−2)/d), and pair 0 ignores the base',
        '(R_m q)·(R_n k) = q·R_(n−m) k and ||R_m q|| = ||q||: relative-only score, norm preserved, at any shift',
        'PI spends neighbour resolution (angle /scale); NTK spends slow-pair speed (base ×scale^(d/(d−2))); YaRN interpolates by turns-in-training and rescales logits',
        'interleaved vs half-split pairing are equivalent only with the matching row permutation of W_Q and W_K',
      ]} />

      <Note tone="accent" label="Check" title="A checkpoint trained with interleaved RoPE pairs is loaded into code that uses half-split pairing. Shapes match and it runs. Is it the same model?">
        <p>
          {showAnswer
            ? 'No. The pairing decides which dimensions rotate together at each frequency, so every attention score changes — −0.897 vs −1.049 in the exact example above — with no error raised. It becomes the same model only after permuting the rows of the Q and K projections (and any per-head norm gains) to match the new pairing, which restores the score exactly. This is a real conversion bug class between RoPE implementations.'
            : 'Compare the interleaved and half-split scores in the pairing readout above.'}
        </p>
        <button type="button" className="ds-btn" onClick={() => setShowAnswer((value) => !value)}>
          {showAnswer ? 'Hide answer' : 'Show answer'}
        </button>
      </Note>
    </Plate>
  );
}
