const A={8:Int8Array,16:Int16Array};function c({data:t,scale:n,bits:o}){const a=atob(t),e=Uint8Array.from(a,r=>r.charCodeAt(0));return Float32Array.from(new A[o](e.buffer),r=>r*n)}export{c as d};
