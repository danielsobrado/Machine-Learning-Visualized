import{a as Q}from"./softmaxModel-DPogUrpc.js";import{a as Y,j as G,F as Z,b as ee}from"./terrain-BK6Jtc7b.js";const re=`#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uPixelRatio;
uniform float uExtent;
uniform float uTemperature;
uniform vec2 uAxes[3];
uniform vec3 uColours[3];
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 p = (2.0 * gl_FragCoord.xy - uResolution) / min(uResolution.x, uResolution.y) * uExtent;
  vec3 z = vec3(dot(p, uAxes[0]), dot(p, uAxes[1]), dot(p, uAxes[2])) / uTemperature;
  z -= max(z.x, max(z.y, z.z));
  vec3 probability = exp(z);
  probability /= probability.x + probability.y + probability.z;
  float top = max(probability.x, max(probability.y, probability.z));
  float certainty = (top - 1.0 / 3.0) * 1.5;

  vec3 hue = uColours[0] * probability.x + uColours[1] * probability.y + uColours[2] * probability.z;
  vec3 color = mix(uNight * 1.2, hue, 0.16 + 0.60 * certainty);

  vec2 slope = vec2(dFdx(certainty), dFdy(certainty)) * min(uResolution.x, uResolution.y) * 0.16;
  vec3 normal = normalize(vec3(-slope, 1.0));
  float lit = dot(normal, normalize(vec3(-0.55, 0.62, 0.75)));
  color *= 0.42 + 0.86 * lit;

  float levels = top * 10.0;
  float line = 1.0 - smoothstep(0.2, 1.2, abs(fract(levels - 0.5) - 0.5) / max(fwidth(levels), 1e-5) / uPixelRatio);
  color = mix(color, vec3(1.0), line * 0.34 * step(fwidth(levels), 0.6) * smoothstep(0.0004, 0.004, fwidth(levels)));

  float second = top == probability.x ? max(probability.y, probability.z)
    : top == probability.y ? max(probability.x, probability.z) : max(probability.x, probability.y);
  float gap = (log(top) - log(second)) / max(fwidth(log(top) - log(second)), 1e-5);
  color += vec3(0.9, 0.96, 1.0) * 0.35 * exp(-gap / (1.6 * uPixelRatio));
  outColor = vec4(color, 1.0);
}`,oe=["cat","dog","fox"],P=["ice","gold","rose"],T=[0,1,2].map(o=>{const e=-Math.PI/2+(o+1)*Math.PI*2/3;return[Math.cos(e),Math.sin(e)]}),te=11,H=([o,e])=>T.map(([c,l])=>o*c+e*l);function le({gl:o,context:e,fontFamily:c,config:l,palette:h,params:X}){const s=Y(o,Z,re),I=o.createVertexArray(),F=ee(21);let N=X,y=[...l.start],u=[0,0,0],b=[],M=0,n=0,a=null,v=!1;const L=()=>{const r=1-(1-Math.min(1,n))**3;return l.introTemperature*(N.temperature/l.introTemperature)**r},B=()=>Q(H(y),L()),S=()=>Math.min(a.width,a.height)/2/l.extent,O=([r,i])=>[a.width/2+r*S(),a.height/2-i*S()],g=()=>{u=[0,0,0],b=[]},_=r=>{const[i,t]=T[r];return[a.width/2+i*Math.min(a.width*.42,a.height*.72),a.height/2-t*a.height*.4]},q=()=>{let r=F();const t=B().findIndex(R=>(r-=R,r<=0));b.push({picked:t<0?2:t,age:0,from:[...y],bend:(F()-.5)*90})};return{resize(r){a=r},setParams(r){N=r,n=1,g()},act:g,restart:g,finish(){n=1},pointer(r,i){return r==="down"&&(v=!0),r==="cancel"&&(v=!1),v?(r==="up"&&(v=!1),y=[(i.x-a.width/2)/S(),(a.height/2-i.y)/S()],n=1,g(),!0):!1},update(r){n=Math.min(1,n+r/l.introSeconds);const i=u[0]+u[1]+u[2];for(n===1&&i+b.length<l.maxSamples&&(M+=r*l.samplesPerSecond);M>=1;)q(),M-=1;return b=b.filter(t=>(t.age+=r/l.flightSeconds,t.age<1?!0:(u[t.picked]+=1,!1))),i<l.maxSamples},draw(){const{width:r,height:i,pixelRatio:t}=a;o.viewport(0,0,o.drawingBufferWidth,o.drawingBufferHeight),o.useProgram(s.program),o.bindVertexArray(I),o.uniform2f(s.uniform.uResolution,o.drawingBufferWidth,o.drawingBufferHeight),o.uniform1f(s.uniform.uPixelRatio,t),o.uniform1f(s.uniform.uExtent,l.extent),o.uniform1f(s.uniform.uTemperature,L()),o.uniform2fv(s.uniform.uAxes,T.flat()),o.uniform3fv(s.uniform.uColours,P.flatMap(d=>G(h[d]))),o.uniform3fv(s.uniform.uNight,G(h.night)),o.drawArrays(o.TRIANGLES,0,3),e.setTransform(t,0,0,t,0,0),e.clearRect(0,0,r,i),e.globalCompositeOperation="lighter",b.forEach(({picked:d,age:f,from:m,bend:p})=>{const[x,w]=O(m),[A,z]=_(d),W=E=>{const C=E*E*(3-2*E),U=Math.sin(Math.PI*C)*p,D=Math.hypot(A-x,z-w)||1;return[x+(A-x)*C-(z-w)/D*U,w+(z-w)*C+(A-x)/D*U]},[$,j]=W(f),[J,K]=W(Math.max(0,f-.09));e.strokeStyle=h[P[d]],e.lineCap="round",e.lineWidth=3,e.beginPath(),e.moveTo(J,K),e.lineTo($,j),e.stroke(),e.fillStyle="#ffffff",e.beginPath(),e.arc($,j,2.6,0,Math.PI*2),e.fill()}),e.globalCompositeOperation="source-over";const R=B();e.textAlign="center",e.textBaseline="middle",oe.forEach((d,f)=>{const[m,p]=_(f);e.fillStyle="rgb(6 22 42 / 0.86)",e.beginPath(),e.roundRect(m-48,p-31,96,62,4),e.fill(),e.fillStyle=h[P[f]],e.font=`680 16px ${c}`,e.fillText(d,m,p-14),e.fillStyle=h.paper,e.font=`640 17px ${c}`,e.fillText(`${(R[f]*100).toFixed(1)}%`,m,p+6),e.fillStyle="rgb(255 255 255 / 0.18)",e.fillRect(m-38,p+20,76,4),e.fillStyle=h[P[f]],e.fillRect(m-38,p+20,76*R[f],4)});const[k,V]=O(y);e.beginPath(),e.arc(k,V,te,0,Math.PI*2),e.fillStyle="rgb(6 22 42 / 0.55)",e.fill(),e.strokeStyle="#ffffff",e.lineWidth=2.5,e.stroke(),e.beginPath(),e.arc(k,V,3,0,Math.PI*2),e.fillStyle="#ffffff",e.fill()},readouts(){const r=u[0]+u[1]+u[2],i=u.map(t=>r?Math.round(100*t/r):0);return[{label:"Scores",value:H(y).map(t=>t.toFixed(1)).join(", ")},{label:"Samples",value:r.toLocaleString("en")},{label:"Sampled share",value:r?i.map(t=>`${t}%`).join(", "):"None yet"}]},dispose(){o.deleteProgram(s.program),o.deleteVertexArray(I)}}}export{le as createSimulation,H as scoresAt};
