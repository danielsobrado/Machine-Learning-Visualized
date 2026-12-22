import{a as b,c as M,g as y}from"./terrain-BEtCwYbK.js";const B=`#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aLevel;
uniform mat4 uCamera;
out vec3 vNormal;
out vec2 vPlace;
out float vLevel;
out float vTone;
void main() {
  gl_Position = uCamera * vec4(aPosition, 1.0);
  vNormal = aNormal;
  vPlace = aPosition.xz;
  vLevel = aLevel.x;
  vTone = aLevel.y;
}`,H=`#version 300 es
precision highp float;
in vec3 vNormal;
in vec2 vPlace;
in float vLevel;
in float vTone;
uniform vec3 uLow;
uniform vec3 uMiddle;
uniform vec3 uHigh;
uniform vec3 uNight;
uniform vec2 uHalf;
uniform float uBands;
uniform float uGround;
uniform float uPixelRatio;
out vec4 outColor;
void main() {
  float lit = clamp(dot(normalize(vNormal), normalize(vec3(-0.45, 0.8, 0.45))), 0.0, 1.0);
  vec3 color = vTone < 0.5 ? mix(uLow, uMiddle, vTone * 2.0) : mix(uMiddle, uHigh, vTone * 2.0 - 1.0);
  color *= mix(uGround, 1.0, smoothstep(0.0, 0.3, vLevel));
  color *= 0.35 + 0.75 * lit;
  float bands = vLevel * uBands;
  float line = 1.0 - smoothstep(0.0, uPixelRatio, abs(fract(bands - 0.5) - 0.5) / max(fwidth(bands), 1e-5));
  color += vec3(0.6, 0.85, 1.0) * line * 0.22;
  vec2 edge = smoothstep(vec2(0.0), uHalf * 0.12, uHalf - abs(vPlace));
  outColor = vec4(mix(uNight, color, edge.x * edge.y), 1.0);
}`,E=8;function F(e,{columns:r,rows:f,halfX:s,halfZ:d,relief:l}){const i=b(e,B,H),x=new Float32Array(r*f*E),v=M(e,x.byteLength,e.DYNAMIC_DRAW),h=new Uint32Array((r-1)*(f-1)*6);let N=0;for(let n=0;n<f-1;n+=1)for(let u=0;u<r-1;u+=1){const o=n*r+u;h.set([o,o+r,o+1,o+1,o+r,o+r+1],N),N+=6}const R=M(e,h,e.STATIC_DRAW,e.ELEMENT_ARRAY_BUFFER),A=E*4,T=y(e,[[0,3,v,0,A,0],[1,3,v,0,A,12],[2,2,v,0,A,24]],R);return{load(n,u=n){const o=(t,a)=>n[Math.min(f-1,Math.max(0,t))*r+Math.min(r-1,Math.max(0,a))],m=2*s/(r-1),c=2*d/(f-1);for(let t=0;t<f;t+=1)for(let a=0;a<r;a+=1){const p=(o(t,a+1)-o(t,a-1))*l/(2*m),P=(o(t+1,a)-o(t-1,a))*l/(2*c),L=o(t,a);x.set([a*m-s,L*l,t*c-d,-p,1,-P,L,u[t*r+a]],(t*r+a)*E)}e.bindBuffer(e.ARRAY_BUFFER,v),e.bufferSubData(e.ARRAY_BUFFER,0,x)},draw(n,{low:u,middle:o,high:m,night:c,bands:t,pixelRatio:a,ground:p=1}){e.enable(e.DEPTH_TEST),e.depthMask(!0),e.disable(e.BLEND),e.useProgram(i.program),e.uniformMatrix4fv(i.uniform.uCamera,!1,n.matrix),e.uniform3fv(i.uniform.uLow,u),e.uniform3fv(i.uniform.uMiddle,o),e.uniform3fv(i.uniform.uHigh,m),e.uniform3fv(i.uniform.uNight,c),e.uniform2f(i.uniform.uHalf,s,d),e.uniform1f(i.uniform.uBands,t),e.uniform1f(i.uniform.uGround,p),e.uniform1f(i.uniform.uPixelRatio,a),e.bindVertexArray(T),e.drawElements(e.TRIANGLES,h.length,e.UNSIGNED_INT,0)},dispose(){e.deleteProgram(i.program),[v,R].forEach(n=>e.deleteBuffer(n)),e.deleteVertexArray(T)}}}export{F as c};
