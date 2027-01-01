import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOY, buildFlowLab, costModel, flowForward, flowInverse, flowLogPdf,
  gaussianBaseline, initFlow, lossAndGradients, quadraturePoints,
  targetLogPdf, trainFlow, verifyFlow,
} from './flowModel.js';

test('untrained flow is exactly the identity and its density is the base Gaussian', () => {
  const flow = initFlow({ layers: 4, width: 8 });
  const { x, logDet } = flowForward(flow, [0.7, -1.2]);
  assert.deepEqual(x, [0.7, -1.2]);
  assert.equal(logDet, 0);
  const logPdf = flowLogPdf(flow, [0.7, -1.2]);
  assert.ok(Math.abs(logPdf - (-Math.log(2 * Math.PI) - 0.5 * (0.49 + 1.44))) < 1e-12);
});

test('one coupling layer leaves the conditioning coordinate exactly untouched', () => {
  const flow = trainFlow({ layers: 1, width: 8 });
  // Layer 0 transforms coordinate 0 given coordinate 1.
  const { x } = flowForward(flow, [0.3, -0.9]);
  assert.equal(x[1], -0.9);
  const back = flowInverse(flow, [1.1, 0.4]);
  assert.equal(back.z[1], 0.4);
});

test('analytic gradients match finite differences', () => {
  const flow = initFlow({ layers: 3, width: 4, seed: 5 });
  // Move off the identity init so every parameter path carries gradient.
  flow.flowLayers.forEach((layer, l) => {
    layer.ws.fill(0.1 * (l + 1));
    layer.wt.fill(-0.05 * (l + 1));
    layer.bs = 0.03 * l;
    layer.bt = -0.02 * l;
  });
  const points = quadraturePoints().points.filter((_, i) => i % 37 === 0);
  const { grads } = lossAndGradients(flow, points);
  const eps = 1e-6;
  let maxError = 0;
  flow.flowLayers.forEach((layer, li) => {
    for (const name of ['w1', 'b1', 'ws', 'wt']) {
      for (let i = 0; i < layer.width; i += 1) {
        const original = layer[name][i];
        layer[name][i] = original + eps;
        const plus = lossAndGradients(flow, points).loss;
        layer[name][i] = original - eps;
        const minus = lossAndGradients(flow, points).loss;
        layer[name][i] = original;
        maxError = Math.max(maxError, Math.abs((plus - minus) / (2 * eps) - grads[li][name][i]));
      }
    }
    for (const name of ['bs', 'bt']) {
      const original = layer[name];
      layer[name] = original + eps;
      const plus = lossAndGradients(flow, points).loss;
      layer[name] = original - eps;
      const minus = lossAndGradients(flow, points).loss;
      layer[name] = original;
      maxError = Math.max(maxError, Math.abs((plus - minus) / (2 * eps) - grads[li][name]));
    }
  });
  assert.ok(maxError < 1e-7, `max gradient error ${maxError}`);
});

test('trained flow is invertible and analytic log-det matches finite-difference Jacobian', () => {
  const flow = trainFlow({ layers: 8, width: 8 });
  const { maxRoundTrip, maxLogDetError } = verifyFlow(flow);
  assert.ok(maxRoundTrip < 1e-12, `round trip ${maxRoundTrip}`);
  assert.ok(maxLogDetError < 1e-6, `log-det error ${maxLogDetError}`);
});

