import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Steps } from '../_shared/notebook';
import {
  SCENARIOS, buildCausalDiscoveryLab, equivalenceClass, runPc, scoreRun,
} from './causalDiscoveryModel.js';

const fmt = (v, d = 3) => v.toFixed(d);
const pct = (v, d = 0) => `${(v * 100).toFixed(d)}%`;

const SCENARIO_LABELS = {
  main: 'Main graph A -> B -> D <- C (assumptions hold)',
  faithfulness: 'Faithfulness violation (paths cancel exactly)',
  latent: 'Latent confounder X <- L -> Y -> Z (L unobserved)',
  intervention: 'Interventional data do(B) on the main graph',
};

// Node positions per scenario for the two graph panels.
const POSITIONS = {
  main: [[70, 60], [190, 60], [310, 150], [310, 60]],
  faithfulness: [[70, 90], [200, 90], [330, 90]],
  latent: [[70, 90], [200, 90], [330, 90]],
  intervention: [[70, 60], [190, 60], [310, 150], [310, 60]],
};

function GraphPanel({ title, nodes, positions, directed, undirected, extra }) {
  const arrow = ([i, j], k) => {
    const [x1, y1] = positions[i];
    const [x2, y2] = positions[j];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const ux = dx / len;
    const uy = dy / len;
    const sx = x1 + ux * 20;
    const sy = y1 + uy * 20;
    const ex = x2 - ux * 24;
    const ey = y2 - uy * 24;
    return (
      <g key={`d${k}`} stroke="#0f766e" strokeWidth="2.4">
        <line x1={sx} y1={sy} x2={ex} y2={ey} />
        <path d={`M ${ex} ${ey} l ${-uy * 6 - ux * 11} ${ux * 6 - uy * 11} M ${ex} ${ey} l ${uy * 6 - ux * 11} ${-ux * 6 - uy * 11}`} fill="none" />
      </g>
    );
  };
  const plain = ([i, j], k) => {
    const [x1, y1] = positions[i];
    const [x2, y2] = positions[j];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const ux = dx / len;
    const uy = dy / len;
    return (
      <line key={`u${k}`} x1={x1 + ux * 20} y1={y1 + uy * 20}
        x2={x2 - ux * 20} y2={y2 - uy * 20}
        stroke="#b45309" strokeWidth="2.4" strokeDasharray="6 4" />
    );
  };
  return (
    <g>
      <text x="10" y="22" fontSize="13" fontWeight="600" fill="#1e3a5f">{title}</text>
      {extra}
      {undirected.map(plain)}
      {directed.map(arrow)}
      {nodes.map((name, i) => (
        <g key={name}>
          <circle cx={positions[i][0]} cy={positions[i][1]} r="18" fill="#eef2f7" stroke="#1e3a5f" strokeWidth="1.6" />
          <text x={positions[i][0]} y={positions[i][1] + 5} fontSize="15" fontWeight="600"
            textAnchor="middle" fill="#1e3a5f">{name}</text>
        </g>
      ))}
    </g>
  );
}

