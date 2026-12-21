import React, { useMemo, useRef, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack,
  ControlBench,
  Formula,
  Note,
  NoteRow,
  Plate,
  Readouts,
  Slider,
} from '../_shared/notebook';
import {
  DIMENSION_STEPS,
  PEARSON_A,
  PEARSON_B,
  SEARCH_ITEMS,
  SEARCH_QUERY,
  TFIDF_DOCS,
  TFIDF_QUERY,
  VECTOR_PRESETS,
} from './cosineConfig.js';
import {
  anisotropyLab,
  buildCosineLab,
  cosineSimilarity,
  hubnessLab,
  normFlipLab,
  pearsonCorrelation,
  randomCosineStats,
  unitSphereDistance,
} from './cosineModel.js';

const fixed = (value, digits = 3) => (value === null || value === undefined || !Number.isFinite(value) ? 'undefined' : value.toFixed(digits));
const pct = (value) => `${(value * 100).toFixed(1)}%`;

function Ranking({ title, rows, metric }) {
  return (
    <div>
      <h4 className="text-sm font-black uppercase tracking-wide text-slate-600">{title}</h4>
      <div className="mt-2 space-y-1">
        {rows.map((row, index) => (
          <div key={row.id} className="flex items-center justify-between gap-3 rounded bg-slate-50 px-3 py-2 text-sm">
            <span><strong>#{index + 1}</strong> {row.label}</span>
            <span className="font-mono font-bold text-slate-700">
              {metric === 'cosine' ? fixed(row.cosine) : metric === 'dot' ? row.dot.toFixed(2) : row.euclidean.toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function VectorPlot({ a, b, setA, setB }) {
  const svgRef = useRef(null);
  const dragRef = useRef(null);
  const toSvg = ([x, y]) => [x, -y];

  function move(event) {
    if (!dragRef.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 10 - 5;
    const y = 5 - ((event.clientY - rect.top) / rect.height) * 10;
    const clamp = (value) => Math.max(-4.6, Math.min(4.6, Math.round(value * 10) / 10));
    const point = [clamp(x), clamp(y)];
    if (dragRef.current === 'a') setA(point);
    else setB(point);
  }

  const [ax, ay] = toSvg(a);
  const [bx, by] = toSvg(b);
  const normA = Math.hypot(a[0], a[1]);
  const normB = Math.hypot(b[0], b[1]);
  const unitA = normA > 0 ? [a[0] / normA, -a[1] / normA] : null;
  const unitB = normB > 0 ? [b[0] / normB, -b[1] / normB] : null;

  return (
    <svg
      ref={svgRef}
      viewBox="-5 -5 10 10"
      className="mx-auto w-full max-w-md touch-none select-none"
      role="img"
      aria-label="Draggable vectors A and B"
      onPointerMove={move}
      onPointerUp={() => { dragRef.current = null; }}
      onPointerLeave={() => { dragRef.current = null; }}
    >
      <circle cx="0" cy="0" r="1" fill="none" stroke="#cbd5e1" strokeDasharray="0.08 0.08" strokeWidth="0.03" />
      <line x1="-5" y1="0" x2="5" y2="0" stroke="#e2e8f0" strokeWidth="0.03" />
      <line x1="0" y1="-5" x2="0" y2="5" stroke="#e2e8f0" strokeWidth="0.03" />
      {unitA && unitB && (
        <line x1={unitA[0]} y1={unitA[1]} x2={unitB[0]} y2={unitB[1]} stroke="#94a3b8" strokeDasharray="0.1 0.07" strokeWidth="0.04" />
      )}
      <line x1="0" y1="0" x2={ax} y2={ay} stroke="#ea580c" strokeWidth="0.09" />
      <line x1="0" y1="0" x2={bx} y2={by} stroke="#334155" strokeWidth="0.09" />
      <circle
        cx={ax} cy={ay} r="0.32" fill="#ea580c" stroke="#fff" strokeWidth="0.06" className="cursor-grab"
        onPointerDown={(event) => { dragRef.current = 'a'; event.target.setPointerCapture?.(event.pointerId); }}
      />
      <circle
        cx={bx} cy={by} r="0.32" fill="#334155" stroke="#fff" strokeWidth="0.06" className="cursor-grab"
        onPointerDown={(event) => { dragRef.current = 'b'; event.target.setPointerCapture?.(event.pointerId); }}
      />
      <text x={ax + 0.35} y={ay - 0.2} fontSize="0.55" fontWeight="800" fill="#ea580c">A</text>
      <text x={bx + 0.35} y={by - 0.2} fontSize="0.55" fontWeight="800" fill="#334155">B</text>
    </svg>
  );
}

export default function CosineSimilarityAnimation() {
  const [a, setA] = useState(VECTOR_PRESETS[0].a);
  const [b, setB] = useState(VECTOR_PRESETS[0].b);
  const [normB, setNormB] = useState(2);
  const [offset, setOffset] = useState(5);
  const [dimIndex, setDimIndex] = useState(5);
  const [alpha, setAlpha] = useState(2);
  const [revealed, setRevealed] = useState(false);

  const lab = useMemo(() => buildCosineLab({
    a, b, scaleA: 1, scaleB: 1, query: SEARCH_QUERY, items: SEARCH_ITEMS,
  }), [a, b]);
  const flip = useMemo(() => normFlipLab({ normB }), [normB]);
  const dimension = DIMENSION_STEPS[dimIndex];
  const randomStats = useMemo(() => randomCosineStats({ dimension }), [dimension]);
  const anisotropy = useMemo(() => anisotropyLab({ alpha }), [alpha]);
  const hubness = useMemo(() => hubnessLab({ alpha }), [alpha]);

  const offsetA = PEARSON_A.map((value) => value + offset);
  const offsetB = PEARSON_B.map((value) => value + offset);
  const pearsonCosine = cosineSimilarity(offsetA, offsetB);
  const pearson = pearsonCorrelation(offsetA, offsetB);

  return (
    <div className="space-y-6">
      <Plate
        label="Vector geometry"
        title="Cosine Similarity"
        note="Cosine measures direction: A·B / (||A|| ||B||). The geometry is simple; what breaks in practice is thresholds, norms and shared components. Every number below is computed live, seeded where random."
      >
        <Formula lines={[
          'cos(A, B) = A·B / (||A|| ||B||) = normalize(A) · normalize(B)',
          '||normalize(A) − normalize(B)|| = sqrt(2 − 2cos)   on the unit sphere',
          'Pearson r = cos(A − mean(A), B − mean(B))   cosine after centering',
        ]} />
      </Plate>

      <Plate label="Drag the endpoints" title="Angle, not length" note="Drag A or B. Stretching a vector changes the dot product and both norms, but not the cosine. Drag one endpoint onto the origin: cosine becomes undefined, not zero.">
        <div className="flex flex-wrap gap-2">
          {VECTOR_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="rounded border border-slate-300 px-3 py-1 text-sm font-bold hover:border-orange-500"
              onClick={() => { setA(preset.a); setB(preset.b); }}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <VectorPlot a={a} b={b} setA={setA} setB={setB} />
        <Readouts
          columns={5}
          items={[
            { label: 'Dot product', value: lab.dot.toFixed(2), detail: 'magnitude-sensitive' },
            { label: '||A|| / ||B||', value: `${lab.normA.toFixed(2)} / ${lab.normB.toFixed(2)}`, detail: `A=[${a.join(', ')}] B=[${b.join(', ')}]` },
            { label: 'Cosine', value: fixed(lab.cosine), detail: 'direction only' },
            { label: 'Angle', value: lab.angle === null ? 'undefined' : `${lab.angle.toFixed(1)}°`, detail: 'between directions' },
            { label: 'Unit-sphere distance', value: fixed(unitSphereDistance(a, b)), detail: 'sqrt(2 − 2cos), dashed chord' },
          ]}
        />
        {lab.cosine === null && (
          <Note tone="warn" label="Zero-vector trap">
            A zero vector has no direction. Returning cosine = 0 would falsely claim orthogonality; the honest answer is undefined, and production code must decide what to do with empty documents or missing embeddings explicitly.
          </Note>
        )}
      </Plate>

      <Plate label="Same candidates, three rules" title="Cosine vs dot vs Euclidean" note="Query [1, 0]. Cosine prefers exact direction however far away; dot rewards alignment × magnitude; Euclidean prefers nearby. On unit-normalized vectors cosine and Euclidean rank identically, because distance² = 2 − 2cos.">
        <div className="grid gap-4 lg:grid-cols-3">
          <Ranking title="Cosine" rows={lab.cosineRanking} metric="cosine" />
          <Ranking title="Dot product" rows={lab.dotRanking} metric="dot" />
          <Ranking title="Euclidean" rows={lab.euclideanRanking} metric="euclidean" />
        </div>
        <ControlBench label="Norm flips dot ranking">
          <Slider
            label="Norm of candidate B (cosine 0.80) vs A (cosine 0.98, norm 1)"
            value={normB} min={0.2} max={5} step={0.05}
            onChange={setNormB} format={(value) => value.toFixed(2)}
            help={`Dot ranking flips at norm ${flip.flipNorm.toFixed(3)} = 0.98 / 0.80. Cosine ranking never flips.`}
          />
        </ControlBench>
        <Readouts
          columns={4}
          items={[
            { label: 'Dot A', value: flip.dotA.toFixed(3), detail: 'cosine winner' },
            { label: 'Dot B', value: flip.dotB.toFixed(3), detail: `0.80 × ${normB.toFixed(2)}` },
            { label: 'Dot winner', value: flip.dotWinner, detail: flip.dotWinner === 'B' ? 'magnitude beat direction' : 'direction still ahead' },
            { label: 'Cosine winner', value: flip.cosineWinner, detail: 'always A here' },
          ]}
        />
        <Note label="Magnitude is sometimes the signal">
          “Cosine ignores magnitude” is a choice, not a law. In recommender and retrieval systems vector norm often encodes popularity, confidence or document length. Normalizing throws that away; dot product keeps it and lets long vectors dominate. Pick deliberately.
        </Note>
      </Plate>

      <Plate label="Centered cosine" title="Pearson is cosine after subtracting the mean" note={`Vectors [${PEARSON_A.join(', ')}] and [${PEARSON_B.join(', ')}] with a constant offset added to every entry of both. Watch raw cosine climb toward 1 while Pearson does not move.`}>
        <ControlBench>
          <Slider label="Constant offset added to all entries" value={offset} min={0} max={50} step={1} onChange={setOffset} format={(value) => `+${value}`} />
        </ControlBench>
        <Readouts
          columns={3}
          items={[
            { label: 'Raw cosine', value: fixed(pearsonCosine), detail: 'inflated by shared offset' },
            { label: 'Pearson r', value: fixed(pearson), detail: 'offset-invariant' },
            { label: 'Reading', value: offset >= 20 ? 'cosine ≈ 1, r = 0.6' : 'gap grows with offset', detail: 'centering removes the common level' },
          ]}
        />
      </Plate>

      <Plate label="Seeded simulation, 4,000 random pairs" title="High dimensions: random cosines concentrate at 0" note="Two random unit vectors in d dimensions have cosine with mean 0 and standard deviation exactly 1/sqrt(d). A fixed threshold like 0.8 means completely different things at different d.">
        <ControlBench>
          <Slider
            label="Dimension d" value={dimIndex} min={0} max={DIMENSION_STEPS.length - 1} step={1}
            onChange={(value) => setDimIndex(Math.round(value))} format={() => `${dimension}`}
          />
        </ControlBench>
        <Readouts
          columns={5}
          items={[
            { label: 'Empirical sd', value: randomStats.sd.toFixed(3), detail: `exact 1/sqrt(d) = ${randomStats.exactSd.toFixed(3)}` },
            { label: '99th percentile', value: randomStats.q99.toFixed(3), detail: 'random pairs rarely exceed this' },
            { label: 'P(|cos| > 0.3)', value: pct(randomStats.fractionAbove03), detail: 'by chance alone' },
            { label: '0.8 in null sds', value: `${randomStats.zOf08.toFixed(1)}σ`, detail: 'threshold extremity' },
            { label: 'Max |cos| seen', value: randomStats.maxAbs.toFixed(3), detail: 'in 4,000 pairs' },
          ]}
        />
        <Note label="No universal threshold">
          At d = 2, cosine 0.8 is unremarkable (1.1σ). At d = 768 it is 22σ under the random null, so 0.8 there means strong alignment <em>or</em> a shared component inflating everything, which is the next lab. Calibrate thresholds on your own score distribution, per model and per corpus.
        </Note>
      </Plate>

      <Plate label="Seeded retrieval toy, d = 64, 300 trials" title="Anisotropy: a shared component inflates every score" note="Each item is signal + α·c for one common unit vector c, as in anisotropic embedding spaces where all vectors share a large mean direction. The relevant item shares the query signal; 49 distractors are random. Centering subtracts the corpus mean from items and query.">
        <ControlBench>
          <Slider label="Common-component strength α" value={alpha} min={0} max={8} step={0.25} onChange={setAlpha} format={(value) => value.toFixed(2)} />
        </ControlBench>
        <Readouts
          columns={4}
          items={[
            { label: 'Raw relevant cosine', value: anisotropy.rawRelevantCos.toFixed(3), detail: `distractors ${anisotropy.rawDistractorCos.toFixed(3)}` },
            { label: 'Raw gap', value: anisotropy.rawGap.toFixed(3), detail: 'relevant − distractor' },
            { label: 'Centered gap', value: anisotropy.centeredGap.toFixed(3), detail: `relevant ${anisotropy.centeredRelevantCos.toFixed(3)}, distractors ${anisotropy.centeredDistractorCos.toFixed(3)}` },
            { label: 'Top-1 raw / centered', value: `${pct(anisotropy.rawTop1)} / ${pct(anisotropy.centeredTop1)}`, detail: 'ranking survives; calibration does not' },
          ]}
        />
        <BarTrack label="Raw gap" value={anisotropy.rawGap.toFixed(3)} width={anisotropy.rawGap * 140} />
        <BarTrack label="Centered gap" value={anisotropy.centeredGap.toFixed(3)} width={anisotropy.centeredGap * 140} />
        <NoteRow>
          <Note label="What actually breaks">
            At α = 8 every raw cosine sits near 0.99 and the relevant–distractor gap shrinks about 65×, yet top-1 ranking survives in this toy because the inflation is nearly monotone. Thresholds, margins, deduplication cutoffs and “similarity 0.9” claims break long before ranking does. Mean centering restores the gap; whitening goes further by also rescaling directions.
          </Note>
          <Note label="Hubness">
            In one seeded 200-item corpus at this α, the most-chosen item appears in {hubness.maxOccurrences} of the top-{hubness.k} neighbour lists (mean {hubness.meanOccurrences}), and the top 5 items take {pct(hubness.top5Share)} of all neighbour slots. Items near the common direction become hubs that crowd out specific matches.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Sparse non-negative vectors" title="TF-IDF cosine lives in [0, 1]" note="Term vectors have no negative entries, so the angle can never exceed 90° and cosine is never negative. Zero means no shared terms, not opposition.">
        <Readouts
          columns={3}
          items={TFIDF_DOCS.map((doc) => ({
            label: doc.label,
            value: fixed(cosineSimilarity(TFIDF_QUERY, doc.vector)),
            detail: `vector [${doc.vector.join(', ')}] vs query [${TFIDF_QUERY.join(', ')}]`,
          }))}
        />
        <Note label="Negative cosine needs signed coordinates">
          Embeddings can produce negative cosines; TF-IDF and count vectors cannot. Comparing a 0.2 from one representation with a 0.2 from another is meaningless without each distribution's baseline.
        </Note>
      </Plate>

      <Plate label="Check" title="“Cosine above 0.8 means similar.” True or false?">
        {!revealed ? (
          <button type="button" className="rounded border border-slate-300 px-4 py-2 font-bold hover:border-orange-500" onClick={() => setRevealed(true)}>
            Reveal answer
          </button>
        ) : (
          <Note label="Answer">
            False as a universal rule. In d = 2 random pairs exceed 0.8 routinely; in d = 768, 0.8 is 22σ for random vectors but ordinary when a common component inflates all scores toward 0.99. Similarity thresholds must be calibrated against the score distribution of the actual model and corpus, ideally after centering.
          </Note>
        )}
        <p className="mt-4 text-sm">
          Cluster:{' '}
          <a className="font-bold underline" href="/animation/embeddings">Embeddings</a> ·{' '}
          <a className="font-bold underline" href="/animation/rag-vector-indexing">RAG vector indexing</a> ·{' '}
          <a className="font-bold underline" href="/animation/rag-retrieval-evaluation">RAG retrieval evaluation</a> ·{' '}
          <a className="font-bold underline" href="/animation/spearman-correlation">Spearman correlation</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="cosine-similarity" title="Cosine Similarity check" />
    </div>
  );
}
