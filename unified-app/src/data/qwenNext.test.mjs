import test from 'node:test';
import assert from 'node:assert/strict';
import { chapters, qsaRead, gatedUpdate, hashNgram, expertBudget, trainingSteps, taskCost, QWEN_CONFIG, qsaKvCacheBytes, ngramTableParams, expertParams } from './qwenNext.js';
import { getAnimationById } from './animations.js';
import { getLessonAssessment } from './lessonAssessments.js';
import { getLessonCodeLabGroup } from '../labs/lesson-code/lessonCodeLabs.js';

test('six Qwen chapters are discoverable with substantive assessments and working coding exercises', () => {
  assert.equal(chapters.length, 6);
  for (const chapter of chapters) {
    assert.ok(getAnimationById(chapter.id));
    assert.ok(chapter.sections.length >= 3);
    assert.ok(chapter.exercises.length >= 3);
    const assessment = getLessonAssessment(chapter.id);
    assert.ok(assessment.quiz.length >= 6, chapter.id);
    for (const q of assessment.quiz) assert.ok(q.choices[q.answerIndex] && q.explanation.length > 30);
    const group = getLessonCodeLabGroup(chapter.id);
    assert.ok(group.exercises.length >= 2);
    for (const lab of group.exercises) {
      const results = new Function(`${lab.solution}\n${lab.testCode}`)();
      assert.ok(results.length >= 3);
      assert.ok(results.every(r => r.passed), lab.id);
      assert.ok(new Function(`${lab.starterCode}\n${lab.testCode}`)().some(r => !r.passed), `${lab.id} starter must need work`);
    }
  }
});
test('micro-block reads cap at visible context and handle a partial block', () => {
  assert.equal(qsaRead(17, 4, 2), 8);
  assert.equal(qsaRead(17, 4, 9), 17);
  assert.equal(qsaRead(0, 4, 2), 0);
});
test('zero write preserves residual; reads are elementwise, write is scalar', () => {
  assert.deepEqual(gatedUpdate([2, 4], [0.5, 0.25], 0), [2, 4]);
  assert.deepEqual(gatedUpdate([2, 4], [0.5, 0.25], 0.5), [2.5, 4.5]);
});
test('toy hash is deterministic, order-sensitive and permits collisions', () => {
  assert.equal(hashNgram([1, 2], 8), 1);
  assert.equal(hashNgram([2, 1], 8), 7);
  assert.equal(hashNgram([1, 10], 8), hashNgram([1, 2], 8));
});
test('expert storage remains fixed while active fraction changes', () => {
  assert.deepEqual(expertBudget(512, 10), { stored: 512, active: 10, fraction: 10 / 512 });
});
test('optimizer steps round up; retries can outweigh per-attempt savings', () => {
  assert.equal(trainingSteps(1000, 300), 4);
  assert.equal(taskCost(2, 0.25), 8);
  assert.equal(taskCost(5, 1), 5);
});


test('published config accounting recomputes from the card numbers', () => {
  // Layout: 12 repeats of 3 DeltaNet + 1 QSA.
  assert.equal(QWEN_CONFIG.gdnLayers + QWEN_CONFIG.qsaLayers, QWEN_CONFIG.layers);
  assert.equal(QWEN_CONFIG.qsaBudgetTokens / QWEN_CONFIG.qsaBudgetBlocks, 4);
  // 20M n-gram rows at hidden width match the listed 51B after rounding.
  assert.equal(ngramTableParams(), 51_200_000_000);
  // SwiGLU experts: routed total is most of the 125B main model, active
  // experts are part of the 6B activated, never more than either headline.
  const routedTotalB = expertParams() * QWEN_CONFIG.experts * QWEN_CONFIG.layers / 1e9;
  assert.ok(Math.abs(routedTotalB - 120.8) < 0.1, routedTotalB);
  assert.ok(routedTotalB < QWEN_CONFIG.mainParamsB);
  const activeExpertB = expertParams() * (QWEN_CONFIG.routedActive + QWEN_CONFIG.sharedActive) * QWEN_CONFIG.layers / 1e9;
  assert.ok(Math.abs(activeExpertB - 2.6) < 0.1, activeExpertB);
  assert.ok(activeExpertB < QWEN_CONFIG.activatedParamsB);
  // Storage headline: main + n-gram + MTP at two bytes each.
  assert.equal((QWEN_CONFIG.mainParamsB + QWEN_CONFIG.ngramParamsB + QWEN_CONFIG.mtpParamsB) * 2, 360);
});

test('QSA KV cache grows only in the 12 attention layers', () => {
  assert.equal(qsaKvCacheBytes(1), 24 * 1024); // 24 KiB per token in bf16
  assert.equal(qsaKvCacheBytes(QWEN_CONFIG.nativeContext), 6 * 1024 ** 3);
  assert.equal(qsaKvCacheBytes(QWEN_CONFIG.extendedContext) / 1e9, 24.576);
  assert.equal(qsaKvCacheBytes(0), 0);
  // Selected share at native context, as stated in the worked example.
  assert.ok(Math.abs(QWEN_CONFIG.qsaBudgetTokens / QWEN_CONFIG.nativeContext - 0.0078125) < 1e-12);
});

test('edge behaviour is explicit, never a silent plausible number', () => {
  assert.equal(taskCost(2, 0), Infinity);
  assert.throws(() => taskCost(2, 1.5), RangeError);
  assert.throws(() => taskCost(-1, 0.5), RangeError);
  assert.throws(() => gatedUpdate([1, 2], [0.5], 1), RangeError);
  assert.throws(() => hashNgram([1, -2], 8), RangeError);
  assert.throws(() => hashNgram([1, 2], 0), RangeError);
  assert.throws(() => expertBudget(512, 513), RangeError);
  assert.throws(() => expertBudget(0, 0), RangeError);
  assert.throws(() => trainingSteps(100, 0), RangeError);
  assert.throws(() => qsaRead(-1, 4, 2), RangeError);
  assert.equal(trainingSteps(0, 256), 0);
});

test('drill choices are distinct and lab hints give away no worked formula', () => {
  for (const chapter of chapters) {
    const assessment = getLessonAssessment(chapter.id);
    for (const q of assessment.quiz) assert.equal(new Set(q.choices).size, q.choices.length, q.id);
    for (const lab of getLessonCodeLabGroup(chapter.id).exercises) {
      assert.ok(!lab.hints.join(' ').includes(chapter.worked), lab.id);
    }
  }
  // Correct answers are neither systematically longest nor shortest.
  let longest = 0; let shortest = 0; let total = 0;
  for (const chapter of chapters) for (const [, choices, answerIndex] of chapter.questions) {
    total += 1;
    const lengths = choices.map(c => c.length);
    if (lengths[answerIndex] === Math.max(...lengths) && lengths.filter(l => l === lengths[answerIndex]).length === 1) longest += 1;
    if (lengths[answerIndex] === Math.min(...lengths) && lengths.filter(l => l === lengths[answerIndex]).length === 1) shortest += 1;
  }
  assert.ok(longest / total <= 0.45 && shortest / total <= 0.45, `${longest}/${shortest} of ${total}`);
});
