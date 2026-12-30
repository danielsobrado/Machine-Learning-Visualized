import{m as F,a as N,r as S,t as C}from"./tsneModel-B-C6DKnB.js";import{a as L,k,F as V}from"./terrain-BEtCwYbK.js";const _=`#version 300 es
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
}`;function I({gl:t,context:r,fontFamily:M,palette:i,params:A}){const d=L(t,V,_),g=t.createVertexArray();let s=A,y=null,l=0,u=null;const v=()=>{const e=F(s.dataset,7),a=s.method==="umap"?N({points:e.points,perplexity:s.perplexity}):S({points:e.points,perplexity:s.perplexity});u={data:e,run:a,trust:C(e.points,a.Y,5)}};v();const R=e=>{const a=u.run.snapshots,p=Math.min(1,Math.max(0,e))*(a.length-1),m=Math.floor(p),f=Math.min(a.length-1,m+1),c=p-m;return a[m].Y.map((o,n)=>[o[0]+(a[f].Y[n][0]-o[0])*c,o[1]+(a[f].Y[n][1]-o[1])*c])};return{resize(e){y=e},setParams(e){e.perplexity===s.perplexity&&e.method===s.method&&e.dataset===s.dataset||(s=e,l=0,v())},restart(){l=0},finish(){l=10},update(e){return l+=e,l<7},draw(){const{width:e,height:a,pixelRatio:p}=y,m=[t.drawingBufferWidth,t.drawingBufferHeight];t.viewport(0,0,...m),t.disable(t.BLEND),t.useProgram(d.program),t.bindVertexArray(g),t.uniform2f(d.uniform.uResolution,...m),t.uniform3fv(d.uniform.uNight,k(i.night)),t.drawArrays(t.TRIANGLES,0,3),r.setTransform(p,0,0,p,0,0),r.clearRect(0,0,e,a);const f=R(l/6),c=u.run.Y,o=c.map(h=>h[0]),n=c.map(h=>h[1]),E=Math.max(...o)-Math.min(...o)||1,P=Math.max(...n)-Math.min(...n)||1,b=Math.min((e-70)/E,(a-80)/P),T=(Math.max(...o)+Math.min(...o))/2,w=(Math.max(...n)+Math.min(...n))/2,x=[i.sky,i.rose,i.mint,i.gold];f.forEach((h,Y)=>{r.beginPath(),r.arc(e/2+(h[0]-T)*b,a/2-(h[1]-w)*b,3.2,0,Math.PI*2),r.fillStyle=x[u.data.labels[Y]%x.length],r.globalAlpha=.8,r.fill()}),r.globalAlpha=1,r.font=`600 12px ${M}`,r.fillStyle=i.paper,r.textAlign="left",r.fillText("seeded embedding settling from PCA init · colour is the planted label",14,20),r.fillStyle=i.steel,r.fillText("neighbours are preserved; gaps, areas and densities are not",14,a-10)},readouts:()=>[{label:"Trustworthiness (k=5)",value:u.trust.toFixed(3)},{label:s.method==="umap"?"Cross-entropy":"KL(P‖Q)",value:u.run.loss.toFixed(3)},{label:s.method==="umap"?"n_neighbors":"Perplexity",value:String(s.perplexity)}],dispose(){t.deleteProgram(d.program),t.deleteVertexArray(g)}}}export{I as createSimulation};
