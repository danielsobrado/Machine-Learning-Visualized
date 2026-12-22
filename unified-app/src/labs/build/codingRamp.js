import { createBlankStarter } from './blankStarter.js';
import { createCaseTests, showCase } from './caseTests.js';
import { findExamples } from './checkExamples.js';
import { EXTRA_CASES } from './extraCases.js';
import { DIFFICULTY, createBuildExercise, createDrills } from './practiceExercise.js';

const STAGES = Object.freeze([
  { difficulty: DIFFICULTY.warmup, name: 'Warm up' },
  { difficulty: DIFFICULTY.core, name: 'Write a piece' },
  { difficulty: DIFFICULTY.fix, name: 'Find the bug' },
  { difficulty: DIFFICULTY.challenge, name: 'Go further' },
  { difficulty: DIFFICULTY.build, name: 'Build it yourself' },
]);
const EXAMPLE_COUNT = 2;
const MAX_CASE_LENGTH = 160;
const TODO_COMMENT = '// TODO: write this step.';

const openFunctionName = ({ starterCode }) => (
  [...starterCode.slice(0, starterCode.indexOf('TODO')).matchAll(/^function (\w+)/gm)].at(-1)?.[1]
);

// The lines of the solution that the starter does not have.
function missingCode({ starterCode, solution }) {
  const given = new Set(starterCode.split('\n').map((line) => line.trim()));
  const missing = solution.split('\n').map((line) => line.trim())
    .filter((line) => line && !line.startsWith('//') && !given.has(line)).join('\n');
  const openBlocks = missing.split('{').length - missing.split('}').length;
  return missing + '\n}'.repeat(Math.max(0, openBlocks));
}

// A warm-up fills one gap in code that is otherwise complete. Extra cases catch wrong formulas that fit one check.
function createWarmup(exercise, { task, hint }) {
  const cases = EXTRA_CASES[exercise.id] ?? [];
  const name = openFunctionName(exercise);
  const shownCases = cases.map((item) => showCase(name, item))
    .filter(({ call, result }) => call.length + result.length <= MAX_CASE_LENGTH);
  const starterCode = exercise.starterCode.replace(/\/\/\s*TODO.*/g, TODO_COMMENT);
  return {
    ...exercise,
    objective: task,
    concept: null,
    hints: [hint, missingCode(exercise)],
    starterCode,
    difficulty: DIFFICULTY.warmup,
    testCode: cases.length
      ? createCaseTests({ name, solution: exercise.solution, cases, ownTests: exercise.testCode })
      : exercise.testCode,
    examples: [...findExamples(exercise, EXAMPLE_COUNT), ...shownCases].slice(0, EXAMPLE_COUNT),
    blankCode: createBlankStarter(starterCode),
  };
}

const isNamed = (id, name) => id === name || id.endsWith(`--${name}`);

// Orders a lesson from filling one gap to writing a whole algorithm.
export function createCodingRamp(lessonId, exercises, { drills, build }) {
  const warmups = Object.entries(drills.warmups ?? {}).map(([name, text]) => (
    createWarmup(exercises.find(({ id }) => isNamed(id, name)), text)
  ));
  const all = [...warmups, ...createDrills(lessonId, drills.steps), createBuildExercise(lessonId, build)];
  return STAGES.flatMap(({ difficulty, name }) => (
    all.filter((exercise) => exercise.difficulty === difficulty).map((exercise) => ({ ...exercise, group: name }))
  ));
}
