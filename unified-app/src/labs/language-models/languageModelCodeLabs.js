export const LANGUAGE_MODEL_CODE_LABS = [
  {
    id: 'lm-vocab-size',
    stepLabel: '48.1',
    group: 'Mini vocabulary and logits',
    title: 'Vocabulary size',
    concept: 'A language model predicts one score per vocabulary token.',
    objective: 'Return the number of tokens in the vocabulary.',
    difficulty: 'warmup',
    starterCode: `function vocabSize(vocab) {
  // TODO: return the number of tokens.
  return 0;
}`,
    testCode: `const results = [];

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}

check('three-token vocab', vocabSize(['cat', 'dog', 'fish']), 3);
check('one-token vocab', vocabSize(['<eos>']), 1);
check('five-token vocab', vocabSize(['a', 'b', 'c', 'd', 'e']), 5);

return results;`,
    hints: [
      'The vocabulary is an array.',
      'Array length gives the number of tokens.',
      'return vocab.length;',
    ],
    solution: `function vocabSize(vocab) {
  return vocab.length;
}`,
    explanation: 'A model with vocabulary size V produces V logits at each prediction position.',
  },

  {
    id: 'lm-argmax-logit',
    stepLabel: '48.2',
    group: 'Mini vocabulary and logits',
    title: 'Argmax logit',
    concept: 'Greedy decoding chooses the token with the largest logit.',
    objective: 'Return the index of the largest logit.',
    difficulty: 'core',
    starterCode: `function argmax(logits) {
  let bestIndex = 0;
  let bestValue = logits[0];

  for (let i = 1; i < logits.length; i++) {
    // TODO: update bestIndex and bestValue when logits[i] is larger.
  }

  return bestIndex;
}`,
    testCode: `const results = [];

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}

check('largest at index 0', argmax([5, 1, 2]), 0);
check('largest at index 1', argmax([1, 5, 2]), 1);
check('largest at index 2', argmax([-3, -2, -1]), 2);

return results;`,
    hints: [
      'Compare logits[i] with bestValue.',
      'If logits[i] is larger, update both bestValue and bestIndex.',
      `if (logits[i] > bestValue) {
  bestValue = logits[i];
  bestIndex = i;
}`,
    ],
    solution: `function argmax(logits) {
  let bestIndex = 0;
  let bestValue = logits[0];

  for (let i = 1; i < logits.length; i++) {
    if (logits[i] > bestValue) {
      bestValue = logits[i];
      bestIndex = i;
    }
  }

  return bestIndex;
}`,
    explanation: 'Argmax decoding is deterministic: it always picks the highest-scoring token.',
  },

  {
    id: 'lm-decode-argmax-token',
    stepLabel: '48.3',
    group: 'Mini vocabulary and logits',
    title: 'Decode predicted token',
    concept: 'A predicted token ID becomes text by indexing into the vocabulary.',
    objective: 'Return vocab[argmax(logits)].',
    difficulty: 'core',
    starterCode: `function argmax(logits) {
  let bestIndex = 0;
  let bestValue = logits[0];

  for (let i = 1; i < logits.length; i++) {
    if (logits[i] > bestValue) {
      bestValue = logits[i];
      bestIndex = i;
    }
  }

  return bestIndex;
}

function greedyToken(vocab, logits) {
  // TODO: return the vocabulary token with the largest logit.
  return '';
}`,
    testCode: `const results = [];

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}

const vocab = ['cat', 'dog', 'fish'];

check('predict cat', greedyToken(vocab, [5, 1, 2]), 'cat');
check('predict dog', greedyToken(vocab, [1, 5, 2]), 'dog');
check('predict fish', greedyToken(vocab, [-3, -2, -1]), 'fish');

return results;`,
    hints: [
      'First get the best token index.',
      'Then use that index to read from vocab.',
      'return vocab[argmax(logits)];',
    ],
    solution: `function argmax(logits) {
  let bestIndex = 0;
  let bestValue = logits[0];

  for (let i = 1; i < logits.length; i++) {
    if (logits[i] > bestValue) {
      bestValue = logits[i];
      bestIndex = i;
    }
  }

  return bestIndex;
}

function greedyToken(vocab, logits) {
  return vocab[argmax(logits)];
}`,
    explanation: 'The model predicts token IDs. The tokenizer vocabulary maps those IDs back to text pieces.',
  },

  {
    id: 'lm-logits-to-probabilities',
    stepLabel: '48.4',
    group: 'Mini vocabulary and logits',
    title: 'Logits to probabilities',
    concept: 'Softmax converts arbitrary logits into probabilities that sum to 1.',
    objective: 'Return stable softmax probabilities.',
    difficulty: 'challenge',
    starterCode: `function softmax(logits) {
  const maxLogit = Math.max(...logits);
  let denominator = 0;

  for (let i = 0; i < logits.length; i++) {
    denominator += Math.exp(logits[i] - maxLogit);
  }

  const probabilities = [];

  for (let i = 0; i < logits.length; i++) {
    // TODO: push normalized probability for logits[i].
    probabilities.push(0);
  }

  return probabilities;
}`,
    testCode: `const results = [];

function approxArray(a, b, tolerance = 1e-9) {
  return a.length === b.length && a.every((value, index) => Math.abs(value - b[index]) <= tolerance);
}

function check(name, actual, expected) {
  results.push({
    name,
    actual: JSON.stringify(actual),
    expected: JSON.stringify(expected),
    passed: approxArray(actual, expected),
  });
}

check('equal logits', softmax([0, 0]), [0.5, 0.5]);
check('log ratio', softmax([0, Math.log(3)]), [0.25, 0.75]);
check('large equal logits', softmax([1000, 1000]), [0.5, 0.5]);

return results;`,
    hints: [
      'Use the same shifted exponentials as the denominator.',
      'Probability = exp(logit - maxLogit) / denominator.',
      'probabilities.push(Math.exp(logits[i] - maxLogit) / denominator);',
    ],
    solution: `function softmax(logits) {
  const maxLogit = Math.max(...logits);
  let denominator = 0;

  for (let i = 0; i < logits.length; i++) {
    denominator += Math.exp(logits[i] - maxLogit);
  }

  const probabilities = [];

  for (let i = 0; i < logits.length; i++) {
    probabilities.push(Math.exp(logits[i] - maxLogit) / denominator);
  }

  return probabilities;
}`,
    explanation: 'Logits are raw scores. Softmax turns them into a probability distribution over tokens.',
  },

  {
    id: 'sequence-target-probability',
    stepLabel: '49.1',
    group: 'Cross-entropy over sequence positions',
    title: 'Target token probability',
    concept: 'At one position, the loss uses the probability assigned to the true next token.',
    objective: 'Return probabilities[targetTokenId].',
    difficulty: 'warmup',
    starterCode: `function targetProbability(probabilities, targetTokenId) {
  // TODO: return probability of the target token.
  return 0;
}`,
    testCode: `const results = [];

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}

check('target 0', targetProbability([0.7, 0.2, 0.1], 0), 0.7);
check('target 1', targetProbability([0.7, 0.2, 0.1], 1), 0.2);
check('target 2', targetProbability([0.7, 0.2, 0.1], 2), 0.1);

return results;`,
    hints: [
      'targetTokenId is an array index.',
      'Read that probability from the probabilities array.',
      'return probabilities[targetTokenId];',
    ],
    solution: `function targetProbability(probabilities, targetTokenId) {
  return probabilities[targetTokenId];
}`,
    explanation: 'Cross-entropy only cares how much probability the model assigned to the correct token.',
  },

  {
    id: 'sequence-nll-one-position',
    stepLabel: '49.2',
    group: 'Cross-entropy over sequence positions',
    title: 'Negative log-likelihood',
    concept: 'Token loss is -log(probability assigned to the true token).',
    objective: 'Return -Math.log(targetProbability).',
    difficulty: 'core',
    starterCode: `function tokenNLL(targetProbability) {
  // TODO: return negative log likelihood.
  return 0;
}`,
    testCode: `const results = [];

function approxEqual(a, b, tolerance = 1e-9) {
  return Math.abs(a - b) <= tolerance;
}

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}

check('p=0.5', tokenNLL(0.5), -Math.log(0.5));
check('p=0.8', tokenNLL(0.8), -Math.log(0.8));
check('p=0.25', tokenNLL(0.25), -Math.log(0.25));

return results;`,
    hints: [
      'Use Math.log.',
      'The loss is negative log probability.',
      'return -Math.log(targetProbability);',
    ],
    solution: `function tokenNLL(targetProbability) {
  return -Math.log(targetProbability);
}`,
    explanation: 'Confident correct predictions have low loss; low probability on the true token gives high loss.',
  },

  {
    id: 'sequence-average-token-loss',
    stepLabel: '49.3',
    group: 'Cross-entropy over sequence positions',
    title: 'Average token loss',
    concept: 'Language-model loss is usually averaged across predicted positions.',
    objective: 'Return average of token losses.',
    difficulty: 'core',
    starterCode: `function averageTokenLoss(tokenLosses) {
  let total = 0;

  for (let i = 0; i < tokenLosses.length; i++) {
    total += tokenLosses[i];
  }

  // TODO: return average loss.
  return total;
}`,
    testCode: `const results = [];

function approxEqual(a, b, tolerance = 1e-9) {
  return Math.abs(a - b) <= tolerance;
}

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}

check('average [1,2,3]', averageTokenLoss([1, 2, 3]), 2);
check('average two losses', averageTokenLoss([0.5, 1.5]), 1);
check('zero losses', averageTokenLoss([0, 0, 0]), 0);

return results;`,
    hints: [
      'Average means total divided by count.',
      'The count is tokenLosses.length.',
      'return total / tokenLosses.length;',
    ],
    solution: `function averageTokenLoss(tokenLosses) {
  let total = 0;

  for (let i = 0; i < tokenLosses.length; i++) {
    total += tokenLosses[i];
  }

  return total / tokenLosses.length;
}`,
    explanation: 'A sequence loss summarizes many next-token prediction losses into one training number.',
  },

  {
    id: 'sequence-perplexity',
    stepLabel: '49.4',
    group: 'Cross-entropy over sequence positions',
    title: 'Perplexity',
    concept: 'Perplexity is exp(average cross-entropy loss).',
    objective: 'Return Math.exp(averageLoss).',
    difficulty: 'core',
    starterCode: `function perplexity(averageLoss) {
  // TODO: return exp of averageLoss.
  return averageLoss;
}`,
    testCode: `const results = [];

function approxEqual(a, b, tolerance = 1e-9) {
  return Math.abs(a - b) <= tolerance;
}

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}

check('loss 0', perplexity(0), 1);
check('loss log 2', perplexity(Math.log(2)), 2);
check('loss log 10', perplexity(Math.log(10)), 10);

return results;`,
    hints: [
      'Use Math.exp.',
      'Perplexity = e raised to average loss.',
      'return Math.exp(averageLoss);',
    ],
    solution: `function perplexity(averageLoss) {
  return Math.exp(averageLoss);
}`,
    explanation: 'Perplexity loosely means how many choices the model is confused among on average.',
  },

  {
    id: 'lm-select-position-logits',
    stepLabel: '50.1',
    group: 'Tiny language-model loss',
    title: 'Select position logits',
    concept: 'A language model produces one logit vector per sequence position.',
    objective: 'Return logitsByPosition[position].',
    difficulty: 'warmup',
    starterCode: `function positionLogits(logitsByPosition, position) {
  // TODO: return logits for this sequence position.
  return [];
}`,
    testCode: `const results = [];

function sameArray(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function check(name, actual, expected) {
  results.push({
    name,
    actual: JSON.stringify(actual),
    expected: JSON.stringify(expected),
    passed: sameArray(actual, expected),
  });
}

const logits = [
  [1, 2, 3],
  [4, 5, 6],
  [7, 8, 9],
];

check('position 0', positionLogits(logits, 0), [1, 2, 3]);
check('position 1', positionLogits(logits, 1), [4, 5, 6]);
check('position 2', positionLogits(logits, 2), [7, 8, 9]);

return results;`,
    hints: [
      'Position is an array index.',
      'Each row is the logits for one position.',
      'return logitsByPosition[position];',
    ],
    solution: `function positionLogits(logitsByPosition, position) {
  return logitsByPosition[position];
}`,
    explanation: 'For a sequence of length T, the model returns T logit vectors, one for each position.',
  },

  {
    id: 'lm-one-position-loss',
    stepLabel: '50.2',
    group: 'Tiny language-model loss',
    title: 'One-position loss',
    concept: 'One LM loss position is cross-entropy between logits and the true next token ID.',
    objective: 'Convert logits to probabilities, then return -log target probability.',
    difficulty: 'challenge',
    starterCode: `function softmax(logits) {
  const maxLogit = Math.max(...logits);
  let denominator = 0;

  for (let i = 0; i < logits.length; i++) {
    denominator += Math.exp(logits[i] - maxLogit);
  }

  return logits.map((logit) => Math.exp(logit - maxLogit) / denominator);
}

function onePositionLoss(logits, targetTokenId) {
  const probabilities = softmax(logits);

  // TODO: return negative log probability of targetTokenId.
  return 0;
}`,
    testCode: `const results = [];

function approxEqual(a, b, tolerance = 1e-9) {
  return Math.abs(a - b) <= tolerance;
}

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}

check('target 0 equal logits', onePositionLoss([0, 0], 0), -Math.log(0.5));
check('target 1 log ratio', onePositionLoss([0, Math.log(3)], 1), -Math.log(0.75));
check('target 0 log ratio', onePositionLoss([0, Math.log(3)], 0), -Math.log(0.25));

return results;`,
    hints: [
      'The target probability is probabilities[targetTokenId].',
      'Loss is -Math.log(target probability).',
      'return -Math.log(probabilities[targetTokenId]);',
    ],
    solution: `function softmax(logits) {
  const maxLogit = Math.max(...logits);
  let denominator = 0;

  for (let i = 0; i < logits.length; i++) {
    denominator += Math.exp(logits[i] - maxLogit);
  }

  return logits.map((logit) => Math.exp(logit - maxLogit) / denominator);
}

function onePositionLoss(logits, targetTokenId) {
  const probabilities = softmax(logits);
  return -Math.log(probabilities[targetTokenId]);
}`,
    explanation: 'The model is trained to put high probability on the true next token.',
  },

  {
    id: 'lm-average-loss',
    stepLabel: '50.3',
    group: 'Tiny language-model loss',
    title: 'Average language-model loss',
    concept: 'The final LM loss averages next-token losses across positions.',
    objective: 'Accumulate onePositionLoss for each position and divide by count.',
    difficulty: 'challenge',
    starterCode: `function softmax(logits) {
  const maxLogit = Math.max(...logits);
  const exps = logits.map((x) => Math.exp(x - maxLogit));
  const denom = exps.reduce((a, b) => a + b, 0);
  return exps.map((x) => x / denom);
}

function onePositionLoss(logits, targetTokenId) {
  const probabilities = softmax(logits);
  return -Math.log(probabilities[targetTokenId]);
}

function languageModelLoss(logitsByPosition, targetTokenIds) {
  let total = 0;

  for (let position = 0; position < targetTokenIds.length; position++) {
    // TODO: add loss for this position.
    total += 0;
  }

  return total / targetTokenIds.length;
}`,
    testCode: `const results = [];

function approxEqual(a, b, tolerance = 1e-9) {
  return Math.abs(a - b) <= tolerance;
}

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}

check('two positions equal logits', languageModelLoss([[0, 0], [0, 0]], [0, 1]), -Math.log(0.5));
check('two positions log ratios', languageModelLoss([[0, Math.log(3)], [Math.log(3), 0]], [1, 0]), -Math.log(0.75));

return results;`,
    hints: [
      'Use onePositionLoss(logitsByPosition[position], targetTokenIds[position]).',
      'Add it to total.',
      'total += onePositionLoss(logitsByPosition[position], targetTokenIds[position]);',
    ],
    solution: `function softmax(logits) {
  const maxLogit = Math.max(...logits);
  const exps = logits.map((x) => Math.exp(x - maxLogit));
  const denom = exps.reduce((a, b) => a + b, 0);
  return exps.map((x) => x / denom);
}

function onePositionLoss(logits, targetTokenId) {
  const probabilities = softmax(logits);
  return -Math.log(probabilities[targetTokenId]);
}

function languageModelLoss(logitsByPosition, targetTokenIds) {
  let total = 0;

  for (let position = 0; position < targetTokenIds.length; position++) {
    total += onePositionLoss(logitsByPosition[position], targetTokenIds[position]);
  }

  return total / targetTokenIds.length;
}`,
    explanation: 'Language modeling is many small classification losses, one for each predicted next token.',
  },

  {
    id: 'teacher-forcing-previous-token',
    stepLabel: '51.1',
    group: 'Teacher forcing',
    title: 'True previous token',
    concept: 'Teacher forcing feeds the true previous token during training.',
    objective: 'Return trueTokens[position - 1].',
    difficulty: 'warmup',
    starterCode: `function previousTrueToken(trueTokens, position) {
  // position is greater than 0.
  // TODO: return the true previous token.
  return null;
}`,
    testCode: `const results = [];

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}

check('previous at position 1', previousTrueToken(['A', 'B', 'C'], 1), 'A');
check('previous at position 2', previousTrueToken(['A', 'B', 'C'], 2), 'B');
check('previous at position 3', previousTrueToken(['A', 'B', 'C', 'D'], 3), 'C');

return results;`,
    hints: [
      'Previous position is position - 1.',
      'Index into trueTokens.',
      'return trueTokens[position - 1];',
    ],
    solution: `function previousTrueToken(trueTokens, position) {
  return trueTokens[position - 1];
}`,
    explanation: 'During training, teacher forcing gives the model the correct previous context instead of its own sampled mistakes.',
  },

  {
    id: 'teacher-forcing-inputs',
    stepLabel: '51.2',
    group: 'Teacher forcing',
    title: 'Teacher-forced inputs',
    concept: 'Training inputs are usually shifted right: start token followed by all true tokens except the last.',
    objective: 'Build [startToken, ...tokensWithoutLast].',
    difficulty: 'core',
    starterCode: `function teacherForcedInputs(tokens, startToken) {
  const inputs = [startToken];

  for (let i = 0; i < tokens.length - 1; i++) {
    // TODO: append the true token at position i.
    inputs.push(null);
  }

  return inputs;
}`,
    testCode: `const results = [];

function sameArray(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function check(name, actual, expected) {
  results.push({
    name,
    actual: JSON.stringify(actual),
    expected: JSON.stringify(expected),
    passed: sameArray(actual, expected),
  });
}

check('ABC', teacherForcedInputs(['A', 'B', 'C'], '<bos>'), ['<bos>', 'A', 'B']);
check('one token', teacherForcedInputs(['A'], '<bos>'), ['<bos>']);
check('four tokens', teacherForcedInputs(['A', 'B', 'C', 'D'], '<bos>'), ['<bos>', 'A', 'B', 'C']);

return results;`,
    hints: [
      'The loop already stops before the last token.',
      'Push tokens[i].',
      'inputs.push(tokens[i]);',
    ],
    solution: `function teacherForcedInputs(tokens, startToken) {
  const inputs = [startToken];

  for (let i = 0; i < tokens.length - 1; i++) {
    inputs.push(tokens[i]);
  }

  return inputs;
}`,
    explanation: 'Teacher forcing trains the model to predict token t using the true tokens before t.',
  },

  {
    id: 'teacher-forcing-targets',
    stepLabel: '51.3',
    group: 'Teacher forcing',
    title: 'Teacher-forced targets',
    concept: 'For next-token training, targets are the original token sequence.',
    objective: 'Return a copy of tokens.',
    difficulty: 'warmup',
    starterCode: `function teacherForcedTargets(tokens) {
  // TODO: return the target tokens.
  return [];
}`,
    testCode: `const results = [];

function sameArray(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function check(name, actual, expected) {
  results.push({
    name,
    actual: JSON.stringify(actual),
    expected: JSON.stringify(expected),
    passed: sameArray(actual, expected),
  });
}

check('ABC', teacherForcedTargets(['A', 'B', 'C']), ['A', 'B', 'C']);
check('one token', teacherForcedTargets(['A']), ['A']);

return results;`,
    hints: [
      'Targets are the true sequence.',
      'Return a shallow copy so you do not mutate the input.',
      'return tokens.slice();',
    ],
    solution: `function teacherForcedTargets(tokens) {
  return tokens.slice();
}`,
    explanation: 'Inputs are shifted right; targets are the true next tokens to predict.',
  },

  {
    id: 'causal-labels-drop-first',
    stepLabel: '52.1',
    group: 'Causal label shifting',
    title: 'Drop first token for labels',
    concept: 'In causal LM training, each position predicts the next token.',
    objective: 'Return tokens from index 1 onward.',
    difficulty: 'warmup',
    starterCode: `function nextTokenLabels(tokens) {
  // TODO: return all tokens except the first.
  return tokens;
}`,
    testCode: `const results = [];

function sameArray(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function check(name, actual, expected) {
  results.push({
    name,
    actual: JSON.stringify(actual),
    expected: JSON.stringify(expected),
    passed: sameArray(actual, expected),
  });
}

check('ABC labels', nextTokenLabels(['A', 'B', 'C']), ['B', 'C']);
check('AB labels', nextTokenLabels(['A', 'B']), ['B']);
check('one token labels', nextTokenLabels(['A']), []);

return results;`,
    hints: [
      'The first token has no previous token predicting it in this simple setup.',
      'Use slice starting at index 1.',
      'return tokens.slice(1);',
    ],
    solution: `function nextTokenLabels(tokens) {
  return tokens.slice(1);
}`,
    explanation: 'For sequence A B C, the model can learn A -> B and B -> C.',
  },

  {
    id: 'causal-inputs-drop-last',
    stepLabel: '52.2',
    group: 'Causal label shifting',
    title: 'Drop last token for inputs',
    concept: 'The last token has no next-token target inside the sequence.',
    objective: 'Return all tokens except the last.',
    difficulty: 'warmup',
    starterCode: `function causalInputs(tokens) {
  // TODO: return all tokens except the last.
  return tokens;
}`,
    testCode: `const results = [];

function sameArray(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function check(name, actual, expected) {
  results.push({
    name,
    actual: JSON.stringify(actual),
    expected: JSON.stringify(expected),
    passed: sameArray(actual, expected),
  });
}

check('ABC inputs', causalInputs(['A', 'B', 'C']), ['A', 'B']);
check('AB inputs', causalInputs(['A', 'B']), ['A']);
check('one token inputs', causalInputs(['A']), []);

return results;`,
    hints: [
      'Use slice from the start to length - 1.',
      'The last token is a target, not an input for a next token within this sequence.',
      'return tokens.slice(0, tokens.length - 1);',
    ],
    solution: `function causalInputs(tokens) {
  return tokens.slice(0, tokens.length - 1);
}`,
    explanation: 'Causal inputs and next-token labels are offset by one position.',
  },

  {
    id: 'causal-input-label-pairs',
    stepLabel: '52.3',
    group: 'Causal label shifting',
    title: 'Input-label pairs',
    concept: 'Causal language modeling turns a sequence into pairs: current token -> next token.',
    objective: 'Push [tokens[i], tokens[i + 1]].',
    difficulty: 'core',
    starterCode: `function causalPairs(tokens) {
  const pairs = [];

  for (let i = 0; i < tokens.length - 1; i++) {
    // TODO: push current token and next token as a pair.
    pairs.push([]);
  }

  return pairs;
}`,
    testCode: `const results = [];

function sameArray(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function check(name, actual, expected) {
  results.push({
    name,
    actual: JSON.stringify(actual),
    expected: JSON.stringify(expected),
    passed: sameArray(actual, expected),
  });
}

check('ABC pairs', causalPairs(['A', 'B', 'C']), [['A', 'B'], ['B', 'C']]);
check('AB pairs', causalPairs(['A', 'B']), [['A', 'B']]);
check('one token pairs', causalPairs(['A']), []);

return results;`,
    hints: [
      'Each pair is current token and next token.',
      'Use tokens[i] and tokens[i + 1].',
      'pairs.push([tokens[i], tokens[i + 1]]);',
    ],
    solution: `function causalPairs(tokens) {
  const pairs = [];

  for (let i = 0; i < tokens.length - 1; i++) {
    pairs.push([tokens[i], tokens[i + 1]]);
  }

  return pairs;
}`,
    explanation: 'Next-token prediction is supervised learning over shifted token pairs.',
  },

  {
    id: 'token-training-logit-gradient',
    stepLabel: '53.1',
    group: 'Mini token training step',
    title: 'Logit gradient',
    concept: 'For softmax + cross-entropy, gradient is probabilities minus one-hot target.',
    objective: 'Push probabilities[i] - target.',
    difficulty: 'core',
    starterCode: `function logitGradient(probabilities, targetId) {
  const gradient = [];

  for (let i = 0; i < probabilities.length; i++) {
    const target = i === targetId ? 1 : 0;

    // TODO: push probability minus target.
    gradient.push(0);
  }

  return gradient;
}`,
    testCode: `const results = [];

function approxArray(a, b, tolerance = 1e-9) {
  return a.length === b.length && a.every((value, index) => Math.abs(value - b[index]) <= tolerance);
}

function check(name, actual, expected) {
  results.push({
    name,
    actual: JSON.stringify(actual),
    expected: JSON.stringify(expected),
    passed: approxArray(actual, expected),
  });
}

check('target 0', logitGradient([0.7, 0.3], 0), [-0.3, 0.3]);
check('target 1', logitGradient([0.7, 0.3], 1), [0.7, -0.7]);
check('three classes', logitGradient([0.1, 0.8, 0.1], 1), [0.1, -0.2, 0.1]);

return results;`,
    hints: [
      'The formula is p - y.',
      'target is 1 for the true class and 0 otherwise.',
      'gradient.push(probabilities[i] - target);',
    ],
    solution: `function logitGradient(probabilities, targetId) {
  const gradient = [];

  for (let i = 0; i < probabilities.length; i++) {
    const target = i === targetId ? 1 : 0;
    gradient.push(probabilities[i] - target);
  }

  return gradient;
}`,
    explanation: 'The true token logit is pushed up, and competing token logits are pushed down.',
  },

  {
    id: 'token-training-update-logit',
    stepLabel: '53.2',
    group: 'Mini token training step',
    title: 'Update one logit',
    concept: 'A gradient step subtracts learningRate times gradient from a parameter.',
    objective: 'Return logit - learningRate * gradient.',
    difficulty: 'warmup',
    starterCode: `function updateLogit(logit, gradient, learningRate) {
  // TODO: return updated logit.
  return logit;
}`,
    testCode: `const results = [];

function approxEqual(a, b, tolerance = 1e-9) {
  return Math.abs(a - b) <= tolerance;
}

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: approxEqual(actual, expected) });
}

check('negative gradient increases logit', updateLogit(1, -0.3, 0.1), 1.03);
check('positive gradient decreases logit', updateLogit(1, 0.7, 0.1), 0.93);
check('zero gradient no change', updateLogit(5, 0, 0.1), 5);

return results;`,
    hints: [
      'Gradient descent subtracts the gradient step.',
      'Use logit - learningRate * gradient.',
      'return logit - learningRate * gradient;',
    ],
    solution: `function updateLogit(logit, gradient, learningRate) {
  return logit - learningRate * gradient;
}`,
    explanation: 'When the true class gradient is negative, subtracting it increases that logit.',
  },

  {
    id: 'token-training-update-all-logits',
    stepLabel: '53.3',
    group: 'Mini token training step',
    title: 'Update all logits',
    concept: 'One token-prediction training step updates every vocabulary logit.',
    objective: 'Push logits[i] - learningRate * gradients[i].',
    difficulty: 'core',
    starterCode: `function updateAllLogits(logits, gradients, learningRate) {
  const updated = [];

  for (let i = 0; i < logits.length; i++) {
    // TODO: update this logit.
    updated.push(logits[i]);
  }

  return updated;
}`,
    testCode: `const results = [];

function approxArray(a, b, tolerance = 1e-9) {
  return a.length === b.length && a.every((value, index) => Math.abs(value - b[index]) <= tolerance);
}

function check(name, actual, expected) {
  results.push({
    name,
    actual: JSON.stringify(actual),
    expected: JSON.stringify(expected),
    passed: approxArray(actual, expected),
  });
}

check('binary update', updateAllLogits([1, 1], [-0.3, 0.3], 0.1), [1.03, 0.97]);
check('three-class update', updateAllLogits([0, 0, 0], [0.1, -0.2, 0.1], 0.5), [-0.05, 0.1, -0.05]);

return results;`,
    hints: [
      'Use the same SGD rule for every logit.',
      'Subtract learningRate * gradients[i].',
      'updated.push(logits[i] - learningRate * gradients[i]);',
    ],
    solution: `function updateAllLogits(logits, gradients, learningRate) {
  const updated = [];

  for (let i = 0; i < logits.length; i++) {
    updated.push(logits[i] - learningRate * gradients[i]);
  }

  return updated;
}`,
    explanation: 'A training step increases the true token score and lowers competing scores.',
  },

  {
    id: 'sampling-cumulative-pick',
    stepLabel: '54.1',
    group: 'Sampling from logits',
    title: 'Pick from cumulative probabilities',
    concept: 'Sampling chooses the first cumulative probability that exceeds a random number.',
    objective: 'Return the first index where cumulative probability exceeds r.',
    difficulty: 'core',
    starterCode: `function sampleFromProbabilities(probabilities, r) {
  let cumulative = 0;

  for (let i = 0; i < probabilities.length; i++) {
    cumulative += probabilities[i];

    // TODO: return i when r is less than cumulative.
  }

  return probabilities.length - 1;
}`,
    testCode: `const results = [];

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}

check('r in first bucket', sampleFromProbabilities([0.2, 0.3, 0.5], 0.1), 0);
check('r in second bucket', sampleFromProbabilities([0.2, 0.3, 0.5], 0.25), 1);
check('r in third bucket', sampleFromProbabilities([0.2, 0.3, 0.5], 0.8), 2);

return results;`,
    hints: [
      'cumulative is the probability mass up to index i.',
      'If r < cumulative, choose i.',
      'if (r < cumulative) return i;',
    ],
    solution: `function sampleFromProbabilities(probabilities, r) {
  let cumulative = 0;

  for (let i = 0; i < probabilities.length; i++) {
    cumulative += probabilities[i];

    if (r < cumulative) return i;
  }

  return probabilities.length - 1;
}`,
    explanation: 'Sampling turns a probability distribution into one selected token ID.',
  },

  {
    id: 'sampling-token-from-vocab',
    stepLabel: '54.2',
    group: 'Sampling from logits',
    title: 'Sample token from vocabulary',
    concept: 'After sampling a token ID, decode it through the vocabulary.',
    objective: 'Return vocab[sampledIndex].',
    difficulty: 'warmup',
    starterCode: `function sampleFromProbabilities(probabilities, r) {
  let cumulative = 0;

  for (let i = 0; i < probabilities.length; i++) {
    cumulative += probabilities[i];
    if (r < cumulative) return i;
  }

  return probabilities.length - 1;
}

function sampleToken(vocab, probabilities, r) {
  const sampledIndex = sampleFromProbabilities(probabilities, r);

  // TODO: return the token at sampledIndex.
  return '';
}`,
    testCode: `const results = [];

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}

const vocab = ['cat', 'dog', 'fish'];

check('sample cat', sampleToken(vocab, [0.2, 0.3, 0.5], 0.1), 'cat');
check('sample dog', sampleToken(vocab, [0.2, 0.3, 0.5], 0.25), 'dog');
check('sample fish', sampleToken(vocab, [0.2, 0.3, 0.5], 0.8), 'fish');

return results;`,
    hints: [
      'sampledIndex is already computed.',
      'Use it to index into vocab.',
      'return vocab[sampledIndex];',
    ],
    solution: `function sampleFromProbabilities(probabilities, r) {
  let cumulative = 0;

  for (let i = 0; i < probabilities.length; i++) {
    cumulative += probabilities[i];
    if (r < cumulative) return i;
  }

  return probabilities.length - 1;
}

function sampleToken(vocab, probabilities, r) {
  const sampledIndex = sampleFromProbabilities(probabilities, r);
  return vocab[sampledIndex];
}`,
    explanation: 'Sampling can produce different valid continuations from the same model distribution.',
  },

  {
    id: 'sampling-greedy-or-sample',
    stepLabel: '54.3',
    group: 'Sampling from logits',
    title: 'Greedy or sample',
    concept: 'Generation can choose the highest-probability token or sample from the distribution.',
    objective: 'Use greedy when mode is "greedy", otherwise sample.',
    difficulty: 'core',
    starterCode: `function argmax(values) {
  let bestIndex = 0;
  let bestValue = values[0];

  for (let i = 1; i < values.length; i++) {
    if (values[i] > bestValue) {
      bestValue = values[i];
      bestIndex = i;
    }
  }

  return bestIndex;
}

function sampleFromProbabilities(probabilities, r) {
  let cumulative = 0;
  for (let i = 0; i < probabilities.length; i++) {
    cumulative += probabilities[i];
    if (r < cumulative) return i;
  }
  return probabilities.length - 1;
}

function chooseTokenId(probabilities, mode, r) {
  // TODO: if mode is "greedy", return argmax; otherwise sample.
  return 0;
}`,
    testCode: `const results = [];

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}

check('greedy chooses largest', chooseTokenId([0.2, 0.3, 0.5], 'greedy', 0.1), 2);
check('sample first bucket', chooseTokenId([0.2, 0.3, 0.5], 'sample', 0.1), 0);
check('sample second bucket', chooseTokenId([0.2, 0.3, 0.5], 'sample', 0.25), 1);

return results;`,
    hints: [
      'Greedy ignores r and picks argmax.',
      'Sampling uses sampleFromProbabilities.',
      'return mode === "greedy" ? argmax(probabilities) : sampleFromProbabilities(probabilities, r);',
    ],
    solution: `function argmax(values) {
  let bestIndex = 0;
  let bestValue = values[0];

  for (let i = 1; i < values.length; i++) {
    if (values[i] > bestValue) {
      bestValue = values[i];
      bestIndex = i;
    }
  }

  return bestIndex;
}

function sampleFromProbabilities(probabilities, r) {
  let cumulative = 0;
  for (let i = 0; i < probabilities.length; i++) {
    cumulative += probabilities[i];
    if (r < cumulative) return i;
  }
  return probabilities.length - 1;
}

function chooseTokenId(probabilities, mode, r) {
  return mode === "greedy" ? argmax(probabilities) : sampleFromProbabilities(probabilities, r);
}`,
    explanation: 'Greedy decoding is stable but can be dull; sampling is more diverse but less predictable.',
  },

  {
    id: 'temperature-scale-logits',
    stepLabel: '55.1',
    group: 'Temperature and top-k / top-p',
    title: 'Temperature-scaled logits',
    concept: 'Temperature divides logits before softmax. Lower temperature sharpens; higher temperature flattens.',
    objective: 'Push logits[i] / temperature.',
    difficulty: 'core',
    starterCode: `function applyTemperature(logits, temperature) {
  const scaled = [];

  for (let i = 0; i < logits.length; i++) {
    // TODO: divide logit by temperature.
    scaled.push(logits[i]);
  }

  return scaled;
}`,
    testCode: `const results = [];

function approxArray(a, b, tolerance = 1e-9) {
  return a.length === b.length && a.every((value, index) => Math.abs(value - b[index]) <= tolerance);
}

function check(name, actual, expected) {
  results.push({
    name,
    actual: JSON.stringify(actual),
    expected: JSON.stringify(expected),
    passed: approxArray(actual, expected),
  });
}

check('temperature 1', applyTemperature([2, 4], 1), [2, 4]);
check('temperature 2', applyTemperature([2, 4], 2), [1, 2]);
check('temperature 0.5', applyTemperature([2, 4], 0.5), [4, 8]);

return results;`,
    hints: [
      'Temperature rescales every logit.',
      'Divide by temperature.',
      'scaled.push(logits[i] / temperature);',
    ],
    solution: `function applyTemperature(logits, temperature) {
  const scaled = [];

  for (let i = 0; i < logits.length; i++) {
    scaled.push(logits[i] / temperature);
  }

  return scaled;
}`,
    explanation: 'Temperature changes how sharp the final softmax distribution becomes.',
  },

  {
    id: 'top-k-indices',
    stepLabel: '55.2',
    group: 'Temperature and top-k / top-p',
    title: 'Top-k indices',
    concept: 'Top-k sampling keeps only the k highest-scoring tokens.',
    objective: 'Return indices of the top k logits.',
    difficulty: 'challenge',
    starterCode: `function topKIndices(logits, k) {
  const indexed = logits.map((value, index) => ({ value, index }));

  indexed.sort((a, b) => b.value - a.value);

  // TODO: return the first k indices.
  return [];
}`,
    testCode: `const results = [];

function sameArray(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function check(name, actual, expected) {
  results.push({
    name,
    actual: JSON.stringify(actual),
    expected: JSON.stringify(expected),
    passed: sameArray(actual, expected),
  });
}

check('top 1', topKIndices([1, 5, 3], 1), [1]);
check('top 2', topKIndices([1, 5, 3], 2), [1, 2]);
check('top 3', topKIndices([-1, -5, 0], 3), [2, 0, 1]);

return results;`,
    hints: [
      'indexed is already sorted from largest to smallest.',
      'Take the first k entries and return their index fields.',
      'return indexed.slice(0, k).map((item) => item.index);',
    ],
    solution: `function topKIndices(logits, k) {
  const indexed = logits.map((value, index) => ({ value, index }));

  indexed.sort((a, b) => b.value - a.value);

  return indexed.slice(0, k).map((item) => item.index);
}`,
    explanation: 'Top-k prevents low-ranked tokens from being sampled at all.',
  },

  {
    id: 'top-k-mask-logits',
    stepLabel: '55.3',
    group: 'Temperature and top-k / top-p',
    title: 'Mask non-top-k logits',
    concept: 'Tokens outside top-k are masked to -Infinity before softmax.',
    objective: 'Keep logits in allowed indices, otherwise -Infinity.',
    difficulty: 'challenge',
    starterCode: `function maskToTopK(logits, allowedIndices) {
  const masked = [];

  for (let i = 0; i < logits.length; i++) {
    // TODO: keep logits[i] only if i is in allowedIndices.
    masked.push(logits[i]);
  }

  return masked;
}`,
    testCode: `const results = [];

function sameArraySpecial(a, b) {
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
}

function check(name, actual, expected) {
  results.push({
    name,
    actual: JSON.stringify(actual),
    expected: JSON.stringify(expected),
    passed: sameArraySpecial(actual, expected),
  });
}

check('keep indices 1 and 2', maskToTopK([1, 5, 3], [1, 2]), [-Infinity, 5, 3]);
check('keep index 0', maskToTopK([1, 5, 3], [0]), [1, -Infinity, -Infinity]);

return results;`,
    hints: [
      'Use allowedIndices.includes(i).',
      'Keep the logit when allowed; otherwise use -Infinity.',
      'masked.push(allowedIndices.includes(i) ? logits[i] : -Infinity);',
    ],
    solution: `function maskToTopK(logits, allowedIndices) {
  const masked = [];

  for (let i = 0; i < logits.length; i++) {
    masked.push(allowedIndices.includes(i) ? logits[i] : -Infinity);
  }

  return masked;
}`,
    explanation: 'Masking before softmax makes excluded tokens receive zero probability.',
  },

  {
    id: 'top-p-cutoff',
    stepLabel: '55.4',
    group: 'Temperature and top-k / top-p',
    title: 'Top-p cutoff',
    concept: 'Top-p keeps the smallest set of high-probability tokens whose cumulative mass reaches p.',
    objective: 'Return how many sorted probabilities are needed to reach p.',
    difficulty: 'challenge',
    starterCode: `function topPCount(sortedProbabilities, p) {
  let cumulative = 0;

  for (let i = 0; i < sortedProbabilities.length; i++) {
    cumulative += sortedProbabilities[i];

    // TODO: return i + 1 once cumulative reaches p.
  }

  return sortedProbabilities.length;
}`,
    testCode: `const results = [];

function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Object.is(actual, expected) });
}

check('one token enough', topPCount([0.8, 0.1, 0.1], 0.7), 1);
check('two tokens needed', topPCount([0.5, 0.3, 0.2], 0.8), 2);
check('all tokens needed', topPCount([0.4, 0.3, 0.2, 0.1], 0.95), 4);

return results;`,
    hints: [
      'sortedProbabilities are already largest to smallest.',
      'When cumulative >= p, return the number of tokens included.',
      'if (cumulative >= p) return i + 1;',
    ],
    solution: `function topPCount(sortedProbabilities, p) {
  let cumulative = 0;

  for (let i = 0; i < sortedProbabilities.length; i++) {
    cumulative += sortedProbabilities[i];

    if (cumulative >= p) return i + 1;
  }

  return sortedProbabilities.length;
}`,
    explanation: 'Top-p adapts the candidate set size to the shape of the probability distribution.',
  },

  // --- WAVE 3: EAGLE 3.1 SPECULATIVE DECODING ---
  {
    id: 'eagle-self-trust-check',
    stepLabel: '17.1',
    group: 'EAGLE verify step',
    title: 'EAGLE self-trust check',
    concept: 'EAGLE extends draft trees while the draft model trusts its own confidence scores.',
    objective: 'Inside eagleVerifyStep, return true when confidence >= threshold.',
    difficulty: 'warmup',
    starterCode: `function eagleVerifyStep(draftTokens, confidences, threshold) {
  const accepted = [];
  for (let i = 0; i < draftTokens.length; i++) {
    // TODO: if confidences[i] >= threshold, push draftTokens[i]; else break
  }
  return accepted;
}`,
    testCode: `const results = [];
function sameArray(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: sameArray(actual, expected) });
}
check('trusted prefix', eagleVerifyStep(['a', 'b'], [0.9, 0.85], 0.8), ['a', 'b']);
return results;`,
    hints: ['if (confidences[i] >= threshold) accepted.push(draftTokens[i]); else break;'],
    solution: `function eagleVerifyStep(draftTokens, confidences, threshold) {
  const accepted = [];
  for (let i = 0; i < draftTokens.length; i++) {
    if (confidences[i] >= threshold) {
      accepted.push(draftTokens[i]);
    } else {
      break;
    }
  }
  return accepted;
}`,
    explanation: 'High-confidence draft tokens can be accepted without target-model verification.',
  },
  {
    id: 'eagle-prefix-break',
    stepLabel: '17.2',
    group: 'EAGLE verify step',
    title: 'Stop at first rejection',
    concept: 'Verification halts at the first low-confidence token, keeping only the trusted prefix.',
    objective: 'Break the loop when confidence falls below threshold.',
    difficulty: 'warmup',
    starterCode: `function eagleVerifyStep(draftTokens, confidences, threshold) {
  const accepted = [];
  for (let i = 0; i < draftTokens.length; i++) {
    if (confidences[i] >= threshold) {
      accepted.push(draftTokens[i]);
    } else {
      // TODO: stop processing further draft tokens
    }
  }
  return accepted;
}`,
    testCode: `const results = [];
function sameArray(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: sameArray(actual, expected) });
}
check('prefix stops early', eagleVerifyStep(['a', 'b', 'c'], [0.9, 0.7, 0.95], 0.8), ['a']);
return results;`,
    hints: ['else { break; }'],
    solution: `function eagleVerifyStep(draftTokens, confidences, threshold) {
  const accepted = [];
  for (let i = 0; i < draftTokens.length; i++) {
    if (confidences[i] >= threshold) {
      accepted.push(draftTokens[i]);
    } else {
      break;
    }
  }
  return accepted;
}`,
    explanation: 'Prefix salvage prevents rejected tail tokens from invalidating accepted drafts.',
  },
  {
    id: 'eagle-token-salvage',
    stepLabel: '17.3',
    group: 'EAGLE verify step',
    title: 'Salvage accepted draft tokens',
    concept: 'Accepted tokens form the next sequence prefix for continued speculative decoding.',
    objective: 'Push draftTokens[i] when confidence passes the threshold.',
    difficulty: 'core',
    starterCode: `function eagleVerifyStep(draftTokens, confidences, threshold) {
  const accepted = [];
  for (let i = 0; i < draftTokens.length; i++) {
    if (confidences[i] >= threshold) {
      // TODO: push draftTokens[i]
    } else {
      break;
    }
  }
  return accepted;
}`,
    testCode: `const results = [];
function sameArray(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: sameArray(actual, expected) });
}
check('salvage mixed', eagleVerifyStep(['a', 'b', 'c'], [0.9, 0.85, 0.7], 0.8), ['a', 'b']);
return results;`,
    hints: ['accepted.push(draftTokens[i]);'],
    solution: `function eagleVerifyStep(draftTokens, confidences, threshold) {
  const accepted = [];
  for (let i = 0; i < draftTokens.length; i++) {
    if (confidences[i] >= threshold) {
      accepted.push(draftTokens[i]);
    } else {
      break;
    }
  }
  return accepted;
}`,
    explanation: 'Salvaging keeps useful draft work instead of discarding entire batches.',
  },
  {
    id: 'eagle-empty-draft',
    stepLabel: '17.4',
    group: 'EAGLE verify step',
    title: 'Empty draft edge case',
    concept: 'Speculative steps must handle empty draft batches without errors.',
    objective: 'Return [] when draftTokens is empty.',
    difficulty: 'core',
    starterCode: `function eagleVerifyStep(draftTokens, confidences, threshold) {
  // TODO: return [] when draftTokens.length === 0
  const accepted = [];
  for (let i = 0; i < draftTokens.length; i++) {
    if (confidences[i] >= threshold) {
      accepted.push(draftTokens[i]);
    } else {
      break;
    }
  }
  return accepted;
}`,
    testCode: `const results = [];
function sameArray(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function check(name, actual, expected) {
  results.push({ name, actual: JSON.stringify(actual), expected: JSON.stringify(expected), passed: sameArray(actual, expected) });
}
check('empty draft', eagleVerifyStep([], [], 0.8), []);
return results;`,
    hints: ['if (draftTokens.length === 0) return [];'],
    solution: `function eagleVerifyStep(draftTokens, confidences, threshold) {
  if (draftTokens.length === 0) return [];
  const accepted = [];
  for (let i = 0; i < draftTokens.length; i++) {
    if (confidences[i] >= threshold) {
      accepted.push(draftTokens[i]);
    } else {
      break;
    }
  }
  return accepted;
}`,
    explanation: 'Empty drafts occur at sequence boundaries and should be no-ops.',
  },
  {
    id: 'scaling-loss',
    stepLabel: '84.1',
    group: 'Scaling law step',
    title: 'Scaling-law loss',
    concept: 'Loss is a floor plus finite-model and finite-data power-law terms.',
    objective: 'Return E + A/N^alpha + B/D^beta for the given coefficients.',
    difficulty: 'warmup',
    starterCode: `function scalingLoss(N, D, coeff) {
  // TODO: floor plus both reducible terms.
  return coeff.E;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('toy coefficients', scalingLoss(16, 16, { E: 1, A: 8, B: 8, alpha: 0.5, beta: 0.5 }), 5);
check('bigger model', scalingLoss(64, 16, { E: 1, A: 8, B: 8, alpha: 0.5, beta: 0.5 }), 4);
return results;`,
    hints: ['Each reducible term divides its coefficient by a power of the resource.'],
    solution: `function scalingLoss(N, D, coeff) {
  return coeff.E + coeff.A / N ** coeff.alpha + coeff.B / D ** coeff.beta;
}`,
    explanation: 'The floor E is the entropy of the data; scale only shrinks the reducible terms.',
  },
  {
    id: 'scaling-optimal',
    stepLabel: '84.2',
    group: 'Scaling law step',
    title: 'Compute-optimal parameters',
    concept: 'Equal marginal loss reduction per FLOP gives a closed-form optimum.',
    objective: 'Return the compute-optimal N for budget C under the coefficients.',
    difficulty: 'core',
    starterCode: `function optimalParams(C, coeff) {
  // TODO: constant from coefficients, exponent beta/(alpha+beta).
  return Math.sqrt(C / 6);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual / expected - 1) < 1e-9 });
}
check('asymmetric coefficients', optimalParams(600, { E: 1, A: 32, B: 8, alpha: 0.5, beta: 0.5 }), 40);
check('larger budget', optimalParams(60000, { E: 1, A: 32, B: 8, alpha: 0.5, beta: 0.5 }), 400);
return results;`,
    hints: ['The Lagrange condition alpha*A/N^alpha = beta*B/D^beta with D = C/(6N) gives both parts.'],
    solution: `function optimalParams(C, coeff) {
  const G = ((coeff.alpha * coeff.A) / (coeff.beta * coeff.B)) ** (1 / (coeff.alpha + coeff.beta));
  return G * (C / 6) ** (coeff.beta / (coeff.alpha + coeff.beta));
}`,
    explanation: 'The exponent beta/(alpha+beta) near one half is the Chinchilla correction to Kaplan.',
  },
  {
    id: 'scaling-fit',
    stepLabel: '84.3',
    group: 'Scaling law step',
    title: 'Fit an exponent',
    concept: 'Power-law exponents are identified by ratios across scales.',
    objective: 'Return alpha from reducible losses at two model sizes.',
    difficulty: 'core',
    starterCode: `function fitAlpha(N1, reducible1, N2, reducible2) {
  // TODO: log ratio of losses over log ratio of sizes.
  return 0;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('eighth size, half loss', fitAlpha(1000000000, 0.4, 8000000000, 0.2), 0.3333333333333333);
check('quadruple size', fitAlpha(1000000000, 0.5, 4000000000, 0.25), 0.5);
return results;`,
    hints: ['Reducible loss scales as N^-alpha; take logs of both ratios.'],
    solution: `function fitAlpha(N1, reducible1, N2, reducible2) {
  return Math.log(reducible1 / reducible2) / Math.log(N2 / N1);
}`,
    explanation: 'Narrow size ranges make the denominator small and the exponent estimate noisy.',
  },
  {
    id: 'scaling-lifetime',
    stepLabel: '84.4',
    group: 'Scaling law step',
    title: 'Lifetime FLOPs',
    concept: 'Serving costs about 2N FLOPs per token, forever.',
    objective: 'Return training FLOPs plus serving FLOPs for the given served tokens.',
    difficulty: 'core',
    starterCode: `function lifetimeFlops(N, D, servedTokens) {
  // TODO: training plus serving.
  return 6 * N * D;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('no serving', lifetimeFlops(70, 1400, 0), 6 * 70 * 1400);
check('with serving', lifetimeFlops(70, 1400, 100), 6 * 70 * 1400 + 2 * 70 * 100);
return results;`,
    hints: ['Add twice the parameter count for every served token.'],
    solution: `function lifetimeFlops(N, D, servedTokens) {
  return 6 * N * D + 2 * N * servedTokens;
}`,
    explanation: 'Pricing serving in shifts the optimum to smaller models trained longer.',
  },
  {
    id: 'ssm-discretize',
    stepLabel: '86.1',
    group: 'State-space step',
    title: 'Discretize one mode',
    concept: 'Zero-order hold turns a continuous mode into decay and write strength.',
    objective: 'Return [abar, bbar] for rate a and step size delta.',
    difficulty: 'warmup',
    starterCode: `function discretize(a, delta) {
  // TODO: exact zero-order hold, not an Euler step.
  return [1, delta];
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual[0] - expected[0]) < 1e-9 && Math.abs(actual[1] - expected[1]) < 1e-9 });
}
check('slow mode', discretize(-0.5, 0.2), [0.9048374180359595, 0.19032516392808096]);
check('fast mode', discretize(-10, 0.5), [0.006737946999085467, 0.09932620530009145]);
return results;`,
    hints: ['Both values come from exp(delta * a).'],
    solution: `function discretize(a, delta) {
  const abar = Math.exp(delta * a);
  return [abar, (abar - 1) / a];
}`,
    explanation: 'abar stays in (0,1) for any delta; bbar approaches delta only for slow modes.',
  },
  {
    id: 'ssm-scan',
    stepLabel: '86.2',
    group: 'State-space step',
    title: 'Scan one mode',
    concept: 'The recurrence decays the state, then writes the input.',
    objective: 'Return the final state scanning xs at fixed delta for rate a.',
    difficulty: 'core',
    starterCode: `function scanFinal(xs, delta, a) {
  // TODO: decay-then-write at every step.
  return 0;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('impulse decays', scanFinal([1, 0, 0], 0.2, -0.5), 0.15582506479252806);
check('silence stays zero', scanFinal([0, 0], 0.2, -0.5), 0);
return results;`,
    hints: ['Fixed delta means one abar/bbar pair reused every step.'],
    solution: `function scanFinal(xs, delta, a) {
  const abar = Math.exp(delta * a);
  const bbar = (abar - 1) / a;
  let h = 0;
  xs.forEach((x) => { h = abar * h + bbar * x; });
  return h;
}`,
    explanation: 'With fixed delta this scan equals convolution with kernel bbar * abar^lag.',
  },
  {
    id: 'ssm-kernel',
    stepLabel: '86.3',
    group: 'State-space step',
    title: 'Kernel weight at a lag',
    concept: 'A fixed-Delta SSM weights past tokens by lag only.',
    objective: 'Return the kernel weight lag steps ago for rate a and delta.',
    difficulty: 'core',
    starterCode: `function kernelWeight(lag, delta, a) {
  // TODO: write strength decayed over the lag.
  return 0;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('lag zero is the write', kernelWeight(0, 0.2, -0.5), 0.19032516392808096);
check('lag two decays twice', kernelWeight(2, 0.2, -0.5), 0.15582506479252806);
return results;`,
    hints: ['The token was written once, then decayed once per later step.'],
    solution: `function kernelWeight(lag, delta, a) {
  const abar = Math.exp(delta * a);
  return ((abar - 1) / a) * abar ** lag;
}`,
    explanation: 'Lag-only weights are exactly what selectivity gives up for content gating.',
  },
  {
    id: 'ssm-state-bytes',
    stepLabel: '86.4',
    group: 'State-space step',
    title: 'Decode state bytes',
    concept: 'SSM decode state is fixed in context length.',
    objective: 'Return state bytes for layers, width, state size and bytes per value.',
    difficulty: 'core',
    starterCode: `function stateBytes(layers, width, stateSize, bytesPerValue) {
  // TODO: no context length appears.
  return 0;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('frontier shape', stateBytes(32, 4096, 16, 2), 4194304);
check('small shape', stateBytes(12, 768, 16, 2), 294912);
return results;`,
    hints: ['Multiply the four stated quantities.'],
    solution: `function stateBytes(layers, width, stateSize, bytesPerValue) {
  return layers * width * stateSize * bytesPerValue;
}`,
    explanation: 'Four MiB at a frontier shape, against 512 KiB of KV per token.',
  },
  {
    id: 'dist-memory',
    stepLabel: '90.1',
    group: 'Distributed training step',
    title: 'Fully sharded state per GPU',
    concept: 'ZeRO-3/FSDP divides all 16 bytes per parameter by the degree.',
    objective: 'Return gigabytes of model state per GPU for paramsB billions at the given degree.',
    difficulty: 'warmup',
    starterCode: `function zero3GB(paramsB, degree) {
  // TODO: total Adam state, fully sharded.
  return paramsB * 16;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('70B on 64', zero3GB(70, 64), 17.5);
check('7B on 8', zero3GB(7, 8), 14);
return results;`,
    hints: ['Sixteen bytes per parameter, divided by degree.'],
    solution: `function zero3GB(paramsB, degree) {
  return (paramsB * 16) / degree;
}`,
    explanation: 'Nothing stays replicated under ZeRO-3, unlike the ZeRO-1 floor of 4 bytes per parameter.',
  },
  {
    id: 'dist-allreduce',
    stepLabel: '90.2',
    group: 'Distributed training step',
    title: 'Ring all-reduce bytes',
    concept: 'Reduce-scatter plus all-gather moves 2(N-1)/N of the message per GPU.',
    objective: 'Return gigabytes moved per GPU for a messageGB all-reduce over gpus GPUs.',
    difficulty: 'core',
    starterCode: `function allReduceGB(messageGB, gpus) {
  // TODO: both ring phases, saturating near twice the message.
  return messageGB;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('140 GB on 64', allReduceGB(140, 64), 275.625);
check('two GPUs', allReduceGB(140, 2), 140);
check('single GPU', allReduceGB(140, 1), 0);
return results;`,
    hints: ['Each of the two phases moves (N-1)/N of the message.'],
    solution: `function allReduceGB(messageGB, gpus) {
  if (gpus === 1) return 0;
  return (2 * messageGB * (gpus - 1)) / gpus;
}`,
    explanation: 'Bytes saturate near twice the gradient size while compute divides, which caps strong scaling.',
  },
  {
    id: 'dist-bubble',
    stepLabel: '90.3',
    group: 'Distributed training step',
    title: 'Pipeline bubble fraction',
    concept: 'Fill and drain idle p-1 of m+p-1 slots per stage.',
    objective: 'Return the idle fraction for stages and microbatches.',
    difficulty: 'core',
    starterCode: `function pipelineBubble(stages, microbatches) {
  // TODO: idle slots over total slots.
  return 0;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('8 by 8', pipelineBubble(8, 8), 7 / 15);
check('8 by 64', pipelineBubble(8, 64), 7 / 71);
check('one stage', pipelineBubble(1, 8), 0);
return results;`,
    hints: ['Idle slots scale with stages; total slots add microbatches.'],
    solution: `function pipelineBubble(stages, microbatches) {
  if (stages === 1) return 0;
  return (stages - 1) / (microbatches + stages - 1);
}`,
    explanation: 'More microbatches shrink the bubble, paid in activation memory in flight.',
  },
  {
    id: 'dist-choose',
    stepLabel: '90.4',
    group: 'Distributed training step',
    title: 'Choose the parallelism that fits',
    concept: 'Least invasive strategy whose state floor fits the GPU.',
    objective: 'Return data, zero1, zero3 or tensor-pipeline for paramsB, gpus and gpuGB.',
    difficulty: 'core',
    starterCode: `function chooseParallelism(paramsB, gpus, gpuGB) {
  // TODO: replicated, then optimizer-sharded, then fully sharded.
  return 'data';
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('70B on 64', chooseParallelism(70, 64, 80), 'zero3');
check('7B on 8', chooseParallelism(7, 8, 80), 'zero1');
check('small model', chooseParallelism(1, 1, 80), 'data');
check('70B on 8', chooseParallelism(70, 8, 80), 'tensor-pipeline');
return results;`,
    hints: ['ZeRO-1 divides only the 12 optimizer bytes; the other 4 are a floor.'],
    solution: `function chooseParallelism(paramsB, gpus, gpuGB) {
  const total = paramsB * 16;
  if (total <= gpuGB) return 'data';
  if (paramsB * (4 + 12 / gpus) <= gpuGB) return 'zero1';
  if (total / gpus <= gpuGB) return 'zero3';
  return 'tensor-pipeline';
}`,
    explanation: 'Floors decide first; bandwidth domain decides among the layouts that fit.',
  },
  {
    id: 'fed-weighted',
    stepLabel: '92.1',
    group: 'Federated learning step',
    title: 'Sample-weighted averaging',
    description: 'models holds one numeric vector per client and samples each client dataset size. Return the sample-weighted average vector.',
    concept: 'Weighting chooses which objective FedAvg optimises.',
    objective: 'Average client vectors in proportion to dataset size.',
    difficulty: 'warmup',
    starterCode: `function fedWeightedAverage(models, samples) {
  // TODO: weight each client by its share of total samples.
  return models[0];
}`,
    solution: `function fedWeightedAverage(models, samples) {
  const total = samples.reduce((s, n) => s + n, 0);
  return models[0].map((_, d) => models.reduce(
    (s, m, i) => s + (samples[i] / total) * m[d], 0,
  ));
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: JSON.stringify(actual) === JSON.stringify(expected) });
}
check('weighted', fedWeightedAverage([[0, 2], [4, 6]], [1, 3]), [3, 5]);
check('equal models', fedWeightedAverage([[2, 2], [2, 2]], [5, 7]), [2, 2]);
check('one dimensional', fedWeightedAverage([[0], [10]], [3, 1]), [2.5]);
return results;`,
    hints: ['A client with three times the data pulls three times as hard.'],
    explanation: 'Uniform averaging would converge exactly too, but to an equal-client objective instead of the pooled-data one.',
  },
  {
    id: 'fed-local',
    stepLabel: '92.2',
    group: 'Federated learning step',
    title: 'Local steps toward a client optimum',
    description: 'w is the broadcast model, centre the client optimum, curvature its loss curvature, eta the step size, epochs the local step count. Return the locally trained vector.',
    concept: 'Each local step is drift toward the client optimum.',
    objective: 'Run repeated gradient steps on one quadratic client loss.',
    difficulty: 'warmup',
    starterCode: `function fedLocalSteps(w, centre, curvature, eta, epochs) {
  // TODO: repeat the local gradient step epochs times.
  return w;
}`,
    solution: `function fedLocalSteps(w, centre, curvature, eta, epochs) {
  let current = [...w];
  for (let e = 0; e < epochs; e += 1) {
    current = current.map((x, d) => x - eta * curvature * (x - centre[d]));
  }
  return current;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: JSON.stringify(actual) === JSON.stringify(expected) });
}
check('two steps', fedLocalSteps([0, 0], [1, 2], 1, 0.5, 2), [0.75, 1.5]);
check('at centre', fedLocalSteps([1, 2], [1, 2], 2, 0.3, 5), [1, 2]);
check('one step', fedLocalSteps([0], [2], 0.5, 0.4, 1), [0.4]);
return results;`,
    hints: ['Starting at the centre never moves, however many epochs run.'],
    explanation: 'More epochs means more drift: under non-IID data the averaged fixed point moves away from the global optimum.',
  },
  {
    id: 'fed-clip',
    stepLabel: '92.3',
    group: 'Federated learning step',
    title: 'Clip an update to a norm cap',
    description: 'update is one client update vector and clip the maximum allowed norm. Return the update scaled down to the cap when needed, unchanged otherwise.',
    concept: 'Clipping bounds one client influence before noise is added.',
    objective: 'Rescale a vector to a norm cap while preserving direction.',
    difficulty: 'core',
    starterCode: `function fedClip(update, clip) {
  // TODO: scale down only when the norm exceeds the cap.
  return update;
}`,
    solution: `function fedClip(update, clip) {
  const norm = Math.hypot(...update);
  if (norm <= clip) return [...update];
  return update.map((x) => (x * clip) / norm);
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: JSON.stringify(actual) === JSON.stringify(expected) });
}
check('clipped', fedClip([3, 4], 2.5), [1.5, 2]);
check('under cap', fedClip([0.3, 0.4], 2.5), [0.3, 0.4]);
check('negative', fedClip([-6, 8], 5), [-3, 4]);
return results;`,
    hints: ['Direction is preserved; only length changes.'],
    explanation: 'Too small a cap strangles honest updates and biases the fixed point; too large admits more DP noise than needed.',
  },
  {
    id: 'fed-robust',
    stepLabel: '92.4',
    group: 'Federated learning step',
    title: 'Trimmed-mean robust aggregate',
    description: 'updates holds one numeric vector per client and trim how many extreme values to drop from each end of every coordinate. Return the trimmed-mean vector.',
    concept: 'Trimming bounds any single client influence on the aggregate.',
    objective: 'Average updates after dropping coordinate-wise extremes.',
    difficulty: 'core',
    starterCode: `function robustAggregate(updates, trim) {
  // TODO: drop extremes per coordinate, then average survivors.
  return updates[0];
}`,
    solution: `function robustAggregate(updates, trim) {
  return updates[0].map((_, d) => {
    const values = updates.map((u) => u[d]).sort((x, y) => x - y);
    const kept = values.slice(trim, values.length - trim);
    return kept.reduce((s, v) => s + v, 0) / kept.length;
  });
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: JSON.stringify(actual) === JSON.stringify(expected) });
}
check('byzantine trimmed', robustAggregate([[0, 10], [1, 1], [2, 2], [100, 3], [3, 4]], 1), [2, 3]);
check('no trim', robustAggregate([[0], [2], [4]], 0), [2]);
check('huge outlier', robustAggregate([[0], [1], [2], [3], [1000]], 1), [2]);
return results;`,
    hints: ['Sort each coordinate independently; extremes differ per coordinate.'],
    explanation: 'Attack magnitude never enters the surviving coordinates, so damage is bounded where a plain mean breaks without bound.',
  },
  {
    id: 'curate-intersection-size',
    stepLabel: '93.1',
    group: 'Data curation step',
    title: 'Shared shingles between two documents',
    description: 'a and b are arrays of shingle ids, possibly with repeats. Return how many distinct values appear in both.',
    concept: 'Intersection size is the Jaccard numerator; repeats inside one document must not count twice.',
    objective: 'Count distinct shared shingles.',
    difficulty: 'warmup',
    starterCode: `function intersectionSize(a, b) {
  // TODO: repeats in a currently count once per occurrence.
  return a.filter((item) => b.includes(item)).length;
}`,
    solution: `function intersectionSize(a, b) {
  const setB = new Set(b);
  return [...new Set(a)].filter((item) => setB.has(item)).length;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('paraphrase overlap scaled down', intersectionSize([0, 1, 2, 3], [0, 1, 2, 4]), 3);
check('repeats count once', intersectionSize([1, 1, 2], [1, 2, 2]), 2);
check('disjoint documents', intersectionSize([1, 2], [3, 4]), 0);
return results;`,
    hints: ['Deduplicate each side before counting what is shared.'],
    explanation: 'The planted paraphrase shares 70 shingles with its source; that count over the union is the 0.538 Jaccard dedup at 0.8 misses.',
  },
  {
    id: 'curate-union-size',
    stepLabel: '93.2',
    group: 'Data curation step',
    title: 'Distinct shingles in either document',
    description: 'a and b are arrays of shingle ids, possibly with repeats. Return how many distinct values appear in either.',
    concept: 'Union size is the Jaccard denominator; shared shingles belong to it once, not twice.',
    objective: 'Count distinct shingles across both documents.',
    difficulty: 'warmup',
    starterCode: `function unionSize(a, b) {
  // TODO: shared shingles are currently counted in both documents.
  return new Set(a).size + new Set(b).size;
}`,
    solution: `function unionSize(a, b) {
  return new Set([...a, ...b]).size;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: actual === expected });
}
check('overlap counted once', unionSize([0, 1, 2, 3], [0, 1, 2, 4]), 5);
check('identical documents', unionSize([1, 2], [1, 2]), 2);
check('both empty', unionSize([], []), 0);
return results;`,
    hints: ['Merge first, then count distinct values.'],
    explanation: 'Near-duplicates sharing 90 of 100 shingles have union 110, so Jaccard is 90/110 = 0.818, not 0.9.',
  },
  {
    id: 'curate-contaminated-score',
    stepLabel: '93.3',
    group: 'Data curation step',
    title: 'Expected score under contamination',
    description: 'fraction is the share of benchmark items leaked into training and answered from memory; skill is true accuracy on clean items. Return the expected reported score.',
    concept: 'Memorised items contribute their full share; only the clean remainder is discounted by skill.',
    objective: 'Compute the contamination-inflated expected score.',
    difficulty: 'warmup',
    starterCode: `function contaminatedScore(fraction, skill) {
  // TODO: memorised items are currently discounted by skill as well.
  return fraction * skill + (1 - fraction) * skill;
}`,
    solution: `function contaminatedScore(fraction, skill) {
  return fraction + (1 - fraction) * skill;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: Math.abs(actual - expected) < 1e-9 });
}
check('planted benchmark', contaminatedScore(0.3, 0.6), 0.72);
check('no contamination', contaminatedScore(0, 0.6), 0.6);
check('fully leaked', contaminatedScore(1, 0.6), 1);
return results;`,
    hints: ['Split the benchmark into memorised and clean shares before applying skill.'],
    explanation: 'Thirty percent contamination inflates skill 0.600 to 0.720; inflation c(1 - skill) is largest for the weakest model.',
  },
  {
    id: 'curate-tail-retention',
    stepLabel: '93.4',
    group: 'Data curation step',
    title: 'Tail retention after filtering',
    description: 'keptTail and totalTail are tail document counts after and before a quality filter. Return the fraction kept, or null when there were no tail documents.',
    concept: 'Retention with an empty tail is undefined, not 0 or 1; a fabricated rate hides whether the tail existed.',
    objective: 'Compute tail retention with the empty case honest.',
    difficulty: 'core',
    starterCode: `function tailRetention(keptTail, totalTail) {
  // TODO: an empty tail currently reports a fabricated retention.
  return keptTail / Math.max(1, totalTail);
}`,
    solution: `function tailRetention(keptTail, totalTail) {
  return totalTail === 0 ? null : keptTail / totalTail;
}`,
    testCode: `const results = [];
function check(name, actual, expected) {
  results.push({ name, actual, expected, passed: expected === null ? actual === null : Math.abs(actual - expected) < 1e-9 });
}
check('aggressive filter', tailRetention(20, 200), 0.1);
check('mild filter', tailRetention(180, 200), 0.9);
check('no tail documents', tailRetention(0, 0), null);
return results;`,
    hints: ['Check the denominator before dividing; empty means undefined.'],
    explanation: 'Filter threshold 0.7 reaches zero junk by keeping 20 of 200 tail documents: purity bought with 90% of the rare data.',
  },
];
