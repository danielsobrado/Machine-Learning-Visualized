import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { buildFederatedLab } from './federatedModel.js';

const fmt = (v, d = 3) => v.toFixed(d);

export default function FederatedLearning() {
  const [heterogeneity, setHeterogeneity] = useState(1);
  const [epochs, setEpochs] = useState(5);
  const [showAnswer, setShowAnswer] = useState(false);

  const lab = useMemo(
    () => buildFederatedLab({ heterogeneity, epochs }),
    [heterogeneity, epochs],
  );

  const epochText = lab.epochSweep
    .map((r) => `E=${r.epochs}: final ${fmt(r.finalDist)}, drift ${fmt(r.drift, 2)}`)
    .join(' · ');
  const dpText = lab.dpSweep
    .map((r) => `clip ${r.clip}: ${fmt(r.meanTailDist)}`)
    .join(' · ');
  const noiseText = lab.noiseSweep
    .map((r) => `z=${r.noiseMultiplier} (ε≈${Number.isFinite(r.epsilon) ? fmt(r.epsilon, 1) : '∞'}): ${fmt(r.meanTailDist)}`)
    .join(' · ');
  const byzText = lab.byzantineSweep
    .map((r) => `×${r.scale}: mean ${fmt(r.mean.finalDist, 2)}, median ${fmt(r.median.finalDist, 2)}, trimmed ${fmt(r.trimmed.finalDist, 2)}`)
    .join(' · ');
  const partText = lab.participationSweep
    .map((r) => `${Math.round(r.participation * 100)}%: ${fmt(r.meanTailDist)}`)
    .join(' · ');

  // Map model coordinates [-3, 3] x [-2.4, 2.4] into the SVG.
  const W = 720;
  const H = 420;
  const px = (x) => ((x + 3) / 6) * W;
  const py = (y) => H - ((y + 2.4) / 4.8) * H;
  const path = lab.main.history
    .filter((_, i) => i % 2 === 0 || i === lab.main.history.length - 1)
    .map((h) => `${px(h.w[0])},${py(h.w[1])}`)
    .join(' ');
  const lastLocals = lab.main.history[lab.main.history.length - 1].locals;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Federated learning"
        title="Average the models, inherit the drift"
        note="Twenty clients, each with a planted quadratic loss ½hᵢ‖w−cᵢ‖² in 2-D, different curvatures, sample counts and local optima cᵢ — so the sample-weighted global optimum w* is known exactly and every FedAvg variant is priced by its true distance to it. Data never leaves the clients; only model updates move. Disclosed simplifications: 2-D quadratics stand in for local losses (logistic losses curve differently per direction), full-batch local steps, no compression or secure aggregation, and the ε figures are a simplified single-round Gaussian-mechanism illustration, not a formal differential-privacy guarantee — composition over rounds is not accounted. Neighbours: distributed-training, gradient-descent, ml-security-robustness-track."
      >
        <Steps items={[
          { title: 'Train where the data lives', body: 'The server broadcasts w, each client trains locally on data the server never sees, and only the update travels back. Privacy and bandwidth are the motive; the statistics are the price.', pass: true },
          { title: 'Local epochs pull toward local optima', body: 'Every extra local step moves a client closer to its own cᵢ and further from the global compromise. That gap is client drift, and under non-IID data it does not average away.', pass: true },
          { title: 'Averaging is an estimator, with choices', body: 'Sample weighting defines which objective you optimise. Median and trimmed mean bound a Byzantine client but pay bias under heterogeneity. Clipping plus noise buys privacy with a utility floor.', pass: true },
          { title: 'Participation is sampling', body: 'When only a subset of clients shows up each round, the aggregate is a sample mean of a heterogeneous population — it carries a noise floor no number of rounds removes.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Client local optima, FedAvg trajectory and exact global optimum">
          <rect x="0" y="0" width={W} height={H} fill="#eef3fa" />
          {lab.clients.map((c, i) => (
            <g key={i}>
              <circle cx={px(c.centre[0])} cy={py(c.centre[1])} r={3 + c.samples / 60} fill="#7aa2d6" opacity="0.75" />
            </g>
          ))}
          {lastLocals.map((l) => (
            <line
              key={l.index}
              x1={px(lab.main.w[0])}
              y1={py(lab.main.w[1])}
              x2={px(l.w[0])}
              y2={py(l.w[1])}
              stroke="#e8a0b4"
              strokeWidth="1"
              opacity="0.7"
            />
          ))}
          <polyline points={path} fill="none" stroke="#1e3a5f" strokeWidth="2" />
          <circle cx={px(-2.2)} cy={py(-1.6)} r="5" fill="#475569" />
          <circle cx={px(lab.main.w[0])} cy={py(lab.main.w[1])} r="6" fill="#1e3a5f" />
          <circle cx={px(lab.optimum[0])} cy={py(lab.optimum[1])} r="7" fill="none" stroke="#b8860b" strokeWidth="3" />
          <text x={px(lab.optimum[0]) + 12} y={py(lab.optimum[1]) - 8} fontSize="13" fill="#7a5b00">
            {`exact w* (${fmt(lab.optimum[0], 2)}, ${fmt(lab.optimum[1], 2)})`}
          </text>
          <text x={px(-2.2) + 8} y={py(-1.6) + 16} fontSize="12" fill="#475569">start</text>
          <text x="12" y="20" fontSize="12" fill="#334155">
            Blue discs: client optima cᵢ (size = sample count). Rose spokes: where clients drifted in the final round before averaging snapped them back.
          </text>
        </svg>

        <div className="grid gap-4 md:grid-cols-2">
          <Slider label="Heterogeneity (non-IID strength)" value={heterogeneity} min={0} max={1.5} step={0.1} format={(v) => v.toFixed(1)}
            help="Zero is IID: every client optimum coincides and drift vanishes. One is the shipped setting." onChange={setHeterogeneity} />
          <Slider label="Local epochs E per round" value={epochs} min={1} max={20} step={1} format={(v) => v.toFixed(0)}
            help="More local work per round means fewer communication rounds — and more drift under non-IID data." onChange={setEpochs} />
        </div>

        <Readouts columns={3} items={[
          {
            label: `This run: E=${epochs}, heterogeneity ${fmt(heterogeneity, 1)}`,
            value: `distance to w* ${fmt(lab.main.finalDist)} · loss ${fmt(lab.main.finalLoss, 4)} (optimal ${fmt(lab.optimalLoss, 4)})`,
            detail: 'The trajectory races toward the neighbourhood of w* and then stops improving: what remains is not optimisation error but the fixed-point bias of local training under heterogeneity. More rounds at the same E do not close it.',
          },
          {
            label: 'Local epochs sweep, final distance after 60 rounds',
            value: epochText,
            detail: 'At heterogeneity 1, E=1 is exact gradient descent on the global objective and lands on w*. E=20 settles about 0.10 away, drift 1.20 against 0.44 at E=1. But by round 5, E=5 is already at 0.047 while E=1 is still at 0.287: local epochs buy communication rounds with bias. Which currency is scarce decides E.',
          },
          {
            label: 'IID control: same sweep, heterogeneity 0',
            value: lab.iidSweep.map((r) => `E=${r.epochs}: ${fmt(r.finalDist, 5)}`).join(' · '),
            detail: 'When every client optimum coincides, drift is identically zero and more local epochs only help. The E tradeoff is entirely a non-IID phenomenon — which is why IID benchmarks flatter federated methods.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Weighting defines the objective (E=1, exact)',
            value: lab.weighting.map((r) => `${r.mode}: ${fmt(r.atOneEpoch.finalDist, 4)}`).join(' · '),
            detail: 'Sample-weighted averaging optimises the sample-weighted global loss and reaches w*. Uniform averaging optimises a different objective — every client equal regardless of dataset size — and converges about 0.034 away from w*, exactly, forever. Neither is wrong; they answer different questions, and fairness arguments often want the uniform one on purpose.',
          },
          {
            label: 'Partial participation, mean distance over last 20 rounds (E=2)',
            value: partText,
            detail: 'Full participation settles at about 0.012. A seeded random half each round floors near 0.17, a quarter near 0.34: each round averages a different sub-population of optima, so the model random-walks around w* instead of settling. Availability bias in real deployments makes this worse, not better — the subset is rarely random.',
          },
          {
            label: 'DP-style clipping + Gaussian noise, clip sweep at fixed noise multiplier z=2',
            value: dpText,
            detail: 'Utility is U-shaped in the clip norm: clip 0.1 strangles honest updates (their norms are near 1, so clipping alone already biases the fixed point to about 0.17), clip 2 admits four times the noise of clip 0.5 for no bias benefit. The sweet spot here is clip 0.25, tail distance about 0.11 against 0.047 with no DP at all. That gap is the privacy floor at these settings.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Noise multiplier sweep at clip 0.25 (ε illustrative only)',
            value: noiseText,
            detail: 'Raising z from 1 to 4 quarters the illustrative single-round ε from about 9.7 to 2.4 and lifts the distance floor from about 0.11 to 0.14. Read ε as a dial label, not a guarantee: real accounting composes over every round and every participation, and usually lands far weaker than a single-round figure suggests.',
          },
          {
            label: 'One Byzantine client, sign-flipped scaled update: final distance by aggregation',
            value: byzText,
            detail: 'The sample-weighted mean breaks without bound: attack scale ×40 drags the model 1.83 from w*, and larger scale drags it further. Coordinate median (0.55) and trimmed mean (0.19) give identical results at ×5 and ×40 — the attack magnitude never enters the surviving coordinates. Robustness is not free, though: with no attacker at all, median already sits 0.18 from w* against the mean 0.047, because the median of heterogeneous updates is a biased estimator of their weighted mean.',
          },
          {
            label: 'What federated averaging cannot see',
            value: `drift ${fmt(lab.main.drift, 2)} · clients ${lab.clients.length} · raw data moved 0`,
            detail: 'The server sees updates, not data — but updates leak: a client update is a function of its data, and with few clients or many rounds it can be inverted further than intuition suggests. That is what clipping, noise and secure aggregation are for, and each one taxes the statistics measured above.',
          },
        ]}
        />
        <Formula lines={[
          'Global objective: F(w) = Σᵢ (nᵢ/N) Fᵢ(w), minimised exactly at w* = Σᵢ pᵢhᵢcᵢ / Σᵢ pᵢhᵢ here',
          'FedAvg round: broadcast w, each client runs E local steps, server averages updates (sample-weighted by default)',
          'Client drift: mean ‖wᵢ − w‖ after local training; zero iff clients agree, grows with E and heterogeneity',
          'DP-style: clip each update to norm C, add Gaussian noise σ = zC/m to the aggregate; ε here is illustrative, not composed',
          'Robust aggregation: coordinate median or trimmed mean bounds any single client influence, at a bias price under heterogeneity',
        ]}
        />
        <Note tone="accent" label="Check" title="Your federated model plateaus away from the optimum and training longer does nothing. Will raising local epochs from 5 to 20 fix it?">
          <p>{showAnswer
            ? 'No — under non-IID data it makes the plateau worse. Here E=5 settles about 0.047 from the exact optimum and E=20 about 0.101, because each client walks further toward its own optimum before averaging, and high-curvature clients pull the fixed point hardest. More rounds at fixed E also do nothing: the bias is in the fixed point, not the optimisation. What helps is the opposite direction — fewer local epochs (E=1 is exact here), drift correction, or accepting the bias as the price of fewer communication rounds. Check heterogeneity first: at zero, E=20 is harmless and fastest.'
            : 'Check the epoch sweep final distances against the round-5 distances, and the IID control, before answering.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../distributed-training">distributed training</a>,{' '}
          <a href="../gradient-descent">gradient descent</a> and{' '}
          <a href="../ml-security-robustness-track">ML security &amp; robustness</a>.
        </p>
      </Plate>
    </div>
  );
}
