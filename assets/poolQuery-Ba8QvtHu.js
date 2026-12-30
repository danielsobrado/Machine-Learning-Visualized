import{r as R,b as P}from"./activeLearningModel-BHVjW3_a.js";import{a as w,k as E,F as L}from"./terrain-BEtCwYbK.js";const F=`#version 300 es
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
}`;function k({gl:i,context:e,fontFamily:S,palette:a,params:T}){const n=w(i,L,F),b=i.createVertexArray();let s=T,y=null,t=0,l=null;const c=()=>{l=R(s.strategy,{outlierShare:s.outlierPct/100,init:10,budget:80})};return c(),{resize(o){y=o},setParams(o){o.strategy===s.strategy&&o.outlierPct===s.outlierPct||(s=o,t=0,c())},restart(){t=0},finish(){t=10},update(o){return t+=o,t<7},draw(){const{width:o,height:m,pixelRatio:g}=y,p=[i.drawingBufferWidth,i.drawingBufferHeight];i.viewport(0,0,...p),i.disable(i.BLEND),i.useProgram(n.program),i.bindVertexArray(b),i.uniform2f(n.uniform.uResolution,...p),i.uniform3fv(n.uniform.uNight,E(a.night)),i.drawArrays(i.TRIANGLES,0,3),e.setTransform(g,0,0,g,0,0),e.clearRect(0,0,o,m);const f=s.outlierPct>0?4.4:2.3,d=r=>30+(r+f)/(2*f)*(o-60),h=r=>44+(1-(r+f)/(2*f))*(m-84),A=new Set(l.queried),v=Math.min(l.queried.length,Math.floor(t/5*l.queried.length)+1);e.strokeStyle=a.steel,e.setLineDash([5,4]),e.beginPath();for(let r=0;r<=40;r+=1){const u=-2.3+4.6*r/40;r===0?e.moveTo(d(u),h(P(u))):e.lineTo(d(u),h(P(u)))}e.stroke(),e.setLineDash([]);for(const r of l.pool)A.has(r)||(e.globalAlpha=r.outlier?.55:.3,e.fillStyle=r.outlier?a.rose:r.label?a.sky:a.mint,e.beginPath(),e.arc(d(r.x),h(r.y),r.outlier?2.4:1.8,0,2*Math.PI),e.fill());l.queried.slice(0,v).forEach((r,u)=>{e.globalAlpha=.95,e.fillStyle=a.gold,e.beginPath(),e.arc(d(r.x),h(r.y),u===v-1?5:3.4,0,2*Math.PI),e.fill()}),e.globalAlpha=1,e.font=`600 12px ${S}`,e.textAlign="left",e.fillStyle=a.paper,e.fillText("Uncertainty spends labels where the boundary is, or where the outliers are",14,20),e.fillStyle=a.steel,e.fillText("gold points are queried labels in order, from the lesson pool model; dashed is the planted boundary",14,m-12)},readouts:()=>[{label:"Labels to 95% test accuracy",value:l.labelsTo(.95)===null?"not by 80":`${l.labelsTo(.95)} labels`},{label:"Test accuracy at 80 labels",value:`${(l.final*100).toFixed(1)}%`},{label:"Queries spent on outliers",value:`${(l.outlierShareQueried*100).toFixed(0)}%`}],dispose(){i.deleteProgram(n.program),i.deleteVertexArray(b)}}}export{k as createSimulation};
