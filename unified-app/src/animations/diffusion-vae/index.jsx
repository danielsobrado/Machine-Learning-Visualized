import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import vaeAsset from '../../components/showpieces/assets/vae.json';
import digitsAsset from '../../components/showpieces/assets/digits.json';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  SD_KL_WEIGHT,
  SD_LATENT_STD,
  SD_PRESETS,
  TOY_KL_WEIGHT,
  aggregateStats,
  agreementStats,
  blockAverageCeiling,
  compression,
  digitExample,
  snrComparison,
} from './diffusionVaeModel';

const pct = (x, digits = 1) => `${(x * 100).toFixed(digits)}%`;
const num = (x) => Math.round(x).toLocaleString('en-US');

function DigitGrid({ pixels, label }) {
  return (
    <figure className="m-0">
      <div
        role="img"
        aria-label={label}
        className="grid w-32 border border-slate-300"
        style={{ gridTemplateColumns: 'repeat(8, 1fr)' }}
      >
        {pixels.map((value, index) => {
          const shade = Math.round(255 * (1 - Math.min(1, Math.max(0, value))));
          return (
            <span
              key={index}
              className="aspect-square"
              style={{ background: `rgb(${shade}, ${shade}, ${shade})` }}
            />
          );
        })}
      </div>
      <figcaption className="mt-1 text-xs text-slate-600">{label}</figcaption>
    </figure>
  );
}

