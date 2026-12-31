import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Steps,
} from '../_shared/notebook';
import { TOY, buildQatLab } from './qatModel.js';

const pct = (v) => `${(100 * v).toFixed(1)}%`;

export default function QuantizationAwareTraining() {
  const [bits, setBits] = useState(2);
  const [granularity, setGranularity] = useState('per-channel');
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildQatLab, []);
  const row = lab.sweep.find((r) => r.bits === bits);
  const gran = lab.granularity.find((g) => g.bits === bits);
  const calib = Object.fromEntries(lab.calibration.rows.map((r) => [r.name, r]));

  // Accuracy bars for the paired sweep.
  const W = 800; const H = 300;
  const x0 = 90; const x1 = W - 40;
  const bx = (acc) => x0 + ((acc - 0.4) / 0.6) * (x1 - x0);

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Quantization-aware training"
        title="Train on the grid you ship: PTQ hopes, QAT adapts"
        note={`Exact seeded toy, honestly disclosed: a 2-${TOY.hidden}-2 ReLU MLP trained in your browser on seeded XOR blobs (seed ${TOY.seed}, ${TOY.trainSize} train / ${TOY.testSize} test points), plus a planted weight matrix with one ${TOY.outlierFactor}x outlier channel and a seeded heavy-tailed activation stream. It is a miniature that computes the real quantization arithmetic, not a production model. Conventions: weights use signed symmetric quantization with codes in [-(2^(b-1)-1), 2^(b-1)-1], so 2 bits is the ternary grid {-scale, 0, +scale}; post-ReLU activations use unsigned codes against a calibrated clip; biases stay full precision; rounding is to nearest. Fake quantization runs the forward pass on dequantized values and the backward pass through the straight-through estimator: gradient unchanged inside the clip range, zero outside it, scale derivative ignored. PTQ and QAT start from the identical full-precision net, identical seeded data and identical calibrated clip; QAT additionally fine-tunes ${TOY.qatSteps} steps, because that extra training is the method. Neighbours: efficient inference and compression (why bits are not speed, and quantization error priced at system level), TurboQuant (low-bit KV-cache compression that protects dot products instead of weights).`}
      >
        <Steps items={[
          { title: 'PTQ rounds a finished model and hopes', body: 'Post-training quantization takes trained weights, picks a scale per tensor or per channel, rounds every weight to the grid, calibrates activation clips on a small set, and ships. No gradient ever sees the rounding. At 8 bits the grid is fine enough that this is nearly free; as bits fall, each rounding error grows and the network has no chance to route around it. PTQ is a measurement of how much slack the trained solution happened to leave.', pass: true },
          { title: 'One outlier channel sets the scale for everyone', body: 'A per-tensor scale must cover the largest weight in the tensor. If one output channel is far larger than the rest, the shared step is sized for it, and ordinary channels round to a handful of codes, or to zero. Per-channel scales give each output channel its own step, at the cost of storing one scale per channel. Granularity is not an implementation detail; at low bits it is the difference between a model and a coin flip.', pass: true },
          { title: 'Calibration chooses what to saturate', body: 'Activation clips come from a calibration set. Min-max covers every observed outlier and spends most codes on values that almost never occur, quantizing the everyday bulk coarsely. A percentile clip saturates the rare tail on purpose and gives the bulk a finer step. Which trade wins depends on the metric: squared error punishes saturated outliers heavily, downstream loss usually punishes a coarse bulk more, which is why percentile calibration is standard practice.', pass: true },
          { title: 'QAT trains through the rounding with a borrowed gradient', body: 'Quantization-aware training fake-quantizes in the forward pass, so the loss is computed on exactly the grid that will ship, while latent full-precision weights accumulate small updates. Rounding has zero gradient almost everywhere, so the backward pass pretends it was the identity inside the clip range and zero outside: the straight-through estimator. The network then moves its solution onto points the grid can represent. The price is a training run, and at high bitwidths there is often nothing left to recover.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`Test accuracy by bitwidth: full precision ${pct(lab.fpAccuracy)}; at 2 bits PTQ ${pct(lab.sweep[3].ptq)}, per-tensor PTQ ${pct(lab.sweep[3].ptqPerTensor)}, QAT ${pct(lab.sweep[3].qat)}`}>
          <text x="40" y="26" fontSize="12.5" fill="#334155">
            Paired sweep, same net, same data, same clip: gold = QAT, slate = PTQ per-channel, rose = PTQ per-tensor
          </text>
          <line x1={bx(lab.fpAccuracy)} y1="40" x2={bx(lab.fpAccuracy)} y2={H - 44} stroke="#d97706" strokeDasharray="4 3" />
          <text x={bx(lab.fpAccuracy) - 8} y="38" fontSize="11.5" fill="#92400e" textAnchor="end">
            {`full precision ${pct(lab.fpAccuracy)}`}
          </text>
          {lab.sweep.map((r, i) => {
            const y = 56 + i * 56;
            const bar = (acc, dy, fill) => (
              <rect x={x0} y={y + dy} width={Math.max(2, bx(acc) - x0)} height="11" fill={fill} />
            );
            return (
              <g key={r.bits}>
                <text x={x0 - 10} y={y + 24} fontSize="12.5" fill="#334155" textAnchor="end">{`${r.bits} bits`}</text>
                {bar(r.qat, 0, '#d97706')}
                {bar(r.ptq, 14, '#64748b')}
                {bar(r.ptqPerTensor, 28, '#e11d48')}
                <text x={bx(r.qat) + 6} y={y + 10} fontSize="11.5" fill="#92400e">{pct(r.qat)}</text>
                <text x={bx(r.ptq) + 6} y={y + 24} fontSize="11.5" fill="#475569">{pct(r.ptq)}</text>
                <text x={bx(r.ptqPerTensor) + 6} y={y + 38} fontSize="11.5" fill="#be123c">{pct(r.ptqPerTensor)}</text>
              </g>
            );
          })}
          <text x="40" y={H - 12} fontSize="12.5" fill="#334155">
            {`Axis starts at 40%. QAT fine-tunes ${TOY.qatSteps} steps from the PTQ starting point; a full-precision control with the same steps reaches ${pct(lab.controlAccuracy)}, so recovery is adaptation to the grid, not extra training.`}
          </text>
        </svg>

        <ControlBench label="Quantization bench">
          <label className="flex flex-col gap-1 text-sm">
            Bitwidth
            <select value={bits} onChange={(e) => setBits(Number(e.target.value))}>
              <option value={8}>8 bits</option>
              <option value={4}>4 bits</option>
              <option value={3}>3 bits</option>
              <option value={2}>2 bits (ternary weights)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Weight scale granularity
            <select value={granularity} onChange={(e) => setGranularity(e.target.value)}>
              <option value="per-channel">Per-channel scales</option>
              <option value="per-tensor">One per-tensor scale</option>
            </select>
          </label>
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Bench: ${bits}-bit accuracy, ${granularity} PTQ vs QAT`,
            value: `full precision ${pct(lab.fpAccuracy)} · PTQ ${pct(granularity === 'per-channel' ? row.ptq : row.ptqPerTensor)} · QAT ${pct(row.qat)} (per-channel)`,
            detail: 'At 8 bits PTQ matches full precision and QAT has nothing to recover. At 4 bits PTQ still holds 93.7% and QAT is a wash. The cliff is at 2 bits: per-channel PTQ falls to 74.8%, per-tensor PTQ to 51.1%, chance on this task, while QAT recovers to 92.3%, within about 2 points of full precision. The honest summary is conditional: QAT earns its training run exactly where the grid is coarse enough to hurt, and is wasted compute where PTQ already sits on the ceiling.',
          },
          {
            label: `Outlier channel at ${bits} bits: what the shared scale crushes`,
            value: `per-tensor scale ${gran.perTensorScale.toFixed(3)} vs quiet channels' own ${gran.quietOwnScale.toFixed(3)}; quiet-channel MSE ${gran.quietPerTensorMse.toExponential(2)} per-tensor vs ${gran.quietPerChannelMse.toExponential(2)} per-channel; ${pct(gran.quietZeroFractionPerTensor)} of quiet weights round to exactly zero per-tensor`,
            detail: `The planted matrix has ${TOY.channels} channels, one ${TOY.outlierFactor}x larger than the rest. At 4 bits the shared step is about 12x the step the quiet channels would choose alone, their quantization MSE is about 125x worse than with per-channel scales, and 99.4% of quiet weights round to zero: the tensor keeps the outlier channel and deletes the rest. Per-channel scales cost one stored scale per output channel and remove exactly this failure, which is why weight quantization is almost always per-channel or finer, while activations, whose outliers move between tokens, are the harder problem.`,
          },
          {
            label: 'Calibration at 4 bits: resolution against saturation',
            value: `min-max clip ${calib['min-max'].clip.toFixed(1)}: bulk MSE ${calib['min-max'].bulkMse.toFixed(3)}, saturates ${pct(calib['min-max'].saturatedFraction)} · p99 clip ${calib.p99.clip.toFixed(2)}: bulk MSE ${calib.p99.bulkMse.toFixed(4)}, saturates ${pct(calib.p99.saturatedFraction)} · p99.9 total MSE ${calib['p99.9'].mse.toFixed(3)} is the lowest of the four`,
            detail: 'On the seeded heavy-tailed stream, min-max spends its 16 codes covering rare 12x outliers, so everyday activations quantize with about 60x the bulk MSE of a p99 clip. But total MSE, which squares the saturated outliers, is minimised near p99.9, and clipping to p95 makes total MSE worse than min-max. Neither extreme is the lesson: the clip is a trade between bulk resolution and tail saturation, the right point depends on whether the downstream loss behaves like squared error or like a classifier that shrugs at a clipped rare activation, and calibration data that misses the tail picks the wrong point silently.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'The straight-through estimator, exactly',
            value: 'forward: dequantized weights and activations · backward: gradient unchanged inside the clip, zero outside, scale derivative ignored',
            detail: 'Rounding is piecewise constant, so its true gradient is zero almost everywhere and undefined at the steps; training through it literally would never move. The STE replaces that gradient with the identity where the latent value is inside the clip range. Saturated activations get zero gradient under this convention, so a unit pinned above the clip receives no signal to come back through that path, one reason clip choice and STE convention interact. Latent weights stay full precision and accumulate sub-step updates until they cross a rounding boundary, which is the whole mechanism: many small gradients, occasional grid moves.',
          },
          {
            label: 'What QAT cannot fix',
            value: `2-bit QAT ${pct(lab.sweep[3].qat)} vs full precision ${pct(lab.fpAccuracy)}: recovery is large, not total`,
            detail: 'The ternary grid simply has fewer distinct networks in it, and some full-precision solutions have no near neighbour on it. QAT also inherits the granularity and clip decisions: it adapts weights to the grid it is given, so per-tensor scales or a badly calibrated activation clip cap what training can recover. And the recovered accuracy is bought with a fine-tuning run on representative data; where no training data or compute is available, PTQ with per-channel scales and careful calibration is the available tool, which is why both exist.',
          },
          {
            label: 'Zero range is undefined, not a small scale',
            value: 'an all-zero channel has no scale: the model returns defined: false, scale: null, exact zeros out',
            detail: 'Substituting an arbitrary tiny step for a zero-range tensor produces plausible-looking codes that mean nothing and can explode when a real value arrives later. The honest representation is an explicit undefined scale with exact zero output for the values actually present. The same discipline applies to a zero activation clip from an empty or all-zero calibration set: that is missing information about the range, not evidence the range is tiny.',
          },
        ]}
        />
        <Formula lines={[
          'Weights, signed symmetric: scale = clip / (2^(b-1) - 1), code = clamp(round(w / scale)), dequantized = code * scale',
          'Activations, unsigned: scale = clip / (2^b - 1), code = clamp(round(a / scale), 0, 2^b - 1)',
          'Per-tensor: one clip for the tensor; per-channel: one clip per output channel, stored alongside',
          'Calibration: clip = percentile of calibration activations; below the tail saturates, above it coarsens the bulk',
          'Fake quantization: forward uses dequantized values, latent weights stay full precision',
          'STE backward: dL/dw_latent = dL/dw_quantized inside the clip range, 0 outside it',
        ]}
        />
        <Note tone="accent" label="Check" title="A team quantizes a model to 4 bits per-tensor and accuracy collapses, while a per-channel 4-bit version is fine. A colleague proposes QAT with the same per-tensor scales to recover the loss. What should they check first, and what does this toy predict?">
          <p>{showAnswer
            ? 'Check granularity before training: if a few outlier channels set the shared scale, most weights are rounding to zero or a couple of codes, and QAT is being asked to adapt to a grid that deleted the information. In the planted matrix at 4 bits, per-tensor scales zero 99.4% of quiet-channel weights with about 125x their per-channel MSE; in the network, per-tensor PTQ at 2 bits is 51.1%, chance, against 74.8% per-channel before any QAT. QAT recovers a coarse grid, 92.3% at 2 bits per-channel here, but it cannot recover channels the scale erased. Fix the scale granularity and calibration first; spend the training run only on the error that remains.'
            : 'Ask which weights the shared scale is sized for, and what happens to the rest before any training starts.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../efficient-inference-compression-track">Compression: bits are not speed</a>{' '}
          (quantization error and outliers priced at system level, with roofline and KV-cache costs), and{' '}
          <a href="../turboquant">TurboQuant</a>{' '}
          (low-bit KV-cache compression that protects attention dot products rather than weights).
        </p>
      </Plate>
    </div>
  );
}
