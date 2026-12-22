import { evaluateFormula } from './formula.js';

export const PATH_STAGES = Object.freeze(['Get the idea', 'Work one out', 'Change something', 'Find the mistake', 'Decide']);
export const PATH_LENGTH = PATH_STAGES.length;
export const DEFAULT_DIGITS = 2;
const SHOWN_DIGITS = 4;
const ROUNDING_SLACK = 1e-9;

export const pathQuestionId = (stage) => `path-${stage + 1}`;
export const isNumeric = (question) => question.answer !== undefined;

export function showNumber(value, digits = SHOWN_DIGITS) {
  const rounded = Number(value.toFixed(digits));
  return Object.is(rounded, -0) ? '0' : String(rounded).replace('-', '−');
}

// Replaces {name} with a value and {= formula} with its result.
export function fillText(text, values) {
  return String(text).replace(/\{=?([^{}]+)\}/g, (_, body) => (
    showNumber(evaluateFormula(body, values))
  ));
}

export function parseNumber(text) {
  const cleaned = String(text).trim().replace(/[−–]/g, '-').replace(/\s|%$/g, '').replace(/^(-?\d+),(\d{1,2})$/, '$1.$2').replace(/,/g, '');
  return /^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(cleaned) ? Number(cleaned) : null;
}

const closeEnough = (value, target, digits) => (
  Math.abs(value - target) <= 0.5 * 10 ** -digits * (Number.isInteger(target) ? 0.02 : 1) + ROUNDING_SLACK
);

function everyCombination(lists) {
  return Object.entries(lists ?? {}).reduce(
    (partial, [name, options]) => partial.flatMap((values) => [options].flat().map((option) => ({ ...values, [name]: option }))),
    [{}],
  );
}

// Number sets where every typical mistake gives a visibly different result from the right answer.
export function numberSets(question) {
  const digits = question.digits ?? DEFAULT_DIGITS;
  return everyCombination(question.with).filter((values) => {
    const answer = evaluateFormula(question.answer, values);
    return Number.isFinite(answer) && Object.keys(question.traps ?? {}).every((formula) => (
      !closeEnough(evaluateFormula(formula, values), answer, digits)
    ));
  });
}

function orderChoices(text, count, turn) {
  const seed = [...text].reduce((hash, letter) => (hash * 31 + letter.charCodeAt(0)) >>> 0, 7);
  const start = (seed + turn) % count;
  const direction = (seed >>> 3) % 2 ? 1 : count - 1;
  return Array.from({ length: count }, (_, index) => (start + index * direction) % count);
}

// Turns an authored question into what the learner sees. A higher turn gives new numbers or a new order.
export function presentQuestion(question, turn = 0) {
  if (!isNumeric(question)) {
    const options = [{ text: question.pick, correct: true }, ...question.not.map(([text, reason]) => ({ text, reason, correct: false }))];
    return { kind: 'choice', ask: question.ask, choices: orderChoices(question.ask, options.length, turn).map((index) => options[index]), why: question.why };
  }
  const sets = numberSets(question);
  const values = sets[(turn * 7) % sets.length];
  const digits = question.digits ?? DEFAULT_DIGITS;
  const answer = evaluateFormula(question.answer, values);
  return {
    kind: 'number',
    ask: fillText(question.ask, values),
    unit: question.unit ?? '',
    digits,
    answer,
    shownAnswer: showNumber(answer, digits),
    needsRounding: !Number.isInteger(Number(answer.toFixed(9))),
    steps: question.steps.map((step) => fillText(step, values)),
    traps: Object.entries(question.traps ?? {}).map(([formula, reason]) => ({ value: evaluateFormula(formula, values), reason: fillText(reason, values) })),
  };
}

export function checkNumber(presented, text) {
  const value = parseNumber(text);
  if (value === null) return { valid: false };
  if (closeEnough(value, presented.answer, presented.digits)) return { valid: true, correct: true };
  const trap = presented.traps.find((item) => closeEnough(value, item.value, presented.digits));
  if (trap) return { valid: true, correct: false, reason: trap.reason };
  if (presented.answer !== 0 && closeEnough(-value, presented.answer, presented.digits)) {
    return { valid: true, correct: false, reason: 'The size is right but the sign is flipped.' };
  }
  return { valid: true, correct: false, reason: value > presented.answer ? 'That is too high.' : 'That is too low.' };
}
