import{T as S,b as F,S as g}from"./ssmModel-I5H7SCYl.js";import{a as N,k,F as L}from"./terrain-BEtCwYbK.js";const C=`#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float vignette = exp(-length(uv - 0.5) * 1.4);
  vec3 color = uNight * (0.85 + 0.5 * vignette);
  vec2 grid = abs(fract(uv * vec2(48.0, 28.0)) - 0.5);
  float line = 1.0 - smoothstep(0.46, 0.5, max(grid.x, grid.y));
  color += vec3(0.45, 0.65, 0.85) * line * 0.04;
  outColor = vec4(color, 1.0);
}`;function D({gl:a,context:e,fontFamily:T,palette:l,params:z}){const v=N(a,L,C),M=a.createVertexArray();let i=z,R=null,b=0,d=null;const y=()=>{d=F({delta:i.delta,stateSize:Math.round(i.stateSize),mode:i.mode})};return y(),{resize(r){R=r},setParams(r){r.delta===i.delta&&r.stateSize===i.stateSize&&r.mode===i.mode||(i=r,y())},restart(){b=0},finish(){b=10},update(r){return b+=r,!0},draw(){const{width:r,height:p,pixelRatio:w}=R,E=[a.drawingBufferWidth,a.drawingBufferHeight];a.viewport(0,0,...E),a.disable(a.BLEND),a.useProgram(v.program),a.bindVertexArray(M),a.uniform2f(v.uniform.uResolution,...E),a.uniform3fv(v.uniform.uNight,k(l.night)),a.drawArrays(a.TRIANGLES,0,3),e.setTransform(w,0,0,w,0,0),e.clearRect(0,0,r,p);const h=Math.round(i.stateSize),m=56,u=44,t=(r-m-24)/g,n=Math.min(16,(p-u-96)/h),c=Math.min(g,Math.floor(b/6*g)+1),A=Math.max(.01,...d.main.states.flatMap(o=>o.map(Math.abs)));for(let o=0;o<c;o+=1)for(let s=0;s<h;s+=1){const f=d.main.states[o][s];e.globalAlpha=Math.min(1,Math.abs(f)/A)*.95+.04,e.fillStyle=f>=0?l.sky:l.rose,e.shadowColor=e.fillStyle,e.shadowBlur=Math.abs(f)/A>.6?6:0,e.fillRect(m+o*t,u+s*n,Math.max(1,t-1),Math.max(1,n-1))}e.shadowBlur=0,e.globalAlpha=1,e.strokeStyle=l.gold,e.lineWidth=2,e.strokeRect(m+S*t-1,u-3,t+2,h*n+6),e.strokeStyle=l.paper,e.lineWidth=1,e.beginPath(),e.moveTo(m+c*t,u-6),e.lineTo(m+c*t,u+h*n+6),e.stroke(),d.inputs.forEach((o,s)=>{if(s>=c)return;const f=Math.abs(o)*22;e.fillStyle=s===S?l.gold:l.steel,e.globalAlpha=s===S?1:.55,e.fillRect(m+s*t,u+h*n+34-f,Math.max(1,t-1),f)}),e.globalAlpha=1,e.font=`600 12px ${T}`,e.fillStyle=l.paper,e.textAlign="left",e.fillText(`state by mode and time · gold column = marked target · ${i.mode==="lti"?"fixed Delta: distractors overwrite":"selective Delta: write, then freeze"}`,14,20),e.fillStyle=l.steel,e.fillText("rows are modes, slow at top · bars below are the input stream",14,p-10)},readouts:()=>[{label:"Selective recall RMSE",value:d.selective.recallRmse.toFixed(3)},{label:"Fixed-Delta recall RMSE",value:d.lti.recallRmse.toFixed(3)},{label:"Slowest half-life",value:`${d.slowestHalfLife.toFixed(0)} steps`}],dispose(){a.deleteProgram(v.program),a.deleteVertexArray(M)}}}export{D as createSimulation};
