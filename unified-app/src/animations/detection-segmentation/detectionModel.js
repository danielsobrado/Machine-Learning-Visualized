// Detection & segmentation: exact planted toy.
//
// One 640x400 image, four planted ground-truth objects (two overlapping
// people -- the crowd pair -- a car, and a small dog), and planted
// predictions whose boxes are the ground truth plus a fixed offset and a
// seeded jitter of at most 2 px (seed below). Nothing here is a trained
// detector: the boxes, scores and masks are planted so that IoU, greedy
// matching, average precision, NMS, anchor / anchor-free assignment,
// DETR-style bipartite matching and panoptic quality can all be computed
// exactly against known ground truth and checked by hand.
//
// Conventions, stated once and used everywhere:
// - Boxes are [x1, y1, x2, y2] in pixels, area = (x2-x1)*(y2-y1)
//   (continuous coordinates, no +1 pixel fudge).
// - Matching is class-aware and greedy in score order. A detection claims
//   its highest-IoU ground-truth box of the same class; if that box is
//   already claimed, or the IoU is below the threshold, the detection is
//   a false positive (VOC-style duplicate rule). Each ground-truth box
//   can be claimed once.
// - AP is all-point interpolated average precision per class (the area
//   under the precision envelope), averaged over classes present in the
//   ground truth for mAP. COCO additionally averages IoU thresholds
//   0.50:0.05:0.95; we report AP50 and AP75 separately instead.
// - NMS is class-aware: a kept box suppresses lower-scored boxes of the
//   same class whose IoU with it is strictly greater than the threshold.
// - Masks live on a 32x20 grid of 20 px cells. Panoptic quality follows
//   Kirillov et al.: segments match uniquely at mask IoU > 0.5,
//   PQ = SQ * RQ with RQ = TP / (TP + 0.5 FP + 0.5 FN).

export const TOY = Object.freeze({
  seed: 41,
  width: 640,
  height: 400,
  cell: 20, // mask grid cell, px
  jitter: 2, // seeded prediction jitter bound, px
});

// Deterministic RNG (mulberry32) so the seeded jitter replays exactly.
export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const GROUND_TRUTH = Object.freeze([
  { id: 'person-a', cls: 'person', box: [80, 90, 200, 330] },
  { id: 'person-b', cls: 'person', box: [118, 90, 238, 330] },
  { id: 'car', cls: 'car', box: [360, 210, 580, 340] },
  { id: 'dog', cls: 'dog', box: [520, 70, 556, 106] },
]);

// Planted predictions: [id, class, score, base box before seeded jitter].
// person-dup duplicates person-a and outscores the true person-b box;
// car-wrong-class sits on person-a with the wrong label; dog is small and
// its box is shifted enough that IoU clears 0.5 but not 0.75.
const PREDICTION_PLAN = [
  ['person-a-pred', 'person', 0.96, [84, 94, 204, 334]],
  ['person-dup', 'person', 0.94, [76, 86, 196, 326]],
  ['person-b-pred', 'person', 0.92, [122, 94, 242, 334]],
  ['car-pred', 'car', 0.89, [372, 218, 588, 346]],
  ['car-dup', 'car', 0.72, [380, 226, 580, 338]],
  ['dog-pred', 'dog', 0.64, [526, 76, 560, 110]],
  ['person-fp', 'person', 0.55, [420, 80, 500, 260]],
  ['car-wrong-class', 'car', 0.48, [90, 90, 210, 330]],
];

export function plantedPredictions(seed = TOY.seed) {
  const random = createRandom(seed);
  return PREDICTION_PLAN.map(([id, cls, score, box]) => ({
    id,
    cls,
    score,
    box: box.map((v) => v + Math.round((random() * 2 - 1) * TOY.jitter)),
  }));
}

export function boxArea(box) {
  return Math.max(0, box[2] - box[0]) * Math.max(0, box[3] - box[1]);
}

