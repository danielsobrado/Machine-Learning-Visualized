import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Steps,
} from '../_shared/notebook';
import {
  TOY, TRUE_LOGITS, buildEbmLab, createRandom, energyGrid, modeFractions, runLangevin,
} from './energyBasedModel.js';

const f3 = (v) => v.toFixed(3);
const weights = (w) => w.map(f3).join(' / ');
const METHOD_LABELS = {
  exact: 'Exact gradient (closed-form negative phase)',
  cd1: 'Contrastive divergence, CD-1',
  cd20: 'Contrastive divergence, CD-20',
  pcd5: 'Persistent chains (PCD), broad init, 5 steps/update',
  pcdTrapped5: 'Persistent chains, all initialised in mode 0',
};

export default function EnergyBasedModels() {
  const [eps, setEps] = useState(0.05);
  const [temperature, setTemperature] = useState(1);
  const [method, setMethod] = useState('cd1');
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildEbmLab, []);
  const {
    truth, shifted, barrier, stepSweep, temperatureSweep, stationary,
    negativePhase, training, dsm,
  } = lab;

  const grid = useMemo(() => energyGrid(TRUE_LOGITS, 57, 3.2), []);
  const particles = useMemo(() => {
    const random = createRandom(TOY.seed + 909);
    const starts = Array.from({ length: 240 }, () => [
      TOY.centers[0][0] + TOY.sigma * (random() * 2 - 1),
      TOY.centers[0][1] + TOY.sigma * (random() * 2 - 1),
    ]);
    return runLangevin(starts, TRUE_LOGITS, eps, 200, random, temperature);
  }, [eps, temperature]);
  const particleFractions = modeFractions(particles);

  const W = 860; const H = 460;
  const px = (x) => 70 + ((x + 3.2) / 6.4) * (W - 140);
  const py = (y) => H - 50 - ((y + 3.2) / 6.4) * (H - 110);
  const cellW = (W - 140) / grid.points;
  const cellH = (H - 110) / grid.points;
  const colorFor = (e) => {
    const t = Math.min(1, Math.max(0, (e - 1) / 7));
    const stops = [[245, 197, 66], [45, 160, 140], [30, 64, 110], [248, 250, 252]];
    const scaled = t * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(scaled));
    const frac = scaled - i;
    const rgb = stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * frac));
    return `rgb(${rgb.join(',')})`;
  };
  const chosen = training[method];

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Energy-based models"
        title="An energy is a density with the normaliser missing, and the missing part is the problem"
        note={`Exact seeded toy, disclosed. Data are a three-component Gaussian mixture in the plane (centres (-1.6,-1.0), (1.6,-0.8), (0,1.6); weights 0.45/0.35/0.20; sigma ${TOY.sigma}). The model energy is E(x) = -log sum_k exp(a_k) N(x; c_k, sigma^2 I) with centres and sigma known and only the logits a learned, so this toy's partition function Z = sum_k exp(a_k) is closed form. That is the simplification to keep in mind: a general energy, such as a neural network E_theta(x), has no analytic Z, and the integral of exp(-E) over a high-dimensional space is the intractable step. Here a ${TOY.gridPoints}x${TOY.gridPoints} grid integral over [-4,4]^2 supplies ground truth for Z, mode masses and means, so sampler and training bias can be measured. All chains are seeded and paired: training methods share the identical ${TOY.dataSize} data points, zero-logit init and learning rate ${TOY.trainLr} for ${TOY.trainIters} updates; only the negative-phase estimator differs. Neighbours: MCMC (the sampler machinery), EM + Gaussian mixtures (the same mixture fitted by responsibilities instead of energies), diffusion basics (score matching at many noise levels), GANs and VAEs (generative models that avoid Z differently).`}
      >
        <Steps items={[
          { title: 'Define the density up to a constant you cannot compute', body: 'An energy-based model scores every x with E_theta(x), low for plausible, high for implausible, and defines p(x) = exp(-E(x)) / Z where Z integrates exp(-E) over the whole space. The energy is easy to evaluate; Z is the integral that makes it a probability, and in high dimensions nobody can compute it. Two consequences follow immediately: energy is defined only up to an additive constant (shift E by c, Z scales by exp(-c), p is unchanged), and energies from different models, or even different checkpoints, are not comparable without their Z values.', pass: true },
          { title: 'Sampling needs only the gradient: Langevin dynamics', body: 'The score, grad log p(x) = -grad E(x), has no Z in it. Langevin dynamics walks downhill on E with calibrated noise: x\' = x - (eps/2) grad E(x) + sqrt(eps) z. The drift/noise ratio is what makes the stationary distribution exp(-E) rather than a point at the minimum. But eps is a discretisation: too small and chains cannot cross energy barriers between modes in any reasonable time; too large and the stationary distribution itself is biased, however long you run.', pass: true },
          { title: 'Training is a difference of two expectations', body: 'The log-likelihood gradient is E_data[grad E] - E_model[grad E] with a sign flip: lower the energy of data, raise the energy of model samples (the positive and negative phases). The model expectation is the intractable part, so practice estimates it from samples. Contrastive divergence restarts short chains at data points; persistent contrastive divergence carries chains across parameter updates. Both are biased exactly when the chains fail to mix between modes, and the bias feeds back into the energy being learned.', pass: true },
          { title: 'Score matching deletes Z instead of estimating it', body: 'Denoising score matching trains a score function s(x) to predict the noise added to data, which equals learning grad log p_sigma for the noise-smoothed distribution, with no partition function and no sampling in the training loop. Annealing the noise level smooths away the barriers that trap Langevin chains. This is the bridge to diffusion models: an energy model whose score is learned at many temperatures, sampled by walking the noise level down.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`Energy landscape of the true three-mode mixture, gold at the mode centres fading to white at high energy, with 240 Langevin particles started inside mode 0 and run 200 steps at step size ${eps} and temperature ${temperature}. Mode fractions after the run: ${weights(particleFractions)} against true mode masses ${weights(truth.modeMass)}.`}>
          {Array.from({ length: grid.points }, (_, j) => Array.from({ length: grid.points }, (_, i) => (
            <rect
              key={`${i}-${j}`}
              x={px(-3.2 + (6.4 * i) / (grid.points - 1)) - cellW / 2}
              y={py(-3.2 + (6.4 * j) / (grid.points - 1)) - cellH / 2}
              width={cellW + 0.5}
              height={cellH + 0.5}
              fill={colorFor(grid.values[j * grid.points + i])}
            />
          )))}
          {particles.map((p, i) => (
            <circle key={i} cx={px(Math.max(-3.2, Math.min(3.2, p[0])))}
              cy={py(Math.max(-3.2, Math.min(3.2, p[1])))} r="2.2" fill="#b91c1c" opacity="0.75" />
          ))}
          {TOY.centers.map((c, k) => (
            <g key={k}>
              <circle cx={px(c[0])} cy={py(c[1])} r="5" fill="none" stroke="#1e293b" strokeWidth="2" />
              <text x={px(c[0]) + 9} y={py(c[1]) + 4} fontSize="13" fontWeight="600" fill="#1e293b">
                {`mode ${k} (w=${TOY.trueWeights[k]})`}
              </text>
            </g>
          ))}
          <text x={px(-3.2)} y={26} fontSize="13" fontWeight="600" fill="#1e293b">
            {`True energy landscape (gold = low energy); red particles: 200 Langevin steps from mode 0, eps=${eps}, T=${temperature} -> fractions ${weights(particleFractions)}`}
          </text>
          <text x={px(-3.2)} y={H - 12} fontSize="12" fill="#334155">
            Raise eps or temperature and particles cross the barrier; the price of large eps is a biased stationary distribution, priced in the readouts below.
          </text>
        </svg>

        <ControlBench label="Energy-based model bench">
          <label className="flex flex-col gap-1 text-sm">
            Langevin step size eps (200 steps from mode 0)
            <select value={eps} onChange={(e) => setEps(Number(e.target.value))}>
              <option value={0.01}>0.01 (tiny, accurate, trapped)</option>
              <option value={0.05}>0.05 (shipped default)</option>
              <option value={0.1}>0.1</option>
              <option value={0.2}>0.2</option>
              <option value={0.4}>0.4 (mixes, biased)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Temperature T (targets exp(-E/T))
            <select value={temperature} onChange={(e) => setTemperature(Number(e.target.value))}>
              <option value={0.5}>0.5 (colder, sharper)</option>
              <option value={1}>1 (the model itself)</option>
              <option value={2}>2 (hotter, flatter)</option>
              <option value={4}>4 (nearly melted)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Training negative phase (paired data and init)
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              {Object.entries(METHOD_LABELS).map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: 'Partition function: grid truth, and the constant that is not there',
            value: `grid Z ${f3(truth.partition)} (analytic ${f3(lab.analyticZ)}), mode masses ${weights(truth.modeMass)}, mean (${truth.mean.map((v) => v.toFixed(2)).join(', ')}); E+2 gives grid Z ${f3(shifted.partition)}, masses ${weights(shifted.modeMass)}`,
            detail: `The grid integral recovers Z = 1.000 at the true logits and the planted masses ${weights(truth.modeMass)}. Adding 2 to every energy divides Z by e^2 (0.135) and changes no probability: an energy of 1.04 at mode 0 means nothing absolute, and comparing raw energies across two trained models without their partition functions is comparing numbers with different missing constants. In this toy Z is analytic; for a neural energy the grid would need one axis per dimension, which is why the integral is called intractable rather than merely expensive.`,
          },
          {
            label: 'The barrier is why chains get trapped',
            value: `E at centres ${weights(barrier.centerEnergies)}, saddle between modes 0 and 1 ${f3(barrier.saddleEnergy)}, barrier ${barrier.height.toFixed(2)} nats, density ratio ${Math.round(barrier.densityRatio)}x`,
            detail: `Crossing from mode 0 to mode 1 means climbing ${barrier.height.toFixed(2)} nats of energy, a region ${Math.round(barrier.densityRatio)} times less dense than the mode centre. Langevin noise proposes the climb, the drift refuses it, and the waiting time grows exponentially in barrier height over temperature. That exponential is the whole difficulty of sampling and training multimodal energies, and it is invisible if you only watch samples inside one mode, which look perfectly healthy.`,
          },
          {
            label: 'Mixing from mode 0 in 200 steps: step size and temperature',
            value: `eps sweep fractions in mode 0: ${stepSweep.map((s) => `${s.eps} -> ${f3(s.fractions[0])}`).join(' · ')}; temperature sweep at eps ${TOY.langevinEps}: ${temperatureSweep.map((s) => `T=${s.temperature} -> ${f3(s.fractions[0])}`).join(' · ')} (truth 0.450)`,
            detail: `At the shipped eps ${TOY.langevinEps} and T=1, ${f3(temperatureSweep[1].fractions[0])} of chains are still in mode 0 after 200 steps against a true mass of 0.450: the sampler is correct in the limit and useless at this budget for mode weights. Heating to T=4 melts the barrier enough to reach ${f3(temperatureSweep[3].fractions[0])}, but that samples exp(-E/4), a different, flatter distribution, useful as an annealing start and wrong as an answer. Large eps mixes for a worse reason: discretisation error acts like extra heat.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Discretisation bias: the stationary distribution moves with eps',
            value: `mean squared distance to nearest centre (truth ${f3(lab.trueMeanDist2)}): ${stationary.map((s) => `eps ${s.eps} -> ${f3(s.meanDist2)}`).join(' · ')}`,
            detail: `Started from true data and run 1000 steps, eps 0.02 keeps the spread at ${f3(stationary[0].meanDist2)} against truth ${f3(lab.trueMeanDist2)}, while eps 0.6 inflates it to ${f3(stationary[3].meanDist2)}, over three times too wide, and pushes mode fractions to ${weights(stationary[3].fractions)}. Unadjusted Langevin has no accept/reject step to correct this (that correction is Metropolis-Hastings, in the MCMC lesson); the fix is smaller eps, more steps, or a corrected sampler, each paid in compute.`,
          },
          {
            label: `Training outcome: ${METHOD_LABELS[method]}`,
            value: `learned weights ${weights(chosen.weights)} (KL to true ${chosen.klToTrue.toFixed(3)}); exact ${weights(training.exact.weights)}, CD-1 ${weights(training.cd1.weights)}, CD-20 ${weights(training.cd20.weights)}, PCD ${weights(training.pcd5.weights)}, trapped PCD ${weights(training.pcdTrapped5.weights)}; true ${weights(TOY.trueWeights)}`,
            detail: `Exact-gradient training lands at ${weights(training.exact.weights)}, the empirical weights of the ${TOY.dataSize} seeded data points, KL ${training.exact.klToTrue.toFixed(3)} from truth. CD-1 ends at ${weights(training.cd1.weights)} (KL ${training.cd1.klToTrue.toFixed(3)}): short chains restarted at data have not diffused to model proportions, so the negative phase under-prices the small mode and training inflates it. CD-20 (${weights(training.cd20.weights)}) is closer but still biased. Persistent chains are not automatically better: broad-init PCD reaches ${weights(training.pcd5.weights)} because chains lag the moving energy and chase modes, and chains all initialised in mode 0 collapse to ${weights(training.pcdTrapped5.weights)}, KL ${training.pcdTrapped5.klToTrue.toFixed(3)}, confidently wrong about modes they never visited.`,
          },
          {
            label: 'Negative-phase bias at the truth, and the score-matching exit',
            value: `exact negative phase ${weights(negativePhase.exact)}; CD-1 estimate ${weights(negativePhase.cd1)}, CD-100 ${weights(negativePhase.cd100)}; trapped chains after 5/100/500 steps ${weights(negativePhase.trapped5)} / ${weights(negativePhase.trapped100)} / ${weights(negativePhase.trapped500)}; denoising score matching excess loss at sigma 0.1/0.5/1.0: ${dsm.map((d) => d.excess.toFixed(3)).join(' / ')}`,
            detail: `At the true parameters the exact gradient is zero, so every deviation here is pure estimator bias. CD estimates stay near ${weights(negativePhase.cd20)} because restarts at data cover all modes in data proportions; trapped persistent chains report ${weights(negativePhase.trapped5)}, telling training to suppress the mode they sit in and inflate modes they have never seen, a feedback loop that manufactures the collapse above. Denoising score matching sidesteps the negative phase entirely: the equal-weights model's excess loss over the true score is ${dsm[0].excess.toFixed(3)} at sigma 0.1 against a noise floor near ${Math.round(dsm[0].trueLoss)}, rising in relative terms to ${dsm[2].excess.toFixed(3)} on ${f3(dsm[2].trueLoss)} at sigma 1.0, which is why diffusion training uses many noise levels and samples by annealing down them.`,
          },
        ]}
        />
        <Formula lines={[
          'p_theta(x) = exp(-E_theta(x)) / Z(theta),  Z(theta) = integral of exp(-E_theta(x)) dx  (intractable in general)',
          'E -> E + c leaves p unchanged and scales Z by exp(-c): energy has no absolute zero',
          'Score: grad_x log p(x) = -grad_x E(x), no Z;  Langevin: x\' = x - (eps/2T) grad E(x) + sqrt(eps) z targets exp(-E/T)',
          'Log-likelihood gradient: E_data[-grad_theta E] - E_model[-grad_theta E]  (positive phase minus negative phase)',
          'CD-k: negative phase from k Langevin steps restarted at data;  PCD: chains persist across updates',
          'Denoising score matching: min E|| s(x + sigma z) + z/sigma ||^2 learns grad log p_sigma, the diffusion objective',
        ]}
        />
        <Note tone="accent" label="Check" title="Your EBM's samples look sharp and realistic, training loss keeps improving, but held-out likelihood (estimated by annealed importance sampling) is getting worse and one data mode never appears in samples. A colleague suggests comparing mean energy on data between checkpoints to pick the best one. What is wrong, twice?">
          <p>{showAnswer
            ? `The negative phase has stopped visiting that mode, so training feels no pressure to raise its energy and the mode's mass drifts unchecked: here chains trapped in one mode report a negative phase of ${weights(negativePhase.trapped5)} against the exact ${weights(negativePhase.exact)}, and trapped persistent training collapsed the weights to ${weights(training.pcdTrapped5.weights)} (KL ${training.pcdTrapped5.klToTrue.toFixed(3)}) while samples from the visited mode stayed sharp. Sharp samples only prove the visited modes are well modelled. And mean data energy cannot rank checkpoints: shifting E by a constant changes mean energy and Z together with p fixed (here E+2 moved grid Z from ${f3(truth.partition)} to ${f3(shifted.partition)} at identical masses ${weights(shifted.modeMass)}), so the comparison needs Z, or a Z-free score such as held-out score matching. Fix the mixing first (dispersed persistent chains, temperature annealing, replay buffers), then measure with something that sees all modes.`
            : 'Ask which modes the negative-phase chains actually visit, and what constant each checkpoint\'s energy is missing.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../mcmc">MCMC</a>{' '}
          (Metropolis correction, ESS and R-hat: the diagnostics that catch trapped chains),{' '}
          <a href="../em-gaussian-mixtures">EM + Gaussian mixtures</a>{' '}
          (this same mixture fitted by responsibilities, no partition problem),{' '}
          <a href="../diffusion-basics">Diffusion basics</a>{' '}
          (denoising score matching at many noise levels, sampled by annealing), and{' '}
          <a href="../gans">GANs</a>{' '}
          (avoiding Z by never writing a density, at the price of mode collapse without a likelihood to notice it).
        </p>
      </Plate>
    </div>
  );
}