test('depth buys likelihood and shrinks the bridge, but never closes it', () => {
  const lab = buildFlowLab();
  const [d2, d4, d8] = lab.byDepth;
  assert.ok(d2.kl > d4.kl && d4.kl > d8.kl, 'KL falls with depth');
  assert.ok(d2.bridge > d4.bridge && d4.bridge > d8.bridge, 'bridge mass falls with depth');
  // Headline measured values at shipped settings.
  assert.ok(d2.kl > 0.05 && d2.kl < 0.09, `depth-2 KL ${d2.kl}`);
  assert.ok(d8.kl < 0.01, `depth-8 KL ${d8.kl}`);
  assert.ok(d2.bridge > 0.04, `depth-2 bridge ${d2.bridge}`);
  assert.ok(d8.bridge > d8.bridgeTarget, 'bridge still above target at depth 8');
  assert.ok(d8.bridge < 0.012, `depth-8 bridge ${d8.bridge}`);
  assert.ok(Math.abs(d8.bridgeTarget - 0.00695) < 0.0005);
  // Likelihood/sample divergence: excellent KL, centre density still
  // several times too high -- the topology tax likelihood barely prices.
  assert.ok(d8.centreRatio > 2.5, `centre ratio ${d8.centreRatio}`);
  assert.ok(d2.centreRatio > 15, `depth-2 centre ratio ${d2.centreRatio}`);
  // Exactness: density integrates to one up to quadrature error.
  for (const row of lab.byDepth) {
    assert.ok(Math.abs(row.integral - 1) < 0.002, `integral ${row.integral}`);
  }
  // Mode covering, not seeking: samples split near 50/50 at every depth.
  for (const row of lab.byDepth) {
    assert.ok(row.leftShare > 0.47 && row.leftShare < 0.53, `left share ${row.leftShare}`);
  }
  // Sample bridge share agrees with the exact quadrature bridge mass.
  assert.ok(Math.abs(d2.bridgeSampleShare - d2.bridge) < 0.01);
});

test('width helps less than depth at the same layer count', () => {
  const lab = buildFlowLab();
  const d4 = lab.byDepth[1];
  assert.ok(lab.narrow.kl > d4.kl, `narrow KL ${lab.narrow.kl} vs ${d4.kl}`);
  assert.ok(lab.narrow.centreRatio > d4.centreRatio);
  // Width buys likelihood here, not bridge: bridge mass is depth's job.
  assert.ok(Math.abs(lab.narrow.bridge - d4.bridge) < 0.002);
});

test('fixed mask cannot move the conditioning marginal and fails hard', () => {
  const lab = buildFlowLab();
  assert.ok(lab.fixedMask.kl > 0.9, `fixed-mask KL ${lab.fixedMask.kl}`);
  assert.ok(lab.fixedMask.bridge > 0.2, `fixed-mask bridge ${lab.fixedMask.bridge}`);
  // The untouched coordinate keeps the base marginal N(0, 1) exactly.
  const flow = trainFlow({ layers: 4, width: 8, fixedMask: true, epochs: 500 });
  const { x } = flowForward(flow, [0.2, 1.7]);
  assert.equal(x[1], 1.7);
});

test('moment-matched Gaussian baseline is far worse than even depth 2', () => {
  const lab = buildFlowLab();
  const baseline = gaussianBaseline();
  assert.ok(Math.abs(baseline.varX - (TOY.modeX ** 2 + TOY.modeSd ** 2)) < 1e-12);
  assert.ok(baseline.kl > 0.55, `baseline KL ${baseline.kl}`);
  assert.ok(baseline.bridge > 0.2, `baseline bridge ${baseline.bridge}`);
  assert.ok(lab.byDepth[0].kl < baseline.kl / 5);
});

test('target density at the bridge centre is far below the mode density', () => {
  const ratio = Math.exp(targetLogPdf(TOY.modeX, 0) - targetLogPdf(0, 0));
  assert.ok(ratio > 100, `mode/centre density ratio ${ratio}`);
});

test('coupling vs autoregressive cost accounting at D=64', () => {
  const cost = costModel({ dims: 64, width: 128, layers: 8 });
  const [coupling, maf, iaf] = cost.rows;
  assert.equal(coupling.densityPasses, 8);
  assert.equal(coupling.samplePasses, 8);
  assert.equal(maf.densityPasses, 8);
  assert.equal(maf.samplePasses, 512);
  assert.equal(iaf.densityPasses, 512);
  assert.equal(iaf.samplePasses, 8);
  assert.ok(coupling.params < maf.params);
  assert.equal(maf.params, iaf.params);
  assert.equal(maf.sampleFlops, 64 * maf.densityFlops);
  assert.throws(() => costModel({ dims: 63 }), /even dims/);
});

test('quadrature training set keeps almost all target mass', () => {
  const { points, massKept } = quadraturePoints();
  assert.ok(massKept > 0.998, `mass kept ${massKept}`);
  const weightSum = points.reduce((sum, p) => sum + p[2], 0);
  assert.ok(Math.abs(weightSum - 1) < 1e-12);
});
