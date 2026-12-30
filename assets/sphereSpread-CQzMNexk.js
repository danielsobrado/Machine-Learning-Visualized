import{t as $}from"./contrastiveModel-BTxZzZ-s.js";import{a as I,k as V,F as _}from"./terrain-BEtCwYbK.js";const z=`#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float vignette = exp(-length(uv - 0.5) * 1.4);
  vec3 color = uNight * (0.85 + 0.5 * vignette);
  vec2 grid = abs(fract(uv * vec2(40.0, 24.0)) - 0.5);
  float line = 1.0 - smoothstep(0.46, 0.5, max(grid.x, grid.y));
  color += vec3(0.45, 0.65, 0.85) * line * 0.045;
  outColor = vec4(color, 1.0);
}`,G=["gold","sky","rose","mint","violet","coral"];function W({gl:o,context:r,fontFamily:L,palette:l,params:P}){const u=I(o,_,z),v=o.createVertexArray();let a=P,b=null,h=0,n=null;const y=()=>{n=$({tau:a.tau,batch:Math.round(a.batch),strength:a.strength,mode:a.mode})};return y(),{resize(s){b=s},setParams(s){s.tau===a.tau&&s.batch===a.batch&&s.strength===a.strength&&s.mode===a.mode||(a=s,y())},restart(){h=0},finish(){h=10},update(s){return h+=s,!0},draw(){const{width:s,height:c,pixelRatio:M}=b,A=[o.drawingBufferWidth,o.drawingBufferHeight];o.viewport(0,0,...A),o.disable(o.BLEND),o.useProgram(u.program),o.bindVertexArray(v),o.uniform2f(u.uniform.uResolution,...A),o.uniform3fv(u.uniform.uNight,V(l.night)),o.drawArrays(o.TRIANGLES,0,3),r.setTransform(M,0,0,M,0,0),r.clearRect(0,0,s,c);const R=s/2,S=c/2+8,m=Math.min(s,c)/2-52;r.beginPath(),r.arc(R,S,m,0,Math.PI*2),r.strokeStyle=l.steel,r.globalAlpha=.5,r.setLineDash([4,4]),r.stroke(),r.setLineDash([]),r.globalAlpha=1;const e=n.snapshots,w=Math.min(1,h/6)*(e.length-1),i=Math.min(e.length-2,Math.floor(w)),p=w-i,g=p*p*(3-2*p),F=Math.max(.2,...e.flatMap(t=>t.points.flatMap(([d,f])=>[Math.abs(d),Math.abs(f)]))),C=t=>R+t/F*m,E=t=>S-t/F*m;e[i].points.forEach(([t,d],f)=>{const[T,k]=e[i+1].points[f],B=t+(T-t)*g,D=d+(k-d)*g;r.beginPath(),r.arc(C(B),E(D),3.4,0,Math.PI*2),r.fillStyle=l[G[e[i].labels[f]]]||l.sky,r.shadowColor=r.fillStyle,r.shadowBlur=7,r.fill()}),r.shadowBlur=0;const N=Math.round(e[i].step+(e[i+1].step-e[i].step)*g);r.font=`600 12px ${L}`,r.fillStyle=l.paper,r.textAlign="left",r.fillText(`training step ${N} · colour = planted class (never shown)`,14,20),r.fillStyle=l.steel,r.fillText("points = held-out embeddings, PCA to 2-D · same colours should gather, colours should spread apart",14,c-10)},readouts:()=>[{label:"Probe accuracy",value:`${(n.probeAccuracy*100).toFixed(0)}%`},{label:"Loss vs floor",value:`${n.loss.toFixed(2)} / ${n.lossFloor.toFixed(2)}`},{label:"Uniformity",value:n.uniformity.toFixed(2)}],dispose(){o.deleteProgram(u.program),o.deleteVertexArray(v)}}}export{W as createSimulation};
