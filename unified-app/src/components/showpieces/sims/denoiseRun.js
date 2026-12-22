import asset from '../assets/mini-sd3.json';
import { createJointDiffusion } from './jointDiffusionModel.js';

export const jointModel = createJointDiffusion(asset);
export const modelParameters = asset.parameters;

/*
 * Clock and controls shared by the lessons that watch the miniature SD3 paint a digit.
 * Parameters used: word and guidance. The action draws new starting noise.
 */
export function createDenoiseRun(config, initialParams) {
  let params = initialParams;
  let { seed } = config;
  let run;
  let time = 0;
  const begin = () => {
    run = jointModel.startRun({ word: params.word, guidance: params.guidance ?? config.guidance, steps: config.steps, seed });
    time = 0;
  };
  begin();
  return {
    time: () => time,
    params: () => params,
    frame: (step = Math.floor(time + 1e-6)) => run.frame(step),
    // Attention from one token to another, averaged over the heads.
    attention: (layer, target, source) => (
      run.frame(Math.floor(time + 1e-6)).attention[layer].reduce((sum, head) => sum + head[target][source], 0) / jointModel.heads
    ),
    controls: {
      setParams(next) {
        const changed = next.word !== params.word || next.guidance !== params.guidance;
        params = next;
        if (changed) begin();
      },
      act() {
        seed += 1;
        begin();
      },
      restart() { time = 0; },
      finish() { time = config.steps; },
      progress: () => time / config.steps,
      seek(fraction) { time = fraction * config.steps; },
    },
    advance(seconds) {
      time = Math.min(config.steps, time + (seconds * config.steps) / config.seconds);
      return time < config.steps;
    },
  };
}
