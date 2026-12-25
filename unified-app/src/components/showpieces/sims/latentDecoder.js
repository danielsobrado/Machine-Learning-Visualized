/*
 * Compatibility shim: the decoder and neighbour vote now live in the
 * lesson's own model (animations/diffusion-vae/diffusionVaeModel.js), which
 * the lesson, this showpiece and the tests all import. These names remain
 * for the shared showpiece test that imports them from here.
 */
import { createDecoder, neighbourVote } from '../../../animations/diffusion-vae/diffusionVaeModel.js';

export const createLatentDecoder = createDecoder;

export function neighbourLabel(point, means, labels, neighbours) {
  return neighbourVote(point, means, labels, neighbours).label;
}
