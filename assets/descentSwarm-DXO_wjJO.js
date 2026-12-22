import{m as k,h as I,j as N,a as M,w as W,c as T,g as D,s as X,i as $,n as Y,e as j,b as q}from"./terrain-BK6Jtc7b.js";import{c as J}from"./camera-CXRagaB8.js";const K=`#version 300 es
precision highp float;
#include surface
layout(location = 0) in vec2 aPosition;
uniform mat4 uCamera;
uniform float uRelief;
out vec2 vPosition;
void main() {
  vPosition = aPosition;
  float height = (surfaceAt(aPosition).x - uRange.x) / (uRange.y - uRange.x);
  gl_Position = uCamera * vec4(aPosition.x, height * uRelief, -aPosition.y, 1.0);
}`,Q=`#version 300 es
precision highp float;
#include surface
#include isoline
in vec2 vPosition;
uniform vec3 uNight;
uniform float uRelief;
uniform float uAspect;
uniform float uPixelRatio;
out vec4 outColor;
void main() {
  vec3 surface = surfaceAt(vPosition);
  float span = uRange.y - uRange.x;
  float height = clamp((surface.x - uRange.x) / span, 0.0, 1.0);
  vec3 normal = normalize(vec3(-surface.yz * uRelief / span, 1.0));
  vec3 light = normalize(vec3(-0.55, 0.6, 0.7));
  float lit = clamp(dot(normal, light), 0.0, 1.0);
  vec3 color = rampAt(1.0 - height) * (0.35 + 0.95 * lit);
  float bands = height * 14.0;
  float line = isoline(bands, 1.1 * uPixelRatio);
  color += vec3(0.45, 0.78, 0.95) * line * (0.10 + 0.32 * lit);
  float rim = pow(1.0 - normal.z, 2.0);
  color += vec3(0.20, 0.45, 0.62) * rim * 0.35;
  vec2 edge = smoothstep(vec2(0.0), vec2(0.22), vec2(uAspect, 1.0) - abs(vPosition));
  outColor = vec4(mix(uNight, color, edge.x * edge.y), 1.0);
}`,Z=`#version 300 es
precision highp float;
layout(location = 0) in vec4 aFrom;
layout(location = 1) in vec4 aTo;
layout(location = 2) in float aGold;
uniform mat4 uCamera;
uniform vec2 uViewport;
uniform float uWidth;
uniform float uTime;
uniform float uTail;
out float vGlow;
out float vGold;
out float vSide;
vec4 place(vec4 p) { return uCamera * vec4(p.x, p.z + 0.006, -p.y, 1.0); }
void main() {
  float along = float(gl_VertexID & 1);
  float side = float(gl_VertexID >> 1) * 2.0 - 1.0;
  float reached = clamp(uTime - aFrom.w, 0.0, 1.0);
  vec4 head = mix(aFrom, aTo, reached);
  vec4 a = place(aFrom);
  vec4 b = place(head);
  vec2 direction = (b.xy / b.w - a.xy / a.w) * uViewport;
  vec2 across = length(direction) > 1e-4 ? normalize(vec2(-direction.y, direction.x)) : vec2(0.0);
  vec4 position = along > 0.5 ? b : a;
  position.xy += across * side * uWidth / uViewport * position.w * 2.0;
  gl_Position = reached > 0.0 ? position : vec4(2.0, 2.0, 2.0, 1.0);
  float age = uTime - mix(aFrom.w, head.w, along);
  vGlow = 0.16 + 0.84 * pow(clamp(1.0 - age / uTail, 0.0, 1.0), 1.6);
  vGold = aGold;
  vSide = side;
}`,g=`#version 300 es
precision highp float;
in float vGlow;
in float vGold;
in float vSide;
uniform vec3 uGold;
uniform vec3 uIce;
out vec4 outColor;
void main() {
  float core = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
  outColor = vec4(mix(uIce, uGold, vGold), vGlow * core * 0.85);
}`,ee=`#version 300 es
precision highp float;
layout(location = 0) in vec4 aHead;
uniform mat4 uCamera;
uniform float uSize;
out float vGold;
void main() {
  gl_Position = uCamera * vec4(aHead.x, aHead.z + 0.012, -aHead.y, 1.0);
  gl_PointSize = uSize / gl_Position.w;
  vGold = aHead.w;
}`,oe=`#version 300 es
precision highp float;
in float vGold;
uniform vec3 uGold;
uniform vec3 uIce;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.22, 0.34, r);
  float halo = pow(max(0.0, 1.0 - r), 2.4) * 0.55;
  vec3 color = mix(uIce, uGold, vGold);
  outColor = vec4(mix(color, vec3(1.0), core * 0.65), core + halo);
}`,w=9;function te([e,o],h){const l=new Float32Array(e*o*2),f=new Uint32Array((e-1)*(o-1)*6);let m=0;for(let i=0;i<o;i+=1)for(let r=0;r<e;r+=1){const a=i*e+r;l[a*2]=(r/(e-1)*2-1)*h,l[a*2+1]=i/(o-1)*2-1,i<o-1&&r<e-1&&(f.set([a,a+1,a+e,a+1,a+e+1,a+e],m),m+=6)}return{positions:l,indices:f}}function ae({surface:e,range:o,config:h,params:l,seed:f}){const m=q(f),{aspect:i,runs:r,steps:a,goldLoss:p}=h,A={kind:"momentum",rate:l.rate,beta:l.beta};return Array.from({length:r},()=>{const y=[(m()*2-1)*i*.94,(m()*2-1)*.94],x=$(e,y,A,a,i);return{path:x,gold:Y(e,o,...x[a])<p}})}function ne({gl:e,config:o,palette:h,params:l}){const f=j(I.surface),m=k(f,o.aspect,I.render.normaliseSamples),i={gold:N(h.gold),ice:N(h.ice),night:N(h.night)},r=M(e,W(K,f,o.ramp),W(Q,f,o.ramp)),a=M(e,Z,g),p=M(e,ee,oe),A=te(o.grid,o.aspect),y=T(e,A.positions),x=T(e,A.indices,e.STATIC_DRAW,e.ELEMENT_ARRAY_BUFFER),z=D(e,[[0,2,y]],x),_=o.runs*o.steps,E=T(e,_*w*4,e.DYNAMIC_DRAW),b=w*4,V=D(e,[[0,4,E,1,b,0],[1,4,E,1,b,16],[2,1,E,1,b,32]]),G=new Float32Array(o.runs*4),F=T(e,G.byteLength,e.DYNAMIC_DRAW),L=D(e,[[0,4,F]]);e.useProgram(r.program),X(e,r.uniform,f,o.ramp);let U=l,H=7,v=[],s=0,P={pixelRatio:1};const S=J(o.camera),C=([t,n])=>Y(f,m,t,n),B=()=>{v=ae({surface:f,range:m,config:o,params:U,seed:H});const t=new Float32Array(_*w);let n=0;v.forEach(({path:c,gold:d})=>{const R=c.map(u=>C(u)*o.relief);for(let u=0;u<o.steps;u+=1)t.set([...c[u],R[u],u,...c[u+1],R[u+1],u+1,d?1:0],n),n+=w}),e.bindBuffer(e.ARRAY_BUFFER,E),e.bufferSubData(e.ARRAY_BUFFER,0,t)};B();const O=({path:t})=>{const n=Math.min(o.steps-1,Math.floor(s)),c=s-n;return t[n].map((d,R)=>d+(t[n+1][R]-d)*c)};return{resize(t){P=t,S.resize(t)},setParams(t){U=t,B(),s=0},act(){H+=1,B(),s=0},restart(){s=0},finish(){s=o.steps},progress:()=>s/o.steps,seek(t){s=t*o.steps},update(t){return s=Math.min(o.steps,s+t*o.steps/o.seconds),s<o.steps},pointer:(t,n)=>S.pointer(t,n)==="drag",draw(){const t=e.drawingBufferWidth,n=e.drawingBufferHeight,{matrix:c}=S.aim({yawOffset:Math.sin(s/o.steps*Math.PI)*o.camera.sway});e.viewport(0,0,t,n),e.clearColor(...i.night,1),e.clear(e.COLOR_BUFFER_BIT|e.DEPTH_BUFFER_BIT),e.enable(e.DEPTH_TEST),e.disable(e.BLEND),e.depthMask(!0),e.useProgram(r.program),e.uniformMatrix4fv(r.uniform.uCamera,!1,c),e.uniform2f(r.uniform.uRange,m.low,m.high),e.uniform1f(r.uniform.uRelief,o.relief),e.uniform1f(r.uniform.uAspect,o.aspect),e.uniform1f(r.uniform.uPixelRatio,P.pixelRatio),e.uniform3fv(r.uniform.uNight,i.night),e.bindVertexArray(z),e.drawElements(e.TRIANGLES,A.indices.length,e.UNSIGNED_INT,0),e.enable(e.BLEND),e.blendFunc(e.SRC_ALPHA,e.ONE),e.depthMask(!1),e.useProgram(a.program),e.uniformMatrix4fv(a.uniform.uCamera,!1,c),e.uniform2f(a.uniform.uViewport,t,n),e.uniform1f(a.uniform.uWidth,o.traceWidth*P.pixelRatio),e.uniform1f(a.uniform.uTime,s),e.uniform1f(a.uniform.uTail,o.tailSteps),e.uniform3fv(a.uniform.uGold,i.gold),e.uniform3fv(a.uniform.uIce,i.ice),e.bindVertexArray(V),e.drawArraysInstanced(e.TRIANGLE_STRIP,0,4,_),v.forEach((d,R)=>{const u=O(d);G.set([u[0],u[1],C(u)*o.relief,d.gold?1:0],R*4)}),e.bindBuffer(e.ARRAY_BUFFER,F),e.bufferSubData(e.ARRAY_BUFFER,0,G),e.useProgram(p.program),e.uniformMatrix4fv(p.uniform.uCamera,!1,c),e.uniform1f(p.uniform.uSize,62*P.pixelRatio),e.uniform3fv(p.uniform.uGold,i.gold),e.uniform3fv(p.uniform.uIce,i.ice),e.bindVertexArray(L),e.drawArrays(e.POINTS,0,v.length),e.depthMask(!0)},readouts(){const t=v.filter(c=>c.gold).length,n=v.reduce((c,d)=>c+C(O(d)),0)/v.length;return[{label:"Step",value:`${Math.round(s)} of ${o.steps}`},{label:"Average loss",value:(n*I.chart.lossScale).toFixed(2)},{label:"Reach the deepest basin",value:`${Math.round(100*t/v.length)}%`}]},dispose(){[r,a,p].forEach(({program:t})=>e.deleteProgram(t)),[y,x,E,F].forEach(t=>e.deleteBuffer(t)),[z,V,L].forEach(t=>e.deleteVertexArray(t))}}}export{ne as createSimulation,ae as planRuns};
