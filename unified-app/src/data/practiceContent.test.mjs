import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';
import { evaluateFormula } from './practice/formula.js';
import { PRACTICE_FILES } from './practice/practiceIndex.js';
import { PATH_LENGTH, checkNumber, isNumeric, numberSets, presentQuestion } from './practice/practiceQuestions.js';
import { recordPathAnswer, summarizePath } from './practice/practiceProgress.js';
import { cardId, nextRecallCard } from './practice/recallDeck.js';
import { isAssessmentComplete } from './learningProgress.js';
import { getLessonAssessment } from './lessonAssessments.js';
import { allAnimations } from './animations.js';
import { createCodingRamp } from '../labs/build/codingRamp.js';
import { EXTRA_CASES } from '../labs/build/extraCases.js';
import { getLessonCodeLabExercises } from '../labs/lesson-code/lessonCodeLabs.js';
import { readDrafts, saveDraft } from './codeDrafts.js';

const FOLDER = new URL('./practice/', import.meta.url);
const MIN_NUMBER_SETS = 3;
const MIN_RECALL_CARDS = 8;
const MAX_RECALL_WORDS = 60;
const EXAMPLE_TOLERANCE = 1e-3;
const MIN_REVEALING_LENGTH = 6;
const MAX_LENGTH_CLUE = 0.4;
const RAMP_ORDER = ['warmup', 'core', 'fix', 'challenge', 'build'];

const files = readdirSync(FOLDER).filter((name) => name.endsWith('.yaml'));
const content = Object.fromEntries(files.map((name) => [name.slice(0, -5), load(readFileSync(new URL(name, FOLDER), 'utf8'))]));
const lessons = Object.assign({}, ...Object.values(content));
const ramps = Object.fromEntries(Object.entries(lessons).map(([id, practice]) => (
  [id, createCodingRamp(id, getLessonCodeLabExercises(id), practice)]
)));

const passes = (code, testCode) => {
  try {
    return new Function(`${code}\n${testCode}`)().every(({ passed }) => passed);
  } catch {
    return false;
  }
};

test('the index lists exactly the lessons in each file and covers the catalogue', () => {
  assert.deepEqual(Object.keys(PRACTICE_FILES).sort(), Object.keys(content).sort());
  for (const [name, { lessons: ids }] of Object.entries(PRACTICE_FILES)) assert.deepEqual(ids, Object.keys(content[name]), name);
  assert.deepEqual(Object.keys(lessons).sort(), allAnimations.map(({ id }) => id).sort());
});

