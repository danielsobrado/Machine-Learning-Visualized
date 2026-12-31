import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Steps,
} from '../_shared/notebook';
import {
  GOLD, HERO_EMISSIONS, LABELS, TOKENS, TOY, buildCrfLab, forwardBackward,
  independentDecode, invalidPositions, isValidBIO, viterbi,
} from './crfModel.js';

const pct = (v) => `${(100 * v).toFixed(1)}%`;
const names = (path) => path.map((i) => LABELS[i]).join(' ');
const LABEL_COLORS = ['#64748b', '#0f766e', '#14b8a6', '#b45309', '#f59e0b'];

export default function ConditionalRandomFields() {
  const [scale, setScale] = useState(1);
  const [decoder, setDecoder] = useState('viterbi');
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildCrfLab, []);

  const view = useMemo(() => {
    const fb = forwardBackward(HERO_EMISSIONS, { transitionScale: scale });
    const vit = viterbi(HERO_EMISSIONS, { transitionScale: scale });
    const marginal = fb.marginals.map((row) => row.indexOf(Math.max(...row)));
    const independent = independentDecode(HERO_EMISSIONS);
    return { ...fb, vit, marginal, independent };
  }, [scale]);
  const shownPath = decoder === 'viterbi' ? view.vit.path
    : decoder === 'marginal' ? view.marginal : view.independent;
  const sweepRow = lab.sweep.find((r) => r.transitionScale === scale);
  const { corpusStats, labelBias } = lab;

  // Lattice: token columns, label rows. Node size is the exact marginal,
  // edge width the exact pair marginal, the polyline the chosen decoder.
  const W = 820; const H = 340;
  const x = (t) => 110 + t * 92;
  const y = (j) => 62 + j * 52;

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Conditional random fields"
        title="Score the whole sequence, not each token"
        note={`Exact toy, honestly disclosed: five BIO labels (O, B-PER, I-PER, B-LOC, I-LOC). Emission scores are planted stand-ins for an encoder's per-token output, hand-set for the hero sentence and seeded (seed ${TOY.seed}) for a ${TOY.corpusSize}-sequence synthetic corpus whose gold labellings come from six planted templates, so corpus numbers measure this grammar, not real NER. Start and transition scores are planted, with BIO-invalid moves at -3.5: a large finite penalty, not a hard mask, so validity is measured rather than assumed. Forward-backward, Viterbi and marginals are exact dynamic programs, verified against brute-force enumeration of all 5^8 = 390,625 hero label sequences (log partition agrees to 1e-12). Conventions: score(y) = start + emissions + transitions, P(y|x) = exp(score(y)) / Z(x) with Z summed over every label sequence, valid or not. Neighbours: hidden Markov models (the generative cousin, same dynamic programs), BPE tokenizer (the units being labelled are a choice too).`}
      >
        <Steps items={[
          { title: 'A token classifier cannot say "never after that"', body: 'Per-token argmax of the emission scores labels "with" as I-PER after B-LOC, invalid BIO, and then "Joao" as I-PER continuing the phantom person. Each token looked locally plausible; the sequence is nonsense. Structured prediction exists because the output is one object with internal rules, not eight independent guesses.', pass: true },
          { title: 'A CRF scores whole label sequences and normalises once', body: 'score(y) adds emission scores (how well each label fits its token, from any encoder or feature set) to transition scores (how well labels follow each other). P(y|x) = exp(score(y)) / Z(x), where Z sums exp(score) over all label sequences. That single global normaliser is the whole design: evidence anywhere in the sequence competes against every complete alternative.', pass: true },
          { title: 'Forward-backward and Viterbi answer different questions', body: 'Forward-backward computes Z and the exact per-token marginals in O(n K^2); Viterbi swaps the sum for a max and returns the single most probable sequence. Marginal decoding (argmax per token of the marginals) maximises expected token accuracy but can assemble an invalid sequence, because each marginal averages over incompatible worlds. Pick the decoder that matches the loss you are graded on.', pass: true },
          { title: 'Training is empirical counts minus expected counts', body: 'The gradient of log P(gold|x) for any feature is how often it fires in the gold labelling minus how often the model expects it to fire, with expectations read off the node and pair marginals. No sampling, no approximation: forward-backward is the gradient. Regularisation matters because separable features otherwise run to infinity, exactly as in logistic regression.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`CRF lattice for the hero sentence at transition scale ${scale}: node size is the exact label marginal, edge width the pair marginal, highlighted path is the ${decoder} decode ${names(shownPath)}, which is ${isValidBIO(shownPath) ? 'valid' : 'invalid'} BIO. Gold is ${names(GOLD)}.`}>
          {view.pairMarginals.map((pair, t) => pair.map((row, i) => row.map((p, j) => (
            p > 0.02 ? (
              <line key={`${t}-${i}-${j}`} x1={x(t)} y1={y(i)} x2={x(t + 1)} y2={y(j)}
                stroke="#94a3b8" strokeWidth={0.5 + 5 * p} opacity={0.12 + 0.55 * p} />
            ) : null
          ))))}
          <polyline
            points={shownPath.map((j, t) => `${x(t)},${y(j)}`).join(' ')}
            fill="none" stroke="#be185d" strokeWidth="2.5" strokeDasharray={decoder === 'viterbi' ? 'none' : '6 4'}
          />
          {TOKENS.map((token, t) => (
            <g key={token}>
              <text x={x(t)} y={28} fontSize="13" fontWeight="600" fill="#1e293b" textAnchor="middle">{token}</text>
              <text x={x(t)} y={H - 12} fontSize="11" fill="#64748b" textAnchor="middle">{LABELS[GOLD[t]]}</text>
              {LABELS.map((label, j) => (
                <g key={label}>
                  <circle cx={x(t)} cy={y(j)} r={4 + 13 * view.marginals[t][j]}
                    fill={LABEL_COLORS[j]} opacity={0.25 + 0.75 * view.marginals[t][j]} />
                  {view.marginals[t][j] > 0.08 && (
                    <text x={x(t)} y={y(j) + 4} fontSize="10.5" fill="#ffffff" textAnchor="middle">
                      {view.marginals[t][j].toFixed(2)}
                    </text>
                  )}
                </g>
              ))}
            </g>
          ))}
          {LABELS.map((label, j) => (
            <text key={label} x={92} y={y(j) + 4} fontSize="12" fill={LABEL_COLORS[j]} textAnchor="end">{label}</text>
          ))}
          <text x={110} y={H - 32} fontSize="12" fill="#334155">
            {`Node size: exact marginal · edge width: pair marginal · magenta: ${decoder} decode · bottom row: gold`}
          </text>
        </svg>

        <ControlBench label="Decoding bench">
          <label className="flex flex-col gap-1 text-sm">
            Transition weight (scales start + transition scores)
            <select value={scale} onChange={(e) => setScale(Number(e.target.value))}>
              <option value={0}>0 (no structure: independent argmax)</option>
              <option value={0.5}>0.5</option>
              <option value={1}>1 (planted)</option>
              <option value={1.5}>1.5</option>
              <option value={2.5}>2.5 (structure drowns emissions)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Decoder shown on the lattice
            <select value={decoder} onChange={(e) => setDecoder(e.target.value)}>
              <option value="viterbi">Viterbi (best whole sequence)</option>
              <option value="marginal">Marginal argmax (best per token)</option>
              <option value="independent">Independent argmax (no structure)</option>
            </select>
          </label>
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Hero sentence at transition weight ${scale}`,
            value: `${decoder}: ${names(shownPath)} (${isValidBIO(shownPath) ? 'valid BIO' : `invalid at ${invalidPositions(shownPath).map((t) => TOKENS[t]).join(', ')}`}) · log Z = ${view.logZ.toFixed(3)}`,
            detail: 'At the planted weight, Viterbi recovers the gold labelling exactly, while independent argmax is invalid at "with" (continuing the phantom person through "Joao") and marginal decoding is invalid at "with": its marginal there favours I-PER (0.44) over O (0.37) because 41% of the mass has "Lisbon" as B-PER, where I-PER is legal, even though the single best sequence has B-LOC then O. The marginal averages incompatible worlds; the assembled argmax need not be a world at all. Drop the transition weight to 0 and Viterbi degenerates to independent argmax, invalid positions and all.',
          },
          {
            label: `Seeded corpus, ${TOY.corpusSize} sequences, planted weights`,
            value: `independent: ${pct(corpusStats.independent.invalidRate)} invalid, ${pct(corpusStats.independent.tokenAccuracy)} tokens, F1 ${corpusStats.independent.entityF1.toFixed(3)} · Viterbi: ${pct(corpusStats.viterbi.invalidRate)} invalid, ${pct(corpusStats.viterbi.tokenAccuracy)} tokens, ${pct(corpusStats.viterbi.exactMatch)} exact · marginal: ${pct(corpusStats.marginal.invalidRate)} invalid, ${pct(corpusStats.marginal.tokenAccuracy)} tokens, ${pct(corpusStats.marginal.exactMatch)} exact`,
            detail: 'Independent argmax emits invalid BIO in 68.3% of sequences because the planted emissions make I-* labels attractive everywhere. Viterbi never does here (the -3.5 penalty is soft, so this is measured, not guaranteed) and lifts exact match from 27.3% to 56.3%. Marginal decoding quietly wins token accuracy, 89.7% vs 88.9%, and even entity F1, while losing exact match and still producing 2.8% invalid sequences; the two decoders disagree on 22.5% of sequences. Neither is "the" decode: match it to whether you are graded per token, per entity or per sequence, and mask invalid transitions at decode time if validity is a hard requirement.',
          },
          {
            label: `Transition weight sweep (corpus Viterbi)`,
            value: lab.sweep.map((r) => `x${r.transitionScale}: ${pct(r.tokenAccuracy)} tokens, ${pct(r.exactMatch)} exact, ${pct(r.invalidRate)} invalid`).join(' · '),
            detail: `Structure is a dial, not a virtue. Halving the planted transitions beats them (${pct(lab.sweep[1].tokenAccuracy)} vs ${pct(lab.sweep[2].tokenAccuracy)} token accuracy) because the planted weights over-trust the template grammar against noisy emissions; at x2.5 accuracy collapses to ${pct(lab.sweep[4].tokenAccuracy)} and exact match to ${pct(lab.sweep[4].exactMatch)} as the model recites frequent label patterns and ignores the tokens. At this bench setting (x${scale}) corpus Viterbi scores ${pct(sweepRow.tokenAccuracy)} tokens with ${pct(sweepRow.invalidRate)} invalid. Learned weights exist precisely to find this balance from data instead of by hand.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Training: gradient is empirical minus expected counts',
            value: `hero gold log-likelihood ${lab.hero.gradient.logLikelihood.toFixed(2)} (P(gold) = ${pct(lab.hero.gradient.goldProbability)}) · B-PER->I-PER gradient ${lab.hero.gradient.transition[1][2].toFixed(3)} (2 empirical, ${(2 - lab.hero.gradient.transition[1][2]).toFixed(3)} expected) · "with" emission gradient O ${lab.hero.gradient.emission[5][0].toFixed(2)}, I-PER ${lab.hero.gradient.emission[5][2].toFixed(2)}`,
            detail: `Fitting only start and transition scores on the seeded corpus by exact gradient ascent (${TOY.trainSteps} full-batch steps, L2 ${TOY.trainL2}) moves mean log-likelihood from ${lab.trained.history[0].logLikelihood.toFixed(2)} to ${lab.trained.history.at(-1).logLikelihood.toFixed(2)} and held-out token accuracy from ${pct(lab.plantedHeldOut.tokenAccuracy)} to ${pct(lab.trainedHeldOut.tokenAccuracy)}, exact match ${pct(lab.plantedHeldOut.exactMatch)} to ${pct(lab.trainedHeldOut.exactMatch)}. That gain is inflated by the planted template grammar, which learned transitions can nearly memorise; on real text the encoder does most of the work and the CRF layer adds validity and boundary sharpness. The mechanism is the lesson: every gradient is a count difference, and forward-backward supplies the expectations exactly.`,
          },
          {
            label: 'Label bias: why global normalisation, honestly scoped',
            value: `MEMM: deterministic-but-mismatched path ${labelBias.memm.aPath.toFixed(3)} beats observation-matching path ${labelBias.memm.bPath.toFixed(3)} · CRF: ${labelBias.crf.aPath.toFixed(3)} vs ${labelBias.crf.bPath.toFixed(3)}`,
            detail: 'A maximum-entropy Markov model normalises transitions locally per previous label, so a state with one possible successor spends all its mass there however badly the observation fits: label bias, priced exactly in the demo (scores +3 vs -3, MEMM still picks the mismatch 0.500 to 0.476; the CRF, normalising once over whole sequences, picks the match 0.950 to 0.002). Honest scope: an HMM does not suffer label bias in this sense either, since it normalises the joint distribution. The CRF advantage over an HMM is different: it is discriminative, modelling P(y|x) directly, so emissions can be arbitrary overlapping features of the input (capitalisation, suffixes, encoder states) without modelling how x is generated.',
          },
          {
            label: 'Where CRFs sit now, and their limits',
            value: 'encoder + CRF layer (BERT-CRF) for NER/POS/chunking · linear chain only: no long-range label interactions',
            detail: 'A linear-chain CRF captures adjacent-label structure exactly and nothing longer-range: it cannot express "the same entity type twice" or agreement across a sentence without feature engineering, and its K^2 transition matrix grows quadratically with the label set (fine at 5-50 labels, painful at thousands). Modern practice is usually a transformer encoder with a CRF head when label validity matters, or plain per-token softmax plus constrained decoding when it does not. The partition function is also the price: training needs forward-backward per sequence, O(n K^2), where independent classification is O(n K).',
          },
        ]}
        />
        <Formula lines={[
          'Score: s(y) = start[y0] + sum_t emission[t][y_t] + sum_t transition[y_{t-1}][y_t]',
          'Model: P(y|x) = exp(s(y)) / Z(x), Z(x) = sum over all label sequences of exp(s(y))',
          'Forward: alpha_t(j) = emission[t][j] + logsumexp_i(alpha_{t-1}(i) + transition[i][j]); log Z = logsumexp alpha_n',
          'Marginals: P(y_t = j|x) = exp(alpha_t(j) + beta_t(j) - log Z); pair marginals likewise',
          'Viterbi: same recursion with max instead of logsumexp, plus backpointers',
          'Gradient: d/dtheta log P(gold|x) = empirical feature count - expected count under P(y|x)',
        ]}
        />
        <Note tone="accent" label="Check" title="Your NER system has 90% token accuracy but downstream code crashes on invalid BIO, and entity exact-match matters more than tokens. What do you change first, and what do you not reach for?">
          <p>{showAnswer
            ? 'Decode with Viterbi over a CRF (or add transition scores and constrained decoding to the existing encoder), and mask BIO-invalid transitions if validity is a hard contract: here that takes invalid sequences from 68.3% to 0% and exact match from 27.3% to 56.3% at planted weights, before any training. Do not reach for marginal decoding to fix validity: it wins token accuracy (89.7% vs 88.9% here) but still emits 2.8% invalid sequences and loses exact match, because per-token argmax of marginals assembles averages of incompatible worlds. Then train the transition layer by empirical-minus-expected gradient and check the transition weight on held-out data, since over-weighted structure (x2.5 here) destroys accuracy while looking maximally "valid".'
            : 'Ask which decoder optimises whole sequences rather than tokens, and whether the soft -3.5 penalty is a guarantee or a measurement.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../hidden-markov-models">Hidden Markov models</a>{' '}
          (the generative cousin: same forward-backward and Viterbi, but modelling how observations are generated), and{' '}
          <a href="../tokenizer-bpe">BPE tokenizer</a>{' '}
          (the labelled units themselves are a modelling choice; subword labels need alignment back to words).
        </p>
      </Plate>
    </div>
  );
}
