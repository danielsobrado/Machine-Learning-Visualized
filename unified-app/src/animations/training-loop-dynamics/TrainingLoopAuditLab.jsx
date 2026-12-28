import React, { useMemo } from 'react';
import {
  clipGlobalNorm,
  clipPerCoordinate,
  criticalBatchSize,
  emaEffectiveWindow,
  emaHalfLife,
  emaInitialWeight,
  epochAccounting,
  expectedBestCheckpointBias,
  gradientNoiseStd,
  olsExpectedErrors,
  orderExcursion,
  recoverySteps,
  scheduleArea,
  scheduleLearningRate,
  spikeDisplacement,
} from './trainingLoopAuditModel.js';

const fmt = (value, digits = 3) => Number(value.toFixed(digits)).toString();

function Card({ title, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
      <strong className="block text-xs uppercase tracking-wide text-emerald-700">{title}</strong>
      {children}
    </div>
  );
}

export default function TrainingLoopAuditLab() {
  const data = useMemo(() => {
    const schedule = { totalSteps: 10000, warmupSteps: 500, peak: 0.003, floorRatio: 0.1 };
    const sorted = [...Array(50).fill(1), ...Array(50).fill(-1)];
    const shuffled = Array.from({ length: 100 }, (_, i) => (i % 2 === 0 ? 1 : -1));
    return {
      schedule,
      midpoint: scheduleLearningRate({ ...schedule, step: 5250 }),
      areaRatio: scheduleArea(schedule) / schedule.totalSteps,
      epoch: epochAccounting({ examples: 50000, batchSize: 128, accumulation: 4 }),
      dropped: epochAccounting({ examples: 50000, batchSize: 128, dropLast: true }),
      noise64: gradientNoiseStd(2, 64),
      noise256: gradientNoiseStd(2, 256),
      critical: criticalBatchSize(40, 0.5),
      globalClip: clipGlobalNorm([3, 4], 1),
      coordinateClip: clipPerCoordinate([3, 4], 1),
      halfLife: emaHalfLife(0.999),
      window: emaEffectiveWindow(0.999),
      initWeight: emaInitialWeight(0.999, 100),
      spikeRaw: spikeDisplacement({ learningRate: 0.01, spikeGradient: 500 }),
      spikeClipped: spikeDisplacement({ learningRate: 0.01, spikeGradient: 500, clipNorm: 1 }),
      recovery: recoverySteps({ learningRate: 0.2, curvature: 1.4 }),
      sortedRun: orderExcursion({ gradients: sorted, learningRate: 0.1 }),
      shuffledRun: orderExcursion({ gradients: shuffled, learningRate: 0.1 }),
      olsSmall: olsExpectedErrors({ examples: 100, parameters: 10 }),
      olsLarge: olsExpectedErrors({ examples: 100, parameters: 90 }),
      bias10: expectedBestCheckpointBias({ checkpoints: 10, sigma: 0.01 }),
      bias100: expectedBestCheckpointBias({ checkpoints: 100, sigma: 0.01 }),
    };
  }, []);

  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wide text-emerald-700">Audit plate</p>
      <h2 className="mt-1 text-xl font-black text-slate-950">Steps, not epochs: the loop&rsquo;s clocks and biases, priced</h2>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        Every number below is computed from the stated formula, not read off a curve. Conventions: warmup is linear,
        cosine decays to 10% of peak, EMA decay multiplies the old average, and checkpoint scores carry Gaussian
        evaluation noise.
      </p>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Warmup + cosine: area, not peak">
          Peak {fmt(data.schedule.peak, 4)} at step 500, {fmt(data.midpoint, 5)} halfway through the decay,
          {' '}{fmt(data.schedule.peak * 0.1, 5)} at the end. The schedule&rsquo;s area is only
          {' '}<strong>{fmt(data.areaRatio * 100, 1)}% of peak × steps</strong> — quoting the peak overstates the
          total step budget almost twofold. Stretching total steps without re-deriving warmup changes the whole shape.
        </Card>
        <Card title="Epochs are not steps">
          50,000 examples, batch 128, accumulation 4: {data.epoch.microBatches} micro-batches but only
          {' '}<strong>{data.epoch.optimizerSteps} optimizer steps</strong> per epoch, effective batch
          {' '}{data.epoch.effectiveBatch}, last micro-batch {data.epoch.lastMicroBatchSize} examples.
          drop_last instead sees {data.dropped.microBatches} batches and silently drops {data.dropped.examplesDropped} examples every epoch — the same tail, never trained on.
        </Card>
        <Card title="Batch size buys noise reduction at sqrt rate">
          Per-example gradient noise σ=2 gives batch noise {fmt(data.noise64)} at B=64 and {fmt(data.noise256)} at
          B=256: four times the batch, half the noise. With trace covariance 40 and |g|²=0.5 the critical batch is
          {' '}<strong>{fmt(data.critical, 0)}</strong>; far beyond it, bigger batches mostly waste examples that
          could have been more steps.
        </Card>
        <Card title="Clipping: norm preserves direction, coordinates rotate">
          Gradient (3, 4), norm 5. Global-norm clipping to 1 scales it by {fmt(data.globalClip.factor, 2)} and rotates
          it by {fmt(data.globalClip.angleDegrees, 1)}°. Per-coordinate clipping to ±1 gives (1, 1) and rotates the
          update by <strong>{fmt(data.coordinateClip.angleDegrees, 1)}°</strong> — a different direction, not just a
          smaller step. Clip after accumulation, on the gradient the optimizer will see.
        </Card>
        <Card title="EMA decay is a step count in disguise">
          Decay 0.999 has a half-life of <strong>{fmt(data.halfLife, 0)} steps</strong> and an effective window of
          {' '}{fmt(data.window, 0)} steps; after 100 steps {fmt(data.initWeight * 100, 1)}% of the average is still
          the initial weights, so early EMA evaluations need bias correction or a later start. The same decay on a
          run ten times shorter is a different algorithm.
        </Card>
        <Card title="Loss spikes: cap the displacement, then recover">
          One spiked gradient of 500 at α=0.01 displaces a parameter by {fmt(data.spikeRaw, 1)} unclipped versus
          {' '}{fmt(data.spikeClipped, 2)} clipped to norm 1. On the quadratic above (αλ=0.28) the excess then needs
          {' '}{data.recovery} clean steps to shrink to a tenth. Rollback to the last checkpoint plus gradient-norm
          logging beats training through a NaN, which never recovers.
        </Card>
        <Card title="Shuffle: order is part of the algorithm">
          The same 100 batch gradients, +1 fifty times and −1 fifty times, at α=0.1: sorted by class the parameter
          excursions to <strong>{fmt(data.sortedRun.maxExcursion, 1)}</strong>, shuffled it never exceeds
          {' '}{fmt(data.shuffledRun.maxExcursion, 1)}, and both end at 0. Unshuffled data makes each epoch a
          sawtooth of class-conditional updates; the loss log blames the learning rate.
        </Card>
        <Card title="Overfitting, exact in OLS">
          n=100, noise variance 1: at p=10 expected train error {fmt(data.olsSmall.train, 2)} versus test
          {' '}{fmt(data.olsSmall.test, 2)}; at p=90 train reads {fmt(data.olsLarge.train, 2)} while expected test
          error is <strong>{fmt(data.olsLarge.test, 0)}</strong>. Falling training loss with rising capacity is
          arithmetic, not learning — and at p ≥ n−1 the expected test error is undefined, not large.
        </Card>
        <Card title="Checkpoint selection is a biased estimator">
          With evaluation noise σ=0.01, reporting the best of 10 checkpoints understates the true score by
          {' '}{fmt(-data.bias10, 4)} on average; best of 100 by <strong>{fmt(-data.bias100, 4)}</strong>. More
          checkpoints and noisier evaluation both inflate the reported win. Select on validation, report once on test.
        </Card>
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
        <strong className="text-slate-950">Check:</strong> you quadruple the batch size and keep epochs, peak learning
        rate and warmup steps fixed. What silently changed? <em>Optimizer steps per epoch fell fourfold, gradient noise
        only halved, and warmup now covers four times as many examples — the schedule, noise scale and step budget all
        moved while the config diff shows one number.</em>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        Neighbours: <a className="font-bold underline" href="/animation/optimizers">optimizers</a> for how the step is
        formed, <a className="font-bold underline" href="/animation/gradient-descent">gradient descent</a> for the
        stability boundary, <a className="font-bold underline" href="/animation/dropout-batchnorm">dropout and
        BatchNorm</a> for train/eval mode, and <a className="font-bold underline" href="/animation/overfitting">overfitting</a> for
        the generalisation gap.
      </p>
    </section>
  );
}
