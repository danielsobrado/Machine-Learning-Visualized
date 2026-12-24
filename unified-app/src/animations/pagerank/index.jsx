import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  PRESETS, convergenceSweep, inDegrees, linkFarm, outDegrees,
  personalizationVector, powerIteration, presetById, rankBreakdown,
  simulateSurfer, solveStationary,
} from './pagerankModel';

const pct = (v, digits = 1) => `${(v * 100).toFixed(digits)}%`;

function Graph({ nodes, edges, ranks, selected, onNodeClick }) {
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const maxRank = Math.max(...ranks, 0.01);
  return (
    <svg viewBox="0 0 560 360" className="w-full" role="img" aria-label="Link graph with node size proportional to PageRank">
      <defs>
        <marker id="pr-arrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
          <path d="M0,0 L7,3 L0,6 Z" fill="#64748b" />
        </marker>
      </defs>
      {edges.map(([from, to]) => {
        const a = byId[from];
        const b = byId[to];
        if (!a || !b) return null;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        return (
          <line
            key={`${from}-${to}`}
            x1={a.x + (dx / len) * 18}
            y1={a.y + (dy / len) * 18}
            x2={b.x - (dx / len) * 26}
            y2={b.y - (dy / len) * 26}
            stroke="#94a3b8"
            strokeWidth="1.5"
            markerEnd="url(#pr-arrow)"
          />
        );
      })}
      {nodes.map((node, i) => {
        const r = 14 + 26 * Math.sqrt(ranks[i] / maxRank);
        const isSelected = selected === node.id;
        return (
          <g key={node.id} transform={`translate(${node.x},${node.y})`}>
            <circle
              r={r}
              fill={isSelected ? '#ffedd5' : '#ffffff'}
              stroke={isSelected ? '#ea580c' : '#334155'}
              strokeWidth={isSelected ? 3 : 1.5}
              className="cursor-pointer"
              onClick={() => onNodeClick(node.id)}
            />
            <text dy="-2" textAnchor="middle" className="pointer-events-none fill-slate-900 text-[11px] font-bold">
              {node.id}
            </text>
            <text dy="11" textAnchor="middle" className="pointer-events-none fill-slate-600 font-mono text-[10px]">
              {pct(ranks[i])}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export default function PagerankAnimation() {
  const [presetId, setPresetId] = useState('authority');
  const [nodes, setNodes] = useState(() => presetById('authority').nodes);
  const [edges, setEdges] = useState(() => presetById('authority').edges);
  const [damping, setDamping] = useState(0.85);
  const [focus, setFocus] = useState(null);
  const [strength, setStrength] = useState(0);
  const [selected, setSelected] = useState(null);
  const [farmSize, setFarmSize] = useState(4);
  const [surferSteps, setSurferSteps] = useState(20000);

  const ids = nodes.map((n) => n.id);
  const idsKey = ids.join(',');
  const v = useMemo(
    () => personalizationVector(ids, focus, strength),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [idsKey, focus, strength],
  );
  const iteration = useMemo(
    () => powerIteration(ids, edges, { damping, v }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [idsKey, edges, damping, v],
  );
  const solved = useMemo(
    () => solveStationary(ids, edges, { damping, v }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [idsKey, edges, damping, v],
  );
  const ranks = solved || iteration.ranks;
  const breakdown = rankBreakdown(ids, edges, ranks, { damping, v });
  const indeg = inDegrees(ids, edges);
  const outdeg = outDegrees(ids, edges);
  const danglingMass = ids.reduce((s, id, i) => s + (outdeg[id] === 0 ? ranks[i] : 0), 0);
  const surfer = useMemo(
    () => simulateSurfer(ids, edges, { damping, v, steps: surferSteps }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [idsKey, edges, damping, v, surferSteps],
  );
  const surferError = Math.max(...surfer.map((x, i) => Math.abs(x - ranks[i])));
  const sweep = useMemo(
    () => convergenceSweep(ids, edges, { v }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [idsKey, edges, v],
  );
  const farm = useMemo(
    () => linkFarm({ farmSize, damping: Math.min(damping, 0.99) }),
    [farmSize, damping],
  );
  const topIndex = ranks.indexOf(Math.max(...ranks));
  const solveGap = solved
    ? Math.max(...solved.map((x, i) => Math.abs(x - iteration.ranks[i])))
    : null;

  const loadPreset = (id) => {
    const preset = presetById(id);
    setPresetId(id);
    setNodes(preset.nodes);
    setEdges(preset.edges);
    setSelected(null);
    setFocus(null);
    setStrength(0);
  };

  const onNodeClick = (id) => {
    if (!selected || selected === id) {
      setSelected(selected === id ? null : id);
      return;
    }
    setEdges((prev) => (prev.some(([a, b]) => a === selected && b === id)
      ? prev.filter(([a, b]) => !(a === selected && b === id))
      : [...prev, [selected, id]]));
  };

  const addNode = () => {
    if (nodes.length >= 10) return;
    let k = nodes.length + 1;
    while (ids.includes(`Page${k}`)) k += 1;
    const angle = (nodes.length / 10) * Math.PI * 2;
    setNodes([...nodes, {
      id: `Page${k}`,
      x: 280 + 200 * Math.cos(angle),
      y: 180 + 130 * Math.sin(angle),
    }]);
  };

  const removeSelected = () => {
    if (!selected || nodes.length <= 2) return;
    setNodes(nodes.filter((n) => n.id !== selected));
    setEdges(edges.filter(([a, b]) => a !== selected && b !== selected));
    if (focus === selected) { setFocus(null); setStrength(0); }
    setSelected(null);
  };

  const rows = ids
    .map((id, i) => ({ id, i, rank: ranks[i] }))
    .sort((a, b) => b.rank - a.rank);

  return (
    <div className="space-y-6">
      <Plate
        label="PageRank"
        title="One strong link beats four weak ones"
        note="PageRank is the stationary distribution of a random surfer who follows a random outlink with probability d and teleports according to v with probability 1 − d. Dangling pages (no outlinks) are treated as linking to every page according to v, so no probability mass leaks. Ranks below are exact: power iteration and a linear solve of π = πG agree to the digits shown. Click a page to select it, then click another to toggle that link."
      >
        <Formula lines={[
          'G = d·(P + a·vᵀ) + (1 − d)·1·vᵀ,   π = πG,   Σπ = 1',
          'PR(v) = (1 − d)·v(v) + d·[ Σ_{u→v} PR(u)/outdeg(u) + danglingMass·v(v) ]',
        ]} />
        <ControlBench label="Graph preset">
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                aria-pressed={presetId === preset.id}
                onClick={() => loadPreset(preset.id)}
                className={`rounded border px-3 py-1.5 text-sm font-semibold ${
                  presetId === preset.id
                    ? 'border-orange-600 bg-orange-600 text-white'
                    : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <Slider
            label="Damping d"
            value={damping}
            min={0}
            max={1}
            step={0.01}
            onChange={setDamping}
            format={(x) => x.toFixed(2)}
            help="d = 1 removes teleportation entirely — try it on the trap and periodic presets."
          />
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Personalization focus</span></span>
            <select
              value={focus || ''}
              onChange={(e) => {
                setFocus(e.target.value || null);
                if (e.target.value && strength === 0) setStrength(0.9);
              }}
              className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm"
            >
              <option value="">Uniform teleport</option>
              {ids.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
          </label>
          <Slider
            label="Personalization strength"
            value={strength}
            min={0}
            max={1}
            step={0.05}
            onChange={setStrength}
            format={(x) => x.toFixed(2)}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={addNode} className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800">
              Add page
            </button>
            <button type="button" onClick={removeSelected} disabled={!selected} className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 disabled:opacity-40">
              Remove selected
            </button>
            <button type="button" onClick={() => loadPreset(presetId)} className="rounded border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800">
              Reset graph
            </button>
          </div>
        </ControlBench>
        <p className="mt-3 text-sm leading-6 text-slate-700">{presetById(presetId).note}</p>
        <Graph nodes={nodes} edges={edges} ranks={ranks} selected={selected} onNodeClick={onNodeClick} />
        <Readouts
          items={[
            { label: 'Top page', value: `${ids[topIndex]} ${pct(ranks[topIndex])}`, detail: `indegree ${indeg[ids[topIndex]]}` },
            {
              label: 'Power iteration',
              value: iteration.converged ? `${iteration.iterations} iterations` : 'did not converge',
              detail: `final L1 residual ${iteration.finalResidual.toExponential(1)}`,
            },
            {
              label: 'Linear solve check',
              value: solved ? `agrees to ${solveGap.toExponential(0)}` : 'singular at d = 1',
              detail: solved ? 'π from (I − G) solve' : 'stationary distribution not unique',
            },
            { label: 'Dangling mass', value: pct(danglingMass), detail: 'redistributed by v each step' },
          ]}
        />
        {damping >= 1 && (
          <Note tone="warning" label="d = 1 is not fine">
            Without teleportation there is no guarantee of a unique stationary
            distribution, and power iteration may oscillate forever (periodic
            pair, authority preset) or drain into a spider trap and assign the
            rest of the web exactly zero. The ranks shown are wherever iteration
            stopped, with the residual above saying so — not a converged answer.
          </Note>
        )}
      </Plate>

      <Plate
        label="Rank accounting"
        title="Where each page's rank comes from"
        note="Every rank splits into teleport, dangling redistribution, and link flow. A page with indegree zero still gets its teleport share; a dangling page can rank first while contributing all of its mass back through v. The surfer column is a seeded Monte Carlo walk on the same matrix — it estimates the exact ranks, it does not define them."
      >
        <Slider
          label="Surfer steps (seeded)"
          value={surferSteps}
          min={1000}
          max={200000}
          step={1000}
          onChange={setSurferSteps}
          format={(x) => x.toLocaleString()}
          help={`Largest |empirical − exact| right now: ${pct(surferError, 2)}.`}
        />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-1 pr-3 font-bold">Page</th>
                <th className="py-1 pr-3 font-bold">In / out links</th>
                <th className="py-1 pr-3 font-bold">PageRank</th>
                <th className="py-1 pr-3 font-bold">Teleport</th>
                <th className="py-1 pr-3 font-bold">Dangling</th>
                <th className="py-1 pr-3 font-bold">Links</th>
                <th className="py-1 pr-3 font-bold">Surfer</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ id, i, rank }) => (
                <tr key={id} className="border-t border-slate-200">
                  <td className="py-1.5 pr-3 font-semibold text-slate-800">
                    {id}{outdeg[id] === 0 ? ' (dangling)' : ''}
                  </td>
                  <td className="py-1.5 pr-3 font-mono">{indeg[id]} / {outdeg[id]}</td>
                  <td className="py-1.5 pr-3 font-mono font-bold">{pct(rank, 2)}</td>
                  <td className="py-1.5 pr-3 font-mono">{pct(breakdown[i].fromTeleport, 2)}</td>
                  <td className="py-1.5 pr-3 font-mono">{pct(breakdown[i].fromDangling, 2)}</td>
                  <td className="py-1.5 pr-3 font-mono">{pct(breakdown[i].fromLinks, 2)}</td>
                  <td className="py-1.5 pr-3 font-mono">{pct(surfer[i], 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Plate>

      <Plate
        label="Convergence"
        title="Damping is the contraction factor"
        note="Each iteration multiplies the L1 error by at most d, so the iteration count to a fixed tolerance grows like 1/(1 − d). That is the price of letting link structure speak louder: d = 0.85 is a convention balancing signal against a surfer who eventually gets bored, not a law of nature."
      >
        <div className="space-y-2">
          {sweep.map((row) => (
            <BarTrack
              key={row.damping}
              label={`d = ${row.damping}`}
              value={`${row.iterations.toLocaleString()} iterations`}
              width={Math.min(100, (Math.log10(row.iterations + 1) / Math.log10(23016)) * 100)}
            />
          ))}
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Iterations to L1 residual below 1e-10 on the current graph, from the
          teleport vector. At d = 0 the answer is v itself in one step; at
          d = 0.999 the same graph needs tens of thousands of steps, and at
          d = 1 convergence is no longer guaranteed at all.
        </p>
      </Plate>

      <Plate
        label="Manipulation"
        title="A link farm buys rank, at diminishing returns"
        note="Farm pages link only to the target, and the target links back to the farm so rank recycles instead of escaping. The honest baseline keeps the same pages and teleport mass, with farm pages linking to the hub instead — so the gain below is pure structure, not extra pages."
      >
        <Slider
          label="Farm pages"
          value={farmSize}
          min={1}
          max={16}
          step={1}
          onChange={setFarmSize}
        />
        <Readouts
          items={[
            { label: 'Target, honest', value: pct(farm.honestTarget, 2) },
            { label: 'Target, farmed', value: pct(farm.farmedTarget, 2) },
            { label: 'Gain', value: `${farm.gain.toFixed(2)}×`, detail: `d = ${Math.min(damping, 0.99).toFixed(2)}` },
            { label: 'Farm share of rank', value: pct(farm.farmShare), detail: 'held by farm pages' },
          ]}
        />
        <p className="mt-3 text-sm leading-6 text-slate-700">
          The tell is structural, not numerical: farm pages have indegree only
          from the target, outdegree one, and no links from the honest web.
          Defenses attack exactly that — discounting reciprocal and
          near-duplicate link patterns, seeding teleport from trusted pages
          (personalization above), or requiring rank to flow from pages that
          themselves earned it from outside the farm.
        </p>
      </Plate>

      <Plate label="Failure modes" title="Where the surfer model misleads">
        <NoteRow>
          <Note label="Rank sinks">
            A closed set with no outlinks to the rest — a spider trap — collects
            mass at rate set by teleportation alone. At d = 0.85 the trap preset
            still holds about three quarters of all rank.
          </Note>
          <Note label="Teleport is an editorial choice">
            Uniform v says every page is equally likely to be a starting point.
            Personalizing v on trusted seeds changes rankings as much as the
            link graph does; topic-sensitive PageRank is this knob, turned
            deliberately.
          </Note>
          <Note label="Stationary ≠ important">
            π is where a memoryless surfer spends time. It says nothing about
            relevance to a query, freshness, or quality — which is why real
            ranking systems use it, at most, as one signal among many.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “More incoming links always means higher rank, and d = 1 is the pure
          version.” In the authority preset Popular has four incoming links and
          Target has one, yet Target outranks Popular more than five to one —
          the hub's single vote is undiluted and the leaves have almost no rank
          to give. And d = 1 is not purer, it is broken: no unique stationary
          distribution, oscillation on periodic graphs, and total absorption by
          spider traps, all measurable above by pushing the damping slider to
          the end.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/markov-chains">Markov chains</a> ·{' '}
          <a className="font-bold underline" href="/animation/eigenvalue">Eigenvalues</a> ·{' '}
          <a className="font-bold underline" href="/animation/value-iteration">Value iteration</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="pagerank" title="PageRank check" />
    </div>
  );
}
