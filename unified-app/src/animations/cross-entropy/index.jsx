import React, { useMemo, useState } from 'react';
import { AlertTriangle, Binary, Gauge, Sigma } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  CROSS_ENTROPY_BATCH_EXAMPLES,
  CROSS_ENTROPY_DEFAULTS,
  CROSS_ENTROPY_SCENARIOS,
} from './crossEntropyConfig';
import { buildBatchReductionLab, buildCrossEntropyLab, buildOptimumLab } from './crossEntropyModel';

const CLASS_NAMES = ['cat', 'dog', 'fox'];

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

function scenarioLab(id) {
  return buildCrossEntropyLab({
    scenario: CROSS_ENTROPY_SCENARIOS.find((item) => item.id === id),
    logitScale: 1,
    labelSmoothing: 0,
  });
}

export default function CrossEntropyAnimation() {
  const [scenarioId, setScenarioId] = useState(CROSS_ENTROPY_DEFAULTS.scenarioId);
  const [logitScale, setLogitScale] = useState(CROSS_ENTROPY_DEFAULTS.logitScale);
  const [labelSmoothing, setLabelSmoothing] = useState(CROSS_ENTROPY_DEFAULTS.labelSmoothing);
  const scenario = CROSS_ENTROPY_SCENARIOS.find((item) => item.id === scenarioId);
  const lab = useMemo(() => buildCrossEntropyLab({ scenario, logitScale, labelSmoothing }), [scenario, logitScale, labelSmoothing]);
  const batchLab = useMemo(() => buildBatchReductionLab(CROSS_ENTROPY_BATCH_EXAMPLES), []);
  const [flipRate, setFlipRate] = useState(0.2);
  const [positiveWeight, setPositiveWeight] = useState(10);
  const [focalGamma, setFocalGamma] = useState(2);
  const optimum = useMemo(
    () => buildOptimumLab({ flipRate, positiveWeight, focalGamma }),
    [flipRate, positiveWeight, focalGamma],
  );

  const correctCautious = scenarioLab('correct-cautious');
  const correctConfident = scenarioLab('correct-confident');
  const wrongCautious = scenarioLab('wrong-cautious');
  const wrongOverconfident = scenarioLab('wrong-overconfident');

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-violet-700">Classification objective</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Cross-Entropy: probability assigned to the truth</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Accuracy only asks which class wins. Cross-entropy asks how much probability the model assigned to the target distribution.
          For a one-hot target, the loss collapses to <strong>-ln p(true class)</strong>.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="grid gap-2 md:grid-cols-5">
          {CROSS_ENTROPY_SCENARIOS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setScenarioId(item.id)}
              className={`rounded-lg border p-3 text-left ${scenarioId === item.id ? 'border-violet-500 bg-violet-50' : 'border-slate-200'}`}
            >
              <strong className="block text-sm text-slate-950">{item.label}</strong>
              <span className="mt-1 block text-xs leading-5 text-slate-600">{item.detail}</span>
            </button>
          ))}
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Logit scale: {logitScale.toFixed(2)}×
            <input type="range" min="0.25" max="3" step="0.05" value={logitScale} onChange={(event) => setLogitScale(Number(event.target.value))} />
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Label smoothing: {(labelSmoothing * 100).toFixed(0)}%
            <input type="range" min="0" max="0.3" step="0.01" value={labelSmoothing} onChange={(event) => setLabelSmoothing(Number(event.target.value))} />
          </label>
        </div>
      </section>

      <div className="grid gap-3 md:grid-cols-5">
        <Stat label="Cross-entropy" value={lab.loss.toFixed(4)} detail="nats" />
        <Stat label="True-class p" value={`${(lab.trueClassProbability * 100).toFixed(2)}%`} detail={CLASS_NAMES[scenario.targetIndex]} />
        <Stat label="Argmax" value={CLASS_NAMES[lab.predictedIndex]} detail={lab.correct ? 'correct prediction' : 'wrong prediction'} />
        <Stat label="Target entropy" value={lab.targetEntropy.toFixed(4)} detail="target uncertainty" />
        <Stat label="KL mismatch" value={lab.klDivergence.toFixed(4)} detail="extra loss from Q ≠ P" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Gauge size={16} /> Target vs prediction</h3>
          <div className="mt-4 space-y-4">
            {lab.prediction.map((probability, index) => (
              <div key={CLASS_NAMES[index]}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <strong className="text-slate-900">{CLASS_NAMES[index]}</strong>
                  <span className="font-mono text-xs text-slate-600">logit {lab.logits[index].toFixed(2)}</span>
                </div>
                <div className="grid grid-cols-[1fr_70px] gap-2 items-center">
                  <div className="relative h-6 overflow-hidden rounded bg-slate-100">
                    <div className="absolute inset-y-0 left-0 bg-violet-500" style={{ width: `${probability * 100}%` }} />
                    <div className="absolute inset-y-0 left-0 border-r-4 border-emerald-600" style={{ width: `${lab.target[index] * 100}%` }} />
                  </div>
                  <span className="text-right text-sm font-black text-slate-700">{(probability * 100).toFixed(1)}%</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">target {(lab.target[index] * 100).toFixed(1)}% · gradient dL/dz = {lab.gradient[index].toFixed(4)}</p>
              </div>
            ))}
          </div>
          <div className="mt-5 rounded-lg border border-violet-200 bg-violet-50 p-4 font-mono text-sm text-violet-950">
            H(P,Q) = H(P) + KL(P || Q) = {lab.targetEntropy.toFixed(4)} + {lab.klDivergence.toFixed(4)} = {lab.loss.toFixed(4)}
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Sigma size={16} /> Why logits are the stable path</h3>
          <p className="mt-4 text-sm leading-6 text-slate-700">
            Raw <span className="font-mono">exp(z)</span> can overflow before probabilities are even formed. Stable softmax/log-softmax subtracts the maximum logit, and fused cross-entropy can stay in log space entirely.
          </p>
          <div className="mt-4 rounded-lg bg-slate-950 p-4 font-mono text-sm text-slate-100">
            log softmax(zᵢ) = zᵢ - logΣ exp(zⱼ)
          </div>
          <div className={`mt-4 rounded-lg border p-4 text-sm leading-6 ${lab.naiveSoftmaxFinite ? 'border-emerald-200 bg-emerald-50 text-emerald-950' : 'border-rose-200 bg-rose-50 text-rose-950'}`}>
            Raw exponentiation path: <strong>{lab.naiveSoftmaxFinite ? 'finite for these logits' : 'overflow / NaN'}</strong>. Stable logit-space cross-entropy remains {lab.loss.toFixed(4)}.
          </div>
          <div className="mt-4 rounded-lg border border-cyan-200 bg-cyan-50 p-4 text-sm leading-6 text-cyan-950">
            The stable probability-space and stable logit-space losses agree when probabilities remain representable: difference {Number.isFinite(lab.probabilityLoss) ? Math.abs(lab.loss - lab.probabilityLoss).toExponential(2) : '∞ after probability underflow'}.
          </div>
          <div className="mt-4 rounded-lg border border-cyan-200 bg-cyan-50 p-4 text-sm leading-6 text-cyan-950">
            For softmax + cross-entropy, the gradient is <span className="font-mono">prediction - target</span>. Its components sum to {lab.gradientSum.toExponential(1)}.
          </div>
        </section>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Sigma size={16} /> Batch reduction changes optimization scale</h3>
        <p className="mt-3 max-w-4xl text-sm leading-6 text-slate-700">
          The per-example losses are identical in both batches below. The only change is duplicating every example once. A <strong>sum</strong> reduction doubles the objective and the gradient of a shared logit-scale parameter; a <strong>mean</strong> reduction leaves both unchanged.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {batchLab.perExampleLosses.map((loss, index) => (
            <Stat key={CROSS_ENTROPY_BATCH_EXAMPLES[index].id} label={`Example ${index + 1}`} value={loss.toFixed(4)} detail={`target class ${CROSS_ENTROPY_BATCH_EXAMPLES[index].targetIndex}`} />
          ))}
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <Stat label="Sum loss" value={batchLab.sumLoss.toFixed(4)} detail={`duplicate batch → ${batchLab.duplicatedSumLoss.toFixed(4)} (${batchLab.sumLossRatio.toFixed(1)}×)`} />
          <Stat label="Mean loss" value={batchLab.meanLoss.toFixed(4)} detail={`duplicate batch → ${batchLab.duplicatedMeanLoss.toFixed(4)} (${batchLab.meanLossRatio.toFixed(1)}×)`} />
          <Stat label="Sum gradient" value={batchLab.sumGradient.toFixed(4)} detail={`shared scale gradient → ${batchLab.duplicatedSumGradient.toFixed(4)}`} />
          <Stat label="Mean gradient" value={batchLab.meanGradient.toFixed(4)} detail={`shared scale gradient → ${batchLab.duplicatedMeanGradient.toFixed(4)}`} />
        </div>
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          Reduction is part of the optimization contract. Changing batch size while using <span className="font-mono">sum</span> changes effective gradient scale; <span className="font-mono">mean</span> normalizes by total sample weight in this lesson's weighted form.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Binary size={16} /> Accuracy can hide probability quality</h3>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          {[
            ['Correct, cautious', correctCautious],
            ['Correct, confident', correctConfident],
            ['Wrong, cautious', wrongCautious],
            ['Wrong, overconfident', wrongOverconfident],
          ].map(([label, item]) => (
            <div key={label} className={`rounded-lg border p-4 ${item.correct ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
              <strong className="text-sm text-slate-950">{label}</strong>
              <p className="mt-2 text-2xl font-black text-slate-950">{item.loss.toFixed(3)}</p>
              <p className="text-xs text-slate-600">loss · accuracy {item.correct ? '1' : '0'}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-700">
          The first two examples have identical accuracy, but cross-entropy prefers the model that assigns more probability to the truth.
          When the model is wrong, extreme confidence is punished much more heavily.
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-violet-200 bg-violet-50 p-4 text-sm leading-6 text-violet-950">
          <strong className="block text-xs uppercase tracking-wide text-violet-700">One-hot shortcut</strong>
          With no label smoothing, only the true-class probability contributes directly: L = -ln p(y).
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          <strong className="block text-xs uppercase tracking-wide text-amber-700">Zero probability</strong>
          Assigning exactly zero probability to an event with positive target mass gives infinite probability-space cross-entropy.
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-950">
          <strong className="block text-xs uppercase tracking-wide text-emerald-700">Label smoothing</strong>
          Smoothing changes the target from a point mass to a distribution, so loss no longer depends on only one class.
        </div>
      </section>

      {scenarioId === 'extreme-logits' && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          <AlertTriangle className="mr-2 inline" size={16} /> The raw exp(1000) path overflows, but stable log-sum-exp keeps the cross-entropy finite.
        </div>
      )}

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600"><Gauge size={16} /> What the optimum actually is</h3>
        <p className="mt-3 max-w-4xl text-sm leading-6 text-slate-700">
          Cross-entropy is a <strong>proper scoring rule</strong>: expected loss is minimised by reporting the distribution the labels are
          actually drawn from, and any other report pays exactly KL(truth ‖ report) extra. That is also the trap — change the label
          distribution or the loss, and the optimum moves away from the clean truth.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {optimum.reports.map((row) => (
            <Stat
              key={row.label}
              label={row.label}
              value={row.expectedLoss.toFixed(3)}
              detail={`expected nats · excess over H(truth) ${row.excess.toFixed(3)}`}
            />
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Truth is [0.7, 0.2, 0.1], H = {optimum.truthEntropy.toFixed(3)}. Sharpening it to 0.91 on the top class feels more decisive
          and costs {(optimum.reports[1].expectedLoss - optimum.reports[0].expectedLoss).toFixed(3)} nats in expectation. Honesty is the optimum — for this loss, against these labels.
        </p>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Label flip rate: {(flipRate * 100).toFixed(0)}%
            <input type="range" min="0" max="0.5" step="0.01" value={flipRate} onChange={(event) => setFlipRate(Number(event.target.value))} />
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Positive class weight: {positiveWeight}×
            <input type="range" min="1" max="99" step="1" value={positiveWeight} onChange={(event) => setPositiveWeight(Number(event.target.value))} />
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Focal γ: {focalGamma.toFixed(1)}
            <input type="range" min="0" max="5" step="0.5" value={focalGamma} onChange={(event) => setFocalGamma(Number(event.target.value))} />
          </label>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
            <strong className="block text-xs uppercase tracking-wide text-amber-700">Label noise moves the target</strong>
            Clean P(y=1) = 0.90, but with {(flipRate * 100).toFixed(0)}% of labels flipped the loss-minimising report is{' '}
            <strong>{optimum.labelNoise.optimum.toFixed(3)}</strong>. Reporting the clean truth scores{' '}
            {optimum.labelNoise.lossAtTruth.toFixed(3)} against the noisy labels; reporting the noisy optimum scores{' '}
            {optimum.labelNoise.lossAtOptimum.toFixed(3)}. The model is not miscalibrated by accident — it is calibrated to the labels it was given.
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
            <strong className="block text-xs uppercase tracking-wide text-amber-700">Class weights move it too</strong>
            At 1% prevalence with positive weight {positiveWeight}×, the optimum report is{' '}
            <strong>{(optimum.classWeight.optimum * 100).toFixed(1)}%</strong>, not 1%: q* ∝ w·p. Thresholding that report at 0.5 is
            really thresholding the true probability at {(optimum.classWeight.impliedThreshold * 100).toFixed(1)}%. Weighted training
            buys recall with calibration — recalibrate before quoting probabilities.
          </div>
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-950">
            <strong className="block text-xs uppercase tracking-wide text-rose-700">Focal loss is not proper</strong>
            Focal loss (1−p<sub>true</sub>)<sup>γ</sup>·CE down-weights easy examples: at γ = {focalGamma.toFixed(1)} an easy p = 0.9 example
            contributes {optimum.focal.easyLoss.toFixed(4)} instead of {optimum.focal.easyCrossEntropy.toFixed(3)}. But its optimum for a
            true probability of 0.90 is reporting <strong>{optimum.focal.optimum.toFixed(3)}</strong> — deliberately under-confident.
            At γ = 0 it is cross-entropy again and the optimum returns to 0.90.
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-4 text-sm leading-6 text-cyan-950">
            <strong className="block text-xs uppercase tracking-wide text-cyan-700">Perplexity is exp(loss)</strong>
            Mean loss {optimum.perplexityRows.map((row) => row.loss.toFixed(2)).join(' / ')} nats is perplexity{' '}
            {optimum.perplexityRows.map((row) => row.perplexity.toFixed(1)).join(' / ')} — the effective number of equally likely choices
            per token. Uniform over K classes gives loss ln K and perplexity exactly K, which is the baseline any loss value needs.
          </div>
          <div className="rounded-lg border border-cyan-200 bg-cyan-50 p-4 text-sm leading-6 text-cyan-950">
            <strong className="block text-xs uppercase tracking-wide text-cyan-700">Token-mean ≠ sequence-mean</strong>
            One 2-token sequence at mean loss 0.10 and one 10-token sequence at 1.00: averaging over tokens gives{' '}
            <strong>{optimum.reduction.tokenMean.toFixed(2)}</strong>, averaging over sequences gives{' '}
            <strong>{optimum.reduction.sequenceMean.toFixed(2)}</strong>. Same losses, different objective — long sequences dominate a
            token-mean. Ignored positions and padding change the denominator too, so the reduction is part of the reported number.
          </div>
        </div>

        <p className="mt-4 rounded-lg border border-violet-200 bg-violet-50 p-4 text-sm leading-6 text-violet-950">
          <strong>Check:</strong> a model trained with 20% flipped labels reports 0.74 where the clean rate is 0.90. Is it under-confident?
          No — 0.74 is the exact optimum against the labels it saw. Fix the labels, smooth them, or recalibrate; more training on the
          same labels only reaches 0.74 more precisely.
        </p>
      </section>

      <AssessmentPanel lessonId="cross-entropy" title="Cross-Entropy check" />
    </div>
  );
}