export function boxIntersection(a, b) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return Math.max(0, w) * Math.max(0, h);
}

export function boxIoU(a, b) {
  const inter = boxIntersection(a, b);
  const union = boxArea(a) + boxArea(b) - inter;
  return union <= 0 ? 0 : inter / union;
}

// Greedy class-aware matching in score order (see conventions above).
// Returns one row per prediction, in score order, with tp flag, the
// claimed ground-truth id (or null) and the best same-class IoU.
export function matchDetections(predictions, groundTruth = GROUND_TRUTH, iouThreshold = 0.5) {
  const claimed = new Set();
  return [...predictions]
    .sort((a, b) => b.score - a.score)
    .map((pred) => {
      let best = null;
      let bestIoU = 0;
      for (const gt of groundTruth) {
        if (gt.cls !== pred.cls) continue;
        const iou = boxIoU(pred.box, gt.box);
        if (iou > bestIoU) { bestIoU = iou; best = gt; }
      }
      const tp = best !== null && bestIoU >= iouThreshold && !claimed.has(best.id);
      if (tp) claimed.add(best.id);
      return {
        ...pred,
        iou: bestIoU,
        matchedId: tp ? best.id : null,
        bestId: best ? best.id : null,
        tp,
      };
    });
}

// All-point interpolated AP for one class from matched rows (score order).
export function averagePrecision(rows, totalGroundTruth) {
  if (totalGroundTruth <= 0) return null; // undefined, not zero
  let tp = 0;
  let fp = 0;
  const points = rows.map((row) => {
    if (row.tp) tp += 1; else fp += 1;
    return { recall: tp / totalGroundTruth, precision: tp / (tp + fp) };
  });
  // Precision envelope: max precision at recall >= r.
  let ap = 0;
  let prevRecall = 0;
  for (let i = 0; i < points.length; i += 1) {
    if (!rows[i].tp) continue;
    const envelope = Math.max(...points.slice(i).map((p) => p.precision));
    ap += (points[i].recall - prevRecall) * envelope;
    prevRecall = points[i].recall;
  }
  return ap;
}

export function meanAveragePrecision(predictions, groundTruth = GROUND_TRUTH, iouThreshold = 0.5) {
  const rows = matchDetections(predictions, groundTruth, iouThreshold);
  const classes = [...new Set(groundTruth.map((g) => g.cls))];
  const perClass = {};
  for (const cls of classes) {
    perClass[cls] = averagePrecision(
      rows.filter((r) => r.cls === cls),
      groundTruth.filter((g) => g.cls === cls).length,
    );
  }
  const values = Object.values(perClass);
  return {
    rows,
    perClass,
    mAP: values.reduce((s, v) => s + v, 0) / values.length,
  };
}

// Class-aware non-maximum suppression. A kept box suppresses same-class
// boxes with IoU strictly greater than the threshold.
export function nms(predictions, iouThreshold = 0.5) {
  const kept = [];
  const suppressed = [];
  for (const pred of [...predictions].sort((a, b) => b.score - a.score)) {
    const suppressor = kept.find(
      (k) => k.cls === pred.cls && boxIoU(k.box, pred.box) > iouThreshold,
    );
    if (suppressor) suppressed.push({ ...pred, suppressedBy: suppressor.id, suppressorIoU: boxIoU(suppressor.box, pred.box) });
    else kept.push(pred);
  }
  return { kept, suppressed };
}

// Precision / recall / F1 of a kept set at a score threshold, matched at
// the given IoU threshold. Precision with no kept detections is undefined
// (null), not 0 or 1.
export function thresholdMetrics(predictions, scoreThreshold, groundTruth = GROUND_TRUTH, iouThreshold = 0.5) {
  const kept = predictions.filter((p) => p.score >= scoreThreshold);
  const rows = matchDetections(kept, groundTruth, iouThreshold);
  const tp = rows.filter((r) => r.tp).length;
  const fp = rows.length - tp;
  const fn = groundTruth.length - tp;
  const precision = kept.length === 0 ? null : tp / kept.length;
  const recall = groundTruth.length === 0 ? null : tp / groundTruth.length;
  const f1 = precision === null || recall === null || precision + recall === 0
    ? null
    : (2 * precision * recall) / (precision + recall);
  return { scoreThreshold, kept: kept.length, tp, fp, fn, precision, recall, f1 };
}

