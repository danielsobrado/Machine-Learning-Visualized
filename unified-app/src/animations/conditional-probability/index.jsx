import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack,
  ControlBench,
  Formula,
  Note,
  NoteRow,
  Plate,
  Readouts,
  Slider,
  Steps,
} from '../_shared/notebook';
import { CONTROL_LIMITS, DEFAULT_SCENARIO, SCENARIO_PRESETS } from './conditionalConfig.js';
import {
  buildConditionalLab,
  colliderLab,
  conditionalIndependenceLab,
  montyHall,
  prevalenceSweep,
  sequentialTesting,
} from './conditionalModel.js';

const pct = (value) => (value === null || value === undefined ? 'undefined' : `${(value * 100).toFixed(1)}%`);
const signed = (value) => (value === null || value === undefined ? 'undefined' : value.toFixed(2));
const count = (value) => value.toFixed(value % 1 === 0 ? 0 : 1);
const PREVALENCES = [0.001, 0.01, 0.05, 0.1, 0.3, 0.5];
const ICON_STYLE = {
  both: { background: '#ea580c', label: 'A ∩ B' },
  conditionOnly: { background: '#fdba74', label: '¬A ∩ B' },
  eventOnly: { background: '#475569', label: 'A ∩ ¬B' },
  neither: { background: '#e2e8f0', label: '¬A ∩ ¬B' },
};

