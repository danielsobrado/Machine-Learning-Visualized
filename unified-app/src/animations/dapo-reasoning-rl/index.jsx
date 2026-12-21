import React, { useMemo, useState } from 'react';
import { Filter, Scissors, Split, TimerReset } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { DAPO_DEFAULTS, DAPO_GROUPS } from './dapoConfig';
import { buildDapoLab } from './dapoModel';

function Metric({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange, format = (v) => v }) {
  return (
    <label className="grid gap-2 text-sm font-bold text-slate-700">
      {label}: {format(value)}
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

const pct = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;

export default function DapoReasoningRlAnimation() {
  const [lowerEpsilon, setLowerEpsilon] = useState(DAPO_DEFAULTS.lowerEpsilon);
  const [upperEpsilon, setUpperEpsilon] = useState(DAPO_DEFAULTS.upperEpsilon);
  const [maxLength, setMaxLength] = useState(DAPO_DEFAULTS.maxLength);
  const [cacheLength, setCacheLength] = useState(DAPO_DEFAULTS.cacheLength);
  const [successProbability, setSuccessProbability] = useState(DAPO_DEFAULTS.successProbability);
  const [groupSize, setGroupSize] = useState(DAPO_DEFAULTS.groupSize);
  const [shortLength, setShortLength] = useState(DAPO_DEFAULTS.shortLength);
  const [longLength, setLongLength] = useState(DAPO_DEFAULTS.longLength);
  const [selectedLength, setSelectedLength] = useState(DAPO_DEFAULTS.selectedLength);
  const [correct, setCorrect] = useState(true);
  const [checkAnswer, setCheckAnswer] = useState(null);
  const effectiveCache = Math.min(cacheLength, maxLength - 10);
  const effectiveSelectedLength = Math.min(selectedLength, maxLength + 20);
  const lab = useMemo(() => buildDapoLab({
    groups: DAPO_GROUPS, lowerEpsilon, upperEpsilon, maxLength, cacheLength: effectiveCache,
    successProbability, groupSize, shortLength, longLength,
    selectedLength: effectiveSelectedLength, correct,
  }), [lowerEpsilon, upperEpsilon, maxLength, effectiveCache, successProbability, groupSize, shortLength, longLength, effectiveSelectedLength, correct]);
  const longWeights = lab.weights.rows[1];

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Long-CoT reinforcement learning</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">DAPO: four mechanics, one objective</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          DAPO modifies GRPO with Clip-Higher, Dynamic Sampling, token-level loss aggregation, and soft overlong
          punishment, and removes the KL penalty. This page computes the mechanics exactly: sampling probabilities
          and costs, gradient-active clip regions, loss weights, and the piecewise length reward. Defaults
          ε<sub>low</sub>=0.20, ε<sub>high</sub>=0.28 and G=16 follow the paper; lengths are scaled down for display.
        </p>
        <p className="mt-3 text-sm text-orange-950">
          Cluster: <a className="font-bold underline" href="/animation/reasoning-rlvr-grpo">RLVR + GRPO training toy</a> ·{' '}
          <a className="font-bold underline" href="/animation/grpo-reasoning">GRPO mechanics</a> ·{' '}
          <a className="font-bold underline" href="/animation/ppo-clipped-policy-gradient">PPO clipping</a> ·{' '}
          <a className="font-bold underline" href="/animation/policy-gradients">Policy gradients</a>
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Exact lab controls</h3>
        <div className="mt-4 grid gap-4 md:grid-cols-4">
          <Slider label="ε low" value={lowerEpsilon} min="0.05" max="0.4" step="0.01" onChange={setLowerEpsilon} format={(v) => v.toFixed(2)} />
          <Slider label="ε high" value={upperEpsilon} min="0.05" max="0.6" step="0.01" onChange={setUpperEpsilon} format={(v) => v.toFixed(2)} />
          <Slider label="Prompt success p" value={successProbability} min="0.01" max="0.99" step="0.01" onChange={setSuccessProbability} format={(v) => v.toFixed(2)} />
          <Slider label="Group size G" value={groupSize} min="2" max="32" step="1" onChange={setGroupSize} />
          <Slider label="Short response tokens" value={shortLength} min="5" max="100" step="5" onChange={setShortLength} />
          <Slider label="Long response tokens" value={longLength} min="20" max="500" step="10" onChange={setLongLength} />
          <Slider label="Generation cap Lmax" value={maxLength} min="60" max="160" step="5" onChange={setMaxLength} />
          <Slider label="Soft cache Lcache" value={effectiveCache} min="10" max={Math.max(10, maxLength - 10)} step="5" onChange={setCacheLength} />
        </div>
      </section>

      <div className="grid gap-3 md:grid-cols-4">
        <Metric label="Useful group probability" value={pct(lab.dynamic.usefulProbability)} detail={`1 − p^G − (1−p)^G at p=${successProbability.toFixed(2)}, G=${groupSize}`} />
        <Metric label="Candidates for 64 groups" value={lab.dynamic.expectedCandidateGroups.toFixed(1)} detail={`${lab.dynamic.expectedDiscardedGroups.toFixed(1)} discarded on average`} />
        <Metric label="Oversampling factor" value={`${lab.dynamic.oversamplingFactor.toFixed(2)}×`} detail="candidate groups per retained group" />
        <Metric label="Long response token share" value={pct(longWeights.tokenSequenceWeight)} detail={`vs ${pct(longWeights.sampleSequenceWeight, 0)} under sample-level loss`} />
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Filter size={16} /> Dynamic Sampling is useful, not free</h3>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          A group with all-correct or all-wrong outcomes has identical rewards, zero group-relative advantage, and no
          policy gradient. DAPO oversamples and keeps only mixed groups until the batch fills. The exact retained
          probability is 1 − p<sup>G</sup> − (1−p)<sup>G</sup>. Filling 64 retained groups therefore takes 64 / q candidate
          groups on average. A seeded simulation of 1,000 batches gives {lab.dynamicSimulation.meanCandidateGroups.toFixed(1)} candidates
          on average (95th percentile {lab.dynamicSimulation.p95CandidateGroups}), against the exact {lab.dynamic.expectedCandidateGroups.toFixed(1)}.
          The cost is real rollouts: about {Math.round(lab.dynamic.expectedRollouts).toLocaleString()} sampled responses per filled batch here.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr><th className="py-2">Prompt success p</th><th>Useful groups</th><th>Zero-signal</th><th>Candidates for 64</th><th>Oversampling</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lab.difficultySweep.map((row) => (
                <tr key={row.successProbability} className={Math.abs(row.successProbability - successProbability) < 0.005 ? 'bg-orange-50 font-bold' : ''}>
                  <td className="py-2 font-mono">{row.successProbability.toFixed(2)}</td>
                  <td>{pct(row.usefulProbability)}</td><td>{pct(row.zeroSignalProbability)}</td>
                  <td>{row.expectedCandidateGroups.toFixed(1)}</td><td>{row.oversamplingFactor.toFixed(2)}×</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Filtering also changes the prompt mix. With equal numbers of very-hard, hard, frontier, easy, and very-easy
          prompts, retained shares at G={groupSize} are {lab.retainedMix.map((row) => `${row.label} ${pct(row.retainedShare, 0)}`).join(', ')}.
          Dynamic Sampling concentrates training near the current frontier; it does not preserve the original difficulty distribution.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Scissors size={16} /> Clip-Higher: room for rare positive tokens</h3>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          For a positive-advantage token, the surrogate stops rewarding probability growth once the ratio passes
          1+ε<sub>high</sub>. The implied probability ceiling is π<sub>old</sub>(1+ε<sub>high</sub>), capped at 1. That is why
          the same ratio bound binds a token at 0.01 much sooner, in absolute probability, than one already near 1.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr><th className="py-2">Old probability</th><th>Ceiling at ε=0.20</th><th>Ceiling at εhigh={upperEpsilon.toFixed(2)}</th><th>Absolute headroom</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lab.probabilityCeilings.map((row) => (
                <tr key={row.oldProbability}>
                  <td className="py-2 font-mono">{row.oldProbability.toFixed(2)}</td>
                  <td className="font-mono">{row.symmetric.ceiling.toFixed(4)}</td>
                  <td className="font-mono">{row.clipHigher.ceiling.toFixed(4)}</td>
                  <td className="font-mono">+{row.clipHigher.absoluteHeadroom.toFixed(4)}{row.clipHigher.probabilityCapBinds ? ' (probability cap 1 binds)' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr><th className="py-2">Case</th><th>Ratio</th><th>Advantage</th><th>Objective</th><th>d objective / d log ratio</th><th>Region</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lab.gradientStates.map((row) => (
                <tr key={row.label}>
                  <td className="py-2 font-bold text-slate-950">{row.label}</td>
                  <td className="font-mono">{row.ratio.toFixed(2)}</td>
                  <td className="font-mono">{row.advantage > 0 ? '+1' : '−1'}</td>
                  <td className="font-mono">{row.objective.toFixed(2)}</td>
                  <td className="font-mono">{row.gradientWrtLogRatio.toFixed(2)}</td>
                  <td>{row.region}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-orange-950">
          Raising ε<sub>high</sub> only extends the positive-advantage side. Negative-advantage updates are still blocked
          below 1−ε<sub>low</sub>, and a token that is never sampled, or has non-positive advantage, gets no exploration
          benefit. Too large an upper bound also permits larger positive jumps, so Clip-Higher is a controlled
          asymmetry, not “more is always better.”
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Split size={16} /> Sequence mean vs token mean</h3>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          GRPO averages within each response, then across responses: every response has equal total weight, so a token
          in a long response carries less weight. DAPO divides by all tokens in the batch: every token has equal
          weight, so long responses have more total influence. Neither is neutral when lengths differ.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr><th className="py-2">Response</th><th>Tokens</th><th>Sample-level weight / token</th><th>Token-level weight / token</th><th>Sample-level sequence share</th><th>Token-level sequence share</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lab.weights.rows.map((row, index) => (
                <tr key={`${index}-${row.length}`}>
                  <td className="py-2 font-bold text-slate-950">{index === 0 ? 'Short' : 'Long'}</td>
                  <td>{row.length}</td>
                  <td className="font-mono">{row.sampleTokenWeight.toFixed(5)}</td>
                  <td className="font-mono">{row.tokenTokenWeight.toFixed(5)}</td>
                  <td>{pct(row.sampleSequenceWeight)}</td><td>{pct(row.tokenSequenceWeight)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          At {shortLength} vs {longLength} tokens, sample-level loss gives each long-response token{' '}
          {(lab.weights.rows[0].sampleTokenWeight / lab.weights.rows[1].sampleTokenWeight).toFixed(1)}× less weight than each
          short-response token. Token-level loss removes that dilution, including for repetitive or low-quality long traces.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><TimerReset size={16} /> Soft overlong punishment</h3>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          No length penalty up to L<sub>max</sub>−L<sub>cache</sub> = {maxLength - effectiveCache}. Inside the cache interval the
          penalty falls linearly to −1 at the generation cap {maxLength}; beyond the cap it stays −1. It is added to
          the rule-based correctness reward (+1 correct, −1 wrong).
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
          <Slider label="Selected response length" value={effectiveSelectedLength} min="0" max={maxLength + 20} step="1" onChange={setSelectedLength} />
          <div className="flex gap-2">
            {[true, false].map((value) => (
              <button key={String(value)} type="button" onClick={() => setCorrect(value)}
                className={`rounded-lg border px-3 py-2 text-sm font-bold ${correct === value ? 'border-orange-500 bg-orange-50 text-orange-950' : 'border-slate-200 text-slate-700'}`}>
                {value ? 'Correct (+1)' : 'Wrong (−1)'}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <Metric label="Length penalty" value={lab.selectedOverlong.penalty.toFixed(2)} detail={`at ${effectiveSelectedLength} tokens`} />
          <Metric label="Total reward" value={lab.selectedOverlong.totalReward.toFixed(2)} detail="correctness + length penalty" />
          <Metric label="Marginal penalty" value={lab.selectedOverlong.marginalPenaltyPerToken.toFixed(3)} detail="reward change per extra token here" />
          <Metric label="Safe threshold" value={maxLength - effectiveCache} detail="penalty starts after this length" />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
          {lab.lengthExamples.map((item) => (
            <div key={item.length} className="rounded-lg bg-slate-50 p-3 text-center">
              <strong className="block text-lg">{item.length}</strong>
              <span className="text-xs text-slate-600">penalty {item.penalty.toFixed(2)} · total {item.totalReward.toFixed(2)}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          The soft slope gives a length gradient before truncation, instead of only a cliff at the cap. Once past the
          cap the penalty is flat, so there is no further marginal length incentive from this term.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Worked fixed groups</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          The original three hand-built groups, kept as a worked objective calculation. “Gradient-blocked” means the
          clipped surrogate is locally flat for that token, not merely that its ratio lies outside a bound.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr><th className="py-2">Group</th><th>Rewards</th><th>Tokens</th><th>Dynamic sampling</th><th>Sequence-level objective</th><th>Token-level objective</th><th>Gradient-blocked</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lab.rows.map((row) => (
                <tr key={row.id}>
                  <td className="py-3 font-bold text-slate-950">{row.label}</td>
                  <td className="font-mono">[{row.rewards.join(', ')}]</td>
                  <td>{row.tokenCount}</td>
                  <td><span className={`rounded px-2 py-1 text-xs font-bold ${row.useful ? 'bg-orange-100 text-orange-900' : 'bg-slate-100 text-slate-600'}`}>{row.useful ? 'keep' : 'filter'}</span></td>
                  <td className="font-mono">{row.sampleObjective.toFixed(3)}</td>
                  <td className="font-mono">{row.tokenObjective.toFixed(3)}</td>
                  <td>{pct(row.clipFraction, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm leading-6 text-orange-950">
          <strong className="text-xs uppercase tracking-wide text-orange-700">No KL term</strong><br />
          DAPO removes the KL penalty to the reference policy: long-CoT training is expected to move far from the
          initial model, so the paper treats that tether as an unnecessary restriction. That is a recipe choice for
          this setting, not a general proof that KL is useless.
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
          <strong className="text-xs uppercase tracking-wide text-slate-600">Check</strong>
          <p className="mt-1">Dynamic Sampling fills every batch with mixed groups. What is the catch?</p>
          <div className="mt-3 grid gap-2">
            {[
              'It is free: discarded groups cost no rollouts.',
              'It oversamples, discards zero-signal groups, and biases the retained mix toward frontier prompts.',
              'It creates contrast inside all-correct groups.',
            ].map((option, index) => (
              <button key={option} type="button" onClick={() => setCheckAnswer(index)}
                className={`rounded-lg border p-2 text-left text-sm ${checkAnswer === index ? (index === 1 ? 'border-orange-500 bg-orange-50 font-bold' : 'border-slate-400 bg-slate-50') : 'border-slate-200'}`}>
                {option}
              </button>
            ))}
          </div>
          {checkAnswer != null && (
            <p className="mt-2">{checkAnswer === 1
              ? 'Correct. The batch is cleaner, but candidate rollouts and difficulty shift are the price.'
              : 'Not quite. It filters groups; it cannot create contrast, and discarded rollouts still cost compute.'}</p>
          )}
        </div>
      </section>

      <AssessmentPanel lessonId="dapo-reasoning-rl" title="DAPO reasoning RL check" />
    </div>
  );
}
