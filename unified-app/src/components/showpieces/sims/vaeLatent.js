import { planLatent } from '../../../animations/vae/vaeModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, drawLabel, rgbPalette } from './scene.js';

/*
 * Latent plane of the lesson's linear-Gaussian VAE (2-d version),
 * trained live from the lesson model. Coloured clouds are posterior
 * samples q(z|x) grouped by data cluster, bright points their means;
 * faint ice points are prior draws, rose where the draw decodes into
 * a hole — a place the data density calls implausible and the decoder
 * never trained on. The ice circle is one prior standard deviation.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 1024);
  const glow = createGlowField(gl, 2048);
  const clusterColours = [colours.gold, colours.sky, colours.mint, colours.violet];
  let params = { ...initial };
  const build = () => planLatent({ beta: params.beta, sigmaX: params.sigmaX });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  const scaleFor = () => {
    let maxR = 1.6;
    plan.posterior.forEach(({ z }) => { maxR = Math.max(maxR, Math.hypot(z[0], z[1])); });
    plan.prior.forEach(({ z }) => { maxR = Math.max(maxR, Math.hypot(z[0], z[1])); });
    return config.radius / maxR;
  };

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.beta !== params.beta || next.sigmaX !== params.sigmaX) {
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
      const s = scaleFor();
      const at = (z, lift = 0) => [z[0] * s, z[1] * s, lift];
      ribbons.clear();
      glow.clear();

      for (const dir of [[1, 0], [0, 1]]) {
        ribbons.add({
          from: at(dir.map((x) => -x / s * config.radius * 1.08)),
          to: at(dir.map((x) => x / s * config.radius * 1.08)),
          colour: colours.ice, alpha: 0.16, width: 1.4, lift: 0, grown: 1,
        });
      }
      const seg = config.segments;
      for (let i = 0; i < seg; i += 1) {
        const t0 = (i / seg) * Math.PI * 2;
        const t1 = ((i + 1) / seg) * Math.PI * 2;
        ribbons.add({
          from: at([Math.cos(t0), Math.sin(t0)]),
          to: at([Math.cos(t1), Math.sin(t1)]),
          colour: colours.ice, alpha: 0.5, width: 2, lift: 0, grown,
        });
      }

      const shown = (index, total) => index / total <= grown;
      plan.prior.forEach(({ z, hole }, i) => {
        if (!shown(i, plan.prior.length)) return;
        glow.add(at(z), hole ? colours.rose : colours.ice,
          hole ? config.holeSize : config.priorSize, hole ? 0.85 : 0.4);
      });
      plan.posterior.forEach(({ z, label }, i) => {
        if (!shown(i, plan.posterior.length)) return;
        glow.add(at(z, 0.02), clusterColours[label % clusterColours.length],
          config.posteriorSize, 0.8);
      });
      plan.means.forEach(({ z, label }) => {
        glow.add(at(z, 0.04), clusterColours[label % clusterColours.length],
          config.meanSize, 0.95);
      });

      beginScene(gl, colours.night);
      ribbons.draw(view);
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 110, Math.max(110, x)),
            Math.min(size.height - 14, Math.max(14, y)), {
              font: `600 13px ${fontFamily}`, night: palette.night, colour,
            });
        };
        label([0, config.radius + 0.26, 0],
          `β = ${params.beta} · rate ${plan.metrics.rate.toFixed(2)} nats`, palette.gold);
        label([0, -config.radius - 0.32, 0],
          `prior draws in holes: ${Math.round(plan.agg.priorHoleShare * 100)}% (rose)`,
          palette.rose);
      }
    },
    readouts() {
      return [
        { label: 'ELBO (nats)', value: plan.metrics.elbo.toFixed(3) },
        { label: 'Inference gap (nats)', value: plan.metrics.gap.toFixed(4) },
        {
          label: 'Prior draws in holes',
          value: `${Math.round(plan.agg.priorHoleShare * 100)}%`,
        },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
