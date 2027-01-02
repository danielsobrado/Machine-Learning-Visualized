import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  SHIPPED, buildFloatingPointLab, cancellationExample,
  gapRows, lossScalingExample, varianceExample,
} from './floatingPointModel.js';

const fmt = (v, d = 4) => (Number.isFinite(v) ? v.toFixed(d) : String(v));
const sci = (v, d = 3) => (Number.isFinite(v) ? v.toExponential(d) : String(v));
const ROW_STYLE = [
  { id: 'fp16', label: 'fp16 (5 exp, 10 mantissa)', color: '#047857' },
  { id: 'bf16', label: 'bf16 (8 exp, 7 mantissa)', color: '#b45309' },
  { id: 'fp32', label: 'fp32 (8 exp, 23 mantissa)', color: '#334155' },
];

export default function FloatingPoint() {
  const lab = useMemo(buildFloatingPointLab, []);
  const [exponent, setExponent] = useState(SHIPPED.exponent);
  const [incrementExponent, setIncrementExponent] = useState(SHIPPED.incrementExponent);
  const [cancelExp, setCancelExp] = useState(8);
  const [varianceExp, setVarianceExp] = useState(6);
  const [scaleExp, setScaleExp] = useState(13);
  const [showAnswer, setShowAnswer] = useState(false);

  const gaps = gapRows(exponent, incrementExponent);
  const gapById = Object.fromEntries(gaps.rows.map((r) => [r.id, r]));
  const cancellation = cancellationExample(10 ** cancelExp);
  const variance = varianceExample(10 ** varianceExp);
  const lossScaling = lossScalingExample(SHIPPED.gradients, 2 ** scaleExp);
  const shipped = Object.fromEntries(lab.shippedGaps.rows.map((r) => [r.id, r]));
  const formats = Object.fromEntries(lab.formats.map((f) => [f.id, f]));
  const sumByMethod = Object.fromEntries(lab.summation.methods.map((m) => [m.method, m]));
  const halfWindow = 2 * gapById.bf16.spacing;
  const ticksFor = (id) => {
    const spacing = gapById[id].spacing;
    const count = Math.floor(halfWindow / spacing);
    if (count > 60) return null; // denser than pixels: draw a band
    return Array.from({ length: 2 * count + 1 }, (_, i) => (i - count) * spacing);
  };
  const xOf = (offset) => 360 + (offset / halfWindow) * 290;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Floating point and numerical stability: fp16, bf16, fp32 and fp64 machine epsilon, ULP spacing growing with magnitude, exact integer limits, catastrophic cancellation, Kahan and pairwise summation, naive versus Welford variance, stable softmax and log-sum-exp overflow and underflow, fp16 loss scaling and bf16 accumulation"
        title="Floating point: the gaps grow with the number"
        note="Exact simulated arithmetic, disclosed: JavaScript numbers are fp64, so fp16, bf16 and fp32 are simulated by rounding every operation result to the target format, round-to-nearest-even, before the next step. Machine epsilon here means the gap from 1 to the next float; unit roundoff is half that. Overflow returns Infinity and underflow a subnormal or signed zero, reported as such, never capped. Shipped settings: magnitude 2^10 = 1024 with an increment of 1, fp32 summation of 2^24 plus a thousand 1s, cancellation at x = 1e8, variance of 1e6+1..1e6+10, logits [1000, 999, 998], fp16 gradients [2e-7, -2e-8, 1e-3] at loss scale 8192. Neighbours: softmax and cross-entropy (where log-sum-exp earns its keep), quantization-aware-training and turboquant (grids chosen on purpose), condition-number (when small errors get amplified)."
      >
        <Steps items={[
          { title: 'A float is sign, exponent, mantissa: range and precision are separate budgets', body: `A binary float stores a sign, an exponent field that sets the scale, and a mantissa field that sets the resolution within that scale. fp16 spends its 16 bits as 5 exponent + 10 mantissa; bf16 as 8 + 7; fp32 as 8 + 23; fp64 as 11 + 52. Exponent bits buy range: fp16 tops out at ${fmt(formats.fp16.maxFinite, 0)}, bf16 and fp32 near ${sci(formats.fp32.maxFinite, 2)}, fp64 near ${sci(formats.fp64.maxFinite, 2)}. Mantissa bits buy resolution: machine epsilon, the gap from 1 to the next float, is 2^-10 = ${sci(formats.fp16.epsilon)} for fp16, 2^-7 = ${fmt(formats.bf16.epsilon)} for bf16, 2^-23 = ${sci(formats.fp32.epsilon)} for fp32 and 2^-52 = ${sci(formats.fp64.epsilon)} for fp64. Below the smallest normal, subnormals trade resolution for a gradual approach to zero: fp16 reaches down to ${sci(formats.fp16.minSubnormal)} but with only a few significant bits left. Every format decision in ML is choosing which budget to starve.`, pass: true },
          { title: 'The number line has gaps, and they double with every binade', body: `Representable floats are not evenly spaced: within [2^e, 2^(e+1)) the spacing (one ULP) is 2^(e - mantissaBits), so it doubles each time the magnitude doubles, while the relative spacing stays at epsilon. At 1000 the gaps are fp16 ${fmt(lab.atThousand[0].spacing, 2)}, bf16 ${fmt(lab.atThousand[1].spacing, 0)} and fp32 ${sci(lab.atThousand[2].spacing)}; at the shipped magnitude 1024 they are ${fmt(shipped.fp16.spacing, 0)}, ${fmt(shipped.bf16.spacing, 0)} and ${sci(shipped.fp32.spacing)}. Adding 1 at 1024 survives in fp16 (spacing exactly 1) and fp32, and vanishes in bf16, whose spacing is 8: the rounded sum is 1024 again. Integers are exact only up to 2^(mantissaBits+1): bf16 ${fmt(formats.bf16.exactIntegerLimit, 0)}, fp16 ${fmt(formats.fp16.exactIntegerLimit, 0)}, fp32 ${fmt(formats.fp32.exactIntegerLimit, 0)}, fp64 2^53. Past that, consecutive integers share a float, which is why token counts, step counters and ids do not belong in bf16. Drag the magnitude slider and watch the tick rows thin out.`, pass: true },
          { title: 'bf16 versus fp16: same 16 bits, opposite starvation', body: `bf16 keeps fp32's 8 exponent bits, so its range matches fp32 (max ${sci(formats.bf16.maxFinite, 2)}, exp overflows only past ${fmt(formats.bf16.expOverflowAt, 1)}) and training rarely overflows; it pays with 7 mantissa bits, epsilon ${fmt(formats.bf16.epsilon)}, so a weight near 1 cannot register an update smaller than about ${fmt(formats.bf16.unitRoundoff)}. fp16 keeps 10 mantissa bits (epsilon ${sci(formats.fp16.epsilon)}) but only 5 exponent bits: max ${fmt(formats.fp16.maxFinite, 0)}, exp(x) already overflows at x = ${fmt(formats.fp16.expOverflowAt, 2)}, and gradients below the smallest normal ${sci(formats.fp16.minNormal)} go subnormal and shed bits. Measured on ${fmt(lab.accumulation.steps, 0)} updates of ${fmt(lab.accumulation.update, 3)} to a weight of 1: bf16 storage never moves (${fmt(lab.accumulation.bf16, 3)} against exact ${fmt(lab.accumulation.exact, 3)}), fp16 lands at ${fmt(lab.accumulation.fp16)}, and an fp32 master copy at ${fmt(lab.accumulation.fp32, 6)}. That is the mixed-precision bargain in one line: compute and store cheap, accumulate in fp32.`, pass: true },
          { title: 'Catastrophic cancellation: subtracting near-equals deletes the answer', body: `sqrt(x+1) - sqrt(x) at x = 1e8 in fp32: both roots round to ${fmt(lab.cancellation.root, 0)}, so the naive difference is exactly ${fmt(lab.cancellation.naive, 0)}, a -100% relative error against the exact ${sci(lab.cancellation.exact, 4)}. The subtraction itself is exact; the damage was done when each root was rounded to a grid whose spacing at 10000 is about 0.001, far wider than the true difference. The algebraically equal form 1 / (sqrt(x+1) + sqrt(x)) adds instead of subtracting and lands at ${sci(lab.cancellation.stable, 4)}, relative error ${sci(lab.cancellation.stableRelativeError, 1)}. Same lesson as the finite-difference floor in the Taylor lesson and the quadratic formula's small root: when a formula subtracts near-equal quantities, rearrange it before blaming precision. More bits only move the cliff; the rearrangement removes it.`, pass: true },
          { title: 'Summation order is an algorithm: naive, sorted, pairwise, Kahan', body: `Add a thousand 1s to 2^24 = ${fmt(SHIPPED.sumBig, 0)} in fp32, where the spacing is ${fmt(lab.summation.spacingAtBig, 0)}: each 1 is below half a spacing, ties-to-even keeps the sum pinned, and naive left-to-right returns ${fmt(sumByMethod.naive.result, 0)}, error ${fmt(sumByMethod.naive.error, 0)} -- every single increment lost. Sorting ascending first lets the 1s accumulate among themselves and is exact (${fmt(sumByMethod.sorted.result, 0)}); pairwise summation, splitting the list recursively, is exact; Kahan compensated summation, which carries the lost low bits in a second variable, is exact. Addition is not associative in floating point: in fp64, (1e16 + 1) - 1e16 = ${fmt(lab.decimalSurprise.associativity.groupedLeft, 0)} while 1 + (1e16 - 1e16) = ${fmt(lab.decimalSurprise.associativity.groupedRight, 0)}, and 0.1 + 0.2 = ${lab.decimalSurprise.sum} because neither decimal is representable in binary. Reduction order is why parallel sums and fused kernels differ in the last bits, and why accumulators are wider than inputs.`, pass: true },
          { title: 'Variance: the textbook formula can return a negative number', body: `Population variance of 1e6+1 .. 1e6+10 is exactly ${fmt(lab.variance.exact, 2)} whatever the offset. The one-pass formula E[x^2] - (E x)^2 in fp32 subtracts two numbers near 1e12 to recover 8.25, and returns ${fmt(lab.variance.naive, 0)}: a negative variance, pure cancellation. Even at offset 1e4 it returns ${fmt(lab.varianceSmallOffset.naive, 1)} instead of 8.25. The two-pass formula, subtracting the mean before squaring, returns ${fmt(lab.variance.twoPass, 2)}; Welford's online update, which never forms x^2 at full offset, also returns ${fmt(lab.variance.welford, 2)} in one pass. This is the computation inside layer normalisation and batch statistics: centre first, or use Welford, and accumulate in fp32 even when activations are bf16. A variance that comes out negative or NaN after a sqrt is this bug until proven otherwise.`, pass: true },
          { title: 'Overflow and underflow: stable softmax and log-sum-exp', body: `Logits [1000, 999, 998]: naive exp gives Infinity for every term (fp64 exp overflows past ${fmt(formats.fp64.expOverflowAt, 0)}), and Infinity / Infinity is NaN. Logits [-1000, -999, -998] underflow the other way: every exp is 0 and 0 / 0 is NaN. Subtracting the max logit before exponentiating changes nothing mathematically -- softmax is shift-invariant -- and everything numerically: the stable probabilities are [${lab.softmax.stable.map((p) => fmt(p, 4)).join(', ')}], identical to logits [2, 1, 0]. Log-sum-exp keeps the shift: LSE = max + log(sum exp(z - max)) = ${fmt(lab.softmax.logSumExp, 4)}, and cross-entropy for target class 0 is LSE - z_target = ${fmt(lab.softmax.crossEntropyTarget0, 4)}, computed without ever forming a probability that could round to 0 or 1. In fp16 the cliff arrives far sooner, at exp(${fmt(formats.fp16.expOverflowAt, 1)}), which is why attention scores and losses are computed in fp32 even in half-precision training.`, pass: true },
          { title: 'Loss scaling: renting fp16 range for small gradients', body: `fp16 gradients [2e-7, -2e-8, 1e-3] stored directly: 2e-7 is subnormal and rounds to ${sci(lab.lossScaling.rows[0].unscaled)} (${fmt(lab.lossScaling.rows[0].unscaledRelativeError * 100, 1)}% error), and -2e-8 underflows to signed zero -- that parameter simply does not update. Multiply the loss by ${fmt(lab.lossScaling.scale, 0)} before backward and every gradient scales with it; stored scaled, then divided back, 2e-7 returns with ${sci(Math.abs(lab.lossScaling.rows[0].recoveredRelativeError), 1)} relative error and -2e-8 survives. The rent is headroom: at this scale any gradient above ${fmt(lab.lossScaling.largestSafeGradient, 2)} overflows fp16 (a gradient of 10 stores as Infinity). Dynamic loss scaling automates the trade: halve the scale and skip the step on overflow, double it after a clean streak. In the shipped trace the scale doubles to 16384 after four clean steps, a gradient spike of 10 overflows and is skipped, the scale halves back to 8192, and one step in nine is sacrificed to keep the rest representable. bf16 needs none of this -- its exponent range matches fp32 -- which is the practical reason bf16 displaced fp16 for training.`, pass: true },
        ]}
        />

        <svg viewBox="0 0 720 250" className="w-full" role="img"
          aria-label={`Representable floats near magnitude ${gaps.magnitude}. Spacing fp16 ${gapById.fp16.spacing}, bf16 ${gapById.bf16.spacing}, fp32 ${gapById.fp32.spacing}. Adding ${gaps.increment} survives in ${gaps.rows.filter((r) => r.incrementSurvives).map((r) => r.id).join(', ') || 'no format shown'}.`}>
          <text x="70" y="24" fontSize="12.5" fill="#334155">
            Representable floats near {fmt(gaps.magnitude, 0)} (window ±{fmt(halfWindow, halfWindow < 1 ? 4 : 0)}), increment {sci(gaps.increment, 1)}
          </text>
          {ROW_STYLE.map((row, i) => {
            const y = 70 + i * 58;
            const ticks = ticksFor(row.id);
            return (
              <g key={row.id}>
                <text x="70" y={y - 12} fontSize="11.5" fill="#334155">
                  {row.label}: spacing {sci(gapById[row.id].spacing, 2)}, +increment {gapById[row.id].incrementSurvives ? `keeps ${sci(gapById[row.id].incrementKept, 1)}` : 'vanishes'}
                </text>
                <line x1={xOf(-halfWindow)} x2={xOf(halfWindow)} y1={y} y2={y} stroke="#e2e8f0" strokeWidth="6" />
                {ticks === null
                  ? <line x1={xOf(-halfWindow)} x2={xOf(halfWindow)} y1={y} y2={y} stroke={row.color} strokeWidth="2.4" />
                  : ticks.map((offset) => (
                    <line key={offset} x1={xOf(offset)} x2={xOf(offset)} y1={y - 9} y2={y + 9}
                      stroke={row.color} strokeWidth={offset === 0 ? 2.6 : 1.6} />
                  ))}
              </g>
            );
          })}
          <text x="70" y="238" fontSize="11" fill="#64748b">
            Centre tick is the magnitude itself. A solid band means ticks are denser than pixels at this window.
          </text>
        </svg>

        <ControlBench label="Floating point bench">
          <Slider label="Magnitude (log2)" value={exponent} min={0} max={16} step={1}
            onChange={setExponent} format={(v) => `2^${v} = ${fmt(2 ** v, 0)}`}
            help="Spacing doubles per step. Past 2^16 fp16 itself overflows." />
          <Slider label="Increment (log2)" value={incrementExponent} min={-10} max={6} step={1}
            onChange={setIncrementExponent} format={(v) => `2^${v}`}
            help="Does magnitude + increment round back to magnitude? Half a spacing is the cliff." />
          <Slider label="Cancellation x (log10)" value={cancelExp} min={4} max={10} step={1}
            onChange={setCancelExp} format={(v) => `1e${v}`}
            help="sqrt(x+1) - sqrt(x) in fp32, naive against the rearranged form." />
          <Slider label="Variance offset (log10)" value={varianceExp} min={0} max={7} step={1}
            onChange={setVarianceExp} format={(v) => `1e${v}`}
            help="Variance of offset+1..offset+10 in fp32: naive, two-pass, Welford." />
          <Slider label="Loss scale (log2)" value={scaleExp} min={0} max={20} step={1}
            onChange={setScaleExp} format={(v) => `${fmt(2 ** v, 0)}`}
            help="fp16 gradient storage at this scale: rescue below, overflow above." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Spacing at magnitude ${fmt(gaps.magnitude, 0)}`,
            value: ROW_STYLE.map((row) => `${row.id} ULP ${sci(gapById[row.id].spacing, 2)}${gapById[row.id].overflowed ? ' (magnitude itself overflows)' : ''}, +${sci(gaps.increment, 0)} ${gapById[row.id].incrementSurvives ? `keeps ${sci(gapById[row.id].incrementKept, 1)}` : 'vanishes'}`).join('; '),
            detail: 'Relative spacing is epsilon in every binade; absolute spacing is what swallows increments.',
          },
          {
            label: `Cancellation at x = 1e${cancelExp} (fp32)`,
            value: `naive sqrt(x+1)-sqrt(x) = ${sci(cancellation.naive, 3)}; rearranged = ${sci(cancellation.stable, 4)}; exact = ${sci(cancellation.exact, 4)}; naive relative error ${fmt(cancellation.naiveRelativeError * 100, 1)}%`,
            detail: 'The roots rounded onto a grid wider than their difference. Rearrangement, not more bits, is the fix.',
          },
          {
            label: `Variance at offset 1e${varianceExp} (fp32, exact 8.25)`,
            value: `naive E[x^2]-(E x)^2 = ${fmt(variance.naive, 2)}; two-pass = ${fmt(variance.twoPass, 2)}; Welford = ${fmt(variance.welford, 2)}; mean = ${fmt(variance.mean, 1)}`,
            detail: 'Centre before squaring, or update online. A negative variance is cancellation, not data.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: `Loss scaling at scale ${fmt(lossScaling.scale, 0)} (fp16 gradients)`,
            value: lossScaling.rows.map((r) => `${sci(r.gradient, 0)}: unscaled ${sci(r.unscaled, 2)}, recovered ${sci(r.recovered, 3)}`).join('; ')
              + `; largest safe gradient ${fmt(lossScaling.largestSafeGradient, 2)}`,
            detail: 'Scale up to escape subnormals, pay with overflow headroom. Dynamic scaling moves the scale for you.',
          },
          {
            label: 'Summation and accumulation (shipped)',
            value: `2^24 + 1000x1 in fp32: naive ${fmt(sumByMethod.naive.result, 0)} (error ${fmt(sumByMethod.naive.error, 0)}), sorted/Kahan/pairwise ${fmt(sumByMethod.kahan.result, 0)} exact; 100 updates of -0.001 from weight 1: bf16 ${fmt(lab.accumulation.bf16, 3)}, fp16 ${fmt(lab.accumulation.fp16)}, fp32 master ${fmt(lab.accumulation.fp32, 6)}`,
            detail: 'Accumulate wider than you store. Order and compensation decide whether small terms exist.',
          },
          {
            label: 'Numbers to remember (shipped)',
            value: `Epsilon fp16 ${sci(formats.fp16.epsilon, 1)}, bf16 ${fmt(formats.bf16.epsilon)}, fp32 ${sci(formats.fp32.epsilon, 1)}; max fp16 ${fmt(formats.fp16.maxFinite, 0)} vs bf16/fp32 ~3.4e38; exact integers bf16 256, fp16 2048, fp32 16777216; spacing at 1024: fp16 1, bf16 8, fp32 ${sci(shipped.fp32.spacing, 1)}; naive variance -131072 vs exact 8.25; stable softmax [${lab.softmax.stable.map((p) => fmt(p, 3)).join(', ')}] where naive is NaN`,
            detail: 'Each headline claim of the lesson with its measured number attached.',
          },
        ]}
        />
        <Formula lines={[
          'Format: sign + exponent bits (range) + mantissa bits (resolution); fp16 5+10, bf16 8+7, fp32 8+23, fp64 11+52',
          'Machine epsilon (gap at 1) = 2^-mantissaBits; unit roundoff = half that; spacing in [2^e, 2^(e+1)) = 2^(e - mantissaBits)',
          'Exact integers up to 2^(mantissaBits+1): bf16 256, fp16 2048, fp32 16777216, fp64 2^53',
          'Max finite fp16 65504 (exp overflows at 11.09); bf16/fp32 ~3.4e38 (exp at 88.7); fp64 ~1.8e308 (exp at 709.8)',
          'Cancellation repair: sqrt(x+1) - sqrt(x) = 1 / (sqrt(x+1) + sqrt(x)); centre before squaring for variance',
          'Kahan: carry the lost low bits as compensation; pairwise: split the reduction; sorted: small terms first',
          'Welford: delta = x - mean; mean += delta/n; M2 += delta * (x - mean); variance = M2/n (population)',
          'Stable softmax: subtract max logit; log-sum-exp = max + log(sum exp(z - max)); cross-entropy = LSE - z_target',
          'Loss scaling: store fp16(scale * grad), divide scale back out; overflow halves scale and skips, clean streak doubles it',
          'Mixed precision: store/compute bf16 or fp16, accumulate and keep master weights in fp32',
        ]}
        />
        <Note tone="accent" label="Check" title="Training in bf16, the loss plateaus and weights stop moving although gradients are nonzero and the learning rate looks sane. A teammate proposes loss scaling. What is wrong, and what actually fixes it?">
          <p>{showAnswer
            ? 'Loss scaling fixes fp16 range: gradients underflowing to subnormal or zero. bf16 has fp32 exponent range, so range is not the problem; resolution is. Near a weight of 1, bf16 spacing is 0.0078125, so an update of 0.001 rounds straight back -- measured here, 100 such updates move a bf16 weight from 1 to exactly 1, while an fp32 master copy reaches 0.900001. The fix is fp32 master weights (and fp32 accumulation), so small updates accumulate somewhere with a finer grid and only the stored copy is rounded to bf16.'
            : 'Ask which budget bf16 starves -- exponent range or mantissa resolution -- and compare the update size with the spacing near the weight.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../softmax">softmax</a>{' '}
          (shift invariance and the Jacobian),{' '}
          <a href="../cross-entropy">cross-entropy</a>{' '}
          (log-sum-exp as a loss),{' '}
          <a href="../quantization-aware-training">quantization-aware training</a>{' '}
          (grids chosen on purpose), and{' '}
          <a href="../condition-number">condition number</a>{' '}
          (when small rounding errors get amplified).
        </p>
      </Plate>
    </div>
  );
}
