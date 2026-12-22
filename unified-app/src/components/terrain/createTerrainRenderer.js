import fragmentTemplate from './terrain.frag.glsl?raw';

const VERTEX_SHADER = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const UNIFORMS = [
  'uResolution', 'uPixelRatio', 'uBowl', 'uWells', 'uRipples', 'uRamp',
  'uRange', 'uLight', 'uBands', 'uLinesPerBand', 'uReveal', 'uReliefDepth',
];

function hexToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

export function createTerrainRenderer(canvas, surface, render) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) return null;

  const fragmentSource = fragmentTemplate
    .replace('__WELLS__', surface.wells.length)
    .replace('__RIPPLES__', surface.ripples.length)
    .replace('__STOPS__', render.ramp.length);
  const program = gl.createProgram();
  const shaders = [
    compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER),
    compile(gl, gl.FRAGMENT_SHADER, fragmentSource),
  ];
  shaders.forEach((shader) => gl.attachShader(program, shader));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('Terrain shader failed:', gl.getShaderInfoLog(shaders[1]) || gl.getProgramInfoLog(program));
    return null;
  }

  const uniform = Object.fromEntries(
    UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]),
  );
  const vertexArray = gl.createVertexArray();
  gl.useProgram(program);
  gl.bindVertexArray(vertexArray);
  gl.uniform1f(uniform.uBowl, surface.bowl);
  gl.uniform4fv(uniform.uWells, surface.wells.flat());
  gl.uniform4fv(uniform.uRipples, surface.ripples.flat());
  gl.uniform3fv(uniform.uRamp, render.ramp.flatMap(hexToRgb));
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
      shaders.forEach((shader) => gl.deleteShader(shader));
      gl.deleteProgram(program);
      gl.deleteVertexArray(vertexArray);
    },
  };
}