export function bestScoreThreshold(predictions, groundTruth = GROUND_TRUTH) {
  const candidates = [...new Set(predictions.map((p) => p.score))].sort((a, b) => b - a);
  let best = null;
  for (const t of candidates) {
    const row = thresholdMetrics(predictions, t, groundTruth);
    if (row.f1 !== null && (best === null || row.f1 > best.f1)) best = row;
  }
  return best;
}

// --- Anchors vs anchor-free points -------------------------------------
// Anchor-based assignment: anchors on a stride grid, three scales and
// three aspect ratios per location (the classic RPN/YOLO layout). An
// anchor is positive for a ground-truth box at IoU >= 0.5. We enumerate
// every anchor exactly; counts are small (40x25 locations at stride 16).
export function anchorAssignment({
  stride = 16, scales = [32, 64, 128], aspects = [0.5, 1, 2],
  groundTruth = GROUND_TRUTH, positiveIoU = 0.5,
} = {}) {
  const anchors = [];
  for (let cy = stride / 2; cy < TOY.height; cy += stride) {
    for (let cx = stride / 2; cx < TOY.width; cx += stride) {
      for (const scale of scales) {
        for (const aspect of aspects) {
          const w = scale * Math.sqrt(aspect);
          const h = scale / Math.sqrt(aspect);
          anchors.push([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2]);
        }
      }
    }
  }
  const perObject = groundTruth.map((gt) => {
    let positives = 0;
    let bestIoU = 0;
    for (const anchor of anchors) {
      const iou = boxIoU(anchor, gt.box);
      if (iou > bestIoU) bestIoU = iou;
      if (iou >= positiveIoU) positives += 1;
    }
    return { id: gt.id, cls: gt.cls, positives, bestIoU };
  });
  return { stride, anchorCount: anchors.length, perObject };
}

// Anchor-free (FCOS-style) assignment: grid points at the stride; a point
// is positive for an object if it falls inside the object's box (we also
// count the shrunk centre region, half width/height, FCOS centre
// sampling). A point inside two objects is ambiguous and must be
// assigned to one of them (smallest area in FCOS).
export function pointAssignment({ stride = 16, groundTruth = GROUND_TRUTH } = {}) {
  const points = [];
  for (let y = stride / 2; y < TOY.height; y += stride) {
    for (let x = stride / 2; x < TOY.width; x += stride) points.push([x, y]);
  }
  const inside = (box, [x, y], shrink = 0) => {
    const cx = (box[0] + box[2]) / 2;
    const cy = (box[1] + box[3]) / 2;
    const hw = ((box[2] - box[0]) / 2) * (1 - shrink);
    const hh = ((box[3] - box[1]) / 2) * (1 - shrink);
    return Math.abs(x - cx) <= hw && Math.abs(y - cy) <= hh;
  };
  const perObject = groundTruth.map((gt) => ({
    id: gt.id,
    cls: gt.cls,
    inside: points.filter((p) => inside(gt.box, p)).length,
    centre: points.filter((p) => inside(gt.box, p, 0.5)).length,
  }));
  const ambiguous = points.filter(
    (p) => groundTruth.filter((gt) => inside(gt.box, p)).length > 1,
  ).length;
  return { stride, pointCount: points.length, perObject, ambiguous };
}

