import{p as F,a as N,e as L}from"./distributedModel-BZQIeTD4.js";import{a as $,k,F as x}from"./terrain-BEtCwYbK.js";const C=`#version 300 es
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
}`;function V({gl:s,context:e,fontFamily:m,palette:a,params:E}){const l=$(s,x,C),b=s.createVertexArray();let i=E,g=null,t=0,p=null,c=null;const v=()=>{p=N(i.stages,i.microbatches),c=L({stages:i.stages,microbatches:i.microbatches,bandwidthGBs:i.bandwidthGBs})};return v(),{resize(r){g=r},setParams(r){r.stages===i.stages&&r.microbatches===i.microbatches&&r.bandwidthGBs===i.bandwidthGBs||(i=r,t=0,v())},restart(){t=0},finish(){t=10},update(r){return t+=r,t<7},draw(){const{width:r,height:u,pixelRatio:y}=g,R=[s.drawingBufferWidth,s.drawingBufferHeight];s.viewport(0,0,...R),s.disable(s.BLEND),s.useProgram(l.program),s.bindVertexArray(b),s.uniform2f(l.uniform.uResolution,...R),s.uniform3fv(l.uniform.uNight,k(a.night)),s.drawArrays(s.TRIANGLES,0,3),e.setTransform(y,0,0,y,0,0),e.clearRect(0,0,r,u);const d=i.microbatches+i.stages-1,f=72,P=20,h=52,S=48,w=(r-f-P)/d,n=(u-h-S)/i.stages,T=Math.min(d,t/5*d),A=[a.sky,a.mint,a.rose,a.gold];for(const o of p)e.font=`600 12px ${m}`,e.textAlign="right",e.fillStyle=a.steel,e.fillText(`stage ${o.stage}`,f-8,h+o.stage*n+n/2+4),o.cells.forEach((B,G)=>{G>=T||(e.globalAlpha=B>=0?.9:.16,e.fillStyle=B>=0?A[o.stage%A.length]:a.steel,e.fillRect(f+G*w+.5,h+o.stage*n+1,Math.max(w-1,1),Math.max(n-2,1)))});e.globalAlpha=1,e.font=`600 12px ${m}`,e.textAlign="left",e.fillStyle=a.paper,e.fillText("Parallelism moves the bottleneck; it does not remove it",14,20),e.fillStyle=a.steel,e.fillText("pipeline schedule from the lesson accounting model; dark cells are the bubble, paid GPUs idling",14,u-12)},readouts:()=>[{label:"Pipeline bubble",value:`${(F(i.stages,i.microbatches)*100).toFixed(0)}% idle`},{label:"Step efficiency at this bandwidth",value:`${(c.step.efficiency*100).toFixed(0)}%`},{label:"ZeRO-3 state per GPU (70B, 64 GPUs)",value:`${c.memory.zero3.gb.toFixed(1)} GB`}],dispose(){s.deleteProgram(l.program),s.deleteVertexArray(b)}}}export{V as createSimulation};
