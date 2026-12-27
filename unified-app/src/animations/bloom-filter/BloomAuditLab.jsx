import React, { useMemo, useState } from 'react';
import { adversarialSearch, cacheAudit, countingOverflow, optimalHashCount, saturationAtLoad, setOperationAudit } from './bloomFilterModel.js';

const pct = (x, d = 2) => `${(100 * x).toFixed(d)}%`;

export default function BloomAuditLab() {
  const [load, setLoad] = useState(2);
  const sat = saturationAtLoad({ loadMultiple: load });
  const design = saturationAtLoad({ loadMultiple: 1 });
  const opt = optimalHashCount(10000, 1000);
  const overflow = countingOverflow();
  const sets = useMemo(() => setOperationAudit(), []);
  const attack = useMemo(() => adversarialSearch(), []);
  const cache = useMemo(() => cacheAudit(), []);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="text-sm font-black uppercase tracking-wide text-slate-500">Filter audit</div>
      <h2 className="mt-1 text-xl font-black text-slate-950">Saturation is the price, and attackers can shop for it</h2>
      <p className="mt-2 text-sm leading-6 text-slate-700">
        At 10 bits per item the continuous optimum is k = {opt.continuous.toFixed(2)}, so k = {opt.k} gives {pct(opt.rate)} false positives.
        More hashes are not safer: k = 1 gives 9.52%, k = 15 gives 2.27%. The optimum is where about half the bits are set.
      </p>
      <label className="mt-4 block text-sm font-bold text-slate-700">
        Load versus design capacity: {load.toFixed(1)}×
        <input className="mt-1 w-full accent-indigo-600" type="range" min="0.5" max="4" step="0.5" value={load} onChange={(e) => setLoad(Number(e.target.value))} />
      </label>
      <p className="text-sm leading-6 text-slate-700">
        Fill {pct(sat.fill, 1)}, false positives {pct(sat.rate)} — versus {pct(design.rate)} at design load.
        Twice the items is not twice the error; it is about 17×. At 4× load the rate reaches 64.5%, and at 10×, 99.4%: a saturated filter says yes to almost everything.
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <strong>Union works, intersection does not.</strong> OR-ing two half-full filters with the same size and hashes is exactly the union,
          but fill rises to {pct(sets.unionFill, 0)} and false positives to {pct(sets.unionRate, 1)}. AND-ing gives fill {pct(sets.intersectionFill, 0)};
          a random item passes only {pct(sets.randomIntersectionRate, 4)}, yet an item in just one set passes {pct(sets.memberOfOneOnlyRate)} of the time.
          AND is not a true intersection filter.
        </div>
        <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <strong>Counting deletion has edges.</strong> Four-bit counters cost 4× the memory. Insert one item {20} times and delete it {15} times:
          {' '}{overflow.remaining} copies remain, but the capped counter reads {overflow.stored} — a false negative. Deleting an item never inserted can do the same damage.
        </div>
        <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <strong>False positives are findable.</strong> With known hashes, an attacker tests candidates offline. In this seeded filter
          (1,000 bits, 100 items, k = 7) the first false positive took {attack.trials} trials; the expected search is about {Math.round(attack.expectedTrials)}.
          A 0.82% rate is a work factor, not a wall. Secret keyed hashes or rate limits change that game.
        </div>
        <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
          <strong>Cache locality costs accuracy.</strong> Seven random probes into a 1M-bit filter touch about {cache.distinctLines.toFixed(1)} distinct 64-byte lines,
          though early exit on a zero bit cuts a typical negative query to {cache.expectedNegativeProbes.toFixed(2)} probes. Confining all probes to one
          512-bit block touches one line but raises false positives from {pct(cache.standardRate)} to {pct(cache.blockedRate)}, because blocks fill unevenly.
        </div>
      </div>
      <p className="mt-4 text-sm font-bold text-slate-800">Check: your filter was sized for 1,000 items at 0.82% false positives and now holds 2,000. Is the rate about 1.6%? No — about 13.8%. Capacity is part of the error budget.</p>
    </section>
  );
}
