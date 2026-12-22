// Exact denoiser for data made of `samples`, each blurred by a Gaussian of width `bandwidth`.
export function denoise([x, y], alphaBar, samples, bandwidth) {
  const signal = Math.sqrt(alphaBar);
  const spread = alphaBar * bandwidth ** 2 + 1 - alphaBar;
  const gain = (signal * bandwidth ** 2) / spread;
  const logits = samples.map(([sx, sy]) => -((x - signal * sx) ** 2 + (y - signal * sy) ** 2) / (2 * spread));
  const top = Math.max(...logits);
  let total = 0;
  let meanX = 0;
  let meanY = 0;
  logits.forEach((logit, index) => {
    const weight = Math.exp(logit - top);
    total += weight;
    meanX += weight * samples[index][0];
    meanY += weight * samples[index][1];
  });
  meanX /= total;
  meanY /= total;
  return [meanX + gain * (x - signal * meanX), meanY + gain * (y - signal * meanY)];
}

export function deterministicStep(point, alphaBar, nextAlphaBar, samples, bandwidth) {
  const clean = denoise(point, alphaBar, samples, bandwidth);
  return point.map((value, axis) => {
    const noise = (value - Math.sqrt(alphaBar) * clean[axis]) / Math.sqrt(1 - alphaBar);
    return Math.sqrt(nextAlphaBar) * clean[axis] + Math.sqrt(1 - nextAlphaBar) * noise;
  });
}

// Alpha-bar at each sampler step, from the noisiest timestep down to clean data.
export function samplerAlphas(alphaBars, steps) {
  const last = alphaBars.length - 1;
  return Array.from({ length: steps + 1 }, (_, step) => {
    const alphaBar = alphaBars[Math.round(last * (1 - step / steps))];
    return Math.min(1, Math.max(1e-5, alphaBar));
  });
}
