import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  SD3_MEDIUM,
  forwardMacs,
  latentShape,
  logitNormalMass,
  logitNormalPdf,
  mmditParams,
  samplingMacs,
  shiftedTimestep,
  trajectoryBend,
  transportError,
} from './sd3Model';

const tmacs = (macs) => `${(macs / 1e12).toFixed(macs / 1e12 < 10 ? 2 : 0)} TMACs`;
const STEP_CHOICES = [1, 2, 4, 8, 28];

export default function Sd3Overview() {
  const [sidePow, setSidePow] = useState(10);
  const [stepIndex, setStepIndex] = useState(4);
  const [useT5, setUseT5] = useState(1);
  const side = 2 ** sidePow;
  const steps = STEP_CHOICES[stepIndex];

  const latent = useMemo(() => latentShape(side), [side]);
  const latent4 = useMemo(() => latentShape(side, 4), [side]);
  const params = useMemo(() => mmditParams(), []);
  const forward = useMemo(() => forwardMacs({ side, useT5: useT5 === 1 }), [side, useT5]);
  const sampling = useMemo(
    () => samplingMacs({ side, steps, useT5: useT5 === 1 }),
    [side, steps, useT5],
  );
  const errors = useMemo(
    () => STEP_CHOICES.map((choice) => transportError(choice, 120)),
    [],
  );
  const bend = useMemo(() => trajectoryBend(0.5), []);
  const middleMass = logitNormalMass(0.2, 0.8);
  const t5Saving = 1 - forwardMacs({ side, useT5: false }).total
    / forwardMacs({ side, useT5: true }).total;

  return (
    <div className="space-y-6">
      <Plate
        label="The system"
        title="Four frozen networks around one trained transformer"
        note="Stable Diffusion 3 (Esser et al., 2024) is a system, not a single model. Three frozen text encoders read the prompt, a frozen 16-channel autoencoder defines the latent space, and the only part trained from scratch in the middle is the MMDiT denoiser — 2B parameters in SD3 Medium, the released model this page accounts for. The plate above is a trained miniature of that design painting digits; it paints pixels and reads letters, where the real system paints a compressed code and reads three encoders. Every number below is computed from the published dimensions or from an exact toy whose velocity field is known in closed form."
      >
        <Formula lines={[
          'prompt → CLIP-L + OpenCLIP bigG + T5-XXL   (frozen, read once)',
          'noise z₁ ~ N(0, I) → MMDiT velocity steps → latent z₀',
          'z₀ → VAE decoder → pixels   (once, at the end)',
        ]} />
        <Readouts
          items={[
            { label: 'MMDiT parameters, estimated', value: `${(params.total / 1e9).toFixed(2)}B`, detail: 'from block structure: 24 blocks, two streams, width 1536; reported 2B' },
            { label: 'T5-XXL encoder alone', value: '4.7B', detail: 'frozen and larger than the denoiser; dropping it is a memory decision' },
            { label: 'Trained jointly', value: 'MMDiT only', detail: 'encoders and autoencoder are pretrained and frozen' },
          ]}
        />
        <Note label="Where the parameters are not">
          The headline “2B model” counts only the denoiser. The
          full pipeline also carries two CLIP text towers and a
          4.7B T5 encoder, which is why memory figures for SD3
          look nothing like 2B × 2 bytes. Counting only the part
          that runs every step is the convention; it is worth
          knowing it is a convention.
        </Note>
      </Plate>

      <Plate
        label="The latent"
        title="16 channels: each 8×8 patch keeps 16 numbers, not 4"
        note="The autoencoder compresses each side by 8 and keeps 16 channels per latent position, where SD1/SDXL kept 4. At 1024×1024 that is a 128×128×16 latent: 262,144 numbers against 3.1M pixel values, a 12× reduction instead of 48×. The paper's ablation is that reconstruction quality — small text especially — is capped by this bottleneck no matter how good the denoiser is, and 16 channels raise the cap. The cost is a wider latent for the transformer to patch: 2×2 patches give 4,096 image tokens at 1024px."
      >
        <ControlBench label="Image size">
          <Slider label="Image side (px)" value={sidePow} min={9} max={11} step={1} onChange={setSidePow} format={() => `${side}`} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Latent shape', value: `${latent.latentSide}×${latent.latentSide}×16`, detail: `${latent.numbers.toLocaleString('en')} numbers` },
            { label: 'Compression vs pixels', value: `${(latent.pixelValues / latent.numbers).toFixed(0)}×`, detail: `4 channels would be ${(latent.pixelValues / latent4.numbers).toFixed(0)}×` },
            { label: 'Image tokens', value: latent.imageTokens.toLocaleString('en'), detail: '2×2 latent patches, one token each' },
            { label: 'Numbers per 8×8 patch', value: '16 of 192', detail: 'what survives of each patch; the rest is the decoder\u2019s prior' },
          ]}
        />
        <Note label="A ceiling, not a detail">
          Anything the autoencoder discards cannot be generated,
          because the denoiser never sees pixels. Raising channels
          from 4 to 16 spends latent width to raise that ceiling;
          the diffusion-vae lesson covers the workspace itself.
        </Note>
      </Plate>

      <Plate
        label="Text conditioning"
        title="Three encoders, two routes into the transformer"
        note="CLIP-L (768-d) and OpenCLIP bigG (1280-d) each contribute a token sequence and a pooled vector; T5-XXL contributes a 4096-d sequence up to 256 tokens. The sequences are concatenated into 333 text tokens that join the image tokens in joint attention. The pooled CLIP vectors are concatenated to 2048-d, added to the timestep embedding, and drive the AdaLN modulation of every block — global conditioning through the modulation route, detail through the token route. SD3 was trained with encoder dropout, so T5 can be omitted at inference: prompts get worse, especially long ones and lettering, but the model still runs."
      >
        <ControlBench label="T5 encoder">
          <Slider label="Use T5-XXL (1) or drop it (0)" value={useT5} min={0} max={1} step={1} onChange={setUseT5} format={() => (useT5 ? 'on' : 'off')} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Text tokens in sequence', value: `${forward.textTokens}`, detail: useT5 ? '77 CLIP + 256 T5' : '77 CLIP only' },
            { label: 'Pooled conditioning', value: '2048-d', detail: '768 + 1280, added to the timestep embedding' },
            { label: 'Denoiser MACs saved by dropping T5', value: `${(t5Saving * 100).toFixed(0)}%`, detail: 'the saving is 4.7B frozen parameters of memory, not compute' },
          ]}
        />
        <NoteRow>
          <Note label="Why three">
            The CLIPs were trained on image–caption pairs and carry
            visual grounding; T5 was trained on text alone and
            carries spelling, counting and long-prompt structure.
            The paper's ablation credits T5 with most of the
            typography gain. No single encoder had both.
          </Note>
          <Note label="Padding is not free">
            The 77 CLIP positions are mostly padding for a short
            prompt, and they still occupy sequence length in every
            block. Text is a small share of tokens at 1024px —
            333 of 4,429 — but a much larger share at 512px.
          </Note>
        </NoteRow>
      </Plate>

      <Plate
        label="Rectified flow"
        title="Straight paths in training, bent paths in sampling"
        note="SD3 trains with rectified flow: interpolate z_t = (1−t)·data + t·noise and teach the network the velocity, noise − data. Each training pair travels a straight line, but the network learns the marginal velocity — the average over every pair passing through a point — and marginal trajectories bend where modes compete. The toy below is exact: a three-component Gaussian mixture whose marginal velocity field is closed form, integrated with Euler steps from noise quantiles. One step lands near the mixture mean whatever the start, because at t=1 the field cannot yet tell which mode a point belongs to; error falls roughly as 1/steps."
      >
        <Formula lines={[
          'z_t = (1 − t) x_data + t ε ,   target velocity v = ε − x_data',
          'v_θ(z, t, prompt) ≈ E[ε − x_data | z_t = z]',
          'sample: z ← z − v_θ(z, t) / steps ,  t: 1 → 0',
        ]} />
        <ControlBench label="Euler steps in the exact toy">
          <Slider label="Steps" value={stepIndex} min={0} max={STEP_CHOICES.length - 1} step={1} onChange={setStepIndex} format={() => `${steps}`} />
        </ControlBench>
        {STEP_CHOICES.map((choice, i) => (
          <BarTrack
            key={choice}
            label={`${choice} step${choice > 1 ? 's' : ''}: endpoint Wasserstein-1 to the true mixture`}
            value={errors[i].toFixed(3)}
            width={Math.max(1.5, (errors[i] / errors[0]) * 100)}
            tone={choice === steps ? 'warning' : 'accent'}
          />
        ))}
        <Readouts
          items={[
            { label: `Toy error at ${steps} steps`, value: errors[stepIndex].toFixed(3), detail: 'Wasserstein-1, exact field, Euler integration only' },
            { label: 'Trajectory bend', value: bend.bend.toFixed(2), detail: 'max deviation from chord for one marginal path; conditional paths are straight' },
            { label: 'What the network must learn', value: 'the average', detail: 'velocity averaged over all pairs through each point, not one pair\u2019s arrow' },
          ]}
        />
      </Plate>

      <Plate
        label="Timestep sampling"
        title="Logit-normal: spend training where the prediction is hard"
        note="Uniform rectified flow was not the paper's winner — it ranked behind classic diffusion schedules. Sampling t from a logit-normal distribution, concentrated in the middle of the path where data and noise are both partly visible, ranked first overall and at 5 sampling steps. At the ends the task is trivial (nearly pure noise or nearly clean data); in the middle the model must decide what the picture is. A separate resolution shift then pushes the inference grid toward noise for large images, because a bigger latent needs more noise to hide its structure: with shift 3, the midpoint step sits at t = 0.75."
      >
        <Readouts
          items={[
            { label: 'Training mass in t ∈ [0.2, 0.8]', value: `${(middleMass * 100).toFixed(0)}%`, detail: 'logit-normal(0, 1); uniform would give 60%' },
            { label: 'Density at t = 0.5 vs 0.05', value: `${logitNormalPdf(0.5).toFixed(2)} vs ${logitNormalPdf(0.05).toFixed(2)}`, detail: 'the ends are deliberately starved' },
            { label: 'Shifted midpoint, α = 3', value: shiftedTimestep(0.5).toFixed(2), detail: 'scheduler grid pushed toward noise at high resolution' },
          ]}
        />
        <Note label="Two different knobs">
          Logit-normal sampling shapes training; the shift shapes
          the inference grid. Confusing them — or crediting
          rectified flow alone for the result — misses the paper's
          actual finding: the path and the timestep distribution
          were chosen together, by ablation.
        </Note>
      </Plate>

      <Plate
        label="Compute"
        title="Attention is a third of the cost at 1024px, two thirds at 2048px"
        note="MMDiT blocks keep separate weights per modality and join only for attention, so per-token linear work is 12d² while the attention core mixes the full joint sequence at 2N²d. At 1024px (4,429 tokens) the core is about a third of each block; doubling the image side quadruples image tokens and the core takes over. Sampling multiplies everything: 28 steps with classifier-free guidance is 56 forwards, while text encoding and VAE decoding happen once each. That asymmetry — one expensive loop, two cheap bookends — is the system's cost shape."
      >
        <Readouts
          items={[
            { label: `One forward at ${side}px`, value: tmacs(forward.total), detail: `${forward.tokens.toLocaleString('en')} tokens, ${SD3_MEDIUM.layers} blocks` },
            { label: 'Attention core share', value: `${(forward.coreShare * 100).toFixed(0)}%`, detail: 'of per-block MACs; linears take the rest' },
            { label: `One picture, ${steps} steps + guidance`, value: tmacs(sampling.total), detail: `${sampling.forwards} forwards; text encode and VAE decode once each` },
            { label: 'Doubling the side', value: `${(forwardMacs({ side: side * 2 }).total / forward.total).toFixed(1)}× MACs`, detail: 'image tokens quadruple, attention pairs grow faster' },
          ]}
        />
        <Note label="When it does not pay">
          At small sizes the fixed text sequence and per-token
          linears dominate, and the transformer's quadratic core
          is not the problem. At large sizes it is. Resolution
          scaling, not parameter count, is what makes SD3-class
          models expensive to run — which is why step count and
          guidance, the two multipliers on the loop, are the
          knobs every sampler optimisation attacks.
        </Note>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “SD3 is a 2B model that paints pictures from noise in
          straight lines.” The 2B counts only the denoiser, beside
          4.7B of frozen T5 and two CLIP towers. The straight lines
          are training interpolations between paired data and
          noise; the sampled trajectories follow the marginal
          field and bend, which is why one Euler step fails and 28
          work. And rectified flow only won with logit-normal
          timestep sampling — uniform flow ranked behind the
          diffusion schedules it replaced.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/joint-attention">Joint attention</a> ·{' '}
          <a className="font-bold underline" href="/animation/diffusion-vae">VAE for diffusion</a> ·{' '}
          <a className="font-bold underline" href="/animation/flow-matching">Flow matching</a> ·{' '}
          <a className="font-bold underline" href="/animation/diffusion-sampling">Diffusion sampling</a> ·{' '}
          <a className="font-bold underline" href="/animation/classifier-free-guidance">Classifier-free guidance</a> ·{' '}
          <a className="font-bold underline" href="/animation/unet-vs-dit">U-Net vs DiT</a> ·{' '}
          <a className="font-bold underline" href="/animation/clip-encoder">CLIP dual encoder</a> ·{' '}
          <a className="font-bold underline" href="/animation/t5-encoder">T5 text-to-text</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="sd3-overview" title="SD3 check" />
    </div>
  );
}
