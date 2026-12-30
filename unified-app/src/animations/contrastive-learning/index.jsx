import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { buildContrastiveLab } from './contrastiveModel.js';

const W = 720;
const H = 340;
const COLORS = ['#b8860b', '#234b8f', '#b03060', '#1f7a5c', '#6d4fa1', '#c25e2e'];
const pct = (x) => `${(x * 100).toFixed(0)}%`;

export default function ContrastiveLearning() {
  const [tau, setTau] = useState(0.2);
  const [batch, setBatch] = useState(64);
  const [strength, setStrength] = useState(1);
  const [mode, setMode] = useState('infonce');
  const [showAnswer, setShowAnswer] = useState(false);
  const a = useMemo(
    () => buildContrastiveLab({ tau, batch, strength, mode }),
    [tau, batch, strength, mode],
  );
  const m = a.main;
  const extent = Math.max(0.2, ...m.points.flatMap(([x, y]) => [Math.abs(x), Math.abs(y)]));
  const px = (x) => W / 2 + (x / extent) * (W / 2 - 60);
  const py = (y) => H / 2 - (y / extent) * (H / 2 - 40);

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate label="Contrastive learning" title="Pull views together, push the batch apart"
        note="Exact InfoNCE training of a linear projector (10 to 4 dimensions, unit-normalised) on planted clusters: each item is a class centre plus an instance vector, and an augmented view fades the instance part out as strength rises to 1, then fades the class centre itself by strength 2. Labels are never used in training, except in the disclosed oracle-mask mode. Probe accuracy is nearest-centroid on held-out items. Neighbours: clip-encoder, embeddings, cosine-similarity.">
        <Steps items={[
          { title: 'Make two views', body: 'Augmentation decides what the embedding may keep. Too weak and the instance shortcut survives; too strong and the label is destroyed.', pass: true },
          { title: 'Score against the batch', body: 'InfoNCE is a classification: pick the positive view out of the batch. Every other item is a negative, including same-class ones.', pass: true },
          { title: 'Temperature sets hardness', body: 'Small tau concentrates gradient on the hardest negatives; large tau spreads it over easy ones.', pass: true },
          { title: 'Probe, do not trust loss', body: 'Loss floors move with batch size and false negatives. Held-out probe accuracy is the honest readout.', pass: true },
        ]} />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="PCA projection of held-out embeddings coloured by planted class">
          <circle cx={W / 2} cy={H / 2} r={H / 2 - 34} fill="none" stroke="#cbd5e1" strokeDasharray="4 4" />
          {m.points.map(([x, y], i) => (
            <circle key={i} cx={px(x)} cy={py(y)} r="4" fill={COLORS[m.labels[i]]} fillOpacity="0.75" />
          ))}
          <text x={16} y={22} fontSize="12" fill="#334155">
            held-out embeddings (PCA to 2-D) · colour = planted class, never shown in training
          </text>
          <text x={16} y={H - 12} fontSize="12" fill="#64748b">
            probe {pct(m.probeAccuracy)} · loss {m.loss.toFixed(2)} · alignment {m.alignment.toFixed(2)} · uniformity {m.uniformity.toFixed(2)}
          </text>
        </svg>
        <div className="grid gap-4 md:grid-cols-3">
          <Slider label="Temperature tau" value={tau} min={0.05} max={1} step={0.01} format={(v) => v.toFixed(2)} help="0.2 is a common SimCLR/CLIP setting. Watch the probe, not only the loss." onChange={setTau} />
          <Slider label="Batch size" value={batch} min={8} max={128} step={8} format={(v) => v.toFixed(0)} help="Negatives come from the batch. Bigger batch, higher loss floor." onChange={(v) => setBatch(Math.round(v))} />
          <Slider label="Augmentation strength" value={strength} min={0} max={2} step={0.05} format={(v) => v.toFixed(2)} help="0 = identical views, 1 = instance faded out, 2 = class centre gone too." onChange={setStrength} />
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Objective
            <select value={mode} onChange={(e) => setMode(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option value="infonce">InfoNCE (batch negatives)</option>
              <option value="mask">InfoNCE, oracle-mask false negatives</option>
              <option value="align">Alignment only (no negatives)</option>
            </select>
          </label>
        </div>
        <Readouts columns={4} items={[
          { label: 'Probe accuracy', value: pct(m.probeAccuracy), detail: `Nearest-centroid on held-out items, chance is 17%. Weak augmentation (strength 0) reaches only ${pct(a.weak.probeAccuracy)}: identical views let the projector keep instance identity instead of class structure. Strength 1 reaches ${pct(a.strong.probeAccuracy)}; strength 2, where the centre itself is faded out, falls to ${pct(a.destroyed.probeAccuracy)}.` },
          { label: 'Loss and its floor', value: `${m.loss.toFixed(2)} (floor ${m.lossFloor.toFixed(2)})`, detail: `With ${batch} in the batch and 6 planted classes, about ${m.expectedSameClass.toFixed(1)} negatives per anchor are secretly the same class. If they match the positive similarity, positive probability is capped and loss cannot fall below log(1 + ${m.expectedSameClass.toFixed(1)}) = ${m.lossFloor.toFixed(2)}. Oracle-masking them drops loss to ${a.masked.loss.toFixed(2)} with probe ${pct(a.masked.probeAccuracy)} — the floor was label collision, not bad embeddings.` },
          { label: 'Alignment vs uniformity', value: `${m.alignment.toFixed(2)} · ${m.uniformity.toFixed(2)}`, detail: 'Alignment is mean squared distance between positive views (lower is tighter); uniformity is log mean pairwise repulsion on the sphere (lower is more spread). Good contrastive embeddings need both: tight positives, spread negatives.' },
          { label: 'No negatives', value: `probe ${pct(a.alignOnly.probeAccuracy)} · rank ${a.alignOnly.effectiveRank.toFixed(1)}`, detail: `Alignment alone, with no negatives, stop-gradient or predictor, reaches alignment ${a.alignOnly.alignment.toFixed(2)} but uniformity only ${a.alignOnly.uniformity.toFixed(2)} against ${m.uniformity.toFixed(2)}, and effective rank collapses from ${m.effectiveRank.toFixed(1)} to ${a.alignOnly.effectiveRank.toFixed(1)}. BYOL and SimSiam avoid this with a predictor plus stop-gradient (and EMA targets in BYOL), not by alignment alone — that machinery is the point, and it is disclosed here rather than simulated.` },
        ]} />
        <Readouts columns={3} items={[
          { label: 'Batch size moves the floor', value: `log batch = ${m.logBatch.toFixed(2)}`, detail: 'InfoNCE lower-bounds mutual information: I >= log K - loss for K candidates. A bigger batch raises the bound and the achievable loss floor together, so loss values across batch sizes are not comparable. Judge by probe accuracy at fixed evaluation.' },
          { label: 'Temperature is a hardness dial', value: `tau ${tau.toFixed(2)}`, detail: 'Gradient weight on a negative is its softmax probability. Small tau spends almost all of it on the hardest negatives — which include false negatives, so very small tau also amplifies label collision. Large tau wastes gradient on negatives already far away.' },
          { label: 'Augmentation defines the task', value: `strength ${strength.toFixed(2)}`, detail: 'The projector can only keep what survives augmentation in both views. Weak views teach instance matching; destructive views teach noise. The sweet spot is where the shared part is exactly the semantics you want probed later.' },
        ]} />
        <Formula lines={[
          'InfoNCE:  L = -log exp(sim(z, z+)/tau) / sum_j exp(sim(z, z_j)/tau),  sim = cosine on the unit sphere',
          'Mutual information bound:  I(z; z+) >= log K - L   (K candidates, so bigger batches raise the ceiling)',
          'False-negative floor:  E[same-class negatives] = (batch - 1)/classes,  L >= log(1 + that) when they match the positive',
          'Alignment = E||z - z+||^2,   Uniformity = log E exp(-2||z_i - z_j||^2)',
        ]} />
        <Note tone="accent" label="Check" title="Training loss plateaus near 2.9 and will not go lower. Are the embeddings bad?">
          <p>{showAnswer
            ? `Not necessarily. At batch 64 with 6 classes, about 10.5 negatives per anchor are same-class, flooring loss near log(11.5) = 2.44 even for perfect class embeddings. Here probe accuracy is ${pct(m.probeAccuracy)} and oracle-masking false negatives drops loss to ${a.masked.loss.toFixed(2)} at the same probe quality. Read the probe and the floor before blaming the model.`
            : 'Compare the loss with the false-negative floor in the readouts, then switch the objective to oracle-mask.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../clip-encoder">CLIP dual encoder</a>,{' '}
          <a href="../embeddings">embeddings</a> and{' '}
          <a href="../cosine-similarity">cosine similarity</a>.
        </p>
      </Plate>
    </div>
  );
}
