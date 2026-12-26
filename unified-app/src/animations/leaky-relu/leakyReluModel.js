function requireFinite(value, name) {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
}

export function requireAlpha(alpha) {
  requireFinite(alpha, 'alpha');
  if (alpha < 0 || alpha > 1) throw new RangeError('alpha must be in [0, 1]');
}

export function leakyRelu(value, alpha) {
  requireFinite(value, 'value');
  requireAlpha(alpha);
  return value >= 0 ? value : alpha * value || 0; // normalize -0 at alpha = 0
}

export function leakyReluDerivative(value, alpha) {
  requireFinite(value, 'value');
  requireAlpha(alpha);
  return value >= 0 ? 1 : alpha;
}

export function negativeDepthPropagation({ input, upstreamGradient, alpha, depth }) {
  requireFinite(input, 'input');
  requireFinite(upstreamGradient, 'upstreamGradient');
  requireAlpha(alpha);
  if (!Number.isInteger(depth) || depth <= 0) throw new RangeError('depth must be a positive integer');
  if (input >= 0) throw new RangeError('input must be negative for the negative-branch depth experiment');

  let activation = input;
  let gradient = upstreamGradient;
  const layers = [];

  for (let layer = 1; layer <= depth; layer += 1) {
    const inputActivation = activation;
    activation = leakyRelu(activation, alpha);
    gradient *= leakyReluDerivative(inputActivation, alpha);
    layers.push({
      layer,
      inputActivation,
      outputActivation: activation,
      localSlope: alpha,
      gradient,
    });
  }

  const retention = upstreamGradient === 0 ? 0 : Math.abs(gradient / upstreamGradient);
  return {
    layers,
    finalActivation: activation,
    finalGradient: gradient,
    retention,
    closedFormRetention: alpha ** depth,
  };
}

export function depthForRetention({ alpha, minimumRetention }) {
  requireAlpha(alpha);
  requireFinite(minimumRetention, 'minimumRetention');
  if (minimumRetention <= 0 || minimumRetention >= 1) throw new RangeError('minimumRetention must be in (0, 1)');
  if (alpha === 0) return 1;
  if (alpha === 1) return Number.POSITIVE_INFINITY;
  return Math.ceil(Math.log(minimumRetention) / Math.log(alpha));
}

// --- Audit additions: revival, variants, init gain, moments ---
function rng(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}}
export function leakyMoments(alpha){requireAlpha(alpha);const mean=(1-alpha)/Math.sqrt(2*Math.PI);const second=(1+alpha*alpha)/2;return{mean,secondMoment:second,variance:second-mean*mean,initGain:Math.sqrt(2/(1+alpha*alpha))}}
export function revivalTraining({alpha,steps=2000,lr=0.5,seed=7}={}){requireAlpha(alpha);const r=rng(seed);const xs=Array.from({length:64},()=>r());let w=0,b=-1,revivedAt=null;const loss=()=>xs.reduce((s,x)=>s+(leakyRelu(w*x+b,alpha)-x)**2,0)/xs.length;const initialLoss=loss();
 for(let step=1;step<=steps;step++){let gw=0,gb=0;for(const x of xs){const z=w*x+b;const d=2*(leakyRelu(z,alpha)-x)*leakyReluDerivative(z,alpha);gw+=d*x/xs.length;gb+=d/xs.length}w-=lr*gw;b-=lr*gb;if(revivedAt===null&&Math.max(...xs.map(x=>w*x+b))>0)revivedAt=step}
 return{initialLoss,finalLoss:loss(),w,b,revivedAt,maxZ:Math.max(...xs.map(x=>w*x+b))}}
export function preluAlphaGradient(pairs){return pairs.reduce((s,{z,upstream})=>s+(z<0?upstream*z:0),0)}
export function rreluStats(lower,upper){if(!(lower>0&&upper>lower))throw new RangeError('need 0<lower<upper');return{evalAlpha:(lower+upper)/2,variance:(upper-lower)**2/12}}
function Phi(x){const t=1/(1+0.2316419*Math.abs(x));const p=1-Math.exp(-x*x/2)/Math.sqrt(2*Math.PI)*t*(0.31938153+t*(-0.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return x>=0?p:1-p}
export function eluStats(alpha=1){requireFinite(alpha,'alpha');if(alpha<=0)throw new RangeError('alpha>0');const mean=1/Math.sqrt(2*Math.PI)+alpha*(Math.exp(0.5)*Phi(-1)-0.5);return{mean,saturation:-alpha,derivativeAtMinus10:alpha*Math.exp(-10)}}
export function linearCollapse(alpha){requireAlpha(alpha);return{isLinear:alpha===1,regions:alpha===1?1:null}}
