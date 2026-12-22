import{a as R,c as T,g as v}from"./terrain-BEtCwYbK.js";const _=`#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aColour;
uniform mat4 uCamera;
uniform float uSize;
out vec3 vColour;
flat out int vRow;
out float vNear;
void main() {
  gl_Position = uCamera * vec4(aPosition, 1.0);
  gl_PointSize = uSize / gl_Position.w;
  vColour = aColour;
  vRow = gl_VertexID;
  vNear = gl_Position.w;
}`,x=e=>`#version 300 es
precision highp float;
precision highp sampler2D;
in vec3 vColour;
flat in int vRow;
in float vNear;
uniform sampler2D uImages;
uniform vec2 uFog;
out vec4 outColor;
float ink(ivec2 cell) {
  if (min(cell.x, cell.y) < 0 || max(cell.x, cell.y) >= ${e}) return 0.0;
  return texelFetch(uImages, ivec2(cell.y * ${e} + cell.x, vRow), 0).r;
}
void main() {
  vec2 p = gl_PointCoord * ${e}.0 - 0.5;
  ivec2 cell = ivec2(floor(p));
  vec2 f = smoothstep(0.0, 1.0, fract(p));
  float value = mix(
    mix(ink(cell), ink(cell + ivec2(1, 0)), f.x),
    mix(ink(cell + ivec2(0, 1)), ink(cell + ivec2(1, 1)), f.x), f.y);
  float body = smoothstep(0.34, 0.52, value);
  if (body < 0.04) discard;
  float haze = 1.0 - smoothstep(uFog.x, uFog.y, vNear);
  outColor = vec4(vColour * (0.40 + 0.75 * haze) * (0.75 + 0.35 * value), body);
}`;function p(e,{side:u,count:i}){const r=R(e,_,x(u)),c=new Float32Array(i*3),f=new Float32Array(i*3),s=T(e,c.byteLength,e.DYNAMIC_DRAW),E=T(e,f.byteLength,e.DYNAMIC_DRAW),m=v(e,[[0,3,s],[1,3,E]]),n=e.createTexture();return e.bindTexture(e.TEXTURE_2D,n),[e.TEXTURE_MIN_FILTER,e.TEXTURE_MAG_FILTER].forEach(o=>e.texParameteri(e.TEXTURE_2D,o,e.NEAREST)),[e.TEXTURE_WRAP_S,e.TEXTURE_WRAP_T].forEach(o=>e.texParameteri(e.TEXTURE_2D,o,e.CLAMP_TO_EDGE)),{positions:c,setColours(o){o.forEach((t,a)=>f.set(t,a*3)),e.bindBuffer(e.ARRAY_BUFFER,E),e.bufferSubData(e.ARRAY_BUFFER,0,f)},setPictures(o){const t=Uint8Array.from(o,a=>Math.round(Math.min(1,Math.max(0,a))*255));e.bindTexture(e.TEXTURE_2D,n),e.pixelStorei(e.UNPACK_ALIGNMENT,1),e.texImage2D(e.TEXTURE_2D,0,e.R8,u*u,i,0,e.RED,e.UNSIGNED_BYTE,t)},draw(o,{size:t,fog:a}){e.enable(e.DEPTH_TEST),e.depthMask(!0),e.enable(e.BLEND),e.blendFunc(e.SRC_ALPHA,e.ONE_MINUS_SRC_ALPHA),e.useProgram(r.program),e.activeTexture(e.TEXTURE0),e.bindTexture(e.TEXTURE_2D,n),e.uniform1i(r.uniform.uImages,0),e.uniformMatrix4fv(r.uniform.uCamera,!1,o.matrix),e.uniform1f(r.uniform.uSize,t),e.uniform2f(r.uniform.uFog,...a),e.bindBuffer(e.ARRAY_BUFFER,s),e.bufferSubData(e.ARRAY_BUFFER,0,c),e.bindVertexArray(m),e.drawArrays(e.POINTS,0,i)},dispose(){e.deleteProgram(r.program),[s,E].forEach(o=>e.deleteBuffer(o)),e.deleteVertexArray(m),e.deleteTexture(n)}}}export{p as c};
