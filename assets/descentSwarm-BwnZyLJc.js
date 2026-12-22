import{m as ee,h as V,j as z,a as H,w as q,c as G,g as L,s as oe,i as te,n as Q,e as ae,b as re}from"./terrain-BK6Jtc7b.js";const ie=(e,o)=>e.map((c,i)=>c-o[i]),U=(e,o)=>e.reduce((c,i,n)=>c+i*o[n],0),J=(e,o)=>[e[1]*o[2]-e[2]*o[1],e[2]*o[0]-e[0]*o[2],e[0]*o[1]-e[1]*o[0]],K=e=>e.map(o=>o/Math.hypot(...e));function ne(e,o){const c=new Float32Array(16);for(let i=0;i<4;i+=1)for(let n=0;n<4;n+=1)for(let f=0;f<4;f+=1)c[i*4+n]+=e[f*4+n]*o[i*4+f];return c}function se({yaw:e,pitch:o,distance:c,target:i,fieldOfView:n,aspect:f,near:s=.1,far:r=20}){const a=[i[0]+c*Math.cos(o)*Math.sin(e),i[1]+c*Math.sin(o),i[2]+c*Math.cos(o)*Math.cos(e)],m=K(ie(a,i)),p=K(J([0,1,0],m)),v=J(m,p),x=[p[0],v[0],m[0],0,p[1],v[1],m[1],0,p[2],v[2],m[2],0,-U(p,a),-U(v,a),-U(m,a),1],w=1/Math.tan(n/2),P=[w/f,0,0,0,0,w,0,0,0,0,(r+s)/(s-r),-1,0,0,2*r*s/(s-r),0];return ne(P,x)}const ue=`#version 300 es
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
}`,ce=`#version 300 es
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
}`,fe=`#version 300 es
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
}`,me=`#version 300 es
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
}`,le=`#version 300 es
precision highp float;
layout(location = 0) in vec4 aHead;
uniform mat4 uCamera;
uniform float uSize;
out float vGold;
void main() {
  gl_Position = uCamera * vec4(aHead.x, aHead.z + 0.012, -aHead.y, 1.0);
  gl_PointSize = uSize / gl_Position.w;
  vGold = aHead.w;
}`,de=`#version 300 es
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
}`,M=9,he=.006,pe=.005;function ve([e,o],c){const i=new Float32Array(e*o*2),n=new Uint32Array((e-1)*(o-1)*6);let f=0;for(let s=0;s<o;s+=1)for(let r=0;r<e;r+=1){const a=s*e+r;i[a*2]=(r/(e-1)*2-1)*c,i[a*2+1]=s/(o-1)*2-1,s<o-1&&r<e-1&&(n.set([a,a+1,a+e,a+1,a+e+1,a+e],f),f+=6)}return{positions:i,indices:n}}function Re({surface:e,range:o,config:c,params:i,seed:n}){const f=re(n),{aspect:s,runs:r,steps:a,goldLoss:m}=c,p={kind:"momentum",rate:i.rate,beta:i.beta};return Array.from({length:r},()=>{const v=[(f()*2-1)*s*.94,(f()*2-1)*.94],x=te(e,v,p,a,s);return{path:x,gold:Q(e,o,...x[a])<m}})}function xe({gl:e,config:o,palette:c,params:i}){const n=ae(V.surface),f=ee(n,o.aspect,V.render.normaliseSamples),s={gold:z(c.gold),ice:z(c.ice),night:z(c.night)},r=H(e,q(ue,n,o.ramp),q(ce,n,o.ramp)),a=H(e,fe,me),m=H(e,le,de),p=ve(o.grid,o.aspect),v=G(e,p.positions),x=G(e,p.indices,e.STATIC_DRAW,e.ELEMENT_ARRAY_BUFFER),w=L(e,[[0,2,v]],x),P=o.runs*o.steps,T=G(e,P*M*4,e.DYNAMIC_DRAW),b=M*4,W=L(e,[[0,4,T,1,b,0],[1,4,T,1,b,16],[2,1,T,1,b,32]]),F=new Float32Array(o.runs*4),S=G(e,F.byteLength,e.DYNAMIC_DRAW),O=L(e,[[0,4,S]]);e.useProgram(r.program),oe(e,r.uniform,n,o.ramp);let Y=i,k=7,R=[],l=0,_={pixelRatio:1},{yaw:X,pitch:C}=o.camera,E=null;const I=([t,u])=>Q(n,f,t,u),B=()=>{R=Re({surface:n,range:f,config:o,params:Y,seed:k});const t=new Float32Array(P*M);let u=0;R.forEach(({path:d,gold:A})=>{const y=d.map(h=>I(h)*o.relief);for(let h=0;h<o.steps;h+=1)t.set([...d[h],y[h],h,...d[h+1],y[h+1],h+1,A?1:0],u),u+=M}),e.bindBuffer(e.ARRAY_BUFFER,T),e.bufferSubData(e.ARRAY_BUFFER,0,t)};B();const $=({path:t})=>{const u=Math.min(o.steps-1,Math.floor(l)),d=l-u;return t[u].map((A,y)=>A+(t[u+1][y]-A)*d)};return{resize(t){_=t},setParams(t){Y=t,B(),l=0},act(){k+=1,B(),l=0},restart(){l=0},finish(){l=o.steps},progress:()=>l/o.steps,seek(t){l=t*o.steps},update(t){return l=Math.min(o.steps,l+t*o.steps/o.seconds),l<o.steps},pointer(t,u){return t==="down"&&(E=u),(t==="up"||t==="cancel")&&(E=null),t!=="move"||!E?!1:(X-=(u.x-E.x)*he,C=Math.min(o.camera.maxPitch,Math.max(o.camera.minPitch,C+(u.y-E.y)*pe)),E=u,!0)},draw(){const t=e.drawingBufferWidth,u=e.drawingBufferHeight,d=t/u,{distance:A,target:y,fieldOfView:h,sway:Z}=o.camera,D=se({yaw:X+Math.sin(l/o.steps*Math.PI)*Z,pitch:C,target:y,fieldOfView:h,aspect:d,distance:A*Math.max(1,o.camera.fitAspect/d)});e.viewport(0,0,t,u),e.clearColor(...s.night,1),e.clear(e.COLOR_BUFFER_BIT|e.DEPTH_BUFFER_BIT),e.enable(e.DEPTH_TEST),e.disable(e.BLEND),e.depthMask(!0),e.useProgram(r.program),e.uniformMatrix4fv(r.uniform.uCamera,!1,D),e.uniform2f(r.uniform.uRange,f.low,f.high),e.uniform1f(r.uniform.uRelief,o.relief),e.uniform1f(r.uniform.uAspect,o.aspect),e.uniform1f(r.uniform.uPixelRatio,_.pixelRatio),e.uniform3fv(r.uniform.uNight,s.night),e.bindVertexArray(w),e.drawElements(e.TRIANGLES,p.indices.length,e.UNSIGNED_INT,0),e.enable(e.BLEND),e.blendFunc(e.SRC_ALPHA,e.ONE),e.depthMask(!1),e.useProgram(a.program),e.uniformMatrix4fv(a.uniform.uCamera,!1,D),e.uniform2f(a.uniform.uViewport,t,u),e.uniform1f(a.uniform.uWidth,o.traceWidth*_.pixelRatio),e.uniform1f(a.uniform.uTime,l),e.uniform1f(a.uniform.uTail,o.tailSteps),e.uniform3fv(a.uniform.uGold,s.gold),e.uniform3fv(a.uniform.uIce,s.ice),e.bindVertexArray(W),e.drawArraysInstanced(e.TRIANGLE_STRIP,0,4,P),R.forEach((j,g)=>{const N=$(j);F.set([N[0],N[1],I(N)*o.relief,j.gold?1:0],g*4)}),e.bindBuffer(e.ARRAY_BUFFER,S),e.bufferSubData(e.ARRAY_BUFFER,0,F),e.useProgram(m.program),e.uniformMatrix4fv(m.uniform.uCamera,!1,D),e.uniform1f(m.uniform.uSize,62*_.pixelRatio),e.uniform3fv(m.uniform.uGold,s.gold),e.uniform3fv(m.uniform.uIce,s.ice),e.bindVertexArray(O),e.drawArrays(e.POINTS,0,R.length),e.depthMask(!0)},readouts(){const t=R.filter(d=>d.gold).length,u=R.reduce((d,A)=>d+I($(A)),0)/R.length;return[{label:"Step",value:`${Math.round(l)} of ${o.steps}`},{label:"Average loss",value:(u*V.chart.lossScale).toFixed(2)},{label:"Reach the deepest basin",value:`${Math.round(100*t/R.length)}%`}]},dispose(){[r,a,m].forEach(({program:t})=>e.deleteProgram(t)),[v,x,T,S].forEach(t=>e.deleteBuffer(t)),[w,W,O].forEach(t=>e.deleteVertexArray(t))}}}export{xe as createSimulation,Re as planRuns};
