import React, { useMemo, useState } from 'react';
import { Activity, RefreshCw, Repeat2, Route } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { MARKOV_DEFAULTS, MARKOV_PRESETS } from './markovConfig';
import { buildMarkovLab } from './markovModel';

function pct(value, digits = 1) {
  return value === null || value === undefined ? '—' : `${(value * 100).toFixed(digits)}%`;
}
function num(value, digits = 2) {
  return value === null || value === undefined ? '—' : value.toFixed(digits);
}

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-black text-slate-950">{value}</div>
      <div className="mt-1 text-sm text-slate-600">{detail}</div>
    </div>
  );
}

function Control({ id, label, display, min, max, step, value, onChange }) {
  return (
    <label htmlFor={id} className="grid gap-2 text-sm font-bold text-slate-700">
      <span>{label}: <span className="font-mono text-orange-700">{display}</span></span>
      <input id={id} type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-orange-600" />
    </label>
  );
}

function Distribution({ title, states, values }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
      <strong className="text-sm text-slate-950">{title}</strong>
      <div className="mt-3 space-y-2">
        {states.map((state, index) => (
          <div key={state} className="grid grid-cols-[88px_1fr_58px] items-center gap-2 text-xs">
            <span className="font-bold text-slate-700">{state}</span>
            <div className="h-2 rounded-full bg-white"><div className="h-2 rounded-full bg-orange-500" style={{ width: `${values[index] * 100}%` }} /></div>
            <span className="text-right font-mono text-slate-600">{pct(values[index])}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function TvChart({ curve }) {
  if (!curve) return null;
  const width = 560; const height = 180; const pad = 28;
  const maxT = curve.length - 1;
  const x = (t) => pad + (t / maxT) * (width - 2 * pad);
  const y = (tv) => height - pad - Math.min(1, tv) * (height - 2 * pad);
  const points = curve.map((tv, t) => `${x(t)},${y(tv)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Worst-start total variation distance to stationarity by step">
      {[0.25, 0.01].map((eps) => (
        <g key={eps}>
          <line x1={pad} x2={width - pad} y1={y(eps)} y2={y(eps)} stroke="#cbd5e1" strokeDasharray="4 4" />
          <text x={width - pad} y={y(eps) - 4} textAnchor="end" fontSize="11" fill="#64748b">ε = {eps}</text>
        </g>
      ))}
      <polyline points={points} fill="none" stroke="#ea580c" strokeWidth="2.5" />
      <text x={pad} y={height - 8} fontSize="11" fill="#64748b">step t</text>
      <text x={pad} y={16} fontSize="11" fill="#64748b">worst-start TV(pₜ, π)</text>
    </svg>
  );
}

export default function MarkovChainsAnimation() {
  const [presetId, setPresetId] = useState(MARKOV_DEFAULTS.presetId);
  const [steps, setSteps] = useState(MARKOV_DEFAULTS.steps);
  const [seed, setSeed] = useState(MARKOV_DEFAULTS.seed);
  const [laziness, setLaziness] = useState(MARKOV_DEFAULTS.laziness);
  const [pathLength, setPathLength] = useState(MARKOV_DEFAULTS.pathLength);
  const [initialState, setInitialState] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const preset = MARKOV_PRESETS.find((item) => item.id === presetId);
  const lab = useMemo(() => buildMarkovLab({
    matrix: preset.matrix, steps, seed, laziness, initialState, pathLength,
  }), [preset, steps, seed, laziness, initialState, pathLength]);

  const choosePreset = (item) => {
    setPresetId(item.id);
    setInitialState(item.defaultStart ?? 0);
  };

  const pi = lab.stationaryExact;
  const convergenceMessage = lab.irreducible && lab.aperiodic
    ? 'Irreducible + aperiodic: every starting distribution converges to the unique π, geometrically fast at rate |λ₂|.'
    : lab.period && lab.period > 1
      ? `π exists and is unique, but period ${lab.period} means a point-mass start oscillates forever. Occupation fractions still converge to π — add laziness to break the period.`
      : 'Not irreducible: π is not unique (one per closed class, mixtures included), so the limit depends on where probability starts and which class absorbs it.';

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Stochastic processes</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Markov Chains: stationary does not mean stopped, unique, or convergent</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          A distribution advances as <strong>pₜ₊₁ = pₜP</strong>. A stationary distribution satisfies <strong>π = πP</strong>:
          probability flows balance, the chain itself keeps moving. Whether π is unique, and whether pₜ reaches it,
          are separate questions answered by communicating classes, period and the second eigenvalue.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="grid gap-2 md:grid-cols-3">
          {MARKOV_PRESETS.map((item) => (
            <button key={item.id} type="button" onClick={() => choosePreset(item)}
              className={`rounded-lg border p-3 text-left ${presetId === item.id ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}>
              <strong className="block text-sm text-slate-950">{item.label}</strong>
              <span className="mt-1 block text-xs leading-5 text-slate-600">{item.detail}</span>
            </button>
          ))}
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <Control id="steps" label="Transition steps" display={steps} min={1} max={40} step={1} value={steps} onChange={setSteps} />
          <Control id="laziness" label="Laziness λ (stay put)" display={laziness.toFixed(2)} min={0} max={0.9} step={0.05} value={laziness} onChange={setLaziness} />
          <Control id="pathLength" label="Sampled path length" display={pathLength} min={100} max={20000} step={100} value={pathLength} onChange={setPathLength} />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-bold text-slate-700">Initial state:</span>
          {preset.states.map((state, index) => (
            <button key={state} type="button" onClick={() => setInitialState(index)}
              className={`rounded-lg border px-3 py-1 text-xs font-bold ${initialState === index ? 'border-orange-500 bg-orange-50 text-orange-900' : 'border-slate-300 text-slate-700'}`}>
              {state}
            </button>
          ))}
          <span className="text-xs text-slate-500">Lazy chain: P<sub>λ</sub> = λI + (1−λ)P. Same π, eigenvalues move toward 1, period breaks.</span>
        </div>
      </section>

      <div className="grid gap-3 md:grid-cols-4">
        <Stat label="Irreducible" value={lab.irreducible ? 'Yes' : 'No'}
          detail={`${lab.classification.closedClassCount} closed class${lab.classification.closedClassCount === 1 ? '' : 'es'}, ${lab.classification.transientStates.length} transient state${lab.classification.transientStates.length === 1 ? '' : 's'}`} />
        <Stat label="Period" value={lab.period ?? '—'} detail={lab.aperiodic ? 'aperiodic' : 'periodic / not applicable'} />
        <Stat label="Stationary π" value={pi ? 'Unique' : 'Not unique'}
          detail={pi ? `exact solve, residual ${lab.stationaryExactResidual.toExponential(1)}` : 'exact solve is singular: one π per closed class'} />
        <Stat label="Spectral gap" value={num(lab.spectralGap, 3)}
          detail={`1 − |λ₂|, |λ₂| = ${num(lab.spectrum[1]?.magnitude, 3)} sets the convergence rate`} />
      </div>

      <section className="grid gap-4 lg:grid-cols-3">
        <Distribution title={`Start in ${preset.states[initialState]}, after ${steps} steps`} states={preset.states} values={lab.fromInitial} />
        <Distribution title={`Start in ${preset.states[preset.states.length - 1]}, after ${steps} steps`} states={preset.states} values={lab.fromLast} />
        {pi
          ? <Distribution title="Stationary π (exact solve)" states={preset.states} values={pi} />
          : <Distribution title="Uniform-start iteration candidate (arbitrary mixture)" states={preset.states} values={lab.stationaryCandidate} />}
      </section>
      <p className="-mt-2 text-sm text-slate-600">
        {pi
          ? <>TV(p<sub>{steps}</sub>, π) from {preset.states[initialState]} is <strong>{num(lab.tvAtSteps, 4)}</strong>. Start sensitivity (L1 between first- and last-state starts) is {num(lab.startSensitivity, 3)}.</>
          : <>Iterating from uniform lands on <em>a</em> stationary distribution with residual {lab.stationaryResidual.toExponential(1)} — residual ≈ 0 does not prove uniqueness. Start sensitivity (L1) is {num(lab.startSensitivity, 3)} and never decays to zero.</>}
      </p>

      <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Route size={16} /> Transition matrix{laziness > 0 ? ` (lazy, λ = ${laziness.toFixed(2)})` : ''}</h3>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[420px] text-center text-sm">
              <thead><tr><th className="p-2 text-left">from \ to</th>{preset.states.map((state) => <th key={state} className="p-2">{state}</th>)}</tr></thead>
              <tbody>{lab.effectiveMatrix.map((row, source) => (
                <tr key={preset.states[source]} className="border-t border-slate-100">
                  <th className="p-2 text-left">{preset.states[source]}</th>
                  {row.map((value, target) => <td key={preset.states[target]} className="p-2 font-mono">{value.toFixed(2)}</td>)}
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="mt-4 rounded-lg bg-orange-50 p-4 text-sm leading-6 text-orange-950">{convergenceMessage}</div>
          {pi && (
            <div className="mt-4 space-y-1 text-sm leading-6 text-slate-700">
              <p><strong>Detailed balance:</strong> max |πᵢPᵢⱼ − πⱼPⱼᵢ| = {lab.detailedBalanceViolation.toExponential(1)}
                {lab.detailedBalanceViolation < 1e-9
                  ? ' — reversible: the chain run backwards is the same chain. (Reversible does not imply convergent: the flip is reversible.)'
                  : ' — not reversible: stationary flow circulates, π = πP without pairwise balance.'}</p>
              <p><strong>Mean return times</strong> 1/πᵢ (Kac): {preset.states.map((s, i) => `${s} ${num(lab.returnTimes[i], 2)}`).join(' · ')} steps.
                Stationary means returns balance departures, not that the chain stops.</p>
              <p><strong>Eigenvalues:</strong> {lab.spectrum.map((e) => (Math.abs(e.im) > 1e-9 ? `${num(e.re, 3)}${e.im >= 0 ? '+' : '−'}${num(Math.abs(e.im), 3)}i` : num(e.re, 3))).join(', ')}.
                |λ₂| = 1 means no convergence from some starts; the gap 1 − |λ₂| prices mixing.</p>
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Activity size={16} /> Mixing: worst-start TV distance</h3>
          {pi ? (
            <>
              <TvChart curve={lab.tvCurve} />
              <p className="text-sm leading-6 text-slate-700">
                Mixing time t<sub>mix</sub>(¼) = <strong>{lab.mixingTimeQuarter ?? '> 60 (never, periodic)'}</strong>,
                t<sub>mix</sub>(0.01) = <strong>{lab.mixingTimeHundredth ?? '> 60'}</strong>.
                TV is half the L1 distance: the largest probability gap any event can show.
                {lab.period > 1 && ' The curve is flat at 0.5 — oscillation, not slow mixing. Laziness λ = 0.5 mixes this chain in one step.'}
              </p>
            </>
          ) : (
            <p className="mt-3 text-sm leading-6 text-slate-700">
              No single π to mix toward. Eigenvalues show {lab.spectrum.filter((e) => e.magnitude > 0.999).length} eigenvalues
              of magnitude 1 — one per closed class. Long-run behaviour is decided by absorption, below.
            </p>
          )}
          <div className="mt-4 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between gap-3">
              <strong className="text-sm text-slate-950">One sampled path ({steps} steps)</strong>
              <button type="button" onClick={() => setSeed((v) => v + 1)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold"><RefreshCw size={14} /> New path</button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {lab.path.map((state, index) => <span key={`${index}-${state}`} className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold text-slate-700">{preset.states[state]}</span>)}
            </div>
          </div>
        </div>
      </section>

      {lab.absorbing && (
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Absorption: fundamental matrix N = (I − Q)⁻¹</h3>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            N counts expected visits to each transient state; absorption probabilities are B = NR and expected
            time to absorption is N·1. Exact linear algebra, no simulation.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[480px] text-center text-sm">
              <thead><tr>
                <th className="p-2 text-left">start</th>
                {lab.absorbing.absorbingStates.map((s) => <th key={s} className="p-2">P(absorbed in {preset.states[s]})</th>)}
                <th className="p-2">expected steps to absorption</th>
              </tr></thead>
              <tbody>{lab.absorbing.transientStates.map((s, i) => (
                <tr key={s} className={`border-t border-slate-100 ${s === initialState ? 'bg-orange-50 font-bold' : ''}`}>
                  <th className="p-2 text-left">{preset.states[s]}</th>
                  {lab.absorbing.absorptionProbabilities[i].map((p, k) => <td key={k} className="p-2 font-mono">{pct(p)}</td>)}
                  <td className="p-2 font-mono">{num(lab.absorbing.expectedSteps[i])}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Occupation vs distribution (seeded path, {pathLength} steps)</h3>
          <div className="mt-3">
            <Distribution title={`Fraction of time in each state, from ${preset.states[initialState]}`} states={preset.states} values={lab.estimate.occupation} />
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            {pi
              ? <>Occupation TV to π is <strong>{num(lab.occupationTv, 3)}</strong> while the distribution at step {steps} sits at TV {num(lab.tvAtSteps, 3)}.
                The ergodic theorem is about time averages: even the periodic flip spends half its time on each side while pₜ never settles.</>
              : 'With absorbing classes the occupation fraction collapses onto whichever absorbing state the path fell into — a random limit, not a distribution the chain mixes to.'}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Estimating P from the same path</h3>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Row counts: {preset.states.map((s, i) => `${s} ${lab.estimate.rowCounts[i]}`).join(' · ')}.
            Largest entry error |P̂ − P| = <strong>{num(lab.estimate.maxEntryError, 3)}</strong>
            {lab.estimatedStationaryTv !== null && <>, and π̂ from P̂ sits at TV <strong>{num(lab.estimatedStationaryTv, 3)}</strong> from π</>}.
            {lab.estimate.estimated.some((row) => row === null)
              ? ' Some rows were never visited, so those transition probabilities are simply unknown from this path — no estimate exists, however long the chain then sits absorbed.'
              : ' Row error scales like 1/√(visits to that row): rare states are estimated worst, exactly where π is smallest.'}
          </p>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Hitting times to {preset.states[initialState]}: {lab.hittingToInitial
              ? preset.states.map((s, i) => `${s} ${num(lab.hittingToInitial[i])}`).join(' · ')
              : 'infinite from some states — the target is not reached with probability 1.'}
          </p>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700"><strong className="block text-xs uppercase tracking-wide text-slate-500">Ergodic</strong>Irreducible + aperiodic: unique π, geometric convergence at rate |λ₂|, occupation → π.</div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700"><strong className="block text-xs uppercase tracking-wide text-slate-500">Periodic</strong>Unique π can exist while pₜ oscillates forever. Laziness (self-loops) breaks period without changing π.</div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700"><strong className="block text-xs uppercase tracking-wide text-slate-500"><Repeat2 size={14} className="mr-1 inline" />Reducible / absorbing</strong>One π per closed class; the limit is a start-dependent mixture, computed exactly by the fundamental matrix.</div>
      </section>

      <section className="rounded-lg border border-orange-200 bg-orange-50 p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-orange-900">Check: stationary means the chain has stopped moving?</h3>
        <p className="mt-2 text-sm leading-6 text-orange-950">
          The weather chain is at π = (45.7%, 28.3%, 26.1%). Tomorrow it is sunny with probability 45.7% — but given
          it is sunny today, it stays sunny with probability 70%. Has the chain stopped? And does π = πP guarantee
          pₜ → π from every start?
        </p>
        <button type="button" onClick={() => setRevealed((v) => !v)}
          className="mt-3 rounded-lg border border-orange-300 bg-white px-4 py-2 text-sm font-bold text-orange-900">
          {revealed ? 'Hide answer' : 'Reveal answer'}
        </button>
        {revealed && (
          <p className="mt-3 text-sm leading-6 text-orange-950">
            No to both. π is a balance of flows: 45.7% of mass leaves Sunny each step at rate 30% and the same
            amount flows back in; individual paths keep jumping, with mean return time 1/π = 2.19 steps. And
            π = πP alone guarantees neither uniqueness (two closed classes) nor convergence (period 2 flip,
            TV stuck at 0.5). Uniqueness needs one closed class; convergence also needs aperiodicity.
          </p>
        )}
        <p className="mt-4 text-sm text-orange-950">
          Cluster:{' '}
          <a className="font-bold underline" href="/animation/mdp-formalism">MDP formalism</a> ·{' '}
          <a className="font-bold underline" href="/animation/pagerank">PageRank</a> ·{' '}
          <a className="font-bold underline" href="/animation/eigenvalue">Eigenvalues</a> ·{' '}
          <a className="font-bold underline" href="/animation/value-iteration">Value iteration</a> ·{' '}
          <a className="font-bold underline" href="/animation/policy-iteration">Policy iteration</a>
        </p>
      </section>

      <AssessmentPanel lessonId="markov-chains" title="Markov Chains check" />
    </div>
  );
}
