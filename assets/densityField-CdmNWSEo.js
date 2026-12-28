import{b as M}from"./dbscanModel-Cb075U_v.js";import{a as _,k as S,c as N,g as U,F as V}from"./terrain-BEtCwYbK.js";const x=["ice","gold","rose","mint","violet","coral","sky","lime"],P=8,O=`#version 300 es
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
}`,$=`#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
layout(location = 1) in vec3 aState;
uniform vec2 uResolution;
uniform float uScale;
uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uColours[${P}];
uniform vec3 uNoise;
out vec3 vColour;
out float vFlash;
out float vRole;
void main() {
  gl_Position = vec4(aPosition * uScale / uResolution * 2.0, 0.0, 1.0);
  float label = aState.x;
  vColour = label < 0.0 ? uNoise : uColours[int(mod(label, ${P}.0))];
  vRole = aState.z;
  float wave = fract(uTime * 0.14);
  vFlash = exp(-abs(wave - aState.y) * 14.0);
  float base = vRole > 1.5 ? 8.5 : vRole > 0.5 ? 6.0 : 4.5;
  gl_PointSize = (base + 7.0 * vFlash) * uPixelRatio;
}`,k=`#version 300 es
precision highp float;
in vec3 vColour;
in float vFlash;
in float vRole;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.4, 0.72, r);
  float halo = pow(max(0.0, 1.0 - r), 2.0) * (vRole > 1.5 ? 0.55 : 0.2);
  float alpha = vRole < 0.5 ? 0.5 : 0.95;
  outColor = vec4(mix(vColour, vec3(1.0), 0.15 + 0.7 * vFlash), (core * alpha + halo * (0.4 + vFlash)));
}`;function Y({gl:e,context:a,fontFamily:B,config:h,palette:f,params:w}){const v=_(e,V,O),s=_(e,$,k),y=e.createVertexArray(),L=x.flatMap(r=>S(f[r]));let n=w,C=h.seed,d=null,p=0,o=null,m=null,R=null,F=null;const E=()=>{o=M({dataset:n.dataset,eps:n.eps,minPts:n.minPts,noiseShare:h.noiseShare,seed:C});const r=Math.max(1,...o.depth),c=new Float32Array(o.points.flat()),t=new Float32Array(o.points.length*3);o.points.forEach((A,i)=>{t[i*3]=o.labels[i],t[i*3+1]=o.depth[i]<0?2:o.depth[i]/r,t[i*3+2]=o.roles[i]==="core"?2:o.roles[i]==="border"?1:0}),m?(e.bindBuffer(e.ARRAY_BUFFER,m),e.bufferData(e.ARRAY_BUFFER,c,e.STATIC_DRAW),e.bindBuffer(e.ARRAY_BUFFER,R),e.bufferData(e.ARRAY_BUFFER,t,e.STATIC_DRAW)):(m=N(e,c),R=N(e,t),F=U(e,[[0,2,m],[1,3,R]]))};E();const b=()=>Math.min(d.width/(h.aspect*2),d.height/2);return{resize(r){d=r},setParams(r){n=r,E()},act(){C+=1,E()},restart(){p=0},finish(){p=3},update(r){return p+=r,!0},draw(){const{width:r,height:c,pixelRatio:t}=d,A=[e.drawingBufferWidth,e.drawingBufferHeight];e.viewport(0,0,...A),e.disable(e.BLEND),e.useProgram(v.program),e.bindVertexArray(y),e.uniform2f(v.uniform.uResolution,...A),e.uniform3fv(v.uniform.uNight,S(f.night)),e.drawArrays(e.TRIANGLES,0,3),e.enable(e.BLEND),e.blendFunc(e.SRC_ALPHA,e.ONE),e.useProgram(s.program),e.bindVertexArray(F),e.uniform2f(s.uniform.uResolution,...A),e.uniform1f(s.uniform.uScale,b()*t),e.uniform1f(s.uniform.uTime,p),e.uniform1f(s.uniform.uPixelRatio,t),e.uniform3fv(s.uniform.uColours,L),e.uniform3fv(s.uniform.uNoise,S(f.steel)),e.drawArrays(e.POINTS,0,o.points.length),e.disable(e.BLEND),a.setTransform(t,0,0,t,0,0),a.clearRect(0,0,r,c);const i=([l,u])=>[r/2+l*b(),c/2-u*b()],T=o.points.map((l,u)=>u).filter(l=>o.roles[l]==="core"),D=Math.max(1,Math.floor(T.length/h.epsCircles));a.lineWidth=1,T.filter((l,u)=>u%D===0).forEach(l=>{const[u,I]=i(o.points[l]);a.beginPath(),a.arc(u,I,n.eps*b(),0,Math.PI*2),a.strokeStyle=f[x[o.labels[l]%P]],a.globalAlpha=.16,a.stroke()}),a.globalAlpha=1,a.font=`600 12px ${B}`,a.fillStyle=f.paper,a.textAlign="left",a.fillText(`eps ${n.eps.toFixed(2)} · minPts ${n.minPts}`,14,20),a.fillStyle=f.steel,a.fillText("core glows · border smaller · noise steel",14,c-14)},readouts:()=>[{label:"Clusters found",value:String(o.clusters)},{label:"ARI vs ground truth",value:o.ari.toFixed(3)},{label:"Noise share",value:`${(o.noiseFraction*100).toFixed(1)}%`}],dispose(){[v,s].forEach(({program:r})=>e.deleteProgram(r)),[m,R].forEach(r=>e.deleteBuffer(r)),[y,F].forEach(r=>e.deleteVertexArray(r))}}}export{Y as createSimulation};
