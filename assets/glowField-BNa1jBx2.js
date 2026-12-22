import{a as v,c as A,g as P}from"./terrain-BEtCwYbK.js";const C=`#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec4 aColour;
layout(location = 2) in float aSize;
uniform mat4 uCamera;
uniform float uPixelRatio;
out vec4 vColour;
void main() {
  gl_Position = uCamera * vec4(aPosition, 1.0);
  gl_PointSize = aSize * uPixelRatio / gl_Position.w;
  vColour = aColour;
}`,R=`#version 300 es
precision highp float;
in vec4 vColour;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.22, 0.34, r);
  float halo = pow(max(0.0, 1.0 - r), 2.4) * 0.55;
  outColor = vec4(mix(vColour.rgb, vec3(1.0), core * 0.65), (core + halo) * vColour.a);
}`,n=8;function x(o,m){const t=v(o,C,R),e=new Float32Array(m*n),a=A(o,e.byteLength,o.DYNAMIC_DRAW),s=n*4,l=P(o,[[0,3,a,0,s,0],[1,4,a,0,s,12],[2,1,a,0,s,28]]);let r=0;return{clear(){r=0},add(u,f,c,d=1){if(r>=m)return;const i=r*n;e.set(u,i),e.set(f,i+3),e[i+6]=d,e[i+7]=c,r+=1},draw(u,{pixelRatio:f,behind:c=!1}){c?o.disable(o.DEPTH_TEST):o.enable(o.DEPTH_TEST),o.depthMask(!1),o.enable(o.BLEND),o.blendFunc(o.SRC_ALPHA,o.ONE),o.useProgram(t.program),o.uniformMatrix4fv(t.uniform.uCamera,!1,u.matrix),o.uniform1f(t.uniform.uPixelRatio,f),o.bindBuffer(o.ARRAY_BUFFER,a),o.bufferSubData(o.ARRAY_BUFFER,0,e,0,r*n),o.bindVertexArray(l),o.drawArrays(o.POINTS,0,r),o.depthMask(!0)},dispose(){o.deleteProgram(t.program),o.deleteBuffer(a),o.deleteVertexArray(l)}}}export{x as c};
