import assert from 'node:assert/strict';
import test from 'node:test';
import { getLessonAssessment } from './lessonAssessments.js';

const LEVELS = new Set(['Foundation', 'Mechanism', 'Application', 'Tricky', 'Interview']);

function normalize(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function correctAnswer(item) {
  return item.choices[item.answerIndex];
}

test('frontier moe systems assessment has 100 curated questions with a focused lab', () => {
  const { quiz, labs } = getLessonAssessment('frontier-moe-systems');

  assert.equal(quiz.length, 100);
  assert.equal(labs.length, 1);
  assert.deepEqual(labs.map((lab) => lab.id), ['audit-frontier-moe-system']);
  assert.equal(new Set(quiz.map((item) => item.id)).size, 100);

  for (const [index, item] of quiz.entries()) {
    assert.match(item.id, /^fmoe-\d{3}-[a-z0-9-]+$/);
    assert.equal(item.id.startsWith(`fmoe-${String(index + 1).padStart(3, '0')}`), true, `${item.id} is out of order`);
    assert.equal(LEVELS.has(item.level), true, `${item.id} has unexpected level ${item.level}`);
    assert.equal(item.choices.length, 3, `${item.id} should have three choices`);
    assert.ok(item.answerIndex >= 0 && item.answerIndex < 3, `${item.id} answerIndex out of range`);
    assert.ok(item.prompt.length > 20, `${item.id} prompt too short`);
    assert.ok(item.explanation.length > 30, `${item.id} explanation too short`);
    assert.equal(new Set(item.choices.map(normalize)).size, 3, `${item.id} has duplicate choices`);
  }

  const allPositions = quiz.map((item) => item.answerIndex);
  const globalCounts = [0, 1, 2].map((slot) => allPositions.filter((position) => position === slot).length);
  assert.ok(
    Math.max(...globalCounts) - Math.min(...globalCounts) <= 1,
    `answer positions should be globally balanced, got ${globalCounts.join(', ')}`,
  );
});

test('frontier moe systems assessment avoids duplicate prompts and correct answers', () => {
  const { quiz } = getLessonAssessment('frontier-moe-systems');
  const prompts = quiz.map((item) => normalize(item.prompt));
  const answers = quiz.map((item) => normalize(correctAnswer(item)));

  assert.equal(new Set(prompts).size, prompts.length);
  assert.equal(new Set(answers).size, answers.length);
});

test('frontier moe systems assessment progresses through system learning points', () => {
  const { quiz } = getLessonAssessment('frontier-moe-systems');
  const ranges = [
    ['Foundation', 0, 20],
    ['Mechanism', 20, 50],
    ['Application', 50, 75],
    ['Tricky', 75, 90],
    ['Interview', 90, 100],
  ];

  for (const [level, start, end] of ranges) {
    assert.equal(quiz.slice(start, end).every((item) => item.level === level), true, `${level} range mismatch`);
  }

  const milestones = [
    ['frontier scope', ['frontier MoE systems lesson']],
    ['active accounting', ['active share approximate']],
    ['all-to-all', ['All-to-All Dispatch']],
    ['shared experts', ['shared experts in this lesson']],
    ['failure modes', ['failure modes does the seeded toy measure']],
    ['MoE equation', ['MoE(x)']],
    ['router logits', ['router logits described']],
    ['load loss', ['auxiliary load-balancing loss']],
    ['capacity overflow', ['capacity factor connect']],
    ['parallel cycle', ['distributed execution cycle']],
    ['distillation metric', ['KL to the teacher track']],
    ['application audit', ['paper says 671B total']],
    ['misconception traps', ['statement is false']],
    ['interview synthesis', ['production-ready frontier MoE takeaway']],
  ];

  let previous = -1;
  for (const [name, terms] of milestones) {
    const index = quiz.findIndex((item) => (
      terms.every((term) => normalize(`${item.prompt} ${item.choices.join(' ')} ${item.explanation}`).includes(normalize(term)))
    ));
    assert.notEqual(index, -1, `missing milestone: ${name}`);
    assert.ok(index > previous, `${name} appears out of order`);
    previous = index;
  }
});

test('frontier moe systems assessment marks misconceptions as traps after setup', () => {
  const { quiz } = getLessonAssessment('frontier-moe-systems');
  const misconceptionTerms = [
    /removes serving complexity/i,
    /same as total stored parameters/i,
    /Shared experts are free/i,
    /compute on every token whether selected/i,
    /Load balancing can be ignored/i,
    /Capacity factor has no relationship/i,
    /avoids all cross-GPU token movement/i,
    /only fix is increasing total parameter count/i,
    /guaranteed just by naming experts/i,
    /Matching final answers alone guarantees/i,
    /permanently random/i,
    /remove the need to ask/i,
    /low active FLOPs percentage proves tail latency/i,
    /Dead experts mean every expert is overloaded/i,
    /solved once top-k routing works/i,
  ];
  const trapPrompt = /false|rejected|unsafe|wrong|dangerous|misleading|contradicts/i;

  for (const [index, item] of quiz.entries()) {
    const text = `${item.prompt} ${item.choices.join(' ')}`;
    const containsMisconception = misconceptionTerms.some((pattern) => pattern.test(text));
    if (!containsMisconception) continue;

    assert.ok(index >= 75, `${item.id} introduces misconception too early`);
    assert.match(item.prompt, trapPrompt, `${item.id} should mark misconception as a trap`);
  }
});

test('frontier moe systems assessment stays within MoE systems lesson scope', () => {
  const { quiz } = getLessonAssessment('frontier-moe-systems');
  const unrelatedScopeLeaks = [
    /\bdiffusion\b/i,
    /\bimage\b/i,
    /\baudio\b/i,
    /\bvideo\b/i,
    /\bbeam search\b/i,
    /\btokenization\b/i,
    /\bLoRA\b/i,
    /\bQLoRA\b/i,
    /\bRLHF\b/i,
    /\bDPO\b/i,
    /\bSFT\b/i,
  ];

  for (const [index, item] of quiz.entries()) {
    const visibleText = `${item.prompt} ${item.choices.join(' ')} ${item.explanation}`;
    assert.ok(!unrelatedScopeLeaks.some((pattern) => pattern.test(visibleText)), `question ${index + 1} leaks unrelated frontier topic scope`);
  }
});

test('frontier moe systems assessment avoids visible-page answer leakage', () => {
  const { quiz } = getLessonAssessment('frontier-moe-systems');
  const pageSize = 10;

  for (let pageStart = 0; pageStart < quiz.length; pageStart += pageSize) {
    const page = quiz.slice(pageStart, pageStart + pageSize);
    const answers = page.map((item) => normalize(correctAnswer(item)));

    for (const [offset, item] of page.entries()) {
      const surroundingQuestions = page
        .filter((_, otherOffset) => otherOffset !== offset)
        .map((other) => normalize(`${other.prompt} ${other.choices.join(' ')}`));
      const leaked = surroundingQuestions.some((visibleText) => visibleText.includes(answers[offset]));
      assert.equal(leaked, false, `${item.id} answer appears in another visible question on same page`);
    }
  }
});

test('frontier moe systems assessment distributes correct answer positions per page', () => {
  const { quiz } = getLessonAssessment('frontier-moe-systems');
  const pageSize = 10;

  for (let pageStart = 0; pageStart < quiz.length; pageStart += pageSize) {
    const page = quiz.slice(pageStart, pageStart + pageSize);
    const counts = [0, 0, 0];
    for (const item of page) counts[item.answerIndex] += 1;
    assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, `imbalanced page at ${pageStart + 1}: ${counts.join(',')}`);
  }
});
