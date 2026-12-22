import { createBlankStarter } from './blankStarter.js';
import { createBuildExercise, BUILD_DIFFICULTY } from './buildExercise.js';
import { createCaseTests, showCase } from './caseTests.js';
import { findExamples } from './checkExamples.js';
import { EXTRA_CASES, SKIPPED_EXERCISES, WHOLE_FUNCTION_TASKS } from './exerciseRepairs.js';
import { EXERCISE_TASKS } from './exerciseTasks.js';

const STAGES = Object.freeze([
  { difficulty: 'warmup', name: 'Warm up' },
  { difficulty: 'core', name: 'Core steps' },
  { difficulty: 'challenge', name: 'Challenge' },
  { difficulty: BUILD_DIFFICULTY, name: 'Build it yourself' },
]);
const EXAMPLE_COUNT = 2;
const MIN_REVEALING_LENGTH = 5;
const MAX_HINT_LINES = 2;
const KEYWORDS = new Set(['return', 'const', 'let', 'if', 'else', 'for', 'of', 'in', 'new', 'null', 'true', 'false', 'continue', 'break', 'while', 'function']);
const MAX_CASE_LENGTH = 160;
const WHOLE_FUNCTION_HINT = 'Look back at the earlier exercises. Each of them is one step of this function.';

const openFunctionName = ({ starterCode }) => (
  [...starterCode.slice(0, starterCode.indexOf('TODO')).matchAll(/^function (\w+)/gm)].at(-1)?.[1]
);

const compact = (text) => text.replace(/\/\/|[\s;`.]/g, '').toLowerCase();

function missingLines({ starterCode, solution }) {
  const given = new Set(starterCode.split('\n').map(compact));
  return solution.split('\n').filter((line) => compact(line).length > 1 && !given.has(compact(line)));
}

function solutionExpressions(exercise) {
  return missingLines(exercise)
    .map((line) => compact(line.replace(/^\s*(return|const \w+ =|let \w+ =|[\w[\].]+ [+\-*]?=|\w+\.push\()/, '').replace(/\);?$/, '')))
    .filter((line) => line.length > MIN_REVEALING_LENGTH);
}

// Names the building blocks of the missing code without showing how they fit together.
function describeParts(missing) {
  const names = missing.join(' ')
    .replace(/^\s*(const|let)\s+\w+\s*=/, '')
    .replace(/(['"`]).*?\1/g, '')
    .match(/(?<![.\w$])[a-zA-Z_$][\w$]*(\.\w+)*/g) ?? [];
  const parts = [...new Set(names)].filter((name) => !KEYWORDS.has(name));
  if (!parts.length) return [];
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : `only ${parts[0]}`;
  return [`The missing step uses ${list}.`];
}

// Hints go from ideas to code, and end with the missing code itself.
function gradeHints(exercise, hints) {
  const answers = solutionExpressions(exercise);
  const shown = (hint) => answers.filter((answer) => compact(hint).includes(answer)).join();
  const ideas = hints.filter((hint) => !shown(hint));
  const code = hints.filter((hint, index) => shown(hint) && hints.findIndex((other) => shown(other) === shown(hint)) === index);
  const missing = missingLines(exercise);
  if (!ideas.length) ideas.push(...describeParts(missing));
  if (code.length || !missing.length || missing.length > MAX_HINT_LINES) return [...ideas, ...code];
  return [...ideas, missing.map((line) => line.trim()).join(' ')];
}

// Beyond the warm-up, instructions that spell out the missing code become hints.
function hideAnswer(exercise) {
  if (exercise.difficulty === 'warmup') return exercise;
  const answers = solutionExpressions(exercise);
  const reveals = (text) => answers.some((answer) => compact(text).includes(answer));
  const starterCode = exercise.starterCode.split('\n')
    .map((line) => (/^\s*\/\//.test(line) && reveals(line) ? line.replace(/\/\/.*/, '// TODO: write this step.') : line))
    .join('\n');
  const task = EXERCISE_TASKS[exercise.id.split('--')[1]];
  if (!task) return { ...exercise, starterCode, hints: gradeHints(exercise, exercise.hints) };
  return {
    ...exercise,
    starterCode,
    objective: task,
    hints: gradeHints(exercise, [...new Set([...exercise.hints, exercise.objective])]),
  };
}

function withCases(exercise, cases) {
  const name = openFunctionName(exercise);
  return {
    ...exercise,
    testCode: createCaseTests({ name, solution: exercise.solution, cases, ownTests: exercise.testCode }),
    examples: [
      ...findExamples(exercise, EXAMPLE_COUNT),
      ...cases.map((item) => showCase(name, item)).filter(({ call, result }) => call.length + result.length <= MAX_CASE_LENGTH),
    ].filter(({ call }, index, all) => all.findIndex((other) => other.call === call) === index).slice(0, EXAMPLE_COUNT),
  };
}

function prepareExercise(exercise) {
  const whole = WHOLE_FUNCTION_TASKS[exercise.id];
  if (whole) {
    return {
      ...withCases(exercise, whole.cases),
      objective: whole.task,
      hints: [WHOLE_FUNCTION_HINT],
      difficulty: 'challenge',
      starterCode: createBlankStarter(exercise.starterCode),
    };
  }
  const task = hideAnswer(exercise);
  const extra = EXTRA_CASES[exercise.id];
  return {
    ...(extra ? withCases(task, extra) : { ...task, examples: findExamples(task, EXAMPLE_COUNT) }),
    blankCode: createBlankStarter(task.starterCode),
  };
}

// Orders a lesson's exercises from easy to hard and ends with a task that starts from an empty function.
export function createCodingRamp(lessonId, exercises, build) {
  const all = [
    ...exercises.filter(({ id }) => !SKIPPED_EXERCISES.has(id)).map(prepareExercise),
    ...(build ? [createBuildExercise(lessonId, build)] : []),
  ];
  return STAGES.flatMap(({ difficulty, name }) => (
    all.filter((exercise) => exercise.difficulty === difficulty).map((exercise) => ({ ...exercise, group: name }))
  ));
}
