import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import { FAULTS, diagnose, signatureMatrix } from './debuggingModel';

const pct = (v, digits = 1) => `${(v * 100).toFixed(digits)}%`;
const pts = (v) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)} pts`;

function SignatureTable({ rows, selected, onSelect }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-slate-500">
            <th className="py-1 pr-3 font-bold">Injected fault</th>
            <th className="py-1 pr-3 font-bold">Train</th>
            <th className="py-1 pr-3 font-bold">Val</th>
            <th className="py-1 pr-3 font-bold">Prod</th>
            <th className="py-1 pr-3 font-bold">Train−val</th>
            <th className="py-1 pr-3 font-bold">Slice A−B</th>
            <th className="py-1 pr-3 font-bold">Shuffle-labels val</th>
            <th className="py-1 pr-3 font-bold">Verdict from probes</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const label = FAULTS.find((f) => f.id === row.fault)?.label || row.fault;
            const isSelected = row.fault === selected;
            return (
              <tr key={row.fault} className={`border-t border-slate-200 ${isSelected ? 'bg-slate-100' : ''}`}>
                <td className="py-1.5 pr-3">
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelect(row.fault)}
                    className={`text-left font-semibold underline-offset-2 hover:underline ${isSelected ? 'text-slate-950' : 'text-slate-700'}`}
                  >
                    {label}
                  </button>
                </td>
                <td className="py-1.5 pr-3 font-mono">{pct(row.trainAcc)}</td>
                <td className="py-1.5 pr-3 font-mono">{pct(row.valAcc)}</td>
                <td className="py-1.5 pr-3 font-mono font-bold">{pct(row.prodAcc)}</td>
                <td className="py-1.5 pr-3 font-mono">{pts(row.trainValGap)}</td>
                <td className="py-1.5 pr-3 font-mono">{pts(row.sliceGap)}</td>
                <td className="py-1.5 pr-3 font-mono">{pct(row.shuffleValAcc)}</td>
                <td className="py-1.5 pr-3 font-semibold text-slate-800">{diagnose(row).verdict}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function ModelDebugging() {
  const [fault, setFault] = useState('leakage');
  const [severity, setSeverity] = useState(0.7);
  const [trainSize, setTrainSize] = useState(800);

  const rows = useMemo(
    () => signatureMatrix({ severity, trainSize }),
    [severity, trainSize],
  );
  const selected = rows.find((r) => r.fault === fault) || rows[0];
  const control = rows.find((r) => r.fault === 'none');
  const verdict = diagnose(selected);
  const faultMeta = FAULTS.find((f) => f.id === fault);

  const probes = [
    {
      name: 'Overfit one batch (12 examples)',
      value: pct(selected.batchAcc, 0),
      healthy: '100%',
      reads: 'Can the training code fit anything at all? If not, stop: the bug is in the update rule, loss, or labels wiring — no data check can outrank it.',
    },
    {
      name: 'Initial loss',
      value: selected.initialLoss.toFixed(3),
      healthy: 'ln 2 ≈ 0.693',
      reads: 'A fresh binary classifier should start at chance. Far from ln 2 means the head, label encoding, or loss is wrong before training begins.',
    },
    {
      name: 'Shuffle labels, re-run pipeline, retrain',
      value: `${pct(selected.shuffleValAcc)} val`,
      healthy: `≈ majority ${pct(selected.majority)}`,
      reads: 'Still scoring after shuffling means features carry the label (leakage) or rows duplicate across splits. The feature pipeline must be re-run after shuffling, or a target-derived field hides.',
    },
    {
      name: 'Simple baseline (one feature)',
      value: `${pct(selected.simpleValAcc)} val`,
      healthy: 'full model clearly above',
      reads: 'If the full model cannot beat one honest feature, capacity, features, or labels are the problem — not tuning.',
    },
    {
      name: 'Hand-audit of 200 training labels',
      value: `${pct(selected.auditAgreement, 0)} agree`,
      healthy: '≈100%',
      reads: 'The only probe that directly sees label noise. Asymmetric noise (missed positives) moves the boundary; symmetric noise mostly wrecks calibration.',
    },
    {
      name: 'Train→production distribution (max SMD)',
      value: `${selected.maxSmd.toFixed(2)} SD`,
      healthy: '< 0.2 SD',
      reads: 'Standardized mean difference on raw inputs. Large values say production inputs moved; they do not by themselves prove accuracy fell.',
    },
    {
      name: 'Offline replay vs serving, same rows',
      value: `${pct(selected.replayAgreement)} agree`,
      healthy: '100%',
      reads: 'Disagreement on identical rows isolates train/serve transform skew — feature order, units, scaling version — from every data explanation.',
    },
    {
      name: 'Slice accuracy in production',
      value: `A ${pct(selected.sliceA.acc)} · B ${pct(selected.sliceB.acc)} (n=${selected.sliceB.n})`,
      healthy: 'gap within noise',
      reads: 'Aggregate accuracy can look merely mediocre while one slice is broken. Report support with every slice rate.',
    },
    {
      name: 'Strongest single feature (val AUC)',
      value: selected.maxFeatureAuc.toFixed(3),
      healthy: 'well below 1',
      reads: 'A feature that alone separates the label almost perfectly is leakage until proven otherwise — check its timestamp against prediction time.',
    },
  ];

  return (
    <div className="space-y-6">
      <Plate
        label="Reliability diagnostics"
        title="Same drop, different disease"
        note={`One known data-generating process, one logistic pipeline, and faults injected one at a time into identical seeded rows (train n=${trainSize}, validation 1,000, production 2,000). The control run scores ${pct(control.prodAcc)} in production. Several faults land production accuracy in the same low-60s — the drop alone cannot tell you which one you have. The probes can.`}
      >
        <Formula lines={[
          'true logit = −0.2 + 1.5·x₁ + 1.0·x₂ + 0.8·x₁x₂     (group B is a slice label only)',
          'diagnose = ordered probes, each with a healthy range, none told the fault',
        ]} />
        <ControlBench label="Injected fault">
          <div className="flex flex-wrap gap-2">
            {FAULTS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={fault === f.id}
                onClick={() => setFault(f.id)}
                className={`rounded border px-3 py-1.5 text-sm font-semibold ${
                  fault === f.id
                    ? 'border-orange-600 bg-orange-600 text-white'
                    : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <Slider label="Fault severity" value={severity} min={0.1} max={1} step={0.05} onChange={setSeverity} format={(v) => v.toFixed(2)} />
          <Slider label="Training rows" value={trainSize} min={200} max={2000} step={100} onChange={setTrainSize} />
        </ControlBench>
        <Readouts
          items={[
            { label: 'Train accuracy', value: pct(selected.trainAcc), detail: `loss ${selected.initialLoss.toFixed(3)} → ${selected.finalLoss.toFixed(3)}` },
            { label: 'Validation accuracy', value: pct(selected.valAcc), detail: `train−val gap ${pts(selected.trainValGap)}` },
            { label: 'Production accuracy', value: pct(selected.prodAcc), detail: `control ${pct(control.prodAcc)}, val−prod gap ${pts(selected.valProdGap)}` },
            { label: 'Majority baseline', value: pct(selected.majority), detail: 'validation, always predict the common class' },
          ]}
        />
      </Plate>

      <Plate
        label="Signature matrix"
        title="Every fault, same rows, measured signatures"
        note="Each row re-runs the whole pipeline with one fault injected; base rows, seeds, and budgets are identical, so differences are the fault, not luck. Read across: leakage is the only row validation loves and production hates; overfitting is the only huge train−val gap; the slice fault hides inside a mediocre aggregate. Click a row to inspect its probes."
      >
        <SignatureTable rows={rows} selected={fault} onSelect={setFault} />
      </Plate>

      <Plate
        label="Diagnostic probes"
        title={`Probes for: ${faultMeta?.label}`}
        note={`Stage implicated: ${faultMeta?.stage}. Each probe is measured from the same run and compared with its healthy range. The verdict below is computed from these numbers by fixed rules — it is never told which fault was injected.`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-1 pr-3 font-bold">Probe</th>
                <th className="py-1 pr-3 font-bold">Measured</th>
                <th className="py-1 pr-3 font-bold">Healthy</th>
                <th className="py-1 pr-3 font-bold">What it discriminates</th>
              </tr>
            </thead>
            <tbody>
              {probes.map((probe) => (
                <tr key={probe.name} className="border-t border-slate-200 align-top">
                  <td className="py-2 pr-3 font-semibold text-slate-800">{probe.name}</td>
                  <td className="py-2 pr-3 font-mono font-bold text-slate-900">{probe.value}</td>
                  <td className="py-2 pr-3 text-slate-600">{probe.healthy}</td>
                  <td className="py-2 pr-3 leading-6 text-slate-700">{probe.reads}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note tone="warning" label="Verdict from probes">
          <strong>{verdict.verdict}.</strong> {verdict.evidence}. Order matters: code
          checks first (one batch, initial loss), then leakage, then serving parity, then
          labels, slices, and shift, and only then capacity. Tuning before localizing
          spends the budget hiding the fault.
        </Note>
      </Plate>

      <Plate label="Failure modes" title="Where the probes themselves mislead">
        <NoteRow>
          <Note label="Symmetric label noise">
            Flipping labels symmetrically preserves the optimal boundary, so accuracy
            barely moves while probabilities rot. The audit probe and calibration checks
            see it; accuracy does not. This lab injects asymmetric noise, which is the
            kind that moves decisions.
          </Note>
          <Note label="Shift without harm">
            Covariate shift with the same P(y|x) and a well-specified model can leave
            accuracy untouched — inputs moved, the rule still holds. A large SMD is a
            reason to look, not a verdict. Here the shift also rotates the boundary,
            which is why production collapses.
          </Note>
          <Note label="Small slices">
            A slice rate on n=29 has a standard error near 9 points. Slice first, but
            carry support and uncertainty with every slice claim, or noise becomes the
            incident.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “Production accuracy fell to the low 60s, so the model is overfitting — add
          regularization.” At the default settings leakage, label noise, overfitting,
          and a slice failure all land production in that same band, and regularization
          fixes only one of them; applied to leakage it can even entrench the leaky
          feature. A validation or production drop is a symptom with many causes.
          Localize with probes that discriminate — shuffle labels, replay serving
          rows offline, audit labels, slice with support — then change one thing and
          re-measure.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="../overfitting/">Overfitting</a> ·{' '}
          <a className="font-bold underline" href="../data-leakage-deep-dive/">Data leakage deep dive</a> ·{' '}
          <a className="font-bold underline" href="../model-monitoring/">Model monitoring</a> ·{' '}
          <a className="font-bold underline" href="../cross-validation/">Cross-validation</a> ·{' '}
          <a className="font-bold underline" href="../calibration/">Calibration</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="model-debugging" title="Model debugging check" />
    </div>
  );
}
