import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { demoSequence, evaluate } from './inContextLearningModel.js';

const fmt = (v) => v.toFixed(3);

export default function InContextLearning() {
  const [shots, setShots] = useState(16);
  const [flipPct, setFlipPct] = useState(25);
  const [rhoPct, setRhoPct] = useState(70);
  const [showAnswer, setShowAnswer] = useState(false);

  const e = useMemo(
    () => evaluate({ shots, flipShare: flipPct / 100, rho: rhoPct / 100 }),
    [shots, flipPct, rhoPct],
  );
  const { shotsCurve, atShots, order, equivalence } = e;
  const seq = useMemo(() => demoSequence({ seed: 7, shots: 24 }), []);
  const finalFrame = seq.frames[seq.frames.length - 1];

  // Shots curve: exact test MSE (log scale) against demonstrations.
  const W = 720; const H = 300; const padL = 64; const padR = 24; const padT = 30; const padB = 38;
  const maxShots = 32;
  const logMin = -3; const logMax = 0.3;
  const xScale = (n) => padL + (n / maxShots) * (W - padL - padR);
  const yScale = (mse) => padT + (1 - (Math.log10(Math.max(mse, 1e-3)) - logMin) / (logMax - logMin)) * (H - padT - padB);

  // Posterior bars for the seeded sequence at 0, 4 and 24 demos.
  const PW = 720; const PH = 260;
  const barW = (PW - 120) / 16;
  const shownFrames = [seq.frames[0], seq.frames[4], finalFrame];
  const frameColors = ['#94a3b8', '#2563eb', '#059669'];

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="In-context learning"
        title="The prompt is a dataset: attention can run the learning algorithm, and Bayes prices the evidence"
        note="Two exact toys, neither of them an LLM. Toy 1 is a construction: one linear-attention head with hand-set weights (key = example input, query = step size times query input, value = prediction residual, no softmax) computes exactly one gradient-descent step on least squares, in the style of von Oswald et al.; stacking heads iterates the step toward the ridge solution. It assumes prediction errors are already written in the tokens and exact arithmetic, and it does not claim a trained transformer contains these weights. Toy 2 is exact Bayesian inference over 16 planted linear tasks: demonstrations are noisy input-output pairs, the posterior over tasks is enumerated, prediction is the posterior mixture, and test MSE against the known truth is computed in closed form. The input distribution depends on the task by construction, so inputs alone carry task information; that planted channel is measured, not hidden. Weights never change in either toy: everything the demonstrations teach lives in activations and posterior mass, and is gone when the context is."
      >
        <Steps items={[
          { title: 'No weight update happens', body: 'In-context learning is behaviour change from examples in the prompt with frozen weights. Whatever the model learns from demonstrations must be computed in the forward pass and stored in activations, which is why it vanishes with the context and why prompt format, order and label quality can matter as much as they do. Fine-tuning, by contrast, writes the lesson into weights.', pass: true },
          { title: 'Attention can implement gradient descent', body: 'With linear attention and constructed weights, one head adds eta times the sum over demonstrations of (query dot example input) times prediction residual to the query prediction. That is exactly one GD step on least squares, verified here to machine precision. More layers can mean more steps, and with weight decay the iterates converge to the ridge solution. This is an existence proof about the architecture, not a claim about what training actually installs.', pass: true },
          { title: 'Or read it as Bayesian task inference', body: 'Pretraining exposes a model to many tasks; demonstrations are evidence about which task this is. The exact version here enumerates 16 planted tasks, updates a posterior with each demonstration, and predicts with the posterior mixture. Shots help because evidence concentrates the posterior, with diminishing returns once one task dominates.', pass: true },
          { title: 'Labels matter, but they are not the only channel', body: 'Flipping demonstration labels degrades the posterior monotonically here, and fully flipped labels are worse than no demonstrations. Random labels, though, keep a small gain over zero-shot because the input distribution still identifies the task family; destroy that too and the gain collapses. That is the toy analogue of the Min et al. finding that random labels hurt less than expected: format and input distribution carry signal, while the label mapping still carries most of it.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Shots curve: exact test MSE against number of demonstrations, log scale">
          <text x={padL} y={18} fontSize="12" fill="#0f172a">exact test MSE vs demonstrations (log scale, 400 seeded prompts per point)</text>
          {[1, 0.1, 0.01, 0.001].map((mse) => (
            <g key={mse}>
              <line x1={padL} x2={W - padR} y1={yScale(mse)} y2={yScale(mse)} stroke="#e2e8f0" />
              <text x={padL - 6} y={yScale(mse) + 4} textAnchor="end" fontSize="11" fill="#64748b">{mse}</text>
            </g>
          ))}
          <polyline
            fill="none" stroke="#059669" strokeWidth="2"
            points={shotsCurve.map((c) => `${xScale(c.shots).toFixed(1)},${yScale(c.mse).toFixed(1)}`).join(' ')}
          />
          {shotsCurve.map((c) => (
            <g key={c.shots}>
              <circle cx={xScale(c.shots)} cy={yScale(c.mse)} r="3.5" fill="#059669" />
              <text x={xScale(c.shots)} y={H - 20} textAnchor="middle" fontSize="11" fill="#475569">{c.shots}</text>
              <text x={xScale(c.shots)} y={yScale(c.mse) - 8} textAnchor="middle" fontSize="11" fill="#0f172a">{fmt(c.mse)}</text>
            </g>
          ))}
          <text x={padL} y={H - 6} fontSize="11" fill="#475569">demonstrations (shots); labels are exact MSE against the planted truth</text>
        </svg>
        <svg viewBox={`0 0 ${PW} ${PH}`} className="w-full" role="img" aria-label="Posterior over 16 planted tasks after 0, 4 and 24 demonstrations">
          <text x={60} y={16} fontSize="12" fill="#0f172a">{`posterior over 16 planted tasks (seeded prompt, true task ${seq.trueTask} outlined)`}</text>
          {shownFrames.map((frame, fi) => (
            <g key={frame.n}>
              {frame.posterior.map((p, k) => (
                <rect
                  key={k}
                  x={60 + k * barW + fi * (barW / 3)}
                  y={PH - 44 - p * (PH - 90)}
                  width={barW / 3 - 1}
                  height={Math.max(p * (PH - 90), 1)}
                  fill={frameColors[fi]}
                  opacity={k === seq.trueTask ? 1 : 0.55}
                  stroke={k === seq.trueTask ? '#0f172a' : 'none'}
                />
              ))}
              <text x={60 + fi * 150} y={PH - 24} fontSize="11" fill={frameColors[fi]}>
                {`after ${frame.n} demos: P(true) = ${frame.postTrue.toFixed(2)}, MSE ${fmt(frame.mse)}`}
              </text>
            </g>
          ))}
          <text x={60} y={PH - 8} fontSize="11" fill="#475569">grey 0 demos, blue 4, green 24: evidence concentrates mass on the true task</text>
        </svg>

        <div className="grid gap-4 md:grid-cols-3">
          <Slider label="Demonstrations (shots)" value={shots} min={2} max={32} step={2} format={(v) => v.toFixed(0)}
            help="Prompt length for the label-corruption readouts." onChange={setShots} />
          <Slider label="Flipped demo labels (%)" value={flipPct} min={0} max={100} step={5} format={(v) => `${v.toFixed(0)}%`}
            help="Share of demonstration labels sign-flipped." onChange={setFlipPct} />
          <Slider label="Recency weight rho (%)" value={rhoPct} min={40} max={100} step={5} format={(v) => `${v.toFixed(0)}%`}
            help="100% is exact Bayes; lower discounts older demos." onChange={setRhoPct} />
        </div>

        <Readouts columns={3} items={[
          {
            label: 'Attention = one GD step (exact)',
            value: `max gap ${equivalence.maxStepGap.toExponential(1)} over 200 random problems`,
            detail: `The constructed linear-attention head and explicit gradient descent agree to machine precision, iterated heads track iterated GD (gap ${equivalence.iteratedGap.toExponential(1)}), and 300 steps land on the ridge closed form (gap ${equivalence.ridgeGap.toExponential(1)}). Assumptions: no softmax, prediction residuals available in tokens, exact arithmetic. Softmax attention, LayerNorm and learned weights break the exact identity; the construction shows the architecture can express the algorithm, not that training installs it verbatim.`,
          },
          {
            label: `Shots curve (exact MSE, known truth)`,
            value: `0 shots ${fmt(atShots.zeroShot.mse)} · ${shots} shots ${fmt(atShots.clean.mse)} · P(true task) ${atShots.clean.postTrue.toFixed(2)}`,
            detail: 'Each demonstration multiplies the posterior by a likelihood ratio; mass concentrates on the true task and the mixture prediction approaches the truth. Returns diminish: most of the gain arrives while the posterior is still spread, and once one task dominates extra shots mostly confirm it. The curve is measured against planted truth over 400 seeded prompts per point, not fitted.',
          },
          {
            label: `Label corruption at ${shots} shots`,
            value: `${flipPct}% flipped MSE ${fmt(atShots.flipped.mse)} · 50% ${fmt(atShots.halfFlipped.mse)} · 100% ${fmt(atShots.allFlipped.mse)}`,
            detail: `Degradation is monotone in flip share, and fully flipped labels (${fmt(atShots.allFlipped.mse)}) are worse than zero-shot (${fmt(atShots.zeroShot.mse)}): confidently wrong evidence beats no evidence in the wrong direction. A few wrong demonstrations are survivable because the posterior averages evidence; systematic label corruption is not noise, it is a different task.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Random labels: format vs content',
            value: `random labels MSE ${fmt(atShots.randomLabels.mse)} vs zero-shot ${fmt(atShots.zeroShot.mse)} vs clean ${fmt(atShots.clean.mse)}`,
            detail: `Random labels lose almost all of the gain but stay slightly ahead of zero-shot, because demonstration inputs still come from the true task distribution. Centre the inputs so they carry no task information and random labels collapse to ${fmt(atShots.randomLabelsCentred.mse)}. The inputs-only ablation (${fmt(atShots.inputsOnly.mse)}) prices that channel directly; labels-only is ${fmt(atShots.labelsOnly.mse)}. In this toy the input channel is planted; for LLMs the analogous claim (Min et al.) is that format, input distribution and label space carry signal even when the mapping is scrambled. Either way, most of the value is still in correct labels.`,
          },
          {
            label: 'Order: exact Bayes vs recency',
            value: `exact order gap ${order.exactOrderGap.toExponential(1)} · recency gap ${order.recencyOrderGap.toFixed(2)}`,
            detail: `Exact posterior updating is order-invariant: reversing 12 demonstrations changes nothing. Discounting older demos (rho = ${(rhoPct / 100).toFixed(2)}) breaks that: reversed prompts differ by up to ${order.recencyOrderGap.toFixed(2)} posterior mass, clean MSE rises from ${fmt(order.exactClean)} to ${fmt(order.recencyClean)}, and one flipped demo at the end costs MSE ${fmt(order.recencyFlipEnd)} against ${fmt(order.recencyFlipStart)} for the same flip at the start. Real prompt-order sensitivity is evidence the model is not doing exact Bayesian updating.`,
          },
          {
            label: 'Prompt or fine-tune?',
            value: 'prompt: zero weight change, pays context every call · fine-tune: pays training once, risks forgetting',
            detail: 'In-context learning rents the task per request: demonstrations consume context and compute on every call, and the lesson evaporates with the prompt. Fine-tuning buys it into the weights: cheaper per call and persistent, but needs training data and risks catastrophic forgetting and stale behaviour. Few-shot prompting wins for rare, shifting or per-user tasks; fine-tuning wins at volume with a stable task. The toys here price the prompt side only.',
          },
        ]}
        />
        <Formula lines={[
          'Linear attention head: yhat_q + eta * sum_i (x_q . x_i)(y_i - w . x_i) = x_q . w\',  w\' = w + eta * sum_i (y_i - w . x_i) x_i',
          'Ridge GD: w\' = (1 - eta*lambda) w + eta * sum_i (y_i - w . x_i) x_i, converging to (X^T X + lambda I)^-1 X^T y',
          'Task posterior: P(task k | demos) proportional to prod_i P(x_i | k) P(y_i | x_i, k); prediction = sum_k P(k | demos) w_k . x',
          'Exact MSE: E[((wbar - w_true) . x)^2] = sigma_x^2 |wbar - w_true|^2 + ((wbar - w_true) . mu_true)^2',
          'Recency variant: log P(k | demos) weighted by rho^(age of demo); exact Bayes is rho = 1 and order-invariant',
        ]}
        />
        <Note tone="accent" label="Check" title="Scrambling demonstration labels should destroy in-context learning completely, back to zero-shot or worse. True?">
          <p>{showAnswer
            ? `Not quite, measurably: at ${shots} shots random labels give MSE ${fmt(atShots.randomLabels.mse)}, slightly better than zero-shot ${fmt(atShots.zeroShot.mse)} but far from clean ${fmt(atShots.clean.mse)}. The surviving gain comes from the input distribution identifying the task family; centre the inputs and it collapses to ${fmt(atShots.randomLabelsCentred.mse)}. And note the weights never changed in any of this: the learning is in the forward pass, so it leaves with the context.`
            : 'Use the random-labels readout before answering.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../self-attention">self-attention</a>,{' '}
          <a href="../bayes-rule-ml">Bayes rule for ML</a> and{' '}
          <a href="../fine-tuning">fine-tuning</a>.
        </p>
      </Plate>
    </div>
  );
}
