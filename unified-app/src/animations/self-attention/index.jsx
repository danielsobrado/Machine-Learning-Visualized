import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  GitBranch,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import { BarTrack, Plate, Readouts } from '../_shared/notebook';
import {
  attentionMatrix,
  attentionRow,
  buildTokenProjections,
  entropy,
  planSelfAttention,
  scalingSimulation,
} from './selfAttentionModel.js';

const SCALING_DIMENSIONS = [4, 8, 16, 32, 64, 128, 256];

function fmtVector(vector) {
  return `[${vector.map((value) => value.toFixed(2)).join(', ')}]`;
}

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-xl font-black text-slate-950">{value}</strong>
      <span className="mt-1 block text-xs leading-5 text-slate-600">{detail}</span>
    </div>
  );
}

function VectorCard({ label, value, detail, tone = 'slate' }) {
  const tones = {
    slate: 'border-slate-200 bg-slate-50 text-slate-900',
    cyan: 'border-cyan-200 bg-cyan-50 text-cyan-950',
    violet: 'border-violet-200 bg-violet-50 text-violet-950',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-950',
  };
  return (
    <div className={`rounded-xl border p-4 ${tones[tone]}`}>
      <p className="text-xs font-black uppercase tracking-wide opacity-70">{label}</p>
      <div className="mt-2 break-words font-mono text-sm font-black">{fmtVector(value)}</div>
      <p className="mt-2 text-xs leading-5 opacity-80">{detail}</p>
    </div>
  );
}

function MatrixCell({ value, active, blocked, label }) {
  // Light cells get dark text so small weights stay readable; opacity alone
  // made white text on a pale cell fail contrast.
  const strong = value >= 0.45;
  return (
    <div
      role="img"
      aria-label={label}
      title={label}
      className={`flex aspect-square items-center justify-center rounded-lg text-[11px] font-black sm:text-xs ${active ? 'ring-2 ring-slate-950 ring-offset-1' : ''} ${
        blocked ? 'bg-slate-200 text-slate-500' : strong ? 'bg-cyan-700 text-white' : 'text-slate-900'
      }`}
      style={blocked || strong ? undefined : { backgroundColor: `rgba(8, 145, 178, ${0.12 + value * 0.55})` }}
    >
      {blocked ? '×' : Math.round(value * 100)}
    </div>
  );
}

