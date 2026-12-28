import React, { useMemo } from 'react';
import {
  accumulationExample,
  broadcastBiasGradient,
  checkpointPlan,
  finiteDifferenceErrors,
  graphRetention,
  jacobianProducts,
  kinkExample,
  modePasses,
  stopGradientExample,
  tiedWeightGradient,
} from './backpropAuditModel.js';

const fmt = (value, digits = 3) => Number(value.toFixed(digits)).toString();
const sci = (value) => value.toExponential(1);

function Card({ title, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
      <strong className="block text-xs uppercase tracking-wide text-emerald-700">{title}</strong>
      {children}
    </div>
  );
}

export default function BackpropAuditLab() {
  const data = useMemo(() => {
    const upstream = [[1, 2, 3], [4, 5, 6], [-1, 0, 2], [0.5, -0.5, 1]];
    return {
      training: modePasses(1_000_000, 1),
      sensitivity: modePasses(10, 1_000_000),
      products: jacobianProducts([[1, 2], [3, -1], [0, 4]], [0.5, -2], [1, -1, 2]),
      biasGradient: broadcastBiasGradient(upstream),
      tied: tiedWeightGradient({ weight: 0.7, inputs: [1, 2, -1], targets: [0, 1, 2] }),
      checkpoint: checkpointPlan(100, 10),
      fd: finiteDifferenceErrors(),
      stop: stopGradientExample(3),
      kink: kinkExample(),
      accumulation: accumulationExample([2, 4]),
      retention: graphRetention(100),
    };
  }, []);
  const fdAt = (h) => data.fd.find((row) => row.h === h);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="max-w-4xl">
        <p className="text-xs font-black uppercase tracking-wide text-emerald-700">Audit plate</p>
        <h2 className="mt-1 text-xl font-black text-slate-950">Reverse mode is a trade: one pass, stored graph</h2>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Every number below is computed exactly from the stated example and checked against finite
          differences where a loss exists. The chain and branch labs above are the mechanism; this
          plate prices it and names where it breaks.
        </p>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Why reverse: count the passes">
          A full Jacobian of f: Rⁿ → Rᵐ costs n forward-mode passes (one input direction each) or
          m reverse-mode passes (one output weighting each). Training has {data.training.forwardPasses.toLocaleString()} parameters
          and one scalar loss: forward needs {data.training.forwardPasses.toLocaleString()} passes, reverse needs {data.training.reversePasses}.
          Flip it — 10 inputs, a million outputs — and forward wins {data.sensitivity.forwardPasses} to {data.sensitivity.reversePasses.toLocaleString()}.
          Reverse mode is not faster per pass; it is matched to many-inputs-one-loss.
        </Card>
        <Card title="JVP vs VJP, never the Jacobian">
          Forward mode computes a Jacobian-vector product (how outputs move along an input
          direction); reverse mode computes a vector-Jacobian product (how a weighted sum of
          outputs depends on inputs). Here JVP = [{data.products.jvp.join(', ')}] and
          VJP = [{data.products.vjp.join(', ')}], tied by the adjoint identity
          u·(Av) = v·(Aᵀu) = {data.products.outputDot}. Materialising the Jacobian itself
          ({data.training.jacobianEntries.toLocaleString()} entries for the training case) is the thing both modes exist to avoid.
        </Card>
        <Card title="Broadcasting is fan-out: unbroadcast sums">
          A bias added to 4 rows is used 4 times, so its gradient sums the upstream gradient down
          each column: [{data.biasGradient.join(', ')}] for the upstream matrix on this card&apos;s
          example. Averaging over rows, or keeping one row, is the classic custom-layer bug —
          shapes still match, values are wrong by the batch size.
        </Card>
        <Card title="Shared parameters accumulate every use">
          One weight tied across three uses contributes [{data.tied.contributions.map((v) => fmt(v, 2)).join(', ')}],
          summing to {fmt(data.tied.total, 2)} — matching the finite-difference gradient {fmt(data.tied.finiteDifference, 4)}.
          Keeping only the last use reads {fmt(data.tied.lastUseOnly, 2)}. Weight tying, embeddings and recurrent
          steps are all this card: overwrite instead of accumulate and the gradient is quietly partial.
        </Card>
        <Card title="Checkpointing buys memory with recompute">
          Reverse mode stores forward activations: {data.checkpoint.storedAll} layers, {data.checkpoint.storedAll} saved tensors.
          Checkpoint every 10 layers and peak storage falls to about {data.checkpoint.storedCheckpointed} (boundaries plus one
          recomputed segment; optimum near √L). The price is one extra forward pass — at the usual
          forward 1 unit, backward about 2, total compute rises 3 → 4 units, roughly +33%.
        </Card>
        <Card title="Finite differences have a best h">
          Centered differences of eˣ at x = 1: error {sci(fdAt(1e-1).centeredError)} at h = 0.1,
          {' '}{sci(fdAt(1e-5).centeredError)} at h = 1e-5, then back up to {sci(fdAt(1e-12).centeredError)} at h = 1e-12
          as cancellation between nearly equal values takes over. Smaller h is not more accurate;
          a gradient check at h = 1e-12 can fail a correct backward pass. Centered also beats
          one-sided by orders of magnitude until roundoff dominates both.
        </Card>
        <Card title="Stop-gradient fails checks on purpose">
          y = x · stop_gradient(x) at x = 3 has value {data.stop.value} and gradient {data.stop.gradient}, not {data.stop.unstoppedGradient}:
          the stopped factor is treated as a constant. Finite differences of the value still read
          {' '}{fmt(data.stop.finiteDifferenceOfValue, 2)}. Wherever stop-gradient or a straight-through estimator is
          deliberate, value and gradient disagree by design — know which one your check measures.
        </Card>
        <Card title="Kinks have conventions, not derivatives">
          ReLU at 0: left slope {data.kink.leftSlope}, right slope {data.kink.rightSlope}, centered finite
          difference {data.kink.centeredDifference}. Frameworks pick a subgradient by convention (0 at the kink in
          PyTorch). A perturbation crossing the kink measures the average of two slopes, not a
          backward bug — move the check point off the kink before debugging.
        </Card>
        <Card title="Accumulation and graph lifetime">
          Gradients accumulate by design: batches contributing 2 then 4 leave {data.accumulation.accumulated} stored,
          and forgetting to zero before the next step descends on stale + fresh
          = {data.accumulation.stalePlusFresh}. Backward also frees the graph and its {data.retention.savedActivations} saved
          activations by default; a second backward errors unless the graph was retained, which
          keeps all {data.retention.activationsKeptIfRetained} alive. Zeroing and retention are the training loop&apos;s
          contract, not backprop&apos;s.
        </Card>
        <Card title="Check yourself">
          A custom layer broadcasts a bias over the batch and its gradient check fails by exactly
          the batch size, while every shape is correct. What is the bug? The backward averaged (or
          kept one row) instead of summing over the broadcast axis — fan-out accumulation, the same
          rule as the branch lab above, wearing a shape costume.
        </Card>
      </div>

      <p className="mt-4 text-sm text-slate-600">
        Neighbours: <a className="font-bold underline" href="/animation/gradient-problems">gradient problems</a> for
        what depth does to these products, <a className="font-bold underline" href="/animation/neural-network">neural network</a> for
        the forward pass being differentiated, and <a className="font-bold underline" href="/animation/optimizers">optimizers</a> for
        what consumes the gradient next.
      </p>
    </section>
  );
}
