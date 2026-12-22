import { createBlankStarter } from './blankStarter.js';
import { createBuildExercise, BUILD_DIFFICULTY } from './buildExercise.js';
import { createCaseTests, showCase } from './caseTests.js';
import { findExamples } from './checkExamples.js';
import { EXTRA_CASES, SKIPPED_EXERCISES, WHOLE_FUNCTION_TASKS } from './exerciseRepairs.js';

const STAGES = Object.freeze([
  { difficulty: 'warmup', name: 'Warm up' },
  { difficulty: 'core', name: 'Core steps' },
  { difficulty: 'challenge', name: 'Challenge' },
  { difficulty: BUILD_DIFFICULTY, name: 'Build it yourself' },
]);
const EXAMPLE_COUNT = 2;
const MIN_REVEALING_LENGTH = 5;

const openFunctionName = ({ starterCode }) => (
  [...starterCode.slice(0, starterCode.indexOf('TODO')).matchAll(/^function (\w+)/gm)].at(-1)?.[1]
);

const compact = (text) => text.replace(/\/\/|[\s;`.]/g, '').toLowerCase();

function solutionExpressions({ starterCode, solution }) {
  const given = new Set(starterCode.split('\n').map(compact));
  return solution.split('\n')
    .filter((line) => !given.has(compact(line)))
    .map((line) => compact(line.replace(/^\s*(return|const \w+ =|let \w+ =|[\w[\].]+ [+\-*]?=|\w+\.push\()/, '').replace(/\);?$/, '')))
    .filter((line) => line.length > MIN_REVEALING_LENGTH);
}

// Beyond the warm-up, instructions that spell out the missing code become the first hint.
function hideAnswer(exercise) {
  if (exercise.difficulty === 'warmup') return exercise;
  const answers = solutionExpressions(exercise);
  const reveals = (text) => answers.some((answer) => compact(text).includes(answer));
  const lines = exercise.starterCode.split('\n');
  const open = lines.map((line) => (/^\s*\/\//.test(line) && reveals(line) ? line.replace(/\/\/.*/, '// TODO: write this step.') : line));
  if (!reveals(exercise.objective)) return { ...exercise, starterCode: open.join('\n') };
  return {
    ...exercise,
    starterCode: open.join('\n'),
    objective: `Complete ${openFunctionName(exercise) ?? 'the function'} so that it does what the idea below describes.`,
    hints: [exercise.objective, ...exercise.hints.filter((hint) => hint !== exercise.objective)],
  };
}

function withCases(exercise, cases) {
  const name = openFunctionName(exercise);
  return {
    ...exercise,
    testCode: createCaseTests({ name, solution: exercise.solution, cases, ownTests: exercise.testCode }),
    examples: cases.slice(0, EXAMPLE_COUNT).map((item) => showCase(name, item)),
  };
}

function prepareExercise(exercise) {
  const whole = WHOLE_FUNCTION_TASKS[exercise.id];
  if (whole) {
    return {
      ...withCases(exercise, whole.cases),
      objective: whole.task,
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
