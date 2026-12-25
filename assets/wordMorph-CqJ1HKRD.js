import{b as _}from"./terrain-BEtCwYbK.js";import{p as E,a as N,l as R}from"./flowMatchingModel-DUtxw3hj.js";import{c as j,s as B}from"./wordSampling-BQYqzZ9i.js";import{r as G,b as I}from"./scene-DYNcOWsB.js";const O=l=>`#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) in vec2 aPosition;
uniform sampler2D uSamples;
uniform float uMoment;
uniform float uStride;
uniform float uBandwidth;
out vec2 vNext;
void main() {
  float top = -1e30;
  for (int i = 0; i < ${l}; i++) {
    vec4 pair = texelFetch(uSamples, ivec2(i, 0), 0);
    vec2 d = aPosition - mix(pair.xy, pair.zw, uMoment);
    top = max(top, -dot(d, d));
  }
  float total = 0.0;
  vec2 velocity = vec2(0.0);
  for (int i = 0; i < ${l}; i++) {
    vec4 pair = texelFetch(uSamples, ivec2(i, 0), 0);
    vec2 d = aPosition - mix(pair.xy, pair.zw, uMoment);
    float weight = exp((-dot(d, d) - top) / (2.0 * uBandwidth * uBandwidth));
    total += weight;
    velocity += weight * (pair.zw - pair.xy);
  }
  vNext = aPosition + uStride * velocity / total;
  gl_Position = vec4(0.0);
}`;function J({gl:l,context:c,fontFamily:x,config:t,palette:P,params:D}){const{particles:b,maxSteps:T}=t,h=j(l,{stepShader:O(t.samples),particles:b,maxSteps:T}),u=G(P);let s=D,n={},M=0,S={swaps:0,capped:!1},y={chamfer:0,excessLength:0},f=null,k=[0,1],o=0,v=null;const $=()=>{const a=Math.max(1,Math.floor(t.samples/t.measuredStarts)),e=f.from.filter((i,d)=>Math.floor(d/2)%a===0);y=R(e,f.pairs,s.steps,t.bandwidth,f.to)},z=()=>{n={from:s.from.trim()||t.fallback.from,to:s.to.trim()||t.fallback.to};const a=[t.fallback.from,t.fallback.to],[e,i]=[n.from,n.to].map((p,m)=>B(p,t,x,m+3)??B(a[m],t,x,m+3)),d=E(e,i,s.pairing,t.seed,t.sweeps);S=d,f={from:e,to:i,pairs:d.pairs},M=N(d.pairs),$();const L=_(t.seed),F=new Float32Array(b*2);for(let p=0;p<b;p+=1){const m=p%t.samples;[0,1].forEach(A=>{F[p*2+A]=e[m*2+A]+(L()-.5)*t.jitter})}const g=e.filter((p,m)=>m%2===0);k=[Math.min(...g),Math.max(...g)],h.setData(d.pairs,4,t.samples),h.start(F),o=0};z();const r=()=>s.steps,w=a=>{o=Math.min(r(),Math.max(0,a)),h.bakeTo(Math.min(r(),Math.floor(o)+1),(e,i)=>{l.uniform1f(e.uMoment,i/r()),l.uniform1f(e.uStride,1/r()),l.uniform1f(e.uBandwidth,t.bandwidth)})};return{resize(a){v=a},setParams(a){const e=a.from!==s.from||a.to!==s.to||a.pairing!==s.pairing,i=a.steps!==s.steps;s=a,e?z():i&&($(),o=0)},restart(){o=0},finish(){w(r())},progress:()=>o/r(),seek(a){w(a*r())},update(a){return w(o+a*r()/t.seconds),o<r()},draw(){if(!v)return;w(o);const{width:a,height:e,pixelRatio:i}=v;h.draw({time:o,steps:r(),scale:[1/t.view,a/e/t.view],cold:u.gold,warm:u.gold,warmth:0,tint:{colour:u.sky,span:k},flash:0,night:u.night,ghosts:t.ghosts,ghostGap:r()*t.trail/t.ghosts,ghostAlpha:t.ghostAlpha,pointSize:t.pointSize*i*Math.max(.75,Math.min(1.25,a/800))}),I(c,v),c.font=`600 14px ${x}`,c.fillStyle=P.ice,c.fillText(`${n.from} to ${n.to}`,a/2,e-20)},readouts:()=>[{label:"Landing error (chamfer)",value:y.chamfer.toFixed(3)},{label:"Extra path length",value:y.excessLength.toFixed(3)},{label:"Average pair travel",value:s.pairing==="nearest"?`${M.toFixed(2)} (${S.swaps} swaps${S.capped?", cap hit":""})`:M.toFixed(2)}],dispose:()=>h.dispose()}}export{J as createSimulation};