export default function ConditionalProbabilityAnimation() {
  const [scenario, setScenario] = useState(DEFAULT_SCENARIO);
  const [collider, setCollider] = useState({ pX: 0.5, pY: 0.5, strength: 1 });
  const [stratum, setStratum] = useState({ pZ: 0.5, high: 0.9 });
  const [rho, setRho] = useState(0.5);
  const [revealed, setRevealed] = useState(false);
  const lab = useMemo(() => buildConditionalLab(scenario), [scenario]);
  const sweep = useMemo(() => prevalenceSweep({
    sensitivity: scenario.eventGivenCondition,
    falsePositiveRate: scenario.eventGivenNotCondition,
    prevalences: PREVALENCES,
  }), [scenario]);
  const colliderResult = useMemo(() => colliderLab(collider), [collider]);
  const stratumResult = useMemo(() => conditionalIndependenceLab(stratum), [stratum]);
  const sequential = useMemo(() => sequentialTesting({
    prevalence: scenario.conditionRate,
    sensitivity: scenario.eventGivenCondition,
    falsePositiveRate: scenario.eventGivenNotCondition,
    rho,
  }), [scenario, rho]);
  const monty = useMemo(() => montyHall(), []);
  const m = lab.metrics;
  const c = lab.counts;
  const update = (key, value) => setScenario((current) => ({ ...current, [key]: value }));
  const applyPreset = (values) => setScenario((current) => ({ ...current, ...values }));
  const icons = Object.entries(lab.icons).flatMap(([cell, n]) => Array.from({ length: n }, () => cell));
  const bIcons = lab.icons.both + lab.icons.conditionOnly;

  return (
    <div className="nb-lesson">
      <Plate
        label="Joint-table workbench"
        title="Conditional Probability"
        note="Conditioning is renormalisation: throw away the part of the sample space where B did not happen, then rescale what remains so it sums to 1. One 2×2 joint table derives marginals, both conditional directions, independence, total probability and Bayes — and conditioning can create dependence (collider) or remove it (stratification)."
      >
        <NoteRow>
          <Note label="Direction" title="P(A|B) is not P(B|A)"><p>The denominator changes. Reversing the bar changes which population you condition on.</p></Note>
          <Note label="Independence" title="Conditioning should change nothing"><p>If A and B are independent, P(A|B) = P(A|¬B) = P(A). But independence is not preserved by conditioning on a third variable.</p></Note>
          <Note label="Base rate" title="Rare conditions stay rare"><p>A strong P(A|B) can coexist with a modest P(B|A) when B is uncommon.</p></Note>
        </NoteRow>
      </Plate>

      <ControlBench
        label="Construct the joint population"
        actions={<button type="button" className="nb-reset" onClick={() => setScenario(DEFAULT_SCENARIO)}>Reset</button>}
      >
        <Slider label="P(B)" value={scenario.conditionRate} {...CONTROL_LIMITS.conditionRate} format={pct} help="How common the conditioning event B is. Try 0: P(A|B) becomes undefined, not zero." onChange={(value) => update('conditionRate', value)} />
        <Slider label="P(A | B)" value={scenario.eventGivenCondition} {...CONTROL_LIMITS.eventGivenCondition} format={pct} help="Event-A rate inside the B subgroup." onChange={(value) => update('eventGivenCondition', value)} />
        <Slider label="P(A | ¬B)" value={scenario.eventGivenNotCondition} {...CONTROL_LIMITS.eventGivenNotCondition} format={pct} help="Event-A rate outside the B subgroup." onChange={(value) => update('eventGivenNotCondition', value)} />
        <Slider label="Reference population" value={scenario.population} {...CONTROL_LIMITS.population} format={(value) => value.toLocaleString()} help="Used only to turn probabilities into natural-frequency counts." onChange={(value) => update('population', value)} />
      </ControlBench>

      <div className="flex flex-wrap gap-2 -mt-2 mb-2">
        {SCENARIO_PRESETS.map((preset) => <button key={preset.id} type="button" className="ds-btn" onClick={() => applyPreset(preset.values)}>{preset.label}</button>)}
      </div>

      <Plate label="1 · Joint table and renormalisation" title="Everything comes from four cells">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-4" /><th className="py-2 pr-4">B</th><th className="py-2 pr-4">¬B</th><th className="py-2">Total</th></tr></thead>
            <tbody>
              <tr className="border-b border-slate-200"><th className="py-3 pr-4 text-left">A</th><td className="py-3 pr-4 font-mono">{count(c.both)}</td><td className="py-3 pr-4 font-mono">{count(c.eventOnly)}</td><td className="py-3 font-mono">{count(c.eventTotal)}</td></tr>
              <tr className="border-b border-slate-200"><th className="py-3 pr-4 text-left">¬A</th><td className="py-3 pr-4 font-mono">{count(c.conditionOnly)}</td><td className="py-3 pr-4 font-mono">{count(c.neither)}</td><td className="py-3 font-mono">{count(scenario.population - c.eventTotal)}</td></tr>
              <tr><th className="py-3 pr-4 text-left">Total</th><td className="py-3 pr-4 font-mono">{count(c.conditionTotal)}</td><td className="py-3 pr-4 font-mono">{count(scenario.population - c.conditionTotal)}</td><td className="py-3 font-mono">{scenario.population.toLocaleString()}</td></tr>
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap items-start gap-6">
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 14px)', gap: 3 }} aria-label="Icon array of 100 people">
              {icons.map((cell, index) => (
                <span key={index} title={ICON_STYLE[cell].label} style={{ width: 14, height: 14, borderRadius: 3, background: ICON_STYLE[cell].background, display: 'block' }} />
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {Object.entries(ICON_STYLE).map(([cell, style]) => (
                <span key={cell} className="mr-3"><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: style.background, marginRight: 4 }} />{style.label} {lab.icons[cell]}</span>
              ))}
            </p>
          </div>
          <div className="min-w-56 flex-1">
            <Readouts columns={2} items={[
              { label: 'Condition on B: keep', value: `${bIcons} of 100 icons`, detail: `Exact P(B) = ${pct(m.conditionRate)}` },
              { label: 'A among those kept', value: bIcons === 0 ? 'undefined' : `${lab.icons.both} / ${bIcons}`, detail: `Exact P(A|B) = ${pct(m.eventGivenCondition)} (icons round)` },
            ]} />
            <p className="mt-2 text-sm text-slate-600">That is all conditioning does: discard the ¬B icons, then recount inside what is left. The discarded mass is exactly why the denominator is P(B).</p>
          </div>
        </div>
        <p className="mt-3 text-sm text-slate-600">Counts are expected frequencies implied by the exact probabilities, which keeps every identity internally consistent.</p>
      </Plate>

      <div className="nb-split">
        <Plate label="2 · Read both directions" title="Changing the denominator changes the question">
          <Readouts columns={4} items={[
            { label: 'P(A)', value: pct(m.eventRate), detail: 'Marginal event rate' },
            { label: 'P(B)', value: pct(m.conditionRate), detail: 'Condition prevalence' },
            { label: 'P(A | B)', value: pct(m.eventGivenCondition), detail: 'Within B' },
            { label: 'P(B | A)', value: pct(m.conditionGivenEvent), detail: 'Within A' },
          ]} />
          <Formula lines={[
            'P(A | B) = P(A ∩ B) / P(B)',
            'P(B | A) = P(A ∩ B) / P(A)',
            lab.directionAsymmetry === null ? 'direction gap = undefined (a denominator is 0)' : `direction gap = ${pct(Math.abs(lab.directionAsymmetry))}`,
            'P(A|B) = P(B|A) only if P(A) = P(B) (or the joint is 0)',
          ]} />
        </Plate>

        <Plate label="3 · Independence diagnostic" title="Does conditioning change the event rate?">
          <div className="nb-bar-stack">
            <BarTrack label="P(A | B)" value={pct(m.eventGivenCondition)} width={(m.eventGivenCondition ?? 0) * 100} tone="accent" />
            <BarTrack label="P(A | ¬B)" value={pct(m.eventGivenNotCondition)} width={(m.eventGivenNotCondition ?? 0) * 100} tone="good" />
            <BarTrack label="Marginal P(A)" value={pct(m.eventRate)} width={m.eventRate * 100} tone="neutral" />
          </div>
          <Readouts columns={2} items={[
            { label: 'Conditional gap', value: pct(m.conditionalGap === null ? null : Math.abs(m.conditionalGap)), detail: m.conditionalGap === null ? 'A subgroup is empty' : m.independent ? 'Exactly independent' : 'Conditioning changes the rate' },
            { label: 'Joint − product', value: m.independenceGap.toFixed(4), detail: '0 under independence, checkable even at P(B)=0' },
          ]} />
        </Plate>
      </div>

      <Plate label="4 · Total probability, Bayes, chain rule" title="The same table supports all three identities">
        <Readouts columns={3} items={[
          { label: 'P(A) direct', value: pct(m.eventRate), detail: 'Sum the A row' },
          { label: 'P(A) via total probability', value: pct(m.totalProbabilityReconstruction), detail: 'Mix subgroup rates by subgroup prevalence' },
          { label: 'P(B|A) via Bayes', value: pct(m.bayesReconstruction), detail: `Direct table: ${pct(m.conditionGivenEvent)}` },
        ]} />
        <Formula lines={[
          'P(A) = P(A|B)P(B) + P(A|¬B)P(¬B)',
          'P(B|A) = P(A|B)P(B) / P(A)',
          'Chain rule: P(A∩B) = P(A|B)P(B) = P(B|A)P(A)',
        ]} />
        <Steps items={[
          { title: 'Check direction before calculating', pass: lab.directionAsymmetry !== null && Math.abs(lab.directionAsymmetry) < 1e-12, body: lab.directionAsymmetry === null ? 'One direction is undefined here because its conditioning event has probability 0.' : Math.abs(lab.directionAsymmetry) < 1e-12 ? 'The two directions happen to match in this setting.' : `Here P(A|B) and P(B|A) differ by ${pct(Math.abs(lab.directionAsymmetry))}.` },
          { title: 'Test independence with conditional rates', pass: m.independent, body: m.independent ? 'Conditioning on B does not change A.' : `Association is visible because the subgroup rates differ by ${pct(m.conditionalGap === null ? null : Math.abs(m.conditionalGap))}.` },
          { title: 'Respect the base rate', pass: scenario.conditionRate >= 0.2, body: scenario.conditionRate < 0.2 ? `B is only ${pct(scenario.conditionRate)} of the population, so even strong P(A|B) may not make B common among A cases.` : 'B is not especially rare in this setting.' },
        ]} />
      </Plate>

      <Plate label="5 · Prevalence sweep" title="Same test, different PPV — only prevalence moved">
        <p className="text-sm text-slate-600">Read B as the condition and A as a positive test: sensitivity P(A|B) = {pct(scenario.eventGivenCondition)}, false-positive rate P(A|¬B) = {pct(scenario.eventGivenNotCondition)}, both held fixed from the sliders above. PPV is P(B|A), the direction people actually want after a positive result.</p>
        <div className="overflow-x-auto mt-3">
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-4">Prevalence P(B)</th><th className="py-2 pr-4">PPV P(B|A)</th><th className="py-2">NPV P(¬B|¬A)</th></tr></thead>
            <tbody>
              {sweep.map((row) => (
                <tr key={row.prevalence} className="border-b border-slate-200">
                  <td className="py-2 pr-4 font-mono">{pct(row.prevalence)}</td>
                  <td className="py-2 pr-4 font-mono">{pct(row.ppv)}</td>
                  <td className="py-2 font-mono">{pct(row.npv)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-slate-600">With the Screening preset (99% sensitivity, 5% false positives) a positive is right only 1.9% of the time at 0.1% prevalence and 16.7% at 1% — the false positives come from the huge ¬B population. Odds and likelihood-ratio form live on the Bayes page.</p>
      </Plate>

      <div className="nb-split">
        <Plate label="6 · Collider" title="Conditioning creates dependence (Berkson)">
          <p className="text-sm text-slate-600">X and Y are independent causes (talent, luck). C is a common effect — admitted if either is present. Strength interpolates P(C|X,Y) from a fair coin to the pure OR gate. Exact enumeration, no sampling.</p>
          <Slider label="P(X)" value={collider.pX} min={0.05} max={0.95} step={0.05} format={pct} onChange={(value) => setCollider((cur) => ({ ...cur, pX: value }))} />
          <Slider label="P(Y)" value={collider.pY} min={0.05} max={0.95} step={0.05} format={pct} onChange={(value) => setCollider((cur) => ({ ...cur, pY: value }))} />
          <Slider label="Collider strength" value={collider.strength} min={0} max={1} step={0.05} format={pct} help="0: C is a coin flip. 1: C = X OR Y." onChange={(value) => setCollider((cur) => ({ ...cur, strength: value }))} />
          <Readouts columns={2} items={[
            { label: 'corr(X,Y) unconditional', value: signed(colliderResult.unconditionalCorrelation), detail: 'Independent by construction' },
            { label: 'corr(X,Y | C=1)', value: signed(colliderResult.conditionalCorrelation), detail: `P(C=1) = ${pct(colliderResult.pC)}` },
            { label: 'P(X=1 | Y=1, C=1)', value: pct(colliderResult.pXGivenY1C), detail: 'Y already explains admission' },
            { label: 'P(X=1 | Y=0, C=1)', value: pct(colliderResult.pXGivenY0C), detail: 'Something must explain it' },
          ]} />
          <p className="mt-2 text-sm text-slate-600">At full strength with P(X)=P(Y)=50%: correlation 0 → −0.50, and P(X|Y=0, admitted) = 100%. Selecting on a common effect manufactures a negative association between its causes.</p>
        </Plate>

        <Plate label="7 · Conditional independence" title="Conditioning removes dependence">
          <p className="text-sm text-slate-600">Mirror image: X and Y both track a shared stratum Z (rate {pct(stratum.high)} inside Z=1, {pct(1 - stratum.high)} inside Z=0), independent given Z. Marginally they look strongly associated.</p>
          <Slider label="P(Z=1)" value={stratum.pZ} min={0.05} max={0.95} step={0.05} format={pct} onChange={(value) => setStratum((cur) => ({ ...cur, pZ: value }))} />
          <Slider label="P(X=1|Z=1) = P(Y=1|Z=1)" value={stratum.high} min={0.5} max={0.99} step={0.01} format={pct} onChange={(value) => setStratum((cur) => ({ ...cur, high: value }))} />
          <Readouts columns={2} items={[
            { label: 'P(X=1,Y=1) marginal', value: pct(stratumResult.joint11), detail: `Product of marginals: ${pct(stratumResult.productOfMarginals)}` },
            { label: 'corr(X,Y) marginal', value: signed(stratumResult.marginalCorrelation), detail: `P(X=1|Y=1) = ${pct(stratumResult.pXGivenY1)}` },
            { label: 'Gap given Z=1', value: stratumResult.givenZ1.gap.toFixed(4), detail: 'Joint equals product exactly' },
            { label: 'Gap given Z=0', value: stratumResult.givenZ0.gap.toFixed(4), detail: 'Independent within each stratum' },
          ]} />
          <p className="mt-2 text-sm text-slate-600">Defaults: marginal correlation 0.64, yet exactly 0 inside each stratum. Conditioning is not neutral bookkeeping — on a collider it invents association, on a common cause it dissolves it.</p>
        </Plate>
      </div>

      <div className="nb-split">
        <Plate label="8 · Sequential testing" title="A second positive is only as good as its independence">
          <p className="text-sm text-slate-600">Using the table above as prevalence / sensitivity / false-positive rate. ρ is the chance the second test copies the first (same sample, same flaw) instead of redrawing independently given the true state.</p>
          <Slider label="Copy probability ρ" value={rho} min={0} max={1} step={0.05} format={pct} help="0: conditionally independent. 1: exact duplicate." onChange={setRho} />
          <Readouts columns={3} items={[
            { label: 'After one positive', value: pct(sequential.afterOnePositive), detail: 'P(B|A) from the table' },
            { label: 'After two positives', value: pct(sequential.afterTwoPositives), detail: `At ρ = ${pct(rho)}` },
            { label: 'Naive (assumes ρ=0)', value: pct(sequential.naiveTwoPositives), detail: 'Multiplying likelihood ratios' },
          ]} />
          <p className="mt-2 text-sm text-slate-600">Screening preset: one positive 16.7%, two independent positives 79.8%, but at ρ=50% only 27.5%, and a pure duplicate stays at 16.7%. Chain rule P(B,T₁,T₂) = P(B)P(T₁|B)P(T₂|B,T₁) — the last factor is where dependence hides.</p>
        </Plate>

        <Plate label="9 · Monty Hall" title="The host's constraint is information">
          <Readouts columns={2} items={[
            { label: 'Stay wins', value: pct(monty.stay), detail: 'Exact enumeration, 9 cases' },
            { label: 'Switch wins', value: pct(monty.switchWin), detail: 'Host must open a goat ≠ your pick' },
          ]} />
          <p className="mt-2 text-sm text-slate-600">Conditioning on which door the host opened renormalises the two unopened doors unevenly, because the host was forced when your first pick was wrong (2 of 3 cases) and free when it was right. Same denominator mechanics as plate 1, with the constraint doing the work.</p>
          <Note label="Continuous caution" title="Conditioning on probability zero">
            <p>P(A|B) needs P(B) &gt; 0. For continuous variables, conditioning on an exact value means a density ratio — and the Borel–Kolmogorov paradox shows the answer can depend on the coordinate system used to take the limit. The 2×2 intuition does not transfer for free.</p>
          </Note>
        </Plate>
      </div>

      <Plate label="Check" title="Two misconceptions">
        <p className="text-sm text-slate-600">1) A test has P(positive | condition) = 99%. Is P(condition | positive) also about 99%? 2) X and Y are independent. You select only cases where a common effect C occurred. Are X and Y still independent in the selected sample?</p>
        <button type="button" className="ds-btn mt-3" onClick={() => setRevealed((value) => !value)}>{revealed ? 'Hide answer' : 'Reveal answer'}</button>
        {revealed && (
          <p className="mt-3 text-sm text-slate-700">No and no. 1) The directions match only when P(A) = P(B); at 1% prevalence with a 5% false-positive rate the reverse conditional is 16.7% (plate 5). 2) Conditioning on a collider induces negative dependence: correlation 0 → −0.50 in plate 6. Independence is a property of a distribution, and conditioning changes the distribution.</p>
        )}
        <p className="nb-plate-note mt-4">Cluster: <a className="font-bold underline" href="/animation/bayes-rule-ml">Bayes rule</a> · <a className="font-bold underline" href="/animation/confounding-simpsons-paradox">Confounding &amp; Simpson&apos;s paradox</a> · <a className="font-bold underline" href="/animation/causal-graphs-dags">Causal graphs &amp; DAGs</a> · <a className="font-bold underline" href="/animation/probability-distributions">Probability distributions</a></p>
      </Plate>

      <Note tone="accent" label="Takeaway" title="Conditioning is a denominator operation">
        <p>Write down the joint table before memorizing formulas. Once the four cells are clear, conditional direction, independence, total probability, and Bayes updates become accounting identities instead of magic — and always ask what you conditioned on, because selection itself can create or destroy association.</p>
      </Note>

      <AssessmentPanel lessonId="conditional-probability" title="Conditional probability check" />
    </div>
  );
}
