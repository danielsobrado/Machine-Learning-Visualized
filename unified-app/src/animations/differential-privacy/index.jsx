import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  COUNT_WITHOUT, amplifiedEpsilon, buildDpLab, gaussianSigma, laplacePdf,
  laplaceScale, laplaceSd, laplaceTv, membershipSuccess, sensitivityMean,
} from './dpModel.js';

const fmt = (v, d = 2) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));
const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;

export default function DifferentialPrivacy() {
  const lab = useMemo(buildDpLab, []);
  const [epsilon, setEpsilon] = useState(1);
  const [queries, setQueries] = useState(10);
  const [clipIndex, setClipIndex] = useState(3);
  const [showAnswer, setShowAnswer] = useState(false);

  const b = laplaceScale(1, epsilon);
  const at = (e) => lab.neighbour.find((row) => row.epsilon === e);
  const acc = lab.accountants;
  const clipRow = lab.dpsgd.clipSweep[clipIndex];
  const perQueryEpsilon = 1 / queries;
  const perQueryRmse = laplaceSd(laplaceScale(1, perQueryEpsilon));

  // Density chart geometry: neighbouring counts 72 vs 73.
  const halfWidth = Math.min(30, Math.max(6, 4 * b));
  const xLo = COUNT_WITHOUT + 0.5 - halfWidth;
  const xHi = COUNT_WITHOUT + 0.5 + halfWidth;
  const peak = laplacePdf(COUNT_WITHOUT, COUNT_WITHOUT, b);
  const px = (x) => 60 + ((x - xLo) / (xHi - xLo)) * 600;
  const py = (y) => 272 - (y / peak) * 220;
  const densityPath = (mu) => Array.from({ length: 161 }, (_, i) => {
    const x = xLo + (i / 160) * (xHi - xLo);
    return `${i === 0 ? 'M' : 'L'}${px(x).toFixed(1)} ${py(laplacePdf(x, mu, b)).toFixed(1)}`;
  }).join(' ');

  const maxMse = Math.max(...lab.dpsgd.clipSweep.map((row) => row.mse));

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Differential privacy: neighbouring datasets, mechanisms, composition and attacks"
        title="One record cannot move the answer much"
        note={`Exact seeded toys with known ground truth, replace-one neighbours (datasets differing in one record) unless a formula is labelled add/remove. The running example is a count: ${COUNT_WITHOUT} other people have a condition, and the target person flips the true count to ${COUNT_WITHOUT + 1}. Estimators and attackers never see the planted bit; attack success and DP-SGD error are the labelled evaluation against it, and every comparison shares seeds, draws and budgets. Disclosed simplifications: the classic Gaussian sigma formula is the textbook sufficient condition for epsilon below 1, not the analytic optimum; the DP-SGD accountant uses a small-sampling-rate approximation and is an illustration of the shape, not a production guarantee -- real deployments use a vetted accountant matched to the exact sampling scheme. Neighbours: federated learning (where DP noise meets client drift), ML security and robustness (membership inference is the attack DP bounds), uncertainty estimation (noise you choose versus noise you suffer).`}
      >
        <Steps items={[
          { title: 'The definition is a bound on what one record can do to the output distribution', body: `A mechanism is epsilon-differentially private if, for any two neighbouring datasets D and D' differing in one record and any set of outputs S, P[M(D) in S] <= e^epsilon P[M(D') in S]. Read it as a limit on evidence: seeing the output can multiply an attacker's odds about any one person by at most e^epsilon, however much auxiliary information they hold. It is a property of the mechanism, not of the dataset, and it is worst-case over neighbours and attackers -- no assumption about what the attacker knows. On the count toy at epsilon=1 the two output distributions (centred ${COUNT_WITHOUT} and ${COUNT_WITHOUT + 1}, Laplace scale b=1) have total variation distance ${fmt(at(1).tv, 3)}: they overlap heavily but are not identical, and an attacker who knows everyone else's status guesses the target's bit with probability ${fmt(at(1).membership, 3)}, against 0.5 for a coin flip and 1.0 for the exact count. At epsilon=0.1 that success falls to ${fmt(at(0.1).membership, 3)} and the distributions are ${fmt(at(0.1).tv, 3)} apart in total variation; at epsilon=4 success is ${fmt(at(4).membership, 3)} and e^epsilon is ${fmt(at(4).maxRatio, 1)}, a bound so loose it barely binds. Epsilon is not a percentage and not a probability of re-identification; it is a log odds-ratio budget, and values above roughly 2-4 deserve suspicion in most deployments. Drag epsilon and watch the two curves separate.`, pass: true },
          { title: 'Sensitivity first: how much can one record move the query?', body: `Noise is calibrated to sensitivity, the largest change one record can cause. A count has sensitivity 1. A mean of values in [0, 100] over n people has sensitivity 100/n: at n=20 that is ${fmt(lab.meanUtility[0].sens)} and epsilon=1 Laplace noise has RMSE ${fmt(lab.meanUtility[0].rmse)} on the mean; at n=200 sensitivity ${fmt(lab.meanUtility[1].sens)}, RMSE ${fmt(lab.meanUtility[1].rmse)}; at n=2000, RMSE ${fmt(lab.meanUtility[2].rmse)}. Privacy is cheap exactly when the group is large, which is why DP suits population statistics and punishes small-cell releases. A sum of unbounded values has infinite sensitivity: one record can move it arbitrarily, so no finite noise scale privatises it. The fix is clipping -- bound each contribution to a stated range first, pay the clipping bias, and only then add noise sized to the clipped sensitivity. Clipping is not a preprocessing detail; it is what makes the query privatizable at all, and the clip bound is a bias-variance dial you will meet again in DP-SGD. The same logic kills the maximum, the median of a small group, and any query whose answer one person can dictate.`, pass: true },
          { title: 'Two mechanisms: Laplace for pure epsilon, Gaussian for (epsilon, delta)', body: `The Laplace mechanism adds noise with scale b = sensitivity / epsilon. Its density ratio between neighbours is at most e^epsilon at every output, exactly, and the bound is tight in the tails -- the unit tests check both. Error is honest arithmetic: sd sqrt(2) b, so a count at epsilon=1 has RMSE ${fmt(at(1).sd)}, at epsilon=0.1 RMSE ${fmt(at(0.1).sd)}. The Gaussian mechanism adds normal noise and buys a small failure probability delta in exchange for better composition behaviour in high dimensions: the classic sufficient condition sigma >= sensitivity sqrt(2 ln(1.25/delta)) / epsilon (epsilon below 1) gives sigma ${fmt(gaussianSigma(1, 0.5, 1e-5))} for a count at epsilon=0.5, delta=1e-5, against Laplace sd ${fmt(at(0.5).sd)} at the same epsilon with delta=0. Delta is not a rounding error: it is the probability mass where the e^epsilon bound may fail outright, so it must be far below 1/n -- delta=1e-5 on a dataset of 100 people licenses total exposure of a record in expectation. Post-processing is free: any function of a DP output, computed without touching the data again, keeps the same guarantee. That one fact is what makes DP composable with downstream analysis.`, pass: true },
          { title: 'Composition: the budget drains, and accountants disagree about the rate', body: `Every query spends budget. Split total epsilon=1 evenly over count queries and the per-query RMSE goes ${fmt(lab.budgetDrain[0].perQueryRmse)} for 1 query, ${fmt(lab.budgetDrain[1].perQueryRmse)} for 10, ${fmt(lab.budgetDrain[2].perQueryRmse)} for 100 -- basic composition, epsilons simply adding, is brutal. But basic composition is loose for many small queries. Take one fixed Gaussian mechanism -- sensitivity 1, sigma ${fmt(acc.sigma, 1)}, k=${acc.k} queries, delta=${acc.delta} -- and account it three ways. Basic composition through the classic per-query conversion (epsilon ${fmt(acc.perQueryEpsilon)} each) totals epsilon ${fmt(acc.basic, 1)}. Advanced composition, which exploits that privacy losses partially cancel like a random walk, gives ${fmt(acc.advanced.epsilon)}. Rényi DP accounting, tracking the exact privacy-loss moments of the Gaussian and converting at the end, gives ${fmt(acc.rdp.epsilon, 3)} at order alpha ${fmt(acc.rdp.alpha, 1)}. Same mechanism, same delta, epsilon spanning ${fmt(acc.rdp.epsilon, 2)} to ${fmt(acc.basic, 0)} depending on the accountant: the mechanism did not change, the proof did. Reporting an epsilon without naming the accountant, delta and neighbour definition is reporting a number without units. Adaptive queries -- choosing the next query from previous answers -- still compose; there is no discount for cleverness, and restarting the budget because a new analyst arrived is accounting fraud.`, pass: true },
          { title: 'Amplification: subsampling and shuffling make the same mechanism more private', body: `Run an epsilon=1 mechanism on a random q-subsample of the data (add/remove neighbours, Poisson sampling) and the effective epsilon becomes ln(1 + q(e^epsilon - 1)): q=0.1 gives ${fmt(lab.amplification[1].epsilon, 3)}, q=0.01 gives ${fmt(lab.amplification[2].epsilon, 3)}, q=0.001 gives ${fmt(lab.amplification[3].epsilon, 4)}. The intuition is deniability: the target was probably not even in the sample. This is the engine inside DP-SGD, where each step touches a small lot of a large dataset, and inside shuffle-model DP, where a shuffler strips ordering before aggregation. The catch is that amplification is a property of the sampling scheme actually used: fixed-size lots without replacement, Poisson sampling and shuffling have different exact accountants, and claiming amplification for a deterministic pass over the data is simply wrong. Amplification also interacts with composition -- it is applied per step inside the accountant, not multiplied on at the end as an afterthought.`, pass: true },
          { title: 'The attacks DP defeats, and the anonymisation that does not', body: `Differencing: ask count(everyone) and count(everyone except the target), subtract, and the target's bit falls out exactly -- success 1.0, no statistics required. Rounding each answer to the nearest 5 still leaks: exact enumeration over base counts gives attacker success ${fmt(lab.attacks.rounded5, 3)}, and rounding to 10 gives ${fmt(lab.attacks.rounded10, 3)}, because the bit matters exactly when the base count sits at a rounding boundary. Naive anonymisation fails differently: drop names from ${lab.attacks.anon.n} seeded records but keep zip area, age band and sex, and ${pct(lab.attacks.anon.uniqueShare)} of records are unique on those quasi-identifiers, ${pct(lab.attacks.anon.smallGroupShare)} sit in groups under 5, and ${pct(lab.attacks.anon.homogeneousShare)} sit in groups where everyone shares the sensitive bit -- attribute disclosure even in a large group, the homogeneity attack k-anonymity does not prevent. Now the same differencing attack against Laplace releases with total budget epsilon=1 split across both queries: success ${fmt(lab.attacks.noisyEps1, 3)} over seeded replications, and at total epsilon=0.2, ${fmt(lab.attacks.noisyEps02, 3)} -- near the 0.5 coin flip, and bounded by the definition for every attacker strategy, not just this one. That worst-case bound, not the failure of one named attack, is the product.`, pass: true },
          { title: 'Local DP: privatise at the source, pay in variance', body: `Central DP trusts a curator with raw data. Local DP trusts nobody: each person randomises their own answer, for example randomised response -- tell the truth with probability p, else flip. The privacy level is epsilon = ln(p/(1-p)): p=0.75 gives epsilon ${fmt(lab.localDp[1].epsilon)}, and the unbiased population estimate from n=1000 responses has sd ${fmt(lab.localDp[1].sdAt1000, 3)}. The same epsilon under central DP, Laplace noise on the proportion, has sd ${fmt(lab.localDp[1].centralSdAt1000, 4)} -- about ${fmt(lab.localDp[1].sdAt1000 / lab.localDp[1].centralSdAt1000, 0)} times smaller, because central noise is added once to the aggregate instead of 1000 times to individuals. At p=0.6 (epsilon ${fmt(lab.localDp[2].epsilon)}) local sd balloons to ${fmt(lab.localDp[2].sdAt1000, 3)}. That variance gap is the price of removing the trusted curator, and shuffle DP exists to claw much of it back. Choose the trust model first; the mechanism follows.`, pass: true },
          { title: 'DP-SGD: clip per example, noise the sum, account every step', body: `DP-SGD privatises training: clip each per-example gradient to norm C (bounding one record's influence on the sum), average over a lot, add Gaussian noise with sd z*C per coordinate on the sum (noise multiplier z), and account composition over steps with subsampling amplification. On the planted toy -- 8-dimensional gradients, lot ${256}, heavy-tailed norms with median ${fmt(lab.dpsgd.clipSweep[0].medianNorm)} -- the clip sweep at z=1 has an interior optimum: MSE against the planted mean gradient is ${fmt(lab.dpsgd.clipSweep[0].mse, 3)} at C=${lab.dpsgd.clipSweep[0].clip} (nearly everything clipped, bias dominates), best ${fmt(lab.dpsgd.bestClip.mse, 3)} at C=${lab.dpsgd.bestClip.clip} with ${pct(lab.dpsgd.bestClip.clippedShare, 0)} of gradients clipped, and ${fmt(lab.dpsgd.clipSweep[lab.dpsgd.clipSweep.length - 1].mse, 3)} at C=${lab.dpsgd.clipSweep[lab.dpsgd.clipSweep.length - 1].clip} where noise variance takes over. Clipping at the median norm is a starting heuristic, not a law; the optimum here sits above it. The simplified accountant (small-q approximation, labelled as such, not a production guarantee) reads epsilon ${fmt(lab.dpsgd.accounting[0].epsilon)} at ${lab.dpsgd.accounting[0].steps} steps, ${fmt(lab.dpsgd.accounting[1].epsilon)} at ${lab.dpsgd.accounting[1].steps}, ${fmt(lab.dpsgd.accounting[2].epsilon)} at ${lab.dpsgd.accounting[2].steps}, at q=${fmt(lab.dpsgd.accounting[0].q, 3)}, z=1, delta=1e-5: epochs are budget, and larger lots buy amplification and lower noise per step at more compute per step. Federated learning is the same clip-and-noise move at client granularity, with drift added.`, pass: true },
        ]}
        />
        <svg viewBox="0 0 720 300" className="w-full" role="img"
          aria-label={`Two Laplace output distributions for neighbouring counts ${COUNT_WITHOUT} and ${COUNT_WITHOUT + 1} at epsilon ${fmt(epsilon)}. As epsilon grows the curves separate and one record becomes easier to detect.`}>
          <path d={densityPath(COUNT_WITHOUT)} fill="none" stroke="#2563eb" strokeWidth="2.5" />
          <path d={densityPath(COUNT_WITHOUT + 1)} fill="none" stroke="#b45309" strokeWidth="2.5" />
          <line x1="60" y1="272" x2="660" y2="272" stroke="#94a3b8" strokeWidth="1" />
          <text x="60" y="22" fontSize="12.5" fill="#334155">
            Noisy count distributions: target out (blue, centre {COUNT_WITHOUT}) vs in (gold, centre {COUNT_WITHOUT + 1}), epsilon={fmt(epsilon)}, b={fmt(b)}
          </text>
          <text x="300" y="292" fontSize="11.5" fill="#64748b">released noisy count</text>
        </svg>

        <ControlBench label="Mechanism bench">
          <Slider label="Epsilon" value={epsilon} min={0.05} max={4} step={0.05}
            onChange={setEpsilon} format={(v) => fmt(v)}
            help="Privacy budget for one count query. Small epsilon: distributions merge, error grows. Large: the bound stops binding." />
          <Slider label="Count queries sharing epsilon=1" value={queries} min={1} max={100} step={1}
            onChange={setQueries} format={(v) => `${v}`}
            help="Basic composition split evenly: each query gets epsilon/queries and its noise grows in proportion." />
          <Slider label="DP-SGD clip norm C" value={clipIndex} min={0} max={lab.dpsgd.clipSweep.length - 1} step={1}
            onChange={setClipIndex} format={() => fmt(clipRow.clip)}
            help="Per-example gradient clip at noise multiplier z=1, lot 256. Too small biases, too large noises." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `One count query at epsilon=${fmt(epsilon)}`,
            value: `Laplace b=${fmt(b)}, RMSE ${fmt(laplaceSd(b))}; neighbouring distributions ${fmt(laplaceTv(1, b), 3)} apart in total variation, odds multiplier at most e^epsilon=${fmt(Math.exp(epsilon))}`,
            detail: `Attacker who knows everyone else guesses the target bit with probability ${fmt(membershipSuccess(epsilon), 3)} (exact), against 0.5 coin flip and 1.0 exact release.`,
          },
          {
            label: `Budget drain: ${queries} queries sharing epsilon=1`,
            value: `Per-query epsilon ${fmt(perQueryEpsilon, 3)}, per-query count RMSE ${fmt(perQueryRmse)} under an even basic-composition split`,
            detail: `Better accountants drain slower: the same ${acc.k}-query Gaussian mechanism reads epsilon ${fmt(acc.basic, 1)} basic, ${fmt(acc.advanced.epsilon)} advanced, ${fmt(acc.rdp.epsilon, 3)} RDP at delta=${acc.delta}.`,
          },
          {
            label: `DP-SGD clip C=${fmt(clipRow.clip)} (z=1, lot 256)`,
            value: `MSE ${fmt(clipRow.mse, 4)} against planted mean gradient; ${pct(clipRow.clippedShare, 0)} of gradients clipped, bias-squared ${fmt(clipRow.biasSq, 4)}, noise variance ${fmt(clipRow.noiseVar, 5)}`,
            detail: `Best clip on this toy is C=${lab.dpsgd.bestClip.clip} (MSE ${fmt(lab.dpsgd.bestClip.mse, 4)}); median gradient norm ${fmt(clipRow.medianNorm)}. Simplified accounting: epsilon ${fmt(lab.dpsgd.accounting[1].epsilon)} at 1000 steps, q=0.01 -- illustration, not a guarantee.`,
          },
        ]}
        />
        <svg viewBox="0 0 720 240" className="w-full" role="img"
          aria-label="DP-SGD mean squared error against clip norm: high at small clips from bias, high at large clips from noise, with an interior minimum.">
          {lab.dpsgd.clipSweep.map((row, i) => {
            const bw = 70;
            const x = 80 + i * 88;
            const h = (row.mse / maxMse) * 150;
            return (
              <g key={row.clip}>
                <rect x={x} y={200 - h} width={bw} height={h}
                  fill={row.clip === lab.dpsgd.bestClip.clip ? '#b45309' : '#2563eb'} opacity="0.8" />
                <text x={x + 8} y={218} fontSize="11.5" fill="#334155">C={row.clip}</text>
                <text x={x + 2} y={192 - h} fontSize="11" fill="#334155">{fmt(row.mse, 3)}</text>
              </g>
            );
          })}
          <line x1="60" y1="200" x2="680" y2="200" stroke="#94a3b8" strokeWidth="1" />
          <text x="60" y="22" fontSize="12.5" fill="#334155">
            DP-SGD MSE vs clip norm (gold: best, C={lab.dpsgd.bestClip.clip}); left is clipping bias, right is noise
          </text>
        </svg>

        <Readouts columns={3} items={[
          {
            label: 'Attacks, measured',
            value: `Differencing success: exact 1.000, rounded to 5: ${fmt(lab.attacks.rounded5, 3)}, rounded to 10: ${fmt(lab.attacks.rounded10, 3)}, Laplace total epsilon=1: ${fmt(lab.attacks.noisyEps1, 3)}, epsilon=0.2: ${fmt(lab.attacks.noisyEps02, 3)}`,
            detail: `Naive anonymisation of ${lab.attacks.anon.n} records: ${pct(lab.attacks.anon.uniqueShare)} unique on quasi-identifiers, ${pct(lab.attacks.anon.homogeneousShare)} in homogeneous groups. Rounding and name-dropping have no worst-case bound; DP does.`,
          },
          {
            label: 'Sensitivity and group size',
            value: lab.meanUtility.map((row) => `mean of [0,100] at n=${row.n}: sensitivity ${fmt(row.sens, 3)}, epsilon=1 RMSE ${fmt(row.rmse, 3)}`).join(' · '),
            detail: `Unbounded sum sensitivity is infinite; clip contributions to [0, 100] first and sensitivity is 100, then divide by n for the mean (sensitivity at n=200 is ${fmt(sensitivityMean(100, 200))}).`,
          },
          {
            label: 'Amplification and local DP',
            value: lab.amplification.map((row) => `q=${row.q}: epsilon ${fmt(row.epsilon, 3)}`).join(' · '),
            detail: `Randomised response p=0.75 (epsilon ${fmt(lab.localDp[1].epsilon)}): local sd ${fmt(lab.localDp[1].sdAt1000, 3)} at n=1000 vs central sd ${fmt(lab.localDp[1].centralSdAt1000, 4)}. Amplification at q=0.01 turns epsilon=1 into ${fmt(amplifiedEpsilon(1, 0.01), 3)}.`,
          },
        ]}
        />
        <Formula lines={[
          `Definition: P[M(D) in S] <= e^epsilon P[M(D') in S] for neighbours D, D'; odds multiplier at most e^epsilon (${fmt(Math.exp(1))} at epsilon=1)`,
          'Sensitivity: count 1; mean of [0, R] values R/n; unbounded sum infinite until contributions are clipped',
          `Laplace: b = sensitivity/epsilon, sd sqrt(2) b; count RMSE ${fmt(at(0.1).sd)} at epsilon=0.1, ${fmt(at(1).sd)} at epsilon=1, ${fmt(at(4).sd, 3)} at epsilon=4`,
          `Gaussian (classic, epsilon<1): sigma >= sensitivity sqrt(2 ln(1.25/delta))/epsilon; sigma ${fmt(gaussianSigma(1, 0.5, 1e-5))} at epsilon=0.5, delta=1e-5`,
          `Composition: basic sums epsilons; advanced ~ sqrt(k) growth; RDP rho(alpha)=alpha sens^2/(2 sigma^2), epsilon=rho+ln(1/delta)/(alpha-1) -- same mechanism: ${fmt(acc.basic, 1)} vs ${fmt(acc.advanced.epsilon)} vs ${fmt(acc.rdp.epsilon, 3)}`,
          `Amplification (Poisson subsampling, add/remove): epsilon' = ln(1 + q(e^epsilon - 1)); q=0.01, epsilon=1 -> ${fmt(amplifiedEpsilon(1, 0.01), 3)}`,
          `Attacks: differencing exact 1.000, rounded-5 ${fmt(lab.attacks.rounded5, 3)}, DP epsilon=1 ${fmt(lab.attacks.noisyEps1, 3)}; membership at epsilon=1 ${fmt(at(1).membership, 3)}`,
          `DP-SGD: clip per-example gradients to C, noise sd zC on the lot sum, account steps x amplification; best C=${lab.dpsgd.bestClip.clip} here, simplified epsilon ${fmt(lab.dpsgd.accounting[1].epsilon)} at 1000 steps (illustration only)`,
        ]}
        />
        <Note tone="accent" label="Check" title="A dashboard releases exact counts rounded to the nearest 10, refreshed daily, and the team calls it anonymous because no names are shown. A second team reports epsilon=8, delta=0.01 from a vetted accountant. What do you conclude?">
          <p>{showAnswer
            ? `Both releases are weaker than they sound. Rounding is not a privacy mechanism: differencing two rounded counts still recovers one person's bit with success ${fmt(lab.attacks.rounded10, 3)} here, daily refreshes compose with no budget at all, and dropping names left ${pct(lab.attacks.anon.uniqueShare)} of records unique on quasi-identifiers and ${pct(lab.attacks.anon.homogeneousShare)} in homogeneous groups in the seeded audit. The DP team at least has a bound, but epsilon=8 allows an odds multiplier of e^8, about ${fmt(Math.exp(8), 0)}, and delta=0.01 means the bound may fail outright with probability mass 0.01 -- on any dataset under a few hundred people that licenses exposing a record. Ask both teams the same questions: neighbour definition, sensitivity and clipping, accountant, delta against 1/n, and total budget over all releases including refreshes.`
            : 'Price each claim: what does rounding do to a differencing attacker, what do daily refreshes do to composition, and what do epsilon=8 and delta=0.01 actually permit?'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../federated-learning">federated learning</a>{' '}
          (clip-and-noise at client granularity, plus drift and Byzantine clients),{' '}
          <a href="../ml-security-robustness-track">ML security and robustness</a>{' '}
          (membership inference and extraction: the attacks a DP bound caps), and{' '}
          <a href="../uncertainty-estimation">uncertainty estimation</a>{' '}
          (distinguishing noise you chose for privacy from uncertainty you suffer).
        </p>
      </Plate>
    </div>
  );
}
