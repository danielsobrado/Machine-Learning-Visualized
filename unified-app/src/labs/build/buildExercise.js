import { createCaseTests, showCase } from './caseTests.js';

export const BUILD_DIFFICULTY = 'build';

const functionSource = ({ given = '', fn, solution }) => (
  `${given}${given && '\n'}function ${fn} {\n${solution.trimEnd().replace(/^(?=.)/gm, '  ')}\n}`
);

export function createBuildExercise(lessonId, build) {
  const [name] = build.fn.split('(');
  const solution = functionSource(build);
  return {
    id: `${lessonId}--build`,
    title: build.title,
    objective: build.task,
    concept: null,
    difficulty: BUILD_DIFFICULTY,
    starterCode: `${build.given ? `${build.given}\n` : ''}function ${build.fn} {\n  // TODO: write it here.\n}`,
    testCode: createCaseTests({ name, solution, cases: [build.example], inputs: build.more }),
    hints: build.hints,
    solution,
    explanation: 'You built the whole thing without a template. Change an input and predict the result before you run it.',
    examples: [showCase(name, build.example)],
  };
}
