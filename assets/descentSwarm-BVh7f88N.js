import{m as z,h as b,k as w,a as D,w as N,c as I,g as L,s as U,i as G,n as C,e as O,b as g}from"./terrain-BEtCwYbK.js";import{c as k}from"./camera-CXRagaB8.js";import{c as H}from"./glowField-BNa1jBx2.js";import{c as V,p as T}from"./traceField-Dyv5010a.js";const W=`#version 300 es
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
}`,$=`#version 300 es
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
}`,X=.006,Y=62;function Z([e,t],m){const l=new Float32Array(e*t*2),c=new Uint32Array((e-1)*(t-1)*6);let u=0;for(let i=0;i<t;i+=1)for(let r=0;r<e;r+=1){const o=i*e+r;l[o*2]=(r/(e-1)*2-1)*m,l[o*2+1]=i/(t-1)*2-1,i<t-1&&r<e-1&&(c.set([o,o+1,o+e,o+1,o+e+1,o+e],u),u+=6)}return{positions:l,indices:c}}function j({surface:e,range:t,config:m,params:l,seed:c}){const u=g(c),{aspect:i,runs:r,steps:o,goldLoss:f}=m,h={kind:"momentum",rate:l.rate,beta:l.beta};return Array.from({length:r},()=>{const R=[(u()*2-1)*i*.94,(u()*2-1)*.94],v=G(e,R,h,o,i);return{path:v,gold:C(e,t,...v[o])<f}})}function ee({gl:e,config:t,palette:m,params:l}){const c=O(b.surface),u=z(c,t.aspect,b.render.normaliseSamples),i={gold:w(m.gold),ice:w(m.ice),night:w(m.night)},r=D(e,N(W,c,t.ramp),N($,c,t.ramp)),o=V(e,t.runs*t.steps),f=H(e,t.runs),h=Array.from({length:t.steps+1},(a,n)=>n),R=Z(t.grid,t.aspect),v=I(e,R.positions),y=I(e,R.indices,e.STATIC_DRAW,e.ELEMENT_ARRAY_BUFFER),_=L(e,[[0,2,v]],y);e.useProgram(r.program),U(e,r.uniform,c,t.ramp);let S=l,B=7,d=[],s=0,A={pixelRatio:1};const P=k(t.camera),F=([a,n])=>C(c,u,a,n),M=([a,n])=>[a,F([a,n])*t.relief+X,-n],E=()=>{d=j({surface:c,range:u,config:t,params:S,seed:B}).map(a=>({...a,points:a.path.map(M),colour:a.gold?i.gold:i.ice})),o.load(d,h)};return E(),{resize(a){A=a,P.resize(a)},setParams(a){S=a,E(),s=0},act(){B+=1,E(),s=0},restart(){s=0},finish(){s=t.steps},progress:()=>s/t.steps,seek(a){s=a*t.steps},update(a){return s=Math.min(t.steps,s+a*t.steps/t.seconds),s<t.steps},pointer:(a,n)=>P.pointer(a,n)==="drag",draw(){const a=e.drawingBufferWidth,n=e.drawingBufferHeight,p=P.aim({yawOffset:Math.sin(s/t.steps*Math.PI)*t.camera.sway});e.viewport(0,0,a,n),e.clearColor(...i.night,1),e.clear(e.COLOR_BUFFER_BIT|e.DEPTH_BUFFER_BIT),e.enable(e.DEPTH_TEST),e.disable(e.BLEND),e.depthMask(!0),e.useProgram(r.program),e.uniformMatrix4fv(r.uniform.uCamera,!1,p.matrix),e.uniform2f(r.uniform.uRange,u.low,u.high),e.uniform1f(r.uniform.uRelief,t.relief),e.uniform1f(r.uniform.uAspect,t.aspect),e.uniform1f(r.uniform.uPixelRatio,A.pixelRatio),e.uniform3fv(r.uniform.uNight,i.night),e.bindVertexArray(_),e.drawElements(e.TRIANGLES,R.indices.length,e.UNSIGNED_INT,0),o.draw(p,{time:s,tail:t.tailSteps,width:t.traceWidth,pixelRatio:A.pixelRatio}),f.clear(),d.forEach(x=>f.add(T(x,h,s),x.colour,Y)),f.draw(p,{pixelRatio:A.pixelRatio})},readouts(){const a=d.filter(p=>p.gold).length,n=d.reduce((p,x)=>p+F([T(x,h,s)[0],-T(x,h,s)[2]]),0)/d.length;return[{label:"Step",value:`${Math.round(s)} of ${t.steps}`},{label:"Average loss",value:(n*b.chart.lossScale).toFixed(2)},{label:"Reach the deepest basin",value:`${Math.round(100*a/d.length)}%`}]},dispose(){e.deleteProgram(r.program),[v,y].forEach(a=>e.deleteBuffer(a)),e.deleteVertexArray(_),o.dispose(),f.dispose()}}}export{ee as createSimulation,j as planRuns};
