import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  TOY, buildFlowLab, createRandom, flowForward, gaussian, trainFlow,
} from './flowModel.js';

const fmt = (v, d = 3) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));
const pct = (v, d = 2) => `${(v * 100).toFixed(d)}%`;
const DEPTHS = [2, 4, 8];

export default function NormalizingFlows() {
  const [depthIndex, setDepthIndex] = useState(1);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildFlowLab, []);
  const depth = DEPTHS[depthIndex];
  const row = lab.byDepth[depthIndex];
  const [d2, d4, d8] = lab.byDepth;
  const coupling = lab.cost.rows[0];
  const maf = lab.cost.rows[1];
  const iaf = lab.cost.rows[2];

  // Seeded particles and a warped grid through the selected trained flow:
  // the same base draws at every depth, so depth is the only difference.
  const picture = useMemo(() => {
    const flow = trainFlow({ layers: depth, width: 8 });
    const random = createRandom(4242);
    const particles = Array.from({ length: 700 }, () => (
      flowForward(flow, [gaussian(random), gaussian(random)]).x
    ));
    const gridLines = [];
    for (let g = -2.4; g <= 2.401; g += 0.6) {
      const vertical = [];
      const horizontal = [];
      for (let t = -2.7; t <= 2.701; t += 0.15) {
        vertical.push(flowForward(flow, [g, t]).x);
        horizontal.push(flowForward(flow, [t, g]).x);
      }
      gridLines.push(vertical, horizontal);
    }
    return { particles, gridLines };
  }, [depth]);

  const xScale = (x) => 360 + x * 105;
  const yScale = (y) => 150 - y * 62;
  const clampX = (x) => Math.max(-3.3, Math.min(3.3, x));
  const clampY = (y) => Math.max(-2.2, Math.min(2.2, y));
  const linePoints = (line) => line
    .map(([x, y]) => `${xScale(clampX(x)).toFixed(1)},${yScale(clampY(y)).toFixed(1)}`)
    .join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Normalizing flows: exact-likelihood generative modelling"
        title="Exact likelihood, and the bridge it cannot remove"
        note={`Exact seeded toy, honestly disclosed: the target is a planted equal mixture of two Gaussians at (+/-${TOY.modeX}, 0) with sd ${TOY.modeSd}, so its density, entropy (${fmt(d8.entropy)} nats) and bridge-strip mass (${pct(d8.bridgeTarget)} in |x| < ${TOY.bridgeHalfWidth}) are known exactly by quadrature. The model is a real affine coupling flow (RealNVP-style, conditioner width 8, scale bounded by ${TOY.scaleBound}) trained by hand-derived backprop on the forward KL, computed by quadrature over the known target (${lab.quadrature.points} grid points keeping ${pct(lab.quadrature.massKept, 1)} of the mass, ${TOY.epochs} Adam epochs, seed ${TOY.seed}). Quadrature training is a toy luxury -- a real flow trains on samples, estimating the same objective -- but the density, invertibility, bridge and cost numbers are the real mechanism. An untrained flow here is exactly the identity (output weights start at zero), KL ${fmt(lab.untrained.kl)}; the moment-matched single Gaussian scores KL ${fmt(lab.baseline.kl)} with ${pct(lab.baseline.bridge, 1)} bridge mass. Neighbours: VAE (bound, not exact), GANs (no density at all), energy-based models (density up to a missing normaliser), flow matching (learns a velocity field, density by ODE).`}
      >
        <Steps items={[
          { title: 'Change of variables: density without a normaliser', body: `A flow is an invertible map f from a base Gaussian z to data x = f(z). Invertibility turns the density into bookkeeping: log p(x) = log p_z(f^-1(x)) + log|det J of f^-1 at x|. No partition function (the energy-based neighbour's missing Z), no variational bound (the VAE neighbour's ELBO gap), no discriminator pretending to be a density (the GAN neighbour). The price is that f must stay invertible with a cheap Jacobian determinant, and that constraint shapes everything below. On this toy the claim is checkable end to end: the trained depth-8 density integrates to ${fmt(d8.integral, 6)} by quadrature, round-trip inversion error is below 1e-14, and the analytic log-det matches a finite-difference Jacobian determinant to ${lab.verification.maxLogDetError.toExponential(1)}. Exact means exact -- and it still does not mean the samples are clean, which is the rest of the lesson.`, pass: true },
          { title: 'Coupling layers: triangular Jacobians, half the dims untouched', body: `An affine coupling layer splits the coordinates: one part passes through untouched, the other is scaled and shifted by s and t computed from the untouched part, x_a = z_a * exp(s(z_b)) + t(z_b). The Jacobian is triangular, so its determinant is the product of the diagonal: log|det| is just the sum of s over transformed coordinates, however complicated the conditioner network is. Inversion is equally cheap because z_b is already known when undoing the layer. The catch is in the name: half the coordinates do not move in any given layer, so layers must alternate masks or permute coordinates between them. Skip that and the model cannot even change the untouched marginal: the fixed-mask ablation below (same depth 4, same width, mask never alternates) keeps the y marginal exactly N(0, 1) against a target sd of ${TOY.modeSd} and stalls at KL ${fmt(lab.fixedMask.kl)} with ${pct(lab.fixedMask.bridge, 1)} bridge mass, against KL ${fmt(d4.kl)} alternating. Alternation is not a detail; it is where the expressiveness lives.`, pass: true },
          { title: 'Training is forward KL, so the flow covers modes', body: `Maximum likelihood on data from the target minimises KL(target || flow), the forward direction. Forward KL is mode-covering: wherever the target has mass, the flow is punished heavily for having little, so it spreads to cover both modes rather than picking one. Measured here, samples split ${pct(d2.leftShare, 1)} / ${pct(d4.leftShare, 1)} / ${pct(d8.leftShare, 1)} left at depths 2/4/8 against a true 50% -- no mode is dropped at any depth, the opposite failure from the GAN neighbour's collapse to 4 of 8 modes. Covering has its own cost: mass smeared where the target has almost none, which forward KL prices only weakly because the target density there is tiny. That asymmetry -- punished for missing mass, barely punished for extra mass in empty regions -- is exactly what the bridge measures.`, pass: true },
          { title: 'Topology: one connected base, two modes, a forced bridge', body: `The base Gaussian has one connected region of high density; the target has two, separated by a valley where density at the centre is over 100x below the mode density. A continuous invertible map cannot tear one region into two: the image of the connected base support is connected, so some probability mass must travel through the valley. That mass is the bridge. Measured as flow mass in the strip |x| < ${TOY.bridgeHalfWidth}, where the target keeps only ${pct(d8.bridgeTarget)}: depth 2 leaves ${pct(d2.bridge)} there, depth 4 ${pct(d4.bridge)}, depth 8 ${pct(d8.bridge)} -- still above target, and the density at the exact centre is ${fmt(d2.centreRatio, 1)}x / ${fmt(d4.centreRatio, 1)}x / ${fmt(d8.centreRatio, 1)}x the target's. Depth thins the bridge by stretching the map harder near the valley (large |s|, sharp conditioners), which is also why deep flows can be numerically touchy: the same stretching that empties the bridge amplifies errors. Drag the depth slider and watch the rose particles in the strip thin out but not vanish.`, pass: true },
          { title: 'Likelihood and sample quality are different measurements', body: `Depth 8 reaches KL ${fmt(d8.kl, 4)} nats -- expected log-likelihood ${fmt(d8.expectedLogLik)} against the target entropy bound ${fmt(-d8.entropy)} -- a likelihood most generative models would celebrate. Its centre density is still ${fmt(d8.centreRatio, 1)}x too high and ${pct(d8.lowDensityShare, 1)} of its samples land where target density is below 0.02. Depth 2 is the sharper warning: KL ${fmt(d2.kl)} looks respectable next to the Gaussian baseline's ${fmt(lab.baseline.kl)}, yet ${pct(d2.bridge)} of its mass sits in a strip the target nearly empties and ${pct(d2.lowDensityShare, 1)} of samples are low-density. Width tells the same story from the other side: narrowing the conditioner from 8 to 4 at depth 4 worsens KL (${fmt(lab.narrow.kl)} vs ${fmt(d4.kl)}) and centre ratio (${fmt(lab.narrow.centreRatio, 1)}x vs ${fmt(d4.centreRatio, 1)}x) while bridge mass barely moves (${pct(lab.narrow.bridge)} vs ${pct(d4.bridge)}). Width buys likelihood, depth buys topology. Report bridge or low-density sample share beside likelihood, or the bridge hides inside a good score.`, pass: true },
          { title: 'Coupling vs autoregressive: which direction pays sequentially', body: `Autoregressive flows factorise per coordinate, x_i given x_<i, with a masked conditioner emitting every s_i, t_i at once. That buys expressive per-dimension conditionals, but one direction goes sequential. Priced at D = ${lab.cost.dims}, conditioner width ${lab.cost.width}, ${lab.cost.layers} layers (convention in the readout): coupling runs ${coupling.densityPasses} sequential conditioner passes for density and ${coupling.samplePasses} for sampling with ${coupling.params.toLocaleString()} parameters; density-first autoregressive (MAF) matches density at ${maf.densityPasses} passes but sampling takes ${maf.samplePasses} sequential passes; sample-first (IAF) mirrors it, ${iaf.samplePasses} to sample and ${iaf.densityPasses} for density, both at ${maf.params.toLocaleString()} parameters. So the choice is which operation your application does more: likelihood training and scoring favour MAF or coupling, fast generation favours IAF or coupling, and coupling is the compromise that is parallel both ways at the cost of half the dims idling per layer. Flow matching, the diffusion-suite neighbour, sidesteps invertibility per layer by integrating an ODE -- density then costs a trace estimate along the trajectory instead of one triangular determinant.`, pass: true },
        ]}
        />
        <svg viewBox="0 0 720 300" className="w-full" role="img"
          aria-label={`Seeded particles pushed through the depth ${depth} coupling flow into two modes at plus and minus ${TOY.modeX}; rose particles sit in the bridge strip between modes, bridge mass ${pct(row.bridge)} against target ${pct(row.bridgeTarget)}`}>
          <rect x={xScale(-TOY.bridgeHalfWidth)} y={yScale(2.2)}
            width={xScale(TOY.bridgeHalfWidth) - xScale(-TOY.bridgeHalfWidth)}
            height={yScale(-2.2) - yScale(2.2)} fill="#e11d48" opacity="0.07" />
          {picture.gridLines.map((line, i) => (
            <polyline key={i} points={linePoints(line)} fill="none" stroke="#94a3b8" strokeWidth="0.7" opacity="0.5" />
          ))}
          {[-TOY.modeX, TOY.modeX].map((mx) => (
            <ellipse key={mx} cx={xScale(mx)} cy={yScale(0)} rx={TOY.modeSd * 105} ry={TOY.modeSd * 62}
              fill="none" stroke="#b45309" strokeWidth="1.6" strokeDasharray="4 3" />
          ))}
          {picture.particles.map(([x, y], i) => (
            <circle key={i} cx={xScale(clampX(x))} cy={yScale(clampY(y))} r="2"
              fill={Math.abs(x) < TOY.bridgeHalfWidth ? '#e11d48' : (x < 0 ? '#2563eb' : '#059669')}
              opacity="0.55" />
          ))}
          <text x="40" y="22" fontSize="12.5" fill="#334155">
            {`Depth ${depth} flow: warped base grid and 700 seeded particles (same base draws at every depth)`}
          </text>
          <text x={xScale(0) - 52} y={yScale(-2.05)} fontSize="11.5" fill="#e11d48">
            {`bridge strip |x| < ${TOY.bridgeHalfWidth}`}
          </text>
          <text x="40" y="290" fontSize="12.5" fill="#334155">
            {`Dashed ellipses are the planted modes (1 sd). Rose particles are bridge samples: ${pct(row.bridge)} of mass here, target ${pct(row.bridgeTarget)}.`}
          </text>
        </svg>

        <ControlBench label="Flow bench">
          <Slider label="Coupling layers (depth)" value={depthIndex} min={0} max={2} step={1}
            onChange={(v) => setDepthIndex(Math.round(v))} format={(v) => `${DEPTHS[Math.round(v)]}`}
            help="Same seed, same base draws: depth alone thins the bridge from 5.05% to 0.85%." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Depth ${depth} against exact target (quadrature)`,
            value: `KL ${fmt(row.kl, 4)} nats, expected log-lik ${fmt(row.expectedLogLik)}, bridge ${pct(row.bridge)} (target ${pct(row.bridgeTarget)}), centre density ${fmt(row.centreRatio, 1)}x target`,
            detail: `Density integrates to ${fmt(row.integral, 6)}; sample bridge share ${pct(row.bridgeSampleShare)} over ${TOY.sampleCount.toLocaleString()} seeded draws agrees with the quadrature mass, and ${pct(row.lowDensityShare, 1)} of samples land below target density 0.02. Left-mode share ${pct(row.leftShare, 1)}: covering, not seeking.`,
          },
          {
            label: 'Depth and width, measured (width 8 unless stated)',
            value: lab.byDepth.map((r) => `L${r.layers}: KL ${fmt(r.kl, 4)}, bridge ${pct(r.bridge)}`).join(' · ')
              + ` · L4 width 4: KL ${fmt(lab.narrow.kl, 4)}, bridge ${pct(lab.narrow.bridge)}`,
            detail: `Untrained identity KL ${fmt(lab.untrained.kl)}, moment-matched Gaussian KL ${fmt(lab.baseline.kl)} with ${pct(lab.baseline.bridge, 1)} bridge, fixed-mask depth 4 KL ${fmt(lab.fixedMask.kl)} with ${pct(lab.fixedMask.bridge, 1)} bridge. Depth moves bridge mass; width moves KL and centre ratio at nearly fixed bridge.`,
          },
          {
            label: 'Exactness verification (depth 8)',
            value: `round-trip error ${lab.verification.maxRoundTrip.toExponential(1)}, analytic vs finite-difference log-det error ${lab.verification.maxLogDetError.toExponential(1)}`,
            detail: 'Checked on a grid spanning both modes and the bridge. This is what exact likelihood means in practice: the reported density is the model density, with no normaliser estimated, no bound, and no sampler in the loop.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: `Cost at D = ${lab.cost.dims}, width ${lab.cost.width}, ${lab.cost.layers} layers`,
            value: lab.cost.rows.map((r) => `${r.name}: ${r.params.toLocaleString()} params, density ${r.densityPasses} passes, sample ${r.samplePasses} passes`).join(' · '),
            detail: 'Convention: one conditioner MLP per layer; coupling reads D/2 dims and emits D outputs, autoregressive reads D (masked) and emits 2D; a pass is one conditioner evaluation and sequential passes are the latency bill. FLOPs counted at 2 per weight: coupling sample and density both about 0.20 MFLOP here, the sequential autoregressive direction about 25.4 MFLOP.',
          },
          {
            label: 'Which family for which job',
            value: 'Density scoring: coupling or MAF · fast sampling: coupling or IAF · no density needed: GAN/diffusion · bound acceptable: VAE',
            detail: 'Flows pay for exact density with invertibility constraints: same dimensionality in and out, triangular or otherwise cheap Jacobians, and the topology tax measured above. If the data lives near a lower-dimensional manifold, a same-dimension invertible map must stretch and compress violently around it -- the bridge problem in high dimensions.',
          },
          {
            label: 'Failure signature to audit',
            value: `good KL with fat bridge: depth 2 KL ${fmt(d2.kl)} yet centre density ${fmt(d2.centreRatio, 1)}x target`,
            detail: 'Forward KL barely prices mass in near-empty regions, so likelihood alone will not warn you. Audit low-density sample share, bridge or between-mode mass, and centre/valley density ratios against any ground truth or held-out density estimate you have.',
          },
        ]}
        />
        <Formula lines={[
          'log p(x) = log p_z(f^-1(x)) + log|det J_{f^-1}(x)|, base z ~ N(0, I), f invertible',
          'Coupling layer: x_a = z_a * exp(s(z_b)) + t(z_b), x_b = z_b; log|det| contribution is sum of s over transformed coordinates',
          'Inverse layer: z_a = (x_a - t(x_b)) * exp(-s(x_b)); s, t from a conditioner on the untouched part',
          `Toy target: 0.5 N((-1.6, 0), 0.45^2 I) + 0.5 N((1.6, 0), 0.45^2 I); entropy ${fmt(d8.entropy)} nats, bridge strip |x| < 0.5 holds ${pct(d8.bridgeTarget)}`,
          `Measured: KL ${fmt(d2.kl)} / ${fmt(d4.kl, 4)} / ${fmt(d8.kl, 4)} and bridge ${pct(d2.bridge)} / ${pct(d4.bridge)} / ${pct(d8.bridge)} at depths 2 / 4 / 8`,
          'Training minimises KL(target || flow) (forward, mode-covering); sampling is one forward pass, density one inverse pass for coupling',
        ]}
        />
        <Note tone="accent" label="Check" title="A flow reaches near-perfect held-out likelihood on two well-separated clusters, yet 5% of its samples land in the empty region between them. A colleague calls the samples proof the likelihood is computed wrong. Who is right?">
          <p>{showAnswer
            ? `The likelihood is almost certainly right and the samples are the topology tax. A continuous invertible map cannot split the connected base support into two disconnected modes, so mass must cross the valley: on the toy, depth 2 already scores KL ${fmt(d2.kl)} nats while leaving ${pct(d2.bridge)} of mass in a strip the target fills with ${pct(d2.bridgeTarget)}, and even depth 8 at KL ${fmt(d8.kl, 4)} keeps centre density ${fmt(d8.centreRatio, 1)}x too high. Forward-KL training barely prices that bridge because target density there is near zero, while it punishes missing either mode -- hence samples split near 50/50 and never drop a mode. Verify exactness directly (density integrates to ${fmt(d8.integral, 6)}, log-det matches finite differences to ${lab.verification.maxLogDetError.toExponential(1)}), then fix the real problem: more depth or a topology-friendlier architecture (mixture base, dequantisation or manifold-aware variants), and report bridge/low-density sample share beside likelihood from now on.`
            : 'Ask what a continuous invertible map does to a connected base support, and what forward KL actually punishes.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../vae">variational autoencoder</a>{' '}
          (the bound instead of the exact density, and prior holes where the decoder was never trained),{' '}
          <a href="../gans">GANs</a>{' '}
          (no density at all, and the opposite failure: mode-seeking collapse),{' '}
          <a href="../energy-based-models">energy-based models</a>{' '}
          (density up to the missing normaliser a flow never needs), and{' '}
          <a href="../flow-matching">flow matching</a>{' '}
          (learn the velocity field and integrate, trading the triangular determinant for an ODE trace).
        </p>
      </Plate>
    </div>
  );
}
