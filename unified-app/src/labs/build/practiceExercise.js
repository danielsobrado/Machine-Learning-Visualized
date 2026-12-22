import { createCaseTests, showCase } from './caseTests.js';

export const DIFFICULTY = Object.freeze({
  warmup: 'warmup', core: 'core', fix: 'fix', challenge: 'challenge', build: 'build',
});

const EMPTY_BODY = '// TODO: write it here.';
const BUILD_EXPLANATION = 'You built the whole thing without a template. Change an input and predict the result before you run it.';

const functionSource = ({ given = '', fn }, body) => (
  `${given}${given && '\n'}function ${fn} {\n${body.trimEnd().replace(/^(?=.)/gm, '  ')}\n}`
);

// Turns a written task into a code-lab exercise. A task with a broken version starts from that version.
function createPracticeExercise(id, difficulty, task) {
  const [name] = task.fn.split('(');
  const solution = functionSource(task, task.solution);
  return {
    id,
    title: task.title,
    objective: task.task,
    concept: null,
    difficulty,
    starterCode: functionSource(task, task.broken ?? EMPTY_BODY),
    testCode: createCaseTests({ name, solution, cases: [task.example], inputs: task.more }),
    hints: task.hints ?? [task.hint],
    solution,
    explanation: task.learned ?? BUILD_EXPLANATION,
    examples: [showCase(name, task.example)],
  };
}

export const createBuildExercise = (lessonId, build) => (
  createPracticeExercise(`${lessonId}--build`, DIFFICULTY.build, build)
);

// Every set of drills has a piece to write, a bug to find, and a step towards the build.
export const createDrills = (lessonId, [piece, bug, step]) => [
  createPracticeExercise(`${lessonId}--piece`, DIFFICULTY.core, piece),
  createPracticeExercise(`${lessonId}--bug`, DIFFICULTY.fix, bug),
  createPracticeExercise(`${lessonId}--step`, DIFFICULTY.challenge, step),
];
