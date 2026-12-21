import React, { useMemo, useState } from 'react';
import { Boxes, CheckCircle2, RotateCcw, SlidersHorizontal } from 'lucide-react';
import AssessmentPanel from '../../components/animation-shell/AssessmentPanel';
import {
  DIT_CONFIGS,
  ditModelCost,
  formatCount,
  patchSweep,
  unetBottleneckField,
  unetLadder,
} from './unetDitModel';

function Stat({ label, value, detail }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p>
      <strong className="mt-1 block text-2xl font-black text-slate-950">{value}</strong>
      <span className="text-sm text-slate-600">{detail}</span>
    </div>
  );
}

function Choice({ label, options, value, onChange, format = (v) => v }) {
  return (
    <div>
      <p className="text-sm font-bold text-slate-700">{label}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onChange(option)}
            className={`rounded-lg border px-3 py-1.5 text-sm font-bold ${
              value === option
                ? 'border-orange-600 bg-orange-600 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:border-orange-400'
            }`}
          >
            {format(option)}
          </button>
        ))}
      </div>
    </div>
  );
}

const CONCEPTS = [
  {
    title: 'Inductive bias',
    body: 'Convolutions share weights across positions and mix only a local window: locality and (approximate) translation equivariance are built in, so a UNet needs less data and compute to learn image structure. Padding and striding break exact equivariance. DiT patches have no locality except what position embeddings and training teach; attention mixes globally from layer one, at quadratic pairwise cost.',
  },
  {
    title: 'Why skips help detail',
    body: 'Downsampling buys context and cheap compute but destroys fine spatial detail. Skip connections hand the decoder the encoder feature maps at each resolution, so it only has to decide how to combine detail with context, not recreate detail from a bottleneck. The price is activation memory: every skip tensor must be kept until the decoder reaches its level.',
  },
  {
    title: 'Conditioning pathways',
    body: 'Diffusion UNets usually inject time as an embedding added inside ResBlocks (FiLM-style scale/shift after GroupNorm) and text through cross-attention at selected resolutions. DiT folds time and class/text into one condition vector c; adaLN-Zero regresses shift, scale and a residual gate per sublayer. The gate starts at zero, so every block is the identity at init and conditioning fades in during training.',
  },
  {
    title: 'Latent space is doing heavy lifting',
    body: 'Both backbones usually run in a VAE latent at 1/8 resolution per side: a 512x512 image becomes a 64x64 latent, 64x fewer positions. That is what makes patch attention affordable at all. Patch size then trades token count against how much spatial detail one token must carry; smaller patches helped quality in the DiT paper and cost roughly 4x tokenwise compute per halving.',
  },
  {
    title: 'Scaling, stated carefully',
    body: 'The DiT paper (class-conditional ImageNet, latent diffusion) found FID improving predictably as depth/width grew and patch size shrank, with no sign of the saturation they probed. That is evidence about that setup, not a universal law: data, VAE, sampler and guidance move FID as much as backbone size. The practical DiT advantage is a uniform, transformer-shaped workload that maps well onto modern accelerators and known scaling recipes.',
  },
  {
    title: 'Hybrids won the frontier',
    body: 'Recent text-to-image systems are rarely pure either/or. MM-DiT (SD3) runs image and text tokens through joint attention with separate weights per modality; FLUX-style models mix double-stream and single-stream blocks. Convolution still appears in VAEs and patch embeddings. Read UNet vs DiT as two ends of a design space: built-in spatial structure against uniform global mixing.',
  },
];

