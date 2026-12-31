import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Steps } from '../_shared/notebook';
import {
  PLANTED, buildSurvivalLab, coxFit, generateCohort, kaplanMeier,
  naiveEstimates, survivalAt, trueSurvival,
} from './survivalAnalysisModel.js';

const fmt = (v, d = 3) => v.toFixed(d);
const pct = (v, d = 0) => `${(v * 100).toFixed(d)}%`;

// Step path for KM steps, plus smooth planted-truth curves.
function stepPath(steps, x, y) {
  let d = `M ${x(0)} ${y(1)}`;
  let prev = 1;
  for (const step of steps.slice(1)) {
    d += ` L ${x(step.t)} ${y(prev)} L ${x(step.t)} ${y(step.survival)}`;
    prev = step.survival;
  }
  d += ` L ${x(PLANTED.tau)} ${y(prev)}`;
  return d;
}

export default function SurvivalAnalysis() {
  const [censorRate, setCensorRate] = useState(PLANTED.censorRate);
  const [nPerArm, setNPerArm] = useState(PLANTED.nPerArm);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildSurvivalLab, []);

  const cohort = useMemo(
    () => generateCohort({ nPerArm, censorRate, seed: PLANTED.seed }),
    [nPerArm, censorRate],
  );
  const arms = [0, 1].map((x) => {
    const subjects = cohort.filter((s) => s.x === x);
    const steps = kaplanMeier(subjects);
    const hazard = x === 1 ? PLANTED.treatedHazard : PLANTED.controlHazard;
    return {
      x, steps, naive: naiveEstimates(subjects),
      kmTau: survivalAt(steps, PLANTED.tau), truthTau: trueSurvival(hazard, PLANTED.tau),
    };
  });
  const cox = useMemo(() => coxFit(cohort), [cohort]);

  const W = 800; const H = 300; const L = 60; const R = 30; const T = 30; const B = 44;
  const x = (t) => L + (t / PLANTED.tau) * (W - L - R);
  const y = (s) => T + (1 - s) * (H - T - B);
  const truthPath = (hazard) => Array.from({ length: 49 }, (_, i) => {
    const t = (i / 48) * PLANTED.tau;
    return `${i === 0 ? 'M' : 'L'} ${x(t)} ${y(trueSurvival(hazard, t))}`;
  }).join(' ');
  const sweepText = lab.censoring.map((row) => (
    `censor rate ${row.censorRate} (${pct(row.censoredShare)} censored before month 12): KM ${fmt(row.km)}, complete-case ${fmt(row.completeCase)}, censored-as-alive ${fmt(row.censoredAsAlive)}`
  )).join(' · ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Survival analysis"
        title="Censored is not missing, and not alive"
        note="Planted exponential hazards with known ground truth (control 0.10/month, treated 0.06/month, hazard ratio exactly 0.6, horizon 12 months) and seeded independent censoring, with every estimator implemented for real in the page model: Kaplan-Meier with Greenwood variance, the naive complete-case and censored-as-alive estimators, a Cox fit by Newton-Raphson on the partial likelihood, Aalen-Johansen cumulative incidence, and landmark analysis. Honest limits: exponential and piecewise-exponential hazards make truth closed-form; censoring is independent of event time given arm, which is the assumption KM and Cox spend (informative censoring biases both and nothing here fixes it); Cox has one binary covariate so its failure under crossing hazards is visible rather than averaged away inside a bigger model. Neighbours: probability distributions (the exponential and its hazard), hypothesis testing and confidence intervals (what the Cox interval claims), causal graphs and treatment effects (when the treated arm was not randomised)."
      >
        <Steps items={[
          { title: 'The risk set is the whole trick', body: 'A censored subject is known alive up to their censoring time and unknown after. Kaplan-Meier keeps them in the risk set exactly while observed: at each event time, survival multiplies by (1 - deaths / at risk). Dropping censored subjects deletes survivors from the denominator but keeps every death, understating survival; counting them as alive at the horizon overstates it. KM is the estimator that uses the partial information at its exact value.', pass: true },
          { title: 'Hazard is the rate among survivors', body: 'Survival S(t) is a probability; hazard h(t) is an instantaneous rate conditional on surviving to t. With constant hazards 0.10 vs 0.06 the ratio is 0.6 at every t, which is the proportional-hazards assumption Cox spends: covariates multiply a shared baseline hazard, and the partial likelihood compares each death against everyone at risk at that moment, so the baseline never needs estimating.', pass: true },
          { title: 'One hazard ratio can hide two opposite effects', body: 'When hazards cross (early harm, late benefit), a single Cox HR is an event-weighted average of period effects that can point the wrong way for both periods. Check proportionality: period-specific or time-varying effects, and look at the curves. The same discipline applies to competing risks, where 1 - KM answers a hypothetical question (incidence if the other cause were abolished), not the real cumulative incidence.', pass: true },
          { title: 'Time zero is a design decision', body: 'If treatment starts at month 3, classifying by ever-treated from month 0 gifts the treated arm three months in which death is impossible by construction: immortal time. Align eligibility, treatment assignment and follow-up start, or use a landmark / time-dependent analysis. No sample size fixes a misaligned clock; it only makes the spurious benefit significant.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`Kaplan-Meier curves against planted truth: control KM at month 12 ${fmt(arms[0].kmTau)} vs truth ${fmt(arms[0].truthTau)}, treated KM ${fmt(arms[1].kmTau)} vs truth ${fmt(arms[1].truthTau)}, complete-case treated ${fmt(arms[1].naive.completeCase)}`}>
          {[0, 0.25, 0.5, 0.75, 1].map((s) => (
            <g key={s}>
              <line x1={L} y1={y(s)} x2={W - R} y2={y(s)} stroke="#e2e8f0" />
              <text x={L - 8} y={y(s) + 4} fontSize="11" textAnchor="end" fill="#475569">{s.toFixed(2)}</text>
            </g>
          ))}
          {[0, 3, 6, 9, 12].map((t) => (
            <text key={t} x={x(t)} y={H - 24} fontSize="11" textAnchor="middle" fill="#475569">{`${t} mo`}</text>
          ))}
          <path d={truthPath(PLANTED.controlHazard)} fill="none" stroke="#be123c" strokeWidth="1.6" strokeDasharray="5 4" />
          <path d={truthPath(PLANTED.treatedHazard)} fill="none" stroke="#0f766e" strokeWidth="1.6" strokeDasharray="5 4" />
          <path d={stepPath(arms[0].steps, x, y)} fill="none" stroke="#be123c" strokeWidth="2.4" />
          <path d={stepPath(arms[1].steps, x, y)} fill="none" stroke="#0f766e" strokeWidth="2.4" />
          <circle cx={x(12)} cy={y(arms[1].naive.completeCase)} r="5" fill="none" stroke="#b45309" strokeWidth="2.4" />
          <circle cx={x(12)} cy={y(arms[1].naive.censoredAsAlive)} r="5" fill="none" stroke="#7c3aed" strokeWidth="2.4" />
          <text x={L + 10} y={T + 4} fontSize="12.5" fill="#0f766e">treated: KM steps, dashed = planted truth</text>
          <text x={L + 10} y={T + 22} fontSize="12.5" fill="#be123c">control: KM steps, dashed = planted truth</text>
          <text x={x(12) - 8} y={y(arms[1].naive.completeCase) + 18} fontSize="12" textAnchor="end" fill="#b45309">complete-case (drop censored)</text>
          <text x={x(12) - 8} y={y(arms[1].naive.censoredAsAlive) - 10} fontSize="12" textAnchor="end" fill="#7c3aed">censored counted alive</text>
        </svg>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            {`Random censoring rate = ${censorRate.toFixed(2)}/month (plus administrative censoring at month 12, seed 7)`}
            <input type="range" min="0" max="0.2" step="0.01" value={censorRate}
              onChange={(e) => setCensorRate(Number(e.target.value))} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {`Subjects per arm = ${nPerArm}`}
            <input type="range" min="50" max="1000" step="50" value={nPerArm}
              onChange={(e) => setNPerArm(Number(e.target.value))} />
          </label>
        </div>

        <Readouts columns={3} items={[
          {
            label: 'Selected cohort at month 12 (truth in brackets)',
            value: `treated KM ${fmt(arms[1].kmTau)} [${fmt(arms[1].truthTau)}], complete-case ${fmt(arms[1].naive.completeCase)} on ${arms[1].naive.completeN} of ${nPerArm}, censored-as-alive ${fmt(arms[1].naive.censoredAsAlive)} · control KM ${fmt(arms[0].kmTau)} [${fmt(arms[0].truthTau)}], complete-case ${fmt(arms[0].naive.completeCase)} · censored before 12: ${arms[1].naive.censoredBeforeTau} treated, ${arms[0].naive.censoredBeforeTau} control`,
            detail: 'KM tracks the planted truth in both arms because each censored subject contributes to risk sets while observed and leaves afterwards. Complete-case throws away exactly the subjects known to have survived part-way, so its denominator is enriched for deaths. Censored-as-alive makes the opposite error. Drag the censoring rate up: KM stays on truth while the two naive answers walk away in opposite directions.',
          },
          {
            label: 'Cox proportional hazards, real partial-likelihood fit',
            value: `HR ${fmt(cox.hazardRatio)} (95% CI ${fmt(cox.ciLow)} to ${fmt(cox.ciHigh)}), planted HR 0.600, ${cox.events} events`,
            detail: 'Newton-Raphson on the Cox partial likelihood: at each death, the probability it was this subject rather than anyone else at risk, given covariates. The baseline hazard cancels, which is why Cox estimates a ratio without modelling the shape of survival over time. The price is the proportionality assumption: one number claims the ratio is the same early and late. At shipped settings the fit recovers 0.598 against the planted 0.6.',
          },
          {
            label: 'Censoring sweep, 60 seeded replicates (treated arm)',
            value: sweepText,
            detail: `Truth is ${fmt(lab.censoring[0].truth)} at every censoring rate. With no random censoring all three estimators agree; at rate 0.15, where about two thirds are censored before month 12, complete-case reads ${fmt(lab.censoring[2].completeCase)} and censored-as-alive ${fmt(lab.censoring[2].censoredAsAlive)} while KM still reads ${fmt(lab.censoring[2].km)}. The naive bias is not sampling noise: it grows with censoring and would survive infinite n. KM's unbiasedness is bought by independent censoring; if sicker patients drop out, KM inherits that bias too.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Failure mode: crossing hazards (PH false)',
            value: `arm A hazard 0.25 then 0.03, arm B 0.05 then 0.18 from month 4 · period Cox HRs (A vs B): early ${fmt(lab.crossing.early.hazardRatio, 2)}, late ${fmt(lab.crossing.late.hazardRatio, 2)} · single Cox HR ${fmt(lab.crossing.overall.hazardRatio, 2)} · survival A vs B at month 4: ${fmt(lab.crossing.survivalA[0])} vs ${fmt(lab.crossing.survivalB[0])}, at month 12: ${fmt(lab.crossing.survivalA[1])} vs ${fmt(lab.crossing.survivalB[1])}, crossing at ${fmt(lab.crossing.crossAt, 1)} months`,
            detail: 'The exact period hazard ratios are 5 early and 1/6 late. The single Cox HR of about 1.53 is an event-weighted average dominated by the early period, where most deaths occur: it reports net harm for a treatment that is harmful early and strongly protective late, and neither period is described by it. Diagnose with period-specific fits, Schoenfeld residuals, or simply plotting the curves; report time-varying effects or restricted mean survival instead of one ratio.',
          },
          {
            label: 'Failure mode: competing risks, 1 - KM overstates incidence',
            value: `cause 1 hazard 0.08, cause 2 hazard 0.12 · Aalen-Johansen CIF of cause 1 by month 12: ${fmt(lab.competing.cifTau)} (truth ${fmt(lab.competing.truthCifTau)}) · 1 - KM treating cause 2 as censored: ${fmt(lab.competing.oneMinusKmTau)} (hypothetical ${fmt(lab.competing.hypotheticalTau)}) · observed causes: ${lab.competing.causeCounts[0]} vs ${lab.competing.causeCounts[1]}`,
            detail: 'Treating the competing cause as censoring asks: what would cause-1 incidence be if cause 2 were abolished and cause-1 hazard unchanged? That hypothetical (0.62) is far above the real cumulative incidence (0.36), because in reality cause 2 removes people before cause 1 can. Aalen-Johansen weights each cause-1 increment by overall survival, so the CIFs of all causes plus survival sum to one. Cause-specific Cox models hazards; Fine-Gray models the CIF directly; 1 - KM models neither quantity you usually want.',
          },
          {
            label: 'Failure mode: immortal time bias',
            value: `treatment starts month 3, true HR 1 · deaths before month 3: treated ${lab.immortal.treatedDeathsBeforeStart} of ${lab.immortal.treatedN}, control ${lab.immortal.controlDeathsBeforeStart} · naive ever-treated Cox HR ${fmt(lab.immortal.naive.hazardRatio)} (CI ${fmt(lab.immortal.naive.ciLow)} to ${fmt(lab.immortal.naive.ciHigh)}) · landmark from month 3 HR ${fmt(lab.immortal.landmark.hazardRatio)} (CI ${fmt(lab.immortal.landmark.ciLow)} to ${fmt(lab.immortal.landmark.ciHigh)})`,
            detail: 'Only survivors can start treatment at month 3, so the ever-treated arm is immortal for its first three months by construction: naive survival at month 3 is exactly 1.00 against a true 0.74. Cox dutifully returns HR 0.57 with a confidence interval excluding 1 for a treatment that does nothing. The landmark analysis (survivors at month 3, follow-up from month 3) removes the gifted time and the interval covers 1. Time-dependent covariates or clone-censor-weight designs answer the same alignment problem in harder settings.',
          },
        ]}
        />
        <Formula lines={[
          'Planted: h_control = 0.10, h_treated = 0.06 per month; S(t) = exp(-h t); S(12) = 0.301 vs 0.487; HR = 0.6',
          'Kaplan-Meier: S(t) = prod over event times t_i <= t of (1 - d_i / n_i), n_i = at risk just before t_i',
          'Greenwood: Var(S(t)) = S(t)^2 * sum d_i / (n_i (n_i - d_i))',
          'Cox: h(t | x) = h0(t) exp(beta x); partial likelihood over deaths of exp(beta x_i) / sum over risk set exp(beta x_j)',
          'Competing risks: CIF_1(t) = integral S(u-) h_1(u) du; here (0.08/0.20)(1 - exp(-0.20 t)) = 0.364 at t = 12, vs 1 - KM 0.617',
          'Immortal time: ever-treated survival to month 3 is 1 by construction; truth exp(-0.3) = 0.741; landmark entry at 3 fixes the clock',
        ]}
        />
        <Note tone="accent" label="Check" title="A churn model drops users still active at data extraction, then reports median lifetime from the users who churned. What is wrong, and which way does it bias?">
          <p>{showAnswer
            ? 'The still-active users are right-censored: known to have survived at least to extraction, unknown after. Dropping them is the complete-case estimator, which keeps every observed churn but deletes survivors from the denominator, so survival is understated and median lifetime biased down, worse the heavier the censoring (on this page, complete-case S(12) fell from truth 0.487 to 0.233 at censoring rate 0.15 while KM stayed at 0.491). Kaplan-Meier keeps censored users in the risk set while observed; a Cox or accelerated-failure-time model does the same with covariates. Counting censored users as never churning biases the other way. The fix is not more data: complete-case bias grows with censoring and survives infinite n.'
            : 'Ask what is known about a still-active user, and which subjects the denominator keeps.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../probability-distributions">probability distributions</a>{' '}
          (the exponential, its hazard, and rate-versus-scale conventions),{' '}
          <a href="../hypothesis-testing-intuition">hypothesis testing</a> and{' '}
          <a href="../sampling-confidence-intervals">confidence intervals</a> (what the Cox
          interval does and does not claim), and{' '}
          <a href="../treatment-effects">treatment effects</a> (when the treated arm was
          not randomised, immortal time is only the first problem).
        </p>
      </Plate>
    </div>
  );
}
