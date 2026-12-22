import{a as w,c as p,g as x}from"./terrain-BEtCwYbK.js";const T=`#version 300 es
precision highp float;
layout(location = 0) in vec4 aFrom;
layout(location = 1) in vec4 aTo;
layout(location = 2) in vec3 aColour;
uniform mat4 uCamera;
uniform vec2 uViewport;
uniform float uWidth;
uniform float uTime;
uniform float uTail;
uniform float uFaint;
out float vGlow;
out vec3 vColour;
out float vSide;
void main() {
  float along = float(gl_VertexID & 1);
  float side = float(gl_VertexID >> 1) * 2.0 - 1.0;
  float reached = clamp((uTime - aFrom.w) / max(aTo.w - aFrom.w, 1e-5), 0.0, 1.0);
  vec4 head = mix(aFrom, aTo, reached);
  vec4 a = uCamera * vec4(aFrom.xyz, 1.0);
  vec4 b = uCamera * vec4(head.xyz, 1.0);
  vec2 direction = (b.xy / b.w - a.xy / a.w) * uViewport;
  vec2 across = length(direction) > 1e-4 ? normalize(vec2(-direction.y, direction.x)) : vec2(0.0);
  vec4 position = along > 0.5 ? b : a;
  position.xy += across * side * uWidth / uViewport * position.w * 2.0;
  gl_Position = reached > 0.0 ? position : vec4(2.0, 2.0, 2.0, 1.0);
  float age = uTime - mix(aFrom.w, head.w, along);
  vGlow = uFaint + (1.0 - uFaint) * pow(clamp(1.0 - age / uTail, 0.0, 1.0), 1.6);
  vColour = aColour;
  vSide = side;
}`,A=`#version 300 es
precision highp float;
in float vGlow;
in vec3 vColour;
in float vSide;
out vec4 outColor;
void main() {
  float core = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
  outColor = vec4(vColour, vGlow * core * 0.85);
}`,l=11;function C(o,i){const a=w(o,T,A),e=p(o,i*l*4,o.DYNAMIC_DRAW),c=l*4,f=x(o,[[0,4,e,1,c,0],[1,4,e,1,c,16],[2,3,e,1,c,32]]);let m=0;return{load(d,s){const v=d.reduce((n,{points:h})=>n+h.length-1,0),r=new Float32Array(v*l);let t=0;d.forEach(({points:n,colour:h})=>{for(let u=0;u<n.length-1;u+=1)r.set(n[u],t),r[t+3]=s[u],r.set(n[u+1],t+4),r[t+7]=s[u+1],r.set(h,t+8),t+=l}),m=v,o.bindBuffer(o.ARRAY_BUFFER,e),o.bufferSubData(o.ARRAY_BUFFER,0,r)},draw(d,{time:s,tail:v,pixelRatio:r,width:t=1.5,faint:n=.16}){o.enable(o.DEPTH_TEST),o.depthMask(!1),o.enable(o.BLEND),o.blendFunc(o.SRC_ALPHA,o.ONE),o.useProgram(a.program),o.uniformMatrix4fv(a.uniform.uCamera,!1,d.matrix),o.uniform2f(a.uniform.uViewport,o.drawingBufferWidth,o.drawingBufferHeight),o.uniform1f(a.uniform.uWidth,t*r),o.uniform1f(a.uniform.uTime,s),o.uniform1f(a.uniform.uTail,v),o.uniform1f(a.uniform.uFaint,n),o.bindVertexArray(f),o.drawArraysInstanced(o.TRIANGLE_STRIP,0,4,m),o.depthMask(!0)},dispose(){o.deleteProgram(a.program),o.deleteBuffer(e),o.deleteVertexArray(f)}}}function y({points:o},i,a){let e=0;for(;e<i.length-2&&i[e+1]<=a;)e+=1;const c=Math.min(1,Math.max(0,(a-i[e])/(i[e+1]-i[e])));return o[e].map((f,m)=>f+(o[e+1][m]-f)*c)}export{C as c,y as p};
