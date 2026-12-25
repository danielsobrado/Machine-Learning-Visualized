import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  calibration,
  compositionality,
  evaluateClip,
  falseNegativeStats,
  initialProjections,
  makeWorld,
  trainClip,
  zeroShotAccuracy,
} from './clipModel';

const pct = (x, digits = 1) => `${(x * 100).toFixed(digits)}%`;

export default function ClipEncoderAnimation() {
  const world = useMemo(() => makeWorld(), []);
  const [batch, setBatch] = useState(64);
  const [scale, setScale] = useState(7);
  const [duplicates, setDuplicates] = useState(25);
  const [templates, setTemplates] = useState(16);

  const trained = useMemo(
    () => trainClip({ world, batch, scale }),
    [world, batch, scale],
  );
  const metrics = useMemo(
    () => evaluateClip(world, trained.projections),
    [world, trained],
  );
  const initial = useMemo(
    () => evaluateClip(world, initialProjections()),
    [world],
  );
  const centred = useMemo(
    () => evaluateClip(world, trained.projections, { centreModalities: true }),
    [world, trained],
  );

  const batchSweep = useMemo(() => [8, 32, 64, 128, 256].map((size) => {
    const run = trainClip({ world, batch: size, scale: 7 });
    return { size, ...evaluateClip(world, run.projections) };
  }), [world]);

  const scaleSweep = useMemo(() => [1, 3, 7, 14, 30].map((value) => {
    const run = trainClip({ world, scale: value });
    return { value, ...evaluateClip(world, run.projections) };
  }), [world]);

  const duplicateSweep = useMemo(() => [0, 0.25, 0.5].map((rate) => {
    const run = trainClip({ world, duplicateRate: rate });
    const masked = trainClip({ world, duplicateRate: rate, maskFalseNegatives: true });
    return {
      rate,
      plain: evaluateClip(world, run.projections),
      masked: evaluateClip(world, masked.projections),
    };
  }), [world]);

  const duplicateRun = duplicateSweep.reduce(
    (best, row) => (Math.abs(row.rate - duplicates / 100) < Math.abs(best.rate - duplicates / 100)
      ? row : best),
    duplicateSweep[0],
  );
  const falseNegatives = falseNegativeStats(32768, 0.01);
  const calibrationRows = useMemo(() => [1, 7, 14, 100].map((value) => ({
    value,
    ...calibration(world, trained.projections, { scale: value }),
  })), [world, trained]);
  const composition = useMemo(() => compositionality(), []);
  const selectedTemplates = useMemo(
    () => zeroShotAccuracy(world, trained.projections, templates),
    [world, trained, templates],
  );

  return (
    <div className="space-y-6">
      <Plate
        label="Dual encoder"
        title="Two encoders, one sphere, and a batch full of wrong answers"
        note="CLIP (Radford et al., 2021) trains an image encoder and a text encoder so that matched pairs land close on a unit sphere and every other pairing in the batch lands far. There is no fusion and no cross-attention: the two towers never see each other, which is why either side can be precomputed and searched independently. The plate above trains the same objective live on a seeded synthetic toy — planted image/caption features, two trained linear projections into 8 dimensions, exact symmetric InfoNCE gradients. It is a stand-in for trained encoders; the loss, retrieval and prompt maths below are computed, not asserted."
      >
        <Formula lines={[
          'logits = exp(logit_scale) · Î T̂ᵀ        (rows: image→caption, columns: caption→image)',
          'loss = ½ [ CE(rows, diagonal) + CE(columns, diagonal) ]',
          'chance loss = ln(batch) — every off-diagonal pair is a negative',
        ]} />
        <ControlBench label="Training">
          <Slider label="Batch size" value={batch} min={8} max={256} step={8} onChange={setBatch} />
          <Slider label="Logit scale (1/temperature)" value={scale} min={1} max={30} step={1} onChange={setScale} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Loss, first → last batch', value: `${trained.firstLoss.toFixed(2)} → ${trained.lastLoss.toFixed(2)}`, detail: `chance is ln(${batch}) = ${Math.log(batch).toFixed(2)}` },
            { label: 'Exact caption found, image→text R@1', value: pct(metrics.imageToText), detail: `untrained projections: ${pct(initial.imageToText)}` },
            { label: 'Exact image found, text→image R@1', value: pct(metrics.textToImage), detail: 'the loss is symmetric, so both directions train' },
            { label: 'Matched-pair cosine', value: metrics.matchedCosine.toFixed(3), detail: `untrained: ${initial.matchedCosine.toFixed(3)}` },
          ]}
        />
        <Note label="Why the diagonal is the whole supervision">
          Nobody labels what is in the picture. The only signal is which
          caption arrived with which image, so everything the model
          knows about objects, styles and relations is whatever helps
          pick the diagonal out of the batch. Concepts that never help
          discriminate a caption from its batch-mates are never learned.
        </Note>
      </Plate>

      <Plate
        label="Batch negatives"
        title="The batch is the dataset of wrong answers"
        note="A batch of N pairs supplies N(N−1) negatives for free, which is why CLIP trained with batches of 32,768. But negatives are only assumed wrong. A class with 1% prevalence contributes about 328 other valid matches to a 32,768 batch, and the objective pushes every one of them away. In the toy, holding pairs-seen fixed, larger batches mean fewer optimiser steps, so exact retrieval eventually falls — real training buys both large batches and many steps, at parallel-compute prices. The duplicate-caption sweep makes the false-negative cost visible: as valid near-duplicate captions are treated as negatives, exact-pair retrieval collapses while class-level zero-shot accuracy rises, because the model is forced to learn the class, not the instance."
      >
        <Readouts
          items={[
            { label: 'Negatives per batch of 32,768', value: (32768 * 32767).toLocaleString(), detail: 'ordered wrong pairs, both directions' },
            { label: 'Expected false negatives (1% class)', value: falseNegatives.expected.toFixed(0), detail: `at least one: ${pct(falseNegatives.atLeastOne, 4)}` },
            { label: 'Chance loss at 32,768', value: falseNegatives.chanceLoss.toFixed(2), detail: 'ln(32768); a bigger batch is a harder exam' },
          ]}
        />
        {batchSweep.map((row) => (
          <BarTrack
            key={row.size}
            label={`batch ${row.size}: exact R@1 (same pairs seen)`}
            value={pct(row.imageToText)}
            width={row.imageToText * 100}
            tone={row.size === batch ? 'warning' : 'accent'}
          />
        ))}
        <ControlBench label="False negatives">
          <Slider label="Duplicate captions in batch (%)" value={duplicates} min={0} max={50} step={25} onChange={setDuplicates} />
        </ControlBench>
        <Readouts
          items={[
            { label: `Exact R@1 at ${duplicates}% duplicates`, value: pct(duplicateRun.plain.imageToText), detail: `masking them as positives: ${pct(duplicateRun.masked.imageToText)}` },
            { label: 'Zero-shot class accuracy (16 prompts)', value: pct(duplicateRun.plain.zeroShot[16]), detail: 'duplicates teach the class while erasing the instance' },
            { label: 'Matched cosine', value: duplicateRun.plain.matchedCosine.toFixed(3), detail: 'alignment can stay high while exact retrieval dies' },
          ]}
        />
      </Plate>

      <Plate
        label="Logit scale"
        title="Temperature decides which negatives matter"
        note="Cosines live in a narrow band, so CLIP multiplies them by a learned logit scale (initialised near 14.3, capped at 100) before the softmax. The scale sets how concentrated the gradient is: too small and every negative counts equally, including easy ones; too large and the softmax saturates onto the single hardest negative — often a false one — and exact retrieval in the toy collapses while class prompts survive. The optimum here is toy- and optimiser-specific; the mechanism is not. The same scale later decides how confident zero-shot softmax looks, without changing a single ranking."
      >
        {scaleSweep.map((row) => (
          <BarTrack
            key={row.value}
            label={`logit scale ${row.value}: exact R@1`}
            value={pct(row.imageToText)}
            width={row.imageToText * 100}
            tone={row.value === scale ? 'warning' : 'accent'}
          />
        ))}
        <Readouts
          items={calibrationRows.map((row) => ({
            label: `Zero-shot softmax at scale ${row.value}`,
            value: `${pct(row.meanConfidence)} confident`,
            detail: `accuracy ${pct(row.accuracy)} either way; calibration error ${row.ece.toFixed(3)}`,
          }))}
        />
        <Note label="A cosine is not a probability">
          Softmax over prompt cosines inherits its confidence from the
          scale and from the candidate set. Add an irrelevant class and
          every probability moves though no cosine changed. Report the
          ranking and the margin; treat the softmax as a dial, not a
          belief.
        </Note>
      </Plate>

      <Plate
        label="Zero-shot prompts"
        title="Classification becomes retrieval against sentences"
        note="With no classifier head, a class is whatever its prompt embedding says it is: 'a photo of a dog' competes against 'a photo of a cat' by cosine. One template is a noisy probe of the class, so CLIP's zero-shot recipe averages embeddings over many templates — the paper used 80. In the toy each template shifts the class vector before encoding, and averaging cancels that shift: accuracy climbs steeply to about 16 templates and then flattens, exactly the diminishing-returns shape that makes prompt ensembling cheap insurance rather than a cure."
      >
        <ControlBench label="Prompt ensemble">
          <Slider label="Templates averaged" value={templates} min={1} max={80} step={1} onChange={setTemplates} />
        </ControlBench>
        <Readouts
          items={[1, 4, 16, 80].map((count) => ({
            label: `${count} template${count === 1 ? '' : 's'}`,
            value: pct(metrics.zeroShot[count]),
            detail: count === 1 ? 'one phrasing carries the whole class' : 'template noise averages out',
          }))}
        />
        <Readouts items={[{ label: `Accuracy at ${templates} templates`, value: pct(selectedTemplates), detail: 'computed live from the trained projections' }]} />
        <BarTrack label="1 template" value={pct(metrics.zeroShot[1])} width={metrics.zeroShot[1] * 100} />
        <BarTrack label="16 templates" value={pct(metrics.zeroShot[16])} width={metrics.zeroShot[16] * 100} tone="accent" />
        <BarTrack label="80 templates" value={pct(metrics.zeroShot[80])} width={metrics.zeroShot[80] * 100} tone="warning" />
      </Plate>

      <Plate
        label="Modality gap"
        title="Images and captions occupy different cones"
        note="Even after training, the mean image embedding and mean caption embedding do not coincide: each modality keeps its own offset, the modality gap. In the toy the gap shrinks from over 1.1 untrained to about 0.1, and subtracting each modality's mean before comparing buys a little retrieval and prompt accuracy. The gap is not itself failure — rankings within a query are mostly unaffected — but it is why raw cross-modal cosines sit in a narrow, shifted band and why thresholds tuned on one modality pair do not transfer to another."
      >
        <Readouts
          items={[
            { label: 'Modality gap, untrained → trained', value: `${initial.modalityGap.toFixed(2)} → ${metrics.modalityGap.toFixed(2)}`, detail: 'distance between modality means on the sphere' },
            { label: 'R@1 after centring each modality', value: `${pct(metrics.imageToText)} → ${pct(centred.imageToText)}`, detail: 'means estimated on the test set here; use a held-out sample in practice' },
            { label: 'Zero-shot (16 prompts) after centring', value: `${pct(metrics.zeroShot[16])} → ${pct(centred.zeroShot[16])}`, detail: 'small, real, and free' },
          ]}
        />
      </Plate>

      <Plate
        label="Compositionality"
        title="A bag of concepts cannot tell who bites whom"
        note="Contrastive training rarely needs word order: batch-mate captions almost never differ only by swapping subject and object, so recognising the concepts present is enough to win. If a caption embedding behaves like a sum of concept vectors, 'dog bites man' and 'man bites dog' are literally the same vector. The toy computes that tie exactly; real CLIP is not a pure sum, but it is close enough that relation, counting and negation probes fail in the same direction."
      >
        <Readouts
          items={[
            { label: 'Score: “dog bites man”', value: composition.dogBitesMan.toFixed(4), detail: 'additive concept embedding' },
            { label: 'Score: “man bites dog”', value: composition.manBitesDog.toFixed(4), detail: 'identical sum, identical score' },
          ]}
        />
        <NoteRow>
          <Note label="Counting and position">
            “Three dogs” against “two dogs”, or left against right,
            differ in ways the diagonal objective seldom rewards
            noticing. Hard-negative mining — captions edited to differ
            only in the relation — is the standard patch.
          </Note>
          <Note label="What the text tower is for">
            Image generators borrow the text encoder as a conditioner:
            per-token vectors, not just the pooled embedding, steer
            cross-attention. That reuse was never the training
            objective, which only ever scored the pooled pair.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “CLIP says 99% dog, so it is sure.” The 99% is a softmax over
          whichever prompts you offered, at a logit scale chosen for
          training. In the toy the same embeddings, same accuracy, read
          as 16% confident at scale 1 and 99% at scale 100. The cosine
          ranking is the measurement; the percentage is presentation.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="/animation/cosine-similarity">Cosine similarity</a> ·{' '}
          <a className="font-bold underline" href="/animation/multimodal-llm">Multimodal LLM</a> ·{' '}
          <a className="font-bold underline" href="/animation/omni-multimodal-architectures">Omni multimodal</a> ·{' '}
          <a className="font-bold underline" href="/animation/t5-encoder">T5</a> ·{' '}
          <a className="font-bold underline" href="/animation/embeddings">Embeddings</a> ·{' '}
          <a className="font-bold underline" href="/animation/rag-vector-indexing">Vector indexing</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="clip-encoder" title="CLIP check" />
    </div>
  );
}
