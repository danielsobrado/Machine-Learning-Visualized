import{i as re,a as O,u as te,b as ae}from"./kMeansModel-Uobs1z1G.js";import{j as $,a as j,c as J,g as ie,F as se,b as Q}from"./terrain-BK6Jtc7b.js";const U=8,K=["ice","gold","rose","mint","violet","coral","sky","steel"],ne=`#version 300 es
precision highp float;
const int MAX = ${U};
uniform vec2 uResolution;
uniform float uScale;
uniform float uPixelRatio;
uniform int uCount;
uniform vec2 uCentres[MAX];
uniform vec3 uColours[MAX];
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 p = (gl_FragCoord.xy - uResolution * 0.5) / uScale;
  float nearest = 1e9;
  float second = 1e9;
  vec2 home = vec2(0.0);
  vec2 rival = vec2(0.0);
  vec3 hue = uNight;
  for (int i = 0; i < uCount; i++) {
    float d = distance(p, uCentres[i]);
    if (d < nearest) {
      second = nearest;
      rival = home;
      nearest = d;
      home = uCentres[i];
      hue = uColours[i];
    } else if (d < second) {
      second = d;
      rival = uCentres[i];
    }
  }
  // Distance to the bisector between the two closest centres, in pixels.
  float wall = (second * second - nearest * nearest) / max(2.0 * distance(home, rival), 1e-4) * uScale / uPixelRatio;
  vec3 color = mix(uNight, hue, 0.10 + 0.24 * exp(-nearest * 2.4));
  float rings = nearest * 11.0;
  float ring = 1.0 - smoothstep(0.0, 1.0, abs(fract(rings - 0.5) - 0.5) / fwidth(rings) / uPixelRatio);
  color += hue * ring * 0.17 * exp(-nearest * 1.2);
  color += hue * 0.42 * exp(-wall / 7.0) + vec3(0.8, 0.93, 1.0) * 0.55 * exp(-wall / 0.9);
  outColor = vec4(color, 1.0);
}`,ue=`#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
layout(location = 1) in vec2 aState;
uniform vec2 uResolution;
uniform float uScale;
uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uColours[${U}];
out vec3 vColour;
out float vFlash;
void main() {
  gl_Position = vec4(aPosition * uScale / uResolution * 2.0, 0.0, 1.0);
  vFlash = exp(-max(0.0, uTime - aState.y) * 3.2) * step(0.0, uTime - aState.y);
  vColour = uColours[int(aState.x + 0.5)];
  gl_PointSize = (7.0 + 9.0 * vFlash) * uPixelRatio;
}`,le=`#version 300 es
precision highp float;
in vec3 vColour;
in float vFlash;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float radius = mix(0.58, 0.40, vFlash);
  float core = 1.0 - smoothstep(radius - 0.16, radius, r);
  float halo = vFlash * pow(max(0.0, 1.0 - r), 2.0);
  outColor = vec4(mix(vColour, vec3(1.0), 0.15 + 0.75 * vFlash), core * 0.92 + halo * 0.6);
}`;function fe({blobs:e,points:r,dataSeed:l}){const c=Q(l),E=()=>Math.sqrt(-2*Math.log(1-c()))*Math.cos(2*Math.PI*c());return e.flatMap(([i,b,n,f,m,w])=>Array.from({length:Math.round(r*w)},()=>{const d=E()*n,S=E()*f;return[i+d*Math.cos(m)-S*Math.sin(m),b+d*Math.sin(m)+S*Math.cos(m)]}))}function me({gl:e,context:r,config:l,palette:c,params:E}){const i=fe(l),b=K.flatMap(o=>$(c[o])),n=j(e,se,ne),f=j(e,ue,le),m=e.createVertexArray(),w=J(e,new Float32Array(i.flat())),d=new Float32Array(i.length*2),S=J(e,d.byteLength,e.DYNAMIC_DRAW),X=ie(e,[[0,2,w],[1,2,S]]);let W=E,z=3,R=null,F=0,v,A,P,I,s,T,h,k;const G=o=>{I=h?ae(h,o):i.length,o.forEach((t,a)=>{if(!h||h[a]!==t){const u=Math.hypot(i[a][0]-s[t][0],i[a][1]-s[t][1]);d[a*2+1]=F+Math.min(1,u)*l.assignSeconds}d[a*2]=t}),h=o,e.bindBuffer(e.ARRAY_BUFFER,S),e.bufferSubData(e.ARRAY_BUFFER,0,d)},y=o=>{s=o,T=o,k=o.map(t=>[t]),h=null,P=0,v="assign",A=0,G(O(i,s))},N=()=>{const o=Q(z);return Array.from({length:W.clusters},()=>[...i[Math.floor(o()*i.length)]])};y(N());const H=()=>(A=0,v==="assign"?P>0&&I===0?!1:(T=s,s=te(i,h,s),k.forEach((o,t)=>o.push(s[t])),P+=1,v="move",!0):(v="assign",G(O(i,s)),P<l.maxIterations)),Z=()=>{if(v!=="move")return s;const t=1-(1-Math.min(1,A/l.moveSeconds))**3;return s.map((a,u)=>a.map((C,p)=>T[u][p]+(C-T[u][p])*t))},M=()=>Math.min(R.width/(l.aspect*2),R.height/2);return{resize(o){R=o},setParams(o){W=o,y(N())},act(){z+=1,y(N())},restart(){y(N())},finish(){for(;H(););F+=10},pointer(o,t){if(o!=="up")return!1;const a=[(t.x-R.width/2)/M(),(R.height/2-t.y)/M()],[u]=O([a],s);return y(s.map((C,p)=>p===u?a:C)),!0},update(o){F+=o,A+=o;const t=v==="assign"?l.assignSeconds*1.6:l.moveSeconds;return A<t||H()},draw(){const{width:o,height:t,pixelRatio:a}=R,u=Z(),C=new Float32Array(U*2);C.set(u.flat());const p=M()*a,V=[e.drawingBufferWidth,e.drawingBufferHeight];e.viewport(0,0,...V),e.disable(e.BLEND),e.useProgram(n.program),e.bindVertexArray(m),e.uniform2f(n.uniform.uResolution,...V),e.uniform1f(n.uniform.uScale,p),e.uniform1f(n.uniform.uPixelRatio,a),e.uniform1i(n.uniform.uCount,u.length),e.uniform2fv(n.uniform.uCentres,C),e.uniform3fv(n.uniform.uColours,b),e.uniform3fv(n.uniform.uNight,$(c.night)),e.drawArrays(e.TRIANGLES,0,3),e.enable(e.BLEND),e.blendFunc(e.SRC_ALPHA,e.ONE_MINUS_SRC_ALPHA),e.useProgram(f.program),e.uniform2f(f.uniform.uResolution,...V),e.uniform1f(f.uniform.uScale,p),e.uniform1f(f.uniform.uTime,F),e.uniform1f(f.uniform.uPixelRatio,a),e.uniform3fv(f.uniform.uColours,b),e.bindVertexArray(X),e.drawArrays(e.POINTS,0,i.length),r.setTransform(a,0,0,a,0,0),r.clearRect(0,0,o,t);const x=([D,_])=>[o/2+D*M(),t/2-_*M()];u.forEach((D,_)=>{const ee=c[K[_]],g=[...k[_].slice(0,v==="move"?-1:void 0),D].map(x);r.lineJoin="round",r.beginPath(),g.forEach(([L,B],oe)=>oe?r.lineTo(L,B):r.moveTo(L,B)),r.strokeStyle=c.night,r.lineWidth=6,r.stroke(),r.strokeStyle="#ffffff",r.lineWidth=2.2,r.stroke(),g.slice(0,-1).forEach(([L,B])=>{r.beginPath(),r.arc(L,B,3,0,Math.PI*2),r.fillStyle="#ffffff",r.fill()});const[Y,q]=g[g.length-1];r.beginPath(),r.arc(Y,q,12,0,Math.PI*2),r.fillStyle=c.night,r.fill(),r.strokeStyle="#ffffff",r.lineWidth=2.5,r.stroke(),r.beginPath(),r.arc(Y,q,5.5,0,Math.PI*2),r.fillStyle=ee,r.fill()})},readouts:()=>[{label:"Round",value:String(P)},{label:"Points that switched",value:I.toLocaleString("en")},{label:"Total squared distance",value:re(i,h,s).toFixed(1)}],dispose(){[n,f].forEach(({program:o})=>e.deleteProgram(o)),[w,S].forEach(o=>e.deleteBuffer(o)),[m,X].forEach(o=>e.deleteVertexArray(o))}}}export{fe as createBlobs,me as createSimulation};
