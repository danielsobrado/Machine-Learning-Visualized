var M={surface:{bowl:.34,wells:[[.52,-.3,1.05,5.5],[-.62,.34,.72,6.5],[-.18,-.52,.44,11],[.98,.52,.36,9],[.16,.42,-.42,8]],ripples:[[4.1,2.3,.7,.042],[-2.6,5.2,2.1,.034],[7.3,-3.9,4,.014]]},seeded:{bowl:.1,wellCount:5,spreadX:3.4,spreadY:.9,depth:[.35,1],inverseRadius:[2.4,7],hillChance:.3},render:{maxPixelRatio:2,bands:9,linesPerBand:3,light:[-.62,.62],reliefDepth:1.7,lightReach:.55,revealMs:1400,normaliseSamples:48,ramp:["#f4f8fa","#dbe9f1","#b4d2e2","#7db0cb","#3f7fa6","#164f7c","#0a2a4a"]},descent:{steps:150,durationMs:5200,start:[-.98,.86],optimizers:[{id:"sgd",label:"SGD",kind:"momentum",rate:.035,beta:0,color:"#c3521a"},{id:"momentum",label:"Momentum",kind:"momentum",rate:.025,beta:.93,color:"#b8225f"},{id:"adam",label:"Adam",kind:"adam",rate:.035,beta:.9,beta2:.99,epsilon:1e-8,color:"#0b7a5b"}]},chart:{frame:9,frameDivisions:.2,soundingSpacing:74,soundingJitter:.32,lossScale:10}};const g=(o,n,t)=>Math.min(t,Math.max(n,o));function S({bowl:o,wells:n,ripples:t}){return{bowl:o,wells:n,ripples:t,rawHeight:(a,r)=>{let l=o*(a*a+r*r);return n.forEach(([u,i,c,f])=>{l-=c*Math.exp(-f*((a-u)**2+(r-i)**2))}),t.forEach(([u,i,c,f])=>{l+=f*Math.sin(u*a+i*r+c)}),l},gradient:(a,r)=>{let l=2*o*a,u=2*o*r;return n.forEach(([i,c,f,d])=>{const h=2*d*f*Math.exp(-d*((a-i)**2+(r-c)**2));l+=h*(a-i),u+=h*(r-c)}),t.forEach(([i,c,f,d])=>{const h=d*Math.cos(i*a+c*r+f);l+=h*i,u+=h*c}),[l,u]}}}function T(o,n,t){let e=1/0,s=-1/0;for(let a=0;a<=t;a+=1)for(let r=0;r<=t;r+=1){const l=(r/t*2-1)*n,u=a/t*2-1,i=o.rawHeight(l,u);e=Math.min(e,i),s=Math.max(s,i)}return{low:e,high:s}}function A(o,n,t,e){return g((o.rawHeight(t,e)-n.low)/(n.high-n.low),0,1)}const w={momentum({rate:o,beta:n}){const t=[0,0];return e=>e.map((s,a)=>(t[a]=n*t[a]+s,-o*t[a]))},adam({rate:o,beta:n,beta2:t,epsilon:e}){const s=[0,0],a=[0,0];let r=0;return l=>(r+=1,l.map((u,i)=>{s[i]=n*s[i]+(1-n)*u,a[i]=t*a[i]+(1-t)*u*u;const c=s[i]/(1-n**r),f=a[i]/(1-t**r);return-o*c/(Math.sqrt(f)+e)}))}};function B(o,n,t,e,s){const a=w[t.kind](t),r=[[...n]];for(let l=0;l<e;l+=1){const[u,i]=r[r.length-1],[c,f]=a(o.gradient(u,i));r.push([g(u+c,-s,s),g(i+f,-1,1)])}return r}function P(o){let n=2166136261;for(let t=0;t<o.length;t+=1)n=Math.imul(n^o.charCodeAt(t),16777619);return n>>>0}function b(o){let n=o;return()=>{n=n+1831565813|0;let t=Math.imul(n^n>>>15,1|n);return t=t+Math.imul(t^t>>>7,61|t)^t,((t^t>>>14)>>>0)/4294967296}}function y(o,n,t){const e=b(P(o)),s=([r,l])=>r+e()*(l-r),a=Array.from({length:n.wellCount},()=>{const r=e()<n.hillChance?-1:1;return[(e()*2-1)*n.spreadX,(e()*2-1)*n.spreadY,r*s(n.depth),s(n.inverseRadius)]});return S({bowl:n.bowl,wells:a,ripples:t.map(([r,l,,u])=>[r,l,e()*Math.PI*2,u])})}const x=`#version 300 es
precision highp float;

const int WELLS = __WELLS__;
const int RIPPLES = __RIPPLES__;
const int STOPS = __STOPS__;

uniform vec2 uResolution;
uniform float uPixelRatio;
uniform float uBowl;
uniform vec4 uWells[WELLS];
uniform vec4 uRipples[RIPPLES];
uniform vec3 uRamp[STOPS];
uniform vec2 uRange;
uniform vec2 uLight;
uniform float uBands;
uniform float uLinesPerBand;
uniform float uReveal;
uniform float uReliefDepth;

out vec4 outColor;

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

// Screen-space width keeps isolines equally crisp on flat and steep ground.
float isoline(float value, float pixels) {
  float distanceToLine = abs(fract(value - 0.5) - 0.5) / max(fwidth(value), 1e-5);
  return 1.0 - smoothstep(pixels * 0.5 - 0.5, pixels * 0.5 + 0.5, distanceToLine);
}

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
`,L=`#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`,_=["uResolution","uPixelRatio","uBowl","uWells","uRipples","uRamp","uRange","uLight","uBands","uLinesPerBand","uReveal","uReliefDepth"];function E(o){const n=Number.parseInt(o.slice(1),16);return[(n>>16)/255,(n>>8&255)/255,(n&255)/255]}function R(o,n,t){const e=o.createShader(n);return o.shaderSource(e,t),o.compileShader(e),e}function I(o,n,t){const e=o.getContext("webgl2",{antialias:!1,alpha:!1});if(!e)return null;const s=x.replace("__WELLS__",n.wells.length).replace("__RIPPLES__",n.ripples.length).replace("__STOPS__",t.ramp.length),a=e.createProgram(),r=[R(e,e.VERTEX_SHADER,L),R(e,e.FRAGMENT_SHADER,s)];if(r.forEach(i=>e.attachShader(a,i)),e.linkProgram(a),!e.getProgramParameter(a,e.LINK_STATUS))return console.error("Terrain shader failed:",e.getShaderInfoLog(r[1])||e.getProgramInfoLog(a)),null;const l=Object.fromEntries(_.map(i=>[i,e.getUniformLocation(a,i)])),u=e.createVertexArray();return e.useProgram(a),e.bindVertexArray(u),e.uniform1f(l.uBowl,n.bowl),e.uniform4fv(l.uWells,n.wells.flat()),e.uniform4fv(l.uRipples,n.ripples.flat()),e.uniform3fv(l.uRamp,t.ramp.flatMap(E)),e.uniform1f(l.uBands,t.bands),e.uniform1f(l.uLinesPerBand,t.linesPerBand),e.uniform1f(l.uReliefDepth,t.reliefDepth),{draw({width:i,height:c,pixelRatio:f,range:d,light:h,reveal:v}){const m=Math.round(i*f),p=Math.round(c*f);(o.width!==m||o.height!==p)&&(o.width=m,o.height=p),e.viewport(0,0,m,p),e.uniform2f(l.uResolution,m,p),e.uniform1f(l.uPixelRatio,f),e.uniform2f(l.uRange,d.low,d.high),e.uniform2fv(l.uLight,h),e.uniform1f(l.uReveal,v),e.drawArrays(e.TRIANGLES,0,3)},dispose(){r.forEach(i=>e.deleteShader(i)),e.deleteProgram(a),e.deleteVertexArray(u)}}}export{S as a,I as b,y as c,M as d,B as e,T as m,A as n};
