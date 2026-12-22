const BLANK_LINE = '  // TODO: write it from scratch.';

function bodyRange(code, start) {
  let round = 0;
  let index = start;
  for (; index < code.length; index += 1) {
    if (code[index] === '(') round += 1;
    else if (code[index] === ')') round -= 1;
    else if (code[index] === '{' && round === 0) break;
  }
  const open = index;
  for (let depth = 0; index < code.length; index += 1) {
    if (code[index] === '{') depth += 1;
    else if (code[index] === '}' && (depth -= 1) === 0) return [open, index];
  }
  return null;
}

// Keeps helpers and empties the function that contains the TODO. Returns null if there is no such function.
export function createBlankStarter(starterCode) {
  const todo = starterCode.indexOf('TODO');
  const owner = [...starterCode.matchAll(/^(?:async )?function\*? \w+/gm)]
    .map(({ index }) => bodyRange(starterCode, index))
    .find((range) => range && range[0] < todo && todo < range[1]);
  if (!owner) return null;
  return `${starterCode.slice(0, owner[0] + 1)}\n${BLANK_LINE}\n${starterCode.slice(owner[1])}`;
}
