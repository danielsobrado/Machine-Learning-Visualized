import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  CHAIN_PRESETS, DTYPES, accumulationError, cacheSimulation, chainCost,
  gemmCost, multiply, partialSums, seededMatrix, tilingTraffic,
} from './matmulModel';

const fmt = (x) => Math.round(x).toLocaleString();
const sci = (x) => (x >= 1e9 ? `${(x / 1e9).toFixed(2)}G` : x >= 1e6 ? `${(x / 1e6).toFixed(2)}M` : fmt(x));

function MatrixEditor({ label, matrix, onChange, highlightRow, highlightCol }) {
  return (
    <div>
      <div className="nb-label" style={{ marginBottom: 6 }}>{label}</div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${matrix[0].length}, 52px)`, gap: 4 }}>
        {matrix.map((row, i) => row.map((v, j) => (
          <input
            key={`${i}-${j}`}
            type="number"
            value={v}
            aria-label={`${label} row ${i + 1} column ${j + 1}`}
            onChange={(e) => {
              const next = matrix.map((r) => r.slice());
              next[i][j] = Number(e.target.value) || 0;
              onChange(next);
            }}
            className="rounded border px-1 py-1 text-center font-mono text-sm"
            style={{
              borderColor: i === highlightRow || j === highlightCol ? '#ea580c' : '#cbd5e1',
              background: i === highlightRow || j === highlightCol ? '#fff7ed' : '#fff',
            }}
          />
        )))}
      </div>
    </div>
  );
}

export default function MatrixMultiplicationAnimation() {
  const [m, setM] = useState(3);
  const [k, setK] = useState(4);
  const [n, setN] = useState(3);
  const [kB, setKB] = useState(4);
  const [A, setA] = useState(() => seededMatrix(3, 4, 7));
  const [B, setB] = useState(() => seededMatrix(4, 3, 11));
  const [selected, setSelected] = useState([0, 1]);
  const [tile, setTile] = useState(2);
  const [order, setOrder] = useState('ikj');

  const resize = (nextM, nextK, nextN) => {
    setM(nextM); setK(nextK); setN(nextN); setKB(nextK);
    setA(seededMatrix(nextM, nextK, 7));
    setB(seededMatrix(nextK, nextN, 11));
    setSelected([0, 0]);
  };

  const C = useMemo(() => multiply(A, B), [A, B]);
  const BA = useMemo(() => multiply(B, A), [A, B]);
  const si = Math.min(selected[0], m - 1);
  const sj = Math.min(selected[1], n - 1);
  const parts = partialSums(A, B, si, sj);
  const dot = A[si].map((a, t) => `${a}·${B[t][sj]}`).join(' + ');

  const [logM, setLogM] = useState(0);
  const [logN, setLogN] = useState(12);
  const [logK, setLogK] = useState(12);
  const [dtype, setDtype] = useState('fp16');
  const [batch, setBatch] = useState(1);
  const cost = gemmCost({ m: 2 ** logM, n: 2 ** logN, k: 2 ** logK, dtype, batch });

  const [logTile, setLogTile] = useState(5);
  const traffic = tilingTraffic({ m: 1024, n: 1024, k: 1024, tile: 2 ** logTile });
  const cacheRows = useMemo(
    () => ['ijk', 'ikj', 'kij'].map((o) => ({ order: o, ...cacheSimulation({ order: o, cacheLines: 64 }) })),
    [],
  );

  const [chainId, setChainId] = useState('mlp');
  const chainPreset = CHAIN_PRESETS.find((p) => p.id === chainId);
  const chain = chainCost(chainPreset.dims);

  const [terms, setTerms] = useState(100000);
  const accum = accumulationError({ terms, big: 1e8 });

  return (
    <div className="space-y-6">
      <Plate
        label="Matrix multiplication"
        title="FLOPs are not time"
        note="C = A·B where A is m×k and B is k×n: each of the m·n outputs is a dot product of length k, so the work is m·n·k multiply-adds. That count is exact — and nearly useless for predicting time, because whether the machine is waiting on arithmetic or on memory depends on shape, tiling, layout and dtype. Edit any entry; the product and readouts recompute. The showpiece plate above runs the same model as a tile flow."
      >
        <Formula lines={[
          'C[i,j] = Σ_t A[i,t]·B[t,j]        MACs = m·n·k        FLOPs = 2·m·n·k',
          'arithmetic intensity = FLOPs / bytes moved   →   time = max(FLOPs/peak, bytes/bandwidth)',
        ]} />
        <ControlBench label="Shape and schedule">
          <Slider label="m (rows of A)" value={m} min={1} max={6} step={1} onChange={(v) => resize(v, k, n)} />
          <Slider label="k (inner dimension)" value={k} min={1} max={6} step={1} onChange={(v) => resize(m, v, n)} />
          <Slider label="n (columns of B)" value={n} min={1} max={6} step={1} onChange={(v) => resize(m, k, v)} />
          <Slider label="Tile size (k sweep)" value={tile} min={1} max={4} step={1} onChange={setTile} />
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Loop order</span></span>
            <select value={order} onChange={(e) => setOrder(e.target.value)} className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm">
              <option value="ijk">ijk — row × column</option>
              <option value="ikj">ikj — row-scaling</option>
              <option value="kij">kij — outer product</option>
            </select>
          </label>
          <Slider
            label="Rows of B (try breaking the shape)"
            value={kB} min={1} max={6} step={1} onChange={setKB}
            help={kB === k ? 'Inner dimensions agree.' : `A has ${k} columns, B has ${kB} rows — undefined.`}
          />
        </ControlBench>
        {kB !== k ? (
          <Note tone="warning" label="Shape mismatch">
            A is {m}×{k} and B would be {kB}×{n}. The dot product pairs
            A&apos;s row entries with B&apos;s column entries one-to-one, so
            with {k} ≠ {kB} there is nothing to pair — the product is
            undefined, not zero and not broadcast. Broadcasting is an
            elementwise rule; matmul does not have it.
          </Note>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap gap-8">
              <MatrixEditor label={`A (${m}×${k})`} matrix={A} onChange={setA} highlightRow={si} />
              <MatrixEditor label={`B (${k}×${n})`} matrix={B} onChange={setB} highlightCol={sj} />
              <div>
                <div className="nb-label" style={{ marginBottom: 6 }}>C = A·B (click a cell)</div>
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${n}, 52px)`, gap: 4 }}>
                  {C.map((row, i) => row.map((v, j) => (
                    <button
                      key={`${i}-${j}`}
                      type="button"
                      onClick={() => setSelected([i, j])}
                      className="rounded border px-1 py-1 text-center font-mono text-sm font-bold"
                      style={{
                        borderColor: i === si && j === sj ? '#ea580c' : '#cbd5e1',
                        background: i === si && j === sj ? '#ffedd5' : '#fff',
                      }}
                    >
                      {v}
                    </button>
                  )))}
                </div>
              </div>
            </div>
            <Readouts
              items={[
                { label: `C[${si + 1},${sj + 1}]`, value: C[si][sj], detail: dot },
                { label: 'Partial sums over k', value: parts.join(' → '), detail: 'what the gold cells show' },
                { label: 'MACs', value: fmt(m * n * k), detail: `${fmt(2 * m * n * k)} FLOPs` },
                {
                  label: 'B·A',
                  value: BA ? `${BA.length}×${BA[0].length}, different matrix` : 'undefined at this shape',
                  detail: BA ? 'order matters: AB ≠ BA' : `B is ${k}×${n}, A is ${m}×${k}`,
                },
              ]}
            />
            <p className="mt-3 text-sm leading-6 text-slate-700">
              Three views of the same product: row×column dot products (ijk),
              each A entry scaling a whole row of B (ikj), and a sum of k outer
              products A[:,t]⊗B[t,:] (kij). They agree exactly in real
              arithmetic, differ in rounding, and — measured below — differ
              by an order of magnitude in cache misses. Transposing is not
              free either: Bᵀ has the same entries, but a column of B becomes
              a row, which is the difference between strided and contiguous
              memory access.
            </p>
          </>
        )}
      </Plate>

      <Plate
        label="Roofline"
        title="The same FLOPs, 50× the time"
        note="A machine with 100 TFLOP/s of arithmetic and 2 TB/s of bandwidth (stated constants, H100-class) needs 50 FLOP per byte moved to stay compute-bound. A decode step is a matrix-vector product (m = 1): intensity ≈ 1 FLOP/byte in fp16, so it achieves about 2 of the 100 TFLOP/s. Prefill with m = 512 is compute-bound at full rate. Shape, not FLOPs, decides."
      >
        <ControlBench label="GEMM shape">
          <Slider label="m" value={logM} min={0} max={12} step={1} onChange={setLogM} format={() => fmt(2 ** logM)} help="m = 1 is decode; m ≥ 64 is prefill-like." />
          <Slider label="n" value={logN} min={6} max={13} step={1} onChange={setLogN} format={() => fmt(2 ** logN)} />
          <Slider label="k" value={logK} min={6} max={13} step={1} onChange={setLogK} format={() => fmt(2 ** logK)} />
          <Slider label="Batch (shared B)" value={batch} min={1} max={64} step={1} onChange={setBatch} />
          <label className="nb-slider">
            <span className="nb-slider-head"><span>Dtype</span></span>
            <select value={dtype} onChange={(e) => setDtype(e.target.value)} className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm">
              {Object.entries(DTYPES).map(([id, d]) => <option key={id} value={id}>{d.label}</option>)}
            </select>
          </label>
        </ControlBench>
        <Readouts
          items={[
            { label: 'FLOPs', value: sci(cost.flops) },
            { label: 'Compulsory bytes', value: `${sci(cost.bytes)} B`, detail: `A ${sci(cost.bytesA)} · B ${sci(cost.bytesB)} · C ${sci(cost.bytesC)}` },
            { label: 'Intensity', value: `${cost.intensity.toFixed(1)} FLOP/B`, detail: `ridge at ${cost.ridgeIntensity.toFixed(0)}` },
            { label: 'Bound', value: cost.bound, detail: `${(cost.seconds * 1e6).toFixed(1)} µs at best` },
            { label: 'Achieved', value: `${cost.achievedTflops.toFixed(1)} TFLOP/s`, detail: 'of 100 peak' },
          ]}
        />
        <div className="mt-3 space-y-2">
          <BarTrack label="Intensity vs ridge" value={`${cost.intensity.toFixed(1)} / ${cost.ridgeIntensity.toFixed(0)} FLOP/B`} width={Math.min(100, (cost.intensity / cost.ridgeIntensity) * 100)} />
          <BarTrack label="Peak utilisation" value={`${cost.achievedTflops.toFixed(1)}%`} width={Math.min(100, cost.achievedTflops)} />
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Batching is the decode fix: B is read once for the whole batch, so
          intensity climbs with batch size at fixed shape. Halving dtype
          bytes doubles intensity — which is most of why fp16 inference is
          faster, before any tensor-core arithmetic advantage.
        </p>
      </Plate>

      <Plate
        label="Tiling and layout"
        title="Reuse is the whole game"
        note="Naively, every output reloads its row and column: 2mnk element reads for mnk MACs — intensity 1 FLOP/element no matter how big the matrices get. Tiling keeps a T×T block of C on chip while streaming A and B tiles past it, cutting traffic roughly T-fold. The cache table is an exact LRU simulation (64×64 fp32, 64-line cache, 16 elements per line), not an estimate."
      >
        <Slider
          label="Tile size T (1024³ GEMM)"
          value={logTile} min={0} max={7} step={1} onChange={setLogTile}
          format={() => String(2 ** logTile)}
          help={`Traffic ${sci(traffic.tiled)} elements vs naive ${sci(traffic.naiveReads)} — ${traffic.reuse.toFixed(1)}× less.`}
        />
        <Readouts
          items={[
            { label: 'Naive reads', value: sci(traffic.naiveReads), detail: 'elements' },
            { label: 'Tiled traffic', value: sci(traffic.tiled), detail: `A ${sci(traffic.aReads)} · B ${sci(traffic.bReads)} · C ${sci(traffic.cWrites)}` },
            { label: 'Reuse factor', value: `${traffic.reuse.toFixed(1)}×` },
            { label: 'Tiled intensity', value: `${traffic.tiledIntensity.toFixed(1)} FLOP/elem`, detail: 'naive is 1.0 at any size' },
          ]}
        />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-1 pr-3 font-bold">Loop order</th>
                <th className="py-1 pr-3 font-bold">Accesses</th>
                <th className="py-1 pr-3 font-bold">Cache misses</th>
                <th className="py-1 pr-3 font-bold">Miss rate</th>
              </tr>
            </thead>
            <tbody>
              {cacheRows.map((row) => (
                <tr key={row.order} className="border-t border-slate-200" style={row.order === order ? { background: '#fff7ed' } : undefined}>
                  <td className="py-1.5 pr-3 font-mono font-bold">{row.order}</td>
                  <td className="py-1.5 pr-3 font-mono">{fmt(row.accesses)}</td>
                  <td className="py-1.5 pr-3 font-mono font-bold">{fmt(row.misses)}</td>
                  <td className="py-1.5 pr-3 font-mono">{(row.missRate * 100).toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Identical arithmetic, identical access count — ijk misses about
          16× more than ikj because it walks down columns of row-major B,
          touching a fresh cache line for nearly every element. That is why
          real kernels transpose or pack B into tiles first: the transpose
          costs one pass and buys contiguous access for every reuse after.
        </p>
      </Plate>

      <Plate
        label="Associativity"
        title="Parentheses are a cost decision"
        note="Matmul is associative, so (M1·M2)·M3 and M1·(M2·M3) are the same matrix — at wildly different MAC counts when a skinny dimension exists. The optimum below is exact dynamic programming over all parenthesizations."
      >
        <ControlBench label="Chain">
          <div className="flex flex-wrap gap-2">
            {CHAIN_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={chainId === p.id}
                onClick={() => setChainId(p.id)}
                className={`rounded border px-3 py-1.5 text-sm font-semibold ${chainId === p.id ? 'border-orange-600 bg-orange-600 text-white' : 'border-slate-300 bg-white text-slate-800'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </ControlBench>
        <Readouts
          items={[
            { label: 'Optimal', value: `${sci(chain.optimal)} MACs`, detail: chain.optimalForm },
            { label: 'Left to right', value: `${sci(chain.left)} MACs`, detail: `${(chain.left / chain.optimal).toFixed(1)}× optimal` },
            { label: 'Right to left', value: `${sci(chain.right)} MACs`, detail: `${(chain.right / chain.optimal).toFixed(1)}× optimal` },
          ]}
        />
        <p className="mt-3 text-sm leading-6 text-slate-700">
          This is why attention computes QKᵀ first and why
          &ldquo;multiply the vector through the chain&rdquo; beats forming
          the product matrix: collapse the skinny dimension early, before it
          gets squared.
        </p>
      </Plate>

      <Plate
        label="Precision"
        title="The accumulation dtype is not the storage dtype"
        note="One dot product: a huge term (1e8), then many unit terms, then −1e8. The exact answer is the count of unit terms. Sequential fp32 addition rounds every unit term away against 1e8 and returns exactly 0; pairwise summation keeps almost all of them; fp16 accumulation overflows before it starts. This is why tensor cores multiply in fp16 and accumulate in fp32."
      >
        <Slider label="Unit terms between the giants" value={terms} min={1000} max={200000} step={1000} onChange={setTerms} format={fmt} />
        <Readouts
          items={[
            { label: 'Exact', value: fmt(accum.exact) },
            { label: 'fp32 sequential', value: fmt(accum.fp32Sequential), detail: 'every unit term rounded away' },
            { label: 'fp32 pairwise', value: fmt(accum.fp32Pairwise), detail: `error ${fmt(Math.abs(accum.fp32Pairwise - accum.exact))}` },
            { label: 'fp16 sequential', value: String(accum.fp16Sequential), detail: '1e8 > fp16 max 65504' },
            { label: 'fp64 sequential', value: fmt(accum.fp64Sequential) },
          ]}
        />
      </Plate>

      <Plate label="Failure modes" title="Where the FLOP count misleads">
        <NoteRow>
          <Note label="Decode is bandwidth">
            A 7B-parameter model at fp16 reads ~14 GB of weights per token
            for ~14 GFLOP of arithmetic. At 2 TB/s that is a 7 ms floor per
            token no FLOP rating can beat; batching, not bigger GPUs, is
            the lever.
          </Note>
          <Note label="Transpose is a pass, not a view">
            A transposed view is free to create and expensive to read
            strided. Kernels pack panels of B once so every tile reuse
            after is contiguous — the cost table above is the reason.
          </Note>
          <Note label="Associative ≠ interchangeable">
            Reordering a chain changes rounding as well as cost. The
            parenthesization that is 16× cheaper can also be the one that
            cancels catastrophically; check both.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          &ldquo;Twice the FLOPs means twice the time, and transposing is
          free.&rdquo; The roofline plate refutes the first half: at m = 1
          the same kernel achieves ~2 of 100 TFLOP/s because it is waiting
          on bytes, so doubling k doubles time while doubling m barely
          moves it. The cache table refutes the second: identical
          arithmetic misses 16× more when the layout forces strided access,
          which is exactly what an unmaterialised transpose does.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/efficient-llm-serving">Efficient LLM serving</a> ·{' '}
          <a className="font-bold underline" href="/animation/flash-attention">Flash attention</a> ·{' '}
          <a className="font-bold underline" href="/animation/transformer">Transformer</a> ·{' '}
          <a className="font-bold underline" href="/animation/matrix-decompositions">Matrix decompositions</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="matrix-multiplication" title="Matrix multiplication check" />
    </div>
  );
}
