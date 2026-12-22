import{a as T,c as w,g as A,j as y}from"./terrain-BK6Jtc7b.js";const m=28,c=14,B=`#version 300 es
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
}`,E=`#version 300 es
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
}`;function S(e,r){const a=T(e,B,E),o=new Float32Array(r*c),t=w(e,o.byteLength,e.DYNAMIC_DRAW),i=c*4,s=A(e,[[0,3,t,1,i,0],[1,3,t,1,i,12],[2,4,t,1,i,24],[3,4,t,1,i,40]]);let n=0;return{clear(){n=0},add({from:u,to:v,colour:f,alpha:l=1,width:p,lift:h=0,bow:b=0,grown:d=1}){n>=r||d<=0||(o.set([...u,...v,...f,l,p,h,b,d],n*c),n+=1)},draw(u,{time:v,pixelRatio:f,behind:l=!1}){l?e.disable(e.DEPTH_TEST):e.enable(e.DEPTH_TEST),e.depthMask(!1),e.enable(e.BLEND),e.blendFunc(e.SRC_ALPHA,e.ONE),e.useProgram(a.program),e.uniformMatrix4fv(a.uniform.uCamera,!1,u.matrix),e.uniform2f(a.uniform.uViewport,e.drawingBufferWidth/f,e.drawingBufferHeight/f),e.uniform1f(a.uniform.uTime,v),e.bindBuffer(e.ARRAY_BUFFER,t),e.bufferSubData(e.ARRAY_BUFFER,0,o,0,n*c),e.bindVertexArray(s),e.drawArraysInstanced(e.TRIANGLE_STRIP,0,(m+1)*2,n),e.depthMask(!0)},dispose(){e.deleteProgram(a.program),e.deleteBuffer(t),e.deleteVertexArray(s)}}}const R=e=>Math.min(1,Math.max(0,e)),_=e=>{const r=R(e);return r*r*(3-2*r)},F=(e,r,a)=>e.map((o,t)=>o+(r[t]-o)*a);function U(e){return Object.fromEntries(Object.entries(e).map(([r,a])=>[r,y(a)]))}function I(e,r){e.viewport(0,0,e.drawingBufferWidth,e.drawingBufferHeight),e.depthMask(!0),e.clearColor(...r,1),e.clear(e.COLOR_BUFFER_BIT|e.DEPTH_BUFFER_BIT)}function P(e,{width:r,height:a,pixelRatio:o}){e.setTransform(o,0,0,o,0,0),e.clearRect(0,0,r,a),e.globalAlpha=1,e.textAlign="center",e.textBaseline="middle"}function V(e,r,a,o,{font:t,colour:i,night:s,alpha:n=1}){e.globalAlpha=n,e.font=t,e.lineJoin="round",e.lineWidth=4,e.strokeStyle=s,e.strokeText(r,a,o),e.fillStyle=i,e.fillText(r,a,o),e.globalAlpha=1}export{I as a,P as b,F as c,R as d,S as e,V as f,U as r,_ as s};
