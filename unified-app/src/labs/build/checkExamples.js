const LITERAL_NAMES = new Set(['true', 'false', 'null', 'undefined', 'Infinity', 'NaN', 'Math', 'PI', 'E']);
const MAX_EXAMPLE_LENGTH = 90;
const CLOSERS = { '(': ')', '[': ']', '{': '}' };

// Splits "a, f(b, c), [d]" at its top-level commas and stops at the closing bracket.
function splitArguments(source) {
  const parts = [''];
  const open = [];
  let quote = null;
  for (let index = 0; index < source.length; index += 1) {
    const letter = source[index];
    if (quote) {
      if (letter === quote && source[index - 1] !== '\\') quote = null;
    } else if (/['"`]/.test(letter)) quote = letter;
    else if (CLOSERS[letter]) open.push(CLOSERS[letter]);
    else if (letter === open.at(-1)) open.pop();
    else if (letter === ')' && !open.length) return parts.map((part) => part.trim());
    else if (letter === ',' && !open.length) {
      parts.push('');
      continue;
    }
    parts[parts.length - 1] += letter;
  }
  return [];
}

const usesOnly = (expression, allowed) => {
  const names = expression.replace(/(['"`])(?:\\.|(?!\1).)*\1/g, '').replace(/[{,]\s*\w+\s*:/g, '').match(/[a-zA-Z_$][\w$]*/g) ?? [];
  return names.every((name) => LITERAL_NAMES.has(name) || allowed.has(name));
};

// Reads the first self-contained checks of an exercise, so learners see input and output before they start.
export function findExamples({ starterCode, testCode }, limit) {
  const functions = new Set([...starterCode.matchAll(/function\s+(\w+)/g)].map(([, name]) => name));
  return [...testCode.matchAll(/^check\(/gm)]
    .map((match) => splitArguments(testCode.slice(match.index + match[0].length)))
    .filter(([, call, expected]) => (
      call && expected && functions.has(call.match(/^\w+/)?.[0]) && /^\w+\(.*\)$/s.test(call)
      && call.length + expected.length <= MAX_EXAMPLE_LENGTH && usesOnly(call, functions) && usesOnly(expected, new Set())
    ))
    .slice(0, limit)
    .map(([, call, expected]) => ({ call: call.replace(/\s+/g, ' '), result: expected.replace(/\s+/g, ' ') }));
}
