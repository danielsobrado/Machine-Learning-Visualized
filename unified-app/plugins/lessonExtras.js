const INDEX_ID = 'virtual:lesson-extras';
const LESSON_PREFIX = `${INDEX_ID}/`;
const ASSESSMENTS_URL = new URL('../src/data/lessonAssessments.js', import.meta.url).href;

// The question bank is large, and a page shows only its situations and experiments.
// Ids of the core questions stay, because older progress refers to them.
function pickShownParts({ completionPolicy, quiz, scenarioQuestions, labs }) {
  const core = quiz.filter(({ countsForCompletion }) => countsForCompletion !== false).slice(0, completionPolicy.masteryRequired);
  return { completionPolicy, quiz: core.map(({ id }) => ({ id })), scenarioQuestions, labs };
}

// Provides one small module per lesson, plus an index of loaders.
export function lessonExtras() {
  let assessments;
  const readAssessments = () => {
    assessments ??= import(/* @vite-ignore */ ASSESSMENTS_URL).then((module) => module.lessonAssessments);
    return assessments;
  };

  return {
    name: 'lesson-extras',
    resolveId: (id) => (id === INDEX_ID || id.startsWith(LESSON_PREFIX) ? `\0${id}` : null),
    async load(id) {
      if (id === `\0${INDEX_ID}`) {
        const loaders = Object.keys(await readAssessments())
          .map((lessonId) => `${JSON.stringify(lessonId)}: () => import(${JSON.stringify(LESSON_PREFIX + lessonId)})`);
        return `export default {\n${loaders.join(',\n')}\n};`;
      }
      if (id.startsWith(`\0${LESSON_PREFIX}`)) {
        const lessonId = id.slice(LESSON_PREFIX.length + 1);
        return `export default ${JSON.stringify(pickShownParts((await readAssessments())[lessonId]))};`;
      }
      return null;
    },
  };
}
