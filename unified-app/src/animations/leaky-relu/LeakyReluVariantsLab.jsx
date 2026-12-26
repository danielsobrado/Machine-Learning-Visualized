import React,{useMemo,useState} from 'react';
import {eluStats,leakyMoments,revivalTraining,rreluStats} from './leakyReluModel.js';
const f=(v,d=3)=>Number.isFinite(v)?v.toFixed(d):'never';
export default function LeakyReluVariantsLab(){
 const [alpha,setAlpha]=useState(0.1);
 const m=useMemo(()=>leakyMoments(alpha),[alpha]);
 const rows=useMemo(()=>[0,0.01,0.1,0.3,1].map(a=>({a,...revivalTraining({alpha:a})})),[]);
 const elu=eluStats(1),rr=rreluStats(1/8,1/3);
 return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
  <h2 className="text-xl font-black">Revival is slow, and α is a trade-off</h2>
  <p className="mt-2 text-sm leading-6 text-slate-700">A dead unit (w=0, b=−1, target y=x on seeded x∈[0,1]) trained by full-batch gradient descent. The leak revives it, but revival time scales roughly like 1/α. Larger α also lowers the output mean and the He-style init gain √(2/(1+α²)); at α=1 the unit is exactly linear and the kink, regions and all, collapses.</p>
  <label className="mt-4 block text-sm font-bold">α = {alpha.toFixed(2)}<input type="range" min="0" max="1" step="0.01" value={alpha} onChange={e=>setAlpha(Number(e.target.value))} className="mt-2 w-full accent-blue-600"/></label>
  <div className="mt-4 grid gap-3 md:grid-cols-4">
   {[['Output mean (z∼N(0,1))',f(m.mean)],['E[f(z)²]',f(m.secondMoment)],['Init gain √(2/(1+α²))',f(m.initGain)],['Negative path, 8 layers α⁸',alpha===0?'0':(alpha**8).toExponential(1)]].map(([k,v])=><div key={k} className="rounded-xl border border-slate-200 p-4"><div className="text-xs font-black uppercase text-slate-500">{k}</div><div className="mt-1 font-mono text-xl font-black">{v}</div></div>)}
  </div>
  <div className="mt-4 overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-slate-500"><th>α</th><th>Revived at step</th><th>Final loss</th></tr></thead><tbody>{rows.map(r=><tr key={r.a} className="border-t"><td className="py-2 font-mono">{r.a}</td><td className="font-mono">{r.revivedAt??'never (dead)'}</td><td className="font-mono">{r.finalLoss.toExponential(2)}</td></tr>)}</tbody></table></div>
  <p className="mt-4 text-sm leading-6 text-slate-700"><strong>Variants:</strong> PReLU learns α (gradient Σ<sub>z&lt;0</sub> upstream·z, one extra parameter per channel); RReLU samples α∼U(1/8,1/3) in training and uses {f(rr.evalAlpha)} at eval; ELU saturates at −1 with mean {f(elu.mean)} but derivative {elu.derivativeAtMinus10.toExponential(1)} at z=−10, so far-negative units go quiet again. Check: α=0.01 revives in 121 steps here — is that “solving” dying ReLU, or renting a very slow exit?</p>
 </section>}
