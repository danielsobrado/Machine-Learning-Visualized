import isolineChunk from './isoline.glsl?raw';
import surfaceChunk from './surface.glsl?raw';
import { hexToRgb } from './glKit.js';

export function withSurface(source, surface, ramp) {
  const chunk = surfaceChunk
    .replace('__WELLS__', surface.wells.length)
    .replace('__RIPPLES__', surface.ripples.length)
    .replace('__STOPS__', ramp.length);
  return source
    .replace('#include surface', chunk)
    .replace('#include isoline', isolineChunk);
}

export function setSurfaceUniforms(gl, uniform, surface, ramp) {
  gl.uniform1f(uniform.uBowl, surface.bowl);
  gl.uniform4fv(uniform.uWells, surface.wells.flat());
  gl.uniform4fv(uniform.uRipples, surface.ripples.flat());
  if (uniform.uRamp) gl.uniform3fv(uniform.uRamp, ramp.flatMap(hexToRgb));
}
