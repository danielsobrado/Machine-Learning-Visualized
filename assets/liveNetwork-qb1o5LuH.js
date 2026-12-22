import{b as U,a as D,k as j,F as k}from"./terrain-BEtCwYbK.js";const V=2,z={beta1:.9,beta2:.999,epsilon:1e-8},q=t=>1/(1+Math.exp(-t)),G={spiral(t,r){const e=t*3.1*Math.PI+(r?Math.PI:0),o=.08+.9*t;return[o*Math.cos(e),o*Math.sin(e)]},rings(t,r,e){const o=r?.34*Math.sqrt(e()):.66+.26*e();return[o*Math.cos(t*Math.PI*2),o*Math.sin(t*Math.PI*2)]},checker(t,r,e){const o=Math.floor(e()*8),u=Math.floor(o/2),n=o%2*2+(u+r)%2,a=i=>-.96+.48*(i+.1+.8*e());return[a(n),a(u)]}};function $(t,r,e,o){const u=U(o);return Array.from({length:r},(n,a)=>{const i=a%2,[m,f]=G[t](a/r,i,u);return{x:m+(u()-.5)*2*e,y:f+(u()-.5)*2*e,label:i}})}function K(t,r){const e=U(r),o=(u,n)=>Float64Array.from({length:u},()=>(e()*2-1)*n);return{hidden:t,w1:o(t*V,2.2),b1:o(t,.8),w2:o(t*t,1.1),b2:o(t,.4),w3:o(t,.8),b3:new Float64Array(1)}}const B=["w1","b1","w2","b2","w3","b3"];function X(t,r,e,o,u){const{hidden:n}=t;let a=t.b3[0];for(let i=0;i<n;i+=1)o[i]=Math.tanh(t.w1[i*2]*r+t.w1[i*2+1]*e+t.b1[i]);for(let i=0;i<n;i+=1){let m=t.b2[i];for(let f=0;f<n;f+=1)m+=t.w2[i*n+f]*o[f];u[i]=Math.tanh(m),a+=t.w3[i]*u[i]}return q(a)}function N(t,r){const{hidden:e}=t,o=Object.fromEntries(B.map(f=>[f,new Float64Array(t[f].length)])),u=new Float64Array(e),n=new Float64Array(e),a=new Float64Array(e);let i=0,m=0;return r.forEach(({x:f,y:b,label:s})=>{const p=X(t,f,b,u,n),y=Math.min(1-1e-9,Math.max(1e-9,p));i-=Math.log(s?y:1-y),m+=p>.5==!!s?1:0;const w=(p-s)/r.length;a.fill(0),o.b3[0]+=w;for(let l=0;l<e;l+=1){o.w3[l]+=w*n[l];const h=w*t.w3[l]*(1-n[l]**2);o.b2[l]+=h;for(let M=0;M<e;M+=1)o.w2[l*e+M]+=h*u[M],a[M]+=h*t.w2[l*e+M]}for(let l=0;l<e;l+=1){const h=a[l]*(1-u[l]**2);o.b1[l]+=h,o.w1[l*2]+=h*f,o.w1[l*2+1]+=h*b}}),{loss:i/r.length,accuracy:m/r.length,gradient:o}}function Y(t,r,e){const o=Object.fromEntries(B.map(n=>[n,{mean:new Float64Array(t[n].length),variance:new Float64Array(t[n].length)}]));let u=0;return()=>{u+=1;const n=N(t,r),a=e*Math.sqrt(1-z.beta2**u)/(1-z.beta1**u);return B.forEach(i=>{const{mean:m,variance:f}=o[i],b=n.gradient[i];for(let s=0;s<b.length;s+=1)m[s]=z.beta1*m[s]+(1-z.beta1)*b[s],f[s]=z.beta2*f[s]+(1-z.beta2)*b[s]**2,t[i][s]-=a*m[s]/(Math.sqrt(f[s])+z.epsilon)}),n}}const J=t=>`#version 300 es
precision highp float;
const int H = ${t};
uniform vec4 uTile;
uniform float uExtent;
uniform float uPixelRatio;
uniform int uLayer;
uniform int uUnit;
uniform vec2 uW1[H];
uniform float uB1[H];
uniform float uW2[H * H];
uniform float uB2[H];
uniform float uW3[H];
uniform float uB3;
uniform vec3 uCold;
uniform vec3 uWarm;
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 p = ((gl_FragCoord.xy - uTile.xy) / uTile.zw * 2.0 - 1.0) * uExtent;
  float value;
  if (uLayer == 0) {
    value = clamp(p[uUnit], -1.0, 1.0);
  } else {
    float first[H];
    for (int i = 0; i < H; i++) first[i] = tanh(dot(uW1[i], p) + uB1[i]);
    if (uLayer == 1) {
      value = first[uUnit];
    } else {
      float second[H];
      float total = uB3;
      for (int j = 0; j < H; j++) {
        float sum = uB2[j];
        for (int i = 0; i < H; i++) sum += uW2[j * H + i] * first[i];
        second[j] = tanh(sum);
        total += uW3[j] * second[j];
      }
      value = uLayer == 2 ? second[uUnit] : tanh(total * 0.5);
    }
  }
  float strength = abs(value);
  vec3 hue = value > 0.0 ? uWarm : uCold;
  vec3 color = mix(uNight * 1.5, hue, 0.08 + 0.44 * pow(strength, 0.85));
  float slope = max(fwidth(value), 1e-5);
  if (uLayer == 3) {
    float steps = value * 5.0;
    float line = 1.0 - smoothstep(0.0, 1.2 * uPixelRatio, abs(fract(steps - 0.5) - 0.5) / max(fwidth(steps), 1e-5));
    color = mix(color, vec3(1.0), line * 0.14);
    float edge = abs(value) / slope;
    color += vec3(1.0, 0.96, 0.88) * (0.95 * exp(-edge / (1.1 * uPixelRatio)) + 0.30 * exp(-edge / (7.0 * uPixelRatio)));
  } else {
    color += vec3(1.0) * 0.55 * exp(-abs(value) / slope / uPixelRatio);
  }
  outColor = vec4(color, 1.0);
}`,Q=640,Z=Math.PI*2;function tt({width:t,height:r},e){if(t<Q){const s=(t-40-5*(e-1))/e,p=26,y=Math.min(t-20*2,r-20*2-(s+p)*2),w=l=>Array.from({length:e},(h,M)=>({x:20+M*(s+5),y:20+y+p+l*(s+p),size:s}));return{vertical:!0,layers:[[],w(1),w(0),[{x:(t-y)/2,y:20,size:y}]]}}const u=8,n=Math.min(58,(r-20*2-u*(e-1))/e),a=Math.min(r-20*2,t*.5),i=n*e+u*(e-1),m=t-20*2-a-n*3,f=(b,s)=>Array.from({length:s},(p,y)=>({x:20+b*(n+m/3),y:(r-i)/2+(e-s)*.5*(n+u)+y*(n+u),size:n}));return{vertical:!1,layers:[f(0,2),f(1,e),f(2,e),[{x:t-20-a,y:(r-a)/2,size:a}]]}}function rt({gl:t,context:r,config:e,palette:o,params:u}){const{hidden:n}=e,a=D(t,k,J(n)),i=t.createVertexArray(),m=j(o.night);let f=u,b=5,s,p,y,w,l,h,M=0,L=null,I=null;const F=()=>{p=$(f.dataset,e.points,e.noise,3),s=K(n,b),y=Y(s,p,e.rate),w=N(s,p),l=0,h=0},_=()=>{w=y(),l+=1};F();const W=(c,E,d)=>{if(Math.abs(d)<.08)return;const[P,T,R,v]=L.vertical?[c.x+c.size/2,c.y,E.x+E.size/2,E.y+E.size]:[c.x+c.size,c.y+c.size/2,E.x,E.y+E.size/2];r.beginPath(),r.moveTo(P,T),L.vertical?r.bezierCurveTo(P,(T+v)/2,R,(T+v)/2,R,v):r.bezierCurveTo((P+R)/2,T,(P+R)/2,v,R,v),r.strokeStyle=d>0?o.gold:o.sky,r.globalAlpha=Math.min(.85,.1+Math.abs(d)*.22),r.lineWidth=Math.min(4,.5+Math.abs(d)*.75),r.stroke()};return{resize(c){I=c,L=tt(c,n)},setParams(c){f=c,F()},act(){b+=1,F()},restart:F,finish(){for(;l<e.maxSteps;)_()},update(c){for(M+=c,h=Math.min(e.maxSteps-l,h+c*e.stepsPerSecond);h>=1;)_(),h-=1;return l<e.maxSteps-1},draw(){const{width:c,height:E,pixelRatio:d}=I;t.disable(t.SCISSOR_TEST),t.clearColor(...m,1),t.clear(t.COLOR_BUFFER_BIT),t.enable(t.SCISSOR_TEST),t.useProgram(a.program),t.bindVertexArray(i),t.uniform2fv(a.uniform.uW1,s.w1),t.uniform1fv(a.uniform.uB1,s.b1),t.uniform1fv(a.uniform.uW2,s.w2),t.uniform1fv(a.uniform.uB2,s.b2),t.uniform1fv(a.uniform.uW3,s.w3),t.uniform1f(a.uniform.uB3,s.b3[0]),t.uniform1f(a.uniform.uExtent,e.extent),t.uniform1f(a.uniform.uPixelRatio,d),t.uniform3fv(a.uniform.uCold,j(o.sky)),t.uniform3fv(a.uniform.uWarm,j(o.gold)),t.uniform3fv(a.uniform.uNight,m),L.layers.forEach((A,S)=>A.forEach((x,C)=>{const H=[x.x,E-x.y-x.size,x.size,x.size].map(g=>Math.round(g*d));t.viewport(...H),t.scissor(...H),t.uniform4f(a.uniform.uTile,...H),t.uniform1i(a.uniform.uLayer,S),t.uniform1i(a.uniform.uUnit,C),t.drawArrays(t.TRIANGLES,0,3)})),r.setTransform(d,0,0,d,0,0),r.clearRect(0,0,c,E),r.setLineDash([10,5]),r.lineDashOffset=-M*26;const[P,T,R,[v]]=L.layers;T.forEach((A,S)=>P.forEach((x,C)=>W(x,A,s.w1[S*2+C]))),R.forEach((A,S)=>T.forEach((x,C)=>W(x,A,s.w2[S*n+C]))),R.forEach((A,S)=>W(A,v,s.w3[S])),r.setLineDash([]),r.globalAlpha=1;const O=Math.max(2.6,v.size/105);p.forEach(({x:A,y:S,label:x})=>{r.beginPath(),r.arc(v.x+(A/e.extent+1)/2*v.size,v.y+(1-S/e.extent)/2*v.size,O,0,Z),r.fillStyle=x?"#ffd98f":"#8fdcff",r.fill(),r.strokeStyle=o.night,r.lineWidth=1.4,r.stroke()})},readouts:()=>[{label:"Training step",value:l.toLocaleString("en")},{label:"Loss",value:w.loss.toFixed(3)},{label:"Correct",value:`${Math.round(w.accuracy*100)}%`}],dispose(){t.deleteProgram(a.program),t.deleteVertexArray(i)}}}export{rt as createSimulation};