export default function CausalDiscovery() {
  const [scenarioId, setScenarioId] = useState('main');
  const [n, setN] = useState(500);
  const [alpha, setAlpha] = useState(0.01);
  const [population, setPopulation] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildCausalDiscoveryLab, []);

  const isIntervention = scenarioId === 'intervention';
  const scenario = SCENARIOS[isIntervention ? 'main' : scenarioId];
  const result = useMemo(
    () => runPc(scenario, { n, alpha, seed: 7, population }),
    [scenario, n, alpha, population],
  );
  const score = scoreRun(scenario, result);
  const members = equivalenceClass(result.skeleton, result.vStructures, scenario.nodes.length);
  const names = scenario.nodes;
  const edgeText = (edges, sep) => edges.map(([i, j]) => `${names[i]}${sep}${names[j]}`).join(', ') || 'none';
  const sepsetText = [...result.sepsets.entries()]
    .map(([pair, given]) => {
      const [i, j] = pair.split('-').map(Number);
      return `${names[i]} _|_ ${names[j]} given {${given.map((g) => names[g]).join(', ')}}`;
    }).join(' · ') || 'none deleted';
  const [smallN, shippedStudy, hugeN, bigAlpha, tinyAlpha] = lab.studies;
  const studyText = lab.studies.map((s) => (
    `n=${s.n}, alpha=${s.alpha}: precision ${fmt(s.precision)}, recall ${fmt(s.recall)}, exact skeleton ${pct(s.exactSkeletonRate)}, compelled-correct ${pct(s.orientationAccuracy)} of true edges, wrong compelled ${fmt(s.compelledWrongPerRun, 2)}/run`
  )).join(' · ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Causal discovery"
        title="Data orients less than you think"
        note="Planted linear-Gaussian structural equations with known ground truth, and the PC algorithm implemented for real in the page model: Fisher-z partial-correlation tests on the sample covariance of seeded generated data (or the exact population covariance in population mode), skeleton search over conditioning sets of increasing size with separating sets recorded, v-structure orientation, Meek rules to the CPDAG, and the Markov equivalence class enumerated by brute force. Honest limits, which are PC's own assumptions: relationships are linear-Gaussian so partial correlation is the right test; faithfulness and causal sufficiency are assumed and then broken on purpose in two scenarios; nothing here handles nonlinearity, selection bias or hidden variables gracefully (FCI exists for the last). Neighbours: causal graphs and DAGs (given a graph, what to adjust for), treatment effects and propensity scores (estimating an effect once identification is settled)."
      >
        <Steps items={[
          { title: 'Start complete, delete by independence', body: 'PC begins with every pair connected and deletes an edge when some conditioning set makes the pair independent, testing partial correlation with Fisher-z. Conditioning sets grow level by level, and the set that separated a pair (its sepset) is remembered: orientation later depends on it. On the main graph A-C and B-C separate marginally, and A-D separates given B, leaving the path A-B-D-C.', pass: true },
          { title: 'Only colliders orient for free', body: 'An unshielded triple X-Y-Z whose middle Y is missing from the sepset of X and Z must be a collider X -> Y <- Z, because conditioning on a collider creates dependence while chains and forks are separated by their middle. Here B-D-C qualifies (B and C separated marginally), so B -> D <- C is compelled. A-B-D does not: B is in the sepset of A and D.', pass: true },
          { title: 'Meek rules, then honesty about the rest', body: 'Meek rules propagate orientations that avoid new colliders or cycles. Nothing orients A-B, and nothing can: A -> B -> D <- C and A <- B -> D <- C imply exactly the same conditional independencies. PC returns the CPDAG, the graph of what is compelled, and the equivalence class here has exactly two members. Infinite observational data does not shrink it.', pass: true },
          { title: 'Interventions orient what observation cannot', body: 'Set B by experiment, do(B), and the A-B dependence vanishes if A -> B (the arrow into B is cut) but would remain if B -> A. One interventional dataset therefore settles the edge that no observational sample size can. This is the gap between discovery from data and design of experiments.', pass: true },
        ]}
        />
        <svg viewBox="0 0 800 210" className="w-full" role="img"
          aria-label={`True graph against the CPDAG PC returns for ${SCENARIO_LABELS[scenarioId]}: skeleton precision ${fmt(score.precision)}, recall ${fmt(score.recall)}, ${result.directed.length} compelled edges, ${result.undirected.length} undirected`}>
          <g transform="translate(0,10)">
            <GraphPanel title="Planted truth" nodes={names} positions={POSITIONS[scenarioId]}
              directed={scenario.trueEdges} undirected={[]}
              extra={scenarioId === 'latent' ? (
                <g>
                  <circle cx={135} cy={30} r="16" fill="none" stroke="#be123c" strokeDasharray="4 3" />
                  <text x={135} y={35} fontSize="13" textAnchor="middle" fill="#be123c">L</text>
                  <line x1={125} y1={42} x2={82} y2={72} stroke="#be123c" strokeDasharray="4 3" />
                  <line x1={148} y1={42} x2={192} y2={72} stroke="#be123c" strokeDasharray="4 3" />
                </g>
              ) : null}
            />
          </g>
          <g transform="translate(400,10)">
            <GraphPanel
              title={isIntervention ? 'After do(B): A -> B compelled by intervention' : `PC returns (CPDAG)${population ? ', population' : `, n=${n}, alpha=${alpha}, seed 7`}`}
              nodes={names} positions={POSITIONS[scenarioId]}
              directed={isIntervention ? [[0, 1], [1, 3], [2, 3]] : result.directed}
              undirected={isIntervention ? [] : result.undirected}
            />
          </g>
          <text x="10" y="202" fontSize="12" fill="#475569">
            Teal arrows are compelled orientations; amber dashed edges are in the skeleton but unoriented in every equivalent DAG.
          </text>
        </svg>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            Scenario
            <select value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2">
              {Object.entries(SCENARIO_LABELS).map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {`Sample size n = ${n} (seed 7; population mode ignores n and alpha)`}
            <input type="range" min="30" max="5000" step="10" value={n}
              onChange={(e) => setN(Number(e.target.value))} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Significance level alpha for each Fisher-z test
            <select value={alpha} onChange={(e) => setAlpha(Number(e.target.value))}
              className="rounded-lg border border-slate-300 px-3 py-2">
              <option value={0.0001}>0.0001 (deletes true edges at small n)</option>
              <option value={0.01}>0.01 (shipped)</option>
              <option value={0.05}>0.05</option>
              <option value={0.2}>0.2 (keeps spurious edges)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Covariance source
            <select value={population ? 'population' : 'sample'}
              onChange={(e) => setPopulation(e.target.value === 'population')}
              className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="sample">Sample covariance of seeded generated data</option>
              <option value="population">Exact population covariance (infinite-data oracle)</option>
            </select>
          </label>
        </div>

        <Readouts columns={3} items={[
          {
            label: `Selected run: ${SCENARIO_LABELS[scenarioId]}`,
            value: isIntervention
              ? `cov(A, B) observational ${fmt(lab.intervention.obsCovAB)} -> under do(B) ${fmt(lab.intervention.doCovAB)}; cov(B, D) ${fmt(lab.intervention.obsCovBD)} -> ${fmt(lab.intervention.doCovBD)} (the structural 0.9); equivalence class 2 -> 1`
              : `skeleton ${edgeText(result.skeleton, '-')} · compelled ${edgeText(result.directed, ' -> ')} · undirected ${edgeText(result.undirected, '-')} · precision ${fmt(score.precision)}, recall ${fmt(score.recall)} against planted truth · equivalence class size ${members.length}`,
            detail: isIntervention
              ? 'Under do(B), B is assigned independently of everything, so any remaining A-B dependence would have to run B -> A. There is none: cov(A, B) drops from 0.8 to exactly 0, while B still drives D (cov(B, D) = 0.9, the structural coefficient, since Var(B) is now 1). That orients A -> B and collapses the two-member equivalence class to the true graph. No observational sample, however large, contains this information; the intervention is new information, not more data.'
              : `Separations found: ${sepsetText}. V-structures oriented: ${result.vStructures.map(([a, b, c]) => `${names[a]} -> ${names[b]} <- ${names[c]}`).join(', ') || 'none'}. ${result.tests.length} Fisher-z tests were run. An undirected edge is not a failure of the algorithm: it marks an orientation no observational dataset can settle, because both directions sit in the same Markov equivalence class.`,
          },
          {
            label: 'Main graph at shipped settings and in the population limit',
            value: `n=500, alpha=0.01, seed 7: skeleton ${edgeText(lab.shipped.skeleton, '-')}, compelled ${edgeText(lab.shipped.directed, ' -> ')}, undirected ${edgeText(lab.shipped.undirected, '-')} · population PC identical · equivalence class exactly ${lab.equivalenceClass.length} DAGs, differing only on A-B`,
            detail: 'The sample run already matches the infinite-data answer, and that answer still leaves A-B undirected. Brute-force enumeration of all acyclic orientations of the skeleton with the same v-structures finds two members: A -> B -> D <- C (the truth) and A <- B -> D <- C. Both imply A independent of C, B independent of C marginally but dependent given D, and A independent of D given B. Reporting either one as "the discovered graph" overclaims by exactly one arrow.',
          },
          {
            label: 'Errors over 200 seeded replicates per setting',
            value: studyText,
            detail: `At n=50 true edges are deleted (recall ${fmt(smallN.recall)}, exact skeleton only ${pct(smallN.exactSkeletonRate)} of runs) and wrong orientations get compelled ${fmt(smallN.compelledWrongPerRun, 2)} times per run, because one bad sepset manufactures or destroys a v-structure. Large alpha errs the other way: at alpha=0.2 spurious edges survive (precision ${fmt(bigAlpha.precision)}). Fixed alpha does not wash out with data either: at n=5000 precision is ${fmt(hugeN.precision)} and the exact skeleton rate ${pct(hugeN.exactSkeletonRate)}, since each test still false-positives at rate alpha. Tiny alpha at n=50 is worst of all (recall ${fmt(tinyAlpha.recall)}). And at the shipped setting orientation accuracy is capped at ${pct(shippedStudy.orientationAccuracy)} of true edges, forever, by equivalence rather than noise.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Failure mode: faithfulness violation',
            value: `A -> B (0.8), B -> C (0.8), A -> C direct (-0.64): cov(A, C) = ${fmt(lab.faithfulness.covAC)} exactly, partial correlation given B = ${fmt(lab.faithfulness.partialACgivenB)} · population PC skeleton ${edgeText(lab.faithfulness.pc.skeleton, '-')} in A,B,C order, recall ${fmt(lab.faithfulness.score.recall)}`,
            detail: 'The direct effect -0.64 exactly cancels the indirect 0.8 x 0.8 = 0.64, so A and C are marginally independent although directly connected: an independence the graph does not imply, breaking faithfulness. PC deletes A-C at level 0 and never re-adds it, even though conditioning on B reveals partial correlation -0.447. Worse, the empty sepset makes A-B-C look like a collider, so PC compels C -> B, an orientation against the truth. Near-cancellation is the realistic version: weak marginal signal, edge deleted at moderate n, orientation poisoned downstream.',
          },
          {
            label: 'Failure mode: latent confounder',
            value: `X <- L -> Y with loadings 0.9: cov(X, Y) = ${fmt(lab.latent.covXY)} with no X-Y edge · population PC skeleton X-Y, Y-Z, precision ${fmt(lab.latent.score.precision)}, nothing compelled`,
            detail: 'Causal sufficiency fails: L is unobserved, so X and Y are dependent given every observed set and PC keeps a spurious X-Y edge it can neither remove nor orient. Half the returned skeleton is fiction. This is the standard observational-data trap in discovery clothing: the edge is real dependence and fake causation. Algorithms that allow latent confounders (FCI and relatives) return bidirected edges X <-> Y instead, at the price of orienting even less elsewhere.',
          },
          {
            label: 'What would orient A-B, priced',
            value: 'Observational: nothing, at any n (class size stays 2 in the population limit) · do(B): cov(A, B) 0.8 -> 0, class size 1 · background knowledge "A precedes B": also class size 1, by assumption rather than data',
            detail: 'Three kinds of extra input break equivalence: an intervention on B (or A), temporal order, or functional-form assumptions such as non-Gaussian noise (LiNGAM) or nonlinear additive noise, which make directions distinguishable from observational data alone. Each is an assumption or an experiment, not a bigger sample. When a discovery paper reports a fully oriented graph from observational data, one of these inputs is doing the work; find it before believing the arrows.',
          },
        ]}
        />
        <Formula lines={[
          'SEM (main): B = 0.8 A + e, D = 0.9 B + 0.9 C + e, unit Gaussian noise; cov(A, B) = 0.8, cov(A, C) = cov(B, C) = 0',
          'Partial correlation from the precision matrix of {i, j} plus conditioning set: r = -P_ij / sqrt(P_ii P_jj)',
          'Fisher-z test: z = sqrt(n - |S| - 3) atanh(r), delete the edge when the two-sided p-value exceeds alpha',
          'V-structure: unshielded X-Y-Z with Y not in sepset(X, Z) orients X -> Y <- Z; Meek rules 1-3 then propagate to the CPDAG',
          'Markov equivalence: same skeleton and same v-structures; here {A -> B -> D <- C, A <- B -> D <- C}, size 2',
          'Faithfulness break: cov(A, C) = 0.8*0.8 - 0.64 = 0 despite the direct A -> C edge',
        ]}
        />
        <Note tone="accent" label="Check" title="A vendor runs PC on ten million observational rows and reports the fully oriented graph A -> B -> D <- C. What is wrong?">
          <p>{showAnswer
            ? 'The A -> B arrow. A <- B -> D <- C implies exactly the same conditional independencies, so the two graphs are Markov equivalent and no observational sample size separates them: population PC on this page returns A-B undirected with an equivalence class of exactly two. Ten million rows shrink sampling error to nothing and leave the equivalence untouched. The vendor either added background knowledge, an intervention, or a functional-form assumption without saying so, or oriented the edge by an arbitrary tie-break and reported it as discovery. Ask which edges are compelled in the CPDAG, and what extra input oriented the rest. The B -> D and C -> D arrows, by contrast, are compelled by the v-structure at D and are legitimately data-driven, given faithfulness and causal sufficiency.'
            : 'Count the arrows the data actually compels, and ask what oriented the rest.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../causal-graphs-dags">causal graphs and DAGs</a>{' '}
          (given a graph, which adjustment sets identify an effect),{' '}
          <a href="../treatment-effects">treatment effects</a> and{' '}
          <a href="../propensity-scores">propensity scores</a> (estimating the
          effect once identification is settled, and what unobserved
          confounding does to both).
        </p>
      </Plate>
    </div>
  );
}
