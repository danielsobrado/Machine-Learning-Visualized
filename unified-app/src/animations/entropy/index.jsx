import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import { ENTROPY_DEFAULTS, ENTROPY_PRESETS, MODEL_PRESETS } from './entropyConfig';
import {
  buildEntropyLab,
  codingLab,
  differentialEntropyShift,
  entropy,
  estimatorLab,
  gaussianDifferentialEntropy,
  jointLab,
  klAsymmetry,
  tempered,
} from './entropyModel';

const SYMBOLS = 'ABCDEFGH';
const bits = (v) => (Number.isFinite(v) ? `${v.toFixed(3)} bits` : '∞ bits');

function Choice({ label, options, value, onChange }) {
  return (
    <div>
      <span className="nb-label">{label}</span>
      <div className="mt-1 flex flex-wrap gap-1">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => onChange(option.id)}
            className={`rounded border px-2 py-1 text-sm font-bold ${value === option.id
              ? 'border-orange-600 bg-orange-600 text-white'
              : 'border-slate-300 bg-white text-slate-700'}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function EntropyAnimation() {
  const [presetId, setPresetId] = useState(ENTROPY_DEFAULTS.presetId);
  const [weights, setWeights] = useState(
    () => [...ENTROPY_PRESETS.find((item) => item.id === ENTROPY_DEFAULTS.presetId).weights],
  );
  const [modelPresetId, setModelPresetId] = useState(ENTROPY_DEFAULTS.modelPresetId);
  const [sampleSize, setSampleSize] = useState(ENTROPY_DEFAULTS.sampleSize);
  const [seed, setSeed] = useState(ENTROPY_DEFAULTS.seed);
  const [correlation, setCorrelation] = useState(0.9);
  const [temperature, setTemperature] = useState(1);
  const [sigma, setSigma] = useState(0.5);
  const [alphabet, setAlphabet] = useState(20);
  const [estimateN, setEstimateN] = useState(50);

  const modelPreset = MODEL_PRESETS.find((item) => item.id === modelPresetId);
  const lab = useMemo(() => buildEntropyLab({
    weights, modelTransform: modelPreset.transform, sampleSize, seed,
  }), [weights, modelPreset, sampleSize, seed]);
  const coding = useMemo(() => codingLab(lab.probabilities), [lab.probabilities]);
  const kl = useMemo(() => klAsymmetry(lab.probabilities, lab.prediction), [lab]);
  const joint = useMemo(() => jointLab(correlation), [correlation]);
  const temperedH = useMemo(
    () => entropy(tempered(lab.probabilities, temperature)),
    [lab.probabilities, temperature],
  );
  const estimate = useMemo(
    () => estimatorLab({ alphabet, sampleSize: estimateN }),
    [alphabet, estimateN],
  );

  const choosePreset = (id) => {
    setPresetId(id);
    setWeights([...ENTROPY_PRESETS.find((item) => item.id === id).weights]);
  };
  const updateWeight = (index, value) => {
    setPresetId('custom');
    setWeights((current) => {
      const next = current.map((item, i) => (i === index ? value : item));
      return next.some((item) => item > 0) ? next : current;
    });
  };

  return (
    <div className="space-y-6">
      <Plate
        label="Information theory"
        title="Entropy is a coding limit, not a mood"
        note="Surprise is −log₂ p(x); entropy H(P) is its probability-weighted average, in bits (base 2; multiply by ln 2 for nats, the unit the cross-entropy lesson uses). The 0 log 0 term counts as 0, by the limit, so impossible outcomes add nothing to H. That average is also the floor on how many bits per symbol any lossless code can average — and most of what follows is what happens when you try to reach, estimate, or misuse that floor."
      >
        <Formula lines={['H(P) = −Σ p(x) log₂ p(x)   ·   perplexity = 2^H   ·   H ≤ L < H + 1 for Huffman']} />
      </Plate>

      <ControlBench label="Source distribution P">
        <Choice label="Preset" options={ENTROPY_PRESETS} value={presetId} onChange={choosePreset} />
        {weights.map((weight, index) => (
          <Slider
            key={index}
            label={`Weight ${SYMBOLS[index]}`}
            value={weight}
            min={0}
            max={100}
            step={1}
            onChange={(v) => updateWeight(index, v)}
          />
        ))}
      </ControlBench>

      <Readouts
        items={[
          { label: 'Entropy H(P)', value: bits(lab.entropy), detail: 'average surprise' },
          { label: 'Maximum log₂(K)', value: bits(lab.maximum), detail: `${lab.probabilities.length} symbols` },
          { label: 'Perplexity 2^H', value: coding.perplexity.toFixed(2), detail: 'equally-likely equivalents' },
          { label: 'Sample average', value: bits(lab.simulation.average), detail: `${sampleSize} seeded draws` },
        ]}
      />

      <Plate
        label="Coding"
        title="Huffman pays integer lengths; entropy does not"
        note="A prefix code must give each symbol a whole number of bits, so expected length L overshoots H. The overshoot is worst exactly when H is small: try the almost-certain preset, where H ≈ 0.24 bits but Huffman still averages 1.05. Coding symbol pairs shares the rounding across two symbols and claws most of it back; arithmetic coding over a long block approaches H itself. A single live symbol is the degenerate end: H = L = 0 in this pure model, before any real framing or end-of-message marker."
      >
        <Readouts
          items={[
            { label: 'H(P)', value: bits(coding.entropy), detail: 'the floor' },
            { label: 'Huffman L', value: bits(coding.expectedLength), detail: `redundancy ${coding.redundancy.toFixed(3)}` },
            { label: 'Pairs, per symbol', value: bits(coding.pairPerSymbol), detail: `redundancy ${coding.pairRedundancy.toFixed(3)}` },
            { label: 'Fixed length', value: `${coding.fixedLength} bits`, detail: 'ignores the distribution' },
          ]}
        />
        <div className="mt-3 space-y-2">
          {lab.contributions.map((row) => (
            <BarTrack
              key={row.index}
              label={`${SYMBOLS[row.index]} · ${(row.probability * 100).toFixed(1)}% · code ${coding.lengths[row.index]} bits`}
              value={`${row.contribution.toFixed(3)} bits of H`}
              width={lab.entropy > 0 ? (row.contribution / lab.entropy) * 100 : 0}
            />
          ))}
        </div>
        <NoteRow>
          <Note label="Rare is not enough">
            A tiny-probability event has huge surprise, but its contribution is multiplied by that tiny
            probability. The eight-outcome long tail has more symbols than the fair four-way choice and
            still lower entropy.
          </Note>
          <Note label="Perplexity">
            2^H is the uniform alphabet size with the same entropy. A model with cross-entropy
            {' '}{bits(lab.crossEntropy)} on this source has perplexity {(2 ** lab.crossEntropy).toFixed(2)} —
            it is as uncertain as choosing among that many equally likely symbols, every step.
          </Note>
        </NoteRow>
      </Plate>

      <Plate
        label="Mismatch"
        title="Cross-entropy is H plus a penalty — and KL is not a distance"
        note="Coding P with a code built for Q costs H(P,Q) = H(P) + KL(P‖Q), and Gibbs' inequality says KL ≥ 0, with equality only when Q matches P wherever P allows an outcome — so a wrong model can never beat H(P). But KL(P‖Q) ≠ KL(Q‖P): swapping which distribution is truth and which is model changes the number, sometimes a lot. With the almost-certain preset against a uniform model it is 1.76 bits one way and 2.99 the other. A distance would not do that."
      >
        <ControlBench label="Model Q">
          <Choice label="Preset" options={MODEL_PRESETS} value={modelPresetId} onChange={setModelPresetId} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'H(P,Q)', value: bits(lab.crossEntropy), detail: 'what the wrong code costs' },
            { label: 'H(P)', value: bits(lab.entropy), detail: 'unavoidable' },
            { label: 'KL(P‖Q)', value: bits(kl.forward), detail: 'mismatch penalty' },
            { label: 'KL(Q‖P)', value: bits(kl.reverse), detail: 'roles swapped' },
          ]}
        />
        <Note label="Zero mass is fatal, one way">
          If Q assigns zero to an event P allows, H(P,Q) is infinite — the code has no codeword for
          something that happens. KL(Q‖P) can stay finite in the same situation. Direction is meaning,
          not notation.
        </Note>
      </Plate>

      <Plate
        label="Two variables"
        title="Conditioning removes exactly the mutual information"
        note="Two fair bits where Y copies X with probability (1+r)/2. Each alone is 1 bit. Together they are less than 2, and the shortfall is the mutual information: H(X,Y) = H(X) + H(Y|X), and I(X;Y) = H(Y) − H(Y|X), bounded by 0 ≤ I(X;Y) ≤ min(H(X), H(Y)) — conditioning never adds entropy on average. At r = 1 knowing X settles Y, and at r = −1 it settles Y just as completely, the other way: information depends on |r|."
      >
        <ControlBench label="Coupling">
          <Slider
            label="Correlation r"
            value={correlation}
            min={-1}
            max={1}
            step={0.05}
            onChange={setCorrelation}
            format={(v) => v.toFixed(2)}
          />
        </ControlBench>
        <Readouts
          items={[
            { label: 'H(X) = H(Y)', value: bits(joint.hX), detail: 'each fair' },
            { label: 'H(X,Y)', value: bits(joint.hJoint), detail: 'joint' },
            { label: 'H(Y|X)', value: bits(joint.hYGivenX), detail: 'left after seeing X' },
            { label: 'I(X;Y)', value: bits(joint.mutualInformation), detail: 'shared information' },
          ]}
        />
      </Plate>

      <Plate
        label="Estimation"
        title="Plug-in entropy is biased down, and alphabet size decides how much"
        note={`Draw n samples from a uniform alphabet of K symbols (the planted truth here, so bias is measurable) and plug the frequencies into H. The estimate is systematically low — unseen symbols contribute nothing, and H is concave — by about (K−1)/(2n ln 2) bits, but only asymptotically, when n is much larger than K. Miller–Madow adds back a version of that term using the observed support (${estimate.observedSupport.toFixed(1)} of ${alphabet} symbols seen on average), not the true K. With K = ${alphabet} and n = ${estimateN}, the naive estimate reads ${estimate.plugin.toFixed(2)} against a truth of ${estimate.truth.toFixed(2)}.${estimate.asymptoticRegime ? '' : ' At this setting n is not much larger than K, so the asymptotic bias formula is out of its regime — try K = 200, n = 10, where it predicts a bias of −14.35 bits, impossible when the estimate itself cannot go below 0.'}` }
      >
        <ControlBench label="Estimator">
          <Slider label="Alphabet K" value={alphabet} min={2} max={200} step={1} onChange={setAlphabet} />
          <Slider label="Samples n" value={estimateN} min={10} max={2000} step={10} onChange={setEstimateN} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'True H', value: bits(estimate.truth), detail: `log₂(${alphabet})` },
            { label: 'Plug-in mean', value: bits(estimate.plugin), detail: `${estimate.repetitions} seeded reps` },
            { label: 'Miller–Madow', value: bits(estimate.millerMadow), detail: 'bias-corrected' },
            {
              label: 'Predicted bias',
              value: estimate.asymptoticRegime ? bits(estimate.predictedBias) : 'out of regime',
              detail: estimate.asymptoticRegime
                ? '−(K−1)/(2n ln 2), asymptotic'
                : `formula gives ${estimate.predictedBias.toFixed(2)} bits; needs n ≫ K`,
            },
          ]}
        />
      </Plate>

      <Plate
        label="Temperature & continuous"
        title="Sharpening, flattening, and entropy below zero"
        note="Temperature rescales a distribution as q ∝ p^(1/T): T → 0 collapses onto the mode — onto all tied modes equally, so a fair coin stays at 1 bit — and T → ∞ flattens to uniform over the support only, since zero-probability symbols never revive (H → log₂ of the support size, not of K). It changes the distribution, not the model's knowledge. And differential entropy for a continuous variable is not bounded below by zero at all — a narrow Gaussian has negative h, and rescaling x by a (a change of units) shifts h by log₂|a|. It is a density- and coordinate-relative quantity, not a bit count, so comparing h across units or transforms without the Jacobian term is meaningless."
      >
        <ControlBench label="Transforms">
          <Slider
            label="Temperature T"
            value={temperature}
            min={0.1}
            max={4}
            step={0.05}
            onChange={setTemperature}
            format={(v) => v.toFixed(2)}
          />
          <Slider
            label="Gaussian σ"
            value={sigma}
            min={0.05}
            max={4}
            step={0.05}
            onChange={setSigma}
            format={(v) => v.toFixed(2)}
          />
        </ControlBench>
        <Readouts
          items={[
            { label: 'H at temperature T', value: bits(temperedH), detail: `H(P) = ${lab.entropy.toFixed(3)} at T = 1` },
            { label: 'Differential h(σ)', value: bits(gaussianDifferentialEntropy(sigma)), detail: '½log₂(2πeσ²)' },
            { label: 'h(2σ) − h(σ)', value: bits(gaussianDifferentialEntropy(2 * sigma) - gaussianDifferentialEntropy(sigma)), detail: `log₂|2| = ${differentialEntropyShift(2).toFixed(3)}: doubling scale adds a bit` },
          ]}
        />
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “Entropy measures disorder, and KL measures distance between distributions.” Neither survives
          contact with the numbers above. Entropy is an expected code length under a stated distribution —
          a perfectly ordered, deterministic-but-unknown-to-you source has whatever entropy your
          distribution assigns it, and a continuous variable can have negative differential entropy.
          KL is an asymmetric expected log-ratio: for the almost-certain preset against a uniform model,
          KL(P‖Q) = 1.76 bits and KL(Q‖P) = 2.99 bits, and one direction can be infinite while the other is finite. If a claim needs symmetry,
          KL is the wrong tool.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="../cross-entropy/">Cross-entropy</a> ·{' '}
          <a className="font-bold underline" href="../probability-distributions/">Probability distributions</a> ·{' '}
          <a className="font-bold underline" href="../uncertainty-estimation/">Uncertainty estimation</a> ·{' '}
          <a className="font-bold underline" href="../conditional-probability/">Conditional probability</a>
        </p>
      </Plate>

      <ControlBench label="Simulation">
        <Slider
          label="Seeded draws"
          value={sampleSize}
          min={50}
          max={5000}
          step={50}
          onChange={setSampleSize}
          help="Average observed surprise converges to H(P) and is unbiased for it at any n, unlike the plug-in estimate above; finite samples wobble around it."
        />
        <button
          type="button"
          onClick={() => setSeed((v) => v + 1)}
          className="rounded border border-slate-300 bg-white px-3 py-1 text-sm font-bold text-slate-700"
        >
          New sample (seed {seed})
        </button>
      </ControlBench>

      <AssessmentPanel lessonId="entropy" title="Entropy check" />
    </div>
  );
}
