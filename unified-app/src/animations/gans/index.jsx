import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Steps } from '../_shared/notebook';
import {
  MODES, NEAR_RADIUS, buildGanLab, generatorGradientScale, trainGan,
} from './ganModel.js';

const fmt = (v, d = 3) => v.toFixed(d);
const pct = (v, d = 0) => `${(v * 100).toFixed(d)}%`;

const REGIME_LABELS = {
  balanced: 'Balanced, non-saturating loss, 1 discriminator step',
  saturating: 'Saturating loss, 1 discriminator step',
  collapsed: 'Discriminator-heavy, 5 discriminator steps (collapse)',
  'wgan-gp': 'WGAN-GP critic, 5 critic steps, gradient penalty',
};

export default function Gans() {
  const [regime, setRegime] = useState('collapsed');
  const [seed, setSeed] = useState(7);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildGanLab, []);
  const run = useMemo(
    () => (seed === 7 ? lab.regimes[regime] : trainGan(regime, { seed })),
    [lab, regime, seed],
  );
  const { balanced, saturating, collapsed } = lab.regimes;
  const wgan = lab.regimes['wgan-gp'];
  const starve = lab.starvation;

  const W = 720;
  const H = 380;
  const cx = 210;
  const cy = H / 2;
  const scale = 62;
  const px = (x) => cx + x * scale;
  const py = (y) => cy - y * scale;
  const nearMode = (x) => MODES.some(
    (m) => Math.hypot(x[0] - m[0], x[1] - m[1]) < NEAR_RADIUS,
  );

  const regimeText = Object.entries(lab.regimes)
    .map(([name, r]) => `${name}: ${r.covered}/8 modes, ${pct(r.nearFrac)} on a mode, mode JS ${fmt(r.modeJs, 4)}`)
    .join(' · ');
  const fidText = Object.entries(lab.fidByRegime)
    .map(([name, f]) => `${name} xy ${fmt(f.xy, 4)}, radius ${fmt(f.radius, 4)}`)
    .join(' · ');
  const fidSizeText = lab.fidSizes
    .map((row) => `n=${row.n}: ${fmt(row.fid, 4)}`)
    .join(' · ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="GANs"
        title="Precision is not coverage"
        note="Planted toy with known ground truth: the data are eight equal Gaussian modes on a ring of radius 2 (sigma 0.12), so coverage and precision are measured, not judged from samples. The generator (latent 2 to 16 tanh to 2) and discriminator (2 to 16 tanh to 1) are real small networks trained by Adam in the page model, batch 64, 3000 generator steps, learning rate 0.003, seed 7 unless you change it. That is a disclosed toy: no images, no convolutions, and the mode structure is planted so the failure modes can be counted. Every regime shares the seed, initialisation, data and latent streams and budget unless the regime itself is the intervention. Neighbours: the VAE lesson (likelihood bound instead of a game), diffusion basics and flow matching (learn a denoising or velocity field instead of a discriminator)."
      >
        <Steps items={[
          { title: 'Two networks, one game', body: 'The discriminator maximises log D(x) + log(1 - D(G(z))); the generator minimises the same value. For a fixed generator the best discriminator is D* = p_data/(p_data + p_g), and the game value becomes -log 4 + 2 JS(p_data || p_g): at the optimum p_g = p_data, D = 1/2 everywhere and the value is -log 4.', pass: true },
          { title: 'The original generator loss saturates', body: 'Minimising log(1 - D(G(z))) gives a gradient proportional to D(G(z)) itself, so exactly when the discriminator is confident and the generator most needs to learn, the gradient vanishes. The non-saturating loss -log D(G(z)) keeps gradient near 1 there. Measured below on frozen networks and in full training.', pass: true },
          { title: 'Mode collapse: precision up, coverage down', body: 'Train the discriminator five steps per generator step and it outruns the generator, which retreats to the modes it can already fake. Here four alternating modes survive, samples land on a mode more often than the balanced run, and half the distribution is simply missing. Sample grids look great; coverage is the casualty.', pass: true },
          { title: 'Wasserstein critic with gradient penalty', body: 'WGAN replaces the probability with a critic score whose gap estimates earth-mover distance, kept roughly 1-Lipschitz by penalising gradient norms away from 1 on interpolates. At the same seed and budget as the collapsed run it recovers all eight modes, at lower precision. Stabilisation trades, it does not magic.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Generated samples for the ${regime} regime against the eight planted modes: ${run.covered} of 8 modes covered`}>
          {MODES.map((m, k) => (
            <g key={k}>
              <circle cx={px(m[0])} cy={py(m[1])} r={NEAR_RADIUS * scale} fill="none" stroke="#94a3b8" strokeDasharray="3 3" />
              <circle cx={px(m[0])} cy={py(m[1])} r="3" fill="#1e3a5f" />
            </g>
          ))}
          {run.samples.slice(0, 500).map((x, i) => (
            <circle key={i} cx={px(x[0])} cy={py(x[1])} r="2.2"
              fill={nearMode(x) ? '#0f766e' : '#be123c'} opacity="0.55" />
          ))}
          <text x="24" y="24" fontSize="13" fontWeight="600" fill="#1e3a5f">
            {`${REGIME_LABELS[regime]} (seed ${seed})`}
          </text>
          <text x="24" y={H - 14} fontSize="12" fill="#475569">
            {`Dashed rings are the planted modes. Teal landed on a mode, rose did not: ${run.covered}/8 covered, ${pct(run.nearFrac)} on a mode.`}
          </text>
          {run.shares.map((share, k) => {
            const bx = 470;
            const by = 52 + k * 38;
            return (
              <g key={k}>
                <text x={bx} y={by + 4} fontSize="12" fill="#475569">{`mode ${k}`}</text>
                <rect x={bx + 52} y={by - 8} width={Math.min(share / 0.25, 1) * 150} height="14" fill={share >= 0.02 ? '#0f766e' : '#be123c'} />
                <line x1={bx + 52 + (0.125 / 0.25) * 150} y1={by - 12} x2={bx + 52 + (0.125 / 0.25) * 150} y2={by + 10} stroke="#1e3a5f" strokeWidth="1.6" />
                <text x={bx + 210} y={by + 4} fontSize="12" fill="#475569">{pct(share, 1)}</text>
              </g>
            );
          })}
          <text x="470" y="34" fontSize="12" fontWeight="600" fill="#1e3a5f">Share per mode (tick is the true 12.5%)</text>
        </svg>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            Regime (same seed, streams and budget unless the regime is the change)
            <select value={regime} onChange={(e) => setRegime(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2">
              {Object.entries(REGIME_LABELS).map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Seed (retrains the selected regime; comparison readouts stay at seed 7)
            <select value={seed} onChange={(e) => setSeed(Number(e.target.value))}
              className="rounded-lg border border-slate-300 px-3 py-2">
              <option value={7}>7 (shipped)</option>
              <option value={11}>11</option>
              <option value={23}>23</option>
            </select>
          </label>
        </div>

        <Readouts columns={3} items={[
          {
            label: `Selected run: ${regime}, seed ${seed}`,
            value: `${run.covered}/8 modes covered · ${pct(run.nearFrac, 1)} of samples on a mode · mean distance to nearest mode ${fmt(run.meanDist)} · mode JS ${fmt(run.modeJs, 4)} nats · D(real) ${fmt(run.dReal)} · D(fake) ${fmt(run.dFake)}`,
            detail: 'Coverage counts modes holding at least 2% of samples against a true 12.5% each; on-mode share is precision. Read them together: the collapsed run beats the balanced run on precision (86% against 77%) while covering half the modes, which is why sample quality alone cannot certify a generator. D(fake) near 1/2 is necessary at the optimum, not sufficient: a generator on half the modes can still fool a discriminator that has stopped looking elsewhere.',
          },
          {
            label: 'All four regimes at shipped settings (seed 7)',
            value: regimeText,
            detail: `Balanced training covers 8/8 with shares ${balanced.shares.map((s) => pct(s, 1)).join(', ')} against a true 12.5% each and D(fake) ${fmt(balanced.dFake)}, near the 1/2 the theory promises. The saturating run also reaches 8/8 by the 2% rule but with uneven shares, only ${pct(saturating.nearFrac)} on a mode and mode JS fifty times larger. Discriminator-heavy training drops to 4/8. WGAN-GP at that same heavy budget is back to 8/8.`,
          },
          {
            label: 'Minimax value and Jensen-Shannon, exactly',
            value: `uniform truth vs generator on half the modes at double weight: JS ${fmt(lab.halfModes.js, 4)} nats, game value ${fmt(lab.halfModes.value, 4)} (optimum -log 4 = ${fmt(-Math.log(4), 4)}, disjoint supports JS = log 2 = ${fmt(Math.log(2), 4)}, value 0)`,
            detail: 'With D* = p_data/(p_data + p_g) plugged in, the value is -log 4 + 2 JS. On the half-modes distribution D* is 1/3 on covered modes and 1 on dropped modes: a perfect discriminator would point straight at the missing modes. Real discriminators are finite, trained against a moving generator, and saturate, which is why the equilibrium argument does not prevent collapse in practice. JS also saturates at log 2 for disjoint supports, giving no gradient signal about how far apart they are; that is the gap Wasserstein distance fills.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Saturating vs non-saturating generator loss',
            value: `gradient scale at D(fake) = 0.01: saturating ${fmt(generatorGradientScale(0.01, 'saturating'), 2)}, non-saturating ${fmt(generatorGradientScale(0.01, 'nonsaturating'), 2)} · measured on frozen initial generator with discriminator trained 300 steps against it: D(fake) ${fmt(starve.dFake)}, generator gradient norm saturating ${fmt(starve.saturatingNorm)} vs non-saturating ${fmt(starve.nonsaturatingNorm)} (${fmt(starve.ratio, 1)}x)`,
            detail: `The derivative of log(1 - D) with respect to the logit has magnitude D, so confidence starves the generator; -log D has magnitude 1 - D. In full training at the same seed and budget the saturating run ends at ${pct(saturating.nearFrac)} on a mode with mode JS ${fmt(saturating.modeJs, 4)}, against ${pct(balanced.nearFrac)} and ${fmt(balanced.modeJs, 4)} non-saturating. The non-saturating loss is not the minimax objective any more; it is the same fixed point with usable gradients, which is why everyone trains it.`,
          },
          {
            label: 'Mode collapse measured, and WGAN-GP against it fairly',
            value: `collapsed (5 D steps): ${collapsed.covered}/8 modes, shares ${collapsed.shares.map((s) => pct(s, 1)).join(', ')}, ${pct(collapsed.nearFrac)} on a mode, D(fake) ${fmt(collapsed.dFake)} · WGAN-GP (5 critic steps, same seed, steps, batch, learning rate): ${wgan.covered}/8 modes, ${pct(wgan.nearFrac)} on a mode, mode JS ${fmt(wgan.modeJs, 4)} vs ${fmt(collapsed.modeJs, 4)}`,
            detail: 'The collapse is not noisy samples; it is clean samples from half the distribution, alternating modes dropped. WGAN-GP recovers coverage because the critic gap keeps giving directional signal even when supports barely overlap, and the gradient penalty stops the critic sharpening without bound. The trade is precision: 63% on a mode against 86% collapsed, more bridge samples between modes. Penalty weight matters at this scale: lambda 1 is shipped here, the paper lambda 10 over-constrains this small critic. No stabiliser is a guarantee; change the seed above and coverage moves.',
          },
          {
            label: 'FID on this toy, and why it misleads',
            value: `Gaussian FID at n=4000, raw xy features and radius-only features: ${fidText} · real against real, xy: ${fidSizeText}`,
            detail: 'FID fits one Gaussian to features of real and generated samples. Here it ranks the collapsed generator (0.0118) ahead of WGAN-GP (0.0183) although collapsed misses half the modes and WGAN-GP covers all eight: moment matching rewards precision and penalises bridge samples more than missing modes. Radius-only features are blinder still, since a collapsed ring matches the radius distribution. And real-against-real FID is 0.080 at n=50 against 0.0033 at n=5000, larger than every regime gap above, so FIDs at different sample sizes are not comparable. Real FID inherits both limits from its Inception features and sample count; report n, and pair it with a coverage measure.',
          },
        ]}
        />
        <Formula lines={[
          'Game: min_G max_D E_x[log D(x)] + E_z[log(1 - D(G(z)))]',
          'Optimal discriminator D*(x) = p_data(x) / (p_data(x) + p_g(x)); value = -log 4 + 2 JS(p_data || p_g) nats',
          'Saturating generator loss log(1 - D(G(z))): |d loss / d logit| = D(G(z)); non-saturating -log D(G(z)): 1 - D(G(z))',
          'WGAN-GP critic loss: E[f(fake)] - E[f(real)] + lambda E[(||grad f(xhat)|| - 1)^2], xhat on real-fake interpolates; generator loss -E[f(fake)]',
          'Coverage here: share of generated samples within 0.45 of each planted mode (truth 12.5% each); covered means share at least 2%',
          'FID: ||mu_r - mu_g||^2 + tr(Sigma_r + Sigma_g - 2 (Sigma_r Sigma_g)^(1/2)) on chosen features',
        ]}
        />
        <Note tone="accent" label="Check" title="Your GAN samples look sharper than last week and FID improved, but a teammate suspects mode collapse. What do you measure?">
          <p>{showAnswer
            ? 'Coverage against something that knows the modes: cluster or class shares in generated samples against the data, precision and recall for distributions, or nearest-neighbour distances both ways. On this page the collapsed run is sharper by the on-mode share (86% against 77% balanced) and its FID (0.0118) beats the full-coverage WGAN-GP run (0.0183), while covering 4 of 8 modes with shares near 20% on survivors and under 2% on the rest. FID at a stated n and sample grids cannot rule collapse out; a per-mode share table can. Fixes to try, in order: rebalance discriminator and generator steps or learning rates (TTUR), non-saturating loss if not already used, then a Wasserstein critic with gradient penalty or spectral normalisation, checking coverage after each, not just FID.'
            : 'Ask what fraction of the data distribution the samples cover, not only how clean each sample looks.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../vae">variational autoencoder</a>,{' '}
          <a href="../diffusion-basics">diffusion basics</a> and{' '}
          <a href="../flow-matching">flow matching</a>: three other answers to
          learning a distribution, none of them a game against a discriminator.
        </p>
      </Plate>
    </div>
  );
}
