import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  TOY, buildMaeLab, encoderCompute, maskSet, predictImage, reconstructionLoss,
} from './maeModel.js';

const fmt = (v, d = 3) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));

// Diverging scale for patch values, clamped at +/-2.5 for display only;
// every readout uses the unclamped numbers.
function patchColour(value) {
  const t = Math.max(-1, Math.min(1, value / 2.5));
  const mix = (from, to) => Math.round(from + (to - from) * Math.abs(t));
  return t >= 0
    ? `rgb(${mix(248, 217)},${mix(250, 119)},${mix(252, 6)})`
    : `rgb(${mix(248, 37)},${mix(250, 99)},${mix(252, 235)})`;
}

export default function MaskedAutoencoding() {
  const [ratio, setRatio] = useState(0.75);
  const [attentionFraction, setAttentionFraction] = useState(0.5);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildMaeLab, []);

  const heroMasked = useMemo(() => maskSet(lab.hero.permutation, ratio), [lab, ratio]);
  const heroPredicted = useMemo(
    () => predictImage(lab.hero.x, heroMasked),
    [lab, heroMasked],
  );
  const heroTextureLoss = reconstructionLoss(heroPredicted.texturePrediction, lab.hero.x, heroMasked);
  const heroShapeLoss = reconstructionLoss(heroPredicted.shapePrediction, lab.hero.x, heroMasked);
  const nearest = lab.sweep.reduce((best, row) => (
    Math.abs(row.ratio - ratio) < Math.abs(best.ratio - ratio) ? row : best
  ), lab.sweep[0]);
  const compute = encoderCompute(196, ratio, attentionFraction);
  const at = (r) => lab.sweep.find((row) => row.ratio === r);
  const dino = Object.fromEntries(lab.dino.regimes.map((r) => [r.id, r]));

  const grid = (values, title, maskedStyle) => (
    <g>
      <text x="0" y="-8" fontSize="12" fill="#334155">{title}</text>
      {values.map((value, i) => {
        const masked = heroMasked.has(i);
        return (
          <rect
            key={i}
            x={(i % TOY.grid) * 26}
            y={Math.floor(i / TOY.grid) * 26}
            width="24" height="24"
            fill={masked && maskedStyle === 'hidden' ? '#1e293b' : patchColour(value)}
            stroke={masked ? '#0f172a' : 'none'}
            strokeWidth={masked ? 1.4 : 0}
          />
        );
      })}
    </g>
  );
  const reconstruction = lab.hero.x.map((value, i) => (
    heroMasked.has(i) ? heroPredicted.shapePrediction[i] : value
  ));

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Masked autoencoding and self-distillation"
        title="Hide 75% of the patches and copying stops working"
        note={`Exact seeded toy, honestly disclosed: ${TOY.images.toLocaleString()} planted ${TOY.grid}x${TOY.grid} patch images, x = c*a*p + block texture + noise, with class c in {-1,+1}, shape amplitude a = ${TOY.shapeAmplitude} on a fixed +/-1 pattern p, per-2x2-block texture levels (sd ${TOY.sigmaBlock}) shared by neighbours, and per-patch noise (sd ${TOY.sigmaNoise}). No trained ViT is involved. Two candidate features reconstruct the masked patches from the visible ones only: a texture feature (posterior block levels, shape discarded) that copies local texture and carries no class signal, and a shape feature (shrunk mean of p*x over visible patches) that recovers the global shape and none of the texture. Whichever gives the lower masked-patch MSE is what the reconstruction loss rewards at that masking ratio -- a disclosed stand-in for representation-learning pressure in a real encoder, whose capacity is far larger. Masks are nested and paired across ratios (same images, same permutation, more hidden), probes are ridge linear probes trained on half the images and scored on the other half, and neither predictor reads the class, the texture levels or any masked value; evaluation does. DINO below is exact softmax arithmetic on planted logits, not training. Neighbours: BERT (masking in language, where 15% suffices), contrastive learning (negatives instead of reconstruction), CLIP and multimodal LLMs (the vision encoder this pretrains).`}
      >
        <Steps items={[
          { title: 'Masked autoencoding: reconstruct what you hid, encode only what you kept', body: 'MAE splits an image into patches, hides most of them -- 75% in the original recipe -- and trains an encoder on the visible patches only, with a lightweight decoder that receives the encoded visible tokens plus learned mask tokens and must reconstruct the hidden pixels. The loss is computed on masked patches only. Two asymmetries do the work: the encoder never sees mask tokens, so it is cheap and its tokens must carry real content; the decoder is thrown away after pretraining, so reconstruction detail does not have to live in the representation. BERT masks 15% of tokens because language is information-dense per token; images are redundant, so a vision model can copy neighbouring patches unless most of them are gone. The masking ratio is therefore not a detail -- it decides whether the task is interpolation or understanding.', pass: true },
          { title: 'Low masking rewards copying; the probe stays at chance', body: `On the planted toy, at 15% masking the texture feature reconstructs masked patches at MSE ${fmt(at(0.15).textureMse)} against the shape feature's ${fmt(at(0.15).shapeMse)}: neighbours share a texture level, so copying them is simply the better reconstruction strategy, and the loss rewards exactly that. A linear probe on the rewarded texture feature scores ${fmt(at(0.15).chosenProbe)}, chance -- while a probe on the shape feature would score ${fmt(at(0.15).shapeProbe)}. The class information was in the visible patches all along; the objective never asked for it. That is the trivial-solution failure MAE's high masking ratio exists to prevent, and it is invisible if you only watch reconstruction loss, which is lowest precisely where the representation is useless.`, pass: true },
          { title: 'At 75% the shape feature wins, and past 90% evidence runs out', body: `As masking rises the texture feature starves -- whole 2x2 blocks go dark -- and at 75% the shape feature wins, MSE ${fmt(at(0.75).shapeMse)} against ${fmt(at(0.75).textureMse)}, with the probe jumping to ${fmt(at(0.75).chosenProbe)}. Reconstruction itself keeps getting harder: the winning MSE rises from ${fmt(at(0.15).chosenMse)} at 15% masking to ${fmt(at(0.95).chosenMse)} at 95%. But the probe peaks in the middle and falls to ${fmt(at(0.95).chosenProbe)} at 95%, where only 3 visible patches remain to estimate the shape from. The useful masking ratio sits between trivial copying and starvation, and where it sits depends on the redundancy of the data -- 75% for natural images in MAE, 15% for BERT's tokens, and about 75% in this toy by construction of its texture scale, not by universal law.`, pass: true },
          { title: 'Visible-only encoding is also a compute saving', body: 'Because the encoder runs only on visible patches, masking is a speed mechanism as well as a task design. A 224x224 image at patch 16 gives 196 tokens; at 75% masking the encoder sees 49. Attention pairs fall from 38,416 to 2,401, a factor of 16, and per-token work falls by a factor of 4. If attention is half the encoder cost, total encoder compute is 0.156 of the full-token cost, a 6.4x saving -- before counting the decoder, which runs on all tokens but is deliberately lightweight and discarded afterwards. This is why MAE can pretrain large ViTs on modest budgets, and why the same trick does not transfer to BERT-style encoders that must encode mask tokens in place.', pass: true },
          { title: 'DINO: no negatives, no reconstruction -- centering against sharpening', body: `DINO trains a student to match a teacher's distribution over prototypes for different crops of one image; the teacher is an exponential moving average of the student and receives no gradient. Two forces keep the distribution from collapsing. Sharpening (low teacher temperature) prevents the uniform collapse, where every image maps to the same flat distribution. Centering (subtracting a running mean of teacher logits) prevents the opposite collapse, where one prototype wins for every image. On planted logits with one dominant prototype, sharpening alone gives that prototype ${fmt(dino['sharpen-only'].maxUsage, 2)} of the total mass and argmax accuracy ${fmt(dino['sharpen-only'].argmaxAccuracy, 2)}; centering alone balances usage at ${fmt(dino['center-only'].maxUsage, 3)} but leaves entropy ${fmt(dino['center-only'].entropy, 2)} of a maximum ${fmt(dino['center-only'].maxEntropy, 2)} nats, targets too soft to teach much; together, usage is balanced, entropy is ${fmt(dino.both.entropy, 3)} and accuracy is ${fmt(dino.both.argmaxAccuracy, 2)}. Neither force alone is a stabiliser; each one cancels the other's failure mode.`, pass: true },
          { title: 'JEPA: predict the representation, not the pixels', body: `JEPA keeps the masking idea and changes the target: predict the latent representation of the hidden region, produced by a target encoder, instead of its pixels. The toy shows why that matters. Even with the shape known exactly, pixel reconstruction cannot beat MSE ${fmt(lab.pixelFloor, 2)} here, because texture level plus noise variance sits in every target patch and no predictor can remove it -- the loss spends capacity chasing unpredictable detail. The latent target c*a has variance ${fmt(lab.latentVariance, 2)} and the shape estimate predicts it at MSE ${fmt(at(0.75).latentMse)} at 75% masking, with no texture floor at all. The price is collapse risk: if the target encoder were trained by the same loss with no stop-gradient or EMA, a constant representation would score zero loss. MAE's pixel target cannot collapse that way, which is the real trade between the two families.`, pass: true },
        ]}
        />
        <svg viewBox="0 0 720 270" className="w-full" role="img"
          aria-label={`Planted patch image at ${Math.round(ratio * 100)} percent masking: original, visible patches only, and shape reconstruction of masked patches. Texture loss ${fmt(heroTextureLoss)}, shape loss ${fmt(heroShapeLoss)}`}>
          <text x="10" y="20" fontSize="12.5" fill="#334155">
            {`One planted image (class +1): orange positive, blue negative, dark outline = masked (${heroMasked.size} of 64)`}
          </text>
          <g transform="translate(10,44)">{grid(lab.hero.x, 'Original (evaluation only)', 'shown')}</g>
          <g transform="translate(250,44)">{grid(lab.hero.x, 'What the encoder sees', 'hidden')}</g>
          <g transform="translate(490,44)">{grid(reconstruction, 'Shape reconstruction of masked', 'shown')}</g>
          <text x="10" y="262" fontSize="12.5" fill="#334155">
            {`This image: texture MSE ${fmt(heroTextureLoss)} vs shape MSE ${fmt(heroShapeLoss)} on masked patches; shape estimate m = ${fmt(heroPredicted.shapeEstimate)} (true c*a = ${TOY.shapeAmplitude})`}
          </text>
        </svg>

        <ControlBench label="Masking bench">
          <Slider label="Masking ratio" value={ratio} min={0.05} max={0.95} step={0.05}
            onChange={setRatio} format={(v) => v.toFixed(2)}
            help="0.15 rewards copying texture; 0.75 rewards shape; 0.95 starves both." />
          <Slider label="Attention share of encoder cost" value={attentionFraction} min={0} max={1} step={0.05}
            onChange={setAttentionFraction} format={(v) => v.toFixed(2)}
            help="Stated assumption for the compute saving, not a measured constant." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: 'Masking sweep: reconstruction MSE and rewarded feature (paired, nested masks)',
            value: lab.sweep.map((row) => `${Math.round(row.ratio * 100)}%: texture ${fmt(row.textureMse, 2)} / shape ${fmt(row.shapeMse, 2)} -> ${row.chosen}`).join(' · '),
            detail: `Bench ratio ${ratio.toFixed(2)} is nearest the ${Math.round(nearest.ratio * 100)}% row: ${nearest.visible} visible patches, winner ${nearest.chosen} at MSE ${fmt(nearest.chosenMse)}. The crossover sits between 65% (texture ${fmt(at(0.65).textureMse)} vs shape ${fmt(at(0.65).shapeMse)}) and 75% (texture ${fmt(at(0.75).textureMse)} vs shape ${fmt(at(0.75).shapeMse)}). Winning MSE rises monotonically with masking -- harder reconstruction, better representation, up to the starvation point. Judging a masking ratio by reconstruction loss alone picks the trivial end.`,
          },
          {
            label: 'Downstream linear probe on the rewarded feature',
            value: lab.sweep.map((row) => `${Math.round(row.ratio * 100)}%: ${fmt(row.chosenProbe)}`).join(' · '),
            detail: `The probe is a ridge regression trained on half the planted images and scored on the other half, reading only the feature the loss rewarded. It sits at chance while texture wins (${fmt(at(0.15).chosenProbe)} at 15%, ${fmt(at(0.5).chosenProbe)} at 50%), jumps to ${fmt(at(0.75).chosenProbe)} when shape wins, then decays to ${fmt(at(0.95).chosenProbe)} at 95% masking as the shape estimate runs out of visible evidence. The shape feature's own probe is ${fmt(at(0.15).shapeProbe)} even at 15% masking: information present, objective uninterested. In a real MAE the probe is usually fine-tuning or attentive pooling over tokens, but the pressure argument is the same.`,
          },
          {
            label: 'Visible-only encoder compute (196 tokens, patch-16 ViT scale)',
            value: `at masking ${ratio.toFixed(2)}: ${compute.visible} visible tokens, attention pairs ${compute.attentionPairs.toLocaleString()} of ${compute.fullAttentionPairs.toLocaleString()} (${fmt(compute.attentionRatio, 3)}), per-token work ${fmt(compute.tokenRatio, 3)}, total encoder ratio ${fmt(compute.totalRatio, 3)} at attention share ${attentionFraction.toFixed(2)}, speedup ${fmt(compute.speedup, 1)}x`,
            detail: 'Attention cost scales with the square of the visible count, MLP and projection cost linearly, so the saving depends on the mix -- drag the attention share from 0 to 1 at 75% masking and the speedup runs from 4x to 16x. The decoder still processes all 196 positions (encoded visible plus mask tokens) but is small and discarded after pretraining; counting it honestly shrinks, but does not erase, the saving. At masking 1.0 there are no visible tokens and the speedup is undefined, not infinite.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'DINO collapse regimes on planted logits (exact softmax arithmetic)',
            value: lab.dino.regimes.map((r) => `${r.label}: entropy ${fmt(r.entropy, 2)}/${fmt(r.maxEntropy, 2)}, max usage ${fmt(r.maxUsage, 3)}, argmax acc ${fmt(r.argmaxAccuracy, 2)}`).join(' · '),
            detail: `Planted batch: ${8} prototypes, signal 2 on the true prototype, a shared +2 bias on prototype 0, seeded noise. Sharpening alone amplifies the bias: prototype 0 takes ${fmt(dino['sharpen-only'].maxUsage, 2)} of teacher mass. Centering subtracts the batch-mean logits (prototype 0 mean ${fmt(lab.dino.batchMean[0], 2)} against about 0.26 for the rest), removing the shared bias exactly, but at temperature 1 targets stay soft. Both together: balanced usage, near-zero entropy, correct argmax. The uniform limit (temperature 100) has entropy ${fmt(dino.uniform.entropy, 2)}, essentially log 8, and mean max probability ${fmt(dino.uniform.meanMaxProb, 3)} -- argmax accuracy still reads ${fmt(dino.uniform.argmaxAccuracy, 2)} because tiny logit differences survive, which is why collapse is diagnosed from entropy and usage, not argmax. This is distribution arithmetic on planted logits, not a training run.`,
          },
          {
            label: 'JEPA latent target vs MAE pixel target on the same toy',
            value: `pixel floor ${fmt(lab.pixelFloor, 2)} (texture var 1.00 + noise var 0.64); latent target variance ${fmt(lab.latentVariance, 2)}; latent prediction MSE by masking: ${lab.sweep.map((row) => `${Math.round(row.ratio * 100)}%: ${fmt(row.latentMse)}`).join(' · ')}`,
            detail: 'A pixel target contains detail that is unpredictable in principle, so part of the MAE loss is an irreducible floor that still generates gradients toward texture modelling. A latent target can discard that detail by construction -- the target encoder decides what is worth predicting -- which is JEPA\'s argument. The corresponding risk is representational collapse: a constant latent makes prediction loss zero, so JEPA-family methods need stop-gradient, EMA target encoders or variance regularisation, none of which pixel reconstruction needs. Choose the target by what you want the representation to ignore.',
          },
          {
            label: 'Choosing a masking ratio and an objective, in order',
            value: `toy crossover between 65% and 75%; probe peak ${fmt(at(0.75).chosenProbe)} at 75% with ${at(0.75).visible} of 64 visible; encoder speedup ${fmt(lab.compute196.speedup, 1)}x at 75% on 196 tokens under the stated half-attention assumption`,
            detail: 'Ask first how redundant the data is: the more neighbours predict each other, the higher the masking ratio must be before copying fails. Then check the probe, not the reconstruction loss, across the sweep -- the two move in opposite directions at the trivial end. Then decide what the target should ignore: pixels (MAE, no collapse risk, texture floor), prototypes (DINO, centering plus sharpening), latent states (JEPA, stop-gradient discipline), or other views with negatives (contrastive learning). BERT\'s 15% and MAE\'s 75% are the same dial set by different redundancy, not different philosophies.',
          },
        ]}
        />
        <Formula lines={[
          'MAE: mask ratio r, encoder sees (1-r)N visible tokens only, decoder gets encoded visible + mask tokens, loss = mean squared error on masked patches only',
          'Toy image: x_i = c*a*p_i + b_block(i) + eps_i; texture feature = posterior block levels, shape feature m = mean over visible of p_i x_i, shrunk by a^2/(a^2 + Var(m|visible))',
          'Encoder compute: attention pairs scale as ((1-r)N)^2, per-token work as (1-r)N; at r = 0.75, N = 196: 49 visible, pairs 2,401/38,416 = 1/16',
          'DINO teacher: p = softmax((z_teacher - center)/tau_teacher), center = EMA of batch-mean teacher logits, teacher = EMA of student, no gradient through teacher',
          'Collapse diagnostics: entropy near log K = uniform collapse; one prototype usage near 1 = dominant-prototype collapse; argmax accuracy can hide both',
          'JEPA: loss = ||predictor(context) - stopgrad(target_encoder(hidden region))||^2; constant latent gives zero loss without stop-gradient/EMA discipline',
        ]}
        />
        <Note tone="accent" label="Check" title="A team pretrains a vision encoder with 15% patch masking, copying the BERT recipe. Reconstruction loss looks excellent, but a linear probe on frozen features is at chance for their shape-based label, while fine-tuning the whole network works fine. What is happening, and what two changes follow?">
          <p>{showAnswer
            ? `The objective is being solved by copying. At low masking, neighbouring visible patches predict the masked ones through local texture, so reconstruction loss is low precisely because the encoder never needs global shape -- on the toy, texture wins at 15% masking (MSE ${fmt(at(0.15).textureMse)} vs shape ${fmt(at(0.15).shapeMse)}) and the probe on the rewarded feature is ${fmt(at(0.15).chosenProbe)}, chance, even though the shape information is present in the visible patches. Fine-tuning works because it can rewire the encoder for the label; the frozen representation was never asked to carry it. Change one: raise the masking ratio until copying fails -- 75% in MAE and in this toy, where the probe jumps to ${fmt(at(0.75).chosenProbe)} -- and verify with a probe sweep, not reconstruction loss, stopping before starvation (95% masking drops the toy probe to ${fmt(at(0.95).chosenProbe)}). Change two: if the label depends on what pixels make unpredictable, change the target -- latent prediction (JEPA) or prototype self-distillation (DINO) -- rather than only the ratio. BERT's 15% is calibrated to token redundancy in language, not a universal constant.`
            : 'Ask what strategy minimises reconstruction loss when most neighbours are visible, and what that strategy does not need to represent.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../bert">BERT</a>{' '}
          (the same masking idea at 15%, where token redundancy is far lower),{' '}
          <a href="../contrastive-learning">contrastive learning</a>{' '}
          (negatives and uniformity instead of reconstruction or self-distillation), and{' '}
          <a href="../clip-encoder">CLIP dual encoder</a>{' '}
          plus <a href="../multimodal-llm">multimodal LLM</a>{' '}
          (where a pretrained vision encoder like this one gets used).
        </p>
      </Plate>
    </div>
  );
}
