import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  aggregateStats,
  blurTradeoff,
  evaluateVae,
  gradientEstimators,
  initParams,
  iwaeBound,
  makeData,
  trainVae,
} from './vaeModel';

const pct = (x, digits = 1) => `${(x * 100).toFixed(digits)}%`;
const nats = (x, digits = 3) => `${x.toFixed(digits)} nats`;

export default function VaeAnimation() {
  const data = useMemo(() => makeData(), []);
  const [beta, setBeta] = useState(1);
  const [sigmaX, setSigmaX] = useState(0.5);

  const trained = useMemo(
    () => trainVae({ data, beta, sigmaX, latentDim: 4 }),
    [data, beta, sigmaX],
  );
  const metrics = useMemo(
    () => evaluateVae(trained.params, data, data.test, { sigmaX }),
    [trained, data, sigmaX],
  );
  const agg = useMemo(
    () => aggregateStats(trained.params, data, data.test.slice(0, 128), { samples: 800 }),
    [trained, data],
  );

  const betaSweep = useMemo(() => [0, 0.25, 0.5, 1, 2, 4, 8].map((value) => {
    const run = trainVae({ data, beta: value, sigmaX: 0.5, latentDim: 4 });
    return { value, ...evaluateVae(run.params, data, data.test, { sigmaX: 0.5 }) };
  }), [data]);

  const sigmaSweep = useMemo(() => [0.25, 0.5, 1, 2].map((value) => {
    const run = trainVae({ data, beta: 1, sigmaX: value, latentDim: 4 });
    return { value, ...evaluateVae(run.params, data, data.test, { sigmaX: value }) };
  }), [data]);

  const gradients = useMemo(
    () => gradientEstimators(initParams(4, 5), data.test[0].x, { sigmaX: 0.5 }),
    [data],
  );

  const iwae = useMemo(() => {
    const run = trainVae({ data, beta: 4, sigmaX: 0.5, latentDim: 4 });
    const subset = data.test.slice(0, 64);
    const exact = evaluateVae(run.params, data, subset, { sigmaX: 0.5 });
    return {
      exact,
      rows: [1, 5, 50, 500].map((K) => ({
        K,
        bound: iwaeBound(run.params, subset, { K, reps: 8 }),
      })),
    };
  }, [data]);

  const blur = blurTradeoff(2);
  const maxRate = Math.max(...betaSweep.map((row) => row.rate));

  return (
    <div className="space-y-6">
      <Plate
        label="The bound"
        title="The ELBO is the log-likelihood minus an inference gap"
        note="A VAE (Kingma and Welling, 2014) pairs a decoder p(x|z) with an encoder q(z|x) that approximates the posterior it cannot compute. The plate above trains a seeded linear-Gaussian toy live: data from four known Gaussian clusters in 6 dimensions, a 4-d latent, linear encoder and decoder. Linearity is the point — the model marginal and the true posterior are exact Gaussians here, so the ELBO, the true log-likelihood and the gap between them are measured, not estimated. The decoder cannot represent four modes, so model log-likelihood also sits below the data density: that misspecification gap is separate from the inference gap, and the readouts keep them apart."
      >
        <Formula lines={[
          'log p(x) = ELBO(x) + KL(q(z|x) ‖ p(z|x))        (identity, gap ≥ 0)',
          'ELBO = E_q[log p(x|z)] − KL(q(z|x) ‖ p(z))',
          'KL per dim = ½(μ² + s² − 1 − ln s²),  z = μ + s·ε,  ε ~ N(0, I)',
        ]} />
        <ControlBench label="Training objective">
          <Slider label="β (KL weight)" value={beta} min={0} max={8} step={0.25} onChange={setBeta} />
          <Slider label="Decoder noise σx" value={sigmaX} min={0.25} max={2} step={0.25} onChange={setSigmaX} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'ELBO on held-out data', value: nats(metrics.elbo), detail: `reconstruction ${nats(metrics.recon)} − rate ${nats(metrics.rate)}` },
            { label: 'True model log p(x)', value: nats(metrics.logLik), detail: 'exact Gaussian marginal, no sampling' },
            { label: 'Inference gap KL(q‖posterior)', value: nats(metrics.gap, 4), detail: 'log p(x) − ELBO, checked against the exact posterior' },
            { label: 'Data density log p_data(x)', value: nats(metrics.dataLogLik), detail: 'the four-cluster truth; the linear decoder cannot reach it' },
          ]}
        />
        <Note label="Two gaps, not one">
          At β = 1 the inference gap is nearly zero in this toy: a
          linear encoder mean with constant diagonal scale can match the
          true posterior almost exactly, so the bound is tight and the
          remaining shortfall is the decoder family itself. Raising β
          optimises a different objective than the ELBO, so the gap
          reopens — β-VAE buys disentanglement pressure with likelihood.
          Lowering β lets the encoder spend rate freely and the bound
          loosens from the other side.
        </Note>
      </Plate>

      <Plate
        label="Reparameterisation"
        title="Move the noise outside so gradients can flow"
        note="Sampling z from q(z|x) blocks gradients to μ and s. Writing z = μ + s·ε with ε ~ N(0, I) makes the sample a deterministic function of the parameters, and the gradient estimator becomes pathwise: it sees how the reconstruction changes as μ moves. The alternative score-function estimator multiplies the log-likelihood by the score of q and is unbiased too, but far noisier. Both are measured below against the exact gradient at an untrained encoder, over the same seeded draws."
      >
        <Readouts
          items={[
            { label: 'Exact gradient dELBO/dμ₁', value: gradients.exact.toFixed(3), detail: 'closed form for the linear-Gaussian toy' },
            { label: 'Reparameterisation estimate', value: `${gradients.reparam.mean.toFixed(3)} ± ${gradients.reparam.std.toFixed(3)}`, detail: 'mean ± std over 4,000 seeded draws' },
            { label: 'Score-function estimate', value: `${gradients.score.mean.toFixed(3)} ± ${gradients.score.std.toFixed(3)}`, detail: 'with the analytic mean as baseline; still several times noisier' },
            { label: 'Samples for equal precision', value: `${Math.round((gradients.score.std / gradients.reparam.std) ** 2)}×`, detail: 'variance ratio; the score estimator needs this many more draws' },
          ]}
        />
        <Note label="Why the variance differs">
          The score estimator only knows the sample was good or bad
          overall; the pathwise estimator knows which direction in z
          helped. That is the whole trick — no new objective, just a
          lower-variance route to the same gradient.
        </Note>
      </Plate>

      <Plate
        label="Rate and distortion"
        title="β prices information, and unused dimensions switch off"
        note="The KL term is a rate: nats per example spent describing z. Sweeping β traces a rate–distortion curve. At β = 0 the encoder uses all four dimensions, including two that mostly encode noise, and held-out log-likelihood suffers. At β = 1 exactly two dimensions stay active — the data really is two-dimensional structure plus noise — and the rest collapse to the prior, KL ≈ 0. Push β higher and even the useful dimensions are throttled: rate falls, reconstruction error climbs, and the inference gap grows because the encoder is no longer trying to match the posterior."
      >
        {betaSweep.map((row) => (
          <BarTrack
            key={row.value}
            label={`β = ${row.value}: rate ${row.rate.toFixed(2)} nats, active ${row.activeUnits}/4, recon MSE ${row.reconMse.toFixed(3)}`}
            value={nats(row.elbo, 2)}
            width={maxRate > 0 ? (row.rate / maxRate) * 100 : 0}
            tone={row.value === beta ? 'warning' : 'accent'}
          />
        ))}
        <Readouts
          items={[
            { label: 'Per-dimension KL at current β', value: metrics.klDims.map((v) => v.toFixed(3)).join(' · '), detail: 'a dimension under 0.01 nats is counted inactive' },
            { label: 'Active units', value: `${metrics.activeUnits} of 4`, detail: 'the planted structure is 2-d; extra dims must earn their rate' },
            { label: 'Reconstruction MSE', value: metrics.reconMse.toFixed(3), detail: 'decoder mean against held-out x, per dimension' },
          ]}
        />
        <NoteRow>
          <Note label="Posterior collapse">
            Collapse is the extreme: every dimension inactive, q(z|x) =
            prior, decoder ignoring z. It arrives when the decoder can
            model x without the code — an autoregressive decoder, or
            here a large σx that makes reconstruction errors cheap — or
            when β prices the code out. KL annealing and free bits are
            the standard countermeasures.
          </Note>
          <Note label="σx is a hidden β">
            Reconstruction is divided by σx², so halving σx quadruples
            its weight against the KL term. In this toy σx = 0.25 at
            β = 1 trains to the same rate as σx = 0.5 at β = 0.25.
            Learned decoder variance quietly retunes the tradeoff.
          </Note>
        </NoteRow>
        {sigmaSweep.map((row) => (
          <BarTrack
            key={row.value}
            label={`σx = ${row.value}: rate ${row.rate.toFixed(2)} nats, active ${row.activeUnits}/4`}
            value={nats(row.elbo, 2)}
            width={maxRate > 0 ? (row.rate / maxRate) * 100 : 0}
            tone={row.value === sigmaX ? 'warning' : 'accent'}
          />
        ))}
      </Plate>

      <Plate
        label="Prior holes"
        title="The aggregate posterior is not the prior"
        note="Generation samples z from the prior, but training only ever shows the decoder codes from the aggregate posterior q(z) — the average of q(z|x) over data. Where q(z) is thin and the prior is not, prior draws land in holes the decoder never trained on. In the toy the aggregate is four clouds and the prior is one blob: about half of prior draws decode to places the data density calls implausible, against under a tenth of aggregate draws. The rate decomposes exactly: rate = I(x;z) + KL(q(z)‖p(z)), so part of every KL payment is prior mismatch, not information about x."
      >
        <Readouts
          items={[
            { label: 'Prior draws landing in holes', value: pct(agg.priorHoleShare), detail: 'decoded mean at least 6 nats below a cluster centre' },
            { label: 'Aggregate-posterior draws in holes', value: pct(agg.aggHoleShare), detail: 'the distribution the decoder actually trained on' },
            { label: 'KL(q(z) ‖ prior)', value: nats(agg.aggKl), detail: 'seeded Monte Carlo with the exact mixture density' },
            { label: 'Mutual information I(x;z)', value: nats(Math.max(metrics.rate - agg.aggKl, 0)), detail: `rate ${metrics.rate.toFixed(2)} = information + prior mismatch` },
          ]}
        />
        <Note label="Fixes attack the mismatch">
          A learned prior (mixture, flow, autoregressive), a stronger
          aggregate penalty, or sampling from q(z) itself all shrink
          the hole share. None is free: each adds parameters or
          computation where the plain VAE has a unit Gaussian.
        </Note>
      </Plate>

      <Plate
        label="Blur"
        title="MSE pays for the average, so the average is what you get"
        note="A Gaussian decoder trained by squared error outputs the conditional mean of x given z. When one code is compatible with two different inputs, the mean is neither of them — it is the blurry compromise, and it is optimal for the loss. The exact two-mode case: x = ±2 equally likely, decoder mean 0 scores MSE 4, while committing to one mode scores 8 in expectation. Sampling from p(x|z) restores variance and sharpness at the price of per-sample error; likelihood-based decoders with more expressive families (discretised logistic, autoregressive) are the other escape."
      >
        <Readouts
          items={[
            { label: 'Decoder mean output', value: blur.meanOutput.toFixed(1), detail: 'between the two modes, resembling neither' },
            { label: 'MSE of the mean', value: blur.meanMse.toFixed(1), detail: 'the blur is the optimum of this loss' },
            { label: 'Expected MSE of a sampled mode', value: blur.sampledMse.toFixed(1), detail: 'sharper, and wrong half the time' },
            { label: 'Variance kept by the mean', value: `${blur.meanVariance} of ${blur.dataVariance}`, detail: 'the missing variance is exactly the blur' },
          ]}
        />
      </Plate>

      <Plate
        label="IWAE"
        title="More samples tighten the bound, not necessarily the model"
        note="Importance-weighted bounds average K samples inside the log: L_K = E[log mean_k p(x,z_k)/q(z_k|x)]. K = 1 is the ELBO estimate; as K grows the bound climbs toward the true log-likelihood. Below, the encoder is the β = 4 one, whose inference gap is wide, so there is room to climb. The catch from the literature: a tighter bound gives the encoder a weaker, noisier gradient signal, so IWAE-trained encoders can end up worse even though the bound is better. Bound tightness and representation quality are different purchases."
      >
        {iwae.rows.map((row) => (
          <BarTrack
            key={row.K}
            label={`K = ${row.K}: bound`}
            value={nats(row.bound, 3)}
            width={Math.max(0, Math.min(100, ((row.bound - iwae.exact.elbo)
              / Math.max(iwae.exact.logLik - iwae.exact.elbo, 1e-9)) * 100))}
            tone={row.K === 500 ? 'warning' : 'accent'}
          />
        ))}
        <Readouts
          items={[
            { label: 'Exact ELBO (β = 4 encoder)', value: nats(iwae.exact.elbo), detail: 'the K = 1 bound in expectation' },
            { label: 'Exact log p(x)', value: nats(iwae.exact.logLik), detail: 'the ceiling every K approaches from below' },
            { label: 'Gap closed at K = 500', value: pct(Math.min(1, (iwae.rows[3].bound - iwae.exact.elbo)
              / (iwae.exact.logLik - iwae.exact.elbo))), detail: 'seeded Monte Carlo, 64 held-out points' },
          ]}
        />
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “The KL term is just a regulariser that keeps the latent space
          tidy.” It is half of a bound: remove it and the objective
          stops lower-bounding log p(x), the encoder scale collapses
          toward a plain autoencoder, and prior sampling breaks — in
          the toy β = 0 spends over 20 nats of rate, decodes prior
          draws into holes most of the time, and still gets worse
          held-out likelihood than β = 1. Tidy is not the point;
          matching the prior the decoder will be sampled from is.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/diffusion-vae">Diffusion VAE</a> ·{' '}
          <a className="font-bold underline" href="/animation/diffusion-basics">Diffusion basics</a> ·{' '}
          <a className="font-bold underline" href="/animation/entropy">Entropy</a> ·{' '}
          <a className="font-bold underline" href="/animation/pca">PCA</a> ·{' '}
          <a className="font-bold underline" href="/animation/embeddings">Embeddings</a> ·{' '}
          <a className="font-bold underline" href="/animation/uncertainty-estimation">Uncertainty estimation</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="vae" title="VAE check" />
    </div>
  );
}
