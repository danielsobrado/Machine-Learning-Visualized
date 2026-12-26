import{c as q,e as z,a as D}from"./selfAttentionModel-ByjqSp88.js";import{k as W,a as V,c as H,g as Y}from"./terrain-BEtCwYbK.js";const j=`#version 300 es
precision highp float;
layout(location = 0) in vec4 aEnds;
layout(location = 1) in vec2 aWidths;
layout(location = 2) in vec4 aStyle;
uniform vec2 uSize;
uniform vec2 uRows;
uniform float uSegments;
out vec2 vUv;
out vec4 vStyle;
void main() {
  float t = float(gl_VertexID >> 1) / uSegments;
  float side = float(gl_VertexID & 1);
  float ease = t * t * (3.0 - 2.0 * t);
  float centre = mix(aEnds.x, aEnds.y, ease);
  float width = mix(aWidths.x, aWidths.y, t);
  vec2 position = vec2(centre + (side - 0.5) * width, mix(uRows.x, uRows.y, t));
  gl_Position = vec4(position.x / uSize.x * 2.0 - 1.0, 1.0 - position.y / uSize.y * 2.0, 0.0, 1.0);
  vUv = vec2(side, t);
  vStyle = aStyle;
}`,G=`#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vStyle;
uniform float uTime;
uniform float uLength;
out vec4 outColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(cell), hash(cell + vec2(1, 0)), f.x), mix(hash(cell + vec2(0, 1)), hash(cell + vec2(1, 1)), f.x), f.y);
}
void main() {
  float across = abs(vUv.x - 0.5) * 2.0;
  float body = 1.0 - smoothstep(0.82, 1.0, across);
  vec2 stream = vec2(vUv.x * 5.0, vUv.y * uLength - uTime);
  float streak = noise(vec2(stream.x * 2.2, stream.y * 0.8)) * 0.6 + noise(vec2(stream.x * 5.0, stream.y * 2.1)) * 0.4;
  float spark = smoothstep(0.66, 0.9, noise(vec2(stream.x * 3.0, stream.y * 3.4)));
  float ends = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
  vec3 color = vStyle.rgb * (0.42 + 0.75 * streak) + vec3(1.0) * spark * 0.38;
  float rim = smoothstep(0.55, 0.95, across) * 0.35;
  outColor = vec4(color + vStyle.rgb * rim, body * vStyle.a * (0.55 + 0.45 * ends));
}`,k=10,F=["steel","gold","mint","violet","rose"];function X(e,{width:r,barShare:T}){const v=e.length,f=r/v,S=f*T,w=e[0].map((y,n)=>e.reduce((b,a)=>b+a[n],0)),c=Math.max(...w),U=w.map((y,n)=>f*(n+.5)-y/c*S/2),u=[];return e.forEach((y,n)=>{let b=f*(n+.5)-S/2;y.forEach((a,R)=>{const A=a/c*S,x=a*S;u.push({query:n,key:R,weight:a,keyCentre:U[R]+A/2,queryCentre:b+x/2,keyWidth:A,queryWidth:x}),U[R]+=A,b+=x})}),u}function Q({gl:e,context:r,fontFamily:T,config:v,palette:f,params:S}){const w=q(),c=w.map(({token:t})=>t),U=F.map(t=>W(f[t])),u=V(e,j,G),y=new Float32Array(c.length**2*k),n=H(e,y.byteLength,e.DYNAMIC_DRAW),b=Y(e,[[0,4,n,1,k*4,0],[1,2,n,1,k*4,16],[2,4,n,1,k*4,24]]);let a=S,R=null,A=0;const x=()=>D({projections:w,temperature:a.temperature,causal:a.mask==="causal"});let _=x(),M=_.map(({weights:t})=>[...t]),E=c.map(()=>1);const g=t=>{M=M.map((l,m)=>l.map((h,o)=>h+(_[m].weights[o]-h)*t)),E=E.map((l,m)=>{const h=a.query==="all"||c[m]===a.query?1:v.dimmed;return l+(h-l)*t})};return g(1),{resize(t){R=t},setParams(t){a=t,_=x()},restart(){},finish(){g(1)},update(t){return A+=t,g(1-Math.exp(-t*v.easing)),!0},draw(){const{width:t,height:l,pixelRatio:m}=R,h=74,o=l-78,s=X(M,{width:t,barShare:v.barShare});s.forEach(({query:I,key:d,keyCentre:B,queryCentre:N,keyWidth:L,queryWidth:i},p)=>{y.set([B,N,0,0,L,i,...U[d],E[I]],p*k)}),e.viewport(0,0,e.drawingBufferWidth,e.drawingBufferHeight),e.clearColor(...W(f.night),1),e.clear(e.COLOR_BUFFER_BIT),e.enable(e.BLEND),e.blendFunc(e.SRC_ALPHA,e.ONE_MINUS_SRC_ALPHA),e.useProgram(u.program),e.bindBuffer(e.ARRAY_BUFFER,n),e.bufferSubData(e.ARRAY_BUFFER,0,y),e.uniform2f(u.uniform.uSize,t,l),e.uniform2f(u.uniform.uRows,h,o),e.uniform1f(u.uniform.uSegments,v.segments),e.uniform1f(u.uniform.uTime,A*v.flowSpeed*8),e.uniform1f(u.uniform.uLength,l/38),e.bindVertexArray(b),e.drawArraysInstanced(e.TRIANGLE_STRIP,0,(v.segments+1)*2,s.length),r.setTransform(m,0,0,m,0,0),r.clearRect(0,0,t,l),r.textAlign="center",r.textBaseline="middle";const O=Math.min(24,Math.max(15,t/38)),C=t/c.length,$=C*v.barShare;c.forEach((I,d)=>{const B=C*(d+.5),L=s.filter(({key:i})=>i===d).reduce((i,{keyWidth:p})=>i+p,0);r.font=`680 ${O}px ${T}`,r.globalAlpha=1,r.fillStyle=f[F[d]],r.fillRect(B-L/2,h-8,L,5),r.fillText(I,B,h-32),r.globalAlpha=.35+.65*E[d],r.fillStyle=f.paper,r.fillText(I,B,o+40),s.filter(({query:i})=>i===d).forEach(({key:i,queryCentre:p,queryWidth:P})=>{r.fillStyle=f[F[i]],r.fillRect(p-P/2,o+3,P,7)}),E[d]>.6&&a.query!=="all"&&(r.font=`620 13px ${T}`,s.filter(({query:i,weight:p})=>i===d&&p*$>30).forEach(({queryCentre:i,weight:p})=>{r.fillStyle=f.night,r.fillText(`${Math.round(p*100)}%`,i,o-12)}))}),r.globalAlpha=1},readouts(){const t=Math.max(0,c.indexOf(a.query)),l=a.query==="all",m=_.map((o,s)=>({query:s,key:o.winnerIndex,weight:o.weights[o.winnerIndex]})).filter(({query:o})=>l||o===t).reduce((o,s)=>s.weight>o.weight?s:o),h=_.filter((o,s)=>l||s===t).reduce((o,s,O,C)=>o+z(s.weights)/Math.LN2/C.length,0);return[{label:"Strongest link",value:`${c[m.query]} to ${c[m.key]}`},{label:"Weight",value:`${Math.round(m.weight*100)}%`},{label:"Spread",value:`${h.toFixed(2)} bits`}]},dispose(){e.deleteProgram(u.program),e.deleteBuffer(n),e.deleteVertexArray(b)}}}export{Q as createSimulation,X as planRibbons};