// Small-object stride limit, exact by phase enumeration: a square object
// of the given size is placed at every integer phase offset modulo the
// stride; in what fraction of phases does at least one grid point fall
// inside it? Below size = stride that fraction is (size/stride)^2, so a
// 12 px object on a stride-32 map has a point inside in only ~14% of
// phases -- the rest of the time no location is responsible for it.
export function pointCoverage(size, stride) {
  let covered = 0;
  for (let py = 0; py < stride; py += 1) {
    for (let px = 0; px < stride; px += 1) {
      const hasX = [0, stride, 2 * stride].some((g) => px <= g && g < px + size);
      const hasY = [0, stride, 2 * stride].some((g) => py <= g && g < py + size);
      if (hasX && hasY) covered += 1;
    }
  }
  return covered / (stride * stride);
}

// Best possible anchor IoU for a square object against a square anchor of
// the given size, perfectly centred: size mismatch alone caps it. A
// 16 px object against the smallest 32 px anchor caps at 0.25, below any
// 0.5 positive threshold, however well centred.
export function centredAnchorIoU(objectSize, anchorSize) {
  const inter = Math.min(objectSize, anchorSize) ** 2;
  const union = objectSize ** 2 + anchorSize ** 2 - inter;
  return inter / union;
}

// --- DETR-style bipartite matching (disclosed toy) ----------------------
// Planted object queries (not a trained transformer): each query emits a
// box and a class probability. Training assignment is the minimum-cost
// one-to-one matching between queries and ground-truth objects, cost =
// (1 - p_class) + 5 * L1(box, normalised) + 2 * (1 - IoU), the DETR
// recipe's shape. Unmatched queries are trained as no-object. Because
// the assignment is one-to-one, a duplicate query cannot also claim the
// object -- which is why DETR needs no NMS. Solved exactly by brute
// force over permutations (8 queries, 4 objects: 1680 assignments).
export const DETR_QUERIES = Object.freeze([
  { id: 'q0', cls: 'person', prob: 0.93, box: [82, 92, 202, 332] },
  { id: 'q1', cls: 'person', prob: 0.91, box: [86, 90, 204, 330] }, // duplicate of person-a
  { id: 'q2', cls: 'person', prob: 0.9, box: [120, 92, 240, 332] },
  { id: 'q3', cls: 'car', prob: 0.94, box: [366, 214, 584, 342] },
  { id: 'q4', cls: 'dog', prob: 0.71, box: [524, 74, 558, 108] },
  { id: 'q5', cls: 'person', prob: 0.34, box: [420, 80, 500, 260] },
  { id: 'q6', cls: 'car', prob: 0.28, box: [90, 90, 210, 330] },
  { id: 'q7', cls: 'dog', prob: 0.12, box: [40, 300, 90, 350] },
]);

export function detrCost(query, gt) {
  const l1 = query.box.reduce(
    (sum, v, i) => sum + Math.abs(v - gt.box[i]) / (i % 2 === 0 ? TOY.width : TOY.height),
    0,
  );
  const classCost = query.cls === gt.cls ? 1 - query.prob : 1;
  return classCost + 5 * l1 + 2 * (1 - boxIoU(query.box, gt.box));
}

export function bipartiteMatching(queries = DETR_QUERIES, groundTruth = GROUND_TRUTH) {
  // Exact brute force: assign each ground-truth object a distinct query.
  let best = null;
  const used = new Array(queries.length).fill(false);
  const assignment = new Array(groundTruth.length).fill(-1);
  const search = (gi, cost) => {
    if (gi === groundTruth.length) {
      if (best === null || cost < best.cost) best = { cost, assignment: [...assignment] };
      return;
    }
    for (let qi = 0; qi < queries.length; qi += 1) {
      if (used[qi]) continue;
      used[qi] = true;
      assignment[gi] = qi;
      search(gi + 1, cost + detrCost(queries[qi], groundTruth[gi]));
      used[qi] = false;
    }
  };
  search(0, 0);
  const pairs = groundTruth.map((gt, gi) => ({
    gtId: gt.id,
    queryId: queries[best.assignment[gi]].id,
    cost: detrCost(queries[best.assignment[gi]], gt),
    iou: boxIoU(queries[best.assignment[gi]].box, gt.box),
  }));
  const matchedQueries = new Set(pairs.map((p) => p.queryId));
  return {
    pairs,
    totalCost: best.cost,
    noObject: queries.filter((q) => !matchedQueries.has(q.id)).map((q) => q.id),
  };
}

