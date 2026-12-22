var B={surface:{bowl:.34,wells:[[.52,-.3,1.05,5.5],[-.62,.34,.72,6.5],[-.18,-.52,.44,11],[.98,.52,.36,9],[.16,.42,-.42,8]],ripples:[[4.1,2.3,.7,.042],[-2.6,5.2,2.1,.034],[7.3,-3.9,4,.014]]},seeded:{bowl:.1,wellCount:5,spreadX:3.4,spreadY:.9,depth:[.35,1],inverseRadius:[2.4,7],hillChance:.3},render:{maxPixelRatio:2,bands:9,linesPerBand:3,light:[-.62,.62],reliefDepth:1.7,lightReach:.55,revealMs:1400,normaliseSamples:48,ramp:["#f4f8fa","#dbe9f1","#b4d2e2","#7db0cb","#3f7fa6","#164f7c","#0a2a4a"]},descent:{steps:150,durationMs:5200,start:[-.98,.86],optimizers:[{id:"sgd",label:"SGD",kind:"momentum",rate:.035,beta:0,color:"#c3521a"},{id:"momentum",label:"Momentum",kind:"momentum",rate:.025,beta:.93,color:"#b8225f"},{id:"adam",label:"Adam",kind:"adam",rate:.035,beta:.9,beta2:.99,epsilon:1e-8,color:"#0b7a5b"}]},chart:{frame:9,frameDivisions:.2,soundingSpacing:74,soundingJitter:.32,lossScale:10}};const p=(e,n,t)=>Math.min(t,Math.max(n,e));function v({bowl:e,wells:n,ripples:t}){return{bowl:e,wells:n,ripples:t,rawHeight:(o,a)=>{let u=e*(o*o+a*a);return n.forEach(([s,l,c,f])=>{u-=c*Math.exp(-f*((o-s)**2+(a-l)**2))}),t.forEach(([s,l,c,f])=>{u+=f*Math.sin(s*o+l*a+c)}),u},gradient:(o,a)=>{let u=2*e*o,s=2*e*a;return n.forEach(([l,c,f,h])=>{const d=2*h*f*Math.exp(-h*((o-l)**2+(a-c)**2));u+=d*(o-l),s+=d*(a-c)}),t.forEach(([l,c,f,h])=>{const d=h*Math.cos(l*o+c*a+f);u+=d*l,s+=d*c}),[u,s]}}}function y(e,n,t){let r=1/0,i=-1/0;for(let o=0;o<=t;o+=1)for(let a=0;a<=t;a+=1){const u=(a/t*2-1)*n,s=o/t*2-1,l=e.rawHeight(u,s);r=Math.min(r,l),i=Math.max(i,l)}return{low:r,high:i}}function M(e,n,t,r){return p((e.rawHeight(t,r)-n.low)/(n.high-n.low),0,1)}const S={momentum({rate:e,beta:n}){const t=[0,0];return r=>r.map((i,o)=>(t[o]=n*t[o]+i,-e*t[o]))},adam({rate:e,beta:n,beta2:t,epsilon:r}){const i=[0,0],o=[0,0];let a=0;return u=>(a+=1,u.map((s,l)=>{i[l]=n*i[l]+(1-n)*s,o[l]=t*o[l]+(1-t)*s*s;const c=i[l]/(1-n**a),f=o[l]/(1-t**a);return-e*c/(Math.sqrt(f)+r)}))}};function I(e,n,t,r,i){const o=S[t.kind](t),a=[[...n]];for(let u=0;u<r;u+=1){const[s,l]=a[a.length-1],[c,f]=o(e.gradient(s,l));a.push([p(s+c,-i,i),p(l+f,-1,1)])}return a}function g(e){let n=2166136261;for(let t=0;t<e.length;t+=1)n=Math.imul(n^e.charCodeAt(t),16777619);return n>>>0}function b(e){let n=e;return()=>{n=n+1831565813|0;let t=Math.imul(n^n>>>15,1|n);return t=t+Math.imul(t^t>>>7,61|t)^t,((t^t>>>14)>>>0)/4294967296}}function C(e,n,t){const r=b(g(e)),i=([a,u])=>a+r()*(u-a),o=Array.from({length:n.wellCount},()=>{const a=r()<n.hillChance?-1:1;return[(r()*2-1)*n.spreadX,(r()*2-1)*n.spreadY,a*i(n.depth),i(n.inverseRadius)]});return v({bowl:n.bowl,wells:o,ripples:t.map(([a,u,,s])=>[a,u,r()*Math.PI*2,s])})}const w=`#version 300 es
precision highp float;

#include surface
#include isoline

uniform vec2 uResolution;
uniform float uPixelRatio;
uniform vec2 uLight;
uniform float uBands;
uniform float uLinesPerBand;
uniform float uReveal;
uniform float uReliefDepth;

out vec4 outColor;

void main() {
  vec2 p = (2.0 * gl_FragCoord.xy - uResolution) / uResolution.y;
  vec3 surface = surfaceAt(p);
  float span = uRange.y - uRange.x;
  float depth = clamp(1.0 - (surface.x - uRange.x) / span, 0.0, 1.0);

  float banded = depth * uBands;
  float step01 = (floor(banded) + 0.5) / uBands;
  float shelf = fract(banded);
  vec3 color = rampAt(mix(step01, depth, 0.35));

  vec3 normal = normalize(vec3(-surface.yz / span, uReliefDepth));
  vec3 light = normalize(vec3(uLight, 0.75));
  float relief = dot(normal, light) - light.z;
  color *= 1.0 + relief * 0.34;

  // A soft shadow under each shelf separates the tints like cut paper.
  color *= 1.0 - 0.10 * exp(-shelf * 9.0) * step(0.5, floor(banded));

  // Tanaka's illuminated contours: weight and tone follow the angle to the light.
  vec2 aspect = length(surface.yz) > 1e-5 ? normalize(-surface.yz) : vec2(0.0);
  float facing = dot(aspect, normalize(uLight));
  vec3 lineColor = mix(uRamp[STOPS - 1], vec3(1.0), smoothstep(-0.15, 0.35, facing));
  float major = isoline(banded, (0.7 + 1.5 * abs(facing)) * uPixelRatio);
  float minor = isoline(banded * uLinesPerBand, 0.8 * uPixelRatio);
  // The deepest point rests exactly on a band edge, where a line would only be noise.
  float open = 1.0 - smoothstep(uBands - 0.12, uBands - 0.04, banded);
  color = mix(color, lineColor, minor * open * 0.20);
  color = mix(color, lineColor, major * open * (0.45 + 0.45 * abs(facing)));

  float flooded = smoothstep(1.0 - uReveal * 1.15, 1.08 - uReveal * 1.08, depth);
  color = mix(uRamp[0], color, uReveal >= 1.0 ? 1.0 : flooded);
  outColor = vec4(color, 1.0);
}
`,A=`#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;function P(e){const n=Number.parseInt(e.slice(1),16);return[(n>>16)/255,(n>>8&255)/255,(n&255)/255]}function R(e,n,t){const r=e.createShader(n);return e.shaderSource(r,t),e.compileShader(r),r}function x(e,n,t,r=null){const i=e.createProgram(),o=[R(e,e.VERTEX_SHADER,n),R(e,e.FRAGMENT_SHADER,t)];if(o.forEach(s=>e.attachShader(i,s)),r&&e.transformFeedbackVaryings(i,r,e.SEPARATE_ATTRIBS),e.linkProgram(i),!e.getProgramParameter(i,e.LINK_STATUS)){const s=[...o.map(l=>e.getShaderInfoLog(l)),e.getProgramInfoLog(i)];throw new Error(`Shader failed: ${s.filter(Boolean).join(`
`)}`)}o.forEach(s=>e.deleteShader(s));const a={},u=e.getProgramParameter(i,e.ACTIVE_UNIFORMS);for(let s=0;s<u;s+=1){const{name:l}=e.getActiveUniform(i,s);a[l.replace("[0]","")]=e.getUniformLocation(i,l)}return{program:i,uniform:a}}function D(e,n,t=null){const r=e.createVertexArray();return e.bindVertexArray(r),n.forEach(([i,o,a,u=0,s=0,l=0])=>{e.bindBuffer(e.ARRAY_BUFFER,a),e.enableVertexAttribArray(i),e.vertexAttribPointer(i,o,e.FLOAT,!1,s,l),e.vertexAttribDivisor(i,u)}),t&&e.bindBuffer(e.ELEMENT_ARRAY_BUFFER,t),e.bindVertexArray(null),r}function V(e,n,t=e.STATIC_DRAW,r=e.ARRAY_BUFFER){const i=e.createBuffer();return e.bindBuffer(r,i),e.bufferData(r,n,t),e.bindBuffer(r,null),i}const _=`// Screen-space width keeps isolines equally crisp on flat and steep ground.
float isoline(float value, float pixels) {
  float distanceToLine = abs(fract(value - 0.5) - 0.5) / max(fwidth(value), 1e-5);
  return 1.0 - smoothstep(pixels * 0.5 - 0.5, pixels * 0.5 + 0.5, distanceToLine);
}
`,E=`const int WELLS = __WELLS__;
const int RIPPLES = __RIPPLES__;
const int STOPS = __STOPS__;

