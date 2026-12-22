const EXPECTED_TOLERANCE = 1e-3;
const REFERENCE_TOLERANCE = 1e-6;

const COMPARE = `
const same = (actual, expected, tolerance) => {
  if (typeof expected === 'number' && typeof actual === 'number') {
    return Object.is(actual, expected) || Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected));
  }
  if (Array.isArray(expected)) {
    return Array.isArray(actual) && actual.length === expected.length && expected.every((item, index) => same(actual[index], item, tolerance));
  }
  if (expected && typeof expected === 'object') {
    return Boolean(actual) && typeof actual === 'object' && Object.keys(actual).length === Object.keys(expected).length
      && Object.keys(expected).every((key) => same(actual[key], expected[key], tolerance));
  }
  return actual === expected;
};`;

// Builds test code that calls the learner's function on fresh copies of each input.
// Inputs without a written result are compared with the reference solution.
export function createCaseTests({ name, solution, cases, inputs = [], ownTests }) {
  return `${COMPARE}
const reference = (() => {
${solution}
return ${name};
})();
const check = (label, input, expected, tolerance) => {
  const actual = ${name}(...structuredClone(input));
  return { name: label, actual, expected, passed: same(actual, expected, tolerance) };
};
const own = ${ownTests ? `(() => {\n${ownTests}\n})()` : '[]'};
return [
  ...own,
  ...${JSON.stringify(cases)}.map(([input, expected], index) => check('example ' + (index + 1), input, expected, ${EXPECTED_TOLERANCE})),
  ...${JSON.stringify(inputs)}.map((input, index) => check('another case, ' + (index + 1), input, reference(...structuredClone(input)), ${REFERENCE_TOLERANCE})),
];`;
}

const showKey = (key) => (/^[a-zA-Z_$][\w$]*$/.test(key) ? key : JSON.stringify(key));

const show = (value) => {
  if (Array.isArray(value)) return `[${value.map(show).join(', ')}]`;
  if (value && typeof value === 'object') return `{ ${Object.entries(value).map(([key, item]) => `${showKey(key)}: ${show(item)}`).join(', ')} }`;
  return typeof value === 'string' ? JSON.stringify(value) : String(value);
};

export const showCase = (name, [input, expected]) => ({ call: `${name}(${input.map(show).join(', ')})`, result: show(expected) });
