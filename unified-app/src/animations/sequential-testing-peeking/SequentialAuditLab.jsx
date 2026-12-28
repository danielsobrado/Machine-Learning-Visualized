import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider } from '../_shared/notebook';
import { buildSequentialAudit } from './sequentialAuditModel.js';

const pct = (v) => `${(v * 100).toFixed(2)}%`;

export default function SequentialAuditLab() {
  const [looks, setLooks] = useState(5);
  const [n, setN] = useState(200);
  const [showAnswer, setShowAnswer] = useState(false);
  const a = useMemo(() => buildSequentialAudit({ looks, n }), [looks, n]);
  const obfFirst = a.obfSpending[0];
  const pocFirst = a.pocockSpending[0];

  return (
    <Plate label="Sequential audit" title="Spend alpha, price the stop"
      note="Exact Lan–DeMets spending, mixture e-values and confidence sequences; seeded simulation only for stopping bias. Neighbours: hypothesis-testing-intuition, ab-testing-foundations, power-sample-size.">
      <div className="grid gap-4 md:grid-cols-2">
        <Slider label="Planned looks" value={looks} min={2} max={20} step={1} format={(v) => `${v.toFixed(0)}`} help="Equally spaced in information." onChange={setLooks} />
        <Slider label="Observations so far (n)" value={n} min={20} max={2000} step={20} format={(v) => `${v.toFixed(0)}`} help="For the always-valid interval width." onChange={setN} />
      </div>
      <Readouts columns={4} items={[
        { label: 'Alpha spending is a budget schedule', value: `first of ${looks} looks: OBF spends ${pct(obfFirst.cumulative)}, Pocock ${pct(pocFirst.cumulative)}`, detail: `Both spend exactly 5% by the final look; they differ in when. O'Brien–Fleming hoards alpha so early stopping needs overwhelming evidence, Pocock spends almost evenly so early stops are easier and the final boundary is stricter. Spending functions also free you from prespecifying look times — spend by information fraction whenever you look.` },
        { label: 'The max-N price of each boundary', value: `Pocock ×${a.pocockInflation.inflation.toFixed(2)} · OBF ×${a.obfInflation.inflation.toFixed(2)}`, detail: `Keeping final-look power means sample size scales with the squared final boundary: Pocock's constant ${a.pocockInflation.finalBoundary.toFixed(2)} costs about ${Math.round((a.pocockInflation.inflation - 1) * 100)}% more maximum N than fixed-horizon, OBF's ${a.obfInflation.finalBoundary.toFixed(2)} only about ${Math.round((a.obfInflation.inflation - 1) * 100)}%. Early stopping saves expected N under a real effect; the maximum is what you must budget.` },
        { label: 'Always-valid costs width', value: `CS ±${a.csHalfWidth.toFixed(3)} vs fixed ±${a.fixedHalfWidth.toFixed(3)} at n=${n}`, detail: `A confidence sequence (equivalently, an e-value process) stays valid at every stopping time, including ones chosen after seeing data — no prespecified looks at all. The price is a wider interval: about ${(a.csHalfWidth / a.fixedHalfWidth).toFixed(2)}× the fixed-horizon width here. Group-sequential boundaries are narrower but only valid at the planned looks.` },
        { label: 'Stopping early inflates the estimate', value: `naive stop reads ${a.bias.naiveMeanEstimate.toFixed(3)}, OBF ${a.bias.plannedMeanEstimate.toFixed(3)}, truth ${a.bias.effect}`, detail: `Seeded simulation, true effect ${a.bias.effect}σ: conditional on stopping for significance, the observed effect averages ${a.bias.naiveMeanEstimate.toFixed(3)} under naive peeking (+${Math.round((a.bias.naiveMeanEstimate / a.bias.effect - 1) * 100)}%) and ${a.bias.plannedMeanEstimate.toFixed(3)} under an OBF boundary, while the fixed-horizon estimate is unbiased at ${a.bias.finalMeanEstimate.toFixed(3)}. Valid error control does not make the stopped estimate honest — report adjusted intervals, not the raw peak.` },
      ]} />
      <Formula lines={[
        'Lan–DeMets OBF spending: α(t) = 2 − 2Φ(z_{α/2}/√t);  Pocock: α(t) = α·ln(1 + (e−1)t),  t = information fraction',
        'mixture e-value: e_n = √(ρ/(n+ρ))·exp(S_n²/(2(n+ρ)));  Ville: P(e ever ≥ 1/α) ≤ α at any stopping time',
        'max-N inflation ≈ (final boundary / 1.96)²;  futility stopping spends power, not alpha, when non-binding',
      ]} />
      <Note tone="accent" label="Check" title="Your dashboard uses always-valid p-values, so you may peek freely. A colleague says the interval looks wider than the old fixed-horizon one and must be buggy. Who is right?">
        <p>{showAnswer
          ? 'The width is the price, not a bug. Validity at every possible stopping time — including data-dependent ones — is a strictly stronger guarantee than validity at one prespecified n, and confidence sequences pay for it in width (about 1.5–2.2× here). If looks can be prespecified, a group-sequential boundary buys most of the protection more cheaply; if they cannot, always-valid is the honest option.'
          : 'Compare the CS and fixed half-widths above, and ask what guarantee each one actually makes.'}</p>
        <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
      </Note>
    </Plate>
  );
}