uniform float uBowl;
uniform vec4 uWells[WELLS];
uniform vec4 uRipples[RIPPLES];
uniform vec3 uRamp[STOPS];
uniform vec2 uRange;

vec3 surfaceAt(vec2 p) {
  float height = uBowl * dot(p, p);
  vec2 slope = 2.0 * uBowl * p;
  for (int i = 0; i < WELLS; i++) {
    vec2 d = p - uWells[i].xy;
    float well = uWells[i].z * exp(-uWells[i].w * dot(d, d));
    height -= well;
    slope += 2.0 * uWells[i].w * well * d;
  }
  for (int i = 0; i < RIPPLES; i++) {
    float angle = dot(uRipples[i].xy, p) + uRipples[i].z;
    height += uRipples[i].w * sin(angle);
    slope += uRipples[i].w * cos(angle) * uRipples[i].xy;
  }
  return vec3(height, slope);
}

vec3 rampAt(float t) {
  float scaled = clamp(t, 0.0, 1.0) * float(STOPS - 1);
  int index = min(int(scaled), STOPS - 2);
  return mix(uRamp[index], uRamp[index + 1], scaled - float(index));
}
`;function L(e,n,t){const r=E.replace("__WELLS__",n.wells.length).replace("__RIPPLES__",n.ripples.length).replace("__STOPS__",t.length);return e.replace("#include surface",r).replace("#include isoline",_)}function T(e,n,t,r){e.uniform1f(n.uBowl,t.bowl),e.uniform4fv(n.uWells,t.wells.flat()),e.uniform4fv(n.uRipples,t.ripples.flat()),n.uRamp&&e.uniform3fv(n.uRamp,r.flatMap(P))}function F(e,n,t){const r=e.getContext("webgl2",{antialias:!1,alpha:!1});if(!r)return null;const{program:i,uniform:o}=x(r,A,L(w,n,t.ramp)),a=r.createVertexArray();return r.useProgram(i),r.bindVertexArray(a),T(r,o,n,t.ramp),r.uniform1f(o.uBands,t.bands),r.uniform1f(o.uLinesPerBand,t.linesPerBand),r.uniform1f(o.uReliefDepth,t.reliefDepth),{draw({width:u,height:s,pixelRatio:l,range:c,light:f,reveal:h}){const d=Math.round(u*l),m=Math.round(s*l);(e.width!==d||e.height!==m)&&(e.width=d,e.height=m),r.viewport(0,0,d,m),r.uniform2f(o.uResolution,d,m),r.uniform1f(o.uPixelRatio,l),r.uniform2f(o.uRange,c.low,c.high),r.uniform2fv(o.uLight,f),r.uniform1f(o.uReveal,h),r.drawArrays(r.TRIANGLES,0,3)},dispose(){r.deleteProgram(i),r.deleteVertexArray(a)}}}export{A as F,x as a,b,V as c,C as d,v as e,F as f,D as g,B as h,I as i,g as j,P as k,y as m,M as n,T as s,L as w};
