import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  advantageVariants, budgetSweep, difficultySweep, estimatorStats,
  klEstimatorStats, lengthWeights, sequenceRatio, trainPrompts,
} from './grpoModel';

const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const num = (x, d = 3) => x.toFixed(d);

const ESTIMATOR_LABELS = {
  raw: 'Raw REINFORCE (A = r)',
  mean: 'Mean baseline / Dr. GRPO (A = r − r̄)',
  loo: 'Leave-one-out / RLOO',
  grpo: 'GRPO (A = (r − r̄) / std)',
};

export default function GrpoReasoningAnimation() {
  const [p, setP] = useState(0.15);
  const [groupPow, setGroupPow] = useState(3); // G = 8
  const [rewardOffset, setRewardOffset] = useState(0);
  const [drift, setDrift] = useState(0.01);
  const [lengthPow, setLengthPow] = useState(9); // 512 tokens
  const [thetaP, setThetaP] = useState(0.8);

  const groupSize = 2 ** groupPow;
  const stats = useMemo(
    () => estimatorStats({ p, groupSize, rewardOffset }),
    [p, groupSize, rewardOffset],
  );
  const difficulty = useMemo(() => difficultySweep(groupSize), [groupSize]);
  const budget = useMemo(() => budgetSweep({ p, budget: 64 }), [p]);
  const worked = useMemo(() => {
    const successes = Math.min(groupSize - 1, Math.max(1, Math.round(p * groupSize)));
    const rewards = Array.from({ length: groupSize }, (_, i) => (i < successes ? 1 : 0));
    return { successes, variants: advantageVariants(rewards) };
  }, [p, groupSize]);
  const lengths = useMemo(() => lengthWeights({
    lengths: [100, 1000, 100, 1000],
    advantages: [0.5, -0.5, 0.5, -0.5],
  }), []);
  const seq = useMemo(
    () => sequenceRatio({ perTokenLogRatio: drift, length: 2 ** lengthPow }),
    [drift, lengthPow],
  );
  const kl = useMemo(() => klEstimatorStats({ p: thetaP, q: 0.5 }), [thetaP]);
  const training = useMemo(() => trainPrompts({ groupSize }), [groupSize]);

  return (
    <div className="space-y-6">
      <Plate
        label="Estimator anatomy"
        title="The group mean is a baseline; dividing by its std is a reweighting"
        note="Exact Bernoulli toy: one prompt succeeds with probability p, a group of G answers is scored 1 or 0, and each rule turns the same group into a gradient estimate for the logit. The true gradient is p(1−p). Every mean, bias and standard deviation below is enumerated over all group outcomes k = 0..G — no simulation error. GRPO (Shao et al., DeepSeekMath) standardizes inside the group; RLOO leaves each answer out of its own baseline; Dr. GRPO (Liu et al. 2025) deletes the std division and the per-response length division. This page owns those estimator choices; the verifier, DAPO's batch fixes and PPO clipping live in the sibling lessons."
      >
        <Formula lines={[
          'mean: A_i = r_i − r̄        loo: A_i = r_i − mean(r_j, j≠i) = G/(G−1) · (r_i − r̄)',
          'grpo: A_i = (r_i − r̄) / std(r), 0 if std = 0        true gradient = p(1−p)',
        'zero-signal group probability = p^G + (1−p)^G',
        ]} />
        <ControlBench label="Prompt and group">
          <Slider label="Success probability p" value={p} min={0.02} max={0.98} step={0.01} onChange={setP} format={(v) => pct(v, 0)} help="prompt difficulty under the current policy" />
          <Slider label="Group size G" value={groupPow} min={1} max={6} step={1} onChange={setGroupPow} format={() => `${groupSize}`} />
          <Slider label="Reward offset" value={rewardOffset} min={-2} max={5} step={0.5} onChange={setRewardOffset} format={(v) => `+${v}`} help="added to every reward; centred rules should not care" />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4">Estimator</th><th className="py-1 pr-4">Expected gradient</th>
                <th className="py-1 pr-4">× true gradient</th><th className="py-1 pr-4">Sd</th>
                <th className="py-1">Mean / sd</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(stats.estimators).map(([id, row]) => (
                <tr key={id}>
                  <td className="py-1 pr-4">{ESTIMATOR_LABELS[id]}</td>
                  <td className="py-1 pr-4">{num(row.mean, 4)}</td>
                  <td className="py-1 pr-4">{num(row.ratioToTruth, 3)}×</td>
                  <td className="py-1 pr-4">{num(row.sd, 4)}</td>
                  <td className="py-1">{num(row.snr, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Readouts items={[
          { label: 'True gradient p(1−p)', value: num(stats.truth, 4), detail: 'what an unbiased estimator averages to' },
          { label: 'Zero-signal groups', value: pct(stats.zeroSignalProb), detail: 'all correct or all wrong: every centred advantage is exactly 0' },
          { label: 'Worked group', value: `${worked.successes} of ${groupSize} correct`, detail: `GRPO advantage +${num(worked.variants.grpo.advantages[0], 2)} / ${num(worked.variants.grpo.advantages[groupSize - 1], 2)}, LOO +${num(worked.variants.loo.advantages[0], 2)} / ${num(worked.variants.loo.advantages[groupSize - 1], 2)}` },
        ]} />
        <Note label="Reading the table">
          Leave-one-out is exactly unbiased at every p and G: its baseline
          never sees the answer it grades. The plain group mean is the same
          estimator shrunk by (G−1)/G — same direction, smaller step, which
          a learning-rate change absorbs. GRPO's std division is different
          in kind: the multiplier on the true gradient depends on p, so it
          reweights prompts against each other, and no single learning rate
          undoes that. Its mean/sd can still look better — a biased,
          larger step is not automatically a worse optimizer, it is just
          not estimating the gradient it names. Move the reward offset:
          raw REINFORCE's variance moves, every centred rule is unchanged,
          because a constant added to all rewards carries no information.
        </Note>
      </Plate>

      <Plate
        label="Difficulty bias"
        title="Std division pays the extremes more"
        note="Same enumeration, swept over difficulty at the current group size. With binary rewards the group std is sqrt(r̄(1−r̄)), smallest when a group is nearly unanimous, so dividing by it multiplies lopsided prompts by the largest factor. Zero-variance groups pay nothing at all, which tempers the effect at small G; as G grows the multiplier tends to 1/sqrt(p(1−p))."
      >
        {difficulty.map((row) => (
          <BarTrack
            key={row.p}
            label={`p = ${row.p} — GRPO expected gradient × truth (zero-signal ${pct(row.zeroSignalProb, 0)})`}
            value={`${num(row.estimators.grpo.ratioToTruth, 2)}×`}
            width={(row.estimators.grpo.ratioToTruth / 4) * 100}
            tone={row.p <= 0.1 || row.p >= 0.9 ? 'warning' : 'accent'}
          />
        ))}
        <Note label="Why it matters">
          Batch-level advantage normalization in PPO divides every prompt by
          one shared number, a pure rescale. Per-group std gives each prompt
          its own divisor, so near-solved and near-hopeless prompts claim a
          larger share of the update than their true gradient warrants —
          Dr. GRPO's question-level difficulty bias. Whether that share is
          wasted depends on the curriculum: extra weight on hard prompts
          can help, extra weight on already-solved ones mostly sharpens
          what is known. The estimator does not distinguish the two; the
          multiplier is symmetric in p and 1−p.
        </Note>
      </Plate>

      <Plate
        label="Group size at fixed budget"
        title="Bigger groups buy contrast with prompts"
        note="Sixty-four rollouts at the current difficulty, split as many small groups or few large ones. Larger G cuts the zero-signal share per group but leaves fewer prompts per step, and under GRPO it also raises the difficulty multiplier, because unanimous groups stop diluting it."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4">G</th><th className="py-1 pr-4">Prompts</th>
                <th className="py-1 pr-4">Zero-signal / group</th><th className="py-1 pr-4">Useful groups</th>
                <th className="py-1 pr-4">LOO sd of average</th><th className="py-1">GRPO × truth</th>
              </tr>
            </thead>
            <tbody>
              {budget.map((row) => (
                <tr key={row.groupSize}>
                  <td className="py-1 pr-4">{row.groupSize}</td>
                  <td className="py-1 pr-4">{row.prompts}</td>
                  <td className="py-1 pr-4">{pct(row.zeroSignalProb)}</td>
                  <td className="py-1 pr-4">{num(row.usefulGroups, 1)}</td>
                  <td className="py-1 pr-4">{num(row.looSdOfAverage, 4)}</td>
                  <td className="py-1">{num(row.grpoRatioToTruth, 2)}×</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="The G = 2 corner">
          At G = 2, GRPO and leave-one-out are the same estimator: advantages
          are exactly ±1 either way, unbiased, and the difficulty multiplier
          is 1. The bias is not in grouping; it enters with the std division
          as groups grow. Note also what the budget table does not reward:
          useful-group count falls as G rises at fixed budget, so dynamic
          sampling (DAPO) is buying back prompts, not creating signal.
        </Note>
      </Plate>

      <Plate
        label="Length and token aggregation"
        title="Dividing by response length dilutes long wrong answers"
        note="Four planted responses: short correct, long wrong, short correct, long wrong, advantages ±0.5. GRPO averages tokens inside each response (divide by |o_i|), DAPO averages over batch tokens, Dr. GRPO divides by a fixed generation budget. Per-token weights below are ×10⁴."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4">Response</th><th className="py-1 pr-4">Sequence mean / token</th>
                <th className="py-1 pr-4">Token mean / token</th><th className="py-1">Constant budget / token</th>
              </tr>
            </thead>
            <tbody>
              {lengths.map((row, i) => (
                <tr key={i}>
                  <td className="py-1 pr-4">{row.length} tokens, A = {row.advantage > 0 ? '+0.5' : '−0.5'}</td>
                  <td className="py-1 pr-4">{num(row.sequenceMean.perToken * 1e4, 2)}</td>
                  <td className="py-1 pr-4">{num(row.tokenMean.perToken * 1e4, 2)}</td>
                  <td className="py-1">{num(row.constantBudget.perToken * 1e4, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ControlBench label="Sequence ratio">
          <Slider label="Per-token log-ratio drift" value={drift} min={-0.05} max={0.05} step={0.005} onChange={setDrift} format={(v) => num(v, 3)} help="steady drift of log πθ/πold per token" />
          <Slider label="Response length" value={lengthPow} min={4} max={13} step={1} onChange={setLengthPow} format={() => `${2 ** lengthPow} tokens`} />
        </ControlBench>
        <Readouts items={[
          { label: 'Token ratio', value: num(seq.tokenRatio, 3), detail: seq.tokenInBand ? 'inside the ±0.2 clip band' : 'outside the clip band' },
          { label: 'Sequence ratio', value: seq.sequenceRatio > 100 ? seq.sequenceRatio.toExponential(1) : num(seq.sequenceRatio, 2), detail: seq.sequenceInBand ? 'still inside the band' : 'outside: a sequence-level clip would switch this response off' },
          { label: 'Longest in-band sequence', value: Number.isFinite(seq.maxLengthInBand) ? `${seq.maxLengthInBand} tokens` : 'unbounded', detail: 'at this per-token drift' },
        ]} />
        <Note label="Two length effects, opposite signs">
          Sequence-mean aggregation gives every response the same total
          weight, so each token of a long wrong answer is penalized less —
          length grows where reward does not ask for it, Dr. GRPO's
          response-level bias. Token-mean and constant-budget aggregation
          equalize the per-token weight and let long responses carry more
          total weight instead. Separately, ratios multiply: token-level
          ratios stay near 1 while a whole-sequence ratio leaves any clip
          band after a few dozen tokens of steady drift, which is why
          GRPO-family losses clip per token and share one advantage across
          all of them — credit assignment inside the response is still
          uniform, whatever the aggregation.
        </Note>
      </Plate>

      <Plate
        label="KL estimators"
        title="k3 is unbiased and never negative; k1 is unbiased and often is"
        note="One sampled token, policy p against reference q = 0.5, r = q(x)/p(x) with x drawn from p. Enumerated exactly over the two outcomes. GRPO puts β·KL in the loss with the k3 estimator; some recipes drop the term entirely when the reward is a rule-based verifier."
      >
        <ControlBench label="Policy drift">
          <Slider label="Policy probability p" value={thetaP} min={0.05} max={0.95} step={0.01} onChange={setThetaP} format={(v) => pct(v, 0)} help="reference stays at 0.5" />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4">Estimator</th><th className="py-1 pr-4">Mean</th>
                <th className="py-1 pr-4">Bias vs true KL {num(kl.trueKl, 4)}</th>
                <th className="py-1 pr-4">Sd</th><th className="py-1">Negative share</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(kl.estimators).map(([id, row]) => (
                <tr key={id}>
                  <td className="py-1 pr-4">{id}{id === 'k1' ? ' = −log r' : id === 'k2' ? ' = (log r)²/2' : ' = r − log r − 1'}</td>
                  <td className="py-1 pr-4">{num(row.mean, 4)}</td>
                  <td className="py-1 pr-4">{num(row.bias, 4)}</td>
                  <td className="py-1 pr-4">{num(row.sd, 4)}</td>
                  <td className="py-1">{pct(row.negativeShare, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="Choosing">
          k1 and k3 both average to the true KL; k2 is a biased quadratic
          approximation that understates it as drift grows. k3's
          non-negativity makes it safe to log and to penalize, but its
          variance explodes when the policy concentrates where the
          reference does not — push p toward 0.95 and watch its sd pass
          k1's. An unbiased value also does not make an unbiased gradient
          once the estimator is differentiated or detached carelessly;
          implementations differ, and the choice belongs in the recipe,
          not in a footnote.
        </Note>
      </Plate>

      <Plate
        label="Seeded paired training"
        title="Half the learning rate erases most of GRPO's lead"
        note={`Twenty-four planted prompts, starting success ${pct(training.startMeanP, 0)} on average, ${training.steps} steps of G = ${groupSize} with identical uniform draws for every rule; on-policy update, no clip or KL, so only the estimator differs. One seeded draw — the exact tables above are the evidence, this is the behaviour.`}
      >
        {[
          ['grpo', 'GRPO, full learning rate'],
          ['grpoHalf', 'GRPO, half learning rate'],
          ['loo', 'Leave-one-out'],
          ['mean', 'Mean baseline (Dr. GRPO advantage)'],
        ].map(([id, label]) => (
          <BarTrack
            key={id}
            label={`${label} — final success (hard prompts ${pct(training.runs[id].hard.start, 0)} → ${pct(training.runs[id].hard.final, 0)}, zero-signal groups ${pct(training.runs[id].zeroGroupShare, 0)})`}
            value={pct(training.runs[id].finalMeanP, 0)}
            width={training.runs[id].finalMeanP * 100}
            tone={id === 'grpo' ? 'warning' : 'accent'}
          />
        ))}
        <NoteRow>
          <Note label="Check question">
            A group of 8 has one correct answer. A teammate says the correct
            answer's GRPO advantage of about +2.65 proves the prompt is
            being learned from 2.65 times as strongly as a balanced prompt.
            What is wrong? The advantage is large because the std is small;
            the expected gradient multiplier over all group outcomes at that
            difficulty is the ratio in the first table, and 43% of groups at
            p = 0.1 teach nothing at all. One group's advantage is not an
            expectation, and the std division reweights prompts rather than
            measuring how much was learned.
          </Note>
          <Note label="Cluster">
            <a className="font-bold underline" href="/animation/reasoning-rlvr-grpo">RLVR and the verifier</a> ·{' '}
            <a className="font-bold underline" href="/animation/dapo-reasoning-rl">DAPO</a> ·{' '}
            <a className="font-bold underline" href="/animation/policy-gradients">Policy gradients</a> ·{' '}
            <a className="font-bold underline" href="/animation/ppo-clipped-policy-gradient">PPO clipping</a>
          </Note>
        </NoteRow>
      </Plate>

      <AssessmentPanel lessonId="grpo-reasoning" title="GRPO estimator check" />
    </div>
  );
}
