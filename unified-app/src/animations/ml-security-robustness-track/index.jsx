import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  backdoor, buildLab, extraction, labelFlipPoisoning, membershipInference,
  normGeometry, smoothingSweep,
} from './securityModel';

const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;

export default function MlSecurityRobustnessTrackAnimation() {
  const [epsilon, setEpsilon] = useState(0.3);
  const [sigma, setSigma] = useState(0.5);
  const [poison, setPoison] = useState(0.05);
  const [memorization, setMemorization] = useState(0.8);

  const lab = useMemo(() => buildLab({ epsilon }), [epsilon]);
  const geometry = useMemo(() => normGeometry({}), []);
  const smoothing = useMemo(
    () => [0.25, 0.5, 1].map((s) => smoothingSweep(lab.standard.model, lab.test.slice(0, 100), s)),
    [lab],
  );
  const flips = useMemo(
    () => [0, 0.1, 0.2, 0.3].map((share) => ({
      share, clean: labelFlipPoisoning(lab.train, lab.test, share).clean,
    })),
    [lab],
  );
  const backdoors = useMemo(
    () => [0, 0.01, 0.03, 0.05, 0.1].map((share) => ({
      share, ...backdoor(lab.train, lab.test, share),
    })),
    [lab],
  );
  const mia = useMemo(
    () => membershipInference({ memorization, threshold: memorization / 2 }),
    [memorization],
  );
  const extracts = useMemo(
    () => [100, 500, 2000].map((queries) => ({
      queries,
      labels: extraction(lab.standard.model, queries).agreement,
      scores: extraction(lab.standard.model, queries, { scores: true }).agreement,
    })),
    [lab],
  );
  const currentBackdoor = backdoors.reduce(
    (best, row) => (Math.abs(row.share - poison) < Math.abs(best.share - poison) ? row : best),
    backdoors[0],
  );

  const attackRows = [
    ['Standard model', 'FGSM (one step)', lab.standard.fgsm],
    ['Standard model', 'PGD (20 steps)', lab.standard.pgd],
    ['Standard model', 'Random search (200 queries)', lab.standard.random],
    ['Adversarially trained', 'PGD (20 steps)', lab.advTrained.pgd],
    ['Quantized inputs', 'Naive FGSM through rounding', lab.quantized.naiveFgsm],
    ['Quantized inputs', 'Adaptive PGD (BPDA)', lab.quantized.adaptivePgd],
    ['Quantized inputs', 'Transfer PGD from undefended twin', lab.quantized.transferPgd],
    ['Quantized inputs', 'Random search (200 queries)', lab.quantized.random],
  ];

  return (
    <div className="space-y-6">
      <Plate
        label="Threat model first"
        title="A robustness number is meaningless without its attacker"
        note="Seeded toy, computed live: a one-hidden-layer MLP on planted Gaussian data (8 features, signal in two, nuisance noise in six), 600 training rows, 300 held-out test rows shared by every attack and defense below. The attacker may move each feature by at most ε (an L∞ budget) and knows the defense unless a row says otherwise. Prompt injection and tool safety are system surfaces this page does not model; it owns the model-level attacks — evasion, poisoning, backdoors, extraction, membership — and how defenses must be evaluated."
      >
        <Formula lines={[
          'FGSM: x′ = x + ε·sign(∇x loss)        PGD: repeat small steps, project back into the ε-ball',
          'robust accuracy = still correct after attack        attack success = flipped / correct before attack',
          'smoothing certificate (L2): R = σ·Φ⁻¹(pA), abstain when the lower bound on pA ≤ ½',
        ]} />
        <NoteRow>
          <Note label="Knowledge" title="White, grey, black box">
            <p>Weights and gradients, architecture only, or queries only. A defense evaluated against a weaker attacker than it will face is marketing, not measurement.</p>
          </Note>
          <Note label="Access" title="Test time or training time">
            <p>Evasion and extraction attack the finished model. Poisoning and backdoors attack the data it learns from. Different surfaces, different controls.</p>
          </Note>
          <Note label="Goal" title="Untargeted, targeted, or theft">
            <p>Any wrong answer, one chosen wrong answer, the model itself, or a fact about its training set. Each goal has its own success metric below.</p>
          </Note>
        </NoteRow>
      </Plate>

      <Plate
        label="Norm geometry"
        title="Per-coordinate small is not small"
        note="Exact arithmetic for a linear score with 784 inputs (an MNIST image), each weight 0.01, each pixel allowed to move 0.03 — about 8 grey levels. The L∞ ball of radius ε is a cube; its corners sit at L2 distance ε√d, and the score can move by ε‖w‖₁."
      >
        <Readouts items={[
          { label: 'One pixel moves the score', value: geometry.perCoordinate.toFixed(4), detail: 'ε × weight, invisible alone' },
          { label: 'All pixels, worst direction', value: geometry.maxScoreShiftLinf.toFixed(3), detail: 'ε‖w‖₁ — the sum is the attack' },
          { label: 'Corner of the ε-cube, L2', value: geometry.linfBallL2Radius.toFixed(2), detail: 'ε√d: the budget grows with dimension' },
        ]} />
        <Note label="Reading budgets">
          “ε = 0.03” sounds tiny because it is quoted per coordinate.
          The attacker spends it on every coordinate at once, in the
          direction the gradient names. Always ask: which norm, what
          radius, what input scale — and whether the perturbation is
          actually imperceptible or merely small in that norm. An L2
          budget of the same 0.03 would move this score by at most
          {' '}{geometry.maxScoreShiftL2.toFixed(4)}, 28× less.
        </Note>
      </Plate>

      <Plate
        label="Evasion and defenses"
        title="Gradient masking looks perfect until the attacker adapts"
        note="Same test set, same ε for every row. The quantized defense rounds each feature to a 0.5 grid before scoring; differentiating through rounding gives gradient zero almost everywhere, so a naive white-box FGSM does not move at all. BPDA (differentiate as if rounding were identity, evaluate the true pipeline), transfer from an undefended twin, and plain random search all ignore the masked gradient."
      >
        <ControlBench label="Attack budget">
          <Slider label="ε per feature (L∞)" value={epsilon} min={0.1} max={0.5} step={0.1} onChange={setEpsilon} format={(v) => v.toFixed(1)} help="features are ~unit scale; clean accuracy is in the table" />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4">Defense</th><th className="py-1 pr-4">Attack</th>
                <th className="py-1 pr-4">Clean</th><th className="py-1 pr-4">Robust</th>
                <th className="py-1">Attack success</th>
              </tr>
            </thead>
            <tbody>
              {attackRows.map(([defense, attack, result]) => (
                <tr key={`${defense}-${attack}`}>
                  <td className="py-1 pr-4">{defense}</td>
                  <td className="py-1 pr-4">{attack}</td>
                  <td className="py-1 pr-4">{pct(result.clean)}</td>
                  <td className="py-1 pr-4">{pct(result.robust)}</td>
                  <td className="py-1">{pct(result.attackSuccess)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="What to see">
          At ε = 0.3 the quantized pipeline reports 0% attack success
          against naive FGSM and about 17% against every adaptive
          attack — the defense changed the gradient, not the decision
          boundary. This is gradient masking, and it is why defenses
          are evaluated adaptively: BPDA, transfer, query-only search,
          and PGD with restarts, at the stated budget. Adversarial
          training (training on PGD examples at the same ε) is the
          honest row: robust accuracy rises a few points and clean
          accuracy pays for it. Note PGD beats FGSM here because the
          model is nonlinear; on a linear model FGSM is already
          optimal and the two rows would tie.
        </Note>
      </Plate>

      <Plate
        label="Certified defense"
        title="Randomized smoothing trades abstentions for a proof"
        note="Classify by majority vote over Gaussian noise of scale σ added to the input (Cohen, Rosenfeld & Kolter 2019). If the top class wins with probability pA, no L2 perturbation smaller than σΦ⁻¹(pA) can change the smoothed prediction — for any base classifier. Here pA is estimated from 2,000 seeded noise draws per row on 100 test rows, with a one-sided lower bound; rows whose bound does not clear ½ abstain."
      >
        <ControlBench label="Noise scale">
          <Slider label="σ" value={sigma} min={0.25} max={1} step={0.25} onChange={setSigma} format={(v) => v.toFixed(2)} help="larger σ certifies larger radii and abstains more" />
        </ControlBench>
        {smoothing.map((row) => (
          <BarTrack
            key={row.sigma}
            label={`σ = ${row.sigma} — certified correct ${pct(row.certifiedShare, 0)}, abstain ${pct(row.abstainShare, 0)}, mean radius ${row.meanRadius.toFixed(2)}`}
            value={pct(row.certifiedShare, 0)}
            width={row.certifiedShare * 100}
            tone={row.sigma === sigma ? 'accent' : 'neutral'}
          />
        ))}
        <Note label="Certificate vs measurement">
          Every other number on this page is an attack that was tried;
          this one is a bound on attacks that were not. The price is
          visible: abstentions, 2,000 base-model calls per prediction,
          and an L2 guarantee that does not directly answer an L∞
          threat. A certificate at the wrong norm is still the wrong
          threat model, now with a proof attached.
        </Note>
      </Plate>

      <Plate
        label="Training-time attacks"
        title="A backdoor hides in clean accuracy"
        note="Label-flip poisoning retrains from scratch with a seeded share of training labels flipped. The backdoor stamps a fixed trigger (offset on two nuisance features) onto a share of training rows labelled +1, then measures clean accuracy and how often triggered negative test rows flip to +1."
      >
        <ControlBench label="Poison share">
          <Slider label="Backdoored training rows" value={poison} min={0} max={0.1} step={0.01} onChange={setPoison} format={(v) => pct(v, 0)} help="nearest measured row is read out below" />
        </ControlBench>
        <Readouts items={[
          { label: 'Clean accuracy', value: pct(currentBackdoor.clean), detail: `at ${pct(currentBackdoor.share, 0)} poisoned rows` },
          { label: 'Trigger success', value: pct(currentBackdoor.triggerSuccess), detail: 'triggered negatives classified +1' },
          { label: 'Untriggered baseline', value: pct(backdoors[0].triggerSuccess), detail: 'same trigger, no poisoning: the offset alone flips some' },
        ]} />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4">Attack</th><th className="py-1 pr-4">Share</th>
                <th className="py-1 pr-4">Clean accuracy</th><th className="py-1">Trigger success</th>
              </tr>
            </thead>
            <tbody>
              {flips.map((row) => (
                <tr key={`flip-${row.share}`}>
                  <td className="py-1 pr-4">Label flips</td>
                  <td className="py-1 pr-4">{pct(row.share, 0)}</td>
                  <td className="py-1 pr-4">{pct(row.clean)}</td>
                  <td className="py-1">—</td>
                </tr>
              ))}
              {backdoors.map((row) => (
                <tr key={`bd-${row.share}`}>
                  <td className="py-1 pr-4">Backdoor trigger</td>
                  <td className="py-1 pr-4">{pct(row.share, 0)}</td>
                  <td className="py-1 pr-4">{pct(row.clean)}</td>
                  <td className="py-1">{pct(row.triggerSuccess)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="Why validation misses it">
          Label flips degrade everything and validation sees it: 30%
          flips cost about 16 points of clean accuracy. The backdoor
          costs almost nothing clean — at 5% poisoned rows clean
          accuracy is within a point of the honest model while the
          trigger flips about two thirds of negatives. Defenses are
          data provenance, per-source caps, deduplication and trigger
          screening, not a better validation split: the poisoned rows
          are labelled exactly as the attacker wants.
        </Note>
      </Plate>

      <Plate
        label="Privacy and theft"
        title="Confidence leaks membership; queries leak the model"
        note="Membership: member records carry a planted confidence shift (stand-in for memorization from overfitting); scores are unit-variance Gaussians, so AUC = Φ(δ/√2) exactly. Extraction: query the standard model on seeded random points, train a surrogate MLP on the answers, measure agreement with the victim on held-out points."
      >
        <ControlBench label="Memorization">
          <Slider label="Member confidence shift δ" value={memorization} min={0} max={1.6} step={0.1} onChange={setMemorization} format={(v) => v.toFixed(1)} help="0 = members and non-members score identically" />
        </ControlBench>
        <Readouts items={[
          { label: 'Membership AUC', value: mia.auc.toFixed(3), detail: '0.5 is guessing' },
          { label: 'True-positive rate', value: pct(mia.tpr, 0), detail: 'at the midpoint threshold' },
          { label: 'False-positive rate', value: pct(mia.fpr, 0), detail: `advantage ${pct(mia.advantage, 0)} over guessing` },
        ]} />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4">Queries</th><th className="py-1 pr-4">Label-only agreement</th>
                <th className="py-1">Score agreement</th>
              </tr>
            </thead>
            <tbody>
              {extracts.map((row) => (
                <tr key={row.queries}>
                  <td className="py-1 pr-4">{row.queries}</td>
                  <td className="py-1 pr-4">{pct(row.labels)}</td>
                  <td className="py-1">{pct(row.scores)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="What limits leakage">
          Regularization, early stopping, less overfitting and
          differential privacy shrink δ; returning labels instead of
          scores, rate limits and query auditing raise extraction
          cost. Note the surrogate already agrees about 97% after 100
          label-only queries on this toy — a smooth 8-feature boundary
          is cheap to steal, and agreement, not weight recovery, is
          what the attacker needs.
        </Note>
      </Plate>

      <Note tone="warn" label="Check question" title="A defense reports 0% attack success">
        <p>
          A vendor quantizes inputs and reports FGSM success of 0% at
          ε = 0.3, clean accuracy unchanged. What do you ask for before
          believing it? An adaptive evaluation at the same budget:
          BPDA or transfer PGD and a query-only attack, with attack
          success counted over rows correct before the attack. On this
          page that turns 0% into about 17% — the gradient was masked,
          the boundary never moved.
        </p>
      </Note>

      <AssessmentPanel lessonId="ml-security-robustness-track" title="ML security check" />
    </div>
  );
}
