import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack,
  ControlBench,
  Note,
  NoteRow,
  Plate,
  Readouts,
  Slider,
  Steps,
} from '../_shared/notebook';
import { CONTROL_LIMITS, DEFAULT_SCENARIO, SCENARIO_PRESETS } from './uncertaintyConfig.js';
import { buildConformalLab, buildEnsembleLab, conformalCoverageSimulation, entropyDecomposition } from './uncertaintyModel.js';

const pct = (value) => value === null ? '—' : `${(value * 100).toFixed(1)}%`;
const fixed = (value) => value === null ? '—' : !Number.isFinite(value) ? '∞' : value.toFixed(2);

export default function UncertaintyEstimation() {
  const [scenario, setScenario] = useState(DEFAULT_SCENARIO);
  const lab = useMemo(() => buildConformalLab(scenario), [scenario]);
  const ensemble = useMemo(() => buildEnsembleLab(scenario), [scenario]);
  const bald = useMemo(() => entropyDecomposition([
    ...Array(5).fill(0.5 - scenario.disagreement),
    ...Array(5).fill(0.5 + scenario.disagreement),
  ]), [scenario.disagreement]);
  const coverageSim = useMemo(() => conformalCoverageSimulation(scenario), [scenario]);
  const update = (key, value) => setScenario((current) => ({ ...current, [key]: value }));
  const applyPreset = (values) => setScenario((current) => ({ ...current, ...values }));

  return (
    <div className="nb-lesson">
      <Plate label="Coverage calibration lab" title="Uncertainty Estimation" note="Separate aleatoric from epistemic uncertainty in a seeded ensemble with known truth, decompose predictive entropy, then calibrate intervals with split conformal prediction and break its assumptions.">
        <NoteRow>
          <Note label="Decompose" title="Noise vs ignorance"><p>Aleatoric uncertainty is outcome noise; epistemic is disagreement about the function. Only one shrinks with more data.</p></Note>
          <Note label="Calibrate" title="Use held-out residuals"><p>The conformal score is measured on a calibration set the model did not fit.</p></Note>
          <Note label="Guarantee" title="Coverage is marginal"><p>Finite-sample coverage relies on calibration and future examples being exchangeable.</p></Note>
          <Note label="Shift" title="OOD breaks assumptions"><p>A narrow interval is not trustworthy merely because it came from a mathematically valid calibration procedure.</p></Note>
        </NoteRow>
      </Plate>

      <ControlBench label="Calibrate and stress the interval" actions={<button type="button" className="nb-reset" onClick={() => setScenario(DEFAULT_SCENARIO)}>Reset</button>}>
        <Slider label="Target coverage" value={scenario.targetCoverage} {...CONTROL_LIMITS.targetCoverage} format={pct} help="Requested marginal coverage on exchangeable future examples." onChange={(value) => update('targetCoverage', value)} />
        <Slider label="Calibration rows" value={scenario.calibrationSize} {...CONTROL_LIMITS.calibrationSize} format={(value) => String(value)} help="More held-out residuals make the empirical quantile less coarse." onChange={(value) => update('calibrationSize', value)} />
        <Slider label="Aleatoric noise" value={scenario.noiseScale} {...CONTROL_LIMITS.noiseScale} format={(value) => `${value}×`} help="Irreducible observation noise present in calibration and test data." onChange={(value) => update('noiseScale', value)} />
        <Slider label="Distribution shift" value={scenario.distributionShift} {...CONTROL_LIMITS.distributionShift} format={(value) => `${value}`} help="Moves test inputs and injects extrapolation bias without recalibrating." onChange={(value) => update('distributionShift', value)} />
        <Slider label="Training rows (ensemble)" value={scenario.trainSize} {...CONTROL_LIMITS.trainSize} format={(value) => String(value)} help="Bootstrap ensemble trained on x in [-2, 2]. More data shrinks epistemic variance, not noise." onChange={(value) => update('trainSize', value)} />
        <Slider label="Ensemble members" value={scenario.ensembleSize} {...CONTROL_LIMITS.ensembleSize} format={(value) => String(value)} help="Bootstrap cubic fits. Tiny ensembles estimate disagreement poorly; identical members report zero epistemic uncertainty." onChange={(value) => update('ensembleSize', value)} />
        <Slider label="Member disagreement (classification)" value={scenario.disagreement} {...CONTROL_LIMITS.disagreement} format={(value) => value.toFixed(2)} help="Half the members say 0.5-d, half say 0.5+d. Mean probability never moves." onChange={(value) => update('disagreement', value)} />
        <Slider label="Defer if width exceeds" value={scenario.abstainWidth} {...CONTROL_LIMITS.abstainWidth} format={(value) => `${value} pts`} help="A product policy layered on top of the interval, not part of the conformal guarantee." onChange={(value) => update('abstainWidth', value)} />
      </ControlBench>

      <div className="flex flex-wrap gap-2 -mt-2 mb-2" aria-label="Uncertainty presets">{SCENARIO_PRESETS.map((preset) => <button key={preset.id} type="button" className="ds-btn" onClick={() => applyPreset(preset.values)}>{preset.label}</button>)}</div>


      <Plate label="1 · Aleatoric vs epistemic" title="Seeded bootstrap ensemble, known truth" note="Truth f(x)=sin(1.5x)+0.3x, train x in [-2, 2]. Total variance = mean member residual variance (aleatoric) + variance of member means (epistemic). MC dropout and deep ensembles estimate the second term the same way: disagreement, not truth.">
        <div className="overflow-x-auto"><table className="w-full text-sm border-collapse"><thead><tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">Probe x</th><th className="py-2 pr-3">Ensemble mean</th><th className="py-2 pr-3">True f(x)</th><th className="py-2 pr-3">Aleatoric var</th><th className="py-2 pr-3">Epistemic var</th><th className="py-2">Total sd</th></tr></thead><tbody>{ensemble.probes.map((probe) => <tr key={probe.x} className="border-b border-slate-200"><td className="py-2 pr-3 tabular-nums">{probe.x.toFixed(1)}{probe.x > 2 ? ' (OOD)' : ''}</td><td className="py-2 pr-3 tabular-nums">{probe.mean.toFixed(2)}</td><td className="py-2 pr-3 tabular-nums">{probe.truth.toFixed(2)}</td><td className="py-2 pr-3 tabular-nums">{probe.aleatoric.toFixed(3)}</td><td className="py-2 pr-3 tabular-nums font-semibold">{probe.epistemic.toFixed(3)}</td><td className="py-2 tabular-nums">{Math.sqrt(probe.total).toFixed(2)}</td></tr>)}</tbody></table></div>
        <p className="nb-plate-note mt-4">Raise training rows: epistemic variance collapses, aleatoric stays at the noise floor. Raise noise: the floor itself rises. At x=2.8 every member extrapolates the same cubic family, so shared bias can exceed the disagreement — epistemic estimates never see bias all members share.</p>
        <Readouts columns={4} items={[
          { label: 'NLL, total variance (in-dist)', value: ensemble.inDistribution.nllTotal.toFixed(3), detail: 'Proper score: rewards calibrated sharpness' },
          { label: 'NLL, aleatoric only (in-dist)', value: ensemble.inDistribution.nllAleatoric.toFixed(3), detail: 'Ignoring disagreement is overconfident' },
          { label: '90% interval coverage (in-dist)', value: pct(ensemble.inDistribution.coverage90), detail: `Mean sd ${ensemble.inDistribution.sharpness.toFixed(2)} (sharpness)` },
          { label: '90% coverage under shift', value: pct(ensemble.shifted.coverage90), detail: `Test x shifted +${ensemble.shiftX.toFixed(2)}; NLL ${ensemble.shifted.nllTotal.toFixed(2)}` },
        ]} />
      </Plate>

      <div className="nb-split">
        <Plate label="2 · Predictive entropy = aleatoric + epistemic" title="High entropy is not always ignorance">
          <div className="nb-bar-stack">
            <BarTrack label="Predictive entropy H[y|x]" value={`${bald.predictive.toFixed(3)} nats`} width={bald.predictive / 0.693 * 100} tone="accent" />
            <BarTrack label="Aleatoric E[H[y|x,m]]" value={`${bald.aleatoric.toFixed(3)} nats`} width={bald.aleatoric / 0.693 * 100} tone="good" />
            <BarTrack label="Epistemic I(y;m|x), BALD" value={`${bald.epistemic.toFixed(3)} nats`} width={bald.epistemic / 0.693 * 100} tone="warn" />
          </div>
          <p className="nb-plate-note mt-4">Mean probability is pinned at 0.50, so predictive entropy never moves. At disagreement 0 every member is sure it is a coin flip: all aleatoric. At 0.45 members are confident and opposed: mostly epistemic, and worth labelling.</p>
        </Plate>
        <Plate label="Check" title="Which point should active learning label?">
          <p className="nb-plate-note">Both points have predictive entropy 0.693 nats. One has all members at p=0.50, the other half at 0.05 and half at 0.95. Label the second: its BALD score is about 0.49 nats against 0. The first is irreducible noise; more labels there teach nothing.</p>
        </Plate>
      </div>

      <Plate label="3 · Split conformal calibration" title="Residual scores determine q̂">
        <Readouts columns={4} items={[
          { label: 'Calibration n', value: String(lab.calibration.points.length), detail: 'Held-out from model fitting' },
          { label: 'q̂', value: fixed(lab.calibration.qHat), detail: 'Finite-sample score quantile' },
          { label: 'Target coverage', value: pct(scenario.targetCoverage), detail: 'Requested under exchangeability' },
          { label: 'Mean interval width', value: `${fixed(lab.metrics.meanWidth)} pts`, detail: 'Varies with predicted scale' },
        ]} />
        <p className="nb-plate-note mt-4">Normalized score: |y − ŷ| / ŝ(x). Prediction interval: ŷ(x) ± q̂·ŝ(x). The finite-sample quantile uses rank ceil((n + 1)·coverage).</p>
      </Plate>

      <div className="nb-split">
        <Plate label="4 · Empirical coverage" title="Did the interval actually contain truth?">
          <div className="nb-bar-stack">
            <BarTrack label="Requested coverage" value={pct(scenario.targetCoverage)} width={scenario.targetCoverage * 100} tone="accent" />
            <BarTrack label="Observed test coverage" value={pct(lab.metrics.empiricalCoverage)} width={lab.metrics.empiricalCoverage * 100} tone={lab.metrics.empiricalCoverage + 0.02 >= scenario.targetCoverage ? 'good' : 'bad'} />
            <BarTrack label="Deferred predictions" value={pct(lab.metrics.deferRate)} width={lab.metrics.deferRate * 100} tone={lab.metrics.deferRate > 0.5 ? 'warn' : 'accent'} />
          </div>
          <p className="nb-plate-note mt-4">Marginal is not conditional: {lab.metrics.groups.map((g) => `${g.label} covers ${pct(g.coverage)} (n=${g.n})`).join('; ')}. Conformal promises the average over future draws, not coverage in every subgroup. Repeated fresh calibration sets cover {pct(coverageSim.empirical)} of the time (exact rank/(n+1) = {pct(coverageSim.exact)}, {coverageSim.trials} seeded trials).</p>
        </Plate>
        <Plate label="5 · Selective prediction" title="Deferral is a product decision">
          <Readouts columns={3} items={[
            { label: 'All-prediction MAE', value: fixed(lab.metrics.allMae), detail: 'Before abstention' },
            { label: 'Served MAE', value: fixed(lab.metrics.servedMae), detail: 'Only non-deferred rows' },
            { label: 'Served coverage', value: pct(lab.metrics.servedCoverage), detail: 'Conditional on serving policy' },
          ]} />
          <p className="nb-plate-note mt-4">Deferring wide intervals can improve the risk profile of served predictions, but that conditional metric is not the original conformal coverage guarantee. Risk-coverage, serving narrowest first: {lab.metrics.riskCoverage.map((r) => `${pct(r.fraction)} served → MAE ${r.mae.toFixed(2)}`).join('; ')}.</p>
        </Plate>
      </div>

      <Plate label="6 · Inspect intervals" title="Prediction, interval, truth, and action">
        <div className="overflow-x-auto"><table className="w-full text-sm border-collapse"><thead><tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">x</th><th className="py-2 pr-3">Lower</th><th className="py-2 pr-3">Prediction</th><th className="py-2 pr-3">Truth</th><th className="py-2 pr-3">Upper</th><th className="py-2">Result</th></tr></thead><tbody>{lab.sampleRows.map((row) => <tr key={row.index} className="border-b border-slate-200"><td className="py-2 pr-3 tabular-nums">{row.x.toFixed(2)}</td><td className="py-2 pr-3 tabular-nums">{row.lower.toFixed(1)}</td><td className="py-2 pr-3 tabular-nums font-semibold">{row.prediction.toFixed(1)}</td><td className="py-2 pr-3 tabular-nums">{row.truth.toFixed(1)}</td><td className="py-2 pr-3 tabular-nums">{row.upper.toFixed(1)}</td><td className={`py-2 font-semibold ${!row.covered ? 'text-orange-800' : row.deferred ? 'text-orange-600' : 'text-slate-700'}`}>{!row.covered ? 'MISS' : row.deferred ? 'DEFER' : 'COVERED'}</td></tr>)}</tbody></table></div>
      </Plate>

      <Plate label="7 · Assumption audit" title="When should you trust the coverage claim?">
        <Steps items={[
          { title: 'Calibration set is separate', pass: true, body: `${lab.calibration.points.length} held-out rows set q̂; test outcomes never tune it.` },
          { title: 'Observed coverage tracks target', pass: lab.metrics.empiricalCoverage + 0.02 >= scenario.targetCoverage, body: `Observed ${pct(lab.metrics.empiricalCoverage)} vs requested ${pct(scenario.targetCoverage)}.` },
          { title: 'Exchangeability remains plausible', pass: scenario.distributionShift === 0, body: scenario.distributionShift === 0 ? 'Calibration and test are generated from the same regime.' : `Shift=${scenario.distributionShift} changes the test regime. The nominal conformal guarantee no longer applies.` },
        ]} />
      </Plate>

      <Note tone="bad" label="Failure mode" title="Conformal prediction is not an OOD shield"><p>Coverage guarantees do not survive arbitrary distribution shift. If deployment moves outside the calibration regime, monitor coverage on newly matured labels, detect shift separately, and recalibrate when the assumptions no longer describe production.</p></Note>
      <Note tone="accent" label="Takeaway" title="Uncertainty needs calibration plus assumptions"><p>Do not manufacture confidence from an arbitrary variance formula. Calibrate residuals on held-out data, state the target coverage, verify empirical coverage, and make the exchangeability assumption explicit.</p></Note>
      <p className="nb-plate-note">Cluster: <a className="font-bold underline" href="/animation/calibration">Calibration and ECE</a> ·{' '}<a className="font-bold underline" href="/animation/bayes-rule-ml">Bayes rule</a> ·{' '}<a className="font-bold underline" href="/animation/tree-ensembles">Tree ensembles</a> ·{' '}<a className="font-bold underline" href="/animation/dropout-batchnorm">Dropout</a></p>
      <AssessmentPanel lessonId="uncertainty-estimation"  title="Uncertainty estimation check" />
    </div>
  );
}
