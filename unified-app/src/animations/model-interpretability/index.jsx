import React, { useMemo, useState } from 'react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  ControlBench, Formula, Note, NoteRow, Plate, Readouts, Slider,
} from '../_shared/notebook';
import {
  FEATURE_NAMES,
  INSTANCE,
  counterfactuals,
  deletionCurve,
  limeLab,
  pdpAle,
  permutationImportance,
  predict,
  shapley,
} from './interpretabilityModel';

const fmt = (v, digits = 3) => (v === null || v === undefined ? 'impossible' : v.toFixed(digits));

function PhiTable({ modes }) {
  const max = Math.max(...modes.flatMap((m) => m.phi.map(Math.abs)), 0.001);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-slate-500">
            <th className="py-1 pr-3 font-bold">Feature</th>
            {modes.map((m) => <th key={m.id} className="py-1 pr-3 font-bold">{m.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {FEATURE_NAMES.map((name, i) => (
            <tr key={name} className="border-t border-slate-200">
              <td className="py-2 pr-3 font-semibold text-slate-700">{name}</td>
              {modes.map((m) => (
                <td key={m.id} className="py-2 pr-3">
                  <span className="font-mono font-bold text-slate-900">{fmt(m.phi[i])}</span>
                  <span className="mt-1 block h-1.5 w-24 bg-slate-100">
                    <span
                      className={`block h-1.5 ${i === 3 && Math.abs(m.phi[i]) > 0.01 ? 'bg-orange-600' : 'bg-slate-400'}`}
                      style={{ width: `${(Math.abs(m.phi[i]) / max) * 100}%` }}
                    />
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ModelInterpretability() {
  const [rho, setRho] = useState(0.9);
  const [interaction, setInteraction] = useState(0.8);
  const [sampleSize, setSampleSize] = useState(4000);
  const [baseline, setBaseline] = useState(0);
  const [kernelWidth, setKernelWidth] = useState(0.75);

  const modes = useMemo(() => [
    { id: 'interventional', label: 'SHAP, interventional', ...shapley({ rho, interaction, mode: 'interventional' }) },
    { id: 'conditional', label: 'SHAP, conditional', ...shapley({ rho, interaction, mode: 'conditional' }) },
    { id: 'reference', label: `SHAP, baseline = ${baseline.toFixed(1)}`, ...shapley({ rho, interaction, mode: 'reference', baseline }) },
  ], [rho, interaction, baseline]);
  const permutation = useMemo(
    () => permutationImportance({ rho, interaction, sampleSize }),
    [rho, interaction, sampleSize],
  );
  const curves = useMemo(() => pdpAle({ rho, interaction }), [rho, interaction]);
  const lime = useMemo(
    () => limeLab({ interaction, kernelWidth, draws: Math.max(80, Math.round(sampleSize / 10)) }),
    [interaction, kernelWidth, sampleSize],
  );
  const cf = useMemo(() => counterfactuals({ rho, interaction }), [rho, interaction]);
  const deletion = useMemo(() => ({
    interventional: deletionCurve(modes[0].phi, { interaction }),
    conditional: deletionCurve(modes[1].phi, { interaction }),
  }), [modes, interaction]);

  return (
    <div className="space-y-6">
      <Plate
        label="Explainability"
        title="Importance is not a cause, and SHAP is not one number"
        note={`A known model on known data, so every explanation can be checked against the truth. Features are jointly Gaussian; x₂ and x₄ both correlate with x₁ at ρ, x₃ is independent, and the model never reads x₄ — it is a pure proxy. The instance is x = (${INSTANCE.join(', ')}), f(x) = ${predict(INSTANCE, interaction).toFixed(3)}. Anything that credits x₄ is crediting correlation, not the model.`}
      >
        <Formula lines={[
          'f(x) = x₁ + 0.7·x₂ + 0.6·x₃ + d·x₁x₃        (x₄ never read)',
          'φᵢ = Σ_S |S|!(n−|S|−1)!/n! · [v(S∪{i}) − v(S)]',
          'v(S) interventional: E[f | do(x_S)]    conditional: E[f | x_S]    reference: f(x_S, baseline)',
        ]} />
        <ControlBench label="Ground truth">
          <Slider label="Correlation ρ (x₁ with x₂ and x₄)" value={rho} min={0} max={0.98} step={0.01} onChange={setRho} format={(v) => v.toFixed(2)} />
          <Slider label="Interaction d (x₁·x₃)" value={interaction} min={-1.5} max={1.5} step={0.05} onChange={setInteraction} format={(v) => v.toFixed(2)} />
          <Slider label="Sample size n (permutation, LIME)" value={sampleSize} min={500} max={20000} step={500} onChange={setSampleSize} />
          <Slider label="Reference baseline" value={baseline} min={-1.5} max={1.5} step={0.1} onChange={setBaseline} format={(v) => v.toFixed(1)} />
        </ControlBench>
      </Plate>

      <Plate
        label="Exact Shapley"
        title="Same model, same instance, three defensible answers"
        note="All three columns are exact Shapley values and all satisfy efficiency (they sum to f(x) minus the empty-coalition value). They differ only in the value function. Interventional SHAP gives the proxy x₄ exactly 0 — the dummy axiom. Conditional SHAP credits it heavily at high ρ, because knowing x₄ tells you x₁. Neither is a bug; they answer different questions, and only one of them is about what the model does."
      >
        <PhiTable modes={modes} />
        <Readouts
          items={[
            { label: 'f(x)', value: fmt(predict(INSTANCE, interaction)), detail: 'instance prediction' },
            { label: 'Σφ interventional', value: fmt(modes[0].phi.reduce((s, v) => s + v, 0)), detail: `= f(x) − v(∅), v(∅) = ${fmt(modes[0].empty)}` },
            { label: 'Σφ conditional', value: fmt(modes[1].phi.reduce((s, v) => s + v, 0)), detail: `= f(x) − v(∅), v(∅) = ${fmt(modes[1].empty)}` },
            { label: 'φ₄ conditional', value: fmt(modes[1].phi[3]), detail: 'credit to a feature never read' },
          ]}
        />
        <Note tone="warning" label="Baseline">
          Move the reference baseline and the third column reshuffles — at baseline 1, x₂ drops to
          exactly 0 because the instance happens to sit there. An attribution without a stated
          background is an unfinished sentence.
        </Note>
      </Plate>

      <Plate
        label="Permutation"
        title="Shuffling one correlated feature understates the block"
        note={`Permutation importance as MSE increase on ${sampleSize} seeded rows (the model is the truth, so base MSE is 0; output variance ${permutation.outputVariance.toFixed(2)}, exact ${permutation.expectedOutputVariance.toFixed(2)}). Each readout shows the exact expectation beside the seeded value, so sampling noise is visible rather than mistaken for signal. The proxy scores exactly 0. Shuffling x₁ or x₂ alone is blind to ρ — the marginal never changes — while shuffling the correlated block {x₁, x₂, x₄} jointly grows with ρ and exceeds the sum of the block's own individual importances (x₃ is not in the block, so it is not in that sum).`}
      >
        <Readouts
          items={[
            ...FEATURE_NAMES.map((name, i) => ({
              label: `Permute ${name.split(' ')[0]}`,
              value: fmt(permutation.perFeature[i], 2),
              detail: `MSE increase, exact ${fmt(permutation.expectedPerFeature[i], 2)}`,
            })),
            { label: 'Permute {x₁,x₂,x₄} jointly', value: fmt(permutation.groupedCorrelated, 2), detail: `exact ${fmt(permutation.expectedGroupedCorrelated, 2)}` },
            { label: 'Σ block individual (x₁+x₂+x₄)', value: fmt(permutation.perFeature[0] + permutation.perFeature[1] + permutation.perFeature[3], 2), detail: 'exact sum stays below the block' },
          ]}
        />
      </Plate>

      <Plate
        label="PDP · ALE · ICE"
        title="Averaging over impossible rows"
        note={`Partial dependence for x₁ averages f over the marginal of x₂, pairing x₁ = 2 with x₂ values drawn as if uncorrelated: exactly ${(curves.offManifoldShare * 100).toFixed(0)}% of those pairs sit more than 2 residual SDs off the correlation manifold (a Gaussian tail, not a simulation; at ρ = 0 it is the plain 5% tail). PDP and ALE agree on slope here (${curves.pdpSlope.toFixed(2)}), because ALE only uses local differences inside the data; ALE is centred, so its level is arbitrary and only differences mean anything. The conditional curve E[f|x₁] is steeper (${curves.conditionalSlope.toFixed(2)}) — it is not an effect of x₁, it also carries x₂ moving with it. ICE lines have slope SD exactly ${curves.iceSlopeSd.toFixed(2)} (= |d|) from the interaction: the average curve hides that heterogeneity.`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-1 pr-3 font-bold">x₁</th>
                <th className="py-1 pr-3 font-bold">PDP</th>
                <th className="py-1 pr-3 font-bold">ALE (centred)</th>
                <th className="py-1 pr-3 font-bold">E[f | x₁] conditional</th>
              </tr>
            </thead>
            <tbody>
              {curves.rows.map((row) => (
                <tr key={row.v} className="border-t border-slate-200 font-mono">
                  <td className="py-1.5 pr-3">{row.v.toFixed(0)}</td>
                  <td className="py-1.5 pr-3">{fmt(row.pdp, 2)}</td>
                  <td className="py-1.5 pr-3">{fmt(row.ale, 2)}</td>
                  <td className="py-1.5 pr-3">{fmt(row.conditional, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Plate>

      <Plate
        label="LIME"
        title="A local surrogate is only as stable as its kernel"
        note={`Independent perturbations around the instance — so ρ does not enter this plate — kernel-weighted linear fit, repeated over 40 seeds. Mean coefficients recover the true gradient (${lime.truth.map((v) => v.toFixed(2)).join(', ')}) well, but each seed disagrees: the SD is the instability a single LIME run hides. Fidelity is weighted R² on fresh perturbations the fit never saw (${lime.fidelity.toFixed(3)} held out, ${lime.inSampleFidelity.toFixed(3)} on its own training points — scoring a surrogate on its training points flatters narrow kernels). Narrowing the kernel raises fidelity while the coefficient SD explodes, and widening past the middle worsens both; the highest-fidelity surrogate here is the least stable one. There is no width at which the surrogate is the model.`}
      >
        <ControlBench label="Surrogate">
          <Slider label="Kernel width" value={kernelWidth} min={0.2} max={3} step={0.05} onChange={setKernelWidth} format={(v) => v.toFixed(2)} />
        </ControlBench>
        <Readouts
          items={FEATURE_NAMES.map((name, i) => ({
            label: `LIME coef ${name.split(' ')[0]}`,
            value: `${fmt(lime.mean[i], 2)} ± ${fmt(lime.sd[i], 3)}`,
            detail: `true gradient ${fmt(lime.truth[i], 2)}`,
          }))}
        />
      </Plate>

      <Plate
        label="Recourse & faithfulness"
        title="The proxy cannot save you"
        note="Cheapest single-feature change that flips the sign of f. Conditional SHAP ranks x₄ among the top drivers, yet no change to x₄ moves the prediction at all — recourse advice built on conditional attribution sends the user to edit a feature the model ignores. Deletion tells the same story: deleting in conditional-SHAP order wastes a step on x₄ and f does not move."
      >
        <Readouts
          items={[
            ...FEATURE_NAMES.map((name, i) => ({
              label: `Δ${name.split(' ')[0]} to flip`,
              value: fmt(cf.perFeature[i], 2),
              detail: i === 3 ? 'never read by f' : 'solo change',
            })),
            { label: 'Δx₁ along manifold', value: fmt(cf.manifoldDelta, 2), detail: 'x₂, x₄ follow E[·|x₁]' },
            { label: 'Deletion f, interventional order', value: deletion.interventional.curve.map((v) => v.toFixed(2)).join(' → '), detail: `order ${deletion.interventional.order.map((i) => `x${i + 1}`).join(', ')}` },
            { label: 'Deletion f, conditional order', value: deletion.conditional.curve.map((v) => v.toFixed(2)).join(' → '), detail: `order ${deletion.conditional.order.map((i) => `x${i + 1}`).join(', ')}` },
          ]}
        />
        <NoteRow>
          <Note tone="warning" label="Faithfulness">
            A deletion curve checks the ranking against the model, not against the world. Passing it
            means the explanation describes f; it says nothing about whether changing a feature
            changes the outcome.
          </Note>
          <Note label="Sanity">
            Randomise the model coefficients and attributions must change with them; an explanation
            that survives model randomisation is explaining the data pipeline, not the model.
          </Note>
        </NoteRow>
      </Plate>

      <Plate label="Check" title="The misconception">
        <p className="text-sm leading-6 text-slate-700">
          “SHAP says x₄ is a top driver, so x₄ causes the prediction.” The model never reads x₄.
          Conditional SHAP credits it because it is informative about x₁; interventional SHAP and
          permutation give it exactly 0; and no edit to x₄ flips the decision. Importance is a
          property of a method, a background and a value function — not a causal claim, and not a
          unique truth waiting to be read off. State which question the explanation answers before
          quoting its ranking.
        </p>
        <p className="mt-3 text-sm text-slate-600">
          Cluster: <a className="font-bold underline" href="../model-fairness/">Model fairness</a> ·{' '}
          <a className="font-bold underline" href="../confounding-simpsons-paradox/">Confounding &amp; Simpson&apos;s paradox</a> ·{' '}
          <a className="font-bold underline" href="../self-attention/">Self-attention</a> ·{' '}
          <a className="font-bold underline" href="../conditional-probability/">Conditional probability</a>
        </p>
      </Plate>

      <AssessmentPanel lessonId="model-interpretability" title="Model interpretability check" />
    </div>
  );
}
