import { evaluateFormula } from '../../data/practice/formula.js';

const LITERAL_NAMES = new Set(['true', 'false', 'null', 'undefined', 'Infinity', 'NaN']);
const MAX_EXAMPLE_LENGTH = 130;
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
  const names = expression.replace(/(['"`])(?:\\.|(?!\1).)*\1/g, '').replace(/\bMath\.\w+|\.[a-zA-Z_]\w*/g, '').replace(/[{,]\s*\w+\s*:/g, '').match(/[a-zA-Z_$][\w$]*/g) ?? [];
  const parameters = new Set([...expression.matchAll(/\((\w+)\) =>/g)].map(([, name]) => name));
  return names.every((name) => LITERAL_NAMES.has(name) || allowed.has(name) || parameters.has(name));
};

// Replaces the named values of a test, such as "const out = step(2)", by what they stand for.
function createInliner(testCode, functions) {
  const values = new Map();
  const inline = (expression) => expression.replace(
    /(['"`])(?:\\.|(?!\1).)*\1|(?<![.\w$])[a-zA-Z_$][\w$]*(?!\s*:)/g,
    (token) => values.get(token) ?? token,
  );
  for (const [, name, expression] of testCode.matchAll(/^const (\w+) = ([^;]+);$/gm)) {
    const value = inline(expression);
    if (usesOnly(value, functions)) values.set(name, value);
  }
  return inline;
}

const RESULT_DIGITS = 4;

// Shows an expected value such as "-Math.log(0.5)" as the number it stands for.
function showResult(text) {
  if (!/Math\.|[\d)] [-+*/]/.test(text) || /['"[{]/.test(text)) return text;
  try {
    const formula = text.replaceAll('Math.log(', 'ln(').replaceAll('Math.', '').replaceAll('**', '^');
    return String(Number(evaluateFormula(formula, {}).toFixed(RESULT_DIGITS)));
  } catch {
    return text;
  }
}

const oneLine = (text) => text.replace(/\s+/g, ' ').replace(/([[(]) | (?=[\])])/g, '$1').replace(/,(?=[\])])/g, '');

// Reads the first self-contained checks of an exercise, so learners see input and output before they start.
export function findExamples({ starterCode, testCode }, limit) {
  // Some tests convert the result before they compare it, so their expected value is not the output.
  if (/actual\.map\(/.test(testCode)) return [];
  const functions = new Set([...starterCode.matchAll(/function\s+(\w+)/g)].map(([, name]) => name));
  const inline = createInliner(testCode, functions);
  return [...testCode.matchAll(/^check(?:Bool)?\(/gm)]
    .map((match) => splitArguments(testCode.slice(match.index + match[0].length)))
    .filter(([, call, expected]) => call && expected)
    .map(([, call, expected]) => ({ call: oneLine(inline(call)), result: showResult(oneLine(inline(expected))) }))
    .filter(({ call, result }) => (
      functions.has(call.match(/^\w+/)?.[0]) && /^\w+\(.*\)(\.\w+|\[\d+\])*$/.test(call)
      && call.length + result.length <= MAX_EXAMPLE_LENGTH && !call.includes('...') && usesOnly(call, functions) && usesOnly(result, new Set())
    ))
    .slice(0, limit);
}
