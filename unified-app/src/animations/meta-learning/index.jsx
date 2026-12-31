import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Steps,
} from '../_shared/notebook';
import {
  BASIS_NAMES, TOY, adapt, adaptWithRates, buildMetaLab, predict,
} from './metaLearningModel.js';

const f3 = (v) => v.toFixed(3);
const METHOD_LABELS = {
  zero: 'Zero init (no meta-training)',
  pooled: 'Pooled joint training',
  maml: 'MAML (exact second-order)',
  fomaml: 'FOMAML (first-order)',
  reptile: 'Reptile',
  mamlRates: 'MAML + learned per-coordinate inner rates',
};

export default function MetaLearning() {
  const [method, setMethod] = useState('mamlRates');
  const [steps, setSteps] = useState(1);
  const [distribution, setDistribution] = useState('heldOut');
  const [shots, setShots] = useState(5);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildMetaLab, []);
  const { methods, oracle, leakage, gradientGap, proto, hero } = lab;
  const chosen = methods[method];
  const rates = methods.mamlRates.rates;

  const heroTheta = (name, n) => (name === 'mamlRates'
    ? adaptWithRates(methods[name].theta, hero.support, n, rates)
    : adapt(methods[name].theta, hero.support, n));
  const curve = (theta) => Array.from({ length: 101 }, (_, i) => {
    const x = -5 + i / 10;
    return [x, predict(theta, x)];
  });
  const W = 860; const H = 380;
  const px = (x) => 60 + ((x + 5) / 10) * (W - 120);
  const py = (y) => H / 2 - y * 34;
  const path = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${px(x).toFixed(1)},${py(y).toFixed(1)}`).join(' ');
  const trueCurve = Array.from({ length: 101 }, (_, i) => {
    const x = -5 + i / 10;
    return [x, hero.amplitude * Math.sin(x + hero.phase)];
  });

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Meta-learning"
        title="Learning to adapt is learning where to start, and how to move"
        note={`Exact seeded toys, disclosed. Regression tasks are the classic MAML sinusoid family: y = A sin(x + phase), A in [0.1, 5], phase in [0, pi], x in [-5, 5], target noise sigma ${TOY.noise}, ${TOY.supportSize} support and ${TOY.querySize} query points per task. The model is linear in the basis [${BASIS_NAMES.join(', ')}], so true task parameters are known exactly and the inner-loop Hessian is exact: second-order MAML here carries the real (I - alpha H) factor, not an autograd approximation. Linearity is the simplification to keep in mind: the basis already spans the task family, which flatters every method. Classification episodes are ${TOY.ways}-way Gaussian clusters in two signal dimensions plus ${TOY.nuisanceDims} pure-nuisance dimensions with larger variance; prototypical networks get identity embedding or a learned diagonal metric (the embedding half of ProtoNets shrunk to six exact-gradient weights). All meta-training methods consume the identical stream of ${TOY.metaIterations} batches of ${TOY.metaBatch} tasks from zero init, scalar inner rate ${TOY.innerLr}, and are evaluated on the identical ${TOY.evalTasks} held-out tasks; query error is shown against noisy query targets and against the true function on a fixed grid, the ground truth only a toy can see. Neighbours: in-context learning (adaptation with no weight update at all) and fine-tuning (adaptation of a pretrained model, priced in memory and forgetting).`}
      >
        <Steps items={[
          { title: 'The unit of data is a task, split support/query', body: 'Meta-learning trains on a distribution of tasks. Each episode splits a task into a support set the model may adapt on and a query set it is scored on, and the meta-objective is query loss after adaptation. That split is the whole protocol: leak query points into adaptation and the number stops meaning anything, however good the model gets.', pass: true },
          { title: 'MAML differentiates through the inner loop; FOMAML and Reptile decline to', body: 'MAML takes inner gradient steps on support, then differentiates query loss back through those steps, which brings in the Hessian factor (I - alpha H_support). FOMAML drops that factor and uses the query gradient as-is. Reptile skips the query set entirely and moves the initialisation toward each task-adapted point. All three are claims about what the initialisation should be good for.', pass: true },
          { title: 'An init is only half of adaptation; the update rule is the other half', body: 'A scalar inner learning rate moves every parameter coordinate alike, including coordinates the task family never uses, so support noise leaks into irrelevant directions. Meta-learning per-coordinate inner rates (Meta-SGD style) lets the outer loop learn how to move: large steps where tasks actually vary, near-zero steps where they do not. Prototypical networks make the same point in embedding space: what transfers is the metric, not the class means, which are rebuilt per episode.', pass: true },
          { title: 'Meta-training buys a prior over tasks, and priors can be wrong', body: 'Everything meta-learned here is fitted to phase in [0, pi]. Shift the task distribution and the learned init is worse than starting from zero, because it confidently expects the old family. Whether the learned update rule transfers anyway is a separate, measurable question.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`Hero held-out sinusoid task, amplitude ${hero.amplitude.toFixed(2)}, phase ${hero.phase.toFixed(2)}. Curves: true function, ${METHOD_LABELS[method]} initialisation, and the same after ${steps} inner step${steps === 1 ? '' : 's'} on ${TOY.supportSize} support points shown as dots.`}>
          <line x1={px(-5)} y1={py(0)} x2={px(5)} y2={py(0)} stroke="#cbd5e1" strokeWidth="1" />
          <path d={path(trueCurve)} fill="none" stroke="#0f766e" strokeWidth="2.5" />
          <path d={path(curve(heroTheta(method, 0)))} fill="none" stroke="#94a3b8" strokeWidth="1.8" strokeDasharray="5 4" />
          <path d={path(curve(heroTheta(method, steps)))} fill="none" stroke="#b91c1c" strokeWidth="2.5" />
          {hero.support.map((p) => (
            <circle key={p.x} cx={px(p.x)} cy={py(p.y)} r="4" fill="#1e3a5f" />
          ))}
          <text x={px(-5)} y={26} fontSize="13" fontWeight="600" fill="#1e293b">
            {`Hero task A=${hero.amplitude.toFixed(2)}, phase=${hero.phase.toFixed(2)}: true (teal), ${METHOD_LABELS[method]} init (dashed), after ${steps} step${steps === 1 ? '' : 's'} (red), support dots`}
          </text>
          <text x={px(-5)} y={H - 12} fontSize="12" fill="#334155">
            Switch method and steps: scalar-rate methods crawl from the pooled mean; learned per-coordinate rates jump most of the way in one step.
          </text>
        </svg>

        <ControlBench label="Meta-learning bench">
          <label className="flex flex-col gap-1 text-sm">
            Method (paired task stream, zero init)
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              {Object.entries(METHOD_LABELS).map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Inner steps at test time
            <select value={steps} onChange={(e) => setSteps(Number(e.target.value))}>
              <option value={0}>0 steps (init only)</option>
              <option value={1}>1 step</option>
              <option value={5}>5 steps</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Evaluation task distribution
            <select value={distribution} onChange={(e) => setDistribution(e.target.value)}>
              <option value="heldOut">Held-out, same family (phase 0 to pi)</option>
              <option value="shifted">Shifted family (phase pi to 2pi)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Prototype episode shots
            <select value={shots} onChange={(e) => setShots(Number(e.target.value))}>
              <option value={1}>1-shot</option>
              <option value={5}>5-shot</option>
            </select>
          </label>
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: `True-function MSE after adaptation (${distribution === 'heldOut' ? 'held-out' : 'shifted'} tasks)`,
            value: [0, 1, 5].map((s) => `${s} steps: zero ${f3(methods.zero[distribution][s].trueMse)} · pooled ${f3(methods.pooled[distribution][s].trueMse)} · MAML ${f3(methods.maml[distribution][s].trueMse)} · FOMAML ${f3(methods.fomaml[distribution][s].trueMse)} · Reptile ${f3(methods.reptile[distribution][s].trueMse)} · learned rates ${f3(methods.mamlRates[distribution][s].trueMse)}`).join(' | '),
            detail: `Selected: ${METHOD_LABELS[method]}, ${steps} steps, query MSE ${f3(chosen[distribution][steps].queryMse)} against true MSE ${f3(chosen[distribution][steps].trueMse)} (the gap is mostly the sigma ${TOY.noise} target noise). On held-out tasks the four scalar-rate methods are indistinguishable after 5 steps (${f3(methods.pooled.heldOut[5].trueMse)} pooled, ${f3(methods.maml.heldOut[5].trueMse)} MAML, ${f3(methods.fomaml.heldOut[5].trueMse)} FOMAML, ${f3(methods.reptile.heldOut[5].trueMse)} Reptile, all ahead of zero init at ${f3(methods.zero.heldOut[5].trueMse)}): in this linear toy each converges to roughly the mean task, and the meta-objective has nothing else to grab. The oracle that starts at the true parameters scores true MSE ${f3(oracle[0].trueMse)} before adapting and ${f3(oracle[5].trueMse)} after 5 steps, because adaptation fits support noise.`,
          },
          {
            label: 'Learned per-coordinate inner rates',
            value: BASIS_NAMES.map((name, j) => `${name} ${rates[j].toFixed(3)}`).join(' · '),
            detail: `The outer loop learned to step hard on sin x and cos x, the only coordinates tasks vary in, and to barely move sin 2x, cos 2x, x/5 and the constant, where a scalar rate of ${TOY.innerLr} only injects support noise. One such step reaches true MSE ${f3(methods.mamlRates.heldOut[1].trueMse)}, better than five scalar steps (${f3(methods.maml.heldOut[5].trueMse)}), and five reach ${f3(methods.mamlRates.heldOut[5].trueMse)}. This is the representation-learning lesson in miniature: what meta-training can really buy is a preconditioner, an embedding, a way of moving, not just a starting point.`,
          },
          {
            label: 'Second-order term: real gradient difference, neutral outcome',
            value: `mean relative MAML-vs-FOMAML gradient difference ${f3(gradientGap.relDiff)}, cosine ${gradientGap.cosine.toFixed(3)}; 5-step true MSE ${f3(methods.maml.heldOut[5].trueMse)} vs ${f3(methods.fomaml.heldOut[5].trueMse)}`,
            detail: 'The (I - alpha H) factor changes the meta-gradient by about a quarter of its length here, so FOMAML is not secretly computing the same gradient; the two simply optimise to inits that adapt equally well in this toy. That is why FOMAML survives in practice despite the approximation, and why claiming a second-order win needs an outcome measurement, not a gradient-norm argument.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: `Prototypical episodes, ${shots}-shot accuracy (${TOY.episodes} episodes)`,
            value: `identity metric ${f3(proto[shots].proto)} · learned metric ${f3(proto[shots].learned)} · 1-NN ${f3(proto[shots].oneNn)} · leaked prototypes ${f3(proto[shots].leaked)} · shifted clusters: identity ${f3(proto.shifted.proto)}, learned ${f3(proto.shifted.learned)}`,
            detail: `Class means are rebuilt from support every episode, so nothing about the classes transfers; the metric is the learned part. Identity distance is dominated by the ${TOY.nuisanceDims} nuisance dimensions (sigma ${TOY.nuisanceSigma} against signal sigma ${TOY.clusterSigma}), so 1-shot accuracy is ${f3(proto[1].proto)}, exactly 1-NN, as it must be when each prototype is a single point. Episodic training drives nuisance weights to ${proto.metricWeights.slice(2).map((w) => w.toFixed(3)).join(', ')} and signal weights to ${proto.metricWeights[0].toFixed(2)}, ${proto.metricWeights[1].toFixed(2)}: accuracy ${f3(proto[1].learned)} at 1-shot and ${f3(proto[5].learned)} at 5-shot, ahead of 1-NN at ${f3(proto[5].oneNn)}. Pull the clusters together (task shift) and both fall, identity to ${f3(proto.shifted.proto)}, learned to ${f3(proto.shifted.learned)}.`,
          },
          {
            label: 'Support/query leakage inflates the report',
            value: `regression reported query MSE honest ${f3(leakage.honestQuery)} vs leaked ${f3(leakage.leakedQuery)}; 1-shot prototype accuracy honest ${f3(proto[1].proto)} vs leaked ${f3(proto[1].leaked)}`,
            detail: `Adapting on the query set and scoring on it nearly thirds the reported regression error (${f3(leakage.leakedQuery)} against honest ${f3(leakage.honestQuery)}). Its true error also improves (${f3(leakage.leakedTrue)} against ${f3(leakage.honestTrue)}), because it saw more data: leakage is an invalid estimate, not necessarily a worse model, which is exactly why it survives code review. In episodes, folding query points into the class means lifts 1-shot identity accuracy from ${f3(proto[1].proto)} to ${f3(proto[1].leaked)}, close to the honest learned metric at ${f3(proto[1].learned)}: a leaked baseline can counterfeit the method you are trying to prove.`,
          },
          {
            label: 'Negative transfer under task shift',
            value: `shifted true MSE at 0 steps: zero ${f3(methods.zero.shifted[0].trueMse)} vs MAML ${f3(methods.maml.shifted[0].trueMse)}; at 5 steps zero ${f3(methods.zero.shifted[5].trueMse)} vs MAML ${f3(methods.maml.shifted[5].trueMse)} vs learned rates ${f3(methods.mamlRates.shifted[5].trueMse)}`,
            detail: `Phase in [pi, 2pi] flips the sign of the cos x coordinate the meta-trained init is confident about, so every scalar-rate method starts far behind zero init and five steps never catch up: the prior is a liability. The learned per-coordinate rates tell the opposite story: same bad init (${f3(methods.mamlRates.shifted[0].trueMse)} at 0 steps), but the update rule transfers, reaching ${f3(methods.mamlRates.shifted[5].trueMse)} after 5 steps. Ask of any meta-learned artefact which half you are trusting, the starting point or the way of moving, because they fail independently.`,
          },
        ]}
        />
        <Formula lines={[
          'Episode: task T ~ p(T), split into support S and query Q; meta-objective E_T[ L_Q( adapt(theta, S) ) ]',
          'Inner loop: theta_T = theta - alpha * grad_S L(theta), repeated for k steps',
          'MAML meta-gradient: (I - alpha H_S)^k grad_Q L(theta_T), exact here since the model is linear in its basis',
          'FOMAML: grad_Q L(theta_T) with the Jacobian factor dropped; Reptile: theta += beta (theta_T - theta), no query set',
          'Learned inner rates: theta_T = theta - alpha_vec (.) grad_S L(theta), dL/dalpha_j = -grad_S,j * grad_Q,j',
          'Prototypes: c_k = mean of support embeddings of class k, predict argmin_k sum_d w_d (q_d - c_kd)^2',
        ]}
        />
        <Note tone="accent" label="Check" title="A colleague reports 1-shot accuracy jumping from 0.52 to 0.93 after a refactor, with no model change. Another finds their MAML init adapting worse than a zero init on a new task family. What do you check first in each case?">
          <p>{showAnswer
            ? `Whether query points leaked into the prototypes: here folding query into the class means lifts honest 1-shot identity accuracy ${f3(proto[1].proto)} to ${f3(proto[1].leaked)} with no model change at all, and a refactor that merges support and query loaders is the usual culprit. For the init, check whether the new family still matches the meta-training distribution: under the phase shift here MAML starts at true MSE ${f3(methods.maml.shifted[0].trueMse)} against zero init ${f3(methods.zero.shifted[0].trueMse)} and stays behind after 5 steps (${f3(methods.maml.shifted[5].trueMse)} vs ${f3(methods.zero.shifted[5].trueMse)}), while the learned inner rates still transfer (${f3(methods.mamlRates.shifted[5].trueMse)}). Negative transfer indicts the prior, not the adaptation machinery.`
            : 'Ask what the prototypes were averaged over, and whether the new tasks still come from the distribution the init was meta-trained on.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../in-context-learning">In-context learning</a>{' '}
          (adaptation inside a forward pass, no inner loop and no weight update, the prompt as support set),{' '}
          <a href="../fine-tuning">Fine-tuning</a>{' '}
          (adapting a pretrained model to one task, priced in optimizer memory and forgetting rather than episodes), and{' '}
          <a href="../data-leakage-deep-dive">Data leakage deep dive</a>{' '}
          (the support/query split failure at dataset scale). Selected method init: {BASIS_NAMES.map((name, j) => `${name} ${chosen.theta[j].toFixed(2)}`).join(', ')}.
        </p>
      </Plate>
    </div>
  );
}
