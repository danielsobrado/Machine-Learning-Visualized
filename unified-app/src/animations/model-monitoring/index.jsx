import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack,
  ControlBench,
  Formula,
  Note,
  NoteRow,
  Plate,
  Readouts,
  Slider,
  Steps,
} from '../_shared/notebook';
import {
  CONTROL_LIMITS,
  DEFAULT_SCENARIO,
  DETECTOR_DEFAULTS,
  DETECTOR_LIMITS,
  DRIFT_TYPES,
  INCIDENT_HOUR,
  SCENARIOS,
  WINDOW_SIZES,
} from './monitoringConfig.js';
import { buildDetectorLab, buildMonitoringLab } from './monitoringModel.js';

const pct = (value) => `${(value * 100).toFixed(1)}%`;
const fixed = (value, digits = 3) => (Number.isFinite(value) ? value.toFixed(digits) : '—');
const delay = (value) => (value === null ? '—' : `${value} win`);

function DetectorTable({ rows }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr>
            <th className="py-2 pr-3">Detector</th>
            <th className="py-2 pr-3">Rule</th>
            <th className="py-2 pr-3">False alarm (pre-shift)</th>
            <th className="py-2 pr-3">Alerts post-shift</th>
            <th className="py-2">Median windows to alert</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-slate-200">
              <td className="py-2 pr-3 font-semibold">{row.label}</td>
              <td className="py-2 pr-3">{row.rule}</td>
              <td className="py-2 pr-3">{pct(row.falseAlarmRate)}</td>
              <td className="py-2 pr-3">{pct(row.detectionRate)}</td>
              <td className="py-2">{delay(row.medianDelay)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ModelMonitoring() {
  const [detector, setDetector] = useState(DETECTOR_DEFAULTS);
  const [config, setConfig] = useState(DEFAULT_SCENARIO);
  const lab = useMemo(() => buildDetectorLab(detector), [detector]);
  const incident = useMemo(() => buildMonitoringLab(config), [config]);
  const drift = DRIFT_TYPES.find((item) => item.id === detector.driftType);
  const scenario = SCENARIOS.find((item) => item.id === config.scenarioId);
  const updateDetector = (key, value) => setDetector((current) => ({ ...current, [key]: value }));
  const update = (key, value) => setConfig((current) => ({ ...current, [key]: value }));
  const maxPsi = Math.max(...incident.visible.map((row) => row.psi), config.psiThreshold, 0.01);
  const maxDrop = Math.max(...incident.visible.map((row) => Math.max(0, row.accuracyDrop)), config.accuracyDropThreshold, 0.01);
  const maxLatency = Math.max(...incident.visible.map((row) => row.p95Latency), config.latencyBudget, 1);

  return (
    <div className="nb-lesson">
      <Plate
        label="Production observability lab"
        title="Model Monitoring"
        note="Monitoring is not one health score. Inputs, scores, outcomes and serving fail on different clocks — and every detector trades false alarms against detection delay. PSI 0.2 is not a law of nature: its meaning depends on window size."
      >
        <NoteRow>
          <Note label="Unlabeled" title="Watch what is available now"><p>Feature, score and data-quality drift are measurable immediately, but they do not prove prediction quality changed.</p></Note>
          <Note label="Labeled" title="Outcome metrics arrive later"><p>Accuracy and calibration become trustworthy only after labels mature — and only for the rows that get labels.</p></Note>
          <Note label="Diagnosis" title="Signals are not causes"><p>An alert says a statistic crossed a line. Whether the model is wrong, and why, is a separate investigation.</p></Note>
        </NoteRow>
        <Formula lines={[
          'PSI = Σ (qᵢ − pᵢ) ln(qᵢ/pᵢ)        CUSUM: Sₜ = max(0, Sₜ₋₁ + zₜ − k)',
          'E[PSI | no drift] ≈ (B−1)/n  for B bins and window n — thresholds must scale with n',
        ]} />
      </Plate>

      <ControlBench label="Detector lab: seeded streams, identical for every detector" actions={<button type="button" className="nb-reset" onClick={() => setDetector(DETECTOR_DEFAULTS)}>Reset</button>}>
        <label className="nb-slider">
          <span className="nb-slider-head"><span>Drift type</span><b>{drift.label}</b></span>
          <select value={detector.driftType} onChange={(event) => updateDetector('driftType', event.target.value)} className="w-full rounded border border-slate-300 bg-white px-2 py-2">
            {DRIFT_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <small>{drift.description}</small>
        </label>
        <Slider label="Shift magnitude" value={detector.shift} {...DETECTOR_LIMITS.shift} format={(v) => `${v.toFixed(1)}σ`} help="Size of the change at window 11 of 26, in feature standard deviations." onChange={(v) => updateDetector('shift', v)} />
        <Slider label="Window size" value={detector.windowIndex} {...DETECTOR_LIMITS.windowIndex} format={(v) => `${WINDOW_SIZES[v]} rows`} help="Rows per monitoring window. Windows are nested prefixes of the same stream." onChange={(v) => updateDetector('windowIndex', v)} />
        <Slider label="Sigma threshold" value={detector.sigmaThreshold} {...DETECTOR_LIMITS.sigmaThreshold} format={(v) => `${v.toFixed(2)}σ`} help="Mean/EWMA/score alert line; CUSUM and KS lines scale from it (stated in the table)." onChange={(v) => updateDetector('sigmaThreshold', v)} />
        <Slider label="PSI threshold" value={detector.psiThreshold} {...DETECTOR_LIMITS.psiThreshold} format={(v) => v.toFixed(2)} help="The famous 0.1/0.2 cutoffs, applied to the larger of two features." onChange={(v) => updateDetector('psiThreshold', v)} />
        <Slider label="Label delay" value={detector.labelDelay} {...DETECTOR_LIMITS.labelDelay} format={(v) => `${v} windows`} help="Performance detector sees a window's labels this many windows late." onChange={(v) => updateDetector('labelDelay', v)} />
      </ControlBench>

      <Plate label="1 · Ground truth" title="What actually changed (120 seeded runs, known shift time)">
        <Readouts columns={4} items={[
          { label: 'Accuracy before → after', value: `${pct(lab.before.accuracy)} → ${pct(lab.after.accuracy)}`, detail: 'True labels, pooled over runs' },
          { label: 'Prevalence before → after', value: `${pct(lab.before.prevalence)} → ${pct(lab.after.prevalence)}`, detail: 'Positive-label frequency' },
          { label: 'Mean PSI before → after', value: `${fixed(lab.before.meanPsi)} → ${fixed(lab.after.meanPsi)}`, detail: `Max of 2 features, ${lab.windowSize}-row windows` },
          { label: 'Analytic drift size', value: `PSI ${fixed(lab.analytic.psi)} · KS ${fixed(lab.analytic.ks)}`, detail: `JS ${fixed(lab.analytic.js)} nats · W₁ ${fixed(lab.analytic.wasserstein, 2)}σ (covariate types)` },
        ]} />
        <p className="nb-plate-note mt-4">
          Toy, stated plainly: relevant feature x ~ N(1,1), monitored feature z ~ N(0,1), model sigmoid(1.7(x−0.2)).
          Every detector reads identical streams, so differences are the detectors, not luck. “Alerts post-shift” must be
          read against the false-alarm column — a detector that always fires detects everything.
        </p>
      </Plate>

      <Plate label="2 · Detectors" title="False alarms against detection delay, same streams">
        <DetectorTable rows={lab.detectors} />
        <p className="nb-plate-note mt-4">
          Try the null first: at {lab.windowSize}-row windows the PSI rule's false-alarm rate is the price of a fixed
          0.2 cutoff. Under no drift E[PSI] ≈ {fixed(lab.analytic.expectedNullPsi)} with a known reference and
          ≈ {fixed(lab.analytic.expectedNullPsiEstimatedRef)} when the reference is estimated from the same number of rows —
          before taking the max over features and checking every window.
        </p>
      </Plate>

      <div className="nb-split">
        <Plate label="3 · Threshold sweep" title="Stricter is quieter and slower">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead><tr><th className="py-2 pr-3">σ line</th><th className="py-2 pr-3">EWMA false / post</th><th className="py-2">CUSUM false / post</th></tr></thead>
              <tbody>
                {lab.sigmaSweep.map((row) => (
                  <tr key={row.threshold} className="border-t border-slate-200">
                    <td className="py-2 pr-3 font-semibold">{row.threshold.toFixed(1)}σ</td>
                    <td className="py-2 pr-3">{pct(row.ewma.falseAlarmRate)} / {pct(row.ewma.detectionRate)} ({delay(row.ewma.medianDelay)})</td>
                    <td className="py-2">{pct(row.cusum.falseAlarmRate)} / {pct(row.cusum.detectionRate)} ({delay(row.cusum.medianDelay)})</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto mt-4">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead><tr><th className="py-2 pr-3">PSI line</th><th className="py-2">PSI false / post (median)</th></tr></thead>
              <tbody>
                {lab.psiSweep.map((row) => (
                  <tr key={row.threshold} className="border-t border-slate-200">
                    <td className="py-2 pr-3 font-semibold">{row.threshold.toFixed(2)}</td>
                    <td className="py-2">{pct(row.psi.falseAlarmRate)} / {pct(row.psi.detectionRate)} ({delay(row.psi.medianDelay)})</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Plate>

        <Plate label="4 · Window sweep" title="Bigger windows: calmer PSI, later answers">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-left text-sm">
              <thead><tr><th className="py-2 pr-3">Rows/window</th><th className="py-2 pr-3">E[PSI|null]</th><th className="py-2 pr-3">EWMA false / post</th><th className="py-2">PSI false / post</th></tr></thead>
              <tbody>
                {lab.windowSweep.map((row) => (
                  <tr key={row.size} className="border-t border-slate-200">
                    <td className="py-2 pr-3 font-semibold">{row.size}</td>
                    <td className="py-2 pr-3">{fixed(row.expectedNullPsi)} ({fixed(row.expectedNullPsiEstimatedRef)} est. ref)</td>
                    <td className="py-2 pr-3">{pct(row.ewma.falseAlarmRate)} / {pct(row.ewma.detectionRate)}</td>
                    <td className="py-2">{pct(row.psi.falseAlarmRate)} / {pct(row.psi.detectionRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="nb-plate-note mt-4">
            Sequential checking multiplies chances to false-alarm: 20 features checked hourly at a per-check
            false-alarm rate of 1% gives a {pct(lab.analytic.familywise)} chance of at least one false alarm per day.
            Budget the family-wise rate, not the per-check rate.
          </p>
        </Plate>
      </div>

      <div className="nb-split">
        <Plate label="5 · Slices" title="Aggregate accuracy can rise while every slice falls">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead><tr><th className="py-2 pr-3">Slice</th><th className="py-2 pr-3">Accuracy</th><th className="py-2">Share of traffic</th></tr></thead>
              <tbody>
                {lab.simpson.slices.map((row) => (
                  <tr key={row.name} className="border-t border-slate-200">
                    <td className="py-2 pr-3 font-semibold">{row.name}</td>
                    <td className="py-2 pr-3">{pct(row.beforeAcc)} → {pct(row.afterAcc)}</td>
                    <td className="py-2">{pct(row.beforeShare)} → {pct(row.afterShare)}</td>
                  </tr>
                ))}
                <tr className="border-t border-slate-200">
                  <td className="py-2 pr-3 font-semibold">Aggregate</td>
                  <td className="py-2 pr-3">{pct(lab.simpson.before)} → {pct(lab.simpson.after)}</td>
                  <td className="py-2">mix shifted to the easy slice</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="nb-plate-note mt-4">Monitor slices and the mix separately; the aggregate alone certifies the wrong thing.</p>
        </Plate>

        <Plate label="6 · Labels and loops" title="Delayed, selective, and self-confirming labels">
          <Steps items={[
            { title: 'Delayed labels', pass: true, body: 'Performance alerts inherit the label delay plus aggregation time. Proxy signals buy time; they do not replace outcomes.' },
            { title: 'Selective labels', pass: false, body: 'If only approved cases get outcomes, measured accuracy describes the approved subset. Errors on rejected cases are unobserved, not absent.' },
            { title: 'Feedback loops', pass: false, body: 'Retraining on data the model itself filtered teaches it its own decisions. Keep a randomized holdout or exploration slice to break the loop.' },
            { title: 'Canary and shadow', pass: true, body: 'Route a small slice to the candidate (canary) or score without acting (shadow) so a retrain is compared on live traffic before it owns decisions.' },
          ]} />
        </Plate>
      </div>

      <Note tone="accent" label="Check question" title="PSI jumps to 0.25 on 50-row windows. Has accuracy fallen?">
        <details>
          <summary className="cursor-pointer font-semibold">Reveal answer</summary>
          <p className="mt-2">
            Not necessarily — and at 50 rows, maybe nothing drifted at all. Under no drift E[PSI] ≈ 4/50 = 0.08 per
            feature with a known reference (0.16 with an estimated one), and the max over features checked every
            window crosses 0.2 in most null runs above. Even a real PSI jump can be an irrelevant feature or a
            data-quality break with accuracy untouched; and concept drift drops accuracy with PSI quiet. PSI is a
            prompt to investigate, sized against its null distribution — never an accuracy measurement.
          </p>
        </details>
      </Note>

      <ControlBench label="Incident replay: one production timeline" actions={<button type="button" className="nb-reset" onClick={() => setConfig(DEFAULT_SCENARIO)}>Reset</button>}>
        <label className="nb-slider">
          <span className="nb-slider-head"><span>Incident</span><b>{scenario.label}</b></span>
          <select value={config.scenarioId} onChange={(event) => update('scenarioId', event.target.value)} className="w-full rounded border border-slate-300 bg-white px-2 py-2">
            {SCENARIOS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <small>{scenario.description}</small>
        </label>
        <Slider label="Observe through hour" value={config.currentHour} {...CONTROL_LIMITS.currentHour} format={(v) => `h${v}`} help={`Incident begins at h${INCIDENT_HOUR}.`} onChange={(v) => update('currentHour', v)} />
        <Slider label="Label delay" value={config.labelDelay} {...CONTROL_LIMITS.labelDelay} format={(v) => `${v}h`} help="Recent outcomes are unavailable until this delay passes." onChange={(v) => update('labelDelay', v)} />
        <Slider label="PSI alert" value={config.psiThreshold} {...CONTROL_LIMITS.psiThreshold} format={(v) => v.toFixed(2)} help="Input-drift threshold on 80-row hourly windows." onChange={(v) => update('psiThreshold', v)} />
        <Slider label="Accuracy-drop alert" value={config.accuracyDropThreshold} {...CONTROL_LIMITS.accuracyDropThreshold} format={pct} help="Alert when mature labels show this much degradation." onChange={(v) => update('accuracyDropThreshold', v)} />
        <Slider label="p95 latency budget" value={config.latencyBudget} {...CONTROL_LIMITS.latencyBudget} format={(v) => `${v} ms`} help="Operational SLO, independent of prediction quality." onChange={(v) => update('latencyBudget', v)} />
      </ControlBench>

      <Plate label="Replay baseline" title="Reference behavior before the incident">
        <Readouts columns={4} items={[
          { label: 'Baseline accuracy', value: pct(incident.baseline.accuracy), detail: 'Mature reference labels' },
          { label: 'Baseline prevalence', value: pct(incident.baseline.prevalence), detail: 'Positive-label frequency' },
          { label: 'Baseline Brier', value: fixed(incident.baseline.brier), detail: 'Probability error' },
          { label: 'Baseline p95 latency', value: `${incident.baseline.p95Latency.toFixed(0)} ms`, detail: 'Serving reference' },
        ]} />
      </Plate>

      <div className="nb-split">
        <Plate label="Unlabeled signals" title="Input PSI is available immediately">
          <div className="nb-bar-stack">
            {incident.visible.map((row) => (
              <BarTrack key={`psi-${row.hour}`} label={`h${row.hour} PSI`} value={fixed(row.psi)} width={(row.psi / maxPsi) * 100} tone={row.alerts.drift ? 'bad' : 'accent'} />
            ))}
          </div>
          <p className="nb-plate-note mt-4">Concept drift can leave PSI quiet: P(x) is stable while P(y|x) changes.</p>
        </Plate>
        <Plate label="Delayed outcomes" title="Performance only exists where labels matured">
          <div className="nb-bar-stack">
            {incident.visible.map((row) => (
              <BarTrack key={`perf-${row.hour}`} label={`h${row.hour} accuracy drop`} value={row.labelsAvailable ? pct(Math.max(0, row.accuracyDrop)) : 'labels pending'} width={row.labelsAvailable ? (Math.max(0, row.accuracyDrop) / maxDrop) * 100 : 0} tone={row.alerts.performance ? 'bad' : row.labelsAvailable ? 'accent' : 'warn'} />
            ))}
          </div>
          <p className="nb-plate-note mt-4">At h{config.currentHour}, labels newer than h{Math.max(0, config.currentHour - config.labelDelay)} are still pending.</p>
        </Plate>
      </div>

      <Plate label="Operational SLO" title="Latency can fail while model quality stays fine">
        <div className="nb-bar-stack">
          {incident.visible.map((row) => <BarTrack key={`lat-${row.hour}`} label={`h${row.hour} p95`} value={`${row.p95Latency.toFixed(0)} ms`} width={(row.p95Latency / maxLatency) * 100} tone={row.alerts.latency ? 'bad' : 'accent'} />)}
        </div>
        <Readouts columns={3} items={[
          { label: 'First alert', value: incident.firstAlert ? `h${incident.firstAlert.hour}` : 'none', detail: incident.firstAlert ? `Incident starts h${INCIDENT_HOUR}` : 'No rule crossed' },
          { label: 'Detection delay', value: incident.detectionDelay === null ? '—' : `${incident.detectionDelay}h`, detail: 'First alert minus incident start' },
          { label: 'Latest mature accuracy', value: incident.latestMature ? pct(incident.latestMature.metrics.accuracy) : 'pending', detail: incident.latestMature ? `h${incident.latestMature.hour}` : 'No labels yet' },
        ]} />
      </Plate>

      <Note tone="accent" label="Takeaway" title="Retrain on evidence, not on a single proxy">
        <p>
          A defensible trigger combines signals: input or score drift beyond its null distribution, sliced
          performance on mature labels, data-quality checks, and a canary comparison for the candidate. Any one
          alone either false-alarms, arrives late, or cannot see the failure that matters.
        </p>
        <p className="mt-2">
          Related:{' '}
          <a className="font-bold underline" href="/animation/uncertainty-estimation">Uncertainty estimation</a> ·{' '}
          <a className="font-bold underline" href="/animation/calibration">Calibration</a> ·{' '}
          <a className="font-bold underline" href="/animation/frontier-evaluation-safety">Frontier evaluation safety</a> ·{' '}
          <a className="font-bold underline" href="/animation/conditional-probability">Conditional probability</a>
        </p>
      </Note>
      <AssessmentPanel lessonId="model-monitoring" title="Model monitoring check" />
    </div>
  );
}
