import React, { useMemo } from 'react';
import { TOKEN_LOGITS } from './samplingConfig';
import { applyTopP, buildTokenDistribution, distributionEntropy, softmax } from './samplingModel';
import {
  applyMinP, applyTypical, beamLengthScores, naiveDividePenalty, pipelineOrders,
  repetitionPenalty, rowsFromProbabilities, seedOrderDemo, subtractivePenalty,
  temperatureLimits, truncationStats,
} from './samplingAuditModel';

const pct = (value, digits = 1) => `${(value * 100).toFixed(digits)}%`;

function Card({ title, children }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
      <strong className="block text-xs uppercase tracking-wide text-cyan-700">{title}</strong>
      {children}
    </div>
  );
}

export default function SamplingAuditLab() {
  const data = useMemo(() => {
    const logits = TOKEN_LOGITS.map((row) => row.logit);
    const nucleus = [0.2, 0.5, 1, 2].map((temperature) => {
      const rows = buildTokenDistribution(TOKEN_LOGITS, temperature);
      return {
        temperature,
        entropy: distributionEntropy(rows.map((row) => row.probability)),
        kept: applyTopP(rows, 0.9).length,
      };
    });
    const rowsAtOne = buildTokenDistribution(TOKEN_LOGITS, 1);
    const truncation = truncationStats(rowsAtOne, applyTopP(rowsAtOne, 0.9));
    const orders = pipelineOrders(logits);
    const flat = rowsFromProbabilities([0.3, 0.25, 0.2, 0.15, 0.1]);
    const sharp = rowsFromProbabilities([0.9, 0.05, 0.03, 0.02]);
    const typical = applyTypical(rowsFromProbabilities([0.5, 0.25, 0.125, 0.125]), 0.25);
    const penaltyLogits = [1, -2];
    const beam = beamLengthScores([
      { label: 'short (2 tokens)', length: 2, logProbability: -1.2 },
      { label: 'long (6 tokens)', length: 6, logProbability: -2.4 },
    ], 1);
    return {
      nucleus,
      truncation,
      orders,
      minPFlat: applyMinP(flat, 0.1).length,
      minPSharp: applyMinP(sharp, 0.1).length,
      typical,
      ctrl: softmax(repetitionPenalty(penaltyLogits, [1], 1.5))[1],
      naive: softmax(naiveDividePenalty(penaltyLogits, [1], 1.5))[1],
      subtractive: softmax(subtractivePenalty(penaltyLogits, [0, 3], { frequency: 0.5 }))[1],
      limits: temperatureLimits([2, 2, 0]),
      beam,
      seed: seedOrderDemo([0.5, 0.3, 0.2], 17),
    };
  }, []);

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-lg font-black text-slate-950">Audit plate: the stack is the sampler</h3>
        <p className="mt-1 max-w-4xl text-sm leading-6 text-slate-700">
          Real APIs stack penalties, temperature and several filters in a fixed order. Each card below is
          computed exactly from the stated distribution; change the order or the convention and the output
          distribution changes, even at identical-looking settings.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Nucleus size is not a setting">
          At top-p 0.9 the kept set grows with entropy:{' '}
          {data.nucleus.map((row) => `T=${row.temperature}: ${row.kept} tokens (H=${row.entropy.toFixed(2)} bits)`).join('; ')}.
          Top-k fixes the count and lets the mass float; top-p fixes the mass and lets the count float.
        </Card>
        <Card title="Truncation is a bias, priced">
          Top-p 0.9 at T=1 retains {pct(data.truncation.retainedMass)} of the mass, so renormalisation inflates
          every survivor by ×{data.truncation.inflation.toFixed(3)} and entropy falls{' '}
          {data.truncation.entropyBefore.toFixed(2)} → {data.truncation.entropyAfter.toFixed(2)} bits.
          KL(truncated ‖ original) = {data.truncation.klNats.toFixed(3)} nats per token; at that retained mass,
          only {pct(data.truncation.retainedMass ** 50)} of the original model&apos;s 50-token path mass survives
          untruncated. Tail tokens are not rare after filtering — they are impossible.
        </Card>
        <Card title="Order of operations">
          Temperature 0.5 then top-p 0.9 keeps {data.orders.tempThenTopP.length} tokens; top-p first, then
          temperature over survivors, keeps {data.orders.topPThenTemp.length}. Top-k 4 then top-p keeps{' '}
          {data.orders.topKThenTopP.length} (top-p renormalises over survivors first); top-p then top-k keeps{' '}
          {data.orders.topPThenTopK.length}. Same numbers on the settings page, four different distributions.
        </Card>
        <Card title="Min-p and typical">
          Min-p 0.1 keeps {data.minPFlat} of 5 tokens when the distribution is flat but {data.minPSharp} of 4 when
          it is sharp: the threshold is a fraction of the best token&apos;s probability. Typical sampling ranks by
          |surprisal − entropy|; on [0.5, 0.25, 0.125, 0.125] with τ=0.25 it keeps only token{' '}
          {data.typical.map((row) => row.token).join(', ')} — the most probable token is dropped for being too
          predictable.
        </Card>
        <Card title="Penalty conventions do not transfer">
          A seen token with logit −2 against a rival at 1: CTRL-style repetition penalty 1.5 (multiply negative
          logits) leaves it at {pct(data.ctrl)}; naively dividing every logit raises it to {pct(data.naive)} —
          rewarding the repeat. OpenAI-style frequency penalty subtracts instead: 3 occurrences × 0.5 leaves{' '}
          {pct(data.subtractive)}. Same word “penalty”, three different operations.
        </Card>
        <Card title="Temperature limits and ties">
          As T → 0 all mass lands on the argmax set — with logits [2, 2, 0] that is{' '}
          {data.limits.cold.map((value) => pct(value, 0)).join(' / ')}, ties split, not first-wins. As
          T → ∞ the distribution is uniform ({pct(data.limits.hot[0], 0)} each) however strong the logits.
          Temperature 0 in an API usually means greedy argmax, a convention, not the limit itself.
        </Card>
        <Card title="Beam search scores sequences">
          Raw joint log-probability prefers the {data.beam[0].label} ({data.beam[0].raw.toFixed(1)} vs{' '}
          {data.beam[1].raw.toFixed(1)}); length-normalised score prefers the {data.beam[1].label} (
          {data.beam[1].normalized.toFixed(2)} vs {data.beam[0].normalized.toFixed(2)} per token). Beam is
          search, not sampling: no draw, finished hypotheses compete with alive ones, and width buys
          probability mass, not diversity — beams often differ by one token.
        </Card>
        <Card title="A seed is not a contract">
          Same seed 17, same probabilities [0.5, 0.3, 0.2]: forward order draws {data.seed.forward}, reversed
          candidate order draws {data.seed.reversed}. A seed reproduces only inside one exact pipeline,
          vocabulary order, batching and hardware path; greedy decoding can still flip on near-ties when
          floating-point reduction order changes.
        </Card>
        <Card title="Check yourself">
          Top-p 0.9 keeps 3 tokens at T=0.5 and 4 at T=1 on this page. A colleague says raising temperature
          “weakened the filter”. What actually happened? The filter is unchanged — temperature flattened the
          distribution first, so more tokens are needed to reach 90% of the mass. Order and entropy, not
          filter strength.
        </Card>
      </div>
      <p className="text-sm text-slate-600">
        Neighbours: <a className="font-bold underline" href="/animation/softmax">softmax</a> for the
        distribution itself, <a className="font-bold underline" href="/animation/entropy">entropy</a> for the
        uncertainty measure, and <a className="font-bold underline" href="/animation/transformer-token-generation">token generation</a> for
        the loop this sampler sits inside.
      </p>
    </section>
  );
}
