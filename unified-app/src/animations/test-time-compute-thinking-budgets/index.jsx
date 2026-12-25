import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  CLASSES,
  adaptiveBudget,
  allocationSweep,
  correlatedAttempts,
  parallelStrategies,
  paretoPoints,
  serialAccuracy,
  serialCurve,
  trainingAmortisation,
} from './ttcModel';

const pct = (x, digits = 1) => `${(x * 100).toFixed(digits)}%`;
const tokens = (x) => `${Math.round(x).toLocaleString()} tokens`;

export default function TestTimeComputeThinkingBudgets() {
  const [budgetPow, setBudgetPow] = useState(13); // 8192
  const [dPrime, setDPrime] = useState(1.5);
  const [samplesPow, setSamplesPow] = useState(4); // 16
  const [signal, setSignal] = useState(0.8);
  const [kappa, setKappa] = useState(2);
  const [queriesPow, setQueriesPow] = useState(8); // 100M

  const budget = 2 ** budgetPow;
  const samples = 2 ** samplesPow;
  const sweep = useMemo(() => allocationSweep({ budget, dPrime }), [budget, dPrime]);
  const split = useMemo(
    () => parallelStrategies({ budget, samples, dPrime }),
    [budget, samples, dPrime],
  );
  const serial = useMemo(() => serialAccuracy(budget), [budget]);
  const curve = useMemo(() => serialCurve(), []);
  const adaptive = useMemo(
    () => adaptiveBudget({ budget: 2048, signalAccuracy: signal }),
    [signal],
  );
  const correlated = useMemo(
    () => correlatedAttempts({ p: 0.35, samples: 16, kappa }),
    [kappa],
  );
  const frontier = useMemo(
    () => paretoPoints({ dPrime }).filter((p) => !p.dominated)
      .sort((a, b) => a.latencyTokens - b.latencyTokens),
    [dPrime],
  );
  const amortisation = useMemo(() => trainingAmortisation({}), []);
  const queries = 10 ** queriesPow;
  const totals = amortisation.totalAt(queries);

  return (
    <div className="space-y-6">
      <Plate
        label="The allocation problem"
        title="One budget, three ways to spend it — and the best split is in the middle"
        note="Test-time compute is a budget allocation problem, not a dial that only turns one way. The same tokens can go into one long serial attempt, many short parallel attempts settled by majority vote, or parallel attempts settled by a verifier. Below, every strategy spends exactly the same total tokens on a planted population — half easy problems, 35% medium, 15% hard, each with its own accuracy-versus-length curve, labelled as a stand-in for a real model. Majority sees only answer counts, the verifier sees only scores, and neither ever sees correctness. The oracle row is pass@N: whether a correct answer exists among the attempts. No deployable selector reaches it; the gap between oracle and verifier is the price of not knowing which attempt worked."
      >
        <Formula lines={[
          'budget B = N attempts × length L        (every row spends the same B)',
          'oracle pass@N = 1 − (1 − p)^N           (a bound, not a strategy)',
          'verifier pays 64 tokens per candidate out of B — selection is not free',
        ]} />
        <ControlBench label="Budget and verifier strength">
          <Slider label="Total budget per problem" value={budgetPow} min={10} max={15} step={1} onChange={setBudgetPow} format={() => tokens(budget)} />
          <Slider label="Verifier separation d′" value={dPrime} min={0} max={3} step={0.25} onChange={setDPrime} format={(v) => v.toFixed(2)} help="0 = coin flip, 1.5 = decent reward model, 3 = near-perfect checker" />
        </ControlBench>
        {sweep.rows.map((row) => (
          <BarTrack
            key={`maj-${row.samples}`}
            label={row.samples === 1
              ? `Serial 1×${row.length.toLocaleString()}`
              : `Majority ${row.samples}×${Math.round(row.length).toLocaleString()}`}
            value={pct(row.majority.accuracy)}
            width={row.majority.accuracy * 100}
            tone={row.samples === sweep.bestMajority.samples ? 'warning' : 'accent'}
          />
        ))}
        {sweep.rows.filter((row) => row.samples > 1).map((row) => (
          <BarTrack
            key={`ver-${row.samples}`}
            label={`Verifier ${row.samples}×${Math.round(row.verifier.length).toLocaleString()} (+ scoring)`}
            value={pct(row.verifier.accuracy)}
            width={row.verifier.accuracy * 100}
            tone={row.samples === sweep.bestVerifier.samples ? 'warning' : 'accent'}
          />
        ))}
        <Readouts
          items={[
            { label: 'Serial', value: pct(serial.accuracy), detail: `one ${tokens(budget)} attempt; latency is the full budget` },
            { label: 'Best majority split', value: `${sweep.bestMajority.samples} attempts · ${pct(sweep.bestMajority.majority.accuracy)}`, detail: 'more, shorter attempts eventually starve each attempt' },
            { label: 'Best verifier split', value: `${sweep.bestVerifier.samples} attempts · ${pct(sweep.bestVerifier.verifier.accuracy)}`, detail: `oracle at that split is ${pct(sweep.bestVerifier.oracle.accuracy)} — selection leaves the rest` },
          ]}
        />
        <Note label="Why the optimum is interior">
          Splitting buys independent chances but shortens each
          attempt, and short attempts on medium and hard problems
          are often wrong in the same way. At 8,192 tokens the best
          majority split is 4 attempts and the best verifier split
          is also 4; 32 attempts of 256 tokens are worse than one
          serial attempt under majority, despite identical cost.
          Which split wins moves with the budget and with verifier
          quality — at d′ = 0 the verifier rows collapse to the
          single-attempt rate, exactly.
        </Note>
      </Plate>

      <Plate
        label="Majority vs verifier"
        title="Majority amplifies the most common answer, right or wrong"
        note="Majority voting works when the correct answer is the single most likely answer. On hard problems it usually is not: wrong attempts concentrate on one attractive wrong answer, so more votes entrench it. A verifier with any real separation does not care which answer is popular, only which looks right, so it keeps helping exactly where majority collapses. The per-class rows below use one split of the current budget; watch the hard row as attempts multiply."
      >
        <ControlBench label="Split">
          <Slider label="Parallel attempts" value={samplesPow} min={1} max={5} step={1} onChange={setSamplesPow} format={() => `${samples} × ${Math.round(split.length).toLocaleString()} tokens`} />
        </ControlBench>
        {CLASSES.map((cls, i) => (
          <BarTrack
            key={`maj-${cls.id}`}
            label={`${cls.label} (${pct(cls.weight, 0)} of problems) — majority`}
            value={pct(split.majority.perClass[i])}
            width={split.majority.perClass[i] * 100}
          />
        ))}
        {CLASSES.map((cls, i) => (
          <BarTrack
            key={`ver-${cls.id}`}
            label={`${cls.label} — verifier`}
            value={pct(split.verifier.perClass[i])}
            width={split.verifier.perClass[i] * 100}
            tone="warning"
          />
        ))}
        <Readouts
          items={[
            { label: 'Majority overall', value: pct(split.majority.accuracy), detail: `latency ${tokens(split.majority.latencyTokens)} at 4-way concurrency` },
            { label: 'Verifier overall', value: pct(split.verifier.accuracy), detail: `latency ${tokens(split.verifier.latencyTokens)} including scoring` },
            { label: 'Oracle overall', value: pct(split.oracle.accuracy), detail: 'a correct attempt exists; nobody can point at it for free' },
          ]}
        />
        <Note label="The failure mode">
          At 16 attempts of 512 tokens, majority solves essentially
          every easy problem and about 6% of hard ones — worse than
          a single 512-token attempt's 18%, because the leading
          wrong answer outvotes the truth. Reporting only the
          aggregate hides this: the easy half carries the average
          while the hard tail, usually the part anyone cares about,
          goes backwards.
        </Note>
      </Plate>

      <Plate
        label="Serial length"
        title="Thinking longer helps until it starts talking itself out of the answer"
        note="Serial compute has its own curve per difficulty. Easy problems peak early and then degrade — extra tokens become second-guessing. Hard problems keep improving far longer. The mixture peaks near 8,192 tokens in this planted population and then falls, even though the hard class is still improving: half the population is easy, and overthinking them costs more than the hard gains return. A single global thinking budget is therefore wrong for at least two of the three classes at any setting."
      >
        {curve.rows.map((row) => (
          <BarTrack
            key={row.length}
            label={`Serial ${row.length.toLocaleString()} tokens — easy ${pct(row.perClass[0], 0)}, medium ${pct(row.perClass[1], 0)}, hard ${pct(row.perClass[2], 0)}`}
            value={pct(row.accuracy)}
            width={row.accuracy * 100}
            tone={row.length === curve.peak.length ? 'warning' : 'accent'}
          />
        ))}
        <Readouts
          items={[
            { label: 'Mixture peak', value: `${curve.peak.length.toLocaleString()} tokens · ${pct(curve.peak.accuracy)}`, detail: 'past this, aggregate accuracy falls as length grows' },
            { label: 'At 65,536 tokens', value: pct(curve.rows[curve.rows.length - 1].accuracy), detail: 'eight times the peak budget, worse than 1,024 tokens overall' },
            { label: 'Easy class at 32,768', value: pct(curve.rows[7].perClass[0]), detail: 'from 87% at its 1,024-token peak — pure overthinking loss' },
          ]}
        />
      </Plate>

      <Plate
        label="Adaptive budgets"
        title="Spend where the problem is hard — if you can tell"
        note="A fixed budget wastes tokens on easy problems and starves hard ones. An adaptive policy first reads a difficulty signal — a router, a probe attempt, the model's own uncertainty — then chooses a length per problem. Below, lengths are optimised exactly under a 2,048-token expected budget for three information levels: no signal (fixed), a noisy signal that names the true class with the slider's probability, and an oracle that knows the class, which no deployed system has. The signal never sees correctness, only difficulty."
      >
        <ControlBench label="Signal quality">
          <Slider label="Signal names the true class" value={signal} min={0.34} max={1} step={0.02} onChange={setSignal} format={(v) => pct(v, 0)} help="34% is near-chance for three classes" />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Fixed 2,048 for everyone', value: pct(adaptive.fixed.accuracy), detail: 'expected spend 2,048 tokens' },
            { label: 'Adaptive lengths', value: pct(adaptive.adaptive.accuracy), detail: `${adaptive.adaptive.lengths.map((l) => l.toLocaleString()).join(' / ')} by signalled class, expected ${tokens(adaptive.adaptive.expectedTokens)}` },
            { label: 'Difficulty oracle (bound)', value: pct(adaptive.oracle.accuracy), detail: `${adaptive.oracle.lengths.map((l) => l.toLocaleString()).join(' / ')} by true class, expected ${tokens(adaptive.oracle.expectedTokens)}` },
          ]}
        />
        <Note label="Two free lunches, both bounded">
          The oracle spends fewer tokens than the fixed policy and
          scores higher, because shortening easy problems below
          their overthinking point is a gain, not a saving. The
          noisy signal captures most of that at 80% accuracy. At
          near-chance signal quality the adaptive policy correctly
          degenerates to the fixed one — a router that cannot tell
          difficulty should not be allowed to move the budget.
        </Note>
      </Plate>

      <Plate
        label="Correlation"
        title="Attempts are not independent, and pass@N notices first"
        note="Every formula above treats attempts on one problem as independent. They share the model, the prompt and usually the misconception, so each problem has its own success rate and attempts correlate through it. Below, a problem's rate is drawn from a Beta distribution with mean 35% and concentration κ — small κ means problems are mostly hopeless or mostly solved, large κ recovers independence — and pass@16 and majority are exact beta-binomial sums."
      >
        <ControlBench label="Correlation">
          <Slider label="Concentration κ" value={kappa} min={0.5} max={50} step={0.5} onChange={setKappa} format={(v) => v.toFixed(1)} help="κ = 2 is strongly correlated; κ = 50 is near-independent" />
        </ControlBench>
        <Readouts
          items={[
            { label: 'pass@16, correlated', value: pct(correlated.pass), detail: `independence promises ${pct(correlated.independentPass)}` },
            { label: 'Majority of 16, correlated', value: pct(correlated.majority), detail: `independence gives ${pct(correlated.independentMajority)}; single attempt is 35%` },
            { label: 'What correlation does', value: 'kills coverage', detail: 'extra attempts resample the same misconception on hopeless problems' },
          ]}
        />
        <Note label="Read pass@k sceptically">
          Independence turns a 35% attempt into a 99.9% pass@16.
          With realistic correlation the same arithmetic gives
          about 85% at κ = 2, and the missing 15% is concentrated
          on exactly the problems extra samples were bought for.
          Diversity — temperature, prompts, tools, a different
          model — is what purchases independence; sample count
          alone does not.
        </Note>
      </Plate>

      <Plate
        label="Cost, latency, training"
        title="Parallel compute buys latency back; training buys it once"
        note="Serial and parallel strategies can cost the same tokens while differing eightfold in latency, because parallel attempts run at once. The frontier below is accuracy against latency in sequential-token units at 4-way concurrency, across budgets; dominated strategies — slower and no more accurate than another row — are removed. Separately, test-time compute competes with training a larger model: training is paid once, the inference premium is paid per query forever, so the right answer flips with query volume."
      >
        {frontier.map((point) => (
          <BarTrack
            key={point.label}
            label={`${point.label} — budget ${point.budget.toLocaleString()}, latency ${tokens(point.latencyTokens)}`}
            value={pct(point.accuracy)}
            width={point.accuracy * 100}
            tone={point.strategy === 'verifier' ? 'warning' : 'accent'}
          />
        ))}
        <ControlBench label="Query volume">
          <Slider label="Queries served" value={queriesPow} min={5} max={10} step={0.5} onChange={setQueriesPow} format={() => queries.toLocaleString()} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Small model + test-time compute', value: `${(totals.inferenceRoute / 1e12).toFixed(2)}T token-equiv.`, detail: '8,192 tokens per query, no extra training' },
            { label: 'Larger trained model', value: `${(totals.trainingRoute / 1e12).toFixed(2)}T token-equiv.`, detail: '2T extra training tokens once, then 1,024 per query' },
            { label: 'Breakeven', value: `${Math.round(amortisation.breakevenQueries / 1e6)}M queries`, detail: 'below it inference compute is cheaper; above it training wins' },
          ]}
        />
        <NoteRow>
          <Note label="Check question">
            A vendor reports pass@64 of 99% and majority-of-64
            accuracy of 61% on the same benchmark. Which number
            describes their deployed system, and what is missing?
            The 61% — pass@64 is an oracle bound that assumes
            someone can identify the correct attempt. What is
            missing is a selector: a verifier strong enough, and
            cheap enough, to close the gap at the same budget.
          </Note>
          <Note label="Sources and cluster">
            Allocation by difficulty and the serial/parallel
            tradeoff follow Snell et al., Scaling LLM Test-Time
            Compute Optimally (arXiv:2408.03314); provable
            best-of-N behaviour under explicit assumptions is in
            arXiv:2411.19477. Cluster:{' '}
            <a className="font-bold underline" href="/animation/frontier-evaluation-safety">Frontier evaluation safety</a> ·{' '}
            <a className="font-bold underline" href="/animation/tool-using-reasoning-models">Tool-using reasoning models</a> ·{' '}
            <a className="font-bold underline" href="/animation/agentic-coding-systems">Agentic coding systems</a> ·{' '}
            <a className="font-bold underline" href="/animation/efficient-llm-serving">Efficient LLM serving</a> ·{' '}
            <a className="font-bold underline" href="/animation/reasoning-rlvr-grpo">Reasoning RLVR / GRPO</a>
          </Note>
        </NoteRow>
      </Plate>

      <AssessmentPanel lessonId="test-time-compute-thinking-budgets" title="Test-time compute check" />
    </div>
  );
}
