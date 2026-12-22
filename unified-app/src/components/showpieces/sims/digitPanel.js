import { blend, clamp01 } from './scene.js';

const INKLESS = [0.05, 0.14, 0.24];

// Adds one patch of a picture as small boxes facing +z. Picture values run from -1 to 1.
export function addPatch(boxes, { pixels, patch, centre, pixel, depth, colour, dim = 1 }) {
  pixels.forEach((value, k) => {
    const ink = clamp01((value + 1) / 2);
    boxes.add(
      [
        centre[0] + ((k % patch) - (patch - 1) / 2) * pixel,
        centre[1] - (Math.floor(k / patch) - (patch - 1) / 2) * pixel - pixel * 0.46,
        centre[2] + (ink * depth) / 2,
      ],
      [pixel * 0.92, pixel * 0.92, 0.01 + ink * depth],
      blend(INKLESS, colour, ink * dim),
      ink * dim,
    );
  });
}

// Centre of a patch inside an upright picture whose patches may be pulled `gap` apart.
export function patchCentre({ grid, patch }, position, { centre, pixel, gap = 0 }) {
  const stride = patch * pixel + gap;
  return [
    centre[0] + ((position % grid) - (grid - 1) / 2) * stride, centre[1] - (Math.floor(position / grid) - (grid - 1) / 2) * stride, centre[2],
  ];
}

export function addPicture(boxes, model, picture, options) {
  picture.forEach((pixels, position) => addPatch(boxes, {
    ...options, pixels, patch: model.patch, centre: patchCentre(model, position, options),
  }));
}
