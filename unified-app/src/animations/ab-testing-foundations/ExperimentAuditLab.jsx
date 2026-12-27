import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  cupedVariance,
  interference,
  ratioMetricDelta,
  segmentFishing,
  transientEffect,
} from './abTestingModel.js';

function Row({ label, value, note }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-2 last:border-0">
      <span className="text-sm text-slate-700">{label}</span>
      <span className="font-mono text-sm font-bold text-slate-950">{value}</span>
      {note ? <span className="w-full text-xs leading-5 text-slate-500">{note}</span> : null}
    </div>
  );
}

function Buttons({ label, options, value, onChange, format }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          className={`rounded-lg border px-3 py-1.5 text-sm font-bold ${option === value ? 'border-rose-700 bg-rose-700 text-white' : 'border-slate-300 text-slate-700'}`}
        >
          {format(option)}
        </button>
      ))}
    </div>
  );
}

const CORRELATIONS = [0, 0.5, 0.8, 0.95];
const SEGMENT_COUNTS = [5, 20, 50];
const pct = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;
const signed = (value, digits = 1) => `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`;

export default function ExperimentAuditLab() {
  const [spill, setSpill] = useState(-4);
  const [amplitude, setAmplitude] = useState(5);
  const [correlation, setCorrelation] = useState(0.8);
  const [segments, setSegments] = useState(20);
  const [showAnswer, setShowAnswer] = useState(false);

  const spillover = useMemo(() => interference({ spill }), [spill]);
  const week = useMemo(() => transientEffect({ amplitude, days: 7 }), [amplitude]);
  const month = useMemo(() => transientEffect({ amplitude, days: 28 }), [amplitude]);
  const ratio = useMemo(() => ratioMetricDelta({ correlation }), [correlation]);
  const fishing = useMemo(() => segmentFishing({ segments }), [segments]);
  const cuped = useMemo(() => cupedVariance({ correlation }), [correlation]);

  return (
    <section className="rounded-lg border border-rose-200 bg-white p-5">
      <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-rose-700">
        <AlertTriangle size={15} /> Experiment audit
      </p>
      <h3 className="mt-1 text-xl font-black text-slate-950">The difference is not the rollout.</h3>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        The panels above price a clean experiment: no interference, a steady effect, a per-user
        metric and one predeclared read. This plate prices what breaks those assumptions. Every
        number is exact for the stated toy; the SRM and optional-stopping labs above own assignment
        integrity and peeking, and the CUPED lesson owns variance reduction in full.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 p-4">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Spillover at full rollout: {signed(spill, 0)} pts
            <input type="range" min="-6" max="6" step="1" value={spill} onChange={(event) => setSpill(Number(event.target.value))} />
          </label>
          <div className="mt-2">
            <Row
              label="Observed difference at 50/50"
              value={`${signed(spillover.difference)} pts`}
              note={`Control ${spillover.control.toFixed(1)}, treatment ${spillover.treatment.toFixed(1)} on a base of 10 with a direct effect of +2. The spillover term hits both arms equally at any fixed split, so the contrast never sees it.`}
            />
            <Row
              label="Effect of rolling out to everyone"
              value={`${signed(spillover.rolloutEffect)} pts`}
              note="Direct effect plus the full spillover. Negative spillover is cannibalisation or congestion: treatment wins partly by taking from control, and at spillover −4 a clean +2 experiment rolls out to −2. Positive spillover is a network benefit the experiment understates by the same amount. Cluster or geo randomisation is the fix, not more users."
            />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Transient amplitude: {signed(amplitude, 0)}% (steady effect +1%)
            <input type="range" min="-6" max="6" step="1" value={amplitude} onChange={(event) => setAmplitude(Number(event.target.value))} />
          </label>
          <div className="mt-2">
            <Row
              label="Average effect, first 7 days"
              value={`${signed(week.averageEffect, 2)}%`}
              note="Exact average of steady +1% plus a transient decaying with a 3-day time constant. Positive amplitude is novelty — people clicking because it is new; negative is primacy, users resisting the change."
            />
            <Row
              label="Average effect, first 28 days"
              value={`${signed(month.averageEffect, 2)}%`}
              note="At amplitude +5 the first week reads +2.94%, nearly triple the steady +1% you would actually ship; at −5 it reads −0.94% and a good change looks harmful. Whole-week runs and a predeclared duration are what separate the transient from the effect."
            />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <Buttons label="Numerator-denominator correlation" options={CORRELATIONS} value={correlation} onChange={setCorrelation} format={(r) => `ρ = ${r}`} />
          <div className="mt-2">
            <Row
              label="Delta-method SE vs naive SE"
              value={`${ratio.seRatio.toFixed(2)}×`}
              note={`Clicks per session over 10,000 users (mean 4 sessions, 0.4 clicks). The delta method prices the denominator through the residual Y − R·X. At ρ = 0 the naive SE, which treats sessions as fixed, understates uncertainty by about 7%; at ρ = 0.8 it overstates it by about 36%, because heavy users bring clicks with their sessions.`}
            />
            <Row
              label="Ratio up, numerator down"
              value="+12.5% vs −10%"
              note="Control: 100 clicks / 1,000 sessions = 0.100. Treatment: 90 / 800 = 0.1125. The ratio metric improves 12.5% while total clicks fall 10%, because treatment also shrank the denominator. A ratio needs its numerator and denominator reported beside it."
            />
            <Row
              label="CUPED variance factor at this ρ"
              value={cuped.varianceFactor.toFixed(2)}
              note={`A pre-treatment covariate correlated ρ with the outcome cuts variance by 1 − ρ²: at ρ = 0.8 that is 0.36, worth about ${cuped.sampleEquivalent.toFixed(1)}× the sample. The covariate must predate assignment — adjusting on anything treatment can move reintroduces bias.`}
            />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <Buttons label="Segments scanned" options={SEGMENT_COUNTS} value={segments} onChange={setSegments} format={(n) => `${n} segments`} />
          <div className="mt-2">
            <Row
              label="Chance one null segment reads p < 0.05"
              value={pct(fishing.familyWiseError)}
              note={`${segments} independent segments with no real effect anywhere; expected false positives ${fishing.expectedFalsePositives.toFixed(2)}. Scanning segments after a flat overall read is multiplicity with a business story attached.`}
            />
            <Row
              label="Significant here, not there — interaction p"
              value={fishing.interactionP.toFixed(2)}
              note={`Segment A: effect ${fishing.effectA.toFixed(1)} (p = ${fishing.pA.toFixed(3)}). Segment B: ${fishing.effectB.toFixed(1)} (p = ${fishing.pB.toFixed(2)}), same standard errors. The difference between significant and not significant is not itself significant: the interaction test gives p = ${fishing.interactionP.toFixed(2)}. Claim a segment effect only from the interaction, predeclared.`}
            />
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-slate-200 p-4">
        <p className="text-sm font-bold text-slate-800">Check: a marketplace test reads a clean, significant +2 pts at 50/50. Why can full rollout still lose money?</p>
        {showAnswer ? (
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Interference. If treatment gains partly by taking demand from control, the contrast
            counts the transfer as creation. At spillover −4 the experiment reads +2 while rollout
            delivers −2, and no sample size fixes it, because the estimand itself is wrong.
            Randomise clusters or regions so the spillover lands inside the unit.
          </p>
        ) : (
          <button type="button" className="mt-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-bold text-slate-700" onClick={() => setShowAnswer(true)}>
            Show answer
          </button>
        )}
      </div>
    </section>
  );
}
