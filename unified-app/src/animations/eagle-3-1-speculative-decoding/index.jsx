import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  TOKENS, acceptanceAlpha, bestTree, distributions, expectedAccepted,
  expectedTokens, optimalGamma, outputDistribution, residualDistribution,
  roundCost, simulate, speedup, totalVariation, treeExpectedTokens, treeNodes,
} from './speculativeModel';

const pct = (x) => `${(x * 100).toFixed(1)}%`;
const num = (x, d = 2) => x.toFixed(d);

export default function Eagle31SpeculativeDecoding() {
  const [alignment, setAlignment] = useState(0.65);
  const [temperature, setTemperature] = useState(1);
  const [gamma, setGamma] = useState(5);
  const [draftCost, setDraftCost] = useState(0.04);
  const [logBatch, setLogBatch] = useState(0);
  const [budget, setBudget] = useState(31);
  const batch = 2 ** logBatch;

  const { p, q } = useMemo(
    () => distributions({ alignment, temperature }),
    [alignment, temperature],
  );
  const alpha = acceptanceAlpha(p, q);
  const output = outputDistribution(p, q);
  const residual = residualDistribution(p, q);
  const sim = useMemo(
    () => simulate({ p, q, gamma, rounds: 20000, seed: 7 }),
    [p, q, gamma],
  );
  const opt = optimalGamma({ alpha, draftCost, batch });
  const cost = roundCost({ gamma, draftCost, batch });
  const tree = bestTree({ alpha, budget });
  const gammaRows = [0, 1, 2, 3, 4, 5, 6, 8, 10, 13, 16].map((g) => ({
    g,
    tokens: expectedTokens(alpha, g),
    speed: speedup({ alpha, gamma: g, draftCost, batch }),
  }));
  const maxSpeed = Math.max(...gammaRows.map((r) => r.speed));

  return (
    <div className="space-y-6">
      <Plate
        label="Speculative decoding"
        title="The draft is wrong on purpose; the distribution is exact"
        note="A cheap drafter proposes gamma tokens from q; the target verifies them in one pass and accepts each with probability min(1, p/q), resampling from the residual on rejection. That rule makes the emitted distribution exactly p for any q — a bad drafter costs time, never quality. Below, p and q are an eight-token toy: alignment interpolates draft logits toward the target (illustrative values, not measured EAGLE rates), and every number is computed from them. The showpiece plate above grows the same draft tree."
      >
        <Formula lines={[
          'α = Σₓ min(pₓ, qₓ) = 1 − TV(p, q)        accept x with prob. min(1, pₓ/qₓ)',
          'on rejection sample norm(max(0, p − q))   ⇒   P(output = x) = min(pₓ,qₓ) + max(0, pₓ−qₓ) = pₓ',
          'E[tokens/round] = 1 + α + α² + … + α^γ   (same α each position; the +1 is the replacement/bonus token)',
        ]} />
        <ControlBench label="Toy distributions">
          <Slider label="Draft alignment" value={alignment} min={0} max={1} step={0.01} onChange={setAlignment} format={(v) => num(v)} help="1 = draft equals target" />
          <Slider label="Temperature" value={temperature} min={0.3} max={3} step={0.1} onChange={setTemperature} format={(v) => num(v, 1)} help="applied to both p and q" />
          <Slider label="Draft length γ" value={gamma} min={0} max={16} step={1} onChange={setGamma} />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Token</th><th className="py-1 pr-4">p (target)</th>
                <th className="py-1 pr-4">q (draft)</th><th className="py-1 pr-4">min(p,q) accepted</th>
                <th className="py-1 pr-4">Residual share</th><th className="py-1">Output</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {TOKENS.map((token, i) => (
                <tr key={token} className="border-b border-slate-200">
                  <td className="py-1 pr-4 font-sans">{token}</td>
                  <td className="py-1 pr-4">{pct(p[i])}</td>
                  <td className="py-1 pr-4">{pct(q[i])}</td>
                  <td className="py-1 pr-4">{pct(Math.min(p[i], q[i]))}</td>
                  <td className="py-1 pr-4">{residual ? pct(residual[i]) : '—'}</td>
                  <td className="py-1">{pct(output[i])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Readouts
          items={[
            { label: 'α (acceptance)', value: num(alpha, 3), detail: `TV(p,q) = ${num(totalVariation(p, q), 3)}` },
            { label: 'Output vs p', value: `TV ${totalVariation(output, p).toExponential(1)}`, detail: 'exact for any q' },
            { label: 'Expected accepted', value: num(expectedAccepted(alpha, gamma)), detail: `of γ = ${gamma} drafted` },
            { label: 'Tokens / round', value: num(expectedTokens(alpha, gamma)), detail: 'accepted + replacement/bonus' },
          ]}
        />
        <Note label="Check">
          Greedy matching is the temperature-0 special case, not the algorithm.
          At temperature above 0 the target can accept a token it would not have
          ranked first and reject its own favourite — that randomness is what
          keeps the output distribution unchanged.
        </Note>
      </Plate>

      <Plate
        label="Seeded simulation"
        title="20,000 rounds land on p, not on q"
        note="The same rejection process, simulated with a fixed seed. The first emitted token of each round should follow p even though every proposal came from q, and the mean accepted prefix should match the geometric formula. Drag alignment to 0: the draft is now a different distribution entirely, and the output still tracks p — only the speed dies."
      >
        <Readouts
          items={[
            { label: 'Simulated TV from p', value: num(sim.tvFromTarget, 3), detail: 'sampling noise at 20k rounds' },
            { label: 'Simulated TV from q', value: num(totalVariation(sim.firstDist, q), 3), detail: 'output is not the draft' },
            { label: 'Mean accepted (sim)', value: num(sim.meanAccepted), detail: `formula ${num(expectedAccepted(alpha, gamma))}` },
            { label: 'Mean tokens (sim)', value: num(sim.meanTokens), detail: `formula ${num(expectedTokens(alpha, gamma))}` },
          ]}
        />
        {TOKENS.map((token, i) => (
          <BarTrack
            key={token}
            label={`${token}: simulated ${pct(sim.firstDist[i])} vs p ${pct(p[i])}`}
            value={pct(sim.firstDist[i])}
            width={sim.firstDist[i] * 220}
            tone="accent"
          />
        ))}
      </Plate>

      <Plate
        label="Draft length and cost"
        title="γ has an optimum, and it is not “as long as possible”"
        note="Each extra draft token pays alpha^gamma expected tokens and costs a draft step, while verification of gamma+1 positions is near-free only while the target pass is memory-bound with idle compute. Costs are in target-pass units; capacity 64 means verification starts costing real compute once batch × (gamma+1) exceeds it. Raise the batch and watch the optimum collapse — speculation spends the spare compute that batching was already using."
      >
        <ControlBench label="Serving regime">
          <Slider label="Draft cost / token" value={draftCost} min={0.005} max={0.3} step={0.005} onChange={setDraftCost} format={(v) => num(v, 3)} help="target pass = 1" />
          <Slider label="Batch size" value={logBatch} min={0} max={7} step={1} onChange={setLogBatch} format={() => batch} />
        </ControlBench>
        {gammaRows.map((row) => (
          <BarTrack
            key={row.g}
            label={`γ = ${row.g}: ${num(row.tokens)} tokens/round`}
            value={`${num(row.speed)}×`}
            width={(row.speed / maxSpeed) * 100}
            tone={row.g === opt.gamma ? 'accent' : 'warning'}
          />
        ))}
        <Readouts
          items={[
            { label: 'Optimal γ', value: opt.gamma, detail: `${num(opt.speedup)}× at α = ${num(alpha, 3)}` },
            { label: `Speedup at γ = ${gamma}`, value: `${num(speedup({ alpha, gamma, draftCost, batch }))}×`, detail: `verify ${num(cost.verify)} + draft ${num(cost.draft)}` },
            { label: 'Batch', value: batch, detail: batch * (gamma + 1) > 64 ? 'verification is compute-bound' : 'verification rides spare compute' },
          ]}
        />
      </Plate>

      <Plate
        label="Draft trees"
        title="Branching buys acceptance with verified nodes"
        note="EAGLE-2 made the draft a dynamic tree: several candidates per depth, verified together with tree attention (each node attends only to its ancestors). The model here is a labelled simplification — branches survive independently with probability alpha each — so treat the numbers as the shape of the trade, not EAGLE measurements. Under a fixed verified-node budget, width beats depth once alpha is middling; at alpha near 1 a plain chain wastes nothing."
      >
        <Slider label="Verified-node budget" value={budget} min={3} max={127} step={2} onChange={setBudget} />
        <Readouts
          items={[
            { label: 'Best tree', value: `width ${tree.width} × depth ${tree.depth}`, detail: `${tree.nodes} nodes verified` },
            { label: 'Tree tokens/round', value: num(tree.tokens), detail: 'independent-branch model' },
            { label: 'Chain tokens/round', value: num(expectedTokens(alpha, budget)), detail: `depth ${budget}, same budget` },
            { label: 'Width-3 depth-5 tree', value: num(treeExpectedTokens(alpha, 3, 5)), detail: `${treeNodes(3, 5)} nodes` },
          ]}
        />
      </Plate>

      <Plate
        label="EAGLE family"
        title="Feature-level drafting raises α; 3.1 stabilises it"
        note="EAGLE (2024) drafts at the feature level: a light head autoregresses the target's second-to-top-layer features, conditioned on the token sequence advanced one step to resolve sampling uncertainty, then reuses the target LM head. EAGLE-2 adds confidence-calibrated dynamic draft trees. EAGLE-3 drops feature regression for direct token prediction, fuses low/mid/high target features, and trains with training-time test — the drafter practises consuming its own outputs — reporting up to 6.5× speedup and acceptance length 6.13 on MT-bench with Llama-3.1-8B at temperature 0. EAGLE 3.1 (EAGLE/vLLM/TorchSpec, May 2026) is a robustness fix, not a new algorithm: attention drift — the drafter attending to its own tokens instead of sink/prompt tokens as depth grows — is traced to imbalanced fused features and unnormalised residual growth, and addressed with FC normalisation after each target hidden state plus post-norm hidden-state feedback. Its reported 2.03×/1.71×/1.66× per-user throughput at concurrency 1/4/16 is one setup (Kimi-K2.6-NVFP4, vLLM, SPEED-Bench coding), and up to 2× longer acceptance length in long-context workloads — system results, not constants of the method."
      >
        <NoteRow>
          <Note label="What EAGLE changes">
            Only q. A better-aligned draft raises alpha and therefore the
            optimal gamma; verification, exactness and the cost model above
            are unchanged. Feature fusion is a way to buy alpha cheaply.
          </Note>
          <Note label="What it cannot change">
            The batch arithmetic. At high concurrency the target pass is
            compute-bound, verified positions cost real FLOPs, and the same
            drafter that doubles single-user throughput can slow a full
            server down. Measure acceptance length and cost together.
          </Note>
        </NoteRow>
        <p className="text-sm leading-6">
          Sources:{' '}
          <a className="font-bold underline" href="https://arxiv.org/html/2503.01840v2">EAGLE-3 paper</a>
          {' · '}
          <a className="font-bold underline" href="https://ar5iv.labs.arxiv.org/html/2401.15077">EAGLE paper</a>
          {' · '}
          <a className="font-bold underline" href="https://vllm-project.github.io/2026/05/26/eagle-3-1.html">EAGLE 3.1 (vLLM)</a>
          {' · cluster: '}
          <a className="font-bold underline" href="/animation/efficient-llm-serving">efficient serving</a>
          {', '}
          <a className="font-bold underline" href="/animation/sampling-strategies">sampling strategies</a>
          {', '}
          <a className="font-bold underline" href="/animation/transformer-token-generation">token generation</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="eagle-3-1-speculative-decoding" title="EAGLE 3.1 check" />
    </div>
  );
}
