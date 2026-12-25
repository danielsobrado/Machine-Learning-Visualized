import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  accounting, bindingTask, deltaForMass, paddingMass, randomProbe, textMass,
} from './jointModel';

const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const tmacs = (x) => `${(x / 1e12).toFixed(2)} TMACs`;

export default function JointAttentionAnimation() {
  const [imageTokens, setImageTokens] = useState(4096);
  const [textTokens, setTextTokens] = useState(333);
  const [delta, setDelta] = useState(0);
  const [noise, setNoise] = useState(0.35);
  const acct = useMemo(() => accounting({ imageTokens, textTokens }), [imageTokens, textTokens]);
  const probe = useMemo(() => randomProbe({}), []);
  const binding = useMemo(() => bindingTask({ noise }), [noise]);
  const mass = textMass({ imageTokens, textTokens, delta });
  const needed = deltaForMass({ imageTokens, textTokens });
  const pad = paddingMass({ imageTokens, textTokens: 77, padTokens: 256, delta });

  return (
    <div className="space-y-6">
      <Plate
        label="Two streams, one softmax"
        title="Separate weights, shared attention, both sides move"
        note="MMDiT (SD3) keeps image and text as separate streams: each has its own QKV projections, MLP and adaLN modulation, because the two kinds of vectors mean different things. The streams meet in exactly one place — queries, keys and values are concatenated and a single softmax runs over the joint sequence. Then the rows split again and each stream continues through its own MLP. Cross-attention, the older design, lets image queries read text keys while text rows never change."
      >
        <Formula lines={[
          'Q = [Q_text ; Q_image],  K = [K_text ; K_image],  V = [V_text ; V_image]   (separate projections per stream)',
          'attention = softmax(Q K^T / sqrt(d_head)) V   over all text + image tokens at once',
          'split rows back: text rows -> text MLP, image rows -> image MLP; modulation (scale, shift, gate) is per stream',
        ]} />
        <NoteRow>
          <Note label="What is separate" title="Projections, MLP, modulation">
            <p>Each stream translates its own tokens into queries, keys and values, and is modulated by the pooled text and timestep through its own adaLN linear.</p>
          </Note>
          <Note label="What is shared" title="One softmax denominator">
            <p>Text and image keys compete for the same unit of attention mass in every row. That competition is the mechanism — and the dilution problem below.</p>
          </Note>
          <Note label="What changes" title="Text tokens are rewritten">
            <p>Every layer, text rows absorb image information. The prompt representation at layer 24 is not the encoder output; it has been looking at the emerging picture.</p>
          </Note>
        </NoteRow>
      </Plate>

      <Plate
        label="Where the mass goes"
        title="Token counts set the starting odds"
        note="Exact block shares of the joint score matrix at the chosen token counts, plus a seeded untrained probe (12 text, 96 image tokens, separate random QKV weights) showing where softmax mass actually lands before training teaches the logits anything. Untrained, mass roughly follows token share: the numerous stream wins by headcount."
      >
        <ControlBench label="Token counts">
          <Slider label="Image tokens" value={imageTokens} min={256} max={16384} step={256} onChange={setImageTokens} format={(v) => v.toLocaleString()} help="4096 = SD3 at 1024px" />
          <Slider label="Text tokens" value={textTokens} min={16} max={1024} step={1} onChange={setTextTokens} format={(v) => v.toLocaleString()} help="333 = 77 CLIP + 256 T5" />
        </ControlBench>
        <BarTrack label={`image → image pairs ${pct(acct.blocks.imageImage)}`} value={pct(acct.blocks.imageImage)} width={acct.blocks.imageImage * 100} />
        <BarTrack label={`image → text pairs ${pct(acct.blocks.imageText)}`} value={pct(acct.blocks.imageText)} width={acct.blocks.imageText * 100} tone="neutral" />
        <BarTrack label={`text → image pairs ${pct(acct.blocks.textImage)}`} value={pct(acct.blocks.textImage)} width={acct.blocks.textImage * 100} tone="neutral" />
        <BarTrack label={`text → text pairs ${pct(acct.blocks.textText, 2)}`} value={pct(acct.blocks.textText, 2)} width={Math.max(1, acct.blocks.textText * 100)} tone="neutral" />
        <Readouts items={[
          { label: 'Joint pairs per head', value: acct.jointPairs.toLocaleString(), detail: `(${imageTokens.toLocaleString()} + ${textTokens.toLocaleString()})²` },
          { label: 'Probe: image mass on text', value: pct(probe.masses.imageToText), detail: `text token share is ${pct(probe.tokenShareText)}` },
          { label: 'Probe: text mass on image', value: pct(probe.masses.textToImage), detail: 'text rows mostly read the picture, untrained' },
        ]} />
        <Note label="The asymmetry">
          At SD3 counts, image→text is only about 7% of all pairs, yet
          it is the entire conditioning channel. Text rows face the
          mirror image: most of their softmax is image keys, so text
          representations are pulled toward the picture every layer
          whether the prompt wants that or not. Training shapes the
          logits to spend this mass well; it cannot change the counts.
        </Note>
      </Plate>

      <Plate
        label="Mass dilution"
        title="Text must out-score image keys just to be heard"
        note="Exact law: if every text key beats every image key by the same logit advantage δ for an image query, text mass is T·e^δ / (T·e^δ + I). At equal logits (δ = 0) mass is just the token share. The slider is the advantage training must build into key/query norms — or into a learned bias — before the prompt gets half the attention."
      >
        <ControlBench label="Logit advantage">
          <Slider label="Text logit advantage δ" value={delta} min={-2} max={5} step={0.1} onChange={setDelta} format={(v) => v.toFixed(1)} help="per-key score gap, text minus image" />
        </ControlBench>
        <BarTrack label={`image-query mass on text ${pct(mass)}`} value={pct(mass)} width={mass * 100} />
        <Readouts items={[
          { label: 'δ needed for 50% text mass', value: needed.toFixed(2), detail: `= ln(${imageTokens.toLocaleString()}/${textTokens.toLocaleString()}) at these counts` },
          { label: 'Text mass at δ = 0', value: pct(textMass({ imageTokens, textTokens })), detail: 'equal logits: pure headcount' },
          { label: 'Unmasked padding steals', value: pct(pad.pad), detail: `256 pad tokens vs 77 real, same δ: real text keeps ${pct(pad.real)}` },
        ]} />
        <Note label="Padding is not free">
          Blank or pad text tokens that are not masked compete in the
          same denominator. With 77 real tokens padded to 333 at equal
          logits, padding takes more mass than the prompt itself.
          Masking pads is not hygiene; it returns attention to the words.
        </Note>
      </Plate>

      <Plate
        label="Bidirectional binding"
        title="Text that can look can answer questions about the picture"
        note="Planted task, seeded: each scene has one cube and one sphere with independent colours, plus background patches. Prompt tokens ask “cube” and “sphere”; the readout is the colour each text token carries after attention. Joint text queries bind to the shape-matching patch. Frozen cross-attention text never sees the scene, so its colour readout is a coin flip — by construction, which is exactly the architectural point. Embeddings are planted, not learned; noise is the difficulty knob."
      >
        <ControlBench label="Scene noise">
          <Slider label="Embedding noise" value={noise} min={0} max={1} step={0.05} onChange={setNoise} format={(v) => v.toFixed(2)} help="seeded Gaussian noise on patch embeddings" />
        </ControlBench>
        <BarTrack label={`joint text readout accuracy ${pct(binding.jointAccuracy)}`} value={pct(binding.jointAccuracy)} width={binding.jointAccuracy * 100} />
        <BarTrack label={`frozen text readout accuracy ${pct(binding.crossAccuracy)}`} value={pct(binding.crossAccuracy)} width={binding.crossAccuracy * 100} tone="neutral" />
        <Readouts items={[
          { label: 'Mass on the bound patch', value: pct(binding.massOnTarget), detail: 'mean softmax weight on the shape match' },
          { label: 'Questions', value: binding.questions.toLocaleString(), detail: '400 scenes × 2 prompt tokens' },
          { label: 'Probe: text rows move', value: probe.textMoveJoint.toFixed(2), detail: 'mean row displacement, joint; exactly 0 in cross-attention' },
        ]} />
        <Note label="What this does and does not show">
          It shows a capability difference, not a quality ranking:
          information can flow image→text only if text rows are
          updated. Whether a trained model uses that channel for
          binding, counting or spatial relations is learned behaviour
          on top of this wiring. Gradient flow follows the same
          paths: the loss reaches image tokens through text rows in
          joint attention, and cannot in cross-attention.
        </Note>
      </Plate>

      <Plate
        label="Cost"
        title="Joint attention is cheap; the second stream is not"
        note="Per-forward MACs for 24 layers at width 1536, from the token counts above. The cross baseline is image self-attention plus image→text cross-attention, with text K/V projections each layer and no text MLP. Core MACs count scores and mixing; linears count QKV/out and MLP per token. Modulation is per-sample and excluded."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4">Design</th><th className="py-1 pr-4">Pairs per head</th>
                <th className="py-1 pr-4">Core MACs</th><th className="py-1">Total MACs</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="py-1 pr-4">Joint (MMDiT)</td>
                <td className="py-1 pr-4">{acct.jointPairs.toLocaleString()}</td>
                <td className="py-1 pr-4">{tmacs(acct.jointCoreMacs)}</td>
                <td className="py-1">{tmacs(acct.jointTotalMacs)}</td>
              </tr>
              <tr>
                <td className="py-1 pr-4">Self + cross-attention</td>
                <td className="py-1 pr-4">{acct.selfPlusCrossPairs.toLocaleString()}</td>
                <td className="py-1 pr-4">{tmacs(acct.selfPlusCrossCoreMacs)}</td>
                <td className="py-1">{tmacs(acct.crossTotalMacs)}</td>
              </tr>
              <tr>
                <td className="py-1 pr-4">Cross only (no image self)</td>
                <td className="py-1 pr-4">{acct.crossOnlyPairs.toLocaleString()}</td>
                <td className="py-1 pr-4">{tmacs(acct.crossOnlyCoreMacs)}</td>
                <td className="py-1">—</td>
              </tr>
            </tbody>
          </table>
        </div>
        <Readouts items={[
          { label: 'Joint core overhead', value: pct(acct.jointCoreMacs / acct.selfPlusCrossCoreMacs - 1), detail: 'vs self+cross: the text→image and text→text blocks' },
          { label: 'Joint total overhead', value: pct(acct.jointTotalMacs / acct.crossTotalMacs - 1), detail: 'text tokens now pay MLP and Q/out every layer' },
          { label: 'Block parameters', value: `${acct.jointParamsPerLayerD2}d² vs ${acct.crossParamsPerLayerD2}d²`, detail: 'per layer: two streams vs one stream + cross-attention' },
        ]} />
        <Note label="Check question">
          A colleague says joint attention must be far more expensive
          than cross-attention because “everything attends to
          everything”. At SD3 counts the attention core grows by only
          about 8% over self+cross, because image→image already
          dominates the pairs. The real bill is elsewhere: a second
          full stream of weights (36d² vs 22d² per layer) and text
          tokens paying full linear cost in all 24 layers. Quote the
          pair matrix and you miss where the money went.
        </Note>
      </Plate>

      <AssessmentPanel lessonId="joint-attention" title="Joint attention check" />
    </div>
  );
}
