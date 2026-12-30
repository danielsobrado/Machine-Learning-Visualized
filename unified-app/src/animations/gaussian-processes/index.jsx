import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { buildGpLab } from './gpModel.js';

const W = 720;
const H = 300;
const PAD = 36;
const xScale = (x) => PAD + x * (W - 2 * PAD);
const yScale = (y) => H / 2 - y * 92;
const path = (grid, values) => grid.map((g, i) => `${i === 0 ? 'M' : 'L'}${xScale(g).toFixed(1)},${yScale(values[i]).toFixed(1)}`).join(' ');

export default function GaussianProcesses() {
  const [kernel, setKernel] = useState('rbf');
  const [lengthscale, setLengthscale] = useState(0.15);
  const [noise, setNoise] = useState(0.05);
  const [signal, setSignal] = useState(1);
  const [acquisition, setAcquisition] = useState('ei');
  const [showAnswer, setShowAnswer] = useState(false);
  const a = useMemo(
    () => buildGpLab({ kernel, lengthscale, noise, signal, acquisition }),
    [kernel, lengthscale, noise, signal, acquisition],
  );
  const band = `${path(a.grid, a.mean.map((m, i) => m + 1.96 * a.sd[i]))} ${a.grid.slice().reverse().map((g, j) => {
    const i = a.grid.length - 1 - j;
    return `L${xScale(g).toFixed(1)},${yScale(a.mean[i] - 1.96 * a.sd[i]).toFixed(1)}`;
  }).join(' ')} Z`;
  const eiMax = Math.max(...a.ei, 1e-9);
  const eiPath = a.grid.map((g, i) => `${i === 0 ? 'M' : 'L'}${xScale(g).toFixed(1)},${(H - 14 - (a.ei[i] / eiMax) * 52).toFixed(1)}`).join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate label="Gaussian processes" title="The band is the model; the band decides where to look"
        note="Exact GP posterior (Cholesky) on a known ground-truth function, six observations, zero prior mean. The dashed curve is the truth the model never sees except at the observed points. Neighbours: bayes-rule-ml, uncertainty-estimation, optimization.">
        <Steps items={[
          { title: 'Prior over functions', body: 'A kernel says how fast values decorrelate with distance. Lengthscale is that distance; signal is the prior sd.', pass: true },
          { title: 'Condition on data', body: 'Bayes for functions: posterior mean is a kernel-weighted blend of observations, posterior sd shrinks near them.', pass: true },
          { title: 'Marginal likelihood', body: `Scores the hyperparameters by how probable the observations were before seeing them. Currently ${a.logMarginal.toFixed(2)}.`, pass: true },
          { title: 'Acquisition', body: 'Expected improvement prices mean and sd together, so unexplored regions can beat known-good ones.', pass: true },
        ]} />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="GP posterior mean and 95 percent band against the true function, with expected improvement along the bottom">
          <path d={band} fill="#3f9fd0" opacity="0.22" />
          <path d={path(a.grid, a.truth)} fill="none" stroke="#7a3f36" strokeWidth="1.6" strokeDasharray="5 4" />
          <path d={path(a.grid, a.mean)} fill="none" stroke="#234b8f" strokeWidth="2.4" />
          <path d={eiPath} fill="none" stroke="#b03060" strokeWidth="1.8" />
          {a.xs.map((x, i) => (
            <circle key={x} cx={xScale(x)} cy={yScale(a.ys[i])} r="4.5" fill="#1f1f1f" />
          ))}
          <line x1={xScale(a.nextX)} y1={18} x2={xScale(a.nextX)} y2={H - 14} stroke="#b03060" strokeWidth="1.2" strokeDasharray="3 3" />
          <text x={PAD} y={20} fontSize="12" fill="#334155">posterior mean, 95% band, truth dashed, EI in magenta at the bottom</text>
          <text x={Math.min(xScale(a.nextX) + 6, W - 150)} y={34} fontSize="12" fill="#b03060">next x = {a.nextX.toFixed(2)}</text>
        </svg>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Kernel
            <select value={kernel} onChange={(event) => setKernel(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="rbf">RBF (infinitely smooth)</option>
              <option value="matern52">Matérn 5/2 (twice differentiable)</option>
              <option value="matern12">Matérn 1/2 (rough)</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Acquisition
            <select value={acquisition} onChange={(event) => setAcquisition(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="ei">Expected improvement</option>
              <option value="lcb">Lower confidence bound (κ=2)</option>
            </select>
          </label>
          <Slider label="Lengthscale ℓ" value={lengthscale} min={0.02} max={0.8} step={0.01} format={(v) => v.toFixed(2)} help="How far one observation's influence reaches." onChange={setLengthscale} />
          <Slider label="Noise sd σn" value={noise} min={0} max={0.4} step={0.01} format={(v) => v.toFixed(2)} help="Zero interpolates exactly; noise lets the mean miss observations." onChange={setNoise} />
          <Slider label="Signal sd σf" value={signal} min={0.3} max={2} step={0.05} format={(v) => v.toFixed(2)} help="Prior sd far from any data." onChange={setSignal} />
        </div>
        <Readouts columns={4} items={[
          { label: 'Measured against ground truth', value: `RMSE ${a.rmse.toFixed(3)} · 95% coverage ${(a.coverage95 * 100).toFixed(0)}%`, detail: 'Coverage is the share of the grid where the truth lies inside the 95% band. A good GP is not just close on average; its band must contain the truth about as often as it claims. Push ℓ to 0.8 and coverage collapses: the model is confidently wrong. Push ℓ to 0.02 and coverage is 100% with terrible RMSE: honestly ignorant.' },
          { label: 'Marginal likelihood picks ℓ', value: `log p(y) = ${a.logMarginal.toFixed(2)}`, detail: 'It peaks near ℓ = 0.15 here. Too small and each point is a surprise the prior cannot explain from its neighbours; too large and the smooth prior calls the observed wiggles almost impossible. The complexity penalty is automatic — no validation set needed, but the kernel family is still your choice.' },
          { label: 'Next evaluation', value: `x = ${a.nextX.toFixed(2)} · mean ${a.nextMean.toFixed(2)} · sd ${a.nextSd.toFixed(2)}`, detail: `Best observed so far is ${a.best.toFixed(2)}; the truth at the chosen x is ${a.nextTruth.toFixed(2)}. EI pays for sd as well as a low mean: a point with mean 0 and sd 1 has EI 0.35 against an incumbent of −0.1, beating a certain improvement of 0.1. That is exploration priced, not bolted on.` },
          { label: 'BO vs random, paired', value: `regret ${a.bo.boRegret.toFixed(3)} vs ${a.bo.randomRegret.toFixed(3)}`, detail: `Same seeded starts, same ${a.bo.budget}-evaluation budget, ${a.bo.seeds} seeds, regret against the true minimum ${a.bo.trueMin.toFixed(2)}. At the default ℓ BO essentially finds the optimum. Set ℓ = 0.8 and BO regret rises above random search: a misspecified surrogate explores worse than chance, confidently.` },
        ]} />
        <Readouts columns={3} items={[
          { label: 'Far from data, the prior returns', value: 'sd → σf, mean → 0', detail: 'With observations clustered at the left, posterior sd at x = 0.95 is 1.000 — the full prior. The band is not a confidence interval shrinking with n; it is distance-aware. That is what makes GPs honest about extrapolation where a fitted polynomial is not.' },
          { label: 'Noise vs interpolation', value: 'sd at an observed x ≈ σn', detail: 'At σn = 0 the posterior passes through every observation with sd 0 there. At σn = 0.3 the sd at an observed point is about 0.28 and the mean misses the observation. Claiming σn = 0 for noisy measurements forces the function through noise and shrinks the band everywhere.' },
          { label: 'The cubic wall', value: 'n = 10,000 costs 1,000× n = 1,000', detail: 'Exact inference factorises an n×n covariance: about n³/3 flops and n² memory. Ten times the data is a thousand times the factorisation. Past roughly 10⁴ points you need inducing points, local experts or structure — approximations whose own error then needs pricing.' },
        ]} />
        <Formula lines={[
          'k(x, x′) = σf² exp(−(x−x′)² / 2ℓ²) for RBF; Matérn kernels trade smoothness for realism',
          'μ* = K*ᵀ (K + σn²I)⁻¹ y,   σ*² = k(x*, x*) − K*ᵀ (K + σn²I)⁻¹ K*',
          'log p(y) = −½ yᵀ(K + σn²I)⁻¹y − ½ log|K + σn²I| − (n/2) log 2π',
          'EI(x) = (f_best − μ) Φ(z) + σ φ(z), z = (f_best − μ)/σ, for minimisation',
        ]} />
        <Note tone="accent" label="Check" title="Your GP has 95% coverage of 100% on held-out points but much worse RMSE than a rival with 90% coverage. Is yours better calibrated?">
          <p>{showAnswer
            ? 'No. Coverage above nominal means the band is too wide — here that is the ℓ = 0.02 failure: the model forgets between points, so it is ignorant everywhere and the truth falls inside a huge band. Calibration means coverage near the claimed level with the narrowest band; a band that contains everything by saying nothing has not earned its coverage.'
            : 'Compare the ℓ = 0.02 and ℓ = 0.15 readouts before answering.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../bayes-rule-ml">Bayes rule</a>, <a href="../uncertainty-estimation">uncertainty estimation</a> and{' '}
          <a href="../optimization">optimization</a>.
        </p>
      </Plate>
    </div>
  );
}
