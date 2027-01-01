import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  TOY, buildDataLab, contamination, dedupCorpus, qualityFilter, syntheticCollapse,
} from './dataCurationModel.js';

const fmt = (v, d = 3) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));
const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;

export default function DataCurationSyntheticData() {
  const [dedupThreshold, setDedupThreshold] = useState(0.8);
  const [contaminationFraction, setContaminationFraction] = useState(0.3);
  const [filterThreshold, setFilterThreshold] = useState(0.5);
  const [generations, setGenerations] = useState(10);
  const [realMix, setRealMix] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildDataLab, []);

  const dedup = useMemo(() => dedupCorpus(dedupThreshold), [dedupThreshold]);
  const bench = useMemo(
    () => contamination({ fraction: contaminationFraction }),
    [contaminationFraction],
  );
  const filter = useMemo(() => qualityFilter(filterThreshold), [filterThreshold]);
  const collapse = useMemo(
    () => syntheticCollapse({ generations, realMix }),
    [generations, realMix],
  );
  const collapseEnd = collapse.history[collapse.history.length - 1];
  const collapseStart = collapse.history[0];

  const W = 800; const H = 340;
  const barW = (W - 120) / TOY.categories;
  const maxP = Math.max(...collapse.original);

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Data curation and synthetic data"
        title="Duplicates teach twice, contamination grades itself, tails vanish first"
        note={`Exact seeded toy, honestly disclosed: no trained model and no real corpus. Documents are planted shingle sets with known overlaps (seed ${TOY.seed}), so exact Jaccard, MinHash estimates with ${TOY.minHashK} seeded hashes, LSH candidate probabilities and greedy dedup counts are computed against ground truth. The benchmark has ${TOY.benchmarkItems} planted items, true skill ${TOY.trueSkill}, and a planted contaminated fraction answered from memory. Quality scores are planted quantiles for junk, common and rare-but-good tail strata. The synthetic loop samples ${TOY.collapseSampleSize} items per generation from a planted ${TOY.categories}-category Zipf distribution; a disclosed sharpening exponent ${TOY.collapseSharpen} (p to p^${TOY.collapseSharpen}, renormalised) stands in for the combined tail-thinning of model fit, truncation decoding and selection, and sharpening 1 is shown as the pure-resampling control. The repeated-data decay ${TOY.repeatDecay} per extra epoch is likewise a disclosed stand-in for measured repeated-data saturation, not a fitted law. Neighbours: data leakage (the same contamination mechanism inside a train/test split), scaling laws (why fresh tokens and repeated tokens price differently), fine-tuning (where curated data meets a trained model).`}
      >
        <Steps items={[
          { title: 'The corpus is a training decision, not a pile', body: 'Before any architecture choice, the corpus decides what is taught twice, what is graded from memory, which rare cases survive filtering, and whether the model trains on its own output. Each of those is measurable on planted ground truth here: duplicates are exact shingle overlaps, contamination is a planted fraction, filter scores are planted per stratum, and the synthetic loop samples a known distribution. Curation is where those numbers are set, usually silently.', pass: true },
          { title: 'Dedup: exact Jaccard, MinHash estimate, threshold bet', body: 'Two documents sharing 90 of 100 shingles each have Jaccard 90/110 = 0.818; a paraphrase sharing 70 scores 0.538; unrelated documents sharing 5 score 0.026. MinHash estimates these from 128 seeded hash minima (0.836, 0.492, 0.047 here) with standard error sqrt(J(1-J)/k), and LSH banding turns the estimate into a candidate probability: 16 bands of 4 rows catch the near-duplicate essentially always, the paraphrase 75.5% of the time, the unrelated pair almost never. On the planted 200-document corpus, dedup at threshold 0.8 removes all 30 exact and 30 near copies but keeps all 20 paraphrase copies; at 0.4 it removes those too and keeps exactly the 120 unique documents. The threshold is a bet on what counts as the same document, and paraphrases are where the bet is lost.', pass: true },
          { title: 'Contamination: the benchmark grades memory', body: 'If 30% of benchmark items leaked into training and are answered from memory while true skill is 0.60, the expected score is 0.30 + 0.70 x 0.60 = 0.720 -- twelve points of inflation with no capability change. Decontamination helps but does not erase it: a filter removing 90% of contaminated items and 5% of clean ones leaves 4.3% residual contamination, an expected 0.617, and a benchmark shrunk to 69.5% of its items. The residual is invisible in the headline score, which is why contamination checks report overlap fractions, not just cleaned scores.', pass: true },
          { title: 'Quality filtering removes junk and tails together', body: 'A perplexity-style filter scores rare-but-good data in between junk and common data, because rarity looks like noise. At threshold 0.5 the planted corpus keeps 577 of 1000 documents, junk share falls from 30.0% to 4.7%, but half the tail is gone. At 0.7 junk is zero and only 10% of the tail survives; topic entropy falls from 3.53 to 2.85 bits. A mild 0.3 threshold is the interesting point: junk share 16.7%, tail retention 90%, and topic entropy actually rises above the unfiltered corpus, because removing concentrated junk unbalances the topic mix less than removing the diverse tail does. Filter strength is a diversity budget, not a purity dial.', pass: true },
          { title: 'Repeated and synthetic data: saturation, then collapse', body: 'Four epochs over the same unique tokens are worth an effective multiplier of 1.875 in this toy, not 4; sixteen epochs approach the ceiling of 2, while fresh data keeps scaling. Synthetic data has the sharper failure: sampling each generation from the previous model, with mild sharpening, takes the planted distribution from 24 live categories to 11 in ten generations, tail mass from 15.2% to 2.7% and entropy from 3.68 to 1.78 bits. Pure resampling without sharpening keeps 21 categories and 3.55 bits, so the killer is the repeated tail-thinning of fit and selection, compounded by finite samples making extinctions permanent. Mixing 20% real data back in keeps all 24 categories alive with tail mass 10.4%: the tail needs a source outside the loop.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`Synthetic-data collapse: category distribution at generation 0 versus generation ${generations} with ${pct(realMix, 0)} real data mixed in. Support ${collapseStart.support} to ${collapseEnd.support} categories, tail mass ${pct(collapseStart.tailMass)} to ${pct(collapseEnd.tailMass)}, entropy ${fmt(collapseStart.entropy, 2)} to ${fmt(collapseEnd.entropy, 2)} bits.`}>
          <text x="40" y="26" fontSize="12.5" fill="#334155">
            {`Gold outline = original distribution · solid = generation ${generations} (${pct(realMix, 0)} real mix) · right half = tail categories`}
          </text>
          {collapseEnd.distribution.map((p, i) => {
            const x = 60 + i * barW;
            const hNow = (p / maxP) * (H - 110);
            const hOrig = (collapse.original[i] / maxP) * (H - 110);
            const tail = i >= TOY.categories / 2;
            return (
              <g key={i}>
                <rect x={x + 1} y={H - 50 - hNow} width={barW - 3} height={Math.max(hNow, p > 0 ? 1.5 : 0)}
                  fill={tail ? '#e11d48' : '#2563eb'} opacity="0.85" />
                <rect x={x + 1} y={H - 50 - hOrig} width={barW - 3} height={hOrig}
                  fill="none" stroke="#b45309" strokeWidth="1.3" />
              </g>
            );
          })}
          <line x1={60 + (TOY.categories / 2) * barW} y1="44" x2={60 + (TOY.categories / 2) * barW} y2={H - 50}
            stroke="#94a3b8" strokeDasharray="4 4" />
          <text x="40" y={H - 14} fontSize="12.5" fill="#334155">
            {`Generation ${generations}: support ${collapseEnd.support}/${TOY.categories} categories, tail mass ${pct(collapseEnd.tailMass)} (was ${pct(collapseStart.tailMass)}), entropy ${fmt(collapseEnd.entropy, 2)} bits (was ${fmt(collapseStart.entropy, 2)}). Extinct categories cannot return without real data.`}
          </text>
        </svg>

        <ControlBench label="Curation bench">
          <Slider label="Dedup Jaccard threshold" value={dedupThreshold} min={0.2} max={1} step={0.01}
            onChange={setDedupThreshold} format={(v) => v.toFixed(2)}
            help="0.80 keeps paraphrase copies; 0.40 removes them." />
          <Slider label="Benchmark contamination" value={contaminationFraction} min={0} max={0.8} step={0.01}
            onChange={setContaminationFraction} format={(v) => pct(v, 0)}
            help="Share of items answered from memory." />
          <Slider label="Quality filter threshold" value={filterThreshold} min={0} max={0.9} step={0.01}
            onChange={setFilterThreshold} format={(v) => v.toFixed(2)}
            help="0.50 halves the tail; 0.70 keeps a tenth of it." />
          <Slider label="Synthetic generations" value={generations} min={0} max={15} step={1}
            onChange={(v) => setGenerations(Math.round(v))} format={(v) => `${Math.round(v)}`}
            help="Each generation trains on the previous output." />
          <Slider label="Real data mixed back in" value={realMix} min={0} max={0.6} step={0.01}
            onChange={setRealMix} format={(v) => pct(v, 0)}
            help="20% keeps every category alive at generation 10." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: 'MinHash estimates exact Jaccard, with priced error',
            value: lab.pairs.map((p) => `${p.label}: exact ${fmt(p.exact)}, MinHash ${fmt(p.estimate)} (SE ${fmt(p.stdErr)}), LSH candidate ${pct(p.lsh16x4)}`).join(' · '),
            detail: 'The probability that two MinHash minima agree is exactly the Jaccard similarity, so the agreeing fraction over 128 hashes is an unbiased estimate whose standard error peaks at J = 0.5 (0.044 here). That error is the price of not comparing full shingle sets: the paraphrase at exact 0.538 estimates 0.492, below a 0.5 dedup threshold it truly exceeds. LSH banding reshapes the same estimate into an S-curve -- 16 bands of 4 rows make near-duplicates (0.818) near-certain candidates and unrelated pairs (0.026) near-impossible, while the paraphrase sits on the slope at 75.5%. Band shape, not hash count alone, decides which similarities are even compared.',
          },
          {
            label: 'Dedup on the planted corpus: what the threshold keeps',
            value: `bench threshold ${dedupThreshold.toFixed(2)}: kept ${dedup.kept} of ${dedup.total}, removed ${dedup.removed} (${Object.entries(dedup.removedByKind).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'}), paraphrase copies kept ${dedup.keptParaphrases}; reference: 0.80 keeps ${lab.dedup80.kept}, 0.40 keeps ${lab.dedup40.kept} (exactly the unique set)`,
            detail: 'Greedy dedup in corpus order against kept documents: exact copies (J = 1) and near copies (J = 72/88 = 0.818) die at any sane threshold, paraphrase copies (J = 48/112 = 0.429) survive 0.8. Those survivors are not harmless: each one re-teaches its source document, weighting that content twice in gradient share while looking like fresh data in the token count. Lowering the threshold to 0.4 catches them here because planted pools are disjoint; on real text the same threshold starts deleting legitimately similar documents -- boilerplate-sharing pages, formulaic code, templated records -- which is why production dedup reports the similarity distribution, not just the removed count.',
          },
          {
            label: 'Contamination inflation and the decontamination residue',
            value: `bench contamination ${pct(bench.fraction, 0)}: expected score ${fmt(bench.expected)} vs true skill ${fmt(bench.trueSkill)} (inflation ${fmt(bench.inflation)}), one seeded ${bench.items}-item draw ${fmt(bench.seededScore)}; decontamination (90% sensitivity, 5% false positives) at 30% leaves residual ${pct(lab.cleaned.residualFraction)} and expected ${fmt(lab.cleaned.expected)}`,
            detail: 'Inflation is c(1 - skill): it is largest exactly when the model is weakest, so contamination flatters weak models most and compresses real differences between strong ones. The seeded draw (0.705 vs expected 0.720) is the second trap -- a 200-item benchmark has sampling noise of the same order as small contamination effects, so a cleaned score moving by a point proves little. Decontamination by n-gram overlap trades the two errors: stricter matching raises sensitivity and false positives together, shrinking the clean benchmark while the paraphrased leaks -- the ones overlap matching cannot see, exactly like paraphrase duplicates above -- remain.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Quality filter sweep: junk share against tail retention',
            value: lab.filterSweep.map((f) => `t=${f.threshold.toFixed(1)}: kept ${f.kept}, junk ${pct(f.junkShare)}, tail kept ${pct(f.tailRetained, 0)}, entropy ${fmt(f.topicEntropy, 2)} bits`).join(' · ')
              + `; bench t=${filterThreshold.toFixed(2)}: kept ${filter.kept}, junk ${pct(filter.junkShare)}, tail kept ${pct(filter.tailRetained, 0)}, topics ${filter.topicsKept}, entropy ${fmt(filter.topicEntropy, 2)} bits`,
            detail: 'The filter cannot distinguish rare-good from junk by score alone, because both look surprising to the scoring model. Mild filtering (0.3) is nearly free diversity-wise and even raises topic entropy from 3.81 to 3.89 bits by trimming concentrated junk; aggressive filtering (0.7) reaches zero junk by deleting 90% of the tail and 73% of the corpus. What is lost is not random: it is the rare topics, dialects, formats and edge cases the tail carried, which then fail at evaluation in ways aggregate loss hides. Report filter curves as junk share against tail retention, and audit what the removed slice contains before celebrating purity.',
          },
          {
            label: 'Repeated data is not fresh data',
            value: lab.repeats.map((r) => `${r.epochs} epochs: effective x${fmt(r.effectiveMultiplier)}, ${pct(r.valueRatio, 0)} of fresh`).join(' · ')
              + `; ceiling x${fmt(lab.repeats[0].ceiling, 1)} however many epochs`,
            detail: `With the disclosed decay ${TOY.repeatDecay} per extra epoch, the second epoch is worth half the first and the fourth an eighth: 4 epochs buy 1.875 effective multipliers against 4 for fresh tokens. The exact decay is a stand-in, but the shape is the measured one from repeated-data scaling -- returns saturate, and past a handful of epochs extra passes mostly memorise. This is the token-count illusion dedup protects against: a corpus with 40% duplicates (the planted one before dedup) reports 200 documents and teaches 120, and a scaling-law budget spent on its token count overbuys parameters for data that is not there.`,
          },
          {
            label: 'Synthetic collapse: sharpening plus finite samples kill the tail',
            value: `generation 10, no real mix: support ${lab.collapse.history[10].support}/${TOY.categories}, tail mass ${pct(lab.collapse.history[10].tailMass)}, entropy ${fmt(lab.collapse.history[10].entropy, 2)} bits; with 20% real mix: support ${lab.collapseMixed.history[10].support}, tail ${pct(lab.collapseMixed.history[10].tailMass)}, entropy ${fmt(lab.collapseMixed.history[10].entropy, 2)}; pure resampling control: support ${lab.collapsePureResample.history[10].support}, entropy ${fmt(lab.collapsePureResample.history[10].entropy, 2)}`,
            detail: 'Two mechanisms compound. Sharpening -- fit bias, truncation decoding, quality selection, all thinning rare categories a little each generation -- moves mass to the head geometrically. Finite sampling then makes the loss permanent: a category sampled zero times in 600 draws is extinct, and no later generation can reinvent it. The control matters: pure resampling at the same sample size keeps 21 of 24 categories and most of the entropy, so collapse is not sampling noise alone. Real data mixed back in is the structural fix because it reseeds the tail from outside the loop; verification and diversity selection help by fighting the sharpening term. Synthetic data from a stronger teacher, filtered by a verifier, is a different regime from a model recursively eating its own unfiltered output -- this toy prices the second.',
          },
        ]}
        />
        <Formula lines={[
          'Jaccard J = |A and B| / |A or B| over shingle sets; P(MinHash minima agree) = J, estimate SE = sqrt(J(1-J)/k)',
          'LSH banding: P(candidate) = 1 - (1 - J^r)^b for b bands of r rows -- an S-curve centred near (1/b)^(1/r)',
          'Contaminated score = c + (1 - c) x skill; inflation = c(1 - skill), largest for the weakest model',
          'Decontamination residue: c(1 - sensitivity) / [c(1 - sensitivity) + (1 - c)(1 - false-positive rate)]',
          'Quality filter: report junk share against tail retention and topic entropy, never purity alone',
          'Repeated data: effective multiplier = sum of decay^epoch, ceiling 1/(1 - decay); fresh tokens do not saturate this way',
          'Recursive synthetic: p -> sharpen(p) sampled finitely; zero count is extinction unless real data reseeds the tail',
        ]}
        />
        <Note tone="accent" label="Check" title="A team dedups at Jaccard 0.8, quality-filters aggressively until junk is near zero, decontaminates the benchmark by n-gram overlap, then trains generation after generation on the model's own filtered output to save data costs. Scores rise each generation while rare-topic performance quietly falls. Which three mechanisms in this lesson explain the pattern, and what measurement exposes each?">
          <p>{showAnswer
            ? 'First, paraphrase duplicates survive dedup at 0.8 (planted J = 0.429, MinHash estimate 0.492 against exact 0.538), so repeated content is weighted twice while token counts claim fresh data -- expose it with the similarity distribution of kept pairs, not the removed count. Second, the aggressive quality filter deletes the tail with the junk (at 0.7: junk 0%, tail retention 10%, topic entropy 2.85 vs 3.89 bits at a mild threshold), so rare topics are under-taught before synthetic data starts -- expose it with junk share against tail retention and an audit of the removed slice. Third, recursive synthetic training sharpens and then extinguishes rare categories (support 24 to 11, tail mass 15.2% to 2.7% in ten generations), while residual contamination after decontamination (4.3% here, expected score 0.617 vs true 0.600) keeps the headline score flattering the model -- expose it with support, tail mass and entropy per generation on a held-out real distribution, plus reported benchmark overlap fractions. The structural fixes match the mechanisms: lower or distribution-aware dedup, a diversity budget on filtering, real data mixed into every generation, and evaluation the training loop cannot touch.'
            : 'Ask what each stage cannot see: paraphrases, rare-good data, and categories sampled zero times.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../data-leakage-deep-dive">data leakage</a>{' '}
          (contamination inside a train/test split, and leak-safe preprocessing),{' '}
          <a href="../scaling-laws">scaling laws</a>{' '}
          (why fresh tokens and repeated tokens price differently in a compute budget), and{' '}
          <a href="../fine-tuning">fine-tuning</a>{' '}
          (where curated data, duplicates and eval leakage meet a trained model).
        </p>
      </Plate>
    </div>
  );
}