// What greedy per-query choice would do instead: every query independently
// picks its cheapest ground-truth object, duplicates included.
export function greedyQueryChoice(queries = DETR_QUERIES, groundTruth = GROUND_TRUTH) {
  return queries.map((q) => {
    let bestGt = null;
    let bestCost = Infinity;
    for (const gt of groundTruth) {
      const cost = detrCost(q, gt);
      if (cost < bestCost) { bestCost = cost; bestGt = gt; }
    }
    return { queryId: q.id, gtId: bestGt.id, cost: bestCost };
  });
}

// --- Segmentation: semantic vs instance vs panoptic ---------------------
// Masks on the 32x20 cell grid. A person mask is a head disc plus a torso
// rectangle rasterised at cell centres; car and dog are rectangles; road
// is the bottom band (stuff). The planted prediction merges the two
// people into one instance mask that is exactly their union, and gets
// everything else exactly right -- so the semantic map is perfect while
// the instance and panoptic scores are not.
export const GRID = Object.freeze({
  cols: TOY.width / TOY.cell,
  rows: TOY.height / TOY.cell,
});

function rasterise(shape) {
  const cells = new Set();
  for (let r = 0; r < GRID.rows; r += 1) {
    for (let c = 0; c < GRID.cols; c += 1) {
      const x = (c + 0.5) * TOY.cell;
      const y = (r + 0.5) * TOY.cell;
      if (shape(x, y)) cells.add(r * GRID.cols + c);
    }
  }
  return cells;
}

const inBox = (box) => (x, y) => x >= box[0] && x < box[2] && y >= box[1] && y < box[3];

function personMask(box) {
  const cx = (box[0] + box[2]) / 2;
  const headCy = box[1] + 34;
  const torso = [box[0] + 18, box[1] + 62, box[2] - 18, box[3]];
  return rasterise((x, y) => (x - cx) ** 2 + (y - headCy) ** 2 <= 30 ** 2 || inBox(torso)(x, y));
}

export function groundTruthSegments() {
  const [a, b, car, dog] = GROUND_TRUTH;
  return [
    { id: 'person-a', cls: 'person', kind: 'thing', cells: personMask(a.box) },
    { id: 'person-b', cls: 'person', kind: 'thing', cells: personMask(b.box) },
    { id: 'car', cls: 'car', kind: 'thing', cells: rasterise(inBox(car.box)) },
    { id: 'dog', cls: 'dog', kind: 'thing', cells: rasterise(inBox(dog.box)) },
    { id: 'road', cls: 'road', kind: 'stuff', cells: rasterise((x, y) => y >= 340) },
  ];
}

export function predictedSegments() {
  const gt = groundTruthSegments();
  const merged = new Set([...gt[0].cells, ...gt[1].cells]);
  return [
    { id: 'person-merged', cls: 'person', kind: 'thing', cells: merged },
    ...gt.slice(2).map((s) => ({ ...s, id: `${s.id}-pred`, cells: new Set(s.cells) })),
  ];
}

