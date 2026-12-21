import React, { useMemo, useState } from 'react';
import { CheckCircle2, Search, ShieldAlert, Sigma, XCircle } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { RLVR_DEFAULTS, RLVR_PRESETS, TOY_STRATEGIES } from './rlvrConfig';
import { buildRlvrLab, expectedAbsAdvantage, klEstimators, trainToyPolicy, usefulBinaryGroupProbability } from './rlvrModel';

function Metric({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

export default function ReasoningRlvrGrpo() {
  const [presetId, setPresetId] = useState(RLVR_DEFAULTS.presetId);
  const [independentSuccessProbability, setIndependentSuccessProbability] = useState(RLVR_DEFAULTS.independentSuccessProbability);
  const [samplesK, setSamplesK] = useState(RLVR_DEFAULTS.samplesK);
  const [groupSize, setGroupSize] = useState(RLVR_DEFAULTS.groupSize);
  const [rewardMode, setRewardMode] = useState('verifier');
  const [normalizeByStd, setNormalizeByStd] = useState(true);
  const [klBeta, setKlBeta] = useState(0);
  const [clipEpsilon, setClipEpsilon] = useState(0.2);
  const [klRatio, setKlRatio] = useState(0.5);
  const [checkAnswer, setCheckAnswer] = useState(null);
  const preset = RLVR_PRESETS.find((item) => item.id === presetId);
  const training = useMemo(() => trainToyPolicy({ strategies: TOY_STRATEGIES, groupSize, rewardMode, normalizeByStd, klBeta, clipEpsilon, epochs: 4, learningRate: 0.6 }), [groupSize, rewardMode, normalizeByStd, klBeta, clipEpsilon]);
  const difficulty = [0.05, 0.1, 0.25, 0.5, 0.75, 0.95].map((p) => ({ p, useful: usefulBinaryGroupProbability(p, groupSize), expectedAbs: expectedAbsAdvantage(p, groupSize, { normalizeByStd }) }));
  const kl = klEstimators(klRatio);
  const lab = useMemo(
    () => buildRlvrLab({ candidates: preset.candidates, independentSuccessProbability, samplesK, groupSize }),
    [preset, independentSuccessProbability, samplesK, groupSize],
  );

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">RL from verifiable rewards</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">RLVR: the verifier defines the training signal</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          A verifiable task can turn answer checking into a sparse reward. Group-relative optimization can then reinforce better samples without a critic—but only relative to what the verifier actually labels as success.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="grid gap-2 md:grid-cols-4">
          {RLVR_PRESETS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPresetId(item.id)}
              className={`rounded-lg border p-3 text-left ${presetId === item.id ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}
            >
              <strong className="block text-sm text-slate-950">{item.label}</strong>
              <span className="mt-1 block text-xs leading-5 text-slate-600">{item.detail}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-3 md:grid-cols-5">
        <Metric label="Reward std" value={lab.rewardStd.toFixed(3)} detail={lab.usefulSignal ? 'group contrast exists' : 'zero GRPO signal'} />
        <Metric label="Signal alignment" value={lab.signalAlignment == null ? 'N/A' : `${(lab.signalAlignment * 100).toFixed(0)}%`} detail="directions agreeing with truth" />
        <Metric label="False positives" value={lab.falsePositiveCount} detail="wrong answers rewarded" />
        <Metric label="False negatives" value={lab.falseNegativeCount} detail="correct answers rejected" />
        <Metric label={`pass@${samplesK}`} value={`${(lab.passAtK * 100).toFixed(1)}%`} detail="under independent samples" />
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <Search size={16} /> Candidate-level verifier signal
        </h3>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {lab.rows.map((row) => (
            <div key={row.id} className={`rounded-lg border p-4 ${row.verifierPass ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50'}`}>
              <div className="flex items-center justify-between gap-3">
                <strong>Candidate {row.id}</strong>
                {row.correct ? <CheckCircle2 className="text-emerald-700" size={18} /> : <XCircle className="text-rose-700" size={18} />}
              </div>
              <p className="mt-2 text-sm text-slate-700">Truth: <strong>{row.correct ? 'correct' : 'wrong'}</strong></p>
              <p className="text-sm text-slate-700">Verifier: <strong>{row.verifierPass ? 'pass' : 'fail'}</strong></p>
              <p className={`mt-2 font-mono text-sm font-bold ${row.advantage > 0 ? 'text-emerald-700' : row.advantage < 0 ? 'text-rose-700' : 'text-slate-500'}`}>advantage {row.advantage.toFixed(3)}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Sigma size={16} /> Sampling math</h3>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Single-sample success p: {(independentSuccessProbability * 100).toFixed(0)}%
            <input type="range" min="0.01" max="0.99" step="0.01" value={independentSuccessProbability} onChange={(event) => setIndependentSuccessProbability(Number(event.target.value))} />
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Samples k: {samplesK}
            <input type="range" min="1" max="32" step="1" value={samplesK} onChange={(event) => setSamplesK(Number(event.target.value))} />
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            GRPO group size G: {groupSize}
            <input type="range" min="2" max="32" step="1" value={groupSize} onChange={(event) => setGroupSize(Number(event.target.value))} />
          </label>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          <div className="rounded-lg bg-slate-50 p-4 text-sm leading-6 text-slate-700">
            <strong>At least one success:</strong> 1 − (1 − p)^k = <strong>{(lab.passAtK * 100).toFixed(1)}%</strong>. This identity assumes independent samples with constant success probability.
          </div>
          <div className="rounded-lg bg-emerald-50 p-4 text-sm leading-6 text-emerald-950">
            <strong>Useful binary-reward group:</strong> 1 − p^G − (1 − p)^G = <strong>{(lab.usefulGroupProbability * 100).toFixed(1)}%</strong>. All-pass and all-fail groups have no relative reward contrast.
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-950">
          <strong className="text-xs uppercase tracking-wide text-emerald-700">Exact reward</strong><br />
          For math/code tasks with a trustworthy checker, binary outcome rewards can be simple and objective.
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-950">
          <strong className="flex items-center gap-2 text-xs uppercase tracking-wide text-rose-700"><ShieldAlert size={15} /> Verifier exploit</strong>
          A false positive is not harmless label noise: group-relative optimization can give an actually wrong completion positive training pressure.
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          <strong className="text-xs uppercase tracking-wide text-amber-700">No invented learning curve</strong><br />
          This lab reports reward contrast and signal alignment directly. It does not fabricate future model accuracy from hand-written heuristics.
        </div>
      </section>


      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Training toy: group-relative updates, measured against truth</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Honest toy, seeded: a categorical policy over four answer strategies. Each iteration samples a group of {groupSize} completions,
          computes advantages A = (r − mean){normalizeByStd ? ' / std' : ''} (no critic — the group is the baseline), then takes 4 clipped
          epochs on that batch: ratio ρ = π/π_old, surrogate min(ρA, clip(ρ, 1−ε, 1+ε)A), ε = {clipEpsilon}.
          True pass@1 is computed exactly from the known strategy success rates, not estimated from samples.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-4">
          <label className="grid gap-2 text-sm font-bold text-slate-700">Reward
            <select value={rewardMode} onChange={(e) => setRewardMode(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="verifier">Exact verifier</option><option value="proxy">Hackable proxy (format)</option>
            </select></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Advantage
            <select value={normalizeByStd ? 'std' : 'dr'} onChange={(e) => setNormalizeByStd(e.target.value === 'std')} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="std">GRPO: (r−mean)/std</option><option value="dr">Dr. GRPO style: r−mean</option>
            </select></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">KL β to reference: {klBeta}
            <input type="range" min="0" max="0.3" step="0.05" value={klBeta} onChange={(e) => setKlBeta(Number(e.target.value))} /></label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">Clip ε: {clipEpsilon}
            <input type="range" min="0.05" max="0.5" step="0.05" value={clipEpsilon} onChange={(e) => setClipEpsilon(Number(e.target.value))} /></label>
        </div>
        <div className="mt-4 flex h-36 items-end gap-[2px]" aria-label="True pass rate over training iterations">
          {training.history.filter((_, i) => i % 2 === 0).map((row) => (
            <div key={row.iteration} title={`iter ${row.iteration}: pass@1 ${(row.truePassRate * 100).toFixed(1)}%`} className="flex-1 rounded-t bg-orange-500" style={{ height: `${Math.max(3, row.truePassRate * 100)}%` }} />
          ))}
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-5">
          <Metric label="True pass@1" value={`${(training.history[0].truePassRate * 100).toFixed(1)}% → ${(training.final.truePassRate * 100).toFixed(1)}%`} detail="exact, from known rates" />
          <Metric label="Proxy rate" value={`${(training.final.proxyRate * 100).toFixed(1)}%`} detail="what a format reward sees" />
          <Metric label="Exploit share" value={`${(training.final.policy[3] * 100).toFixed(1)}%`} detail="policy mass on format exploit" />
          <Metric label="Zero-signal groups" value={`${(training.zeroSignalFraction * 100).toFixed(1)}%`} detail="all same reward, A = 0" />
          <Metric label="Entropy / KL" value={`${training.final.entropy.toFixed(2)} / ${training.final.klToReference.toFixed(2)}`} detail="collapse and drift from reference" />
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          {TOY_STRATEGIES.map((strategy, i) => (
            <div key={strategy.id} className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
              <strong className="text-slate-950">{strategy.label}</strong><br />
              true {(strategy.trueSuccess * 100).toFixed(0)}% · proxy {(strategy.proxyReward * 100).toFixed(0)}% · policy {(training.final.policy[i] * 100).toFixed(1)}%
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">Measured on this toy: the exact verifier lifts pass@1 from 27.5% toward the careful strategy's 55% ceiling; the hackable proxy drives the exploit to ~99% of the policy and true pass@1 <em>below</em> where it started, while the proxy rate looks excellent. Group size mainly buys fewer zero-signal groups; β = 0.2 visibly trades pass rate for staying near the reference.</p>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Difficulty: signal lives in the middle</h3>
          <p className="mt-2 text-sm leading-6 text-slate-700">Exact binomial sums at G = {groupSize}. All-correct and all-wrong groups give A = 0 for every sample, so prompts the policy always or never solves teach nothing under a binary verifier. Filtering or resampling such groups is what DAPO's dynamic sampling does.</p>
          <table className="mt-3 w-full text-sm"><thead><tr className="text-left text-slate-500"><th className="py-1">pass rate p</th><th>useful group</th><th>E|A|</th></tr></thead>
          <tbody>{difficulty.map((row) => (<tr key={row.p} className="border-t border-slate-100"><td className="py-1 font-mono">{row.p}</td><td>{(row.useful * 100).toFixed(1)}%</td><td>{row.expectedAbs.toFixed(3)}</td></tr>))}</tbody></table>
          <p className="mt-2 text-sm leading-6 text-slate-700">pass@k is not pass@1: at p = 25%, pass@8 is already ~90% with no learning at all. RLVR training is judged by pass@1 moving, not by sampling more.</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">KL estimators and stale rollouts</h3>
          <p className="mt-2 text-sm leading-6 text-slate-700">For r = π_ref/π on a sampled token: k1 = −log r is unbiased but can be negative; k3 = r − 1 − log r is always ≥ 0 with lower variance (Schulman). Many GRPO implementations drop the KL term entirely (β = 0) and rely on clipping; others keep it in the loss, not the reward.</p>
          <label className="mt-3 grid gap-2 text-sm font-bold text-slate-700">r = π_ref/π: {klRatio.toFixed(2)}
            <input type="range" min="0.1" max="3" step="0.05" value={klRatio} onChange={(e) => setKlRatio(Number(e.target.value))} /></label>
          <p className="mt-2 font-mono text-sm text-slate-800">k1 = {kl.k1.toFixed(3)} · k3 = {kl.k3.toFixed(3)}</p>
          <p className="mt-3 text-sm leading-6 text-slate-700">Reusing a batch for several epochs makes it off-policy: ratios drift from 1 and clipping zeroes the gradient of samples that moved too far, which is the toy's epoch loop above. Length bias is the other quiet term: token-mean objectives dilute long completions, sequence-mean objectives overweight them — Dr. GRPO removes the std and length normalisations for exactly these biases. Entropy collapse is visible in the toy's entropy readout as one strategy takes over.</p>
        </div>
      </section>

      <section className="rounded-lg border border-orange-200 bg-orange-50 p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-orange-800">Check</h3>
        <p className="mt-2 text-sm leading-6 text-orange-950">A group of 16 samples all pass the verifier. What advantage does GRPO assign, and what happens to those completions?</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {['Large positive — reinforce all', 'Zero — no relative signal', 'Negative — they are too easy'].map((option) => (
            <button key={option} type="button" onClick={() => setCheckAnswer(option)} className={`rounded-lg border px-3 py-2 text-sm font-bold ${checkAnswer === option ? 'border-orange-600 bg-white' : 'border-orange-300 bg-white/60'}`}>{option}</button>
          ))}
        </div>
        {checkAnswer && <p className="mt-3 text-sm leading-6 text-orange-950">{checkAnswer.startsWith('Zero') ? 'Correct. r − mean = 0 for every sample, std = 0, so A = 0: the group contributes no gradient, however good the answers are. That is why easy and impossible prompts are wasted compute in RLVR.' : 'Not quite. Advantages are relative to the group mean: identical rewards give r − mean = 0 for all, so A = 0 and the group teaches nothing.'}</p>}
        <p className="mt-3 text-sm text-orange-950">Cluster: <a className="font-bold underline" href="/animation/grpo-reasoning">GRPO mechanics</a> · <a className="font-bold underline" href="/animation/dapo-reasoning-rl">DAPO</a> · <a className="font-bold underline" href="/animation/ppo-clipped-policy-gradient">PPO clipping</a> · <a className="font-bold underline" href="/animation/policy-gradients">Policy gradients</a></p>
      </section>

      <AssessmentPanel lessonId="reasoning-rlvr-grpo" title="RLVR / GRPO reasoning check" />
    </div>
  );
}
