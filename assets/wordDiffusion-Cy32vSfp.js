import{D as W,a as q}from"./diffusionBasicsModel-ClAKvnac.js";import{a as N,c as L,g as y,j as B,b as I}from"./terrain-BK6Jtc7b.js";function G(e,c){const n=e.length-1;return Array.from({length:c+1},(A,m)=>{const i=e[Math.round(n*(1-m/c))];return Math.min(1,Math.max(1e-5,i))})}const $=e=>`#version 300 es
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
  for (int i = 0; i < ${e}; i++) {
    vec2 d = aPosition - signal * texelFetch(uSamples, ivec2(i, 0), 0).xy;
    top = max(top, -dot(d, d) / (2.0 * spread));
  }
  float total = 0.0;
  vec2 mean = vec2(0.0);
  for (int i = 0; i < ${e}; i++) {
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
}`,V=`#version 300 es
precision highp float;
out vec4 outColor;
void main() { outColor = vec4(0.0); }`,Y=`#version 300 es
precision highp float;
layout(location = 0) in vec2 aFrom;
layout(location = 1) in vec2 aTo;
uniform vec2 uScale;
uniform float uMix;
uniform float uSize;
out float vSpeed;
void main() {
  gl_Position = vec4(mix(aFrom, aTo, uMix) * uScale, 0.0, 1.0);
  gl_PointSize = uSize;
  vSpeed = length(aTo - aFrom);
}`,H=`#version 300 es
precision highp float;
in float vSpeed;
uniform vec3 uCold;
uniform vec3 uWarm;
uniform float uClean;
uniform float uAlpha;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float body = pow(max(0.0, 1.0 - r), 1.4);
  vec3 color = mix(uCold, uWarm, smoothstep(0.15, 0.95, uClean));
  color = mix(color, vec3(1.0), smoothstep(0.02, 0.12, vSpeed) * 0.5);
  outColor = vec4(color, body * uAlpha);
}`;function K(e,c,n,A){const m=document.createElement("canvas");m.width=960,m.height=320;const i=m.getContext("2d",{willReadFrequently:!0});let o=260;const h=()=>`800 ${o}px ${n}`;i.font=h(),o*=Math.min(1,900/i.measureText(e).width),i.font=h(),i.textAlign="center",i.textBaseline="middle",i.fillText(e,480,165);const{data:s}=i.getImageData(0,0,m.width,m.height),u=[];for(let a=3;a<s.length;a+=4)s[a]>128&&u.push((a-3)/4);if(!u.length)return null;const M=u.map(a=>a%m.width),F=u.map(a=>Math.floor(a/m.width)),_=a=>a.reduce(([E,b],x)=>[Math.min(E,x),Math.max(b,x)],[1/0,-1/0]),[l,T]=_(M),[R,p]=_(F),S=Math.min(c.halfWidth*2/(T-l),c.maxHalfHeight*2/(p-R)),f=I(A),r=new Float32Array(c.samples*2);for(let a=0;a<c.samples;a+=1){const E=Math.floor((a+f())/c.samples*u.length);r[a*2]=(M[E]-(l+T)/2)*S,r[a*2+1]=((R+p)/2-F[E])*S}return r}function J({gl:e,fontFamily:c,config:n,palette:A,params:m}){const{particles:i,steps:o}=n,h=N(e,$(n.samples),V,["vNext"]),s=N(e,Y,H),u=Array.from({length:o+1},()=>L(e,i*8,e.DYNAMIC_COPY)),M=u.map(t=>y(e,[[0,2,t]])),F=u.slice(0,-1).map((t,d)=>y(e,[[0,2,t],[1,2,u[d+1]]])),_=e.createTransformFeedback(),l=e.createTexture();e.bindTexture(e.TEXTURE_2D,l),[e.TEXTURE_MIN_FILTER,e.TEXTURE_MAG_FILTER].forEach(t=>e.texParameteri(e.TEXTURE_2D,t,e.NEAREST)),[e.TEXTURE_WRAP_S,e.TEXTURE_WRAP_T].forEach(t=>e.texParameteri(e.TEXTURE_2D,t,e.CLAMP_TO_EDGE));const T={},R=t=>(T[t]??(T[t]=G(q(t),o)),T[t]);let p=m,S=1,f=0,r=0;const a=()=>{const t=I(S),d=Float32Array.from({length:i*2},()=>Math.sqrt(-2*Math.log(1-t()))*Math.cos(2*Math.PI*t()));e.bindBuffer(e.ARRAY_BUFFER,u[0]),e.bufferSubData(e.ARRAY_BUFFER,0,d),e.bindBuffer(e.ARRAY_BUFFER,null),f=0,r=0},E=()=>{const t=K(p.word.trim(),n,c,9);t&&(e.bindTexture(e.TEXTURE_2D,l),e.texImage2D(e.TEXTURE_2D,0,e.RG32F,n.samples,1,0,e.RG,e.FLOAT,t))};E(),a();const b=t=>{const d=R(p.schedule);if(!(f>=t)){for(e.useProgram(h.program),e.activeTexture(e.TEXTURE0),e.bindTexture(e.TEXTURE_2D,l),e.uniform1i(h.uniform.uSamples,0),e.uniform1f(h.uniform.uBandwidth,n.bandwidth),e.enable(e.RASTERIZER_DISCARD),e.bindTransformFeedback(e.TRANSFORM_FEEDBACK,_);f<t;)e.uniform1f(h.uniform.uAlpha,d[f]),e.uniform1f(h.uniform.uNextAlpha,d[f+1]),e.bindVertexArray(M[f]),e.bindBufferBase(e.TRANSFORM_FEEDBACK_BUFFER,0,u[f+1]),e.beginTransformFeedback(e.POINTS),e.drawArrays(e.POINTS,0,i),e.endTransformFeedback(),f+=1;e.bindBufferBase(e.TRANSFORM_FEEDBACK_BUFFER,0,null),e.bindTransformFeedback(e.TRANSFORM_FEEDBACK,null),e.disable(e.RASTERIZER_DISCARD)}},x=t=>{r=Math.min(o,Math.max(0,t)),b(Math.min(o,Math.floor(r)+1))};let P=null;return{resize(t){P=t},setParams(t){const d=t.word!==p.word;p=t,d&&E(),a()},act(){S+=1,a()},restart(){r=0},finish(){x(o)},progress:()=>r/o,seek(t){x(t*o)},update(t){return x(r+t*o/n.seconds),r<o},draw(){b(1);const{width:t,height:d,pixelRatio:U}=P,O=t/d,k=R(p.schedule)[Math.min(o,Math.round(r))],C=1/n.view;e.viewport(0,0,e.drawingBufferWidth,e.drawingBufferHeight),e.clearColor(...B(A.night),1),e.clear(e.COLOR_BUFFER_BIT),e.enable(e.BLEND),e.blendFunc(e.SRC_ALPHA,e.ONE),e.useProgram(s.program),e.uniform2f(s.uniform.uScale,C,C*O),e.uniform3fv(s.uniform.uCold,B(A.sky)),e.uniform3fv(s.uniform.uWarm,B(A.gold)),e.uniform1f(s.uniform.uClean,k);const X=n.pointSize*U*Math.max(.75,Math.min(1.25,t/800));for(let v=n.ghosts;v>=0;v-=1){const w=r-v*.55;if(w<0)continue;const D=Math.min(o-1,Math.floor(w)),z=1-v/(n.ghosts+1);e.uniform1f(s.uniform.uMix,Math.min(1,w-D)),e.uniform1f(s.uniform.uSize,X*(v?1:1.25)),e.uniform1f(s.uniform.uAlpha,v?.13*z:.62),e.bindVertexArray(F[D]),e.drawArrays(e.POINTS,0,i)}},readouts(){const t=R(p.schedule)[Math.min(o,Math.round(r))];return[{label:"Timestep",value:String(Math.round(W*(1-r/o)))},{label:"Signal",value:`${Math.round(Math.sqrt(t)*100)}%`},{label:"Noise",value:`${Math.round(Math.sqrt(1-t)*100)}%`}]},dispose(){[h,s].forEach(({program:t})=>e.deleteProgram(t)),u.forEach(t=>e.deleteBuffer(t)),[...M,...F].forEach(t=>e.deleteVertexArray(t)),e.deleteTransformFeedback(_),e.deleteTexture(l)}}}export{J as createSimulation};
