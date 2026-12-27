import React, { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  multipleComparisons,
  nullPValueDistribution,
  optionalStopping,
  requiredSampleSize,
  winnersCurse,
} from './hypothesisModel.js';

function Row({ label, value, note }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-2 last:border-0">
      <span className="text-sm text-slate-700">{label}</span>
      <span className="font-mono text-sm font-bold text-slate-950">{value}</span>
      {note ? <span className="w-full text-xs leading-5 text-slate-500">{note}</span> : null}
    </div>
  );
}

function Buttons({ label, options, value, onChange, format }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          className={`rounded-lg border px-3 py-1.5 text-sm font-bold ${option === value ? 'border-rose-700 bg-rose-700 text-white' : 'border-slate-300 text-slate-700'}`}
        >
          {format(option)}
        </button>
      ))}
    </div>
  );
}

const TEST_COUNTS = [1, 5, 10, 20, 50, 100];
const LOOK_COUNTS = [1, 2, 5, 10, 20, 50];
const TRUE_EFFECTS = [0.5, 1, 1.5, 2, 2.8];
const pct = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;

export default function TestingAuditLab() {
  const [tests, setTests] = useState(20);
  const [looks, setLooks] = useState(10);
  const [trueEffectSe, setTrueEffectSe] = useState(1);
  const [showAnswer, setShowAnswer] = useState(false);

  const nullP = useMemo(() => nullPValueDistribution(), []);
  const multiplicity = useMemo(() => multipleComparisons({ tests }), [tests]);
  const peeking = useMemo(() => optionalStopping({ looks }), [looks]);
  const curse = useMemo(() => winnersCurse({ trueEffectSe }), [trueEffectSe]);
  const sampleSizes = useMemo(() => ({
    effect5: requiredSampleSize({ effect: 5, noiseSd: 18 }),
    effect25: requiredSampleSize({ effect: 2.5, noiseSd: 18 }),
  }), []);

  return (
    <section className="rounded-lg border border-rose-200 bg-white p-5">
      <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-rose-700">
        <AlertTriangle size={15} /> Testing audit
      </p>
      <h3 className="mt-1 text-xl font-black text-slate-950">Alpha is a budget: tests, looks and selection spend it.</h3>
      <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
        The panels above price one honest test. This plate prices the habits around it: many tests,
        repeated peeking, and publishing only the significant estimates. Exact where a formula
        exists, seeded simulation where it does not, and labelled either way.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 p-4">
          <p className="text-sm font-bold text-slate-800">Under a true null, p is uniform — exactly</p>
          <Row
            label="Seeded null draws with p below 0.05"
            value={pct(nullP.shareBelowAlpha, 2)}
            note={`4,000 seeded draws. The exact value is 5.00%: P(p ≤ t) = t for every t, so p = 0.04 is no more "almost an effect" than p = 0.96 is "almost proof of nothing".`}
          />
          <Row
            label="Share of p in each decile"
            value={`${pct(Math.min(...nullP.decileShares))}–${pct(Math.max(...nullP.decileShares))}`}
            note="Every decile holds about a tenth of null p-values. A pile-up near zero in a literature means real effects, selection, or both — never a property of honest null tests."
          />
          <Row
            label="Required n, effect 5 pts, noise 18, 80% power"
            value={sampleSizes.effect5.toLocaleString()}
            note={`Halve the effect worth detecting to 2.5 pts and n becomes ${sampleSizes.effect25.toLocaleString()} — four times the data for half the effect. Sample size buys sensitivity at a quadratic price.`}
          />
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <Buttons label="Number of tests" options={TEST_COUNTS} value={tests} onChange={setTests} format={(n) => `${n} tests`} />
          <div className="mt-2">
            <Row
              label="Chance of at least one false positive"
              value={pct(multiplicity.familyWiseError)}
              note={`${tests} independent true-null tests at 5% each. Twenty tests already make a false "discovery" more likely than not.`}
            />
            <Row
              label="Expected false positives"
              value={multiplicity.expectedFalsePositives.toFixed(2)}
              note="Expectation needs no independence: it is tests × alpha even when tests are correlated. The family-wise rate above does assume independence."
            />
            <Row
              label="Bonferroni per-test alpha"
              value={multiplicity.bonferroniAlpha.toFixed(4)}
              note={`Sharing alpha equally caps the family-wise rate at 5% for any dependence. Šidák (${multiplicity.sidakAlpha.toFixed(4)}) is exact only under independence and barely less strict.`}
            />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <Buttons label="Number of looks" options={LOOK_COUNTS} value={looks} onChange={setLooks} format={(n) => `${n} looks`} />
          <div className="mt-2">
            <Row
              label="Ever significant under a true null"
              value={pct(peeking.everSignificantShare)}
              note={`Seeded simulation, 20,000 runs, testing the accumulating z at ${looks} equally spaced looks and stopping at the first p below 0.05. The nominal rate is 5%; peeking spends it repeatedly.`}
            />
            <Row
              label="Same habit, one predeclared look"
              value="5.0%"
              note="One look is the contract alpha was priced for. Sequential boundaries exist to peek honestly — the sequential-testing lesson owns them; the naive habit is what is priced here."
            />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 p-4">
          <Buttons label="True effect in standard errors" options={TRUE_EFFECTS} value={trueEffectSe} onChange={setTrueEffectSe} format={(d) => `true ${d} SE`} />
          <div className="mt-2">
            <Row
              label="Power at this true effect"
              value={pct(curse.power)}
              note="Exact normal power for a two-sided 5% test. A true effect of 2.8 standard errors is the usual 80% design point."
            />
            <Row
              label="Average significant estimate"
              value={`${curse.expectedAbsGivenSignificant.toFixed(2)} SE`}
              note={`Exact truncated-normal mean. Conditioning on significance selects the lucky draws, so published estimates average ${curse.exaggeration.toFixed(2)}× the true ${trueEffectSe} SE — the winner's curse. Low power does not just miss effects, it inflates the ones it finds.`}
            />
            <Row
              label="Significant but wrong sign"
              value={pct(curse.signErrorShare, 2)}
              note="Share of significant results pointing the opposite way from the true effect. At half a standard error of true effect this is about one in eleven."
            />
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-slate-200 p-4">
        <p className="text-sm font-bold text-slate-800">Check: a study with 17% power reports a significant effect of 2.5 SE. What is the best guess of the true effect?</p>
        {showAnswer ? (
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Smaller than 2.5 SE, likely near 1 SE: at a true 1 SE, power is 17% and significant
            estimates average 2.49 SE. The significance filter, not dishonesty, inflates the
            number — which is why replications of low-powered findings shrink.
          </p>
        ) : (
          <button type="button" className="mt-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-bold text-slate-700" onClick={() => setShowAnswer(true)}>
            Show answer
          </button>
        )}
      </div>
    </section>
  );
}
