import{a as M,c as P,g as l,b as I}from"./terrain-BEtCwYbK.js";const N=`#version 300 es
precision highp float;
out vec4 outColor;
void main() { outColor = vec4(0.0); }`,U=`#version 300 es
precision highp float;
layout(location = 0) in vec2 aFrom;
layout(location = 1) in vec2 aTo;
layout(location = 2) in vec2 aStart;
uniform vec2 uScale;
uniform float uMix;
uniform float uSize;
uniform float uTint;
uniform vec2 uTintSpan;
out float vTint;
out float vSpeed;
void main() {
  gl_Position = vec4(mix(aFrom, aTo, uMix) * uScale, 0.0, 1.0);
  gl_PointSize = uSize;
  vSpeed = length(aTo - aFrom);
  vTint = uTint * clamp((aStart.x - uTintSpan.x) / (uTintSpan.y - uTintSpan.x), 0.0, 1.0);
}`,w=`#version 300 es
precision highp float;
in float vSpeed;
in float vTint;
uniform vec3 uCold;
uniform vec3 uFar;
uniform vec3 uWarm;
uniform float uClean;
uniform float uAlpha;
uniform float uFlash;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float body = pow(max(0.0, 1.0 - r), 1.4);
  vec3 color = mix(uCold, uWarm, smoothstep(0.15, 0.95, uClean));
  color = mix(color, uFar, vTint);
  color = mix(color, vec3(1.0), uFlash * smoothstep(0.02, 0.12, vSpeed) * 0.5);
  outColor = vec4(color, body * uAlpha);
}`;function X(e,{stepShader:m,particles:F,maxSteps:S}){const n=M(e,m,N,["vNext"]),r=M(e,U,w),i=Array.from({length:S+1},()=>P(e,F*8,e.DYNAMIC_COPY)),p=i.map(o=>l(e,[[0,2,o]])),x=i.slice(0,-1).map((o,u)=>l(e,[[0,2,o],[1,2,i[u+1]],[2,2,i[0]]])),f=e.createTransformFeedback(),c=e.createTexture();e.bindTexture(e.TEXTURE_2D,c),[e.TEXTURE_MIN_FILTER,e.TEXTURE_MAG_FILTER].forEach(o=>e.texParameteri(e.TEXTURE_2D,o,e.NEAREST)),[e.TEXTURE_WRAP_S,e.TEXTURE_WRAP_T].forEach(o=>e.texParameteri(e.TEXTURE_2D,o,e.CLAMP_TO_EDGE));let t=0;return{start(o){e.bindBuffer(e.ARRAY_BUFFER,i[0]),e.bufferSubData(e.ARRAY_BUFFER,0,o),e.bindBuffer(e.ARRAY_BUFFER,null),t=0},setData(o,u,d){const[E,s]=u===4?[e.RGBA32F,e.RGBA]:[e.RG32F,e.RG];e.bindTexture(e.TEXTURE_2D,c),e.texImage2D(e.TEXTURE_2D,0,E,d,1,0,s,e.FLOAT,o),t=0},bakeTo(o,u){if(!(t>=o)){for(e.useProgram(n.program),e.activeTexture(e.TEXTURE0),e.bindTexture(e.TEXTURE_2D,c),e.uniform1i(n.uniform.uSamples,0),e.enable(e.RASTERIZER_DISCARD),e.bindTransformFeedback(e.TRANSFORM_FEEDBACK,f);t<o;)u(n.uniform,t),e.bindVertexArray(p[t]),e.bindBufferBase(e.TRANSFORM_FEEDBACK_BUFFER,0,i[t+1]),e.beginTransformFeedback(e.POINTS),e.drawArrays(e.POINTS,0,F),e.endTransformFeedback(),t+=1;e.bindBufferBase(e.TRANSFORM_FEEDBACK_BUFFER,0,null),e.bindTransformFeedback(e.TRANSFORM_FEEDBACK,null),e.disable(e.RASTERIZER_DISCARD)}},draw({time:o,steps:u,scale:d,cold:E,warm:s,warmth:v,night:b,ghosts:R,ghostGap:a=.55,ghostAlpha:h=.13,pointSize:B,flash:_=1,tint:T=null}){e.viewport(0,0,e.drawingBufferWidth,e.drawingBufferHeight),e.clearColor(...b,1),e.clear(e.COLOR_BUFFER_BIT),e.enable(e.BLEND),e.blendFunc(e.SRC_ALPHA,e.ONE),e.useProgram(r.program),e.uniform2f(r.uniform.uScale,...d),e.uniform3fv(r.uniform.uCold,E),e.uniform3fv(r.uniform.uWarm,s),e.uniform1f(r.uniform.uClean,v),e.uniform1f(r.uniform.uFlash,_),e.uniform1f(r.uniform.uTint,T?1:0),e.uniform3fv(r.uniform.uFar,(T==null?void 0:T.colour)??s),e.uniform2f(r.uniform.uTintSpan,...(T==null?void 0:T.span)??[0,1]);for(let A=R;A>=0;A-=1){const C=o-A*a;if(C<0)continue;const D=Math.min(u-1,Math.floor(C)),y=1-A/(R+1);e.uniform1f(r.uniform.uMix,Math.min(1,C-D)),e.uniform1f(r.uniform.uSize,B*(A?1:1.25)),e.uniform1f(r.uniform.uAlpha,A?h*y:.62),e.bindVertexArray(x[D]),e.drawArrays(e.POINTS,0,F)}},dispose(){[n,r].forEach(({program:o})=>e.deleteProgram(o)),i.forEach(o=>e.deleteBuffer(o)),[...p,...x].forEach(o=>e.deleteVertexArray(o)),e.deleteTransformFeedback(f),e.deleteTexture(c)}}}function k(e,m,F,S){const n=document.createElement("canvas");n.width=960,n.height=320;const r=n.getContext("2d",{willReadFrequently:!0});let i=260;const p=()=>`800 ${i}px ${F}`;r.font=p(),i*=Math.min(1,900/r.measureText(e).width),r.font=p(),r.textAlign="center",r.textBaseline="middle",r.fillText(e,480,165);const{data:x}=r.getImageData(0,0,n.width,n.height),f=[];for(let a=3;a<x.length;a+=4)x[a]>128&&f.push((a-3)/4);if(!f.length)return null;const c=f.map(a=>a%n.width),t=f.map(a=>Math.floor(a/n.width)),o=a=>a.reduce(([h,B],_)=>[Math.min(h,_),Math.max(B,_)],[1/0,-1/0]),[u,d]=o(c),[E,s]=o(t),v=Math.min(m.halfWidth*2/(d-u),m.maxHalfHeight*2/(s-E)),b=I(S),R=new Float32Array(m.samples*2);for(let a=0;a<m.samples;a+=1){const h=Math.floor((a+b())/m.samples*f.length);R[a*2]=(c[h]-(u+d)/2)*v,R[a*2+1]=((E+s)/2-t[h])*v}return R}export{X as c,k as s};
