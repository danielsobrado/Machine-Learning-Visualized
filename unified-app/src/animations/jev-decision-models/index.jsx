import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Slider, Steps } from '../_shared/notebook';
import { buildJevLab } from './jevModel.js';

const pct = (v) => `${(v * 100).toFixed(1)}%`;

export default function JevDecisionModels() {
  const [temperature, setTemperature] = useState(1);
  const [threshold, setThreshold] = useState(0.7);
  const [extraOptions, setExtraOptions] = useState(0);
  const [questions, setQuestions] = useState(10);
  const [showAnswer, setShowAnswer] = useState(false);
  const a = useMemo(
    () => buildJevLab({ temperature, threshold, extraOptions, questions }),
    [temperature, threshold, extraOptions, questions],
  );
  const topBin = a.calibration.bins[a.calibration.bins.length - 1];

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate label="Jev decision models" title="Probabilities over declared answers, no text"
        note="TypeSafe's Jev is a closed model: its architecture, weights and parameter count are not published, so nothing below claims to be Jev itself. The lab trains a small pointer-style scorer — the shape open Jev clones use — on seeded synthetic decisions with known ground truth. Neighbours: calibration, classification-metrics, softmax, llm-training-objectives.">
        <Steps items={[
          { title: 'State in', body: 'A ticket, document or JSON object — the shared context every question sees.', pass: true },
          { title: 'Typed questions in', body: 'Choice (pick one declared option), Score (position on an ordered rubric), Noul (probability a statement is true).', pass: true },
          { title: 'Parallel scoring', body: 'One pass over the declared answers — the parallel sampler — instead of generating tokens one by one.', pass: true },
          { title: 'Probabilities out', body: 'A distribution over exactly the answers you declared, plus confidence. Software branches on it directly; there is no prose to parse.', pass: true },
        ]} />
        <Readouts columns={3} items={[
          { label: 'Versus an LLM', value: 'judge, not author', detail: 'An LLM writes the next token, feeds it back and repeats; the answer space is every possible string, so format errors and invented categories are possible. A decision model scores only the options you declared, so the output is structurally valid by construction — and it can never propose an option you did not list, or explain itself.' },
          { label: 'Versus a plain classifier', value: 'same family, different contract', detail: 'Underneath, this is classification: encode the state, score each option, softmax. The difference is the contract — options are supplied per request and read together, many typed questions share one state in parallel, and training targets calibrated probabilities, not just the winning label.' },
          { label: 'Architecture: known vs inferred', value: 'closed; pointer head is the clone shape', detail: 'TypeSafe discloses typed primitives, a parallel sampler and RLCD training, not the network. Open clones take a pretrained language-model backbone with LoRA adapters and a pointer head: score(option) = (question vector) · (option vector). That inferred shape is what the toy below trains — labelled as a stand-in, not as Jev.' },
        ]} />
        <Formula lines={[
          'p(option i | state, question, options) = softmax_i( q · k_i ),  q = encoder(state, question),  k_i = encoder(option i)',
          'RLCD idea: reward the probability, not just the pick — log loss −log p(correct) punishes confident errors without bound',
          'calibrated means: of all decisions made at confidence c, about a fraction c are right',
        ]} />
      </Plate>

      <Plate label="Jev toy lab" title="Train the scorer, then break its confidence"
        note={`A pointer scorer trained by gradient descent on ${a.trainSize} seeded synthetic decisions, measured on ${a.testSize} held-out ones whose true probabilities are known. Temperature, extra options and the abstain threshold are yours to move; accuracy, log loss and calibration are measured, not scripted.`}>
        <div className="grid gap-4 md:grid-cols-4">
          <Slider label="Temperature" value={temperature} min={0.3} max={3} step={0.1} format={(v) => v.toFixed(1)} help="Below 1 sharpens confidence; above 1 softens it. The winner never changes." onChange={setTemperature} />
          <Slider label="Abstain threshold" value={threshold} min={0.3} max={0.95} step={0.05} format={(v) => v.toFixed(2)} help="Act only at or above this confidence; escalate the rest." onChange={setThreshold} />
          <Slider label="Irrelevant extra options" value={extraOptions} min={0} max={20} step={1} format={(v) => `${v.toFixed(0)}`} help="Declared options that are never correct, each at logit −1." onChange={setExtraOptions} />
          <Slider label="Questions per state" value={questions} min={1} max={50} step={1} format={(v) => `${v.toFixed(0)}`} help="Typed questions evaluated in parallel against one state." onChange={setQuestions} />
        </div>
        <Readouts columns={4} items={[
          { label: 'Accuracy ignores confidence', value: `${pct(a.current.accuracy)} correct · log loss ${a.current.logLoss.toFixed(3)}`, detail: `At temperature 1 the scorer is ${pct(a.base.accuracy)} accurate with log loss ${a.base.logLoss.toFixed(3)}. Sharpening to T=0.5 leaves every winner — and accuracy — untouched, but log loss jumps because the same errors are now made confidently. That gap is exactly what RLCD-style training optimises and accuracy-only training cannot see.` },
          { label: 'Calibration is measured, not promised', value: `ECE ${a.calibration.ece.toFixed(3)} · top bin ${pct(topBin.confidence)} confident, ${pct(topBin.accuracy)} right`, detail: 'Decisions are binned by confidence; a calibrated model sits on the diagonal. Even trained on log loss, this toy is overconfident in its top bin on held-out data — calibration is a property to verify per deployment (see the calibration lesson), not a label a vendor can attach once.' },
          { label: 'Extra options dilute, even irrelevant ones', value: `top probability ${pct(a.dilutionExample.topBefore)} → ${pct(a.dilutionExample.topAfter)} with one added`, detail: `Softmax shares one fixed budget, so every declared option steals mass from the others. With ${extraOptions} irrelevant options added here, accuracy is unchanged but log loss is ${a.current.logLoss.toFixed(3)}: confidence was spent on answers that were never going to be right. Option lists are part of the model input, not decoration.` },
          { label: 'Abstaining buys accuracy with coverage', value: `act on ${pct(a.abstain.coverage)} · ${pct(a.abstain.selectiveAccuracy ?? 0)} of those right · cost ${a.abstain.expectedCost.toFixed(2)}`, detail: `Acting on everything costs ${a.actAll.expectedCost.toFixed(2)} per decision when an error costs 10 and escalating costs 1. Thresholding at ${threshold.toFixed(2)} escalates ${a.abstain.escalated} of ${a.testSize} decisions to a human or a bigger model and cuts expected cost — the standard Jev deployment pattern: cheap decisions automated, doubtful ones routed up.` },
        ]} />
        <Readouts columns={2} items={[
          { label: 'Parallel questions, illustrative latency shape', value: `${questions} questions: ~${a.latency.decisionMs} ms vs ~${a.latency.llmMs} ms generating`, detail: 'Illustrative arithmetic, not a TypeSafe measurement: generating 40 tokens per answer at 25 ms/token scales with questions × tokens, while one scoring pass grows slowly with question count. The shape — not the constants — is the architectural claim behind the parallel sampler.' },
          { label: 'How RLCD training differs', value: 'synthetic decisions, proper scoring', detail: 'TypeSafe says Jev trains on synthetic state/question/answer data with reinforcement learning for calibrated decisions: reward follows a proper scoring rule, so honest 70% beats bluffing 95%. The toy here trains the same objective directly as log loss; RLCD is the reinforcement-learning route to it when answers come from an environment rather than a label file.' },
        ]} />
        <Note tone="accent" label="Check" title="You halve the temperature. Accuracy does not move, but the team celebrates 'more confident decisions'. What actually got worse?">
          <p>{showAnswer
            ? 'Log loss and calibration. The winners are identical, so accuracy is flat, but every error is now made more confidently — in this lab T=0.5 raises log loss by roughly 0.36 and triples ECE. Confidence you did not earn is a liability the moment software thresholds on it: fewer decisions escalate, and the ones that slip through are the confident errors.'
            : 'Watch the accuracy, log-loss and ECE readouts as you move temperature below 1.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../calibration">calibration</a>, <a href="../classification-metrics">classification metrics</a>,{' '}
          <a href="../softmax">softmax</a> and <a href="../llm-training-objectives">LLM training objectives</a>.
        </p>
      </Plate>
    </div>
  );
}