export function maskIoU(a, b) {
  let inter = 0;
  for (const cell of a) if (b.has(cell)) inter += 1;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

// Semantic IoU per class: instances of a class are unioned before scoring,
// so merging two people costs nothing here.
export function semanticIoU(predicted = predictedSegments(), groundTruth = groundTruthSegments()) {
  const classes = [...new Set(groundTruth.map((s) => s.cls))];
  const perClass = {};
  for (const cls of classes) {
    const predCells = new Set(predicted.filter((s) => s.cls === cls).flatMap((s) => [...s.cells]));
    const gtCells = new Set(groundTruth.filter((s) => s.cls === cls).flatMap((s) => [...s.cells]));
    perClass[cls] = maskIoU(predCells, gtCells);
  }
  const values = Object.values(perClass);
  return { perClass, mIoU: values.reduce((s, v) => s + v, 0) / values.length };
}

// Panoptic quality over all segments (things and stuff): unique matching
// at mask IoU > 0.5 within the same class.
export function panopticQuality(predicted = predictedSegments(), groundTruth = groundTruthSegments()) {
  const pairs = [];
  const usedPred = new Set();
  const usedGt = new Set();
  const candidates = [];
  predicted.forEach((p, pi) => groundTruth.forEach((g, gi) => {
    if (p.cls !== g.cls) return;
    const iou = maskIoU(p.cells, g.cells);
    if (iou > 0.5) candidates.push({ pi, gi, iou });
  }));
  candidates.sort((x, y) => y.iou - x.iou);
  for (const c of candidates) {
    if (usedPred.has(c.pi) || usedGt.has(c.gi)) continue;
    usedPred.add(c.pi);
    usedGt.add(c.gi);
    pairs.push({
      predId: predicted[c.pi].id, gtId: groundTruth[c.gi].id, iou: c.iou,
    });
  }
  const tp = pairs.length;
  const fp = predicted.length - tp;
  const fn = groundTruth.length - tp;
  const sq = tp === 0 ? 0 : pairs.reduce((s, p) => s + p.iou, 0) / tp;
  const rq = tp / (tp + 0.5 * fp + 0.5 * fn);
  return { pairs, tp, fp, fn, sq, rq, pq: sq * rq };
}

// --- Assemble the lab ----------------------------------------------------
export function buildDetectionLab() {
  const predictions = plantedPredictions();
  const crowdIoU = boxIoU(GROUND_TRUTH[0].box, GROUND_TRUTH[1].box);
  const ap50 = meanAveragePrecision(predictions, GROUND_TRUTH, 0.5);
  const ap75 = meanAveragePrecision(predictions, GROUND_TRUTH, 0.75);
  const nms50 = nms(predictions, 0.5);
  const nms60 = nms(predictions, 0.6);
  const afterNms50 = meanAveragePrecision(nms50.kept, GROUND_TRUTH, 0.5);
  const afterNms60 = meanAveragePrecision(nms60.kept, GROUND_TRUTH, 0.5);
  const thresholdSweep = [0.95, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4].map(
    (t) => thresholdMetrics(nms60.kept, t),
  );
  const anchors16 = anchorAssignment({ stride: 16 });
  const anchors32 = anchorAssignment({ stride: 32 });
  const points16 = pointAssignment({ stride: 16 });
  const points32 = pointAssignment({ stride: 32 });
  const coverage = [8, 12, 16, 24, 32].map((size) => ({
    size,
    stride8: pointCoverage(size, 8),
    stride16: pointCoverage(size, 16),
    stride32: pointCoverage(size, 32),
  }));
  const detr = bipartiteMatching();
  const greedy = greedyQueryChoice();
  const gtSegments = groundTruthSegments();
  const predSegments = predictedSegments();
  const semantic = semanticIoU(predSegments, gtSegments);
  const panoptic = panopticQuality(predSegments, gtSegments);
  const mergedIoU = {
    a: maskIoU(predSegments[0].cells, gtSegments[0].cells),
    b: maskIoU(predSegments[0].cells, gtSegments[1].cells),
  };
  const personMaskIoU = maskIoU(gtSegments[0].cells, gtSegments[1].cells);
  return {
    predictions,
    crowdIoU,
    ap50,
    ap75,
    nms50,
    nms60,
    afterNms50,
    afterNms60,
    thresholdSweep,
    bestThreshold: bestScoreThreshold(nms60.kept),
    anchors16,
    anchors32,
    points16,
    points32,
    coverage,
    detr,
    greedy,
    gtSegments,
    predSegments,
    semantic,
    panoptic,
    mergedIoU,
    personMaskIoU,
  };
}
