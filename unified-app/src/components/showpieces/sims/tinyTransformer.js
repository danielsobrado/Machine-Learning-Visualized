import { decodeTensor } from './asset.js';

const NORM_EPSILON = 1e-5;

export function layerNorm(x, gain, bias) {
  const mean = x.reduce((sum, value) => sum + value, 0) / x.length;
  const variance = x.reduce((sum, value) => sum + (value - mean) ** 2, 0) / x.length;
  const scale = 1 / Math.sqrt(variance + NORM_EPSILON);
  return x.map((value, index) => (value - mean) * scale * gain[index] + bias[index]);
}

// Weights are stored row-major as [outputs, inputs].
export function linear(x, weight, bias = null) {
  const outputs = weight.length / x.length;
  const out = new Float32Array(outputs);
  for (let row = 0; row < outputs; row += 1) {
    let sum = bias ? bias[row] : 0;
    for (let column = 0; column < x.length; column += 1) sum += weight[row * x.length + column] * x[column];
    out[row] = sum;
  }
  return out;
}

export function softmax(values) {
  const top = Math.max(...values);
  const raised = values.map((value) => Math.exp(value - top));
  const total = raised.reduce((sum, value) => sum + value, 0);
  return raised.map((value) => value / total);
}

// Pre-norm transformer with learned positions. A causal model lets tokens look only at earlier ones.
export function createTransformer({ width, heads, layers, weights: packed }, { causal }) {
  const weights = Object.fromEntries(Object.entries(packed).map(([name, tensor]) => [name, decodeTensor(tensor)]));
  const headWidth = width / heads;

  const attend = (states, prefix) => {
    const project = (name) => states.map((state) => linear(state, weights[`${prefix}.${name}.weight`]));
    const [queries, keys, values] = [project('query'), project('key'), project('value')];
    const attention = Array.from({ length: heads }, () => []);
    const mixed = states.map((_, target) => {
      const joined = new Float32Array(width);
      for (let head = 0; head < heads; head += 1) {
        const offset = head * headWidth;
        const scores = Array.from({ length: causal ? target + 1 : states.length }, (__, source) => {
          let score = 0;
          for (let k = offset; k < offset + headWidth; k += 1) score += queries[target][k] * keys[source][k];
          return score / Math.sqrt(headWidth);
        });
        const row = softmax(scores);
        attention[head].push(row);
        row.forEach((weight, source) => {
          for (let k = offset; k < offset + headWidth; k += 1) joined[k] += weight * values[source][k];
        });
      }
      return linear(joined, weights[`${prefix}.out.weight`]);
    });
    return { attention, mixed };
  };

  return (tokens) => {
    let states = tokens.map((token, position) => (
      Float32Array.from({ length: width }, (_, k) => (
        weights['token.weight'][token * width + k] + weights['position.weight'][position * width + k]
      ))
    ));
    const residuals = [states];
    const attention = [];
    for (let layer = 0; layer < layers; layer += 1) {
      const prefix = `blocks.${layer}`;
      const norm = (name, state) => layerNorm(state, weights[`${prefix}.${name}.weight`], weights[`${prefix}.${name}.bias`]);
      const result = attend(states.map((state) => norm('norm1', state)), prefix);
      attention.push(result.attention);
      states = states.map((state, token) => {
        const middle = state.map((value, k) => value + result.mixed[token][k]);
        const raised = linear(norm('norm2', middle), weights[`${prefix}.up.weight`], weights[`${prefix}.up.bias`]);
        const lowered = linear(
          raised.map((value) => Math.max(0, value)),
          weights[`${prefix}.down.weight`],
          weights[`${prefix}.down.bias`],
        );
        return middle.map((value, k) => value + lowered[k]);
      });
      residuals.push(states);
    }
    const logits = states.map((state) => (
      linear(layerNorm(state, weights['norm.weight'], weights['norm.bias']), weights['unembed.weight'])
    ));
    return { residuals, attention, logits };
  };
}
