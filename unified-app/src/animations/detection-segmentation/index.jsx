import React, { useMemo, useState } from 'react';
import {
  ControlBench, Formula, Note, Plate, Readouts, Slider, Steps,
} from '../_shared/notebook';
import {
  GRID, GROUND_TRUTH, TOY, anchorAssignment, buildDetectionLab,
  centredAnchorIoU, meanAveragePrecision, nms, pointAssignment,
  pointCoverage, thresholdMetrics,
} from './detectionModel.js';

const fmt = (v, d = 3) => (v === null || v === undefined ? 'undefined' : v.toFixed(d));
const CLASS_COLOUR = { person: '#d97706', car: '#2563eb', dog: '#059669', road: '#94a3b8' };

export default function DetectionSegmentation() {
  const [nmsThreshold, setNmsThreshold] = useState(0.5);
  const [iouThreshold, setIouThreshold] = useState(0.5);
  const [scoreThreshold, setScoreThreshold] = useState(0.5);
  const [stride, setStride] = useState(16);
  const [showAnswer, setShowAnswer] = useState(false);
  const lab = useMemo(buildDetectionLab, []);

  const suppressed = useMemo(
    () => nms(lab.predictions, nmsThreshold),
    [lab, nmsThreshold],
  );
  const keptRows = useMemo(
    () => meanAveragePrecision(suppressed.kept, GROUND_TRUTH, iouThreshold),
    [suppressed, iouThreshold],
  );
  const thresholdRow = thresholdMetrics(suppressed.kept, scoreThreshold, GROUND_TRUTH, iouThreshold);
  const anchors = useMemo(() => anchorAssignment({ stride }), [stride]);
  const points = useMemo(() => pointAssignment({ stride }), [stride]);
  const dogAnchor = anchors.perObject.find((o) => o.id === 'dog');
  const dogPoint = points.perObject.find((o) => o.id === 'dog');

  const W = 800; const H = 500;
  const sx = (x) => 60 + (x / TOY.width) * (W - 120);
  const sy = (y) => 44 + (y / TOY.height) * (H - 110);
  const keptIds = new Set(suppressed.kept.map((p) => p.id));

  const maskGrid = (segments, title) => (
    <g>
      <text x="0" y="-8" fontSize="12" fill="#334155">{title}</text>
      {segments.map((seg) => [...seg.cells].map((cell) => (
        <rect
          key={`${seg.id}-${cell}`}
          x={(cell % GRID.cols) * 9}
          y={Math.floor(cell / GRID.cols) * 9}
          width="8.4" height="8.4"
          fill={CLASS_COLOUR[seg.cls]}
          opacity={seg.id.includes('merged') ? 0.55 : 0.85}
        />
      )))}
    </g>
  );

  return (
    <div className="flex flex-col gap-4 p-4">
      <Plate
        label="Detection and segmentation"
        title="A duplicate and a crowd partner look identical to NMS"
        note={`Exact planted toy, honestly disclosed: one ${TOY.width}x${TOY.height} image with four planted ground-truth objects -- two overlapping people (box IoU ${fmt(lab.crowdIoU)}), a car and a small 36 px dog -- and eight planted predictions (seed ${TOY.seed}, seeded jitter at most ${TOY.jitter} px). No trained detector is involved; boxes, scores and masks are planted so IoU, matching, AP, NMS, anchor and anchor-free assignment, DETR-style bipartite matching and panoptic quality are all computed exactly against known ground truth. Conventions: boxes [x1, y1, x2, y2] in pixels with continuous area; matching is class-aware, greedy in score order, and a detection whose best same-class ground-truth box is already claimed is a false positive even at IoU 0.93; AP is all-point interpolated per class; NMS is class-aware and suppresses at IoU strictly above the threshold; masks live on a ${GRID.cols}x${GRID.rows} cell grid and panoptic segments match uniquely at mask IoU above 0.5. The DETR queries are planted, not a trained transformer -- the bipartite assignment arithmetic is exact, the queries are not learned. Neighbours: Conv2D (the feature maps and strides these heads read), 3D vision geometry (where the image itself comes from), classification metrics (precision and recall without localisation).`}
      >
        <Steps items={[
          { title: 'Detection is classification plus a claim on space', body: 'A detector emits boxes with class scores, and evaluation first has to decide which prediction, if any, owns each ground-truth object. That decision is IoU -- intersection over union -- plus a matching rule: greedy in score order, class-aware, each ground-truth box claimed once. Everything else, AP included, is bookkeeping on top of that claim. A duplicate box at IoU 0.93 is a false positive not because it is badly localised but because the object is already claimed; a perfect box with the wrong class label is a false positive for its claimed class and a miss for the true one.', pass: true },
          { title: 'AP prices ranking, not just the kept set', body: 'Average precision integrates precision over recall as the score threshold sweeps down the ranked list, so a false positive ranked above a true positive costs AP even if a later threshold would remove it. Here the person duplicate outscores the true second person, which is exactly why person AP50 is 0.833 before NMS despite every person being found. AP75 then asks the harder localisation question: the dog box at IoU 0.61 is a true positive at 0.5 and a miss at 0.75, so mAP falls from 0.944 to 0.611 with no change in ranking at all.', pass: true },
          { title: 'NMS cannot tell a duplicate from a crowd partner', body: 'Non-maximum suppression keeps the top box and deletes same-class boxes overlapping it too much. A duplicate overlaps its original at IoU 0.83; the second person in a crowd overlaps the first at IoU 0.54. At the textbook threshold 0.5 both die, and the detector loses a real person it had found -- person AP halves. At 0.6 only the duplicates die and mAP50 is a perfect 1.000. Nothing about the boxes changed; the threshold is a bet on how much same-class objects overlap in your data, and crowded scenes lose that bet at 0.5. Soft-NMS, crowd-aware training and set prediction are all answers to this one failure.', pass: true },
          { title: 'Assignment decides who learns: anchors, points, or a matching', body: 'Before any box is predicted, training must assign responsibility for each object. Anchor-based heads tile preset boxes over a stride grid and call IoU >= 0.5 positive: 9,000 anchors here at stride 16, and the dog gets 3 positives -- but at stride 32 it gets none, best anchor IoU 0.39, so no anchor is trained to find it. Anchor-free heads assign grid points inside the box: simpler, but 90 points here fall inside both people and need a tie-break, and centre sampling at stride 32 leaves the dog with zero points. DETR removes the hand-designed assignment entirely: a one-to-one bipartite matching between learned queries and objects, duplicates assigned to no-object, which is why it needs no NMS. Each scheme fails differently on small and crowded objects, and the failure is visible in the assignment counts before training starts.', pass: true },
          { title: 'Semantic, instance and panoptic ask different questions', body: 'Semantic segmentation labels pixels by class and does not care how many people there are. Instance segmentation must separate them. Panoptic segmentation does both: countable things as instances, amorphous stuff like road as regions, scored by panoptic quality PQ = SQ x RQ. The planted prediction merges the two people into exactly their union: semantic mIoU is a perfect 1.000, yet one person is unmatched, recognition quality drops to 0.889 and PQ is 0.811. A perfect semantic score can hide a completely merged crowd, which is why the metric must match the question the system is actually asked.', pass: true },
        ]}
        />
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
          aria-label={`Planted scene: two overlapping people, a car and a small dog. At NMS threshold ${nmsThreshold.toFixed(2)}, ${suppressed.kept.length} predictions are kept and ${suppressed.suppressed.length} suppressed; mAP at IoU ${iouThreshold} is ${fmt(keptRows.mAP)}`}>
          <text x="40" y="26" fontSize="12.5" fill="#334155">
            {`Gold dashed = ground truth · solid = kept prediction with score · rose faded = suppressed by NMS at ${nmsThreshold.toFixed(2)}`}
          </text>
          <rect x={sx(0)} y={sy(340)} width={sx(TOY.width) - sx(0)} height={sy(TOY.height) - sy(340)} fill="#e2e8f0" />
          <text x={sx(8)} y={sy(392)} fontSize="11.5" fill="#64748b">road (stuff)</text>
          {GROUND_TRUTH.map((gt) => (
            <g key={gt.id}>
              <rect x={sx(gt.box[0])} y={sy(gt.box[1])} width={sx(gt.box[2]) - sx(gt.box[0])} height={sy(gt.box[3]) - sy(gt.box[1])}
                fill="none" stroke="#b45309" strokeWidth="1.6" strokeDasharray="6 4" />
              <text x={sx(gt.box[0]) + 4} y={sy(gt.box[1]) - 5} fontSize="11.5" fill="#92400e">{gt.id}</text>
            </g>
          ))}
          {lab.predictions.map((pred) => {
            const kept = keptIds.has(pred.id);
            return (
              <g key={pred.id} opacity={kept ? 1 : 0.35}>
                <rect x={sx(pred.box[0])} y={sy(pred.box[1])} width={sx(pred.box[2]) - sx(pred.box[0])} height={sy(pred.box[3]) - sy(pred.box[1])}
                  fill="none" stroke={kept ? CLASS_COLOUR[pred.cls] : '#e11d48'} strokeWidth={kept ? 2.2 : 1.6} />
                <text x={sx(pred.box[0]) + 4} y={sy(pred.box[3]) + 15} fontSize="11" fill={kept ? CLASS_COLOUR[pred.cls] : '#e11d48'}>
                  {`${pred.cls} ${pred.score.toFixed(2)}${kept ? '' : ' suppressed'}`}
                </text>
              </g>
            );
          })}
          <text x="40" y={H - 12} fontSize="12.5" fill="#334155">
            {nmsThreshold <= 0.53
              ? `NMS ${nmsThreshold.toFixed(2)}: the second person (IoU ${fmt(suppressed.suppressed.find((p) => p.id === 'person-b-pred')?.suppressorIoU ?? lab.crowdIoU, 2)} with the first) is suppressed as if a duplicate -- a found person deleted.`
              : `NMS ${nmsThreshold.toFixed(2)}: both people survive; only true duplicates (IoU above 0.8) are suppressed.`}
          </text>
        </svg>

        <ControlBench label="Detection bench">
          <Slider label="NMS IoU threshold" value={nmsThreshold} min={0.3} max={0.95} step={0.01}
            onChange={setNmsThreshold} format={(v) => v.toFixed(2)}
            help="0.50 deletes the crowd partner; 0.60 keeps both people." />
          <label className="flex flex-col gap-1 text-sm">
            Matching IoU threshold
            <select value={iouThreshold} onChange={(e) => setIouThreshold(Number(e.target.value))}>
              <option value={0.5}>0.50 (AP50)</option>
              <option value={0.75}>0.75 (AP75)</option>
            </select>
          </label>
          <Slider label="Score threshold" value={scoreThreshold} min={0.3} max={0.99} step={0.01}
            onChange={setScoreThreshold} format={(v) => v.toFixed(2)}
            help="Above 0.96 nothing is kept and precision is undefined." />
          <label className="flex flex-col gap-1 text-sm">
            Feature stride
            <select value={stride} onChange={(e) => setStride(Number(e.target.value))}>
              <option value={8}>8 px</option>
              <option value={16}>16 px</option>
              <option value={32}>32 px</option>
            </select>
          </label>
        </ControlBench>

        <Readouts columns={3} items={[
          {
            label: 'Matching and AP: duplicates cost ranking, localisation costs AP75',
            value: `before NMS: mAP50 ${fmt(lab.ap50.mAP)} (person ${fmt(lab.ap50.perClass.person)}, car ${fmt(lab.ap50.perClass.car)}, dog ${fmt(lab.ap50.perClass.dog)}), mAP75 ${fmt(lab.ap75.mAP)}; bench now: NMS ${nmsThreshold.toFixed(2)} keeps ${suppressed.kept.length}, mAP at IoU ${iouThreshold} is ${fmt(keptRows.mAP)}`,
            detail: `Score order is person-a 0.96 (TP, IoU ${fmt(lab.ap50.rows[0].iou, 2)}), the duplicate 0.94 (FP at IoU ${fmt(lab.ap50.rows[1].iou, 2)} -- the object is already claimed), person-b 0.92 (TP), so person AP50 is 5/6 = 0.833: the duplicate ranked above a true positive is the entire loss. The wrong-class car box sits on person-a and is an FP for car with same-class IoU exactly 0. The dog box IoU ${fmt(lab.ap50.rows.find((r) => r.id === 'dog-pred').iou, 2)} passes 0.5 and fails 0.75, which alone drops mAP from 0.944 to 0.611. AP is not accuracy: it prices ranking and localisation strictness together, and COCO mAP averages ten IoU thresholds to make that price explicit.`,
          },
          {
            label: 'NMS and the crowd: one threshold, two opposite errors',
            value: `crowd box IoU ${fmt(lab.crowdIoU)}; NMS 0.50 suppresses ${lab.nms50.suppressed.map((p) => p.id).join(', ')} and mAP50 falls to ${fmt(lab.afterNms50.mAP)} (person ${fmt(lab.afterNms50.perClass.person)}); NMS 0.60 suppresses only ${lab.nms60.suppressed.map((p) => p.id).join(', ')} and mAP50 is ${fmt(lab.afterNms60.mAP)}`,
            detail: 'The duplicate overlaps person-a at IoU 0.83 and the real person-b prediction at IoU 0.54. Any threshold at or below 0.54 deletes a found person; any threshold above 0.83 keeps the duplicate as a false positive. The separating band exists here because the toy is kind -- in real crowds duplicate IoU and neighbour IoU distributions overlap, and no threshold separates them, which is the actual argument for soft-NMS decay, crowd-aware losses, or set prediction. Note the masks tell a softer story: the two person masks overlap at IoU 0.283, far below their box IoU 0.519, because people are not rectangles. Box NMS punishes crowd overlap that mask NMS would tolerate.',
          },
          {
            label: 'Score threshold: the operating point is a separate choice',
            value: `after NMS 0.60, F1 by threshold: ${lab.thresholdSweep.map((r) => `${r.scoreThreshold.toFixed(1)}: ${fmt(r.f1)}`).join(' · ')}; best is ${lab.bestThreshold.scoreThreshold.toFixed(2)} (the dog score) with F1 ${fmt(lab.bestThreshold.f1)}; bench now at ${scoreThreshold.toFixed(2)}: TP ${thresholdRow.tp}, FP ${thresholdRow.fp}, FN ${thresholdRow.fn}, precision ${fmt(thresholdRow.precision)}, recall ${fmt(thresholdRow.recall)}`,
            detail: 'AP integrates over all thresholds, but a deployed system picks one. At 0.50 the person false positive (0.55) is admitted and F1 is 0.889; at 0.70 the dog (0.64) is dropped and F1 is 0.857; between them F1 is a perfect 1.000 on this toy. The optimum sits exactly at a true positive score, which is a warning, not a recipe: choosing the threshold on the test set it is reported on overfits the operating point. Push the bench threshold above 0.96 and precision is undefined -- no kept detections -- and the bench says so instead of printing 0 or 1.',
          },
        ]}
        />
        <Readouts columns={3} items={[
          {
            label: 'Anchors vs points at the chosen stride',
            value: `stride ${stride}: ${anchors.anchorCount.toLocaleString()} anchors, positives per object ${anchors.perObject.map((o) => `${o.id} ${o.positives}`).join(', ')}; ${points.pointCount.toLocaleString()} points, inside per object ${points.perObject.map((o) => `${o.id} ${o.inside}`).join(', ')}, ${points.ambiguous} points inside both people; dog: ${dogAnchor.positives} positive anchors (best IoU ${fmt(dogAnchor.bestIoU, 2)}), ${dogPoint.inside} points inside, ${dogPoint.centre} in the centre region`,
            detail: `At stride 16 the dog gets 3 positive anchors out of 9,000 and 9 interior points; at stride 32 it gets 0 positive anchors (best IoU 0.39, below the 0.5 positive rule) and centre sampling leaves it 0 points -- nobody is assigned to learn it, so its absence at inference is an assignment failure, not a capacity failure. Size mismatch alone caps IoU: a perfectly centred 16 px object against a 32 px anchor reaches only ${fmt(centredAnchorIoU(16, 32), 2)}, and 24 px reaches ${fmt(centredAnchorIoU(24, 32), 2)}. Feature pyramids exist to give small objects a small-stride, small-anchor level; the counts above are how you check a level actually covers your object sizes.`,
          },
          {
            label: 'Small objects and stride: coverage is a phase lottery',
            value: lab.coverage.map((r) => `${r.size} px: stride 8 ${fmt(r.stride8, 2)}, 16 ${fmt(r.stride16, 2)}, 32 ${fmt(r.stride32, 2)}`).join(' · '),
            detail: 'Exact by phase enumeration: below size = stride, the fraction of placements with a grid point inside a square object is (size/stride)^2. A 12 px object on a stride-32 map has a responsible point in only 14% of phases; on stride 16, 56%; on stride 8, always. The same object is therefore learnable or invisible depending on where it lands relative to the grid -- before any question of features or capacity. This is the quantitative version of "small objects are hard": check stride against your smallest object size first, then argue about architectures.',
          },
          {
            label: 'DETR bipartite matching: duplicates become no-object (toy queries)',
            value: `matching: ${lab.detr.pairs.map((p) => `${p.queryId} -> ${p.gtId} (cost ${fmt(p.cost, 2)}, IoU ${fmt(p.iou, 2)})`).join(' · ')}; no-object: ${lab.detr.noObject.join(', ')}; greedy per-query choice would claim person-a three times (${lab.greedy.filter((g) => g.gtId === 'person-a').map((g) => g.queryId).join(', ')})`,
            detail: 'Disclosed toy: the eight queries are planted, not learned, and the cost (1 - p_class) + 5 L1 + 2 (1 - IoU) follows the DETR recipe shape. What is exact is the assignment: the duplicate query q1, which greedy choice sends to person-a alongside q0, is assigned no-object by the one-to-one matching, so training explicitly teaches it to stay silent and inference needs no NMS. The crowd problem does not vanish -- queries must still learn to separate overlapping people -- but it moves from a hand-set suppression threshold into the learned matching, which is the real DETR trade: no anchors, no NMS, slower convergence and a fixed query budget.',
          },
        ]}
        />
        <svg viewBox="0 0 640 210" className="w-full" role="img"
          aria-label={`Mask grids: ground truth has two separate person instances; the prediction merges them into one mask that is exactly their union. Semantic mIoU ${fmt(lab.semantic.mIoU)}, panoptic quality ${fmt(lab.panoptic.pq)}`}>
          <g transform="translate(30,34)">{maskGrid(lab.gtSegments, 'Ground truth segments (person-a, person-b, car, dog, road)')}</g>
          <g transform="translate(340,34)">{maskGrid(lab.predSegments, 'Prediction: people merged into one instance')}</g>
        </svg>
        <Readouts columns={3} items={[
          {
            label: 'Semantic vs instance vs panoptic on the merged crowd',
            value: `semantic mIoU ${fmt(lab.semantic.mIoU)} (every class exact); merged mask IoU vs person-a ${fmt(lab.mergedIoU.a)}, vs person-b ${fmt(lab.mergedIoU.b)}; panoptic TP ${lab.panoptic.tp}, FP ${lab.panoptic.fp}, FN ${lab.panoptic.fn}, SQ ${fmt(lab.panoptic.sq)}, RQ ${fmt(lab.panoptic.rq)}, PQ ${fmt(lab.panoptic.pq)}`,
            detail: 'The merged mask is exactly the union of the two person masks, so per-class semantic IoU cannot see the error at all: mIoU 1.000. Instance matching sees it immediately -- the merged mask matches person-b at IoU 0.65 and person-a goes unmatched, because panoptic matching is unique and IoU must exceed 0.5. PQ = SQ x RQ separates the two failure kinds: SQ 0.913 says matched segments are well delineated, RQ 0.889 says one segment in nine-ish is missing or spurious. Reporting only mIoU for a system that must count or track people is measuring the wrong question perfectly.',
          },
          {
            label: 'Boxes overstate crowd overlap; masks do not',
            value: `person box IoU ${fmt(lab.crowdIoU)} vs person mask IoU ${fmt(lab.personMaskIoU)}; segment sizes: ${lab.gtSegments.map((s) => `${s.id} ${s.cells.size} cells`).join(', ')}; merged prediction ${lab.predSegments[0].cells.size} cells`,
            detail: 'Two people side by side fill perhaps half their bounding boxes, so box IoU 0.519 coexists with mask IoU 0.283. That gap is why instance segmentation can separate crowds that box NMS deletes, and why mask-based suppression thresholds can sit lower than box ones. It also cuts the other way: a box detector trained and evaluated only on boxes never sees the shape information that would tell it these are two people. Representation choice -- box, mask, point, query -- decides which failures are even expressible.',
          },
          {
            label: 'What to check on a real detector, in order',
            value: `assignment coverage first (dog positives: stride 16 ${lab.anchors16.perObject.find((o) => o.id === 'dog').positives}, stride 32 ${lab.anchors32.perObject.find((o) => o.id === 'dog').positives}), then NMS threshold against crowd overlap (${fmt(lab.crowdIoU)} here), then ranking (person AP ${fmt(lab.ap50.perClass.person)} from one duplicate), then the operating threshold (best F1 at ${lab.bestThreshold.scoreThreshold.toFixed(2)} here)`,
            detail: 'Each stage fails silently in a different metric. Zero positive anchors for your smallest class never appears in training loss; it appears as a recall ceiling. An NMS threshold below your crowd overlap deletes found objects and looks like a recall problem in the model. A duplicate ranked above true positives looks like a precision problem but is a ranking problem. And a threshold tuned on the reporting set inflates F1 without touching the detector. Diagnose in pipeline order -- assignment, suppression, ranking, operating point -- because each stage bounds what the next can achieve.',
          },
        ]}
        />
        <Formula lines={[
          'IoU = |A and B| / |A or B| for boxes and masks alike; matching is class-aware, greedy by score, each ground-truth object claimed once',
          'AP = area under the precision envelope over recall, per class; mAP averages classes, COCO also averages IoU 0.50:0.05:0.95',
          'NMS: keep top score, suppress same-class boxes with IoU > threshold -- duplicates and crowd partners are indistinguishable to it',
          'Anchor positive: anchor IoU >= 0.5; centred size cap for object s vs anchor a is min(s,a)^2 / (s^2 + a^2 - min(s,a)^2)',
          'Anchor-free point coverage below size = stride is (size/stride)^2 of placements; centre sampling shrinks it further',
          'DETR assignment: min-cost one-to-one matching, cost = (1 - p_class) + 5 L1 + 2 (1 - IoU); unmatched queries train as no-object',
          'Panoptic: unique segment matching at mask IoU > 0.5, PQ = SQ * RQ, RQ = TP / (TP + 0.5 FP + 0.5 FN)',
        ]}
        />
        <Note tone="accent" label="Check" title="A crowd-counting detector finds both people in an overlapping pair, scores 0.96 and 0.92, yet reports one person. Its duplicate boxes overlap at IoU 0.83 and the two people at IoU 0.54. A colleague proposes raising the score threshold to clean up the output. What is actually deleting the second person, and what two changes fix it without keeping duplicates?">
          <p>{showAnswer
            ? 'NMS at the default 0.5 threshold is deleting her: the second person overlaps the first at IoU 0.54, above the suppression threshold, so she is treated as a duplicate of the 0.96 box. The score threshold is irrelevant -- she scores 0.92 and is suppressed before thresholding matters, and raising it only risks the dog-class small objects. Fix one: raise the NMS threshold into the separating band, here 0.6, above crowd overlap 0.54 and below duplicate overlap 0.83; mAP50 goes from 0.833 to 1.000 on this scene. Fix two, for when the distributions overlap and no band exists: soft-NMS decay instead of deletion, mask-based suppression (mask IoU here is only 0.283), or set prediction with bipartite matching so duplicates are trained to silence. The diagnosis order matters: check suppression before blaming the model or the score threshold.'
            : 'Ask which pipeline stage can delete a high-scoring true positive, and what overlap numbers it compares.'}</p>
          <button type="button" className="ds-btn" onClick={() => setShowAnswer((v) => !v)}>{showAnswer ? 'Hide answer' : 'Show answer'}</button>
        </Note>
        <p>
          Continue with <a href="../conv2d">Conv2D</a>{' '}
          (the feature maps, strides and receptive fields these heads read),{' '}
          <a href="../3d-vision-geometry">3D vision geometry</a>{' '}
          (the projection that produced the image, and the depth boxes discard), and{' '}
          <a href="../classification-metrics">classification metrics</a>{' '}
          (precision and recall before localisation enters).
        </p>
      </Plate>
    </div>
  );
}