function WeightBars({ title, weights, detail }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-600">{title}</p>
      <div className="mt-3 flex h-24 items-end gap-1" role="img" aria-label={`${title}: largest weight ${(Math.max(...weights) * 100).toFixed(1)} percent`}>
        {weights.map((weight, index) => (
          <div key={index} className="flex flex-1 flex-col items-center gap-1">
            <span className="text-[10px] font-bold text-slate-500">{Math.round(weight * 100)}</span>
            <div className="w-full rounded-t bg-cyan-600" style={{ height: `${Math.max(2, weight * 72)}px` }} />
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs leading-5 text-slate-600">{detail}</p>
    </div>
  );
}

export default function SelfAttentionAnimation() {
  const projections = useMemo(() => buildTokenProjections(), []);
  const plan = useMemo(() => planSelfAttention(), []);
  const [queryIndex, setQueryIndex] = useState(4);
  const [temperature, setTemperature] = useState(1);
  const [causalMask, setCausalMask] = useState(false);
  const [useScaling, setUseScaling] = useState(true);
  const [dimensionIndex, setDimensionIndex] = useState(4); // d_k = 64
  const [queryFeatureOffset, setQueryFeatureOffset] = useState(0);

  const selected = projections[queryIndex];
  const row = useMemo(() => attentionRow({
    projections,
    queryIndex,
    causal: causalMask,
    temperature,
    queryFeatureOffset,
    useScaling,
  }), [causalMask, projections, queryFeatureOffset, queryIndex, temperature, useScaling]);

  const simulation = useMemo(
    () => scalingSimulation({ dimension: SCALING_DIMENSIONS[dimensionIndex] }),
    [dimensionIndex],
  );

  const matrix = useMemo(() => attentionMatrix({
    projections,
    causal: causalMask,
    temperature,
    selectedQueryIndex: queryIndex,
    queryFeatureOffset,
    useScaling,
  }), [causalMask, projections, queryFeatureOffset, queryIndex, temperature, useScaling]);

  const reset = () => {
    setQueryIndex(4);
    setTemperature(1);
    setCausalMask(false);
    setUseScaling(true);
    setDimensionIndex(4);
    setQueryFeatureOffset(0);
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 p-4 md:p-6">
      <header className="rounded-2xl border border-slate-200 bg-slate-950 p-5 text-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-cyan-300">Transformer foundation · real Q/K/V math</p>
            <h1 className="mt-2 text-2xl font-black md:text-3xl">Self-Attention: trace one token from embedding to context</h1>
            <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-300">
              Every vector on this page is computed, but the five embeddings and the three projection matrices are hand-set for this toy sentence, not trained — the weights show the mechanism, not what a trained model would attend to. Token embeddings are projected into Q, K, and V, scaled dot products become softmax weights, masks are applied before softmax, and the final context vector is a weighted sum of values.
            </p>
          </div>
          <button type="button" onClick={reset} className="inline-flex items-center gap-2 rounded-lg border border-slate-600 bg-slate-900 px-4 py-2 text-sm font-bold text-white">
            <RotateCcw size={16} /> Reset
          </button>
        </div>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <SlidersHorizontal size={16} /> Experiment controls
        </div>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
          <div>
            <span className="text-sm font-bold text-slate-700">Query token</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {projections.map((token, index) => (
                <button
                  key={token.token}
                  type="button"
                  onClick={() => setQueryIndex(index)}
                  className={`rounded-lg border px-3 py-2 text-sm font-black ${queryIndex === index ? 'border-cyan-600 bg-cyan-600 text-white' : 'border-slate-200 bg-slate-50 text-slate-700'}`}
                >
                  {token.token}
                </button>
              ))}
            </div>
          </div>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Query feature intervention: {queryFeatureOffset >= 0 ? '+' : ''}{queryFeatureOffset.toFixed(2)}
            <input min="-0.8" max="0.8" step="0.05" type="range" value={queryFeatureOffset} onChange={(event) => setQueryFeatureOffset(Number(event.target.value))} />
            <span className="text-xs font-semibold leading-5 text-slate-500">Perturb q₁ for the selected token and watch only its attention row change.</span>
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Softmax temperature: {temperature.toFixed(2)}
            <input min="0.35" max="2.5" step="0.05" type="range" value={temperature} onChange={(event) => setTemperature(Number(event.target.value))} />
            <span className="text-xs font-semibold leading-5 text-slate-500">1.0 is the normal lesson path; lower values sharpen the same scores.</span>
          </label>
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm font-bold text-slate-700">
            <input type="checkbox" checked={useScaling} onChange={(event) => setUseScaling(event.target.checked)} className="mt-1" />
            <span>
              Divide by √dₖ
              <small className="mt-1 block font-semibold leading-5 text-slate-500">Turn it off and watch this row sharpen. The effect is small at dₖ = 3 and severe at real head sizes — see the scaling lab below.</small>
            </span>
          </label>
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm font-bold text-slate-700">
            <input type="checkbox" checked={causalMask} onChange={(event) => setCausalMask(event.target.checked)} className="mt-1" />
            <span>
              Causal attention
              <small className="mt-1 block font-semibold leading-5 text-slate-500">Future keys receive zero probability because masking happens before softmax.</small>
            </span>
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <GitBranch size={16} /> Projection pipeline for “{selected.token}”
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          <VectorCard label="Embedding x" value={selected.embedding} detail="The token representation before attention projections." />
          <VectorCard label="Query q = xWq" value={row.query} detail={queryFeatureOffset === 0 ? 'What this token is looking for.' : 'Includes the live q₁ intervention.'} tone="cyan" />
          <VectorCard label="Key k = xWk" value={selected.k} detail="What this token offers for matching." tone="violet" />
          <VectorCard label="Value v = xWv" value={selected.v} detail="The information routed if this token receives weight." tone="emerald" />
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="dₖ" value={row.query.length} detail={useScaling ? `Scale = √dₖ = ${row.scale.toFixed(3)}` : 'Scaling off: scores enter softmax raw.'} />
        <Stat label="Strongest key" value={projections[row.winnerIndex].token} detail={`${(row.weights[row.winnerIndex] * 100).toFixed(1)}% of this row's probability.`} />
        <Stat label="Visible keys" value={row.blocked.filter((value) => !value).length} detail={causalMask ? 'Future tokens are excluded.' : 'Bidirectional: every token is visible.'} />
        <Stat label="Row entropy" value={`${entropy(row.weights).toFixed(2)} nats`} detail={`0 = one key takes all; ln(${row.blocked.filter((value) => !value).length}) = ${(Math.log(row.blocked.filter((value) => !value).length)).toFixed(2)} is uniform.`} />
        <Stat label="Context output" value={fmtVector(row.output)} detail="Σ attentionᵢ · Vᵢ" />
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
            <Calculator size={16} /> One complete attention row
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-100 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">Key token</th>
                  <th className="px-3 py-2 text-right">q · k</th>
                  <th className="px-3 py-2 text-right">{useScaling ? '/ √dₖ' : 'unscaled'}</th>
                  <th className="px-3 py-2 text-right">softmax</th>
                  <th className="px-3 py-2 text-left">Value routed</th>
                </tr>
              </thead>
              <tbody>
                {projections.map((token, index) => (
                  <tr key={token.token} className="border-t border-slate-200">
                    <td className="px-3 py-3 font-black text-slate-900">{token.token}</td>
                    <td className="px-3 py-3 text-right font-mono">{row.blocked[index] ? 'masked' : row.dotProducts[index].toFixed(3)}</td>
                    <td className="px-3 py-3 text-right font-mono">{row.blocked[index] ? '−∞' : row.scaledScores[index].toFixed(3)}</td>
                    <td className="px-3 py-3 text-right font-mono font-black text-cyan-700">{(row.weights[index] * 100).toFixed(1)}%</td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-600">{fmtVector(token.v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 rounded-xl bg-slate-950 p-4 font-mono text-sm leading-7 text-cyan-100">
            Q = XWq · K = XWk · V = XWv<br />
            {useScaling ? 'scores = QKᵀ / √dₖ' : 'scores = QKᵀ  (scaling off)'}<br />
            weights = softmax(mask(scores))<br />
            context = weights · V
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-cyan-200 bg-cyan-50 p-4 text-cyan-950">
            <p className="text-xs font-black uppercase tracking-wide text-cyan-700">Hands-on challenge</p>
            <p className="mt-2 text-sm leading-6">Pick <strong>crossed</strong>, turn on causal attention, then predict which columns must become exactly zero before looking at the matrix.</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
            <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-amber-700"><AlertTriangle size={14} /> Interpretation trap</p>
            <p className="mt-2 text-sm leading-6">A large attention weight says which value vector is routed strongly. It does not prove that token is a human-readable explanation for the model's final prediction.</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
            <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-emerald-700"><ShieldCheck size={14} /> Boundary to remember</p>
            <p className="mt-2 text-sm leading-6">Bidirectional self-attention can read both sides of a token. Causal self-attention uses the same mechanism with a mask that removes future positions.</p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <BarChart3 size={16} /> Full attention matrix · rows are queries, columns are keys
        </div>
        <div className="grid grid-cols-[64px_repeat(5,minmax(40px,1fr))] gap-1.5 sm:grid-cols-[96px_repeat(5,minmax(48px,1fr))] sm:gap-2">
          <div />
          {projections.map((token) => <div key={token.token} className="truncate text-center text-xs font-black uppercase text-slate-500">{token.token}</div>)}
          {matrix.map((matrixRow, rowIndex) => (
            <React.Fragment key={projections[rowIndex].token}>
              <div className="flex items-center text-sm font-black text-slate-700">{projections[rowIndex].token}</div>
              {matrixRow.weights.map((value, colIndex) => (
                <MatrixCell
                  key={`${rowIndex}-${colIndex}`}
                  value={value}
                  active={rowIndex === queryIndex && colIndex === row.winnerIndex}
                  blocked={matrixRow.blocked[colIndex]}
                  label={matrixRow.blocked[colIndex]
                    ? `${projections[rowIndex].token} cannot attend to ${projections[colIndex].token}: masked`
                    : `${projections[rowIndex].token} attends to ${projections[colIndex].token} with weight ${(value * 100).toFixed(1)} percent`}
                />
              ))}
            </React.Fragment>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <BarChart3 size={16} /> Scaling lab · why divide by √dₖ?
        </div>
        <p className="max-w-4xl text-sm leading-6 text-slate-700">
          If q and k components are roughly unit-variance, a dot product over dₖ dimensions has
          variance dₖ, so raw scores grow like √dₖ. Softmax then saturates: one key takes nearly
          all the weight and the gradient factor p(1 − p) collapses toward zero. Dividing by √dₖ
          keeps score variance near 1 at any head size. This simulation draws one query and eight
          keys with Gaussian components at the dimension you choose; the same seed is reused, so
          only dₖ changes.
        </p>
        <label className="mt-4 grid max-w-xl gap-2 text-sm font-bold text-slate-700">
          Head dimension dₖ: {simulation.dimension}
          <input
            min="0"
            max={SCALING_DIMENSIONS.length - 1}
            step="1"
            type="range"
            value={dimensionIndex}
            onChange={(event) => setDimensionIndex(Number(event.target.value))}
          />
          <span className="flex justify-between text-xs font-semibold text-slate-500">
            {SCALING_DIMENSIONS.map((dimension) => <span key={dimension}>{dimension}</span>)}
          </span>
        </label>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <WeightBars
            title="Softmax of raw q · k"
            weights={simulation.rawWeights}
            detail={`Score std dev ${simulation.rawStdDev.toFixed(2)} · entropy ${simulation.rawEntropy.toFixed(2)} nats · largest weight ${(simulation.rawMaxWeight * 100).toFixed(1)}%`}
          />
          <WeightBars
            title={`Softmax of q · k / √${simulation.dimension}`}
            weights={simulation.scaledWeights}
            detail={`Score std dev ${simulation.scaledStdDev.toFixed(2)} · entropy ${simulation.scaledEntropy.toFixed(2)} nats · largest weight ${(simulation.scaledMaxWeight * 100).toFixed(1)}%`}
          />
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-700">
          At dₖ = 256 the raw row is effectively one-hot before training has learned anything.
          The scaled row stays a distribution the model can still move with gradients.
        </p>
      </section>


      <Plate
        label="Content addressing"
        title="A query finds content, not a position — and softmax dilutes it"
        note="Planted associative recall, seeded: keys are Gaussian vectors, the query is one stored key exactly, values are unit vectors. Argmax usually finds the planted item even at 512 keys, but the softmax mass on it collapses, so the mixed value is mostly other items. Retrieval by content works; sharp retrieval needs a score gap that grows like ln N, or a larger head dimension. The same keys and queries are reused at every length, so the sweep is paired."
      >
        {plan.retrieval16.map((row) => (
          <BarTrack
            key={row.n}
            label={`${row.n} keys, dₖ=16 — argmax correct ${(row.argmaxAccuracy * 100).toFixed(0)}%, value error ${(row.relativeValueError * 100).toFixed(0)}%`}
            value={`${(row.targetMass * 100).toFixed(1)}% mass`}
            width={row.targetMass * 100}
            tone="accent"
          />
        ))}
        <Readouts items={[
          {
            label: 'Same task, dₖ=4, 512 keys',
            value: `${(plan.retrieval4[3].argmaxAccuracy * 100).toFixed(0)}% argmax`,
            detail: `target mass ${(plan.retrieval4[3].targetMass * 100).toFixed(1)}% — a small head cannot keep many keys apart`,
          },
          {
            label: 'Gap for half the mass',
            value: `ln(N−1) = ${plan.dilution8192.gapForHalf.toFixed(1)} at N=8192`,
            detail: `a fixed gap of 2 keeps ${(plan.dilution128.targetWeight * 100).toFixed(1)}% at N=128 and ${(plan.dilution8192.targetWeight * 100).toFixed(2)}% at N=8192`,
          },
          {
            label: 'Identical keys',
            value: `${(plan.duplicates.perCopy * 100).toFixed(1)}% each`,
            detail: `four copies of one key split ${(plan.duplicates.total * 100).toFixed(0)}% of the mass exactly; if their values differ, no query can separate them`,
          },
        ]} />
      </Plate>

      <Plate
        label="Limits"
        title="No order, low-rank scores, outputs inside the value hull"
        note="Nothing in softmax(QKᵀ/√dₖ)V mentions position: permuting the tokens permutes the outputs identically, which is why positional encoding exists as its own lesson. The score matrix has rank at most dₖ, so score patterns of higher rank are unreachable however the projections are trained. And each output is a convex combination of values — positive weights summing to one — so it lies inside their hull and cannot amplify or subtract."
      >
        <Readouts items={[
          {
            label: 'Permute tokens, outputs follow',
            value: `max diff ${plan.permutation.plainMaxDiff.toExponential(0)}`,
            detail: `adding position vectors first breaks it: max diff ${plan.permutation.positionedMaxDiff.toFixed(3)}`,
          },
          {
            label: `Score rank at dₖ=${plan.rankHull.dimension}, N=${plan.rankHull.n}`,
            value: `${plan.rankHull.scoreRank}`,
            detail: `best rank-${plan.rankHull.dimension} approximation to a permutation score pattern still has ${(plan.rankHull.permutationBestRelativeError * 100).toFixed(0)}% relative error`,
          },
          {
            label: 'Output norm vs largest value norm',
            value: `${plan.rankHull.maxOutputNorm.toFixed(2)} ≤ ${plan.rankHull.maxValueNorm.toFixed(2)}`,
            detail: 'on the toy sentence above; a convex mix cannot exceed its largest ingredient',
          },
          {
            label: 'Attention is not symmetric',
            value: `max |W − Wᵀ| = ${plan.roles.matrixAsymmetry.toFixed(3)}`,
            detail: 'queries ask, keys advertise: swapping Wq and Wk changes the weights, while changing Wv leaves them exactly unchanged',
          },
        ]} />
      </Plate>

      <Plate
        label="Multi-head"
        title="Heads split the width; they do not multiply the cost"
        note="At fixed width d, splitting into h heads keeps projection parameters (4d² including the output matrix) and attention arithmetic (2N²d MACs) exactly constant. What changes is the number of separate row-stochastic mixes, each of dimension d/h, concatenated and mixed by the output projection. One head makes one convex mix; two heads can copy from two sources at once."
      >
        <Readouts items={[
          ...plan.multiHead.rows.map((row) => ({
            label: `${row.heads} head${row.heads > 1 ? 's' : ''}, d=${plan.multiHead.d}`,
            value: `dₖ=${row.headDim}`,
            detail: `${row.projectionParams.toLocaleString()} projection params, ${(row.attentionMacs / 1e6).toFixed(2)}M attention MACs at N=${plan.multiHead.n}`,
          })),
          {
            label: 'Copy from two sources',
            value: `1 head error ${plan.multiHead.singleHeadError.toFixed(2)}, 2 heads 0`,
            detail: 'target [1,1] from values [1,0] and [0,1]: one convex mix cannot reach it, two heads plus the output projection can',
          },
          {
            label: 'Scaling the query',
            value: 'exactly a temperature',
            detail: 'multiplying every query by 2 gives identical weights to temperature 0.5 — which is why the √dₖ divisor matters and why learned query norms set sharpness',
          },
        ]} />
      </Plate>

      <AssessmentPanel lessonId="self-attention" title="Self-attention check" />
    </div>
  );
}
