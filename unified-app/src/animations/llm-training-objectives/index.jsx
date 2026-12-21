import React, { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  VOCAB, V, averagingWeights, clmEntropyFloor, clmExamples, evaluateLoss,
  maskingStats, mlmEntropyFloor, mlmExamples, perplexity, sampleCorpus,
  sftTokenShares, tokenizerPerplexity, trainSoftmaxTable,
} from './trainingObjectivesModel';

const CORPUS_LEN = 4000;

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

function Bar({ label, value, max, display, tone = 'bg-orange-500' }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr_4.5rem] items-center gap-2 text-sm">
      <span className="font-bold text-slate-700">{label}</span>
      <div className="h-4 rounded bg-slate-100">
        <div className={`h-4 rounded ${tone}`} style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
      </div>
      <span className="text-right font-mono text-slate-800">{display}</span>
    </div>
  );
}

export default function LlmTrainingObjectivesAnimation() {
  const [objective, setObjective] = useState('clm');
  const [maskRate, setMaskRate] = useState(0.15);
  const [smoothing, setSmoothing] = useState(0);
  const [promptLen, setPromptLen] = useState(90);
  const [answerLen, setAnswerLen] = useState(30);
  const [maskPrompt, setMaskPrompt] = useState(true);
  const [check, setCheck] = useState(null);

  const corpus = useMemo(() => sampleCorpus(CORPUS_LEN, 7), []);
  const heldOut = useMemo(() => sampleCorpus(20000, 99), []);

  const lab = useMemo(() => {
    const isClm = objective === 'clm';
    const train = isClm ? clmExamples(corpus) : mlmExamples(corpus, maskRate, 11).examples;
    const corruption = isClm ? null : mlmExamples(corpus, maskRate, 11).corruption;
    const contexts = isClm ? V : V * V;
    const result = trainSoftmaxTable(train, contexts, { steps: 250, lr: 2, smoothing });
    const heldExamples = isClm ? clmExamples(heldOut) : mlmExamples(heldOut, 1, 5).examples;
    return {
      isClm,
      targets: train.length,
      corruption,
      history: result.history,
      trainLoss: result.finalLoss,
      heldLoss: result.probs ? evaluateLoss(result.probs, heldExamples) : null,
      floor: isClm ? clmEntropyFloor() : mlmEntropyFloor(),
      contexts,
    };
  }, [objective, maskRate, smoothing, corpus, heldOut]);

  const mask = maskingStats(128, maskRate);
  const sft = sftTokenShares(promptLen, answerLen, maskPrompt);
  const avg = averagingWeights([10, 100]);
  const tokA = tokenizerPerplexity(20, 10, 40);
  const tokB = tokenizerPerplexity(20, 5, 40);

  // Loss curve points (sampled history) for the SVG.
  const curve = useMemo(() => {
    const h = lab.history;
    if (!h.length) return '';
    const maxY = Math.max(...h, lab.floor) * 1.05;
    const minY = Math.min(...h, lab.floor) * 0.92;
    return h.filter((_, i) => i % 5 === 0 || i === h.length - 1)
      .map((y, i, arr) => `${(i / (arr.length - 1)) * 100},${100 - ((y - minY) / (maxY - minY)) * 100}`)
      .join(' ');
  }, [lab]);
  const floorY = lab.history.length
    ? 100 - ((lab.floor - Math.min(...lab.history, lab.floor) * 0.92)
      / (Math.max(...lab.history, lab.floor) * 1.05 - Math.min(...lab.history, lab.floor) * 0.92)) * 100
    : 50;

  const reset = () => {
    setObjective('clm'); setMaskRate(0.15); setSmoothing(0);
    setPromptLen(90); setAnswerLen(30); setMaskPrompt(true); setCheck(null);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-orange-700">Training signals, computed</p>
            <h2 className="mt-1 text-2xl font-black text-slate-950">LLM Training Objectives</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">
              Every objective is cross-entropy over some target given some context; what changes is which tokens
              carry loss and what the model may see. Below, a softmax-table model trains on a seeded corpus from a
              known 6-token Markov chain ({VOCAB.join(', ')}), so each objective has an exact entropy floor and the
              losses are measured, not asserted. It is a toy: no transformer, but real gradients.
            </p>
          </div>
          <button type="button" onClick={reset} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-800">
            <RotateCcw size={16} /> Reset
          </button>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Objective lab: CLM vs MLM on identical data</h3>
        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1fr_1fr]">
          <div className="grid grid-cols-2 gap-2">
            {[['clm', 'Causal LM (next token)'], ['mlm', 'Masked LM (BERT-style)']].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setObjective(id)}
                className={`rounded-lg border px-3 py-3 text-sm font-black ${objective === id ? 'border-orange-500 bg-orange-600 text-white' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>
                {label}
              </button>
            ))}
          </div>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            MLM mask rate: {(maskRate * 100).toFixed(0)}%{objective === 'clm' ? ' (unused by CLM)' : ''}
            <input type="range" min="0" max="1" step="0.05" value={maskRate} onChange={(e) => setMaskRate(Number(e.target.value))} />
          </label>
          <label className="grid gap-2 text-sm font-bold text-slate-700">
            Label smoothing ε: {smoothing.toFixed(2)}
            <input type="range" min="0" max="0.3" step="0.05" value={smoothing} onChange={(e) => setSmoothing(Number(e.target.value))} />
          </label>
        </div>

        {lab.targets === 0 ? (
          <p className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-950">
            Mask rate 0%: zero loss-bearing tokens, zero gradient. The objective exists but teaches nothing.
          </p>
        ) : (
          <>
            <div className="mt-5 grid gap-3 md:grid-cols-4">
              <Stat label="Loss targets" value={lab.targets.toLocaleString()} detail={`from ${CORPUS_LEN.toLocaleString()} corpus tokens`} />
              <Stat label="Train loss" value={`${lab.trainLoss.toFixed(3)} nats`} detail={`perplexity ${perplexity(lab.trainLoss).toFixed(2)}`} />
              <Stat label="Held-out loss" value={`${lab.heldLoss.toFixed(3)} nats`} detail="fresh 20k-token sample, same chain" />
              <Stat label="Exact floor" value={`${lab.floor.toFixed(3)} nats`} detail={lab.isClm ? 'H(next | previous)' : 'H(token | both neighbours)'} />
            </div>
            <div className="mt-5 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
              <div>
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-44 w-full rounded-lg border border-slate-200 bg-slate-50">
                  <line x1="0" x2="100" y1={floorY} y2={floorY} stroke="#94a3b8" strokeDasharray="3 2" strokeWidth="0.7" />
                  <polyline points={curve} fill="none" stroke="#ea580c" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
                </svg>
                <p className="mt-1 text-xs text-slate-500">Train loss over 250 full-batch steps; dashed line is the exact entropy floor. Train loss below the floor means overfitting the sample, not beating information theory.</p>
              </div>
              <div className="space-y-2">
                <Bar label="Train" value={lab.trainLoss} max={2} display={lab.trainLoss.toFixed(3)} />
                <Bar label="Held-out" value={lab.heldLoss} max={2} display={lab.heldLoss.toFixed(3)} tone="bg-slate-700" />
                <Bar label="Floor" value={lab.floor} max={2} display={lab.floor.toFixed(3)} tone="bg-slate-300" />
                <p className="pt-2 text-sm leading-6 text-slate-700">
                  {lab.isClm
                    ? 'CLM supervises almost every token (n−1 targets) but each prediction sees only the left context, so its floor is higher.'
                    : `MLM sees both neighbours, so each target is easier (floor ${mlmEntropyFloor().toFixed(2)} vs CLM ${clmEntropyFloor().toFixed(2)} nats), but at ${(maskRate * 100).toFixed(0)}% masking it gets far fewer targets. Lower MLM loss does not mean a better model; it is a different, easier task. At low mask rates the ${lab.contexts} context rows overfit: train loss drops under the floor while held-out loss stays well above it.`}
                </p>
                {lab.corruption && (
                  <p className="text-sm leading-6 text-slate-700">
                    BERT 80/10/10 corruption of selected tokens here: {lab.corruption.mask} [MASK], {lab.corruption.random} random, {lab.corruption.keep} kept.
                    The kept/random cases exist because [MASK] never appears at fine-tuning time. Modern variants often mask more (40% in some recipes) or drop the corruption; the original BERT recipe is 15% selected, then 80/10/10.
                  </p>
                )}
                {smoothing > 0 && (
                  <p className="text-sm leading-6 text-slate-700">
                    Label smoothing moves the optimum to q* = (1−ε)p + ε/V: confidence is capped, so even a perfect model reports higher cross-entropy. Compare losses only at equal ε.
                  </p>
                )}
              </div>
            </div>
          </>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Supervision density at sequence length 128</h3>
          <div className="mt-4 space-y-2">
            <Bar label="CLM targets" value={mask.clmTargets} max={127} display={`${mask.clmTargets}`} />
            <Bar label="MLM expected" value={mask.expectedTargets} max={127} display={mask.expectedTargets.toFixed(1)} tone="bg-slate-700" />
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            At {(maskRate * 100).toFixed(0)}% masking, a 128-token sequence gives MLM about {mask.expectedTargets.toFixed(1)} targets
            against CLM&apos;s {mask.clmTargets}. Probability a sequence gets no MLM target at all: {(mask.probNoTarget * 100).toExponential(1)}%.
            That density gap is why encoder MLM and decoder CLM training budgets are not comparable token-for-token.
            Caveat in this toy: MLM contexts use the true neighbours even at high mask rates; a real transformer sees
            neighbouring positions masked too, which is one reason 100% masking is not free supervision.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">SFT loss masking and averaging</h3>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="grid gap-2 text-sm font-bold text-slate-700">
              Prompt tokens: {promptLen}
              <input type="range" min="0" max="200" step="10" value={promptLen} onChange={(e) => setPromptLen(Number(e.target.value))} />
            </label>
            <label className="grid gap-2 text-sm font-bold text-slate-700">
              Answer tokens: {answerLen}
              <input type="range" min="10" max="200" step="10" value={answerLen} onChange={(e) => setAnswerLen(Number(e.target.value))} />
            </label>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm font-bold text-slate-700">
            <input type="checkbox" checked={maskPrompt} onChange={(e) => setMaskPrompt(e.target.checked)} />
            Mask prompt tokens out of the loss (standard SFT)
          </label>
          <div className="mt-4 space-y-2">
            <Bar label="Prompt share" value={sft.promptShare} max={1} display={`${(sft.promptShare * 100).toFixed(0)}%`} tone="bg-slate-400" />
            <Bar label="Answer share" value={sft.answerShare} max={1} display={`${(sft.answerShare * 100).toFixed(0)}%`} />
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            Unmasked, a {promptLen}-token prompt with a {answerLen}-token answer spends {(100 * promptLen / (promptLen + answerLen)).toFixed(0)}% of
            its gradient teaching the model to reproduce the prompt. Separately, reduction matters: with examples of
            10 and 100 tokens, token-mean loss gives the long example {(avg[1].tokenMeanWeight * 100).toFixed(0)}% of the
            weight, sequence-mean gives each 50%. Same data, different objective.
          </p>
        </div>
      </section>

      <section className="rounded-lg border border-orange-200 bg-orange-50 p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-orange-700">Check: perplexity across tokenizers</h3>
        <p className="mt-3 text-sm leading-6 text-orange-950">
          Two models assign the same total probability to the same 40-byte text (20 nats total NLL). Tokenizer A uses
          10 tokens, tokenizer B merges pairs and uses 5. Per-token perplexity: A = {tokA.perplexity.toFixed(1)},
          B = {tokB.perplexity.toFixed(1)}. Bits-per-byte: both {tokA.bitsPerByte.toFixed(3)}. Which model is better?
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[['a', 'A, lower perplexity'], ['same', 'Identical on this text'], ['b', 'B, fewer tokens']].map(([id, label]) => (
            <button key={id} type="button" onClick={() => setCheck(id)}
              className={`rounded-lg border px-3 py-2 text-sm font-black ${check === id ? 'border-orange-500 bg-orange-600 text-white' : 'border-orange-300 bg-white text-orange-950'}`}>
              {label}
            </button>
          ))}
        </div>
        {check && (
          <p className="mt-3 text-sm font-bold leading-6 text-orange-950">
            {check === 'same'
              ? 'Correct. Perplexity is per token, so merging tokens mechanically raises it. Compare models across tokenizers with bits-per-byte (or total NLL on identical text), never raw perplexity.'
              : 'No. Perplexity is per token; B has half as many tokens carrying the same total NLL, so its per-token perplexity is higher by construction. Bits-per-byte is identical: neither model is better on this text.'}
          </p>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        {[
          ['Other pretraining objectives', 'Span corruption (T5) predicts masked spans autoregressively; prefix LM attends bidirectionally to a prefix then causally; UL2 mixes denoisers with mode tokens; ELECTRA trains a discriminator on replaced tokens, supervising every position cheaply; contrastive objectives pull matched pairs together. Same cross-entropy machinery, different target/context split.'],
          ['Packing, EOS, teacher forcing', 'Pretraining packs documents into fixed windows separated by EOS; whether attention crosses document boundaries is an implementation choice with real effects. Teacher forcing trains on true prefixes while generation feeds the model its own samples (exposure bias), one reason scheduled sampling and RL fine-tuning exist.'],
          ['After SFT: preference objectives', 'DPO and relatives optimise chosen-over-rejected log-probability margins against a reference model; RLVR optimises verifiable reward. These reshape behaviour and format far more than they add knowledge, and they inherit whatever the SFT objective already taught.'],
        ].map(([title, body]) => (
          <div key={title} className="rounded-lg border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">{title}</h3>
            <p className="mt-3 text-sm leading-6 text-slate-700">{body}</p>
          </div>
        ))}
      </section>

      <p className="text-sm text-slate-600">
        Cluster: <a className="font-bold underline" href="/animation/bert">BERT</a> ·{' '}
        <a className="font-bold underline" href="/animation/gpt2-comprehensive">GPT-2</a> ·{' '}
        <a className="font-bold underline" href="/animation/cross-entropy">Cross-entropy</a> ·{' '}
        <a className="font-bold underline" href="/animation/tokenizer-bpe">BPE tokenizer</a> ·{' '}
        <a className="font-bold underline" href="/animation/transformer-architecture-families">Architecture families</a> ·{' '}
        <a className="font-bold underline" href="/animation/reasoning-rlvr-grpo">RLVR / GRPO</a>
      </p>

      <AssessmentPanel lessonId="llm-training-objectives" title="LLM Training Objectives check" />
    </div>
  );
}
