import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  SHIPPED, birthdayFacts, buildCombinatoricsLab, combinations,
  countingFacts, pascalRow,
} from './combinatoricsModel.js';

const fmt = (v, d = 4) => v.toFixed(d);
const fmtInt = (v) => Number(v).toLocaleString('en-US');
const fmtBig = (v) => v.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export default function Combinatorics() {
  const lab = useMemo(buildCombinatoricsLab, []);
  const [n, setN] = useState(SHIPPED.n);
  const [k, setK] = useState(SHIPPED.k);
  const [balls, setBalls] = useState(SHIPPED.balls);
  const [boxes, setBoxes] = useState(SHIPPED.boxes);
  const [people, setPeople] = useState(SHIPPED.people);
  const [features, setFeatures] = useState(SHIPPED.features);
  const [showAnswer, setShowAnswer] = useState(false);

  const current = countingFacts({ n, k, balls, boxes, people, features });
  const shipped = lab.shipped;
  const birthdayCurve = useMemo(
    () => Array.from({ length: 59 }, (_, i) => birthdayFacts(i + 2)),
    [],
  );
  const pascalRows = useMemo(
    () => Array.from({ length: 15 }, (_, r) => pascalRow(r)),
    [],
  );
  const maxLog = Math.log2(Number(combinations(14, 7)));

  const bx = (p) => 70 + ((p - 2) / 58) * 580;
  const by = (v) => 30 + (1 - v) * 220;
  const pathOf = (key) => birthdayCurve
    .map((point, i) => `${i === 0 ? 'M' : 'L'}${bx(point.people).toFixed(1)},${by(point[key]).toFixed(1)}`)
    .join(' ');

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Combinatorics and counting: permutations against combinations with the exact k factorial overcount, Pascal triangle and lattice paths, stars and bars against distinct assignments, inclusion-exclusion derangements, pigeonhole guarantees, exact birthday product against its approximation, Stirling and entropy approximation errors measured, and hypothesis-class counting priced through a union bound"
        title="Order is a choice, overcounting is a bug"
        note="Exact toy, nothing simulated: counts are BigInt integers (P(20, 6) = 27,907,200 ordered selections against C(20, 6) = 38,760 unordered, ratio exactly 6! = 720), probabilities are exact products, and every approximation (birthday exponential, Stirling, entropy nH) is returned separately with its error measured against the exact value, never substituted for it. Shipped settings n = 20, k = 6, 10 balls into 4 boxes, 23 people, 20 features. Invalid inputs throw rather than clamp. Neighbours: probability-distributions (counts normalised into laws), conditional-probability (counting inside a restricted sample space), concentration-inequalities (the union bound that prices a counted class), entropy (the H in nH)."
      >
        <Steps items={[
          { title: 'The first question is whether order counts, and it costs exactly k!', body: `Choose ${SHIPPED.k} of ${SHIPPED.n} items. If the order of the chosen ${SHIPPED.k} matters (a podium, a password, a sequence), the count is P(20, 6) = 20 x 19 x 18 x 17 x 16 x 15 = ${fmtBig(shipped.ordered)}. If only the set matters (a committee, a hand, a feature subset), each set was counted once per ordering of its members, ${SHIPPED.k}! = ${fmtBig(shipped.orderFactor)} times, so the count is C(20, 6) = ${fmtBig(shipped.unordered)}. That division is the whole difference, and it is exact, not a correction factor: P(n, k) = C(n, k) x k! for every n and k, pinned in the tests. Poker is the same line: C(52, 5) = 2,598,960 hands against P(52, 5) = 311,875,200 ordered deals, 120x apart. Most counting bugs are this question answered wrong, or answered twice.`, pass: true },
          { title: 'Pascal, lattice paths and the binomial sum are one count in three costumes', body: `C(n, k) = C(n-1, k-1) + C(n-1, k): either item n is in the set or it is not. That recurrence builds Pascal's triangle below, and the same number counts lattice paths: ${fmtBig(shipped.unordered)} monotone paths from (0, 0) to (14, 6), choosing which 6 of the 20 steps go up. Summing a row counts every subset by size: sum_k C(20, k) = 2^20 = ${fmtBig(shipped.subsets)}, which is also the number of binary labelings of 20 items and, not coincidentally, the number of entries in a 1024 x 1024 attention matrix. Divide the row by 2^20 and counting becomes the binomial distribution of probability-distributions: a probability is a count with a denominator, which is why conditional-probability is counting inside a smaller room.`, pass: true },
          { title: 'Stars and bars: indistinguishable balls collapse the count', body: `Distribute ${SHIPPED.balls} indistinguishable balls into ${SHIPPED.boxes} distinguishable boxes, empties allowed: line up balls and ${SHIPPED.boxes - 1} dividers and choose the divider positions, C(13, 3) = ${fmtBig(shipped.stars)}. Make the balls distinct and each ball picks a box independently: 4^10 = ${fmtBig(shipped.distinct)}, about 3,666x more. Nothing about the boxes changed; what collapsed is the identity of the balls. This is the counting behind histograms, count vectors and bag-of-words: a document of 10 tokens over a 4-word vocabulary has 286 count vectors but 1,048,576 token sequences, and a model that sees only counts cannot tell the sequences apart. Ask what the representation forgets before counting what it can express.`, pass: true },
          { title: 'Inclusion-exclusion: add, subtract the overlaps, add back the triple', body: `Counting a union by adding set sizes counts overlaps twice. For three sets the repair alternates: |A or B or C| = |A|+|B|+|C| - |A and B| - |A and C| - |B and C| + |A and B and C|; with sizes 40, 35, 30, pairwise overlaps 15, 12, 10 and triple 5, the union is 73, not 105. Run the same alternation over the events "item i stays home" and you count derangements: !10 = 1,334,961 of 10! = 3,628,800 permutations move everything, probability 0.36787946, within 2.4e-8 of 1/e already at n = 10. The union bound in concentration-inequalities is inclusion-exclusion stopped after the first term: cheap, valid, and loose exactly by the overlaps it refused to subtract.`, pass: true },
          { title: 'Pigeonhole: a guarantee with no probability in it', body: `366 people, 365 birthdays: two share, with certainty, because some box holds at least ceil(366/365) = 2. Forcing a triple needs (3-1) x 365 + 1 = 731 people. The principle is trivial and load-bearing: it is why a hash table with more keys than buckets must collide, why 2^20 labelings cannot all be distinguished by fewer than 20 bits, and why the birthday probability below hits exactly 1 at 366 people rather than approaching it. A guarantee is a count that leaves no room, not a very confident estimate.`, pass: true },
          { title: 'Birthday: pairs grow quadratically, and the approximation underestimates', body: `With 23 people there are C(23, 2) = 253 pairs, each a chance to collide, and the exact product 1 - (365/365)(364/365)...(343/365) = ${fmt(lab.birthday23.exact, 5)} crosses one half; 22 people give ${fmt(lab.birthday22.exact, 5)}, so 23 is the exact threshold, not a rule of thumb. The textbook approximation 1 - exp(-253/365) = ${fmt(lab.birthday23.approx, 5)} underestimates by ${fmt(-lab.birthday23.approxError, 5)} (about 1.4% relative), and still underestimates at 50 people: exact ${fmt(lab.birthday50.exact, 5)} against approx ${fmt(lab.birthday50.approx, 5)}. The intuition to keep is the pair count: collisions scale with n^2, which is why hash collisions, near-duplicate records and attention pairs all arrive sooner than linear thinking expects.`, pass: true },
          { title: 'Stirling and entropy: approximations with measured price tags', body: `Factorials outgrow doubles quickly, so counting at scale runs on logarithms and approximations. Stirling, n! ~ sqrt(2 pi n) (n/e)^n, underestimates by 0.83% at n = 10, 0.42% at n = 20 and 0.083% at n = 100: the relative error falls like 1/(12n), so it is a priced tool, not a hope. The entropy form log2 C(n, k) ~ n H(k/n) is cruder: at C(100, 50) it claims 100 bits against the exact ${fmt(lab.entropy100.exactLog2, 2)} bits, overcounting by a factor ${fmt(lab.entropy100.entropyRatio, 2)}. The missing piece is the sqrt(2 pi n p (1-p)) term Stirling leaves behind; restoring it brings the ratio to ${fmt(lab.entropy100.refinedRatio, 4)}. At C(1000, 100) the raw entropy form overcounts ${fmt(lab.entropy1000.entropyRatio, 1)}x and the refined form lands at ${fmt(lab.entropy1000.refinedRatio, 4)}x. Entropy gives the exponent; the polynomial factor is real money at finite n.`, pass: true },
          { title: 'Counting hypothesis classes: exponential class, linear price', body: `All binary labelings of 20 features number 2^20 = ${fmtBig(shipped.hypothesis.labelings)} hypotheses. A union bound over the class (Hoeffding per hypothesis, two-sided, eps = 0.05, delta = 0.01) needs n = ${fmtInt(shipped.hypothesis.uniformN)} samples for uniform convergence, against ${fmtInt(shipped.hypothesis.singleN)} for one fixed hypothesis. The class is exponential and the price is not, because the count enters through its logarithm: each extra feature adds log 2 / (2 eps^2) = ${fmt(shipped.hypothesis.pricePerFeature, 1)} samples, so 100 features (2^100 labelings) cost n = ${fmtInt(lab.hypothesis100.uniformN)}. That one logarithm is the bridge from counting to generalization: what matters is log |H|, the description length of the class, and overfitting is what happens when the search spends it without paying. It is also why attention is quadratic: 1024 tokens make 1024^2 = 1,048,576 ordered pairs, counted before any of them is scored.`, pass: true },
        ]}
        />

        <svg viewBox="0 0 720 330" className="w-full" role="img"
          aria-label={`Pascal triangle rows 0 to 14, cell brightness by log2 of the binomial coefficient; row ${n} choose ${k} equals ${fmtBig(current.unordered)} against ${fmtBig(current.ordered)} ordered selections, a factor of ${fmtBig(current.orderFactor)}.`}>
          <text x="70" y="18" fontSize="12.5" fill="#334155">
            Pascal rows 0-14, brightness = log2 C(row, k); row sums are powers of two
          </text>
          {pascalRows.map((row, r) => row.map((value, j) => {
            const x = 360 + (j - r / 2) * 34;
            const y = 44 + r * 19;
            const t = Math.log2(Number(value)) / maxLog;
            const highlighted = r === Math.min(n, 14) && j === Math.min(k, r);
            return (
              <g key={`${r}-${j}`}>
                <rect x={x - 15} y={y - 8} width="30" height="16" rx="3"
                  fill={highlighted ? '#b45309' : '#0e7490'} opacity={highlighted ? 1 : 0.12 + 0.75 * t} />
                <text x={x} y={y + 4} fontSize="8.5" textAnchor="middle"
                  fill={highlighted || t > 0.55 ? '#ffffff' : '#334155'}>
                  {value.toString()}
                </text>
              </g>
            );
          }))}
          <text x="70" y="322" fontSize="11" fill="#64748b">
            Highlighted cell: C({Math.min(n, 14)}, {Math.min(k, Math.min(n, 14))}) on the displayed rows; readouts use the full n = {n}, k = {k}.
          </text>
        </svg>

        <svg viewBox="0 0 720 290" className="w-full" role="img"
          aria-label={`Birthday collision probability against people: exact product crosses one half at 23 people (${fmt(lab.birthday23.exact, 4)}), the exponential approximation reads ${fmt(lab.birthday23.approx, 4)} there and underestimates throughout; at ${people} people exact is ${fmt(current.birthday.exact, 4)}.`}>
          {[0, 0.25, 0.5, 0.75, 1].map((v) => (
            <g key={v}>
              <line x1="70" x2="650" y1={by(v)} y2={by(v)} stroke="#e2e8f0" />
              <text x="62" y={by(v) + 4} fontSize="11" fill="#64748b" textAnchor="end">{v}</text>
            </g>
          ))}
          {[2, 23, 40, 60].map((p) => (
            <text key={p} x={bx(p)} y="272" fontSize="11" fill="#64748b" textAnchor="middle">{p} people</text>
          ))}
          <path d={pathOf('approx')} fill="none" stroke="#9333ea" strokeWidth="1.8" strokeDasharray="6 3" />
          <path d={pathOf('exact')} fill="none" stroke="#b45309" strokeWidth="2.6" />
          <line x1={bx(people)} x2={bx(people)} y1="30" y2="250" stroke="#b45309" strokeDasharray="3 3" />
          <circle cx={bx(people)} cy={by(current.birthday.exact)} r="4.5" fill="#b45309" />
          <text x="70" y="18" fontSize="12.5" fill="#334155">
            Birthday collision: exact product (amber) vs 1 - exp(-pairs/365) (purple dashed)
          </text>
          <text x="470" y="282" fontSize="11" fill="#334155">approximation underestimates at every crowd size shown</text>
        </svg>

        <ControlBench label="Counting bench">
          <Slider label="Items n" value={n} min={5} max={50} step={1}
            onChange={(v) => { setN(v); if (k > v) setK(v); }} format={(v) => fmt(v, 0)}
            help="Pool size. Subsets 2^n and the Pascal row sum move with it." />
          <Slider label="Chosen k" value={k} min={0} max={20} step={1}
            onChange={(v) => setK(Math.min(v, n))} format={(v) => fmt(v, 0)}
            help="Selection size. The ordered/unordered ratio is exactly k!." />
          <Slider label="Balls (indistinguishable)" value={balls} min={0} max={20} step={1}
            onChange={setBalls} format={(v) => fmt(v, 0)}
            help="Stars and bars against distinct-ball assignments." />
          <Slider label="Boxes" value={boxes} min={1} max={8} step={1}
            onChange={setBoxes} format={(v) => fmt(v, 0)}
            help="Distinguishable boxes, empties allowed." />
          <Slider label="People (birthday)" value={people} min={2} max={60} step={1}
            onChange={setPeople} format={(v) => fmt(v, 0)}
            help="Exact product against the exponential approximation." />
          <Slider label="Features d (labelings 2^d)" value={features} min={0} max={100} step={1}
            onChange={setFeatures} format={(v) => fmt(v, 0)}
            help="Hypothesis class size; watch the union-bound sample price grow linearly." />
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `Order at n = ${n}, k = ${k}`,
            value: `ordered P = ${fmtBig(current.ordered)}; unordered C = ${fmtBig(current.unordered)}; ratio exactly k! = ${fmtBig(current.orderFactor)}; subsets 2^${n} = ${fmtBig(current.subsets)}`,
            detail: 'Same selection, two questions. Dividing by k! is not a fudge factor; each set has exactly k! orderings.',
          },
          {
            label: `${balls} balls into ${boxes} boxes`,
            value: `indistinguishable C(${balls + boxes - 1}, ${boxes - 1}) = ${fmtBig(current.stars)}; distinct ${boxes}^${balls} = ${fmtBig(current.distinct)}`,
            detail: 'What the representation forgets (ball identity) is what collapses the count, as in count vectors and histograms.',
          },
          {
            label: `Birthday at ${people} people (${current.birthday.pairs} pairs)`,
            value: `exact ${fmt(current.birthday.exact, 5)}; approximation ${fmt(current.birthday.approx, 5)}; error ${fmt(current.birthday.approxError, 5)} (underestimates)`,
            detail: 'Pairs grow quadratically; the threshold for one half is exactly 23 people, 22 gives 0.47570.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Inclusion-exclusion and pigeonhole (shipped)',
            value: `derangements !10 = 1,334,961, probability ${fmt(lab.derangement10, 8)} vs 1/e = ${fmt(1 / Math.E, 8)}; 366 people force a shared birthday, 731 force a triple`,
            detail: 'Alternating sums repair double counting; pigeonhole is a guarantee, not an estimate.',
          },
          {
            label: 'Approximation price tags',
            value: `Stirling at n = ${current.stirling.n}: ratio ${fmt(current.stirling.ratio, 6)} (${fmt(current.stirling.relativeError * 100, 3)}%); entropy nH at C(100, 50) overcounts ${fmt(lab.entropy100.entropyRatio, 2)}x, refined ${fmt(lab.entropy100.refinedRatio, 4)}x`,
            detail: 'Approximations are tools with measured errors. The sqrt term is the difference between exponent and count.',
          },
          {
            label: `Hypothesis counting at d = ${features}`,
            value: `labelings 2^${features} = ${fmtBig(current.hypothesis.labelings)}; uniform n = ${fmtInt(current.hypothesis.uniformN)} vs single-hypothesis ${fmtInt(current.hypothesis.singleN)} at eps = 0.05, delta = 0.01; attention pairs at 1024 tokens = 1,048,576`,
            detail: 'Exponential class, linear price: the count enters through log |H|. Each feature adds about 138.6 samples.',
          },
        ]}
        />
        <Formula lines={[
          'Ordered: P(n, k) = n!/(n-k)! = 27,907,200 shipped; unordered: C(n, k) = P(n, k)/k! = 38,760; ratio exactly k! = 720',
          'Pascal: C(n, k) = C(n-1, k-1) + C(n-1, k); row sum sum_k C(n, k) = 2^n = 1,048,576 at n = 20; lattice paths to (14, 6) = C(20, 6)',
          'Stars and bars: C(balls + boxes - 1, boxes - 1) = C(13, 3) = 286 indistinguishable vs boxes^balls = 4^10 = 1,048,576 distinct',
          'Inclusion-exclusion: |A or B or C| = singles - pairs + triple (73 on the worked counts); derangements !n = sum_j (-1)^j C(n, j)(n-j)!, !10/10! = 0.36787946',
          'Pigeonhole: some box holds at least ceil(items/boxes); load L forced at (L-1) x boxes + 1 items (366 for a pair, 731 for a triple)',
          'Birthday exact: 1 - prod_{i<people} (365-i)/365 = 0.50730 at 23; approx 1 - exp(-C(people,2)/365) = 0.50000, underestimates by 0.00730',
          'Stirling: n! ~ sqrt(2 pi n)(n/e)^n, ratio 0.995842 at n = 20 (-0.42%), error ~ 1/(12n); log2 C(n,k) ~ n H(k/n) - (1/2) log2(2 pi n p (1-p))',
          'Hypothesis counting: |H| = 2^d labelings; uniform n >= log(2|H|/delta)/(2 eps^2) = 3,833 at d = 20, eps = 0.05, delta = 0.01; price 138.6 samples per feature',
        ]}
        />
        <Note tone="accent" label="Check" title="A team counts 20 candidate features, tries every subset, and reports the best subset's validation score as if one model had been tested. How many models were actually compared, and what does the counting say the honest sample price is?">
          <p>{showAnswer
            ? 'Every subset is a hypothesis: 2^20 = 1,048,576 of them, the same count as all binary labelings of 20 features. Reporting the winner at single-model confidence spends a million-model search at a one-model price. The union-bound repair is logarithmic, not ruinous: at eps = 0.05, delta = 0.01 the uniform guarantee needs n = 3,833 against 1,060 for one fixed subset, about 138.6 extra samples per feature searched. Count the class first, then decide whether the data can pay for the search, or shrink the class before looking.'
            : 'Count the subsets first. Then ask what a union bound over that class costs, and whether the cost is exponential or logarithmic in the count.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../probability-distributions">probability distributions</a>{' '}
          (counts normalised into laws),{' '}
          <a href="../conditional-probability">conditional probability</a>{' '}
          (counting inside a restricted sample space),{' '}
          <a href="../concentration-inequalities">concentration inequalities</a>{' '}
          (the union bound that prices a counted class), and{' '}
          <a href="../overfitting">overfitting</a>{' '}
          (what searching a large class without paying looks like).
        </p>
      </Plate>
    </div>
  );
}
