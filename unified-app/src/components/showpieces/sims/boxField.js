import { createBuffer, createProgram, createVertexArray } from '../../terrain/glKit.js';

const BOX_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aCorner;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aBase;
layout(location = 3) in vec3 aSize;
layout(location = 4) in vec4 aColour;
uniform mat4 uCamera;
out vec3 vWorld;
out vec3 vNormal;
out vec4 vColour;
out float vLift;
void main() {
  vWorld = aBase + aCorner * aSize;
  vNormal = aNormal * vec3(1.0, aSize.y < 0.0 ? -1.0 : 1.0, 1.0);
  vColour = aColour;
  vLift = aCorner.y;
  gl_Position = uCamera * vec4(vWorld, 1.0);
}`;

const BOX_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
in vec4 vColour;
in float vLift;
uniform vec3 uEye;
out vec4 outColor;
void main() {
  vec3 light = normalize(vec3(-0.45, 0.85, 0.5));
  vec3 view = normalize(uEye - vWorld);
  float lit = max(0.0, dot(vNormal, light));
  float shine = pow(max(0.0, dot(reflect(-light, vNormal), view)), 24.0);
  float rim = pow(1.0 - max(0.0, dot(vNormal, view)), 3.0);
  vec3 color = vColour.rgb * (0.24 + 0.62 * lit + 0.30 * vLift * vColour.a);
  color += vColour.rgb * (vColour.a * 0.45 + rim * 0.25) + vec3(shine * 0.18);
  outColor = vec4(color, 1.0);
}`;

const FLOATS = 10;
const FACES = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]];
const QUAD = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];

// Unit cube centred on x and z, standing on y = 0.
function cubeVertices() {
  return new Float32Array(FACES.flatMap(([axis, sign]) => QUAD.flatMap(([u, v]) => {
    const corner = [0, 0, 0];
    const normal = [0, 0, 0];
    corner[axis] = sign > 0 ? 1 : 0;
    corner[(axis + 1) % 3] = u;
    corner[(axis + 2) % 3] = v;
    normal[axis] = sign;
    return [corner[0] - 0.5, corner[1], corner[2] - 0.5, ...normal];
  })));
}

export function createBoxField(gl, capacity) {
  const box = createProgram(gl, BOX_VERTEX, BOX_FRAGMENT);
  const cube = createBuffer(gl, cubeVertices());
  const data = new Float32Array(capacity * FLOATS);
  const buffer = createBuffer(gl, data.byteLength, gl.DYNAMIC_DRAW);
  const stride = FLOATS * 4;
  const vertexArray = createVertexArray(gl, [
    [0, 3, cube, 0, 24, 0],
    [1, 3, cube, 0, 24, 12],
    [2, 3, buffer, 1, stride, 0],
    [3, 3, buffer, 1, stride, 12],
    [4, 4, buffer, 1, stride, 24],
  ]);
  let count = 0;

  return {
    clear() { count = 0; },
    add(base, size, colour, glow) {
      const offset = count * FLOATS;
      data.set(base, offset);
      data.set(size, offset + 3);
      data.set(colour, offset + 6);
      data[offset + 9] = glow;
      count += 1;
    },
    draw(view) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.useProgram(box.program);
      gl.uniformMatrix4fv(box.uniform.uCamera, false, view.matrix);
      gl.uniform3fv(box.uniform.uEye, view.eye);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * FLOATS);
      gl.bindVertexArray(vertexArray);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, count);
    },
    dispose() {
      gl.deleteProgram(box.program);
      [cube, buffer].forEach((item) => gl.deleteBuffer(item));
      gl.deleteVertexArray(vertexArray);
    },
  };
}
