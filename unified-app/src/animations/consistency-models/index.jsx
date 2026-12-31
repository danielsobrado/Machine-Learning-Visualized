import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Steps,
} from '../_shared/notebook';
import {
  RENOISE_TAUS, TOY, buildConsistencyLab, consistencyFunction,
  consistencySample, evaluateSamples, teacherSample,
} from './consistencyModel.js';

const pct = (v) => `${(100 * v).toFixed(1)}%`;
const shares = (e) => e.shares.map((s) => pct(s)).join(' / ');

export default function ConsistencyModels() {
  const [budget, setBudget] = useState(1);
  const [round, setRound] = useState(TOY.rounds);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildConsistencyLab, []);

  // Live paired evaluation at the chosen round and budget: same initial
  // noise and renoise draws for the consistency model and the teacher.
  const view = useMemo(() => {
    const f = consistencyFunction(lab.snapshots[round - 1]);
    const taus = RENOISE_TAUS[budget];
    const cmSamples = lab.draws.map((d) => consistencySample(f, d.z, taus, d.renoise));
    const teacherSamples = lab.draws.map((d) => teacherSample(d.z, budget));
    return {
      cm: evaluateSamples(cmSamples),
      teacher: evaluateSamples(teacherSamples),
      cmScatter: cmSamples.slice(0, 320),
      teacherScatter: teacherSamples.slice(0, 320),
    };
  }, [lab, budget, round]);

  const sweepRow = (nfe) => lab.sweep.find((r) => r.nfe === nfe);
  const finalOne = sweepRow(1).consistency;
  const teacher18 = sweepRow(18).teacher;

  // Two scatter panels: consistency model (left), teacher (right).
  const W = 800; const H = 330;
  const panel = (cx) => ({
    x: (v) => cx + Math.max(-3.4, Math.min(3.4, v)) * 34,
    y: (v) => 168 - Math.max(-3.4, Math.min(3.4, v)) * 34,
  });
  const scatter = (samples, cx, fill) => {
    const p = panel(cx);
    return (
      <g>
        {TOY.modes.map((mode) => (
          <circle key={mode.center.join(',')} cx={p.x(mode.center[0])} cy={p.y(mode.center[1])}
            r={3 * TOY.componentSd * 34} fill="none" stroke="#d97706" strokeDasharray="4 3" />
        ))}
        {samples.map((s, i) => (
          <circle key={i} cx={p.x(s[0])} cy={p.y(s[1])} r="2.1" fill={fill} opacity="0.55" />
        ))}
      </g>
    );
  };

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Consistency models"
        title="One jump to the end of the trajectory"
        note={`Exact seeded toy, honestly disclosed: data is a 2D four-mode Gaussian mixture (weights 40/30/20/10%, component sd ${TOY.componentSd}, seed ${TOY.seed}). The teacher is the probability-flow ODE of x = x0 + sigma z with the analytic mixture denoiser, so it is exact up to solver error. The consistency function is a disclosed toy approximator, a linear readout on ${TOY.features} fixed seeded random Fourier features, fitted by consistency distillation in fitted-iteration form: ${TOY.rounds} rounds of weighted ridge regression onto the previous round's output at the teacher-stepped adjacent level, instead of SGD on a neural network. It is not a trained image model. Conventions: sigma in [eps = ${TOY.eps}, sigmaMax = ${TOY.sigmaMax}], Karras schedule with rho = ${TOY.scheduleRho} and ${TOY.scheduleLevels} levels for distillation; generation starts from pure noise sigmaMax z; the teacher sampler is DDIM-style Euler on a Karras grid, one denoiser evaluation per step, so budgets compare evaluations fairly on identical paired noise. Quality is measured against the true mixture: nearest-mode shares, median distance to a mode center, and the fraction within 3 component sds of a center (on a mode). Neighbours: diffusion sampling (DDPM/DDIM step counts this lesson compresses), flow matching (learn the velocity field instead of the endpoint).`}
      >
        <Steps items={[
          { title: 'Diffusion sampling pays per step', body: 'A diffusion or flow model defines a trajectory from noise to data, the probability-flow ODE, and sampling means integrating it: every step is a network evaluation. Few-step Euler integration of a curved trajectory lands between modes, because one straight step cannot follow the bend. The trajectory itself is fine; walking it slowly is the cost.', pass: true },
          { title: 'A consistency function names the endpoint directly', body: 'A consistency model learns f(x, sigma), the endpoint of the trajectory passing through x at noise level sigma. Every point on one trajectory must map to the same answer: that self-consistency is the training signal. The boundary condition f(x, eps) = x is enforced by parameterization, cSkip and cOut preconditioning, so at zero noise the function is the identity no matter what the network says.', pass: true },
          { title: 'Distillation bootstraps from adjacent levels', body: 'Consistency distillation takes a noisy point, steps it one level down with the teacher solver, and asks f at the higher level to match f (a stop-gradient or EMA copy) at the lower level. Nobody ever shows f the true endpoint except through the boundary condition at eps; the answer propagates up the schedule round by round. Consistency training replaces the teacher step with a denoising estimate from data, removing the teacher at some cost in stability.', pass: true },
          { title: 'Multistep sampling renoises and re-applies', body: 'One evaluation is the headline, but f can also be applied, renoised to an intermediate tau, and applied again. Each extra round lets f correct its own blur, at the price of amplifying whatever bias f has: here quality improves while the rarest mode quietly drains away. More steps is a trade, not a free upgrade, once the function is imperfect.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`Generated samples at ${budget} evaluations after ${round} distillation rounds: consistency model ${pct(view.cm.onModeFraction)} on a mode, shares ${shares(view.cm)}; teacher ${pct(view.teacher.onModeFraction)} on a mode, shares ${shares(view.teacher)}; true weights 40/30/20/10 percent`}>
          <text x="200" y="26" fontSize="12.5" fill="#334155" textAnchor="middle">
            {`Consistency model, ${budget} evaluation${budget > 1 ? 's' : ''}, round ${round}`}
          </text>
          <text x="600" y="26" fontSize="12.5" fill="#334155" textAnchor="middle">
            {`Teacher Euler (DDIM-style), ${budget} step${budget > 1 ? 's' : ''}`}
          </text>
          {scatter(view.cmScatter, 200, '#0f766e')}
          {scatter(view.teacherScatter, 600, '#64748b')}
          <text x="40" y={H - 34} fontSize="12.5" fill="#334155">
            {`Dashed rings: 3 sd around each true mode center (weights 40/30/20/10%). Same paired noise both panels; points clipped to the frame.`}
          </text>
          <text x="40" y={H - 12} fontSize="12.5" fill="#334155">
            {`On a mode: consistency ${pct(view.cm.onModeFraction)} vs teacher ${pct(view.teacher.onModeFraction)} · share error (L1): ${view.cm.shareL1.toFixed(3)} vs ${view.teacher.shareL1.toFixed(3)}`}
          </text>
        </svg>

        <ControlBench label="Sampling bench">
          <label className="flex flex-col gap-1 text-sm">
            Evaluation budget (both samplers)
            <select value={budget} onChange={(e) => setBudget(Number(e.target.value))}>
              <option value={1}>1 evaluation</option>
              <option value={2}>2 evaluations</option>
              <option value={3}>3 evaluations</option>
              <option value={4}>4 evaluations</option>
              <option value={8}>8 evaluations</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Distillation rounds (consistency model)
            <select value={round} onChange={(e) => setRound(Number(e.target.value))}>
              <option value={1}>1 round</option>
              <option value={2}>2 rounds</option>
              <option value={4}>4 rounds</option>
              <option value={8}>8 rounds</option>
              <option value={TOY.rounds}>{`${TOY.rounds} rounds (shipped)`}</option>
            </select>
          </label>
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Bench: ${budget} evaluation${budget > 1 ? 's' : ''}, round ${round}, paired noise`,
            value: `consistency on-mode ${pct(view.cm.onModeFraction)}, shares ${shares(view.cm)}, median distance ${view.cm.medianNearestDistance.toFixed(2)} · teacher on-mode ${pct(view.teacher.onModeFraction)}, shares ${shares(view.teacher)}, median distance ${view.teacher.medianNearestDistance.toFixed(2)}`,
            detail: 'At one evaluation the shipped consistency model puts 70.9% of samples on a mode with share error 0.039, while one teacher Euler step puts 0.0% on a mode and only ever lands nearest the two bottom modes: a single straight step along a curved trajectory ends between modes. By 4 evaluations the teacher is ahead on quality (79.3% vs 72.8% on-mode) and by 8 it leads clearly (90.9% vs 76.7%). The consistency win is specifically the one-step regime; it is not a better sampler at every budget, and this toy teacher is unusually strong because its denoiser is analytic.',
          },
          {
            label: 'The bootstrap: rounds propagate the boundary answer upward',
            value: lab.roundProgress.map((r) => `round ${r.round}: ${pct(r.oneStep.onModeFraction)} on-mode, share error ${r.oneStep.shareL1.toFixed(3)}`).join(' · '),
            detail: 'Round 1 knows almost nothing: 0.1% on-mode, and the rarest mode is the most common answer at 34.2%, because the target network starts as cSkip x and the only real information enters near eps. Each round copies the answer one schedule band higher, so quality arrives late and then quickly: 9.2% at round 4, 63.5% at round 8, 70.9% at round 14. This is why consistency training needs the EMA target and careful schedule curricula in practice: early targets are mostly the model talking to itself.',
          },
          {
            label: 'Renoise multistep: quality up, rare mode down',
            value: [1, 2, 3, 4, 8].map((nfe) => {
              const e = sweepRow(nfe).consistency;
              return `${nfe} eval: ${pct(e.onModeFraction)} on-mode, rarest share ${pct(e.shares[3])}`;
            }).join(' · '),
            detail: 'Renoising to tau and re-applying f sharpens samples, on-mode fraction rises from 70.9% at one evaluation to 76.7% at eight, but each round re-imposes f\'s bias toward the big modes: the rarest mode falls from 11.4% of samples (true weight 10%) to 6.6%, and total share error more than doubles, 0.039 to 0.105. A metric that only rewards sharpness will applaud this while coverage drains. Judge multistep consistency sampling on coverage as well as quality, and prefer a couple of well-chosen taus over many rounds.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Consistency residual and the boundary condition',
            value: `mean move between adjacent levels along teacher trajectories: ${lab.consistencyGap.toFixed(3)} · f(x, eps) = x exactly, by construction`,
            detail: 'A perfect consistency function would not change its answer anywhere along a trajectory. The shipped toy moves its answer by 0.052 on average between adjacent Karras levels, against a mode separation of 3.2: small, not zero, and that residual is exactly the approximation error the one-step samples carry. The boundary condition is not learned: cSkip(eps) = 1 and cOut(eps) = 0 make f(x, eps) = x for every approximator, which is what anchors the whole bootstrap.',
          },
          {
            label: 'The ceiling, and a start-distribution caveat',
            value: `teacher 18 steps: ${pct(teacher18.onModeFraction)} on-mode, share error ${teacher18.shareL1.toFixed(3)} · teacher from the exact marginal, 40 steps: ${pct(lab.teacherExactMarginal.onModeFraction)} on-mode, shares ${shares(lab.teacherExactMarginal)}`,
            detail: 'Given enough steps the teacher nearly recovers the mixture, so the gap at one step is solver error, not a different distribution. Generation starts from pure noise sigmaMax z, which only approximates the true marginal x0 + sigmaMax z; starting the teacher from the exact marginal instead recovers shares 40.1/30.3/18.4/11.1%, close to the true weights. Finite sigmaMax is a real, measurable distribution mismatch that every sampler here shares, consistency model included.',
          },
          {
            label: 'Distillation vs consistency training',
            value: 'this toy distills from the analytic teacher; consistency training would estimate the adjacent point from data instead',
            detail: 'Distillation inherits the teacher: its ceiling, its biases, and the need to have trained or, here, derived one. Consistency training (and its improved variants) removes the teacher by estimating the denoised adjacent point from a data sample and the score identity, which is how the best one-step models are now trained, at the cost of trickier weighting, EMA and schedule choices. Either way the object learned is the same: a function constant along PF-ODE trajectories, pinned at eps.',
          },
        ]}
        />
        <Formula lines={[
          'Noising: x = x0 + sigma z, sigma in [eps, sigmaMax]; PF-ODE: dx/dsigma = (x - D(x, sigma)) / sigma',
          'Consistency: f(x, sigma) = x0 endpoint of the trajectory through x; f(x, eps) = x',
          'Parameterization: f(x, sigma) = cSkip(sigma) x + cOut(sigma) F(cIn(sigma) x, log sigma)',
          'Distillation loss: || f_theta(x_{n+1}, sigma_{n+1}) - f_target(x_hat_n, sigma_n) ||^2, x_hat_n one teacher step down',
          'One-step generation: x0 = f(sigmaMax z, sigmaMax); multistep: renoise to tau, re-apply f',
          `This toy: ${TOY.features} random Fourier features, fitted ridge rounds, Karras rho = ${TOY.scheduleRho}, ${TOY.scheduleLevels} levels`,
        ]}
        />
        <Note tone="accent" label="Check" title="Your one-step consistency model scores better on a sharpness metric after 8 renoise rounds, but users report outputs looking less varied. What does this toy predict is happening, and what would you measure?">
          <p>{showAnswer
            ? 'Each renoise round re-applies an imperfect f, which sharpens samples toward the modes it already favours and drains the rare ones. Here on-mode fraction rises 70.9% to 76.7% from 1 to 8 evaluations while the rarest mode falls from 11.4% to 6.6% of samples against a true 10%, and share error grows 0.039 to 0.105. Measure coverage against ground truth or a reference set, mode shares, recall, class balance, alongside the sharpness metric, and try fewer, larger taus: most of the quality gain here arrives by 3 evaluations, before the coverage cost compounds.'
            : 'Ask what each renoise round does to a mode f already under-represents, and which metric would notice.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../diffusion-sampling">Diffusion sampling</a>{' '}
          (DDPM, DDIM and the step-count trade this lesson compresses to one jump), and{' '}
          <a href="../flow-matching">Flow matching</a>{' '}
          (learn the velocity field along the trajectory instead of its endpoint).
        </p>
      </Plate>
    </div>
  );
}
