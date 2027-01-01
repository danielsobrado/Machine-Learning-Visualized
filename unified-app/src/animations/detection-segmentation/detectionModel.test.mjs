import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DETR_QUERIES, GROUND_TRUTH, TOY, anchorAssignment, averagePrecision,
  bestScoreThreshold, bipartiteMatching, boxIoU, buildDetectionLab,
  centredAnchorIoU, detrCost, greedyQueryChoice, maskIoU,
  meanAveragePrecision, nms, panopticQuality, plantedPredictions,
  pointAssignment, pointCoverage, semanticIoU, thresholdMetrics,
} from './detectionModel.js';

const close = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
const lab = buildDetectionLab();

test('seeded predictions replay exactly and stay within the jitter bound', () => {
  assert.deepEqual(plantedPredictions(), plantedPredictions(TOY.seed));
  assert.notDeepEqual(plantedPredictions(TOY.seed + 1), plantedPredictions());
  for (const pred of lab.predictions) {
    assert.ok(pred.box.every((v) => Number.isInteger(v) && Number.isFinite(v)));
  }
});

test('IoU identities: identical 1, disjoint 0, crowd pair 0.519', () => {
  assert.equal(boxIoU([0, 0, 10, 10], [0, 0, 10, 10]), 1);
  assert.equal(boxIoU([0, 0, 10, 10], [20, 20, 30, 30]), 0);
  assert.equal(boxIoU([0, 0, 0, 0], [0, 0, 0, 0]), 0); // degenerate, not NaN
  assert.ok(close(lab.crowdIoU, 0.5189873417721519));
  // Hand check: 10x10 boxes offset by 5 in x: inter 50, union 150.
  assert.ok(close(boxIoU([0, 0, 10, 10], [5, 0, 15, 10]), 1 / 3));
});

test('matching: duplicate and wrong-class are FP, dog clears 0.5 not 0.75', () => {
  const rows = Object.fromEntries(lab.ap50.rows.map((r) => [r.id, r]));
  assert.equal(rows['person-a-pred'].tp, true);
  assert.equal(rows['person-dup'].tp, false); // best GT already claimed
  assert.ok(rows['person-dup'].iou > 0.9); // ...despite IoU 0.929
  assert.equal(rows['person-b-pred'].matchedId, 'person-b');
  assert.equal(rows['car-wrong-class'].tp, false); // sits on a person
  assert.equal(rows['car-wrong-class'].iou, 0); // class-aware: no car there
  assert.ok(rows['dog-pred'].iou > 0.5 && rows['dog-pred'].iou < 0.75);
  const rows75 = Object.fromEntries(lab.ap75.rows.map((r) => [r.id, r]));
  assert.equal(rows75['dog-pred'].tp, false);
});

test('AP: person 5/6 before NMS, mAP50 0.944, mAP75 0.611', () => {
  assert.ok(close(lab.ap50.perClass.person, 5 / 6));
  assert.equal(lab.ap50.perClass.car, 1);
  assert.equal(lab.ap50.perClass.dog, 1);
  assert.ok(close(lab.ap50.mAP, 0.9444444444444444));
  assert.equal(lab.ap75.perClass.dog, 0);
  assert.ok(close(lab.ap75.mAP, 0.6111111111111111));
  // AP for a class with no ground truth is undefined, not zero.
  assert.equal(averagePrecision([], 0), null);
});

test('NMS at 0.5 suppresses the crowd partner; at 0.6 only duplicates die', () => {
  const suppressed50 = lab.nms50.suppressed.map((p) => p.id);
  assert.ok(suppressed50.includes('person-dup'));
  assert.ok(suppressed50.includes('person-b-pred')); // the crowd failure
  assert.ok(suppressed50.includes('car-dup'));
  const bRow = lab.nms50.suppressed.find((p) => p.id === 'person-b-pred');
  assert.equal(bRow.suppressedBy, 'person-a-pred');
  assert.ok(bRow.suppressorIoU > 0.5 && bRow.suppressorIoU < 0.6);
  assert.deepEqual(
    lab.nms60.suppressed.map((p) => p.id).sort(),
    ['car-dup', 'person-dup'],
  );
  // The price, in mAP: NMS 0.5 loses a real person, NMS 0.6 is perfect.
  assert.ok(close(lab.afterNms50.perClass.person, 0.5));
  assert.ok(close(lab.afterNms50.mAP, 5 / 6));
  assert.equal(lab.afterNms60.mAP, 1);
});

test('NMS is class-aware and threshold-strict', () => {
  const preds = [
    { id: 'a', cls: 'person', score: 0.9, box: [0, 0, 100, 100] },
    { id: 'b', cls: 'car', score: 0.8, box: [0, 0, 100, 100] },
    { id: 'c', cls: 'person', score: 0.7, box: [0, 0, 50, 100] }, // IoU exactly 0.5
  ];
  const { kept } = nms(preds, 0.5);
  assert.deepEqual(kept.map((p) => p.id), ['a', 'b', 'c']); // IoU == threshold survives
});

