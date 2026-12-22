import{D as P,a as N}from"./diffusionBasicsModel-ClAKvnac.js";import{b}from"./terrain-BEtCwYbK.js";import{c as q,s as B}from"./wordSampling-BQYqzZ9i.js";import{r as y}from"./scene-DYNcOWsB.js";function F(s,h){const e=s.length-1;return Array.from({length:h+1},(v,m)=>{const p=s[Math.round(e*(1-m/h))];return Math.min(1,Math.max(1e-5,p))})}const D=s=>`#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) in vec2 aPosition;
uniform sampler2D uSamples;
uniform float uAlpha;
uniform float uNextAlpha;
uniform float uBandwidth;
out vec2 vNext;
void main() {
  float signal = sqrt(uAlpha);
  float spread = uAlpha * uBandwidth * uBandwidth + 1.0 - uAlpha;
  float top = -1e30;
  for (int i = 0; i < ${s}; i++) {
    vec2 d = aPosition - signal * texelFetch(uSamples, ivec2(i, 0), 0).xy;
    top = max(top, -dot(d, d) / (2.0 * spread));
  }
  float total = 0.0;
  vec2 mean = vec2(0.0);
  for (int i = 0; i < ${s}; i++) {
    vec2 s = texelFetch(uSamples, ivec2(i, 0), 0).xy;
    vec2 d = aPosition - signal * s;
    float weight = exp(-dot(d, d) / (2.0 * spread) - top);
    total += weight;
    mean += weight * s;
  }
  mean /= total;
  vec2 clean = mean + signal * uBandwidth * uBandwidth / spread * (aPosition - signal * mean);
  vec2 noise = (aPosition - signal * clean) / sqrt(1.0 - uAlpha);
  vNext = sqrt(uNextAlpha) * clean + sqrt(1.0 - uNextAlpha) * noise;
  gl_Position = vec4(0.0);
}`;function I({gl:s,fontFamily:h,config:e,palette:v,params:m}){const{particles:p,steps:a}=e,n=q(s,{stepShader:D(e.samples),particles:p,maxSteps:a}),d={},u=t=>(d[t]??(d[t]=F(N(t),a)),d[t]),c=y(v);let i=m,M=1,o=0;const f=()=>{const t=b(M),r=Float32Array.from({length:p*2},()=>Math.sqrt(-2*Math.log(1-t()))*Math.cos(2*Math.PI*t()));n.start(r),o=0},x=()=>{const t=B(i.word.trim(),e,h,9);t&&n.setData(t,2,e.samples)};x(),f();const g=t=>{const r=u(i.schedule);n.bakeTo(t,(l,S)=>{s.uniform1f(l.uBandwidth,e.bandwidth),s.uniform1f(l.uAlpha,r[S]),s.uniform1f(l.uNextAlpha,r[S+1])})},w=t=>{o=Math.min(a,Math.max(0,t)),g(Math.min(a,Math.floor(o)+1))};let A=null;return{resize(t){A=t},setParams(t){const r=t.word!==i.word;i=t,r&&x(),f()},act(){M+=1,f()},restart(){o=0},finish(){w(a)},progress:()=>o/a,seek(t){w(t*a)},update(t){return w(o+t*a/e.seconds),o<a},draw(){g(1);const{width:t,height:r,pixelRatio:l}=A;n.draw({time:o,steps:a,scale:[1/e.view,t/r/e.view],cold:c.sky,warm:c.gold,warmth:u(i.schedule)[Math.min(a,Math.round(o))],night:c.night,ghosts:e.ghosts,pointSize:e.pointSize*l*Math.max(.75,Math.min(1.25,t/800))})},readouts(){const t=u(i.schedule)[Math.min(a,Math.round(o))];return[{label:"Timestep",value:String(Math.round(P*(1-o/a)))},{label:"Signal",value:`${Math.round(Math.sqrt(t)*100)}%`},{label:"Noise",value:`${Math.round(Math.sqrt(1-t)*100)}%`}]},dispose:()=>n.dispose()}}export{I as createSimulation};