export default function DiffusionVaeAnimation() {
  const [side, setSide] = useState(512);
  const [factorExp, setFactorExp] = useState(3);
  const [channelExp, setChannelExp] = useState(2);
  const [blockExp, setBlockExp] = useState(1);
  const [digitIndex, setDigitIndex] = useState(10);
  const [alphaBar, setAlphaBar] = useState(0.5);
  const [latentStd, setLatentStd] = useState(SD_LATENT_STD);
  const [steps, setSteps] = useState(30);

  const factor = 2 ** factorExp;
  const channels = 2 ** channelExp;
  const workspace = compression(side, factor, channels);
  const block = 2 ** blockExp;

  const ceilings = useMemo(
    () => [1, 2, 4, 8].map((size) => blockAverageCeiling(digitsAsset, size)),
    [],
  );
  const ceiling = ceilings[blockExp];
  const example = useMemo(() => digitExample(digitsAsset, digitIndex, block), [digitIndex, block]);
  const toy = useMemo(() => aggregateStats(vaeAsset), []);
  const agreement = useMemo(
    () => agreementStats(vaeAsset, digitsAsset, { grid: [30, 20], reach: [3.4, 2.6], neighbours: 9 }),
    [],
  );
  const snr = snrComparison(alphaBar, latentStd);

  const applyPreset = (preset) => {
    setSide(preset.side);
    setFactorExp(Math.log2(preset.factor));
    setChannelExp(Math.log2(preset.channels));
  };

  return (
    <div className="space-y-6">
      <Plate
        label="The workspace"
        title="Diffusion runs in the VAE's code, not in pixels"
        note="Latent diffusion (Rombach et al., 2022) splits generation in two. A VAE first learns to compress a picture into a small spatial code and back; then the diffusion model — the expensive part, run dozens of times — works only on that code, and the decoder turns the finished code into pixels once. The VAE lesson covers the probabilistic machinery; here the VAE is a workspace designer: how much smaller the code is, what detail the compression throws away, and what scale the codes live on. The plate above is a toy version you can see whole: a small trained VAE that squeezes an entire digit into two numbers, where a real latent is a grid (64 × 64 × 4 for Stable Diffusion 1.x) that no one can draw."
      >
        <Formula lines={[
          'z = E(x)        x̂ = D(z / scale)        diffusion cleans scale · z, never x',
          'numbers: side² × 3 colours  →  (side / f)² × channels',
          'compression ratio = 3f² / channels',
        ]} />
        <ControlBench label="Workspace shape">
          <Slider label="Image side (px)" value={side} min={256} max={1024} step={256} onChange={setSide} />
          <Slider
            label="Shrink per side, f"
            value={factorExp}
            min={1}
            max={4}
            step={1}
            format={() => `f = ${factor}`}
            onChange={setFactorExp}
          />
          <Slider
            label="Latent channels"
            value={channelExp}
            min={0}
            max={5}
            step={1}
            format={() => `${channels}`}
            onChange={setChannelExp}
          />
        </ControlBench>
        <div className="flex flex-wrap gap-2" aria-label="Workspace presets">
          {SD_PRESETS.map((preset) => (
            <button key={preset.id} type="button" className="ds-btn" onClick={() => applyPreset(preset)}>
              {preset.label}
            </button>
          ))}
        </div>
        <Readouts
          items={[
            {
              label: 'Pixel numbers',
              value: num(workspace.pixelNumbers),
              detail: `${side} × ${side} × 3 colours`,
            },
            {
              label: 'Latent shape',
              value: `${workspace.latentSide} × ${workspace.latentSide} × ${channels}`,
              detail: `${num(workspace.latentNumbers)} numbers for the denoiser to clean`,
            },
            {
              label: 'Compression',
              value: `${workspace.ratio.toFixed(workspace.ratio % 1 ? 1 : 0)}× fewer numbers`,
              detail: `positions shrink ${workspace.positionsRatio}×; channels give some back`,
            },
            {
              label: 'Attention at 2 × 2 patches',
              value: `${num(workspace.tokens)} tokens`,
              detail: `${num(workspace.attentionPairs)} pairs per layer, set by the latent grid`,
            },
          ]}
        />
        <Note label="Channels spend the saving">
          Stable Diffusion 1.x at 512 px keeps 48× fewer numbers (f = 8,
          4 channels). SD3 at 1024 px keeps only 12× fewer: the same f = 8,
          but 16 channels, so more detail survives the bottleneck and the
          denoiser gets a harder, richer workspace. Compression is a budget,
          and channels are how you spend it back on fidelity. The channels
          are not colours — nothing in the code corresponds to red, green or
          blue.
        </Note>
      </Plate>

      <Plate
        label="The ceiling"
        title="What the code cannot hold, diffusion cannot restore"
        note="Encode and decode real pictures with no diffusion involved: whatever is lost in that round trip is lost for good, because the diffusion model only ever sees codes. The codec below is a deliberately crude stand-in — each digit is encoded by averaging blocks of pixels and decoded by repeating the average — measured on the 900 real digits shipped with this page. A trained VAE is far better than block averages, but the logic is identical and the measurement is the same one you should run on any real VAE before blaming the sampler for melted text or faces."
      >
        <ControlBench label="Block-average codec">
          <Slider
            label="Block size"
            value={blockExp}
            min={0}
            max={3}
            step={1}
            format={() => `${block} × ${block}`}
            onChange={setBlockExp}
          />
          <Slider
            label="Example digit"
            value={digitIndex}
            min={0}
            max={digitsAsset.labels.length - 1}
            step={1}
            format={() => `a ${example.label}`}
            onChange={setDigitIndex}
          />
        </ControlBench>
        <div className="flex flex-wrap gap-6">
          <DigitGrid pixels={example.original} label={`Real digit (${example.label})`} />
          <DigitGrid pixels={example.restored} label={`Restored from ${ceiling.latentNumbers} numbers`} />
        </div>
        <Readouts
          items={[
            {
              label: 'Code size',
              value: `${ceiling.latentSide} × ${ceiling.latentSide} = ${ceiling.latentNumbers} numbers`,
              detail: 'one grey channel; a real VAE spends channels here instead',
            },
            {
              label: 'Restoration MSE',
              value: ceiling.mse.toFixed(3),
              detail: 'mean squared pixel error over all 900 digits, pixels in 0…1',
            },
            {
              label: 'Label survives (centroid)',
              value: pct(ceiling.centroidAccuracy),
              detail: 'restored picture classified against real-digit class centroids',
            },
            {
              label: 'Label survives (1NN)',
              value: pct(ceiling.oneNnAccuracy),
              detail: 'leave-one-out nearest restored picture; 10% is chance',
            },
          ]}
        />
        {ceilings.map((row) => (
          <BarTrack
            key={row.block}
            label={`${row.block} × ${row.block} blocks: ${row.latentNumbers} numbers, MSE ${row.mse.toFixed(3)}`}
            value={`${pct(row.oneNnAccuracy, 0)} 1NN`}
            width={row.oneNnAccuracy * 100}
            tone={row.block === block ? 'warning' : 'accent'}
          />
        ))}
        <NoteRow>
          <Note label="The toy VAE, measured the same way">
            The two-number code in the plate above was trained, not averaged,
            and it shows: decoding each real digit's mean code keeps its label
            (nearest real-digit centroid) {pct(agreement.decodeAgreement)} of
            the time, and a code's nearest neighbour shares its label{' '}
            {pct(agreement.oneNnPurity)} of the time. Two numbers, and the
            ceiling is already visible in the remaining few percent.
          </Note>
          <Note label="Sharp is not the same as true">
            A decoder can invent crisp detail that was never in the code —
            that is what its adversarial loss rewards. The ceiling is on
            fidelity to a specific picture: small text, a particular face,
            the exact pattern of a fence. Diffusion can hallucinate a sharp
            replacement, but it cannot recover what compression discarded.
          </Note>
        </NoteRow>
      </Plate>

      <Plate
        label="The scale"
        title="Codes are multiplied by 0.18215 before noise touches them"
        note="The noise schedule assumes data with a spread of about 1: at signal share ᾱ the mix is √ᾱ·z + √(1−ᾱ)·noise with unit-variance noise. Stable Diffusion's VAE was trained with a KL weight of about 10⁻⁶ — nearly a plain autoencoder, chosen for sharp reconstruction — so nothing pulls its codes to unit spread, and they come out with a standard deviation of about 5.49. The pipeline therefore multiplies codes by 0.18215 = 1/5.49 before diffusion and divides by it before decoding. Forget the multiply and every step's signal-to-noise ratio is 5.49² ≈ 30 times what the schedule believes: the model is trained and sampled at noise levels that are not the ones on the label."
      >
        <Formula lines={[
          'scaled code = 0.18215 · z        decoder input = finished code / 0.18215',
          'SNR at ᾱ = ᾱ · σ² / (1 − ᾱ)        forgetting the scale multiplies SNR by σ²',
          'effective ᾱ = SNR / (1 + SNR)',
        ]} />
        <ControlBench label="Noise level and code spread">
          <Slider
            label="Signal share ᾱ"
            value={alphaBar}
            min={0.05}
            max={0.95}
            step={0.05}
            format={(value) => value.toFixed(2)}
            onChange={setAlphaBar}
          />
          <Slider
            label="Latent standard deviation σ"
            value={latentStd}
            min={1}
            max={8}
            step={0.01}
            format={(value) => value.toFixed(2)}
            help="5.49 is Stable Diffusion 1.x; 1 needs no scaling."
            onChange={setLatentStd}
          />
        </ControlBench>
        <Readouts
          items={[
            {
              label: 'Scale factor needed',
              value: snr.scale.toFixed(5),
              detail: `1 / ${latentStd.toFixed(2)}; multiply before diffusion, divide before decoding`,
            },
            {
              label: 'SNR, scaled correctly',
              value: snr.scaled.toFixed(2),
              detail: `signal share ${pct(snr.scaledShare, 0)}, as the schedule intends`,
            },
            {
              label: 'SNR, scale forgotten',
              value: snr.unscaled.toFixed(2),
              detail: `${snr.ratio.toFixed(1)}× higher — the noise barely dents the code`,
            },
            {
              label: 'Effective ᾱ when forgotten',
              value: snr.effectiveAlphaBar.toFixed(3),
              detail: `the step labelled ᾱ = ${alphaBar.toFixed(2)} behaves like this one`,
            },
          ]}
        />
        <Note label="The toy paid for its scale in KL instead">
          The digit VAE above was trained with KL weight {TOY_KL_WEIGHT} —
          five orders of magnitude more than SD's {SD_KL_WEIGHT} — so its
          aggregate code spread is already {toy.aggregateStd.toFixed(3)} and
          its scale factor would be a forgettable {toy.scale.toFixed(3)}. The
          price is visible too: mean KL(q(z|x) ‖ N(0, I)) is{' '}
          {toy.kl.toFixed(2)} nats per digit over just two dimensions, rate
          spent matching the prior instead of describing the digit. SD made
          the opposite trade — near-zero KL, sharp codes, spread fixed
          afterwards by one constant. Either way, somebody pays for unit
          spread; the only mistake is assuming it comes free.
        </Note>
      </Plate>

      <Plate
        label="The recipe"
        title="Trained first, frozen, decoded once"
        note="The VAE's loss is a reconstruction term plus a perceptual loss (distance in a pretrained network's features, so edges and textures count more than exact pixel values), a patch adversarial loss (a discriminator that punishes the blurry average a pure pixel loss prefers), and the tiny KL term that keeps the code space tame enough to diffuse in. It is trained on its own, then frozen: diffusion training encodes the dataset once and never backpropagates into the VAE, and generation decodes exactly once, at the end. That asymmetry is the whole point — the perceptual work happens once, the iterative work happens in the small workspace."
      >
        <Formula lines={[
          'L = reconstruction + perceptual + adversarial + 10⁻⁶ · KL(q(z|x) ‖ N(0, I))',
          'train VAE → freeze → train diffusion on scaled codes → decode once',
        ]} />
        <ControlBench label="Sampling cost">
          <Slider label="Denoising steps" value={steps} min={5} max={50} step={1} onChange={setSteps} />
        </ControlBench>
        <Readouts
          items={[
            {
              label: 'Numbers the denoiser touches',
              value: num(steps * workspace.latentNumbers),
              detail: `${steps} steps × ${num(workspace.latentNumbers)} latent numbers`,
            },
            {
              label: 'Same steps in pixel space',
              value: num(steps * workspace.pixelNumbers),
              detail: `${workspace.ratio.toFixed(workspace.ratio % 1 ? 1 : 0)}× more, before attention's square`,
            },
            {
              label: 'Decoder runs',
              value: '1',
              detail: 'once, on the finished code; the encoder runs once for image-to-image',
            },
            {
              label: 'VAE gradient during diffusion',
              value: 'none',
              detail: 'frozen — a better VAE means retraining diffusion on its codes',
            },
          ]}
        />
        <Note label="Why not train them together?">
          Joint training couples a moving workspace to a moving denoiser: every
          VAE update changes the distribution diffusion is learning. Freezing
          makes the code space a fixed contract — scale factor included — that
          the denoiser, the scheduler and every fine-tune can rely on. The
          cost is the ceiling above: the contract also fixes what can never
          be represented.
        </Note>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “Tiny text comes out melted, so I need more steps and a better
          prompt.” Steps and prompts act inside the workspace; if the VAE's
          round trip already destroys lettering at that size — measurable in
          seconds by encoding and decoding a real image, no diffusion
          involved — no sampler setting brings the true letters back, only a
          sharp hallucination of some letters. The same misreading makes
          0.18215 look like a magic quality knob: it is bookkeeping that
          puts codes on the scale the schedule assumes, and changing it
          without retraining just moves every noise level. Fix the workspace
          (more channels, larger latent, a VAE whose ceiling you have
          measured) or accept its ceiling — do not tune the denoiser for a
          compression problem.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/vae">VAE</a> ·{' '}
          <a className="font-bold underline" href="/animation/diffusion-basics">Diffusion basics</a> ·{' '}
          <a className="font-bold underline" href="/animation/sd3-overview">SD3 overview</a> ·{' '}
          <a className="font-bold underline" href="/animation/unet-vs-dit">U-Net vs DiT</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="diffusion-vae" title="VAE for diffusion check" />
    </div>
  );
}
