import { planTurboQuant } from '../../../animations/turboquant/turboquantModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, drawLabel, rgbPalette } from './scene.js';

/*
 * Coordinate pairs of seeded spiky vectors (d=64, outlier channels) before
 * rotation (left: elongated cloud, the outlier channel stretches one axis)
 * and after (right: round cloud), from the lesson model. Gold lines on the
 * right are the Lloyd-Max bin boundaries at the chosen bit-width — after
 * rotation one fixed codebook fits every coordinate. Each side is scaled
 * to fit; shapes and boundary positions within a side are exact.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 1024);
  const glow = createGlowField(gl, 1024);
  let params = { ...initial };
  const build = () => planTurboQuant({
    bits: params.bits,
    spike: params.spike,
    seed: config.seed,
    d: config.dimension,
    vectors: config.vectors,
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;

  const leftCentre = [-config.spread, 0, 0];
  const rightCentre = [config.spread, 0, 0];
  const extent = (points) => Math.max(0.05, ...points.flatMap(([x, y]) => [Math.abs(x), Math.abs(y)]));

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.bits !== params.bits || next.spike !== params.spike) {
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
    progress: () => (finished ? 1 : Math.min(1, clock / config.stepSeconds)),
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const grown = finished ? 1 : Math.min(1, clock / config.stepSeconds);
      ribbons.clear();
      glow.clear();

      const leftScale = config.radius / extent(plan.before);
      const rightScale = config.radius / Math.max(extent(plan.after), 0.3);
      const shown = Math.floor(plan.before.length * grown);
      for (let i = 0; i < shown; i += 1) {
        const [bx, by] = plan.before[i];
        const [ax, ay] = plan.after[i];
        glow.add(
          [leftCentre[0] + bx * leftScale, by * leftScale, 0],
          colours.rose, 9, 0.55,
        );
        glow.add(
          [rightCentre[0] + ax * rightScale, ay * rightScale, 0],
          colours.sky, 9, 0.55,
        );
      }
      // Lloyd-Max bin boundaries on the rotated cloud.
      for (const boundary of plan.boundaries) {
        const x = rightCentre[0] + boundary * rightScale;
        const y = rightCentre[1] + boundary * rightScale;
        ribbons.add({
          from: [x, -config.radius, 0], to: [x, config.radius, 0],
          colour: colours.gold, alpha: 0.5, width: 1.6, lift: 0, grown: 1,
        });
        ribbons.add({
          from: [rightCentre[0] - config.radius, y, 0],
          to: [rightCentre[0] + config.radius, y, 0],
          colour: colours.gold, alpha: 0.5, width: 1.6, lift: 0, grown: 1,
        });
      }
      ribbons.add({
        from: leftCentre, to: rightCentre,
        colour: colours.ice, alpha: 0.3, width: 2, lift: 0.12, grown,
      });

      beginScene(gl, colours.night);
      ribbons.draw(view);
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [x, y] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 90, Math.max(90, x)),
            Math.min(size.height - 14, Math.max(14, y)), {
              font: `600 13px ${fontFamily}`, night: palette.night, colour,
            });
        };
        label([leftCentre[0], config.radius + 0.24, 0],
          `before rotation · ${params.spike}× outlier channels`, palette.rose);
        label([rightCentre[0], config.radius + 0.24, 0],
          `after rotation · ${params.bits}-bit Lloyd–Max bins`, palette.sky);
        label([0, -config.radius - 0.3, 0],
          `distortion ${plan.distortion.toFixed(3)} rotated vs ${plan.naiveDistortion.toFixed(3)} naive`,
          palette.ice);
      }
    },
    readouts() {
      return [
        {
          label: 'Distortion, rotated',
          value: `${plan.distortion.toFixed(3)} (bound ${plan.lowerBound.toFixed(4)})`,
        },
        {
          label: 'Distortion, naive absmax',
          value: plan.naiveDistortion.toFixed(3),
        },
        {
          label: 'Inner-product shrinkage',
          value: plan.shrinkage.toFixed(3),
        },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