test('every path has five steps with checkable answers and a reason for each mistake', () => {
  for (const [id, { path }] of Object.entries(lessons)) {
    assert.equal(path.length, PATH_LENGTH, id);
    for (const [stage, question] of path.entries()) {
      const label = `${id} step ${stage + 1}`;
      const turns = isNumeric(question) ? numberSets(question).length : 1;
      if (isNumeric(question)) assert.ok(turns >= MIN_NUMBER_SETS, `${label} needs more number sets`);
      for (let turn = 0; turn < turns; turn += 1) {
        const shown = presentQuestion(question, turn);
        assert.doesNotMatch(JSON.stringify(shown), /\{=|\{\w+\}/, label);
        if (shown.kind === 'number') {
          assert.ok(Number.isFinite(shown.answer), label);
          assert.ok(checkNumber(shown, shown.shownAnswer).correct, `${label} rejects its own answer`);
          for (const trap of shown.traps) assert.ok(trap.reason, `${label} has a trap without a reason`);
        } else {
          assert.equal(shown.choices.filter(({ correct }) => correct).length, 1, label);
          assert.ok(shown.choices.every(({ correct, reason }) => correct || reason), label);
          assert.ok(shown.why, label);
        }
      }
    }
  }
});

test('the length of an option does not give the answer away', () => {
  const choices = Object.values(lessons).flatMap(({ path }) => path).filter((question) => !isNumeric(question));
  const lengths = choices.map(({ pick, not }) => [String(pick).length, not.map(([option]) => String(option).length)]);
  const longest = lengths.filter(([right, wrong]) => right > Math.max(...wrong)).length;
  const shortest = lengths.filter(([right, wrong]) => right < Math.min(...wrong)).length;
  assert.ok(longest / choices.length <= MAX_LENGTH_CLUE, `longest in ${longest} of ${choices.length}`);
  assert.ok(shortest / choices.length <= MAX_LENGTH_CLUE, `shortest in ${shortest} of ${choices.length}`);
});

test('formulas follow the usual order of operations and reject unknown names', () => {
  assert.equal(evaluateFormula('2 + 3 * 2 ^ 2', {}), 14);
  assert.equal(evaluateFormula('max(a, b) / (a - b)', { a: 6, b: 2 }), 1.5);
  assert.throws(() => evaluateFormula('constructor', {}));
});

test('coding ramps go from warm-up to a build task', () => {
  for (const [id, ramp] of Object.entries(ramps)) {
    const order = ramp.map(({ difficulty }) => RAMP_ORDER.indexOf(difficulty));
    assert.deepEqual(order, [...order].sort((a, b) => a - b), id);
    assert.equal(ramp.at(-1).id, `${id}--build`);
    assert.ok(lessons[id].build.more.length > 0, `${id} needs another build case`);
    assert.equal(new Set(ramp.map((exercise) => exercise.id)).size, ramp.length, id);
  }
});

test('every exercise needs work and accepts its solution', () => {
  for (const exercise of Object.values(ramps).flat()) {
    assert.ok(passes(exercise.solution, exercise.testCode), `${exercise.id} solution fails`);
    assert.ok(!passes(exercise.starterCode, exercise.testCode), `${exercise.id} passes untouched`);
    if (exercise.blankCode) assert.ok(!passes(exercise.blankCode, exercise.testCode), `${exercise.id} passes when empty`);
  }
});

// A triple-wrapped `more` entry passes one array argument instead of the
// parameters, so the reference returns NaN and any NaN answer "passes"
// (Object.is(NaN, NaN)). Pin the authored shape and forbid NaN expectations.
const containsNaN = (value) => (typeof value === 'number'
  ? Number.isNaN(value)
  : Array.isArray(value)
    ? value.some(containsNaN)
    : Boolean(value) && typeof value === 'object' && Object.values(value).some(containsNaN));

test('extra cases pass one argument per parameter and never expect NaN', () => {
  for (const [id, practice] of Object.entries(lessons)) {
    for (const task of [practice.build, ...practice.drills.steps]) {
      for (const input of task.more) {
        assert.equal(input.length, task.example[0].length, `${id} ${task.fn}: ${JSON.stringify(input)}`);
      }
    }
  }
  for (const exercise of Object.values(ramps).flat()) {
    for (const check of new Function(`${exercise.solution}\n${exercise.testCode}`)()) {
      assert.ok(!containsNaN(check.expected), `${exercise.id}: ${check.name} expects NaN, so a NaN answer would pass`);
    }
  }
});

const nearlyEqual = (actual, shown) => {
  if (typeof actual === 'number' && typeof shown === 'number') {
    return Object.is(actual, shown) || Math.abs(actual - shown) <= EXAMPLE_TOLERANCE * Math.max(1, Math.abs(shown));
  }
  if (actual === null || typeof actual !== 'object') return actual === shown;
  return shown !== null && Object.keys(actual).length === Object.keys(shown).length
    && Object.keys(actual).every((key) => nearlyEqual(actual[key], shown[key]));
};

test('examples show what the solution returns', () => {
  for (const exercise of Object.values(ramps).flat()) {
    for (const { call, result } of exercise.examples) {
      const [actual, shown] = new Function(`${exercise.solution}\nreturn [${call}, ${result}];`)();
      assert.ok(nearlyEqual(actual, shown), `${exercise.id}: ${call}`);
    }
  }
});

test('drills keep existing warm-ups and teach three steps with a real bug', () => {
  for (const [id, { drills }] of Object.entries(lessons)) {
    const raw = getLessonCodeLabExercises(id).map((exercise) => exercise.id.split('--').at(-1));
    for (const name of Object.keys(drills.warmups ?? {})) assert.ok(raw.includes(name), `${id}: ${name}`);
    const [piece, bug, step] = drills.steps;
    assert.equal(drills.steps.length, 3, id);
    assert.ok(bug.broken && !piece.broken && !step.broken, id);
    for (const task of drills.steps) assert.ok(task.learned && task.hint, `${id}: ${task.title}`);
  }
});

test('every exercise has a hint, an example, and at least two checks', () => {
  for (const exercise of Object.values(ramps).flat()) {
    assert.ok(exercise.hints.length > 0, `${exercise.id} has no hint`);
    assert.ok(exercise.examples.length > 0, `${exercise.id} has no example`);
    assert.ok(new Function(`${exercise.solution}\n${exercise.testCode}`)().length > 1, `${exercise.id} has a single check`);
  }
});

test('tasks and first hints do not contain the missing code', () => {
  const compact = (text) => text.replace(/[\s;`]/g, '');
  for (const exercise of Object.values(ramps).flat()) {
    const given = compact(exercise.starterCode);
    const answers = exercise.solution.split('\n')
      .map((line) => compact(line.replace(/^\s*(return|(const|let) \w+ =|\w+ \+?= )/, '')))
      .filter((line) => line.length >= MIN_REVEALING_LENGTH && /[*/+<>=([-]/.test(line) && !given.includes(line));
    const shown = compact(`${exercise.objective} ${exercise.hints[0]} ${exercise.starterCode.match(/\/\/.*/g)?.join(' ') ?? ''}`);
    for (const answer of answers) assert.ok(!shown.includes(answer), `${exercise.id} shows ${answer}`);
  }
});

test('extra cases belong to warm-ups in use', () => {
  const ids = new Set(Object.values(ramps).flat().map(({ id }) => id));
  for (const id of Object.keys(EXTRA_CASES)) assert.ok(ids.has(id), id);
});

test('only unaided right answers solve a step, and later tries keep it solved', () => {
  let progress = recordPathAnswer({}, 0, { correct: true, helped: true });
  assert.equal(summarizePath(progress).solvedCount, 0);
  progress = recordPathAnswer(progress, 0, { correct: true, helped: false });
  progress = recordPathAnswer(progress, 0, { correct: false, helped: false });
  assert.deepEqual([summarizePath(progress).solvedCount, summarizePath(progress).firstTryCount, summarizePath(progress).nextStage], [1, 0, 1]);
});

test('a finished path completes a lesson', () => {
  const finished = Array.from({ length: PATH_LENGTH }).reduce((state, _, stage) => recordPathAnswer(state, stage, { correct: true, helped: false }), {});
  assert.equal(isAssessmentComplete(getLessonAssessment('softmax'), {}), false);
  assert.equal(isAssessmentComplete(getLessonAssessment('softmax'), finished), true);
});

test('every lesson has short recall cards with different questions', () => {
  for (const [id, { recall }] of Object.entries(lessons)) {
    assert.ok(recall.length >= MIN_RECALL_CARDS, id);
    assert.equal(new Set(recall.map(cardId)).size, recall.length, id);
    for (const card of recall) {
      assert.equal(card.length, 2, `${id}: ${card[0]}`);
      assert.ok(card.join(' ').split(' ').length <= MAX_RECALL_WORDS, `${id}: ${card[0]}`);
    }
  }
});

test('missed recall cards come back last', () => {
  const [first, second] = lessons.softmax.recall;
  assert.equal(nextRecallCard([first, second], { [cardId(first)]: 'missed' }), second);
  assert.equal(nextRecallCard([first, second], { [cardId(first)]: 'missed', [cardId(second)]: 'known' }), first);
  assert.equal(nextRecallCard([first], { [cardId(first)]: 'known' }), null);
});

test('drafts keep changed code only', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  saveDraft('softmax', 'a', 'mine', 'starter', storage);
  assert.deepEqual(readDrafts('softmax', storage), { a: 'mine' });
  saveDraft('softmax', 'a', 'starter', 'starter', storage);
  assert.deepEqual(readDrafts('softmax', storage), {});
});
