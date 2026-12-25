import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  BarTrack, ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import { buildLab } from './dataEngineeringModel';

const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const auc3 = (x) => x.toFixed(3);

export default function DataEngineeringForMlTrackAnimation() {
  const [lateShare, setLateShare] = useState(0.35);
  const [dupShare, setDupShare] = useState(0.15);
  const [driftShare, setDriftShare] = useState(0.1);

  const lab = useMemo(
    () => buildLab({ lateShare, dupShare, driftShare }),
    [lateShare, dupShare, driftShare],
  );
  const { joins } = lab;

  const joinRows = [
    ['Point-in-time (correct)', 'event time in window, arrived by t', joins.pit],
    ['Hindsight (final table)', 'event time in window, arrival ignored', joins.hindsight],
    ['Label-window overlap', 'window is (t, t+24h]: already reflects outcome', joins.future],
    ['No deduplication', 'duplicate deliveries counted twice', joins.noDedup],
    ['Schema drift ignored', 'cents read as units, no contract', joins.driftIgnored],
    ['Range contract', 'out-of-range values quarantined', joins.driftRange],
  ];

  return (
    <div className="space-y-6">
      <Plate
        label="Two timestamps or none"
        title="An event that existed is not an event you knew"
        note="Seeded toy, computed live: 72 entities with a drifting latent risk, events every 4 hours whose value is the current risk plus noise, 216 prediction rows. The feature is the mean of events in the 24 hours before prediction. Events in the 24 hours after prediction already reflect the outcome — planted, as a frozen account or issued refund would. Every join below runs on the identical stream and rows; only the timestamp rule changes. AUC is exact Mann-Whitney, missing features imputed with the prior mean, coverage beside it."
      >
        <Formula lines={[
          'point-in-time: event_time in (t-24h, t] AND available_at <= t',
          'hindsight: event_time in (t-24h, t], availability ignored — what a backfill from today\'s table computes',
          'label window (t, t+24h] must never intersect the feature window',
        ]} />
        <NoteRow>
          <Note label="Event time" title="When it happened">
            <p>Which window the fact belongs to. Necessary, not sufficient.</p>
          </Note>
          <Note label="Availability time" title="When you could know it">
            <p>Ingestion delay, batch schedule, correction time. The join must respect both.</p>
          </Note>
          <Note label="Knowledge time" title="When you rebuild">
            <p>A backfill sees corrections and late arrivals the original run could not. Pin it, or history moves.</p>
          </Note>
        </NoteRow>
      </Plate>

      <Plate
        label="Point-in-time joins"
        title="Hindsight changes most rows; the label window changes the answer"
        note="Same stream, same rows, six pipeline rules. Late events carry the same distribution as on-time ones here, so hindsight barely inflates AUC — but it rewrites most training rows into values production never had, which is train/serve skew by construction. The catastrophic row is the window that overlaps the label window: those events already encode the outcome."
      >
        <ControlBench label="Pipeline failures">
          <Slider label="Late arrivals" value={lateShare} min={0} max={0.8} step={0.05} onChange={setLateShare} format={(v) => pct(v, 0)} help="share of events delayed by an exponential wait, mean 20h" />
          <Slider label="Duplicate deliveries" value={dupShare} min={0} max={0.4} step={0.05} onChange={setDupShare} format={(v) => pct(v, 0)} help="same event id delivered twice" />
          <Slider label="Schema drift (cents)" value={driftShare} min={0} max={0.4} step={0.05} onChange={setDriftShare} format={(v) => pct(v, 0)} help="share of events recorded x100 under schema v2" />
        </ControlBench>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4">Join rule</th><th className="py-1 pr-4">What it admits</th>
                <th className="py-1 pr-4">AUC</th><th className="py-1 pr-4">Accuracy</th>
                <th className="py-1">Coverage</th>
              </tr>
            </thead>
            <tbody>
              {joinRows.map(([name, rule, result]) => (
                <tr key={name}>
                  <td className="py-1 pr-4">{name}</td>
                  <td className="py-1 pr-4">{rule}</td>
                  <td className="py-1 pr-4">{auc3(result.auc)}</td>
                  <td className="py-1 pr-4">{pct(result.accuracy)}</td>
                  <td className="py-1">{pct(result.coverage)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Readouts items={[
          { label: 'Rows changed by hindsight', value: pct(lab.changedShare, 0), detail: 'feature value differs from what production had' },
          { label: 'Rows with a leaked event', value: pct(joins.hindsight.leakedRows, 0), detail: 'hindsight join admits an event that arrived after t' },
          { label: 'Feature MAE without dedup', value: lab.featureMaeNoDedup.toFixed(3), detail: 'duplicates silently reweight the mean' },
        ]} />
        <Note label="What to see">
          At the defaults the hindsight join changes about 87% of rows
          yet moves AUC by only a few thousandths, because late events
          here are missing at random. Do not generalise that comfort:
          when lateness correlates with the outcome — fraud reports,
          chargebacks, manual reviews — the leaked events are the
          label, and the inflation looks like the label-window row.
          The defence is mechanical, not statistical: join on both
          timestamps, every time, and test it.
        </Note>
      </Plate>

      <Plate
        label="Watermarks"
        title="Allowed lateness buys completeness with delay"
        note="A streaming window can wait for late data before emitting. Completeness is the share of in-window events included; MAE is against the final-table feature. Waiting is not free: the training set, or the prediction, is that many hours older."
      >
        {lab.lateness.map((row) => (
          <BarTrack
            key={String(row.allowedLateness)}
            label={`wait ${row.allowedLateness === Infinity ? 'forever (final table)' : `${row.allowedLateness}h`} — completeness ${pct(row.completeness, 0)}, feature MAE ${row.mae.toFixed(3)}, AUC ${auc3(row.auc)}`}
            value={pct(row.completeness, 0)}
            width={row.completeness * 100}
            tone={row.allowedLateness === 24 ? 'accent' : 'neutral'}
          />
        ))}
        <Note label="Choosing the watermark">
          The curve is the contract: pick the wait where completeness
          stops buying feature accuracy, then route later arrivals to
          a correction path instead of silently dropping or silently
          rewriting. A watermark nobody chose is a lateness policy
          chosen by accident.
        </Note>
      </Plate>

      <Plate
        label="Freshness"
        title="A correct feature, served late, is a different feature"
        note="The latent risk drifts, so serving the feature as it stood hours ago decays. Serve lag shifts both the window and the availability cutoff back; mean age is the age of the newest event actually used."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4">Serve lag</th><th className="py-1 pr-4">AUC</th>
                <th className="py-1 pr-4">Mean feature age</th><th className="py-1">Coverage</th>
              </tr>
            </thead>
            <tbody>
              {lab.freshness.map((row) => (
                <tr key={row.serveLag}>
                  <td className="py-1 pr-4">{row.serveLag}h</td>
                  <td className="py-1 pr-4">{auc3(row.auc)}</td>
                  <td className="py-1 pr-4">{row.meanAge === null ? '—' : `${row.meanAge.toFixed(1)}h`}</td>
                  <td className="py-1">{pct(row.coverage)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="Freshness is a feature property">
          Monitor age at prediction time, not pipeline uptime. A green
          pipeline serving yesterday's values is a silent model change
          with no deploy to blame.
        </Note>
      </Plate>

      <Plate
        label="Idempotency and backfills"
        title="Run it twice, get the same dataset — or know why not"
        note="Replay counts events in one 24h window across all entities. Append-only ingestion doubles the count feature on a rerun; upsert by event id does not. The backfill table rebuilds history with knowledge capped at t + lag: corrections and late arrivals after the cap stay invisible, as they were originally."
      >
        <Readouts items={[
          { label: 'Append-only, run twice', value: `${lab.replay.appendOnce} → ${lab.replay.appendTwice}`, detail: 'count feature doubles; nothing errors' },
          { label: 'Upsert by id, run twice', value: `${lab.replay.upsertOnce} → ${lab.replay.upsertTwice}`, detail: 'same logical facts, same dataset' },
          { label: 'Rows changed, final rebuild', value: pct(lab.backfill[3].changedShare, 0), detail: 'vs the point-in-time originals' },
        ]} />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4">Backfill knowledge cap</th><th className="py-1 pr-4">Rows changed</th>
                <th className="py-1">AUC</th>
              </tr>
            </thead>
            <tbody>
              {lab.backfill.map((row) => (
                <tr key={String(row.knowledgeLag)}>
                  <td className="py-1 pr-4">{row.knowledgeLag === Infinity ? 'final tables (today)' : `t + ${row.knowledgeLag}h`}</td>
                  <td className="py-1 pr-4">{pct(row.changedShare, 0)}</td>
                  <td className="py-1">{auc3(row.auc)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="Reproducibility">
          A training set is reproducible only with its cutoff rules,
          schema contract, transform version and knowledge time pinned
          together. “Run today's query again” rebuilds a different
          dataset and calls it the same name.
        </Note>
      </Plate>

      <Plate
        label="Train/serve skew"
        title="AUC cannot see a broken scaler"
        note="Identical point-in-time features, three standardisations at serving: the training statistics, stale statistics from a shifted month, and statistics recomputed on the serving batch. Any fixed affine transform preserves ranking, so AUC is identical — threshold accuracy, calibration and the score itself are not. Batch statistics also make one row's score depend on its batchmates."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="py-1 pr-4">Serving scaler</th><th className="py-1 pr-4">AUC</th>
                <th className="py-1 pr-4">Accuracy</th><th className="py-1 pr-4">Brier</th>
                <th className="py-1">Score MAE vs training</th>
              </tr>
            </thead>
            <tbody>
              {[['Training statistics (parity)', lab.skew.same],
                ['Stale statistics', lab.skew.stale],
                ['Recomputed on serving batch', lab.skew.batch]].map(([name, result]) => (
                <tr key={name}>
                  <td className="py-1 pr-4">{name}</td>
                  <td className="py-1 pr-4">{auc3(result.auc)}</td>
                  <td className="py-1 pr-4">{pct(result.accuracy)}</td>
                  <td className="py-1 pr-4">{result.brier.toFixed(3)}</td>
                  <td className="py-1">{result.scoreMae.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note label="Check question">
          Offline AUC is unchanged after a serving change, but approval
          rates moved. Is the model fine? No — ranking survived, the
          decision threshold and calibration did not. Compare feature
          and score distributions for the same rows before and after;
          that comparison, not AUC, is the skew detector. Version the
          transform with the model and ship them together.
        </Note>
      </Plate>

      <AssessmentPanel lessonId="data-engineering-for-ml-track" title="ML data engineering check" />
    </div>
  );
}
