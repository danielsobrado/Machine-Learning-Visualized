import React, { useMemo, useState } from 'react';
import { Formula, Note, Plate, Readouts, Steps } from '../_shared/notebook';
import {
  BASELINE, CLEAN, CORRUPTED, TARGET, TOY, buildCircuitsLab, forward,
} from './circuitsModel.js';

const fmt = (v, d = 2) => v.toFixed(d);
const pct = (v, d = 0) => `${(v * 100).toFixed(d)}%`;

const MODES = [
  { id: 'intact', label: 'Intact clean prompt D A B E A', sequence: CLEAN, ablate: [] },
  { id: 'no-primary', label: 'Ablate primary induction head (L1)', sequence: CLEAN, ablate: ['primary'] },
  { id: 'no-both', label: 'Ablate primary + backup (L1 + L2)', sequence: CLEAN, ablate: ['primary', 'backup'] },
  { id: 'no-prev', label: 'Ablate previous-token head (L0)', sequence: CLEAN, ablate: ['prev'] },
  { id: 'corrupted', label: 'Corrupted prompt D C B E A (first A replaced)', sequence: CORRUPTED, ablate: [] },
];

export default function MechInterpCircuits() {
  const [modeId, setModeId] = useState('intact');
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildCircuitsLab, []);
  const mode = MODES.find((m) => m.id === modeId);
  const run = useMemo(
    () => forward(mode.sequence, { ablate: mode.ablate }),
    [mode],
  );
  const byId = Object.fromEntries(lab.ablation.rows.map((r) => [r.id, r]));
  const patchById = Object.fromEntries(lab.patching.rows.map((r) => [r.id, r]));

  const W = 800; const H = 300;
  const tokenX = (i) => 110 + i * 145;
  const tokenY = 235;
  const arc = (from, to, lift) => {
    const x1 = tokenX(from); const x2 = tokenX(to);
    return `M ${x1} ${tokenY - 26} Q ${(x1 + x2) / 2} ${tokenY - 26 - lift} ${x2} ${tokenY - 26}`;
  };

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Mechanistic interpretability: circuits"
        title="Ablate the head and the backup takes over"
        note={`Exact constructed toy, honestly disclosed: a hand-wired 3-layer attention-only transformer (d_model ${TOY.dModel}, vocab ${TOY.vocab} letters A-H, no MLPs, weights set by construction, not trained) implementing an induction circuit, so every number below is computed from those weights and pinned by tests. It is not a trained model and not a frontier model: in real models circuits like this are discovered in trained weights, spread over many heads and MLPs, and only approximately this clean. The backup head's compensation here is planted through RMSNorm (the primary's large write inflates the residual norm and shrinks the backup's query); real hydra-effect backups are learned, and the mechanism differs in detail while the measurement trap is the same. Conventions: logit difference is logit(B) - logit(A) at the final position, B being the token that followed A earlier and A the repeat baseline; patching recovery is (patched - corrupted) / (clean - corrupted), so 1 is clean-like and 0 is corrupted-like; copying accuracy is argmax over a seeded suite (seed ${TOY.seed}) of [filler, A, B, filler, A] prompts sharing the same inputs across every ablation. Neighbours: residual stream (the shared bus these heads read and write, and superposition), self-attention (the QKV mechanism being composed), transformer (the full architecture this toy strips down).`}
      >
        <Steps items={[
          { title: 'A circuit is a composition, not a component', body: 'In-context copying -- see A B earlier, meet A again, predict B -- is done by two heads composing across layers. A previous-token head in layer 0 writes "the token before me" into each position\'s residual stream. An induction head in layer 1 then queries with the current token, matches keys built from that previous-token information, and copies the token at the matched position. Neither head copies alone: the first writes the index, the second reads it. This is the induction circuit found in trained transformers (Elhage et al. 2021, Olsson et al. 2022), rebuilt here with constructed weights so each part can be measured exactly.', pass: true },
          { title: 'Patching separates necessary from sufficient', body: 'Activation patching copies an activation from one run into another and watches the output. Patching the clean activation into a corrupted run tests sufficiency: can this site alone restore the behaviour? Patching the corrupted activation into the clean run tests necessity: does destroying this site destroy the behaviour? They are different questions with different answers, and a site can be one without the other. A control site that is identical in both runs must do exactly nothing, or the experiment itself is broken.', pass: true },
          { title: 'Ablation understates importance when backups exist', body: 'Zeroing a head and measuring the drop is the obvious importance test, and it lies when another head can compensate. In trained models, ablating a head often recruits backup heads that were previously suppressed -- the hydra effect (McGrath et al. 2023) -- so the measured drop is the importance minus the compensation. Joint ablation, and watching the backup\'s own attention and output while you ablate, exposes what single-head ablation hides.', pass: true },
          { title: 'The logit lens reads the residual, with limits', body: 'Applying the final unembedding to intermediate residuals (the logit lens, nostalgebraist 2020) shows when a prediction becomes readable. But it only sees information already written in unembedding-aligned directions. The previous-token head is causally essential here and completely invisible to the lens, because it writes an index, not a prediction. In real models the final norm and a rotated residual basis make the lens approximate on top of that; tuned lenses learn a per-layer correction.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`Attention from the final position in mode ${mode.label}: primary induction head puts ${pct(run.heads.primary.attention[4][2])} on the B position, backup head ${pct(run.heads.backup.attention[4][2])}; predicted next token ${TOY.tokens[run.prediction]}, logit difference ${fmt(run.logitDiff)}`}>
          <text x="40" y="30" fontSize="12.5" fill="#334155">
            {`Attention from the final position (${mode.label}) · gold = L1 primary, violet = L2 backup · arc width is attention weight`}
          </text>
          {run.heads.primary.attention[4].map((weight, j) => (
            <path key={`primary-${j}`} d={arc(4, j, 60 + (4 - j) * 22)} fill="none"
              stroke="#d97706" strokeWidth={0.5 + weight * 9} opacity={0.25 + weight * 0.75} />
          ))}
          {run.heads.backup.attention[4].map((weight, j) => (
            <path key={`backup-${j}`} d={arc(4, j, 34 + (4 - j) * 22)} fill="none"
              stroke="#7c3aed" strokeWidth={0.5 + weight * 9} opacity={0.25 + weight * 0.75} />
          ))}
          {mode.sequence.map((token, i) => (
            <g key={i}>
              <rect x={tokenX(i) - 30} y={tokenY - 24} width="60" height="48" rx="6"
                fill={i === 2 ? '#fef3c7' : i === 4 ? '#ede9fe' : '#f1f5f9'} stroke="#94a3b8" />
              <text x={tokenX(i)} y={tokenY + 6} fontSize="20" textAnchor="middle" fill="#1e293b">
                {TOY.tokens[token]}
              </text>
              <text x={tokenX(i)} y={tokenY + 42} fontSize="11" textAnchor="middle" fill="#64748b">
                {`pos ${i}${i === 2 ? ' (source)' : i === 4 ? ' (query)' : ''}`}
              </text>
            </g>
          ))}
          <text x="40" y={H - 12} fontSize="12.5" fill="#334155">
            {`Prediction: ${TOY.tokens[run.prediction]} · logit(B) - logit(A) = ${fmt(run.logitDiff)} · primary attention to source ${pct(run.heads.primary.attention[4][2])}, backup ${pct(run.heads.backup.attention[4][2])}`}
          </text>
        </svg>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            Intervention
            <select value={modeId} onChange={(e) => setModeId(e.target.value)}>
              {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          <p className="text-sm">
            {`Watch the violet backup arcs: intact, the backup puts only ${pct(byId.clean.backupAttentionToSource)} on the source because the primary's write inflates the residual norm and shrinks its query. Ablate the primary and the backup sharpens to ${pct(byId['no-primary'].backupAttentionToSource)} and copying survives. Ablate both and the prediction collapses to repeating A.`}
          </p>
        </div>

        <Readouts columns={3} items={[
          {
            label: 'Induction circuit: copying measured, not asserted',
            value: `intact copying accuracy ${pct(byId.clean.accuracy)} over 224 seeded prompts, mean logit(B) - logit(A) ${fmt(byId.clean.meanLogitDiff)}; canonical D A B E A logit difference ${fmt(lab.clean.logitDiff)}, primary attention to the B position ${pct(byId.clean.primaryAttentionToSource)}`,
            detail: `The composition is exact: L0 writes previous-token identity into dims 8-15 of every position, L1 queries with current-token identity against keys from those dims, so on D A B E A the final A matches only the B position (its predecessor was A) and the value path copies B into the output slot. Remove the index (ablate L0) and copying accuracy falls to ${pct(byId['no-prev'].accuracy)} with mean logit difference ${fmt(byId['no-prev'].meanLogitDiff)}: both induction heads attend diffusely and copy a mixture that includes the current A. That is the sense in which the circuit, not either head, is the unit that copies.`,
          },
          {
            label: 'Activation patching: necessity vs sufficiency',
            value: lab.patching.rows.map((r) => `${r.label}: sufficiency recovery ${fmt(r.sufficiencyRecovery)}, necessity recovery ${fmt(r.necessityRecovery)}`).join(' · '),
            detail: `Clean logit difference ${fmt(lab.clean.logitDiff)}, corrupted (D C B E A) ${fmt(lab.corrupted.logitDiff)}. Patching the L0 output at the B position from clean into corrupted restores ${pct(patchById['prev-at-source'].sufficiencyRecovery)} of the span -- over 100%, because the corrupted run still differs elsewhere: diffuse attention copies C instead of A, lowering the baseline logit. Patching it the other way destroys more than the span (recovery ${fmt(patchById['prev-at-source'].necessityRecovery)}). Recovery outside [0, 1] is information about interacting paths, not an arithmetic error. The control site, identical in both runs, moves nothing exactly, as it must.`,
          },
          {
            label: 'Hydra effect: single-head ablation understates the primary',
            value: `primary direct logit contribution ${fmt(byId.clean.primaryContribution)}, but ablating it drops the logit difference only ${fmt(lab.clean.logitDiff - byId['no-primary'].logitDiff)} and copying accuracy stays ${pct(byId['no-primary'].accuracy)}; backup contribution rises ${fmt(byId.clean.backupContribution)} -> ${fmt(byId['no-primary'].backupContribution)}; joint ablation accuracy ${pct(byId['no-both'].accuracy)}`,
            detail: `Ablating the backup alone costs ${fmt(lab.clean.logitDiff - byId['no-backup'].logitDiff)} of logit difference, so a naive importance ranking calls the backup minor and the primary worth about ${fmt(lab.clean.logitDiff - byId['no-primary'].logitDiff)}. Both readings are wrong in the same way: each ablation lets the other head cover. The primary's direct write is worth ${fmt(byId.clean.primaryContribution)}; the missing ${fmt(byId.clean.primaryContribution - (lab.clean.logitDiff - byId['no-primary'].logitDiff))} is backup compensation, visible directly in the backup's attention sharpening from ${pct(byId.clean.backupAttentionToSource)} to ${pct(byId['no-primary'].backupAttentionToSource)}. Only joint ablation reveals that the pair carries the whole behaviour.`,
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Logit lens: the essential head is invisible',
            value: lab.lens.map((l) => `${l.stage}: top ${TOY.tokens[l.top]}, logit diff ${fmt(l.logitDiff)}`).join(' · '),
            detail: `The lens reads A at the embedding and still A after L0, even though L0 just wrote the index the whole circuit depends on: the unembedding reads token and output dims, and the previous-token slot is neither. B becomes readable only after L1 writes it (${fmt(lab.lens[2].logitDiff)}), then L2 adds its share (${fmt(lab.lens[3].logitDiff)}). Here the lens is exact by construction -- no final norm, unembedding aligned with the residual -- and it still misses causal structure. In trained models add basis rotation and norm mismatch: a flat lens trace never proves a layer did nothing.`,
          },
          {
            label: 'What patching the residual adds (and hides)',
            value: `residual after L0 at B position: sufficiency recovery ${fmt(patchById['residual-after-l0'].sufficiencyRecovery)}, necessity recovery ${fmt(patchById['residual-after-l0'].necessityRecovery)}, identical to the L0 head-output patch here`,
            detail: 'In this toy the only component differing at that position is the previous-token slot, so the residual patch and the head-output patch coincide exactly -- a checkable identity, asserted in the tests. In a trained model a residual patch moves everything the stream carries at that position (token identity, position, every earlier head and MLP write, in superposition), so a strong residual-patching result localises to a position and layer, not to a mechanism. Narrowing from residual to head outputs to QK/OV paths is how a localisation becomes a circuit claim.',
          },
          {
            label: 'Honest limits of the toy',
            value: `constructed weights, ${TOY.vocab} tokens, 3 heads, no MLPs, backup compensation planted via RMSNorm; copying suite prompts share one template with a unique match`,
            detail: 'Real induction heads are learned, compete with other heads for the same behaviour, read MLP-processed residuals, and handle repeated patterns with multiple candidate matches, where attention splits and copying degrades. Nothing here measures a trained model. What transfers is the method and its traps: compose QK with OV before naming a head, patch in both directions with a control, ablate jointly before ranking importance, and never read a flat logit lens as an idle layer.',
          },
        ]}
        />
        <Formula lines={[
          'Previous-token head (L0): attn(i) -> i-1 by relative-position bias; writes token(i-1) identity into residual dims 8-15',
          'Induction head (L1/L2): score(i,j) = (W_Q x_i) . (W_K x_j), W_Q reads token dims, W_K reads previous-token dims; value copies token(j) to output dims 16-23',
          'Logit difference = logit(target) - logit(baseline) at the final position; here logit(B) - logit(A)',
          'Patching recovery = (patched - corrupted) / (clean - corrupted); sufficiency patches clean into corrupted, necessity the reverse',
          'Ablation drop = intact logit diff - ablated logit diff; with backups, drop = direct contribution - compensation',
          'Logit lens: unembed(residual after layer l); exact here, approximate when final norm and basis rotation intervene',
        ]}
        />
        <Note tone="accent" label="Check" title="You ablate the strongest induction head in a trained model and copying accuracy does not move. A colleague concludes the head was never part of the circuit. What do you measure next, and why?">
          <p>{showAnswer
            ? `Accuracy alone cannot distinguish "not involved" from "fully backed up" -- on this page ablating the primary leaves accuracy at ${pct(byId['no-primary'].accuracy)} while its direct contribution is ${fmt(byId.clean.primaryContribution)} of logit difference, because the backup's attention to the source sharpens from ${pct(byId.clean.backupAttentionToSource)} to ${pct(byId['no-primary'].backupAttentionToSource)} and its contribution rises from ${fmt(byId.clean.backupContribution)} to ${fmt(byId['no-primary'].backupContribution)}. Measure the logit difference, not just accuracy (it drops ${fmt(lab.clean.logitDiff - byId['no-primary'].logitDiff)} here); watch candidate backup heads' attention and output with and without the ablation; then ablate jointly -- primary plus backup collapses accuracy to ${pct(byId['no-both'].accuracy)} here. Patching the head's output between clean and corrupted prompts gives the complementary necessity/sufficiency evidence. Only if joint ablation and patching also show nothing is "not part of the circuit" earned.`
            : 'Ask what else could produce the same output once the head is gone, and which measurement would see it move.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../residual-stream">residual stream</a>{' '}
          (the shared bus these heads read and write, superposition, and why a residual patch moves more than one feature),{' '}
          <a href="../self-attention">self-attention</a>{' '}
          (QKV roles and content addressing, the mechanism the induction head composes), and{' '}
          <a href="../transformer">transformer</a>{' '}
          (the full residual architecture, MLPs included, that this attention-only toy strips down).
        </p>
      </Plate>
    </div>
  );
}
