import fragmentTemplate from './terrain.frag.glsl?raw';
import { FULLSCREEN_VERTEX, createProgram } from './glKit.js';
import { setSurfaceUniforms, withSurface } from './surfaceShader.js';

export function createTerrainRenderer(canvas, surface, render) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) return null;

  const { program, uniform } = createProgram(
    gl,
    FULLSCREEN_VERTEX,
    withSurface(fragmentTemplate, surface, render.ramp),
  );
  const vertexArray = gl.createVertexArray();
  gl.useProgram(program);
  gl.bindVertexArray(vertexArray);
  setSurfaceUniforms(gl, uniform, surface, render.ramp);
  gl.uniform1f(uniform.uBands, render.bands);
  gl.uniform1f(uniform.uLinesPerBand, render.linesPerBand);
  gl.uniform1f(uniform.uReliefDepth, render.reliefDepth);

  return {
    draw({ width, height, pixelRatio, range, light, reveal }) {
      const pixelWidth = Math.round(width * pixelRatio);
      const pixelHeight = Math.round(height * pixelRatio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      gl.viewport(0, 0, pixelWidth, pixelHeight);
      gl.uniform2f(uniform.uResolution, pixelWidth, pixelHeight);
      gl.uniform1f(uniform.uPixelRatio, pixelRatio);
      gl.uniform2f(uniform.uRange, range.low, range.high);
      gl.uniform2fv(uniform.uLight, light);
      gl.uniform1f(uniform.uReveal, reveal);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteProgram(program);
      gl.deleteVertexArray(vertexArray);
    },
  };
}
