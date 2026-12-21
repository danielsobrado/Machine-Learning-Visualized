import React, { useMemo, useState } from 'react';
import { Brain, ExternalLink } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  COCONUT_BRANCHES,
  COCONUT_DEFAULTS,
  COCONUT_PAPER_RESULTS,
  COCONUT_SOURCES,
  COCONUT_VOCABULARY,
} from './coconutConfig';
import { buildCoconutLab, computeAccounting, searchLab } from './coconutModel';

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-black text-slate-950">{value}</div>
      <div className="mt-1 text-xs leading-5 text-slate-600">{detail}</div>
    </div>
  );
}

const pct = (x) => `${(x * 100).toFixed(1)}%`;

export default function CoconutLatentReasoning() {
  const [branchWeight, setBranchWeight] = useState(COCONUT_DEFAULTS.branchWeight);
  const [latentSteps, setLatentSteps] = useState(COCONUT_DEFAULTS.latentSteps);
  const [depth, setDepth] = useState(4);
  const [branching, setBranching] = useState(3);
  const [signal, setSignal] = useState(0.6);
  const [noise, setNoise] = useState(0);
  const [capacity, setCapacity] = useState(81);
  const [evidence, setEvidence] = useState(20);
  const [reveal, setReveal] = useState(false);

  const lab = useMemo(() => buildCoconutLab({
    branchA: COCONUT_BRANCHES[0],
    branchB: COCONUT_BRANCHES[1],
    vocabulary: COCONUT_VOCABULARY,
    branchWeight,
    latentSteps,
    reasoningSteps: COCONUT_DEFAULTS.reasoningSteps,
    answerTokens: COCONUT_DEFAULTS.answerTokens,
  }), [branchWeight, latentSteps]);

  const cap = capacity >= 81 ? Infinity : capacity;
  const search = useMemo(() => searchLab({
    depth, branching, signal, noise, capacity: cap, terminalEvidence: evidence,
  }), [depth, branching, signal, noise, cap, evidence]);
  const noEvidence = useMemo(() => searchLab({
    depth, branching, signal, noise, capacity: cap, terminalEvidence: 1,
  }), [depth, branching, signal, noise, cap]);
  const compute = useMemo(() => computeAccounting({ depth }), [depth]);

  const slider = (label, value, set, min, max, step, format = (v) => v) => (
    <label className="grid gap-2 text-sm font-bold text-slate-700">
      {label}: {format(value)}
      <input data-math-control type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => set(Number(e.target.value))} />
    </label>
  );

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Latent reasoning</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">Coconut: superposition is not free search</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Coconut feeds the last hidden state back as the next input embedding instead of decoding a token.
          The claimed advantage is breadth: one continuous vector can carry several candidate next steps at once,
          like a BFS frontier, instead of committing to one path. The exact toy below prices that claim.
          Carrying every branch gives the correct leaf exactly the same mass greedy commitment succeeds with —
          the gain appears only when late evidence can reweight branches that were never discarded.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Exact search toy: one correct path in a tree</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Depth-{depth}, branching-{branching} tree ({search.leaves} leaves). On the correct path the value signal
          weights the correct child q = {signal.toFixed(2)}; off it, the signal is uninformative. Discrete CoT commits
          each step. The latent state propagates the full frontier distribution, truncated to the capacity and
          mixed toward uniform by per-step noise. Terminal evidence (×{evidence}) is a verifier/consistency signal
          that exists only at the end.
        </p>
        <div className="mt-4 grid gap-5 md:grid-cols-3">
          {slider('Depth', depth, setDepth, 2, 7, 1)}
          {slider('Branching', branching, setBranching, 2, 4, 1)}
          {slider('Signal q (correct-child weight)', signal, setSignal, 0.2, 0.95, 0.01, (v) => v.toFixed(2))}
          {slider('Per-step noise ε', noise, setNoise, 0, 0.4, 0.01, (v) => v.toFixed(2))}
          {slider('Superposition capacity (components kept)', capacity, setCapacity, 2, 81, 1, (v) => (v >= 81 ? 'unbounded' : v))}
          {slider('Terminal evidence ×L', evidence, setEvidence, 1, 50, 1)}
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <Stat label="Greedy CoT success" value={pct(search.greedySuccess)} detail={`q^depth = ${signal.toFixed(2)}^${depth}; commits every step`} />
          <Stat label="Latent carried mass" value={pct(search.carriedMass)} detail={`correct leaf in frontier of ${search.frontierSize}; entropy ${search.entropyBits.toFixed(2)} of ${search.maxEntropyBits.toFixed(2)} bits`} />
          <Stat label="Latent, no terminal evidence" value={pct(noEvidence.latentSuccess)} detail="superposition alone buys nothing over greedy" />
          <Stat label="Latent + terminal evidence" value={pct(search.latentSuccess)} detail={search.correctDroppedAt ? `correct branch dropped at step ${search.correctDroppedAt} — evidence cannot resurrect it` : 'late evidence reweights branches never discarded'} />
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Discrete alternative at explicit cost: sampling 8 independent CoT paths and keeping any verified-correct
          one succeeds {pct(search.sampleK(8))} of the time, at 8× the positions. Latent breadth is cheaper than
          sampling only if the vector really retains the frontier — capacity truncation concentrates mass
          (pruning helps when the signal is good) but drops the correct branch entirely when q falls below chance
          (try q = 0.25, capacity 8). Noise compounds per thought: ε mixes the frontier toward uniform every step,
          and there is no token to inspect, correct, or restart from mid-thought.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Compute accounting: fewer tokens, not fewer forwards</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-4">Method</th><th className="py-2 pr-4">Positions (KV entries)</th><th className="py-2 pr-4">Generated tokens</th><th className="py-2">Serial steps</th>
            </tr></thead>
            <tbody>
              {[['CoT (8 tokens/step)', compute.cot], ['Coconut (c=2 thoughts/step + <bot>/<eot>)', compute.latent], ['Sampled CoT ×8', compute.sampledCot]].map(([name, row]) => (
                <tr key={name} className="border-b border-slate-100">
                  <td className="py-2 pr-4 font-bold text-slate-800">{name}</td>
                  <td className="py-2 pr-4">{row.positions}</td>
                  <td className="py-2 pr-4">{row.generatedTokens}</td>
                  <td className="py-2">{row.serialSteps}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Every continuous thought is still a full forward pass and a KV position, and thoughts cannot be
          parallelised across steps — each consumes the previous hidden state. What Coconut saves is decoded
          tokens and the vocabulary projection, plus whatever breadth the vector genuinely carries. It also
          removes the audit trail: a CoT trace can be checked step by step; a latent frontier cannot, so
          verifiability and faithfulness have to be probed indirectly.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Geometry toy and curriculum</h3>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          {slider('Toy branch-A weight', branchWeight, setBranchWeight, 0, 1, 0.01, (v) => `${(v * 100).toFixed(0)}%`)}
          {slider(`Curriculum stage (steps replaced of ${COCONUT_DEFAULTS.reasoningSteps})`, latentSteps, setLatentSteps, 0, COCONUT_DEFAULTS.reasoningSteps, 1)}
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-4">
          <Stat label="Branch entropy" value={`${lab.branchEntropyBits.toFixed(2)} bits`} detail="1 bit is maximally mixed" />
          <Stat label="Nearest token" value={lab.decoded.token} detail={`cosine ${lab.decoded.similarity.toFixed(3)}`} />
          <Stat label="Projection loss" value={lab.projectionError.toFixed(3)} detail="state movement if forced to decode now" />
          <Stat label="Commitment" value={lab.delayedCommitment ? 'delayed' : 'committed'} detail="85% branch-weight threshold" />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {lab.layout.positions.map((position, index) => (
            <div key={`${position.label}-${index}`}
              className={`rounded border px-3 py-2 text-center ${position.type === 'latent' ? 'border-orange-300 bg-orange-50' : 'border-slate-200 bg-white'}`}>
              <strong className="block font-mono text-sm text-slate-900">{position.label}</strong>
              <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{position.supervised ? 'loss target' : 'no token target'}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Curriculum: stage k replaces the first k written steps with k×c continuous thoughts (c = 2 in the paper),
          wrapped in &lt;bot&gt;/&lt;eot&gt;; loss covers only remaining written steps and the answer. This is not
          optional polish — without it the paper's model collapses (table below), because nothing supervises the
          latent states directly and training must bootstrap them from language steps. {lab.layout.latentCount} latent
          positions, {lab.layout.visibleReasoningCount} visible reasoning targets, {lab.layout.supervisedCount} supervised targets at this stage.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Paper results (Hao et al. 2024, GPT-2 scale)</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-4">Task</th><th className="py-2 pr-4">CoT acc / tokens</th><th className="py-2 pr-4">Coconut acc / tokens</th><th className="py-2">Coconut w/o curriculum</th>
            </tr></thead>
            <tbody>
              {COCONUT_PAPER_RESULTS.map((row) => (
                <tr key={row.task} className="border-b border-slate-100">
                  <td className="py-2 pr-4 font-bold text-slate-800">{row.task}</td>
                  <td className="py-2 pr-4">{row.cotAcc}% / {row.cotTokens}</td>
                  <td className="py-2 pr-4">{row.coconutAcc}% / {row.coconutTokens}</td>
                  <td className="py-2">{row.noCurriculumAcc}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Latent reasoning is not uniformly smarter: it wins big where planning/search dominates (ProsQA, the
          paper's own DAG task) and loses on GSM8k arithmetic, where written intermediate results act as exact
          scratchpad. Fewer generated tokens everywhere — but each thought is still a serial forward pass.
        </p>
        {COCONUT_SOURCES.map((source) => (
          <a key={source.href} href={source.href} target="_blank" rel="noreferrer" className="mt-3 block rounded border border-slate-200 p-3 text-sm hover:border-orange-400">
            <strong className="flex items-center gap-2 text-slate-950">{source.label}<ExternalLink size={14} /></strong>
            <span className="mt-1 block text-xs leading-5 text-slate-600">{source.note}</span>
          </a>
        ))}
      </section>

      <section className="rounded-lg border border-orange-200 bg-orange-50 p-5">
        <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-orange-800"><Brain size={16} /> Check</h3>
        <p className="mt-2 text-sm leading-6 text-slate-800">
          A latent state carries all {search.leaves} leaves in superposition and no terminal evidence exists.
          Is its success probability higher than greedy CoT's {pct(search.greedySuccess)}?
        </p>
        <button type="button" onClick={() => setReveal(!reveal)}
          className="mt-3 rounded border border-orange-300 bg-white px-3 py-2 text-sm font-bold text-orange-800">
          {reveal ? 'Hide answer' : 'Reveal answer'}
        </button>
        {reveal && (
          <p className="mt-3 text-sm leading-6 text-slate-800">
            No. The correct leaf's carried mass is exactly q^depth = {pct(search.carriedMass)} at zero noise and
            unbounded capacity — superposition preserves the distribution, it does not improve it. The advantage
            is delayed commitment: late evidence, pruning, or a better value signal can act on branches greedy
            CoT already threw away. Without any of those, latent breadth is just an expensive way to hold the
            same odds, minus the readable trace.
          </p>
        )}
        <p className="mt-3 text-xs leading-5 text-slate-600">
          Related: diffusion-language-models (parallel commitment), reasoning-rlvr-grpo (sampling many discrete
          paths and verifying), tool-using-reasoning-models (error compounding over steps).
        </p>
      </section>

      <AssessmentPanel lessonId="coconut-latent-reasoning" title="Coconut latent reasoning check" />
    </div>
  );
}
