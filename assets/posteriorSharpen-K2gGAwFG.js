import{d as R}from"./inContextLearningModel-BJcVt9hG.js";import{a as P,k as w,F}from"./terrain-BEtCwYbK.js";const M=`#version 300 es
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
}`;function B({gl:o,context:e,fontFamily:S,palette:s,params:k}){const f=P(o,F,M),c=o.createVertexArray();let d=k,v=null,t=0,a=null;const g=()=>{a=R({seed:7,shots:24,flipShare:d.flipPct/100})};g();const b=()=>{const r=Math.min(a.frames.length-1,Math.floor(t/5*a.frames.length));return a.frames[r]};return{resize(r){v=r},setParams(r){r.flipPct!==d.flipPct&&(d=r,t=0,g())},restart(){t=0},finish(){t=10},update(r){return t+=r,t<6},draw(){const{width:r,height:l,pixelRatio:y}=v,A=[o.drawingBufferWidth,o.drawingBufferHeight];o.viewport(0,0,...A),o.disable(o.BLEND),o.useProgram(f.program),o.bindVertexArray(c),o.uniform2f(f.uniform.uResolution,...A),o.uniform3fv(f.uniform.uNight,w(s.night)),o.drawArrays(o.TRIANGLES,0,3),e.setTransform(y,0,0,y,0,0),e.clearRect(0,0,r,l);const u=b(),i=l-52,E=52,p=(r-80)/u.posterior.length;u.posterior.forEach((n,m)=>{const T=40+m*p,h=Math.max(n*(i-E),2);e.globalAlpha=m===a.trueTask?1:.75,e.fillStyle=m===a.trueTask?s.gold:s.sky,e.fillRect(T+2,i-h,p-4,h),m===a.trueTask&&(e.globalAlpha=1,e.strokeStyle=s.paper,e.strokeRect(T+2,i-h,p-4,h))}),e.globalAlpha=1,e.strokeStyle=s.steel,e.beginPath(),e.moveTo(40,i),e.lineTo(r-40,i),e.stroke();for(let n=0;n<u.n;n+=1)e.fillStyle=s.mint,e.beginPath(),e.arc(44+n*((r-88)/23),i+14,3,0,2*Math.PI),e.fill();e.font=`600 12px ${S}`,e.textAlign="left",e.fillStyle=s.paper,e.fillText("Demonstrations sharpen the task posterior; the weights never move",14,20),e.fillStyle=s.steel,e.fillText(`gold bar is the planted true task ${a.trueTask}; ${u.n} demonstrations shown, exact Bayes over 16 tasks (toy, not an LLM)`,14,l-12)},readouts:()=>{const r=b(),l=a.frames[a.frames.length-1];return[{label:"Posterior on true task",value:`${r.postTrue.toFixed(2)} after ${r.n} demos`},{label:"Exact test MSE now",value:r.mse.toFixed(3)},{label:"MSE after all 24 demos (cost of flips)",value:l.mse.toFixed(3)}]},dispose(){o.deleteProgram(f.program),o.deleteVertexArray(c)}}}export{B as createSimulation};
