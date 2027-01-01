import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import { TOY, buildSaeLab } from './saeModel.js';

const fmt = (v, d = 3) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));
const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;

export default function SparseAutoencoders() {
  const lab = useMemo(buildSaeLab, []);
  const [variantIndex, setVariantIndex] = useState(4);
  const [showAnswer, setShowAnswer] = useState(false);
  const [dense, l1Weak, l1Mid, l1Strong] = lab.l1;
  const [top2, top3, top4] = lab.topK;
  const [narrow, , wide] = lab.widthTopK3;
  const variants = [
    { label: 'Dense (λ = 0)', run: dense },
    { label: 'L1 λ = 0.1', run: l1Weak },
    { label: 'L1 λ = 0.3', run: l1Mid },
    { label: 'L1 λ = 1', run: l1Strong },
    { label: 'TopK k = 2', run: top2 },
    { label: 'TopK k = 3', run: top3 },
    { label: 'TopK k = 4', run: top4 },
    { label: 'Width 72, TopK k = 3', run: wide },
  ];
  const selected = variants[variantIndex];
  const sel = selected.run.metrics;
  const selSae = selected.run.trained.sae;

  // Dictionary picture: planted directions (gold) and the selected
  // SAE's decoder directions projected onto the top two principal
  // components of the planted set. Projected length is the share of
  // each direction lying in that plane, so short rays point out of it.
  const cx = 185; const cy = 152; const scale = 128;
  const ray = (v) => {
    const [px, py] = lab.plane.project(v);
    return [cx + px * scale, cy - py * scale];
  };
  const decoderDirs = Array.from({ length: selSae.width }, (_, j) => (
    Array.from({ length: TOY.dims }, (_, k) => selSae.wDec[j * TOY.dims + k])
  ));

  // Frontier picture: L0 (x) against FVU (y, log scale) for the L1
  // sweep and the TopK sweep, same training data, seeds and budget.
  const fx = (l0) => 430 + (Math.log10(l0 + 0.5) - Math.log10(1.5)) * 300;
  const fy = (fvu) => 262 - (Math.log10(Math.max(fvu, 0.00008)) + 4.1) * 52;
  const frontier = [
    ...lab.l1.map((r) => ({ ...r.metrics, kind: 'L1', label: `λ=${r.metrics.lambda}` })),
    ...lab.topK.map((r) => ({ ...r.metrics, kind: 'TopK', label: `k=${r.metrics.topK}` })),
  ];

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Sparse autoencoders: dictionary learning against superposition"
        title="Reconstruction is not recovery"
        note={`Exact seeded toy, honestly disclosed: activations are sums of ${TOY.features} planted unit feature directions in only ${TOY.dims} dimensions (superposition, max pairwise |cos| ${fmt(lab.coherence.max)}, mean ${fmt(lab.coherence.mean)}), each feature active independently with probability ${TOY.activeProb} at magnitude uniform in [${TOY.magLo}, ${TOY.magHi}], so the true code has mean L0 ${fmt(lab.trueL0, 2)} and is known exactly. The SAE is real and small: width ${TOY.width} unless stated, f = ReLU(W_enc(x - b_dec) + b_enc) with optional TopK mask, unit-norm decoder columns, Adam for ${TOY.steps} steps of batch ${TOY.batch}, loss ||x - x_hat||^2 + λ·sum(f) for L1 (squared error summed over dims, so λ is the shrinkage scale). It trains on activations alone; planted directions and codes are used only for evaluation, labelled ground truth wherever they appear, including the oracle-code baselines. Every comparison shares the training set, batch-order seed, initialisation seed and step budget; width variants share their first latents' initial directions. Real SAEs face correlated, heavy-tailed, non-stationary features and no ground truth at all -- what transfers is the mechanism and the audit habits, not these numbers. Neighbours: residual stream (superposition as the problem), mech-interp circuits (what recovered features are for), model interpretability (attribution without a dictionary).`}
      >
        <Steps items={[
          { title: 'Superposition: more features than dimensions', body: `The residual-stream neighbour shows a network can represent more features than it has dimensions by giving each feature a direction and letting directions interfere: here ${TOY.features} planted directions share ${TOY.dims} dimensions, pairwise |cos| averaging ${fmt(lab.coherence.mean)} and reaching ${fmt(lab.coherence.max)}. Sparsity is what makes that survivable -- with each feature active ${pct(TOY.activeProb, 0)} of the time, a typical activation is a sum of about ${fmt(lab.trueL0, 1)} features, and interference from the rest is usually small. But no coordinate of x is a feature, and no rotation fixes that: 18 directions in 6D cannot be made axis-aligned. Reading features back out needs an overcomplete dictionary -- more latents than dimensions -- plus a sparsity prior to pick which few explain each activation. That is the sparse autoencoder.`, pass: true },
          { title: 'The SAE: overcomplete dictionary, sparse code, unit decoder', body: `An SAE encodes f = ReLU(W_enc(x - b_dec) + b_enc) into a width-${TOY.width} latent space (${TOY.width / TOY.dims}x the activation dimension, ${TOY.width / TOY.features}x the planted feature count), sparsifies f, and decodes x_hat = W_dec f + b_dec. Each decoder column is a candidate feature direction, and training minimises reconstruction error plus a sparsity price. Two details carry real weight. Decoder columns are renormalised to unit norm after every step, because otherwise the L1 penalty is dodged by shrinking f and inflating the decoder -- a scale degeneracy that makes λ meaningless. And b_dec starts at the activation mean, so latents spend capacity on variation, not on the constant offset. Everything after this is about how the sparsity price is charged, because that choice decides what the dictionary becomes.`, pass: true },
          { title: 'Reconstruction is not recovery: the dense control', body: `Remove the sparsity price (λ = 0) and reconstruction becomes nearly perfect -- FVU ${pct(dense.metrics.fvu, 2)}, the fraction of variance unexplained -- while the dictionary is close to useless as features: mean L0 ${fmt(dense.metrics.l0, 1)} of ${TOY.width} latents firing per sample, mean best cosine to a planted feature ${fmt(dense.metrics.recoveryMean)}, only ${dense.metrics.recovered90} of ${TOY.features} planted features matched above cos 0.9, matched-activation correlation ${fmt(dense.metrics.correlationMean)}. A dense autoencoder with width above the dimension is just a change of basis with extra steps; it can reconstruct by spreading each feature across many latents. This is the central audit lesson: FVU certifies that information survived, not that latents mean anything. Every sparsity mechanism below trades FVU away to buy recovery, and the trade is only visible because this toy has ground truth to grade against.`, pass: true },
          { title: 'L1 charges for magnitude, so it shrinks what it keeps', body: `The classic SAE loss adds λ·sum(f). For a unit decoder direction the per-feature optimum of (a - f)^2 + λf is f = max(a - λ/2, 0): L1 does not just select features, it systematically under-reports their magnitudes by λ/2, and features weaker than that are deleted outright. The sweep shows the whole frontier: λ = 0.1 reaches FVU ${pct(l1Weak.metrics.fvu)} at L0 ${fmt(l1Weak.metrics.l0, 1)} with recovery ${fmt(l1Weak.metrics.recoveryMean)}; λ = 0.3, FVU ${pct(l1Mid.metrics.fvu)} at L0 ${fmt(l1Mid.metrics.l0, 1)}, recovery ${fmt(l1Mid.metrics.recoveryMean)}; λ = 1, L0 ${fmt(l1Strong.metrics.l0, 1)} but FVU ${pct(l1Strong.metrics.fvu, 0)} and projected-magnitude slope ${fmt(l1Strong.metrics.slopeMean, 2)} -- the code reports under half the planted magnitude, exactly the shrinkage the identity predicts at these magnitudes. L1's other habit is visible in the split counts: each planted feature has on average ${fmt(l1Mid.metrics.splitMean, 1)} latents above cos 0.7 at λ = 0.3, because splitting one feature across near-duplicate latents costs no extra L1 when the total activation is preserved.`, pass: true },
          { title: 'TopK charges for count, so magnitudes survive and L0 is exact', body: `TopK SAEs keep only the k largest latents per sample and charge nothing for magnitude. At k = 2 -- close to the true mean L0 of ${fmt(lab.trueL0, 2)} -- recovery jumps to ${fmt(top2.metrics.recoveryMean)} mean best cosine with ${top2.metrics.recovered90} of ${TOY.features} features above 0.9, at FVU ${pct(top2.metrics.fvu)}. That FVU is not failure: an oracle reconstructing from the true code truncated to its 2 largest entries (ground truth, evaluation only) leaves FVU ${pct(lab.oracle.k2)}, worse than the SAE, because SAE latents can merge a little of a third feature into a direction and fit magnitudes the truncated oracle throws away. At k = 3, FVU ${pct(top3.metrics.fvu)} against oracle ${pct(lab.oracle.k3)}, recovery ${fmt(top3.metrics.recoveryMean)}; k = 4 buys FVU ${pct(top4.metrics.fvu)} (oracle ${pct(lab.oracle.k4)}) at slightly worse recovery ${fmt(top4.metrics.recoveryMean)} -- past the true sparsity, extra slots invite latents to absorb interference instead of naming features. Projected-magnitude slope stays ${fmt(top2.metrics.slopeMean, 2)}-${fmt(top4.metrics.slopeMean, 2)} across TopK, against ${fmt(l1Strong.metrics.slopeMean, 2)} for strong L1: no shrinkage tax. The price is elsewhere: latents that never make the TopK receive exactly zero gradient, so they cannot revive. Dead latents -- never firing on ${TOY.evalCount.toLocaleString()} eval samples -- number ${top2.metrics.dead}/${TOY.width} at k = 2, ${top3.metrics.dead} at k = 3, ${top4.metrics.dead} at k = 4, and one planted feature's best-matching latent at k = 3 is dead, so its activation correlation is undefined, reported as such rather than as zero. AuxK losses and dead-latent resampling exist precisely because this failure is structural, not bad luck.`, pass: true },
          { title: 'Width: absorption below, splitting and death above', body: `Width decides which failure you get. At width 12 -- fewer latents than planted features -- TopK k = 3 recovers only ${fmt(narrow.metrics.recoveryMean)} mean cosine, ${narrow.metrics.recovered90} features above 0.9, and ${narrow.metrics.sharedBest} of ${TOY.features} planted features share their best-matching latent with another feature: latents absorb two features into one direction (second-best true cosine ${fmt(narrow.metrics.secondBestMean)}), which reconstructs passably (FVU ${pct(narrow.metrics.fvu)}) while meaning neither feature cleanly. That is feature absorption, and downstream it reads as one latent firing for two unrelated concepts. At width 72 the dictionary over-resolves: recovery ${fmt(wide.metrics.recoveryMean)} with ${wide.metrics.recovered90} features above 0.9 and FVU ${pct(wide.metrics.fvu)}, but each planted feature now has ${fmt(wide.metrics.splitMean, 1)} latents above cos 0.7 (feature splitting -- one concept, several near-duplicate latents, each firing on a slice of its contexts) and ${wide.metrics.dead} of 72 latents (${pct(wide.metrics.deadShare, 0)}) are dead capacity you paid to train. Width 36 sits between: split ${fmt(top3.metrics.splitMean, 1)}, dead ${top3.metrics.dead}. There is no width where all three numbers are clean; choosing width and k is choosing which audit you will run.`, pass: true },
          { title: 'Auditing an SAE when there is no ground truth', body: `Real activations come with no planted dictionary, so recovery cannot be graded directly -- which is why the dense control matters: it proves the headline metric cannot see the failure. Audit instead with proxies this toy validates: dead-latent share (capacity and gradient starvation), decoder-cosine duplicates (splitting), latents whose top-activating examples mix unrelated concepts (absorption), L0 at fixed FVU across λ or k (the frontier, not one point), magnitude calibration where a downstream probe exists, and loss recovered when the SAE reconstruction replaces the activation in the model. Report FVU and L0 together, always: FVU ${pct(dense.metrics.fvu, 2)} at L0 ${fmt(dense.metrics.l0, 0)} and FVU ${pct(top2.metrics.fvu)} at L0 2 are both "good reconstruction" until the second number is attached. And when a claim rests on one latent meaning one thing, check its split siblings and its absorbed partner before believing it -- on this toy even the best run (width 72, recovery ${fmt(wide.metrics.recoveryMean)}) splits each feature ${fmt(wide.metrics.splitMean, 1)} ways.`, pass: true },
        ]}
        />
        <svg viewBox="0 0 720 300" className="w-full" role="img"
          aria-label={`Left: planted feature directions in gold and ${selected.label} decoder directions projected onto the planted features' top two principal components; dead latents in rose. Right: reconstruction FVU against L0 for L1 and TopK sweeps; the dense control reconstructs almost perfectly at L0 ${fmt(dense.metrics.l0, 0)} with poor recovery, TopK k equals 2 recovers ${fmt(top2.metrics.recoveryMean)} mean cosine at L0 2.`}>
          <circle cx={cx} cy={cy} r={scale} fill="none" stroke="#cbd5e1" strokeWidth="1" />
          {lab.dirs.map((f, i) => {
            const [x2, y2] = ray(f);
            return <line key={`true-${i}`} x1={cx} y1={cy} x2={x2} y2={y2} stroke="#b45309" strokeWidth="2.4" opacity="0.85" />;
          })}
          {decoderDirs.map((d, j) => {
            const [x2, y2] = ray(d);
            const dead = sel.fired[j] === 0;
            return (
              <line key={`dec-${j}`} x1={cx} y1={cy} x2={x2} y2={y2}
                stroke={dead ? '#e11d48' : '#2563eb'} strokeWidth="1.3" opacity={dead ? 0.8 : 0.55} />
            );
          })}
          <text x="30" y="22" fontSize="12.5" fill="#334155">
            {`${selected.label}: decoder directions (blue, dead rose) vs planted (gold)`}
          </text>
          <text x="30" y="290" fontSize="11.5" fill="#64748b">
            Projection onto planted top-2 PCs; short rays point out of the plane.
          </text>
          <line x1="430" y1="262" x2="700" y2="262" stroke="#94a3b8" strokeWidth="1" />
          <line x1="430" y1="40" x2="430" y2="262" stroke="#94a3b8" strokeWidth="1" />
          {frontier.map((r, i) => (
            <g key={i}>
              <circle cx={fx(r.l0)} cy={fy(r.fvu)} r="5"
                fill={r.kind === 'TopK' ? '#059669' : '#7c3aed'} opacity="0.85" />
              <text x={fx(r.l0) + 8} y={fy(r.fvu) + 4} fontSize="11" fill="#334155">
                {`${r.kind} ${r.label}`}
              </text>
            </g>
          ))}
          <text x="430" y="22" fontSize="12.5" fill="#334155">FVU (log) against L0: the frontier</text>
          <text x="520" y="290" fontSize="11.5" fill="#64748b">mean L0 per sample (log scale)</text>
          <text x="436" y="52" fontSize="11.5" fill="#64748b">FVU 30%</text>
          <text x="436" y="256" fontSize="11.5" fill="#64748b">FVU 0.01%</text>
        </svg>

        <ControlBench label="SAE bench">
          <Slider label="Variant" value={variantIndex} min={0} max={variants.length - 1} step={1}
            onChange={(v) => setVariantIndex(Math.round(v))}
            format={(v) => variants[Math.round(v)].label}
            help="Same data, seeds and budget throughout: only the sparsity charge and width change. Watch blue decoder rays align with gold planted rays as sparsity bites, and rose dead latents appear under TopK." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `${selected.label} against planted ground truth (eval only)`,
            value: `FVU ${pct(sel.fvu, 2)}, L0 ${fmt(sel.l0, 2)}, recovery ${fmt(sel.recoveryMean)} mean cos (${sel.recovered90}/${TOY.features} above 0.9), dead ${sel.dead}/${sel.width}`,
            detail: `Matched-activation correlation ${fmt(sel.correlationMean)}${sel.undefinedCorrelations ? ` over ${TOY.features - sel.undefinedCorrelations} features (${sel.undefinedCorrelations} undefined: best latent dead)` : ''}; projected-magnitude slope ${fmt(sel.slopeMean, 2)} (1 is calibrated, below is shrinkage/splitting loss); split ${fmt(sel.splitMean, 1)} latents per feature above cos 0.7; ${sel.sharedBest} features share a best latent (absorption).`,
          },
          {
            label: 'L1 frontier vs TopK frontier (width 36)',
            value: lab.l1.map((r) => `λ=${r.metrics.lambda}: FVU ${pct(r.metrics.fvu, 1)}, L0 ${fmt(r.metrics.l0, 1)}, rec ${fmt(r.metrics.recoveryMean, 2)}`).join(' · ')
              + ' | ' + lab.topK.map((r) => `k=${r.metrics.topK}: FVU ${pct(r.metrics.fvu, 1)}, L0 ${r.metrics.topK}, rec ${fmt(r.metrics.recoveryMean, 2)}`).join(' · '),
            detail: `Oracle true-code truncation (ground truth, eval only): FVU ${pct(lab.oracle.k2)} at k=2, ${pct(lab.oracle.k3)} at k=3, ${pct(lab.oracle.k4)} at k=4. TopK k=2 beats its oracle by merging and refitting magnitudes; strong L1 at similar L0 to k=4 pays FVU ${pct(l1Strong.metrics.fvu, 0)} and slope ${fmt(l1Strong.metrics.slopeMean, 2)} to shrinkage.`,
          },
          {
            label: 'Width at TopK k = 3: absorption, splitting, death',
            value: lab.widthTopK3.map((r) => `W${r.metrics.width}: rec ${fmt(r.metrics.recoveryMean, 2)}, split ${fmt(r.metrics.splitMean, 1)}, dead ${r.metrics.dead}/${r.metrics.width}, shared-best ${r.metrics.sharedBest}`).join(' · '),
            detail: `Narrow dictionaries absorb (shared best latents, second-best cos ${fmt(narrow.metrics.secondBestMean)}); wide ones split (${fmt(wide.metrics.splitMean, 1)} latents per feature) and strand ${pct(wide.metrics.deadShare, 0)} dead capacity. FVU improves monotonically with width (${pct(narrow.metrics.fvu)} to ${pct(wide.metrics.fvu)}) and hides both failure modes.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'The dense-control warning',
            value: `λ = 0: FVU ${pct(dense.metrics.fvu, 2)} at L0 ${fmt(dense.metrics.l0, 1)}, recovery ${fmt(dense.metrics.recoveryMean)}, ${dense.metrics.recovered90}/${TOY.features} above cos 0.9`,
            detail: 'Near-perfect reconstruction with a dictionary that names almost nothing. Any SAE report quoting FVU without L0, dead share and a splitting/absorption audit is quoting the dense control with extra steps.',
          },
          {
            label: 'Why dead latents stay dead',
            value: `TopK dead: ${top2.metrics.dead} (k=2), ${top3.metrics.dead} (k=3), ${top4.metrics.dead} (k=4) of ${TOY.width}; width 72: ${wide.metrics.dead}/72`,
            detail: 'A latent outside every TopK (or never above its ReLU threshold) receives exactly zero gradient under this training rule, so revival needs an explicit mechanism: AuxK auxiliary loss, resampling dead latents onto high-error examples, or lower sparsity pressure early in training.',
          },
          {
            label: 'Choosing the sparsity charge',
            value: 'Exact L0 budget and calibrated magnitudes: TopK · smooth frontier and no hard cap: L1, with shrinkage corrected or priced in',
            detail: `On this toy TopK k=2 is the recovery winner (${fmt(top2.metrics.recoveryMean)} mean cos, ${top2.metrics.recovered90}/${TOY.features} above 0.9) because k matches the true mean L0 ${fmt(lab.trueL0, 2)}; L1 only approaches that recovery at λ=1 (${fmt(l1Strong.metrics.recoveryMean)}) with FVU ${pct(l1Strong.metrics.fvu, 0)}. Match the charge to the audit you can run.`,
          },
        ]}
        />
        <Formula lines={[
          'x = sum_i a_i * feat_i, 18 planted unit directions in 6D, a_i sparse (p = 0.1, magnitude U[0.5, 1.5]), true mean L0 1.84',
          'SAE: f = ReLU(W_enc (x - b_dec) + b_enc), x_hat = W_dec f + b_dec, decoder columns unit-norm',
          'L1 loss: ||x - x_hat||^2 + λ·sum(f); per-feature optimum f = max(a - λ/2, 0) -- selection plus shrinkage',
          'TopK loss: ||x - x_hat||^2 with f masked to its k largest entries; L0 = k exactly, no magnitude tax, zero gradient outside the TopK',
          `Measured: dense FVU ${pct(dense.metrics.fvu, 2)} rec ${fmt(dense.metrics.recoveryMean, 2)} · TopK k=2 FVU ${pct(top2.metrics.fvu)} rec ${fmt(top2.metrics.recoveryMean, 2)} · L1 λ=1 FVU ${pct(l1Strong.metrics.fvu, 0)} slope ${fmt(l1Strong.metrics.slopeMean, 2)} · width 72 split ${fmt(wide.metrics.splitMean, 1)}, dead ${wide.metrics.dead}/72`,
          'FVU = MSE / Var(x); recovery = mean over planted features of best signed decoder cosine (ground truth, eval only)',
        ]}
        />
        <Note tone="accent" label="Check" title="An SAE report quotes FVU 0.02% and calls the dictionary excellent. A second SAE on the same activations quotes FVU 11.6% at L0 2. Which dictionary would you trust to name features, and what do you ask for next?">
          <p>{showAnswer
            ? `The second, provisionally -- and the first number is the dense control in disguise. On this toy FVU ${pct(dense.metrics.fvu, 2)} is exactly what λ = 0 achieves at L0 ${fmt(dense.metrics.l0, 1)} of ${TOY.width} latents, with recovery ${fmt(dense.metrics.recoveryMean)} mean cosine and ${dense.metrics.recovered90} of ${TOY.features} planted features matched above 0.9: information preserved, features unnamed. The FVU ${pct(top2.metrics.fvu)} at L0 2 is TopK k = 2, recovery ${fmt(top2.metrics.recoveryMean)} with ${top2.metrics.recovered90}/${TOY.features} above 0.9, and even its FVU beats the oracle true-code truncation at k = 2 (${pct(lab.oracle.k2)}). Ask next for L0 beside every FVU, dead-latent share (${top2.metrics.dead}/${TOY.width} here), splitting (decoder-cosine duplicates; ${fmt(top2.metrics.splitMean, 1)} latents per feature here), absorption checks on the latents any claim rests on, and the frontier across k or λ rather than one operating point. Reconstruction certifies the code carries the signal; only the audits speak to whether latents mean things.`
            : 'Ask what L0 the first number was bought at, and what a dense autoencoder with no sparsity price would score on the same activations.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../residual-stream">residual stream</a>{' '}
          (superposition and interference: the problem this dictionary is built to undo),{' '}
          <a href="../mech-interp-circuits">mech-interp circuits</a>{' '}
          (patching and ablation: how recovered features earn causal claims), and{' '}
          <a href="../model-interpretability">model interpretability</a>{' '}
          (attribution methods that explain outputs without learning a dictionary at all).
        </p>
      </Plate>
    </div>
  );
}