export default function UnetVsDitAnimation() {
  const [configId, setConfigId] = useState('XL');
  const [latentSize, setLatentSize] = useState(32);
  const [patchSize, setPatchSize] = useState(2);
  const [alpha, setAlpha] = useState(0);
  const [answer, setAnswer] = useState(null);

  const config = DIT_CONFIGS.find((c) => c.id === configId);
  const dit = useMemo(
    () => ditModelCost({
      latentSize, patchSize, depth: config.depth, width: config.width, heads: config.heads,
    }),
    [latentSize, patchSize, config],
  );
  const sweep = useMemo(
    () => patchSweep({ latentSize, depth: config.depth, width: config.width, heads: config.heads }),
    [latentSize, config],
  );
  const unet = useMemo(() => unetLadder({ latentSize, baseChannels: 128, levels: 4 }), [latentSize]);
  const field = useMemo(() => unetBottleneckField({ levels: 4, blocksPerLevel: 2 }), []);
  const maxSkip = Math.max(...unet.rows.map((r) => r.skipBytesFp16));
  const imageSize = latentSize * 8;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <p className="text-xs font-black uppercase tracking-wide text-orange-700">Diffusion backbones</p>
        <h2 className="mt-1 text-2xl font-black text-slate-950">U-Net vs DiT: pyramid of feature maps, or tokens?</h2>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-700">
          Same job, predict the noise (or velocity) in a VAE latent. A UNet processes a
          multi-scale pyramid with convolutions and skip connections; a DiT cuts the latent
          into patches and runs a plain transformer. Every number below is computed from the
          formulas shown, not scored. Convention: 1 MAC is one multiply-accumulate, FLOPs = 2 x MACs;
          biases, norms and softmax elementwise work are ignored.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-600">
          <SlidersHorizontal size={16} /> DiT calculator
        </div>
        <div className="mt-4 grid gap-5 md:grid-cols-3">
          <Choice label="Config (depth / width / heads)" options={DIT_CONFIGS.map((c) => c.id)} value={configId} onChange={setConfigId} format={(id) => { const c = DIT_CONFIGS.find((x) => x.id === id); return `${c.label} ${c.depth}/${c.width}/${c.heads}`; }} />
          <Choice label="Latent size (VAE 1/8)" options={[32, 64, 128]} value={latentSize} onChange={setLatentSize} format={(v) => `${v}x${v} (${v * 8}px image)`} />
          <Choice label="Patch size" options={[8, 4, 2, 1]} value={patchSize} onChange={setPatchSize} format={(v) => `/${v}`} />
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Tokens" value={formatCount(dit.tokens)} detail={`${dit.grid}x${dit.grid} grid from ${latentSize}x${latentSize} latent`} />
          <Stat label="Attention pairs / head" value={formatCount(dit.attentionPairsPerHead)} detail={`${(dit.attentionMatrixBytes / 1e6).toFixed(1)} MB scores if materialised (fp16, all heads, 1 block)`} />
          <Stat label="Forward MACs" value={`${formatCount(dit.macs)}`} detail={`${formatCount(dit.flops)} FLOPs; pairwise attention is ${(dit.pairwiseShare * 100).toFixed(1)}% of block MACs`} />
          <Stat label="Parameters (approx)" value={formatCount(dit.params)} detail={`paper reports ${config.paperParamsM}M for ${config.label}; model counts 18d²/block + embeddings`} />
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-700">
          Per block: attention 4d² + MLP 8d² + adaLN-Zero modulation 6d² = 18d² parameters.
          MACs split into tokenwise 12·N·d² (projections and MLP, linear in tokens) and pairwise
          2·N²·d (QK<sup>T</sup> and attention·V). Pairwise only dominates once N passes about 6d
          ({formatCount(6 * config.width)} tokens here), which is why patch size and latent
          resolution, not attention alone, set the bill at common sizes.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Patch</th><th className="py-2 pr-3">Tokens</th>
                <th className="py-2 pr-3">Pairs/head</th><th className="py-2 pr-3">Forward MACs</th>
                <th className="py-2">vs /8</th>
              </tr>
            </thead>
            <tbody>
              {sweep.map((row) => (
                <tr key={row.patchSize} className={`border-b border-slate-100 ${row.patchSize === patchSize ? 'bg-orange-50 font-bold text-slate-950' : 'text-slate-700'}`}>
                  <td className="py-2 pr-3">/{row.patchSize}</td>
                  <td className="py-2 pr-3">{formatCount(row.tokens)}</td>
                  <td className="py-2 pr-3">{formatCount(row.attentionPairsPerHead)}</td>
                  <td className="py-2 pr-3">{formatCount(row.macs)}</td>
                  <td className="py-2">{(row.macs / sweep[0].macs).toFixed(1)}x</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Halving the patch quadruples tokens and multiplies pairwise attention by 16, but total
          MACs grow by less, because tokenwise work (x4) dominates until N is large. Flash
          attention removes the materialised N² score matrix, not the N² arithmetic.
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">
          UNet scale ladder (toy config: base 128 channels, 4 levels, 2 ResBlocks/level)
        </h3>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Level</th><th className="py-2 pr-3">Feature map</th>
                <th className="py-2 pr-3">Skip tensor</th><th className="py-2 pr-3">Encoder MACs</th>
                <th className="py-2">Decoder MACs</th>
              </tr>
            </thead>
            <tbody>
              {unet.rows.map((row) => (
                <tr key={row.level} className="border-b border-slate-100 text-slate-700">
                  <td className="py-2 pr-3 font-bold text-slate-950">{row.level}</td>
                  <td className="py-2 pr-3">{row.size}x{row.size}x{row.channels}</td>
                  <td className="py-2 pr-3">
                    <span className="mr-2">{(row.skipBytesFp16 / 1e6).toFixed(2)} MB</span>
                    <span className="inline-block h-2 rounded bg-orange-500 align-middle" style={{ width: `${Math.max(4, (row.skipBytesFp16 / maxSkip) * 90)}px` }} />
                  </td>
                  <td className="py-2 pr-3">{formatCount(row.encoderMacs)}</td>
                  <td className="py-2">{formatCount(row.decoderMacs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Total toy forward: {formatCount(unet.totals.macs)} MACs, skip tensors held for the decoder:{' '}
          {(unet.totals.skipBytesFp16 / 1e6).toFixed(1)} MB in fp16 for one sample. Two patterns to
          notice: when resolution halves and channels double, conv MACs per level stay flat
          (H² falls 4x, C² rises 4x), while activation size halves, so memory concentrates at the
          top level. Decoder MACs exceed encoder MACs because the first decoder conv eats the
          concatenated skip at 2C input channels. Attention in diffusion UNets is usually added
          only at the lower resolutions, where H² is small.
        </p>
        <p className="mt-3 text-sm leading-6 text-slate-700">
          Receptive field: this encoder's bottleneck unit sees a {field.field}x{field.field} window
          of the {latentSize}x{latentSize} latent (jump {field.jump}), built up layer by layer.
          A DiT token sees every token in one attention hop, in every block. Global context is
          immediate but paid for pairwise; convolutional context is earned through depth and
          downsampling, and detail rides the skips around the bottleneck.
        </p>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Conditioning: adaLN-Zero gate</h3>
          <p className="mt-3 font-mono text-sm text-slate-800">x ← x + α · sublayer(modulate(norm(x), c))</p>
          <label className="mt-4 block text-sm font-bold text-slate-700" htmlFor="uvd-alpha">
            Gate α: {alpha.toFixed(2)} {alpha === 0 ? '(initialisation)' : ''}
          </label>
          <input id="uvd-alpha" type="range" min="0" max="1" step="0.05" value={alpha} onChange={(e) => setAlpha(Number(e.target.value))} className="mt-2 w-full accent-orange-600" />
          <div className="mt-3 space-y-2 text-sm">
            {[['x (residual stream)', 1], ['sublayer output', 0.8], ['α · sublayer, added', alpha * 0.8]].map(([label, v]) => (
              <div key={label} className="flex items-center gap-3">
                <span className="w-44 shrink-0 font-bold text-slate-700">{label}</span>
                <span className="h-3 rounded bg-orange-500" style={{ width: `${Math.max(2, v * 160)}px` }} />
                <span className="text-slate-600">{v.toFixed(2)}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            The modulation MLP's last layer is zero-initialised, so shift, scale and α all start
            at 0: each block is exactly the identity and the whole network starts as a pass-through.
            Training then grows conditioning smoothly instead of fighting a random modulation.
            UNet conditioning is more distributed: time embeddings inside ResBlocks, text via
            cross-attention where spatial tokens query text tokens.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-black uppercase tracking-wide text-slate-600">Paper configs, computed forward cost</h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-3">Model /2</th><th className="py-2 pr-3">Depth/width</th>
                  <th className="py-2 pr-3">Params (paper)</th><th className="py-2">MACs @256 tokens</th>
                </tr>
              </thead>
              <tbody>
                {DIT_CONFIGS.map((c) => {
                  const cost = ditModelCost({ latentSize: 32, patchSize: 2, depth: c.depth, width: c.width, heads: c.heads });
                  return (
                    <tr key={c.id} className="border-b border-slate-100 text-slate-700">
                      <td className="py-2 pr-3 font-bold text-slate-950">{c.label}/2</td>
                      <td className="py-2 pr-3">{c.depth} / {c.width}</td>
                      <td className="py-2 pr-3">{c.paperParamsM}M</td>
                      <td className="py-2">{formatCount(cost.macs)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-700">
            256 tokens is the paper's 256x256 image setting (32x32 latent, patch 2). Multiply
            MACs by sampler steps and by 2 if classifier-free guidance runs conditional and
            unconditional passes: architecture cost is per denoising step, not per image.
            At {imageSize}px with the current settings that is {formatCount(dit.macs)} MACs a step
            before guidance.
          </p>
          <button type="button" onClick={() => { setConfigId('XL'); setLatentSize(32); setPatchSize(2); setAlpha(0); setAnswer(null); }} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700">
            <RotateCcw size={16} /> Reset
          </button>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {CONCEPTS.map((concept) => (
          <div key={concept.title} className="rounded-lg border border-slate-200 bg-white p-5">
            <h3 className="font-black text-slate-950">{concept.title}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-700">{concept.body}</p>
          </div>
        ))}
      </section>

      <section className="rounded-lg border border-orange-200 bg-orange-50 p-5">
        <h3 className="font-black text-slate-950">Check: patch 4 → patch 2 on a 64x64 latent</h3>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Tokens go 256 → 1024. By roughly what factor do total forward MACs grow for DiT-B?
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {['About 16x, attention is quadratic', 'About 4-5x, tokenwise work dominates', 'About 2x, patches are smaller'].map((option, i) => (
            <button key={option} type="button" onClick={() => setAnswer(i)} className={`rounded-lg border px-3 py-2 text-sm font-bold ${answer === i ? (i === 1 ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-rose-600 bg-rose-600 text-white') : 'border-slate-300 bg-white text-slate-700'}`}>
              {option}
            </button>
          ))}
        </div>
        {answer !== null && (
          <p className="mt-3 text-sm leading-6 text-slate-800">
            <CheckCircle2 size={16} className="mr-1 inline" />
            Pairwise attention grows 16x, but at 256-1024 tokens with width 768 the tokenwise
            projections and MLP (x4) are most of the bill, so the total lands near 4-5x. Try it
            in the calculator: DiT-B, 64 latent, patch 4 then 2.
          </p>
        )}
      </section>

      <p className="text-sm leading-6 text-slate-600">
        <Boxes size={16} className="mr-1 inline" />
        Go deeper: <a href="../dit/" className="font-bold text-orange-700 underline">DiT architecture</a>,{' '}
        <a href="../diffusion-basics/" className="font-bold text-orange-700 underline">diffusion basics</a>,{' '}
        <a href="../diffusion-sampling/" className="font-bold text-orange-700 underline">diffusion sampling</a>,{' '}
        <a href="../transformer/" className="font-bold text-orange-700 underline">transformer</a>.
      </p>

      <AssessmentPanel lessonId="unet-vs-dit" title="U-Net vs DiT check" />
    </div>
  );
}
