import {
  alphaBarGrid, ddimStep, gaussianPoints, COMPONENTS, COMPONENT_STD, posteriorMeanX0,
} from '../../../animations/diffusion-sampling/diffusionSamplingModel.js';

const DDIM_ETA = { ddim: 0, ddpm: 1 };

// Straight-line schedule: x = (1 - t) * clean + t * noise, rescaled to reuse the same exact denoiser.
function flowStep(x, moment, next) {
  const length = Math.hypot(1 - moment, moment);
  const alphaBar = Math.min(1 - 1e-6, Math.max(1e-6, ((1 - moment) / length) ** 2));
  const { mean } = posteriorMeanX0(x.map((value) => value / length), alphaBar);
  return x.map((value, axis) => value + ((next - moment) * (value - mean[axis])) / moment);
}

export function samplePaths({ method, steps, count, seed }) {
  const starts = gaussianPoints(count, seed);
  if (method === 'flow') {
    return starts.map((start) => {
      const path = [start];
      for (let step = 0; step < steps; step += 1) path.push(flowStep(path.at(-1), 1 - step / steps, 1 - (step + 1) / steps));
      return path;
    });
  }
  const levels = alphaBarGrid(steps);
  const shakes = gaussianPoints(count * steps, seed + 1);
  return starts.map((start, index) => {
    const path = [start];
    for (let step = 0; step < steps; step += 1) {
      path.push(ddimStep(path.at(-1), levels[step], levels[step + 1], DDIM_ETA[method], shakes[index * steps + step]).next);
    }
    return path;
  });
}

const nearestDistance = (point) => Math.min(...COMPONENTS.map(({ mean }) => Math.hypot(point[0] - mean[0], point[1] - mean[1])));

// Share of samples inside the region that holds 95% of the real data.
export const landedShare = (points) => points.filter((point) => nearestDistance(point) < COMPONENT_STD * 2.448).length / points.length;

export const averageLength = (paths) => paths.reduce((sum, path) => (
  sum + path.slice(1).reduce((inner, [x, y], index) => inner + Math.hypot(x - path[index][0], y - path[index][1]), 0)
), 0) / paths.length;
