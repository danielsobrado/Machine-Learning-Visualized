import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { buildMcmcLab } from './mcmcModel.js';

const W = 720;
const H = 320;
const xScale = (x) => 360 + x * 62;
const yScale = (y) => 150 - y * 62;

export default function Mcmc() {
  const [sampler, setSampler] = useState('metropolis');
  const [proposalSd, setProposalSd] = useState(1.2);
  const [showAnswer, setShowAnswer] = useState(false);
  const a = useMemo(() => buildMcmcLab({ sampler, proposalSd }), [sampler, proposalSd]);
  const pts = a.main.chain.filter((_, i) => i % 4 === 0);
  const trace = a.main.chain.filter((_, i) => i % 10 === 0)
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${40 + i * 1.6},${292 - p[0] * 9}`).join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate label="MCMC" title="Samples are only as honest as the chain's wandering"
        note="Real seeded samplers on a known two-mode posterior (equal Gaussians at x = ±2.5, sd 0.6): true mean 0, true right-mode weight 50%, both verified by grid integration. Metropolis and HMC run on the mixture; Gibbs runs on a correlated Gaussian (rho = 0.95), disclosed because exact conditionals are its home ground. Neighbours: bayes-rule-ml, gaussian-processes, sampling-confidence-intervals.">
        <Steps items={[
          { title: 'Target up to a constant', body: 'MCMC needs only log p up to an additive constant — the normaliser you cannot compute cancels in ratios.', pass: true },
          { title: 'Propose and accept', body: 'Metropolis accepts uphill always, downhill with probability exp of the log-density drop. Rejection repeats the point.', pass: true },
          { title: 'Correlation is the price', body: 'Draws are dependent. Effective sample size, not draw count, sets the Monte Carlo error.', pass: true },
          { title: 'Diagnose, do not trust', body: 'Multiple dispersed chains, R-hat and mode visits — a single settled-looking trace can miss half the posterior.', pass: true },
        ]} />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Chain samples over the two posterior modes, with the x trace along the bottom">
          {[-2.5, 2.5].map((m) => (
            <g key={m}>
              <ellipse cx={xScale(m)} cy={yScale(0)} rx={0.6 * 62 * 2} ry={0.6 * 62 * 2} fill="#3f9fd0" opacity="0.14" />
              <ellipse cx={xScale(m)} cy={yScale(0)} rx={0.6 * 62} ry={0.6 * 62} fill="none" stroke="#234b8f" strokeDasharray="4 3" />
            </g>
          ))}
          {pts.map((p, i) => (
            <circle key={i} cx={xScale(Math.max(-5.4, Math.min(5.4, p[0])))} cy={yScale(Math.max(-2.2, Math.min(2.2, p[1])))}
              r="2.2" fill={p[0] > 0 ? '#b03060' : '#234b8f'} opacity="0.45" />
          ))}
          <path d={trace} fill="none" stroke="#334155" strokeWidth="1.2" />
          <text x={16} y={20} fontSize="12" fill="#334155">samples (every 4th) over both modes · dashed = 1 sd · trace of x below</text>
          <text x={16} y={H - 6} fontSize="12" fill="#334155">trace: flat stretches are rejections or trapping, jumps are mode switches</text>
        </svg>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Sampler
            <select value={sampler} onChange={(event) => setSampler(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="metropolis">Random-walk Metropolis (mixture)</option>
              <option value="gibbs">Gibbs (correlated Gaussian, rho 0.95)</option>
              <option value="hmc">HMC leapfrog (mixture)</option>
            </select>
          </label>
          <Slider label="Proposal sd (Metropolis)" value={proposalSd} min={0.1} max={3.5} step={0.05} format={(v) => v.toFixed(2)}
            help="Small steps accept and crawl; huge steps mostly reject but can jump modes." onChange={setProposalSd} />
        </div>
        <Readouts columns={4} items={[
          { label: 'This chain vs truth', value: `accept ${(a.main.acceptance * 100).toFixed(0)}% · ESS ${a.main.ess.toFixed(0)} · right mode ${(a.main.rightShare * 100).toFixed(0)}%`, detail: `Truth is 50% in the right mode, mean x = 0; this chain's mean is ${a.main.meanX.toFixed(2)} with ${a.main.switches} mode switches. ESS is for x, whose autocorrelation is dominated by mode residence — that is the honest bottleneck here.` },
          { label: 'Proposal scale sweep', value: a.sweep.map((s) => `sd ${s.sd}: ${(s.acceptance * 100).toFixed(0)}% acc, ESS ${s.ess.toFixed(0)}`).join(' · '), detail: 'Acceptance alone misleads: sd 0.15 accepts 89% and never switches modes; sd 3 accepts 9% and has the best ESS because only mode jumps decorrelate x. The textbook 23% optimum assumes a unimodal Gaussian-like target.' },
          { label: 'Gibbs: 100% acceptance, still slow', value: `ESS ${a.gibbs.hi.ess.toFixed(0)} at rho 0.95 vs ${a.gibbs.lo.ess.toFixed(0)} at rho 0`, detail: 'Exact conditionals accept every draw, yet correlation makes the chain crawl along the ridge: 4,000 draws worth about 164 independent ones. Acceptance rate is not efficiency.' },
          { label: 'HMC: near-perfect, still trapped', value: `accept ${(a.hmc.fine.acceptance * 100).toFixed(1)}% · switches ${a.hmc.fine.switches}`, detail: `Leapfrog energy error median ${a.hmc.fine.medianEnergyError.toFixed(3)} at step 0.12, ${a.hmc.coarse.medianEnergyError.toFixed(2)} at step 0.7 where acceptance falls to ${(a.hmc.coarse.acceptance * 100).toFixed(0)}%. Gradients fix geometry within a mode; they do not cross a deep valley.` },
        ]} />
        <Readouts columns={3} items={[
          { label: 'R-hat needs dispersed starts', value: `same-side ${a.trapped.rHat.toFixed(3)} · dispersed ${a.dispersed.rHat.toFixed(2)}`, detail: 'Four chains all started in the left mode agree beautifully (R-hat about 1.01) while missing half the posterior. Starts dispersed across modes give R-hat about 5. R-hat compares chains; it cannot see a mode no chain visited.' },
          { label: 'Thinning creates nothing', value: `ESS ${a.thinning.fullEss.toFixed(1)} → ${a.thinning.thinnedEss.toFixed(1)} keeping ${a.thinning.kept}`, detail: 'Keeping every 10th draw preserves ESS almost exactly here and discards information in general. Thin for storage, never for accuracy; more draws beat fewer, cleaner-looking ones.' },
          { label: 'Burn-in is real', value: `early mean ${a.burn.earlyMean.toFixed(2)} · late ${a.burn.lateMean.toFixed(2)}`, detail: 'Started at (-6, 4) in the tail, the first 200 draws average far from the true mean 0. Discard a warmup, or better, start dispersed and let R-hat judge.' },
        ]} />
        <Formula lines={[
          'accept with prob min(1, exp(log p(x′) − log p(x))) for symmetric proposals',
          'ESS = n / (1 + 2 Σ ρ_k), Monte Carlo error of the mean ≈ sd / √ESS',
          'Gibbs: x | y ~ N(ρy, 1 − ρ²) for a correlated standard Gaussian',
          'HMC: leapfrog on H = −log p(q) + ½‖p‖², accept with prob min(1, exp(−ΔH))',
        ]} />
        <Note tone="accent" label="Check" title="Four chains, R-hat = 1.01, acceptance 90%, trace looks settled. Is the posterior mean trustworthy?">
          <p>{showAnswer
            ? 'Not necessarily — that is exactly the same-side trapping case above: all four chains started in one mode, agree with each other, and miss half the mass. High acceptance just means small steps. Disperse the starts, check mode visits against what the target could contain, and report ESS beside every estimate.'
            : 'Compare the same-side and dispersed R-hat readouts, and the sd 0.15 sweep row, before answering.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../bayes-rule-ml">Bayes rule</a>, <a href="../gaussian-processes">Gaussian processes</a> and{' '}
          <a href="../sampling-confidence-intervals">confidence intervals</a>.
        </p>
      </Plate>
    </div>
  );
}
