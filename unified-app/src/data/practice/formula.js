const FUNCTIONS = Object.freeze({
  abs: Math.abs, ceil: Math.ceil, exp: Math.exp, floor: Math.floor, ln: Math.log, log10: Math.log10, log2: Math.log2,
  max: Math.max, min: Math.min, round: Math.round, sqrt: Math.sqrt, tanh: Math.tanh, cos: Math.cos, sin: Math.sin,
});
const TOKEN = /\s*(\d+(?:\.\d+)?|[a-zA-Z_]\w*|[-+*/^(),])/y;

function tokenise(source) {
  const tokens = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < source.trimEnd().length) {
    const start = TOKEN.lastIndex;
    const match = TOKEN.exec(source);
    if (!match) throw new Error(`Unexpected text in formula "${source}" at ${start}`);
    tokens.push(match[1]);
  }
  return tokens;
}

// Evaluates arithmetic over named values: + - * / ^, parentheses and the functions above.
export function evaluateFormula(formula, values = {}) {
  const source = String(formula);
  const tokens = tokenise(source);
  let cursor = 0;
  const peek = () => tokens[cursor];
  const take = (expected) => {
    const token = tokens[cursor];
    if (token === undefined || (expected && token !== expected)) throw new Error(`Expected ${expected ?? 'a value'} in formula "${source}"`);
    cursor += 1;
    return token;
  };

  const atom = () => {
    const token = take();
    if (token === '(') {
      const inner = sum();
      take(')');
      return inner;
    }
    if (/^\d/.test(token)) return Number(token);
    if (peek() === '(' && Object.hasOwn(FUNCTIONS, token)) {
      take('(');
      const parameters = [sum()];
      while (peek() === ',') {
        take(',');
        parameters.push(sum());
      }
      take(')');
      return FUNCTIONS[token](...parameters);
    }
    if (!Object.hasOwn(values, token)) throw new Error(`Unknown name "${token}" in formula "${source}"`);
    return values[token];
  };
  const power = () => {
    const base = atom();
    if (peek() !== '^') return base;
    take('^');
    return base ** signed();
  };
  const signed = () => {
    if (peek() !== '-') return power();
    take('-');
    return -signed();
  };
  const product = () => {
    let result = signed();
    while (peek() === '*' || peek() === '/') {
      if (take() === '*') result *= signed();
      else result /= signed();
    }
    return result;
  };
  function sum() {
    let result = product();
    while (peek() === '+' || peek() === '-') {
      if (take() === '+') result += product();
      else result -= product();
    }
    return result;
  }

  const result = sum();
  if (cursor !== tokens.length) throw new Error(`Unexpected "${peek()}" in formula "${source}"`);
  return result;
}
