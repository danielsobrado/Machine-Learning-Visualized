const EXPECTED_TOLERANCE = 1e-3;
const REFERENCE_TOLERANCE = 1e-6;
const MAX_LABEL_LENGTH = 120;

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

const showKey = (key) => (/^[a-zA-Z_$][\w$]*$/.test(key) ? key : JSON.stringify(key));

const show = (value) => {
  if (Array.isArray(value)) return `[${value.map(show).join(', ')}]`;
  if (value && typeof value === 'object') return `{ ${Object.entries(value).map(([key, item]) => `${showKey(key)}: ${show(item)}`).join(', ')} }`;
  return typeof value === 'string' ? JSON.stringify(value) : String(value);
};

const showCall = (name, input) => `${name}(${input.map(show).join(', ')})`;

const labelOf = (name, input) => {
  const call = showCall(name, input);
  return call.length > MAX_LABEL_LENGTH ? `${call.slice(0, MAX_LABEL_LENGTH)}…` : call;
};

export const showCase = (name, [input, expected]) => ({ call: showCall(name, input), result: show(expected) });

// Builds test code that calls the learner's function on fresh copies of each input.
// Inputs without a written result are compared with the reference solution.
export function createCaseTests({ name, solution, cases, inputs = [], ownTests }) {
  const labels = (inputList) => JSON.stringify(inputList.map((input) => labelOf(name, input)));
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
  ...${JSON.stringify(cases)}.map(([input, expected], index) => check(${labels(cases.map(([input]) => input))}[index], input, expected, ${EXPECTED_TOLERANCE})),
  ...${JSON.stringify(inputs)}.map((input, index) => check(${labels(inputs)}[index], input, reference(...structuredClone(input)), ${REFERENCE_TOLERANCE})),
];`;
}
