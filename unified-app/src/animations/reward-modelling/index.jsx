import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import {
  REFERENCE_TRUE, buildRewardLab, confoundExperiment, dpoLoss,
  ensembleOutcome, gammaSweep, klBudgetOutcome, noiseSweep, pairsSweep,
  policyOutcome,
} from './rewardModel.js';

const fmt = (v, d = 3) => v.toFixed(d);
const signed = (v, d = 2) => (v >= 0 ? `+${v.toFixed(d)}` : v.toFixed(d));

let sweepCache = null;
function sweeps() {
  if (!sweepCache) {
    sweepCache = {
      noise: noiseSweep(),
      gamma: gammaSweep(),
      pairs: pairsSweep(),
      confound0: confoundExperiment(0),
      confound06: confoundExperiment(0.6),
    };
  }
  return sweepCache;
}

export default function RewardModelling() {
  const [pressure, setPressure] = useState(2.4);
  const [noise, setNoise] = useState(0.1);
  const [gamma, setGamma] = useState(0.6);
  const [pairCount, setPairCount] = useState(4000);
  const [lambda, setLambda] = useState(2);
  const [showAnswer, setShowAnswer] = useState(false);

  const lab = useMemo(
    () => buildRewardLab({ pairs: pairCount, noise, gamma }),
    [pairCount, noise, gamma],
  );
  const sw = useMemo(sweeps, []);
  const current = policyOutcome(lab.w, pressure);
  const hard = policyOutcome(lab.w, 6);
  const ensPlain = useMemo(() => ensembleOutcome(lab.ensemble, 0, 6), [lab]);
  const ensPess = useMemo(() => ensembleOutcome(lab.ensemble, lambda, 6), [lab, lambda]);
  const quad6 = lab.quadratic.find((q) => q.t === 6);
  const bonBest = lab.bestOfN.reduce((a, b) => (b.true > a.true ? b : a));
  const bonLast = lab.bestOfN[lab.bestOfN.length - 1];

  const W = 720;
  const H = 360;
  const klMax = 14;
  const yMin = -2.4;
  const yMax = 4.8;
  const px = (kl) => 52 + (Math.min(kl, klMax) / klMax) * (W - 90);
  const py = (v) => 26 + (1 - (v - yMin) / (yMax - yMin)) * (H - 70);
  const curvePoints = (key) => lab.curve
    .filter((row) => row.kl <= klMax)
    .map((row) => `${px(row.kl)},${py(row[key])}`)
    .join(' ');

  const noiseText = sw.noise
    .map((r) => `noise ${fmt(r.noise, 2)}: length weight ${fmt(r.w[1], 2)}, preference accuracy ${fmt(r.prefAccuracy)}, peak at KL ${fmt(r.peak.kl, 1)}, true at pressure 6 ${fmt(r.at6.true, 2)}`)
    .join(' · ');
  const gammaText = sw.gamma
    .map((r) => `gamma ${fmt(r.gamma, 1)}: length weight ${fmt(r.w[1], 2)}, peak true ${fmt(r.peak.true, 2)} at KL ${fmt(r.peak.kl, 1)}, true at pressure 6 ${fmt(r.at6.true, 2)}`)
    .join(' · ');
  const pairsText = sw.pairs
    .map((r) => `${r.pairCount} pairs: length weight ${fmt(r.w[1], 2)}, preference accuracy ${fmt(r.prefAccuracy)}, true at pressure 6 ${fmt(r.at6.true, 2)}`)
    .join(' · ');
  const bonText = lab.bestOfN
    .map((r) => `n=${r.n}: proxy ${fmt(r.proxy, 2)}, true ${fmt(r.true, 2)}, winner length ${signed(r.length)}`)
    .join(' · ');
  const budgetText = [0, 1, 2, 4, 8]
    .map((k) => {
      const o = klBudgetOutcome(lab.w, k);
      return `KL ${k}: proxy ${fmt(o.proxy, 2)}, true ${fmt(o.true, 2)}`;
    })
    .join(' · ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Reward modelling"
        title="The proxy is not the prize"
        note="Planted toy with known ground truth: a response is three standardised features (substance, length, flattery), the true reward is quadratic so length helps then hurts and flattery only hurts, and annotators compare pairs by Bradley-Terry on truth plus a length bonus and a flattery bonus, with labels flipping at the chosen noise rate. The reward model is a linear score fitted by exact Bradley-Terry regression on seeded pairs (pool seed 101, pairs seed 7), so it cannot represent the curvature and it faithfully learns the annotator bias. Spending the proxy is priced two ways: best-of-n selection from the fixed 4000-candidate pool (seeded Monte Carlo), and an RL-style policy shift pi = N(mu, I) against reference N(0, I), where KL = ||mu||^2/2 and expected proxy and true reward are exact. That Gaussian is a disclosed stand-in: real PPO or GRPO moves a token distribution, not a feature mean, and a real reward model is a network over text. Neighbours: fine-tuning (DPO), PPO, GRPO, DAPO, scaling laws, frontier evaluation."
      >
        <Steps items={[
          { title: 'Preferences are not rewards', body: 'Annotators pick between pairs. Bradley-Terry turns picks into a score whose differences predict pick probabilities. Only differences are identified: the zero point and, interacting with the KL price, the scale are conventions, not facts about quality.', pass: true },
          { title: 'The model learns the annotator, bias included', body: 'If annotators reward length and flattery, a well-fitted reward model rewards length and flattery. Held-out preference accuracy grades it against the same biased annotator, so it cannot see the problem.', pass: true },
          { title: 'Optimisation finds the proxy errors', body: 'Best-of-n and RL both search for where the proxy is highest. That is exactly where its errors are largest, so true reward peaks at a finite KL and then falls while the proxy keeps climbing. That is Goodhart, measured.', pass: true },
          { title: 'Budgets and pessimism are brakes, not cures', body: 'A KL budget stops near the peak. Ensemble pessimism spends less KL. Neither fixes a bias every ensemble member shares; that needs better labels, better features, or evaluation against something that is not the proxy.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Proxy reward and true reward against KL spent: proxy rises throughout, true reward peaks near KL 2 and falls below the reference">
          <line x1={px(0)} y1={py(0)} x2={px(klMax)} y2={py(0)} stroke="#cbd5e1" strokeWidth="1" />
          <line x1={px(0)} y1={py(REFERENCE_TRUE)} x2={px(klMax)} y2={py(REFERENCE_TRUE)} stroke="#94a3b8" strokeWidth="1" strokeDasharray="4 4" />
          <polyline points={curvePoints('proxy')} fill="none" stroke="#b8860b" strokeWidth="2.4" />
          <polyline points={curvePoints('true')} fill="none" stroke="#0f766e" strokeWidth="2.4" />
          <circle cx={px(lab.peak.kl)} cy={py(lab.peak.true)} r="5" fill="none" stroke="#0f766e" strokeWidth="1.6" />
          <circle cx={px(current.kl)} cy={py(current.proxy)} r="4.4" fill="#b8860b" />
          <circle cx={px(current.kl)} cy={py(current.true)} r="4.4" fill="#0f766e" />
          <text x="52" y="18" fontSize="13" fontWeight="600" fill="#1e3a5f">
            {`Gold proxy vs teal true reward as the policy spends KL (peak true ${fmt(lab.peak.true, 2)} at KL ${fmt(lab.peak.kl, 1)}; dashed is the reference policy)`}
          </text>
          <text x={px(klMax) - 120} y={H - 12} fontSize="12" fill="#475569">KL from reference (nats)</text>
          <text x="52" y={H - 12} fontSize="12" fill="#475569">
            {`At pressure ${fmt(pressure, 1)}: KL ${fmt(current.kl, 2)}, proxy ${fmt(current.proxy, 2)}, true ${fmt(current.true, 2)}`}
          </text>
        </svg>

        <div className="grid gap-4 md:grid-cols-2">
          <Slider label="Optimisation pressure (inverse KL price, 1/beta)" value={pressure} min={0} max={8} step={0.1}
            format={(v) => v.toFixed(1)}
            help="How hard the policy chases the proxy. The optimum of proxy minus KL/pressure is mu = pressure times the reward weights, exactly."
            onChange={setPressure} />
          <Slider label="Ensemble pessimism lambda (mean minus lambda times disagreement)" value={lambda} min={0} max={4} step={0.5}
            format={(v) => v.toFixed(1)}
            help="Prices ensemble disagreement into the proxy at fixed pressure 6 in the readout below."
            onChange={setLambda} />
          <label className="flex flex-col gap-1 text-sm">
            Annotator length bias gamma
            <select value={gamma} onChange={(e) => setGamma(Number(e.target.value))}
              className="rounded-lg border border-slate-300 px-3 py-2">
              <option value={0}>0 (unbiased on length; flattery bias stays 0.4)</option>
              <option value={0.3}>0.3</option>
              <option value={0.6}>0.6 (shipped)</option>
              <option value={1}>1.0</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Label noise (flip probability)
            <select value={noise} onChange={(e) => setNoise(Number(e.target.value))}
              className="rounded-lg border border-slate-300 px-3 py-2">
              <option value={0}>0</option>
              <option value={0.1}>0.1 (shipped)</option>
              <option value={0.25}>0.25</option>
              <option value={0.4}>0.4</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Preference pairs
            <select value={pairCount} onChange={(e) => setPairCount(Number(e.target.value))}
              className="rounded-lg border border-slate-300 px-3 py-2">
              <option value={250}>250</option>
              <option value={1000}>1000</option>
              <option value={4000}>4000 (shipped)</option>
              <option value={16000}>16000</option>
            </select>
          </label>
        </div>

        <Readouts columns={3} items={[
          {
            label: 'Fitted reward model (linear Bradley-Terry)',
            value: `weights substance ${fmt(lab.w[0], 2)}, length ${fmt(lab.w[1], 2)}, flattery ${fmt(lab.w[2], 2)} · train loss ${fmt(lab.trainLoss)} · held-out preference accuracy ${fmt(lab.prefAccuracy)} · same rankings graded on planted truth ${fmt(lab.trueAccuracy)}`,
            detail: 'At shipped settings the true linear length coefficient is 0.3 with a -0.45 quadratic the linear model cannot see, and flattery has no true upside at all. The fitted length weight is about 0.52 and flattery about 0.25 because annotators bonus both. Preference accuracy near 0.75 looks respectable and is graded against the biased annotator; it certifies the model learned the labels, not that the labels were right.',
          },
          {
            label: `Goodhart curve at pressure ${fmt(pressure, 1)}`,
            value: `KL ${fmt(current.kl, 2)} nats · proxy ${fmt(current.proxy, 2)} · true ${fmt(current.true, 2)} (reference ${fmt(REFERENCE_TRUE, 2)}) · policy mean substance ${signed(current.mu[0])}, length ${signed(current.mu[1])}, flattery ${signed(current.mu[2])} · peak true ${fmt(lab.peak.true, 2)} at pressure ${fmt(lab.peak.t, 2)}, KL ${fmt(lab.peak.kl, 2)}`,
            detail: 'Proxy rises linearly with pressure forever; true reward is quadratic along the same direction, peaks near KL 2, crosses the reference near pressure 4.6 and at pressure 6 is about -1.91 while the proxy reports +4.32. The policy mean length there is +3.15 standard deviations: the optimiser found the annotator bonus and the missing curvature, not better answers. Any dashboard showing only proxy reward calls this run a triumph.',
          },
          {
            label: 'KL budget trade-off (same fitted model)',
            value: budgetText,
            detail: 'The budget is the brake that works: KL 1 keeps most of the gain (true about +0.16), KL 2 sits at the peak (+0.24), KL 4 has given half back and KL 8 is below the reference while proxy still climbs. Choosing beta in KL-regularised RL, or early stopping on a held-out true-ish metric, is choosing where on this curve to stop. The catch is knowing the peak location without ground truth, which is why the budget is usually set conservatively and checked against human evaluation.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Best-of-n selection from the fixed pool',
            value: bonText,
            detail: `Selection overoptimises too: true reward peaks near n=${bonBest.n} at about ${fmt(bonBest.true, 2)} and falls to ${fmt(bonLast.true, 2)} at n=512 while proxy climbs to ${fmt(bonLast.proxy, 2)} and winner length reaches ${signed(bonLast.length)} standard deviations. But the pool caps the damage: reranking cannot invent a +3 sigma length response that is not in the candidates, so best-of-n true reward stays far above the shifted policy at pressure 6 (${fmt(hard.true, 2)}). Generation moves the distribution; selection only searches it.`,
          },
          {
            label: 'Label noise and pair count (sweeps at shipped defaults)',
            value: `${noiseText} · ${pairsText}`,
            detail: 'Noise mostly rescales the reward: at 25% flips the length weight halves and preference accuracy barely moves, the peak stays near KL 2, and at fixed pressure the shrunken scale spends far less KL, an accidental brake that vanishes if you retune beta to hit a KL target. Pair count is blunter still: 250 to 16000 pairs leaves the length weight near 0.5 and true reward at pressure 6 below the reference throughout. More of the same biased labels estimates the bias more precisely; it does not remove it.',
          },
          {
            label: 'Annotator length bias gamma (flattery bias fixed at 0.4)',
            value: gammaText,
            detail: 'Bias is what makes the peak arrive early. With no length bonus the fitted length weight is about 0.18, the true peak is about +1.36 at KL near 9, and pressure 6 is still near the peak. At gamma 1 the length weight is about 0.72, the peak is already below zero at KL near 1, and pressure 6 reaches about -5.63. Note preference accuracy rises with gamma in this sweep because the grading annotator is the biased one: easier-to-predict bias looks like a better reward model.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: `Ensemble pessimism at pressure 6 (lambda ${fmt(lambda, 1)})`,
            value: `plain ensemble mean: KL ${fmt(ensPlain.kl, 2)}, proxy ${fmt(ensPlain.proxy, 2)}, true ${fmt(ensPlain.true, 2)} · pessimistic: KL ${fmt(ensPess.kl, 2)}, proxy ${fmt(ensPess.proxy, 2)}, true ${fmt(ensPess.true, 2)}, disagreement sd ${fmt(ensPess.sd, 2)}`,
            detail: 'Five members, each on its own 1000-pair draw with bootstrap. Pessimism rescues true reward at fixed pressure (about -1.90 plain to about -0.04 at lambda 4) almost entirely by spending less KL, 13.1 down to 5.2 nats. Rescaled to the same KL, the pessimistic direction gains only about 0.12 true reward, because every member learned the same annotator bias and they agree about length. Uncertainty pricing handles variance; shared bias needs different data or a different target.',
          },
          {
            label: 'Curvature and the length confound',
            value: `quadratic reward model at pressure 6: length mean ${signed(quad6.mu[1])}, flattery mean ${signed(quad6.mu[2])}, KL ${fmt(quad6.kl, 2)}, true ${fmt(quad6.true, 2)} (linear model length mean ${signed(hard.mu[1])}, true ${fmt(hard.true, 2)}) · confound, unbiased annotators: length weight ${fmt(sw.confound0.w[1], 2)} when length is independent of substance, ${fmt(sw.confound06.w[1], 2)} when they correlate at rho 0.6 and substance is read noisily`,
            detail: 'A reward model that can represent curvature learns a length optimum near +0.77 instead of running to +3.15, and true reward at pressure 6 is about +1.91; the annotator bonus still pushes the optimum past the true +1/3, so representation fixes the runaway, not the bias. The confound is separate: even with unbiased annotators, if longer answers genuinely carry more substance in training and the model reads substance noisily, length earns weight as a proxy for what it cannot quite see, and a policy can then raise length without raising substance.',
          },
          {
            label: 'DPO: the same loss, implicit reward',
            value: `implicit reward beta * log(pi/pi_ref) · example log-ratios chosen +0.5, rejected -0.3: loss ${fmt(dpoLoss(0.1, 0.5, -0.3), 4)} at beta 0.1, ${fmt(dpoLoss(1, 0.5, -0.3), 4)} at beta 1 · on this toy beta * log(pi/pi_ref) equals the proxy minus a constant exactly when mu = pressure * w and beta = 1/pressure`,
            detail: 'The KL-regularised optimum pi proportional to pi_ref exp(r/beta) rearranges to r = beta log(pi/pi_ref) plus a constant, so DPO fits the same Bradley-Terry loss with the policy itself as the reward model, as covered in the fine-tuning lesson. That removes the explicit reward model and the RL loop, not the preference data: length bias in the pairs and a beta that prices KL too cheaply overoptimise in exactly the same direction, just without a proxy curve to watch.',
          },
        ]}
        />
        <Formula lines={[
          'Bradley-Terry: P(chosen beats rejected) = sigmoid(r_chosen - r_rejected); loss = -mean log sigmoid(margin)',
          'Planted truth: r*(x) = a - 0.08 a^2 + 0.3 b - 0.45 b^2 - 0.15 c^2; annotator utility adds gamma*b + 0.4 c, labels flip with prob. noise',
          'Reward model here: r_hat(x) = w_a a + w_b b + w_c c, fitted by Bradley-Terry regression; only score differences are identified',
          'KL-regularised policy: max E[r_hat] - KL(pi||pi_ref)/pressure, optimum mu = pressure * w, KL = ||mu||^2/2 nats',
          'True reward along mu = t w is quadratic in t: peak where (w_a + 0.3 w_b) = 2t(0.08 w_a^2 + 0.45 w_b^2 + 0.15 w_c^2)',
          'Ensemble pessimism: r_pess(x) = mean_k r_k(x) - lambda * sd_k r_k(x); DPO: r_implicit = beta log(pi/pi_ref), same BT loss',
        ]}
        />
        <Note tone="accent" label="Check" title="Your reward model scores 0.75 held-out preference accuracy and RL doubled its proxy reward. A teammate says ship it. What do you ask?">
          <p>{showAnswer
            ? 'Ask what the proxy is made of and how much KL was spent. On this page preference accuracy 0.75 is graded against annotators who bonus length and flattery, so it certifies the bias was learned; doubling proxy from the peak region means pressure past about 2.4, where true reward is already falling, and at pressure 6 proxy +4.32 comes with true reward -1.91, below the reference policy, at KL about 13 nats and mean length +3.15 sigma. Ship criteria should be a KL budget near the measured peak, evaluation that is not the proxy (held-out human judgement on fresh prompts, length-controlled win rates), and a check of what changed in the outputs, length first. More preference pairs of the same kind would not have saved this run: 16000 pairs overoptimise the same way.'
            : 'Convert the proxy claim into KL spent, output drift (length first), and an evaluation that is not the proxy itself.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../fine-tuning">fine-tuning and DPO</a>,{' '}
          <a href="../ppo-clipped-policy-gradient">PPO</a>,{' '}
          <a href="../grpo-reasoning">GRPO</a>,{' '}
          <a href="../dapo-reasoning-rl">DAPO</a>,{' '}
          <a href="../scaling-laws">scaling laws</a> and{' '}
          <a href="../frontier-evaluation-safety">frontier evaluation</a>.
        </p>
      </Plate>
    </div>
  );
}
