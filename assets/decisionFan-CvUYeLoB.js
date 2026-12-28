import{b as O,s as J}from"./jevModel-CPXJcjKF.js";import{a as $,b as q,c as Y,g as K,k as N,F as Q}from"./terrain-BEtCwYbK.js";const G=[{id:"choice",label:"Choice · department",colour:"ice",options:["billing","technical","account","other"]},{id:"score",label:"Score · urgency 1–5",colour:"gold",options:["1","2","3","4","5"]},{id:"noul",label:"Noul · customer angry?",colour:"rose",options:["yes","no"]}],Z=`#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec3 uNight;
uniform vec3 uGlow;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float glow = exp(-length((uv - vec2(0.14, 0.5)) * vec2(1.6, 1.1)) * 3.2);
  vec3 color = uNight * (0.9 + 0.35 * uv.x) + uGlow * glow * 0.35;
  vec2 grid = abs(fract(uv * vec2(36.0, 20.0)) - 0.5);
  float line = 1.0 - smoothstep(0.46, 0.5, max(grid.x, grid.y));
  color += vec3(0.45, 0.65, 0.85) * line * 0.05;
  outColor = vec4(color, 1.0);
}`,oo=`#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
layout(location = 1) in vec3 aState;
uniform float uPixelRatio;
uniform vec3 uColours[3];
out vec3 vColour;
out float vAlpha;
void main() {
  gl_Position = vec4(aPosition * 2.0 - 1.0, 0.0, 1.0);
  vColour = uColours[int(aState.x + 0.5)];
  vAlpha = aState.y;
  gl_PointSize = (5.0 + 5.0 * aState.z) * uPixelRatio;
}`,ro=`#version 300 es
precision highp float;
in vec3 vColour;
in float vAlpha;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.35, 0.75, r);
  float halo = pow(max(0.0, 1.0 - r), 2.0);
  outColor = vec4(mix(vColour, vec3(1.0), core * 0.7), (core * 0.9 + halo * 0.45) * vAlpha);
}`,eo=o=>o*o*(3-2*o),V=(o,r,l)=>o+(r-o)*l;function z(o,r){return G.map(l=>{const u=[...o.logits[l.id]];l.id==="choice"&&r.extraOptions>0&&u.push(...Array(r.extraOptions).fill(o.extraLogit));const a=J(u,r.temperature),A=a.slice(0,l.options.length);return{...l,probs:A,extraMass:a.slice(l.options.length).reduce((h,d)=>h+d,0),top:Math.max(...A)}})}function io({gl:o,context:r,fontFamily:l,config:u,palette:a,params:A}){const h=$(o,Q,Z),d=$(o,oo,ro),T=o.createVertexArray(),b=q(u.seed),R=u.particles,W=Array.from({length:R},()=>({head:Math.floor(b()*3),phase:b(),speed:.75+b()*.5,jitter:(b()-.5)*.05,size:b()})),E=new Float32Array(R*2),y=new Float32Array(R*3),w=Y(o,E.byteLength,o.DYNAMIC_DRAW),C=Y(o,y.byteLength,o.DYNAMIC_DRAW),_=K(o,[[0,2,w],[1,3,C]]),k=G.flatMap(e=>N(a[e.colour]));let c=A,L=null,S=0,M=z(u,c),m=O(c);const v=e=>[.78,.5,.22][e],H=e=>{const p=(e.phase+S*u.flowSpeed*e.speed)%1,i=M[e.head].top>=c.threshold?[[.13,.5],[.42,v(e.head)],[.72,v(e.head)],[.97,v(e.head)]]:[[.13,.5],[.42,v(e.head)],[.72,v(e.head)],[.9,.06]],f=Math.min(2,Math.floor(p*3)),t=eo(p*3-f),[n,s]=i[f],[x,P]=i[f+1];return{x:V(n,x,t),y:V(s,P,t)+e.jitter*Math.sin(p*Math.PI),alpha:Math.sin(Math.min(1,p*1.15)*Math.PI)**.5}},U=()=>{M=z(u,c),m=O(c)};return{resize(e){L=e},setParams(e){c=e,U()},restart(){S=0},finish(){S=2.5},update(e){return S+=e,!0},draw(){const{width:e,height:p,pixelRatio:F}=L;o.viewport(0,0,o.drawingBufferWidth,o.drawingBufferHeight),o.disable(o.BLEND),o.useProgram(h.program),o.bindVertexArray(T),o.uniform2f(h.uniform.uResolution,o.drawingBufferWidth,o.drawingBufferHeight),o.uniform3fv(h.uniform.uNight,N(a.night)),o.uniform3fv(h.uniform.uGlow,N(a.sky)),o.drawArrays(o.TRIANGLES,0,3),W.forEach((t,n)=>{const s=H(t);E[n*2]=s.x,E[n*2+1]=s.y,y[n*3]=t.head,y[n*3+1]=s.alpha,y[n*3+2]=t.size}),o.enable(o.BLEND),o.blendFunc(o.SRC_ALPHA,o.ONE),o.useProgram(d.program),o.bindVertexArray(_),o.bindBuffer(o.ARRAY_BUFFER,w),o.bufferSubData(o.ARRAY_BUFFER,0,E),o.bindBuffer(o.ARRAY_BUFFER,C),o.bufferSubData(o.ARRAY_BUFFER,0,y),o.uniform1f(d.uniform.uPixelRatio,F),o.uniform3fv(d.uniform.uColours,k),o.drawArrays(o.POINTS,0,R),o.disable(o.BLEND),r.setTransform(F,0,0,F,0,0),r.clearRect(0,0,e,p);const i=t=>t*e,f=t=>(1-t)*p;r.font=`600 12px ${l}`,r.fillStyle=a.paper,r.textAlign="center",r.fillText("shared state",i(.13),f(.5)-26),r.beginPath(),r.arc(i(.13),f(.5),13,0,Math.PI*2),r.fillStyle=a.sky,r.fill(),r.strokeStyle="#ffffff",r.lineWidth=2,r.stroke(),M.forEach((t,n)=>{const s=f(v(n)),x=a[t.colour];r.textAlign="left",r.fillStyle=a.paper,r.fillText(t.label,i(.3),s-30);const P=i(.74),g=i(.22);let B=P;t.probs.forEach((j,D)=>{const I=Math.max(1,j*g);r.fillStyle=D===t.probs.indexOf(t.top)?x:a.steel,r.globalAlpha=D===t.probs.indexOf(t.top)?.95:.45,r.fillRect(B,s-9,I,18),B+=I}),t.extraMass>.001&&(r.globalAlpha=.8,r.fillStyle=a.rose,r.fillRect(B,s-9,t.extraMass*g,18)),r.globalAlpha=1,r.fillStyle=a.paper;const X=t.options[t.probs.indexOf(t.top)];r.fillText(`${X} ${(t.top*100).toFixed(0)}%`,P,s+26),r.beginPath(),r.arc(i(.72),s,6,0,Math.PI*2),r.fillStyle=t.top>=c.threshold?a.gold:a.rose,r.fill()}),r.textAlign="center",r.fillStyle=a.rose,r.fillText("escalate",i(.9),f(.06)+22),r.fillStyle=a.gold,r.fillText(`act if confidence ≥ ${c.threshold.toFixed(2)}`,i(.85),18)},readouts:()=>[{label:"Held-out accuracy",value:`${(m.current.accuracy*100).toFixed(0)}%`},{label:"Log loss / ECE",value:`${m.current.logLoss.toFixed(2)} / ${m.calibration.ece.toFixed(3)}`},{label:"Coverage at threshold",value:`${(m.abstain.coverage*100).toFixed(0)}% act · cost ${m.abstain.expectedCost.toFixed(2)}`}],dispose(){[h,d].forEach(({program:e})=>o.deleteProgram(e)),[w,C].forEach(e=>o.deleteBuffer(e)),[T,_].forEach(e=>o.deleteVertexArray(e))}}}export{io as createSimulation,z as headDistributions};
