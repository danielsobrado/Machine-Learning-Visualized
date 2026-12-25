import { planLatentBottleneck } from '../../../animations/multi-head-latent-attention/mlaModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, drawLabel, rgbPalette } from './scene.js';

/*
 * The seeded MLA toy as a plate: cached tokens on the left squeeze
 * through the latent bottleneck in the middle to the heads on the
 * right. Ribbon brightness is exact: token-to-latent by |c_j|,
 * latent-to-head by the W_UK column norm for that head. Gold token
 * glow is the mean attention weight the last query gives that token,
 * computed on the absorbed path. The rose node under the bottleneck
 * is the shared decoupled RoPE key, cached beside the latent and
 * read by every head. Narrow the latent and the middle column
 * thins; the cache readout follows.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 4096);
  const glow = createGlowField(gl, 1024);
  let params = { ...initial };
  const build = () => planLatentBottleneck({
    latent: Math.round(params.latent),
    tokens: Math.round(params.tokens),
    seed: config.seed,
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  const column = (i, count, x, spread) => [
    x,
    count <= 1 ? 0 : ((i + 0.5) / count - 0.5) * spread,
    0,
  ];

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (Math.round(next.latent) !== Math.round(params.latent)
        || Math.round(next.tokens) !== Math.round(params.tokens)) {
        params = { ...next };
        plan = build();
        clock = 0;
        finished = false;
      }
    },
    update(seconds) { clock += seconds; return true; },
    finish() { finished = true; },
    restart() { clock = 0; finished = false; },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    progress: () => (finished ? 1 : Math.min(1, clock / config.seconds)),
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const grown = finished ? 1 : Math.min(1, clock / config.seconds);
      const { toy, latents, meanWeight, headLatentNorms } = plan;
      const latentCount = latents[0].length;
      const maxC = Math.max(...latents.flat().map(Math.abs));
      const maxNorm = Math.max(...headLatentNorms.flat());
      const maxWeight = Math.max(...meanWeight);
      ribbons.clear();
      glow.clear();

      const tokenPos = (i) => column(i, latents.length, -1.35, config.spread);
      const latentPos = (j) => column(j, latentCount, 0, config.spread * 0.72);
      const headPos = (h) => column(h, toy.heads, 1.35, config.spread * 0.8);
      const ropePos = [0, -config.spread * 0.62, 0];

      latents.forEach((c, i) => {
        c.forEach((value, j) => {
          const strength = Math.abs(value) / maxC;
          if (strength < 0.18) return;
          ribbons.add({
            from: tokenPos(i), to: latentPos(j), colour: colours.sky,
            alpha: 0.08 + 0.5 * strength, width: 1.6, lift: 0.1, grown,
          });
        });
        glow.add(tokenPos(i), colours.gold,
          8 + 26 * (meanWeight[i] / maxWeight), 0.35 + 0.6 * (meanWeight[i] / maxWeight));
      });
      for (let j = 0; j < latentCount; j += 1) {
        glow.add(latentPos(j), colours.ice, 13, 0.85);
        headLatentNorms.forEach((norms, h) => {
          const strength = norms[j] / maxNorm;
          if (strength < 0.25) return;
          ribbons.add({
            from: latentPos(j), to: headPos(h), colour: colours.mint,
            alpha: 0.08 + 0.45 * strength, width: 1.6, lift: -0.1,
            grown: Math.max(0, grown * 1.4 - 0.4),
          });
        });
      }
      for (let h = 0; h < toy.heads; h += 1) {
        glow.add(headPos(h), colours.mint, 20, 0.9);
        ribbons.add({
          from: ropePos, to: headPos(h), colour: colours.rose,
          alpha: 0.4, width: 2, lift: -0.22,
          grown: Math.max(0, grown * 1.4 - 0.4),
        });
      }
      glow.add(ropePos, colours.rose, 22, 0.95);

      beginScene(gl, colours.night);
      ribbons.draw(view);
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 120, Math.max(120, x)),
            Math.min(size.height - 14, Math.max(14, y)), {
              font: `600 13px ${fontFamily}`, night: palette.night, colour,
            });
        };
        label([-1.35, config.spread * 0.58, 0], 'cached tokens', palette.gold);
        label([0, config.spread * 0.46, 0], `latent c (${latentCount})`, palette.ice);
        label([1.35, config.spread * 0.52, 0], `${toy.heads} heads`, palette.mint);
        label([0, -config.spread * 0.72, 0], 'shared RoPE key', palette.rose);
      }
    },
    readouts() {
      return [
        { label: 'Cached numbers / token', value: String(plan.cache.mla) },
        { label: 'MHA cache / token', value: String(plan.cache.mha) },
        { label: 'Absorbed vs explicit', value: plan.maxOutputDiff.toExponential(0) },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
