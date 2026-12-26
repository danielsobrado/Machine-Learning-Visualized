import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  SCHEMES, aliasRevival, alibiNeedleMass, alibiSlope, bidirectionalRowEntropy,
  equivarianceError, frequencyRatio, learnedRow, learnedTable, nopeDecodePosition,
  nopeRowEntropy, norm, offsetCosine, pairFrequency, retrieval, shiftInvariance,
  sinusoidal, targetMass, wavelength, yarnAttentionScale, yarnFrequencyRatio,
} from './positionalModel';

const pct = (x) => `${(x * 100).toFixed(1)}%`;
const num = (x, d = 2) => x.toFixed(d);
const SCHEME_LABEL = {
  none: 'No position signal',
  learned: 'Learned absolute (clamped past table)',
  sinusoidal: 'Sinusoidal absolute',
  pi: 'Sinusoidal + position interpolation',
  ntk: 'Sinusoidal + NTK-aware base',
};
const LENGTHS = [64, 128, 256, 512, 1024];

export default function PositionalEncoding() {
  const [dimension, setDimension] = useState(64);
  const [trainLength, setTrainLength] = useState(64);
  const [noise, setNoise] = useState(0.35);
  const [probeOffset, setProbeOffset] = useState(12);
  const [heads, setHeads] = useState(8);
  const [content, setContent] = useState(2.5);

  const equivNone = useMemo(() => equivarianceError({}), []);
  const equivCausal = useMemo(() => equivarianceError({ causal: true }), []);
  const equivSinusoidal = useMemo(() => equivarianceError({ mode: 'sinusoidal' }), []);
  const alias = useMemo(() => aliasRevival(dimension), [dimension]);
  const table = useMemo(() => learnedTable(trainLength, dimension), [trainLength, dimension]);
  const runs = useMemo(
    () => LENGTHS.map((length) => retrieval({ length, trainLength, dimension, noise, trials: 200 })),
    [trainLength, dimension, noise],
  );
  const pairRows = [0, 1, 2, 4, 8, 16, dimension / 2 - 1]
    .filter((pair, i, all) => pair < dimension / 2 && all.indexOf(pair) === i)
    .map((pair) => ({
      pair,
      frequency: pairFrequency(pair, dimension),
      wavelength: wavelength(pair, dimension),
      turns: (trainLength * pairFrequency(pair, dimension)) / (2 * Math.PI),
    }));

  return (
    <div className="space-y-6">
      <Plate
        label="Positional encoding"
        title="Attention is order-blind until position is supplied"
        note="Unmasked self-attention is permutation-equivariant: shuffle the tokens and the outputs shuffle identically, so dog bites man and man bites dog are the same bag of vectors. Every scheme below is a different way of breaking that symmetry — absolute vectors added to embeddings (sinusoidal, learned), a distance penalty on scores (ALiBi), or rotations of queries and keys (RoPE, its own lesson). The numbers are exact or seeded; the retrieval task is a constructed probe of how discriminable positions are under each code, not a trained model."
      >
        <Formula lines={[
          'PE(pos, 2i) = sin(pos · θᵢ),   PE(pos, 2i+1) = cos(pos · θᵢ),   θᵢ = 10000^(−2i/d)',
          'PE(m)·PE(n) = Σᵢ cos((m−n)θᵢ)   — the dot product sees only the offset',
          'ALiBi: score(i, j) −= slope · |i − j|,   slopes 2^(−8(h+1)/H) per head h',
        ]} />
        <Readouts
          items={[
            { label: 'Equivariance error, no position', value: equivNone.toExponential(1), detail: 'exact attention layer, shuffled input: outputs shuffle identically' },
            { label: 'With causal mask only', value: num(equivCausal), detail: 'the mask leaks index through visibility, but supplies no position vector' },
            { label: 'With sinusoidal added', value: num(equivSinusoidal), detail: 'order now changes the outputs themselves, not just their order' },
            { label: 'PE norm at any position', value: num(norm(sinusoidal(12345, dimension))), detail: `√(d/2) at d=${dimension}, position 12,345 included` },
          ]}
        />
        <Note label="Mask is not position">
          A causal mask makes decoder attention not fully permutation-equivariant — a token
          can count how many predecessors it sees. But visibility is a blunt signal: it says
          nothing direct about distance, and encoder or bidirectional attention has no mask
          at all. That is why explicit position mechanisms exist alongside masks
          (attention-masks covers mask shapes; embeddings covers the token vectors these add to).
        </Note>
      </Plate>

      <Plate
        label="Sinusoidal geometry"
        title="Many clocks, one fingerprint"
        note="Each dimension pair is a clock hand turning at its own rate: the fastest completes a turn every 2π ≈ 6.3 positions, the slowest at d=64 needs about 47,000. Fast pairs separate neighbours, slow pairs separate distant places, and the combination is unique. Because each pair is a sine/cosine couple, shifting position rotates every pair by a fixed angle — which is why the dot product above depends only on offset, the same identity RoPE exploits in QK space."
      >
        <ControlBench label="Geometry">
          <Slider label="Dimension d" value={dimension} min={16} max={128} step={16} onChange={setDimension} />
          <Slider label="Probe offset" value={probeOffset} min={1} max={512} step={1} onChange={setProbeOffset} help="positions apart" />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Pair i</th><th className="py-1 pr-4">θᵢ rad/position</th>
                <th className="py-1 pr-4">Wavelength (positions)</th><th className="py-1">Turns within trained length {trainLength}</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {pairRows.map((row) => (
                <tr key={row.pair} className="border-b border-slate-200">
                  <td className="py-1 pr-4">{row.pair}</td>
                  <td className="py-1 pr-4">{row.frequency.toExponential(2)}</td>
                  <td className="py-1 pr-4">{Math.round(row.wavelength).toLocaleString()}</td>
                  <td className="py-1">{num(row.turns)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Readouts
          items={[
            { label: 'Neighbour cosine (offset 1)', value: num(offsetCosine(1, dimension), 3), detail: 'adjacent fingerprints are close; discrimination is a small margin' },
            { label: `Cosine at offset ${probeOffset}`, value: num(offsetCosine(probeOffset, dimension), 3), detail: 'same value wherever the pair sits — offset only' },
            { label: 'Strongest near-alias revival', value: `${num(alias.cosine, 3)} at offset ${alias.offset}`, detail: 'similarity does not decay monotonically; distant positions can look alike again' },
            { label: 'Slowest pair turns in training', value: num(pairRows[pairRows.length - 1].turns, 3), detail: 'under one turn: past the trained length its angles are unseen' },
          ]}
        />
        <Note label="Aliasing">
          No single pair identifies a position — pair 0 repeats every ~6 positions. Uniqueness
          is joint, like clock hands. But similarity revives: at d={dimension} positions{' '}
          {alias.offset} apart already reach cosine {num(alias.cosine, 3)}, so a head reading
          only position similarity cannot treat far as dissimilar by default.
        </Note>
      </Plate>

      <Plate
        label="Length generalisation"
        title="The formula extends; the behaviour may not"
        note={`Exact-position retrieval: the query is built from the scheme's own code for a target position, scores add the same seeded noise for every scheme, and we count how often the target wins. Trained length is ${trainLength}; longer rows are extrapolation. Learned rows past the table do not exist — here they clamp to the last trained row, one common failure shape; sinusoidal values are defined everywhere, which is not the same as a trained network handling them.`}
      >
        <ControlBench label="Retrieval probe">
          <Slider label="Trained length" value={trainLength} min={32} max={256} step={32} onChange={setTrainLength} />
          <Slider label="Score noise σ" value={noise} min={0} max={0.8} step={0.05} onChange={setNoise} format={(v) => num(v)} help="paired across schemes" />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Scheme</th>
                {LENGTHS.map((length) => <th key={length} className="py-1 pr-4">Length {length}</th>)}
              </tr>
            </thead>
            <tbody className="font-mono">
              {SCHEMES.map((scheme) => (
                <tr key={scheme} className="border-b border-slate-200">
                  <td className="py-1 pr-4 font-sans">{SCHEME_LABEL[scheme]}</td>
                  {runs.map((run) => <td key={run.length} className="py-1 pr-4">{pct(run.accuracy[scheme])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Readouts
          items={[
            { label: 'Learned row past table', value: learnedRow(table, trainLength) === null ? 'undefined' : 'present', detail: `position ${trainLength} has no trained vector; clamping makes all later positions identical` },
            { label: 'Softmax mass on exact target, length 64', value: pct(targetMass({ length: 64, dimension })), detail: 'sinusoidal scores, no noise: dilution alone shrinks the winner' },
            { label: 'Same, length 16,384', value: pct(targetMass({ length: 16384, dimension })), detail: 'argmax can survive while attention mass collapses — entropy grows with length' },
            { label: 'Neighbour cosine under interpolation ×16', value: num(offsetCosine(1 / 16, dimension), 4), detail: 'positions squeezed into the trained range become near-identical' },
          ]}
        />
        <Note label="Reading the table">
          Learned absolute wins inside its table (random rows are near-orthogonal, easy to tell
          apart) and falls to roughly the trained fraction beyond it. Sinusoidal holds up in
          this probe because its dot product is offset-only — real networks still degrade past
          trained length, through unseen angle combinations in slow pairs and softmax dilution,
          neither of which a formula being defined prevents.
        </Note>
      </Plate>

      <Plate
        label="Relative schemes and extension"
        title="Pay for distance, or rescale the clocks"
        note="ALiBi adds no vector at all: each head's scores are penalised linearly with distance, steep slopes for local heads, shallow for global ones. It extrapolates by construction — the penalty formula has no trained length — but a distant needle must out-shout the penalty. Position interpolation (PI) and NTK-aware scaling instead rescale sinusoidal/RoPE frequencies so long positions land in the trained angle range; they differ in which clocks they slow."
      >
        <ControlBench label="ALiBi needle">
          <Slider label="Heads H" value={heads} min={2} max={32} step={2} onChange={setHeads} />
          <Slider label="Needle content score" value={content} min={0} max={6} step={0.5} onChange={setContent} format={(v) => num(v, 1)} />
        </ControlBench>
        {[0, heads - 1].map((head) => {
          const slope = alibiSlope(head, heads);
          return [64, 256, 1024].map((distance) => {
            const mass = alibiNeedleMass({ slope, distance, content });
            return (
              <BarTrack
                key={`${head}-${distance}`}
                label={`Head ${head} (slope ${slope.toExponential(1)}), needle ${distance} back: ${pct(mass)} of attention`}
                value={pct(mass)}
                width={mass * 100}
                tone="accent"
              />
            );
          });
        })}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300">
                <th className="py-1 pr-4">Extension ×8</th><th className="py-1 pr-4">Fastest pair θ ratio</th>
                <th className="py-1 pr-4">Slowest pair θ ratio</th><th className="py-1">Neighbour cosine after</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              <tr className="border-b border-slate-200">
                <td className="py-1 pr-4 font-sans">Position interpolation</td>
                <td className="py-1 pr-4">{num(frequencyRatio(0, dimension, 8, 'pi'), 3)}</td>
                <td className="py-1 pr-4">{num(frequencyRatio(dimension / 2 - 1, dimension, 8, 'pi'), 3)}</td>
                <td className="py-1">{num(offsetCosine(1 / 8, dimension), 4)}</td>
              </tr>
              <tr className="border-b border-slate-200">
                <td className="py-1 pr-4 font-sans">NTK-aware base</td>
                <td className="py-1 pr-4">{num(frequencyRatio(0, dimension, 8, 'ntk'), 3)}</td>
                <td className="py-1 pr-4">{num(frequencyRatio(dimension / 2 - 1, dimension, 8, 'ntk'), 3)}</td>
                <td className="py-1">{num(offsetCosine(1, dimension, 10000 * Math.pow(8, dimension / (dimension - 2))), 4)}</td>
              </tr>
              <tr className="border-b border-slate-200">
                <td className="py-1 pr-4 font-sans">YaRN ramp (trained length 4,096)</td>
                <td className="py-1 pr-4">{num(yarnFrequencyRatio(0, dimension, 8, 4096), 3)}</td>
                <td className="py-1 pr-4">{num(yarnFrequencyRatio(dimension / 2 - 1, dimension, 8, 4096), 3)}</td>
                <td className="py-1">logits ×{num(yarnAttentionScale(8), 3)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <Note label="The trade">
          PI slows every clock by the extension factor: all angles stay in the trained range,
          but neighbours blur together (retrieval table above) and fine-tuning is normally
          needed to relearn local detail. NTK-aware raises the base so the fastest pair is
          untouched and only slow pairs are fully interpolated — local order stays sharp,
          middle pairs still extrapolate somewhat. YaRN makes the choice per wavelength band
          instead of per base: with r = trained length / wavelength, pairs turning many times
          in training (r &gt; 32) are not interpolated at all, pairs that barely turn
          (r &lt; 1) are fully interpolated, and a linear ramp blends between — at ×8 the
          fastest pair keeps ratio 1, the slowest takes the full 1/8, and middle pairs land
          between PI and NTK. YaRN also scales attention logits by 0.1·ln(s) + 1
          (×{num(yarnAttentionScale(8), 3)} at s = 8) to counter the entropy growth of longer
          rows. Raising θ's base alone (plain NTK / theta scaling) is the cruder version of
          the same idea: one knob moves every pair. RoPE's lesson covers the rotation
          mechanics; self-attention covers the scoring these schemes feed.
        </Note>
        <Note label="Check question">
          A colleague says sinusoidal encoding extrapolates for free because the formula is
          defined at any position. Why is that wrong? The values exist, but slow pairs enter
          angle ranges training never produced, downstream weights never learned to read those
          combinations, and softmax mass dilutes as length grows. Defined is not the same as
          handled — which is why interpolation tricks and long-context fine-tuning exist.
        </Note>
      </Plate>

      <Plate
        label="Absolute vs relative, and NoPE"
        title="Shift both positions: what changes?"
        note="Sinusoidal and learned codes are absolute: the vector at position m is a fingerprint of m itself. RoPE and ALiBi are relative: only the offset enters the score. The exact test is a joint shift — move both positions by 5,000 and see what moves. RoPE's identity is (R_m q)·(R_n k) = q·R_(n−m) k, verified below to float precision; sinusoidal dot products share the offset-only property even though the vectors themselves are absolute. And with no code at all (NoPE), a causal mask still leaks absolute position: a uniform row at position i spreads mass 1/(i+1), so its entropy is exactly ln(i+1) and i is decodable from the row alone. Bidirectional rows all share entropy ln(N) — nothing leaks, which is why encoders need the code and decoders can sometimes skip it."
      >
        <Formula lines={[
          '(R_m q)·(R_n k) = q·R_(n−m) k   — RoPE score sees only n − m',
          'NoPE causal, uniform scores: H(row i) = ln(i+1),   i = e^H − 1',
        ]} />
        <Readouts
          items={[
            { label: 'Sinusoidal vector move under +5,000 shift', value: num(shiftInvariance({ dimension }).sinusoidalVectorMove), detail: 'the code itself is absolute: a different fingerprint' },
            { label: 'Sinusoidal dot change, same shift', value: shiftInvariance({ dimension }).sinusoidalDotChange.toExponential(1), detail: 'but the dot product is relative: offset only' },
            { label: 'RoPE score change / relative-identity error', value: `${shiftInvariance({ dimension }).ropeScoreChange.toExponential(1)} / ${shiftInvariance({ dimension }).ropeRelativeError.toExponential(1)}`, detail: 'exact identity, float noise only; ALiBi bias change is exactly 0' },
            { label: 'NoPE position decoded from row entropy', value: num(nopeDecodePosition(nopeRowEntropy(99)), 1), detail: `true position 99, H = ln 100 = ${num(nopeRowEntropy(99), 3)}; bidirectional H = ln N = ${num(bidirectionalRowEntropy(1024), 3)} for every row` },
          ]}
        />
        <Note label="Check question">
          A decoder with no positional encoding at all (NoPE) can still learn order-sensitive
          behaviour, but a bidirectional encoder cannot. Why? The causal mask makes each row's
          visible set size equal to its position, and attention statistics like entropy carry
          that count into the representation. Without the mask every row sees the same set,
          permutation equivariance is exact, and no layer can recover order. The mask is a
          position signal — a blunt one, which is why explicit codes usually beat it.
        </Note>
      </Plate>

      <AssessmentPanel lessonId="positional-encoding" title="Positional encoding check" />
    </div>
  );
}
