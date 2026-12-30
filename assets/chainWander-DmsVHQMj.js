import{r as R}from"./mcmcModel-BQQVeNG1.js";import{a as k,k as E,F as T}from"./terrain-BEtCwYbK.js";const F=`#version 300 es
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
}`;function B({gl:a,context:r,fontFamily:A,palette:e,params:M}){const d=k(a,T,F),g=a.createVertexArray();let n=M,c=null,f=0,o=null;const v=()=>{o=R({proposalSd:n.proposalSd})};return v(),{resize(i){c=i},setParams(i){i.proposalSd!==n.proposalSd&&(n=i,v())},restart(){f=0},finish(){f=10},update(i){return f+=i,!0},draw(){const{width:i,height:m,pixelRatio:b}=c,y=[a.drawingBufferWidth,a.drawingBufferHeight];a.viewport(0,0,...y),a.disable(a.BLEND),a.useProgram(d.program),a.bindVertexArray(g),a.uniform2f(d.uniform.uResolution,...y),a.uniform3fv(d.uniform.uNight,E(e.night)),a.drawArrays(a.TRIANGLES,0,3),r.setTransform(b,0,0,b,0,0),r.clearRect(0,0,i,m);const w=i/2,P=m/2-14,p=Math.min(i/11,m/5.2),h=l=>w+l*p,u=l=>P-l*p;for(const l of[-2.5,2.5])r.beginPath(),r.ellipse(h(l),u(0),1.2*p,1.2*p,0,0,Math.PI*2),r.fillStyle=e.sky,r.globalAlpha=.13,r.fill(),r.globalAlpha=1,r.setLineDash([4,3]),r.strokeStyle=e.sky,r.stroke(),r.setLineDash([]);const t=Math.min(o.chain.length,Math.floor(f/6*o.chain.length)+1);r.beginPath();for(let l=0;l<t;l+=2){const s=o.chain[l];l===0?r.moveTo(h(s[0]),u(s[1])):r.lineTo(h(s[0]),u(s[1]))}r.strokeStyle=e.steel,r.globalAlpha=.5,r.stroke(),r.globalAlpha=1;for(let l=0;l<t;l+=4){const s=o.chain[l];r.beginPath(),r.arc(h(Math.max(-5.4,Math.min(5.4,s[0]))),u(Math.max(-2.4,Math.min(2.4,s[1]))),2.4,0,Math.PI*2),r.fillStyle=s[0]>0?e.rose:e.sky,r.globalAlpha=.55,r.fill()}r.globalAlpha=1;const S=o.chain[t-1];r.beginPath(),r.arc(h(S[0]),u(S[1]),6,0,Math.PI*2),r.fillStyle=e.gold,r.shadowColor=e.gold,r.shadowBlur=12,r.fill(),r.shadowBlur=0,r.font=`600 12px ${A}`,r.fillStyle=e.paper,r.textAlign="left",r.fillText("seeded Metropolis chain on the two-mode posterior · gold is the current draw",14,20),r.fillStyle=e.steel,r.fillText("small proposal: accepts, crawls, one mode · large proposal: rejects, jumps modes",14,m-10)},readouts:()=>[{label:"Acceptance",value:`${(o.acceptance*100).toFixed(0)}%`},{label:"ESS (x)",value:o.ess.toFixed(0)},{label:"Right-mode share (truth 50%)",value:`${(o.rightShare*100).toFixed(0)}%`}],dispose(){a.deleteProgram(d.program),a.deleteVertexArray(g)}}}export{B as createSimulation};