test('score threshold: F1 peaks at the dog score, precision undefined when empty', () => {
  assert.equal(lab.bestThreshold.scoreThreshold, 0.64);
  assert.equal(lab.bestThreshold.f1, 1);
  const at = (t) => lab.thresholdSweep.find((r) => r.scoreThreshold === t);
  assert.ok(close(at(0.5).f1, 8 / 9)); // person-fp admitted
  assert.ok(close(at(0.7).f1, 6 / 7)); // dog dropped
  const empty = thresholdMetrics(lab.nms60.kept, 0.99);
  assert.equal(empty.kept, 0);
  assert.equal(empty.precision, null);
  assert.equal(empty.f1, null);
  assert.equal(bestScoreThreshold([]), null);
});

test('anchors: 9000 candidates at stride 16, dog gets none at stride 32', () => {
  assert.equal(lab.anchors16.anchorCount, 9000);
  const dog16 = lab.anchors16.perObject.find((o) => o.id === 'dog');
  const dog32 = lab.anchors32.perObject.find((o) => o.id === 'dog');
  assert.equal(dog16.positives, 3);
  assert.equal(dog32.positives, 0);
  assert.ok(dog32.bestIoU < 0.5);
  for (const obj of lab.anchors16.perObject) assert.ok(obj.positives > 0, obj.id);
  // Size mismatch alone caps a 16 px object vs a 32 px anchor at 0.25.
  assert.equal(centredAnchorIoU(16, 32), 0.25);
  assert.equal(centredAnchorIoU(24, 32), 0.5625);
  assert.equal(anchorAssignment({ stride: 16 }).anchorCount, 9000);
});

test('anchor-free points: crowd ambiguity and the small-object stride limit', () => {
  assert.equal(lab.points16.pointCount, 1000);
  assert.equal(lab.points16.ambiguous, 90); // points inside both people
  const dog32 = lab.points32.perObject.find((o) => o.id === 'dog');
  assert.equal(dog32.inside, 1);
  assert.equal(dog32.centre, 0); // centre sampling loses the dog at stride 32
  assert.equal(pointAssignment({ stride: 16 }).ambiguous, 90);
  // Exact phase coverage: (size/stride)^2 below size = stride.
  assert.equal(pointCoverage(12, 32), 0.140625);
  assert.equal(pointCoverage(12, 16), 0.5625);
  assert.equal(pointCoverage(16, 16), 1);
  assert.equal(pointCoverage(8, 32), 0.0625);
});

test('DETR bipartite matching is one-to-one; greedy choice double-claims', () => {
  const pairs = Object.fromEntries(lab.detr.pairs.map((p) => [p.gtId, p.queryId]));
  assert.deepEqual(pairs, {
    'person-a': 'q0', 'person-b': 'q2', car: 'q3', dog: 'q4',
  });
  assert.ok(lab.detr.noObject.includes('q1')); // duplicate -> no-object
  // Optimality: no single swap of a matched query for an unmatched one
  // lowers the total cost.
  const matched = new Set(lab.detr.pairs.map((p) => p.queryId));
  for (const pair of lab.detr.pairs) {
    const gt = GROUND_TRUTH.find((g) => g.id === pair.gtId);
    for (const q of DETR_QUERIES) {
      if (matched.has(q.id)) continue;
      assert.ok(detrCost(q, gt) >= pair.cost - 1e-12, `${q.id} beats ${pair.queryId}`);
    }
  }
  const greedyClaims = lab.greedy.filter((g) => g.gtId === 'person-a').map((g) => g.queryId);
  assert.ok(greedyClaims.includes('q0') && greedyClaims.includes('q1'));
  assert.equal(bipartiteMatching().pairs.length, GROUND_TRUTH.length);
  assert.ok(greedyQueryChoice().length === DETR_QUERIES.length);
});

test('semantic perfect, panoptic not: merged people cost PQ, not mIoU', () => {
  assert.equal(lab.semantic.mIoU, 1);
  assert.equal(semanticIoU().perClass.person, 1);
  assert.ok(close(lab.mergedIoU.a, 0.6333333333333333));
  assert.ok(close(lab.mergedIoU.b, 0.65));
  // Mask overlap of the two people is far below their box overlap.
  assert.ok(close(lab.personMaskIoU, 0.2833333333333333));
  assert.ok(lab.personMaskIoU < lab.crowdIoU);
  const pq = lab.panoptic;
  assert.equal(pq.tp, 4);
  assert.equal(pq.fp, 0);
  assert.equal(pq.fn, 1); // one person unmatched
  assert.ok(close(pq.sq, 0.9125));
  assert.ok(close(pq.rq, 8 / 9));
  assert.ok(close(pq.pq, 0.8111111111111111));
  assert.ok(close(pq.pq, pq.sq * pq.rq));
  assert.equal(panopticQuality().fn, 1);
  assert.equal(maskIoU(new Set([1, 2]), new Set([2, 3])), 1 / 3);
  assert.equal(maskIoU(new Set(), new Set()), 0);
});

test('no NaN anywhere in the lab', () => {
  const walk = (v) => {
    if (typeof v === 'number') assert.ok(Number.isFinite(v));
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object' && !(v instanceof Set)) Object.values(v).forEach(walk);
  };
  walk({
    ap50: lab.ap50, ap75: lab.ap75, sweep: lab.thresholdSweep,
    anchors: lab.anchors16, points: lab.points16, coverage: lab.coverage,
    detr: lab.detr, semantic: lab.semantic, panoptic: lab.panoptic,
  });
  assert.ok(meanAveragePrecision([]).mAP === 0);
});
