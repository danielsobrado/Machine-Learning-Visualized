import{b as F}from"./terrain-BEtCwYbK.js";import{c as g,s as B}from"./wordSampling-BQYqzZ9i.js";import{r as D,b as _}from"./scene-DYNcOWsB.js";const y=(e,o,l,t)=>(e[l*2]-o[t*2])**2+(e[l*2+1]-o[t*2+1])**2;function N(e,o,l,t,M){const m=e.length/2,x=F(t),r=Array.from({length:m},(a,n)=>n);for(let a=m-1;a>0;a-=1){const n=Math.floor(x()*(a+1));[r[a],r[n]]=[r[n],r[a]]}if(l==="nearest")for(let a=0,n=1;a<M&&n>0;a+=1){n=0;for(let i=0;i<m;i+=1)for(let h=i+1;h<m;h+=1){const S=y(e,o,i,r[i])+y(e,o,h,r[h]);y(e,o,i,r[h])+y(e,o,h,r[i])<S-1e-9&&([r[i],r[h]]=[r[h],r[i]],n+=1)}}const u=new Float32Array(m*4);for(let a=0;a<m;a+=1)u.set([e[a*2],e[a*2+1],o[r[a]*2],o[r[a]*2+1]],a*4);return u}function R(e){let o=0;for(let l=0;l<e.length;l+=4)o+=Math.hypot(e[l+2]-e[l],e[l+3]-e[l+1]);return o/(e.length/4)}const q=e=>`#version 300 es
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
  for (int i = 0; i < ${e}; i++) {
    vec4 pair = texelFetch(uSamples, ivec2(i, 0), 0);
    vec2 d = aPosition - mix(pair.xy, pair.zw, uMoment);
    top = max(top, -dot(d, d));
  }
  float total = 0.0;
  vec2 velocity = vec2(0.0);
  for (int i = 0; i < ${e}; i++) {
    vec4 pair = texelFetch(uSamples, ivec2(i, 0), 0);
    vec2 d = aPosition - mix(pair.xy, pair.zw, uMoment);
    float weight = exp((-dot(d, d) - top) / (2.0 * uBandwidth * uBandwidth));
    total += weight;
    velocity += weight * (pair.zw - pair.xy);
  }
  vNext = aPosition + uStride * velocity / total;
  gl_Position = vec4(0.0);
}`;function O({gl:e,context:o,fontFamily:l,config:t,palette:M,params:m}){const{particles:x,maxSteps:r}=t,u=g(e,{stepShader:q(t.samples),particles:x,maxSteps:r}),a=D(M);let n=m,i={},h=0,S=[0,1],d=0,P=null;const $=()=>{i={from:n.from.trim()||t.fallback.from,to:n.to.trim()||t.fallback.to};const[s,c]=[i.from,i.to].map((v,f)=>B(v,t,l,f+3)??B(t.fallback.from,t,l,f+3)),w=N(s,c,n.pairing,t.seed,t.sweeps);h=R(w);const T=F(t.seed),k=new Float32Array(x*2);for(let v=0;v<x;v+=1){const f=v%t.samples;[0,1].forEach(A=>{k[v*2+A]=s[f*2+A]+(T()-.5)*t.jitter})}const z=s.filter((v,f)=>f%2===0);S=[Math.min(...z),Math.max(...z)],u.setData(w,4,t.samples),u.start(k),d=0};$();const p=()=>n.steps,b=s=>{d=Math.min(p(),Math.max(0,s)),u.bakeTo(Math.min(p(),Math.floor(d)+1),(c,w)=>{e.uniform1f(c.uMoment,w/p()),e.uniform1f(c.uStride,1/p()),e.uniform1f(c.uBandwidth,t.bandwidth)})};return{resize(s){P=s},setParams(s){n=s,$()},restart(){d=0},finish(){b(p())},progress:()=>d/p(),seek(s){b(s*p())},update(s){return b(d+s*p()/t.seconds),d<p()},draw(){b(d);const{width:s,height:c,pixelRatio:w}=P;u.draw({time:d,steps:p(),scale:[1/t.view,s/c/t.view],cold:a.gold,warm:a.gold,warmth:0,tint:{colour:a.sky,span:S},flash:0,night:a.night,ghosts:t.ghosts,ghostGap:p()*t.trail/t.ghosts,ghostAlpha:t.ghostAlpha,pointSize:t.pointSize*w*Math.max(.75,Math.min(1.25,s/800))}),_(o,P),o.font=`600 14px ${l}`,o.fillStyle=M.ice,o.fillText(`${i.from} to ${i.to}`,s/2,c-20)},readouts:()=>[{label:"Journey done",value:`${Math.round(d/p()*100)}%`},{label:"Steps taken",value:`${Math.floor(d+1e-6)} of ${p()}`},{label:"Average distance",value:h.toFixed(2)}],dispose:()=>u.dispose()}}export{O as createSimulation};
