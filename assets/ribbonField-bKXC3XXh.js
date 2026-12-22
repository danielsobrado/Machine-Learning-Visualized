import{a as w,c as y,g as A}from"./terrain-BEtCwYbK.js";const m=28,i=14,T=`#version 300 es
precision highp float;
layout(location = 0) in vec3 aFrom;
layout(location = 1) in vec3 aTo;
layout(location = 2) in vec4 aColour;
layout(location = 3) in vec4 aShape;
uniform mat4 uCamera;
uniform vec2 uViewport;
out vec2 vUv;
out vec4 vColour;
out float vGrown;
vec4 place(float t) {
  vec3 p = mix(aFrom, aTo, t);
  float arch = sin(3.14159265 * t);
  return uCamera * vec4(p + vec3(0.0, aShape.y, aShape.z) * arch, 1.0);
}
void main() {
  float t = float(gl_VertexID >> 1) / ${m}.0;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  vec4 here = place(t);
  vec4 before = place(t - 0.01);
  vec4 after = place(t + 0.01);
  vec2 along = (after.xy / after.w - before.xy / before.w) * uViewport;
  vec2 across = length(along) > 1e-4 ? normalize(vec2(-along.y, along.x)) : vec2(1.0, 0.0);
  here.xy += across * side * aShape.x / uViewport * here.w;
  gl_Position = here;
  vUv = vec2(side, t);
  vColour = aColour;
  vGrown = aShape.w;
}`,x=`#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vColour;
in float vGrown;
uniform float uTime;
out vec4 outColor;
void main() {
  if (vUv.y > vGrown) discard;
  float edge = 1.0 - abs(vUv.x);
  float core = smoothstep(0.0, 0.55, edge);
  float pulse = pow(0.5 + 0.5 * sin((vUv.y * 3.0 - uTime * 1.4) * 6.2831853), 6.0);
  float tip = vGrown < 1.0 ? exp(-(vGrown - vUv.y) * 14.0) : 0.0;
  vec3 color = vColour.rgb * (0.65 + 0.55 * pulse) + vec3(1.0) * (pulse * 0.25 + tip * 0.7) * core;
  outColor = vec4(color, vColour.a * core);
}`;function E(e,s){const a=w(e,T,x),c=new Float32Array(s*i),o=y(e,c.byteLength,e.DYNAMIC_DRAW),t=i*4,l=A(e,[[0,3,o,1,t,0],[1,3,o,1,t,12],[2,4,o,1,t,24],[3,4,o,1,t,40]]);let r=0;return{clear(){r=0},add({from:v,to:f,colour:n,alpha:u=1,width:d,lift:h=0,bow:b=0,grown:p=1}){r>=s||p<=0||(c.set([...v,...f,...n,u,d,h,b,p],r*i),r+=1)},draw(v,{time:f,pixelRatio:n,behind:u=!1}){u?e.disable(e.DEPTH_TEST):e.enable(e.DEPTH_TEST),e.depthMask(!1),e.enable(e.BLEND),e.blendFunc(e.SRC_ALPHA,e.ONE),e.useProgram(a.program),e.uniformMatrix4fv(a.uniform.uCamera,!1,v.matrix),e.uniform2f(a.uniform.uViewport,e.drawingBufferWidth/n,e.drawingBufferHeight/n),e.uniform1f(a.uniform.uTime,f),e.bindBuffer(e.ARRAY_BUFFER,o),e.bufferSubData(e.ARRAY_BUFFER,0,c,0,r*i),e.bindVertexArray(l),e.drawArraysInstanced(e.TRIANGLE_STRIP,0,(m+1)*2,r),e.depthMask(!0)},dispose(){e.deleteProgram(a.program),e.deleteBuffer(o),e.deleteVertexArray(l)}}}export{E as c};
