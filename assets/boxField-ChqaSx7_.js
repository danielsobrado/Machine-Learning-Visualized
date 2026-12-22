import{a as C,c as s,g as A}from"./terrain-BEtCwYbK.js";const p=`#version 300 es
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
}`,E=`#version 300 es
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
}`,u=10,b=[[0,1],[0,-1],[1,1],[1,-1],[2,1],[2,-1]],h=[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]];function N(){return new Float32Array(b.flatMap(([o,i])=>h.flatMap(([a,n])=>{const e=[0,0,0],r=[0,0,0];return e[o]=i>0?1:0,e[(o+1)%3]=a,e[(o+2)%3]=n,r[o]=i,[e[0]-.5,e[1],e[2]-.5,...r]})))}function F(o,i){const a=C(o,p,E),n=s(o,N()),e=new Float32Array(i*u),r=s(o,e.byteLength,o.DYNAMIC_DRAW),l=u*4,f=A(o,[[0,3,n,0,24,0],[1,3,n,0,24,12],[2,3,r,1,l,0],[3,3,r,1,l,12],[4,4,r,1,l,24]]);let c=0;return{clear(){c=0},add(t,m,d,y){const v=c*u;e.set(t,v),e.set(m,v+3),e.set(d,v+6),e[v+9]=y,c+=1},draw(t){o.enable(o.DEPTH_TEST),o.depthMask(!0),o.disable(o.BLEND),o.useProgram(a.program),o.uniformMatrix4fv(a.uniform.uCamera,!1,t.matrix),o.uniform3fv(a.uniform.uEye,t.eye),o.bindBuffer(o.ARRAY_BUFFER,r),o.bufferSubData(o.ARRAY_BUFFER,0,e,0,c*u),o.bindVertexArray(f),o.drawArraysInstanced(o.TRIANGLES,0,36,c)},dispose(){o.deleteProgram(a.program),[n,r].forEach(t=>o.deleteBuffer(t)),o.deleteVertexArray(f)}}}export{F as c};
