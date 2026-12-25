import asset from '../assets/vae.json';
import {
  aggregateStats,
  classCentroids,
  createDecoder,
  decodeTensor,
  neighbourVote,
} from '../../../animations/diffusion-vae/diffusionVaeModel.js';
import { createBoxField } from './boxField.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, blend, drawLabel, rgbPalette } from './scene.js';
import { createSpriteCloud } from './spriteCloud.js';

const SIDE = 8;
const LABEL_COLOURS = ['gold', 'rose', 'mint', 'ice', 'violet', 'coral', 'sky', 'paper', 'lime', 'orchid'];

/*
 * A small trained 2-d digit VAE (KL weight 0.35), drawn whole: the floor is
 * its code space, each cell decoded live and coloured by the neighbour vote
 * of real codes. It is a stand-in for a spatial latent grid, disclosed in
 * the caption; all numbers come from the lesson model.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams, emit }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const decode = createDecoder(asset);
  const means = decodeTensor(asset.means);
  const { labels } = asset;
  const stats = aggregateStats(asset);
  const centroids = classCentroids(means, labels);
  const [columns, rows] = config.grid;
  const [reachX, reachY] = config.reach;
  const toWorld = ([x, y], height) => [(x / reachX) * config.half[0], height, (-y / reachY) * config.half[1]];
  const cells = Array.from({ length: columns * rows }, (_, index) => [
    ((index % columns) / (columns - 1)) * 2 * reachX - reachX, reachY - (Math.floor(index / columns) / (rows - 1)) * 2 * reachY,
  ]);
  const map = createSpriteCloud(gl, { side: SIDE, count: cells.length });
  map.setPictures(Float32Array.from(cells.flatMap((cell) => [...decode(cell)])));
  map.setColours(cells.map(
    (cell) => colours[LABEL_COLOURS[neighbourVote(cell, means, labels, config.neighbours).label]],
  ));
  cells.forEach((cell, index) => map.positions.set(toWorld(cell, 0), index * 3));
  const real = createGlowField(gl, labels.length);
  const boxes = createBoxField(gl, SIDE * SIDE);
  const beam = createRibbonField(gl, 5);

  let params = initialParams;
  let probe = [...config.start];
  let target = null;
  let manual = false;
  let parked = false;
  let clock = 0;
  let size = null;
  let expectedSync = null;

  const wander = () => [
    Math.sin(clock * config.wander[0]) * reachX * 0.78, Math.sin(clock * config.wander[1] + 1) * reachY * 0.78,
  ];
  const clampProbe = ([x, y]) => [
    Math.min(reachX, Math.max(-reachX, x)), Math.min(reachY, Math.max(-reachY, y)),
  ];
  const syncSliders = ([x, y]) => {
    // Remember the echo: setParams must not read our own slider sync as a
    // user move (that would unpark finish() and stop restart()'s wander).
    expectedSync = { probeX: Math.round(x * 10) / 10, probeY: Math.round(y * 10) / 10 };
    emit?.('probeX', expectedSync.probeX);
    emit?.('probeY', expectedSync.probeY);
  };

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams(next) {
      if (expectedSync && next.probeX === expectedSync.probeX && next.probeY === expectedSync.probeY) {
        expectedSync = null;
        params = next;
        return;
      }
      expectedSync = null;
      const moved = next.probeX !== params.probeX || next.probeY !== params.probeY;
      params = next;
      if (moved && Number.isFinite(next.probeX) && Number.isFinite(next.probeY)) {
        target = clampProbe([next.probeX, next.probeY]);
        manual = true;
        parked = false;
      }
    },
    restart() {
      probe = [...config.start];
      target = null;
      manual = false;
      parked = false;
      clock = 0;
      syncSliders(probe);
    },
    finish() {
      // Park on the nearest class centroid: a code real digits cluster
      // around, so the reduced-motion end state decodes to a clear digit.
      const nearest = centroids.reduce((best, centroid) => (
        Math.hypot(centroid.point[0] - probe[0], centroid.point[1] - probe[1])
          < Math.hypot(best.point[0] - probe[0], best.point[1] - probe[1]) ? centroid : best
      ));
      probe = [...nearest.point];
      target = [...nearest.point];
      manual = true;
      parked = true;
      syncSliders(probe);
    },
    update(seconds) {
      if (parked) return false;
      clock += seconds;
      const goal = manual && target ? target : wander();
      probe = blend(probe, goal, 1 - Math.exp(-seconds * config.easing));
      return true;
    },
    pointer(kind, point) {
      const gesture = orbit.pointer(kind, point);
      if (gesture !== 'tap') return gesture === 'drag';
      const spot = orbit.pick(point, 0);
      if (!spot) return false;
      const [x, z] = spot;
      target = clampProbe([(x / config.half[0]) * reachX, (-z / config.half[1]) * reachY]);
      manual = true;
      parked = false;
      syncSliders(target);
      return true;
    },
    draw() {
      if (!size) return;
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      const picture = decode(probe);
      const vote = neighbourVote(probe, means, labels, config.neighbours);
      const colour = colours[LABEL_COLOURS[vote.label]];
      const [x, , z] = toWorld(probe, 0);
      const base = config.lift;
      const width = SIDE * config.pixel;
      boxes.clear();
      picture.forEach((ink, index) => boxes.add(
        [x + ((index % SIDE) - (SIDE - 1) / 2) * config.pixel, base + (SIDE - 1 - Math.floor(index / SIDE)) * config.pixel, z + (ink * config.depth) / 2],
        [config.pixel * 0.92, config.pixel * 0.92, 0.012 + ink * config.depth], blend([0.05, 0.14, 0.24], colour, ink), ink,
      ));
      beam.clear();
      [[-1, 1], [1, 1], [-1, 0], [1, 0], [0, 0]].forEach(([sideways, up]) => beam.add({
        from: [x, 0.01, z], to: [x + (sideways * width) / 2, base + up * width, z], colour, alpha: 0.4, width: 1.6,
      }));
      real.clear();
      if (params.show === 'real') {
        labels.forEach((label, index) => real.add(toWorld([means[index * 2], means[index * 2 + 1]], 0.01), colours[LABEL_COLOURS[label]], 22, 0.8));
      }
      beginScene(gl, colours.night);
      if (params.show === 'map') {
        const centre = Math.hypot(...view.eye);
        map.draw(view, { size: config.spriteSize * size.pixelRatio * (size.height / 560), fog: [centre, centre + 3] });
      } else {
        real.draw(view, { pixelRatio: size.pixelRatio });
      }
      boxes.draw(view);
      beam.draw(view, { time: clock, pixelRatio: size.pixelRatio });

      beginOverlay(context, size);
      const [sx, sy] = orbit.project([x, base + width + 0.08, z]);
      drawLabel(context, `${probe[0].toFixed(1)}, ${probe[1].toFixed(1)}`, sx, sy - 8, { font: `680 15px ${fontFamily}`, night: palette.night, colour: palette.paper });
    },
    readouts: () => {
      const vote = neighbourVote(probe, means, labels, config.neighbours);
      const far = vote.nearestDistance > config.farDistance;
      return [
        { label: 'The code', value: `${probe[0].toFixed(1)}, ${probe[1].toFixed(1)}` },
        {
          label: 'Real digits nearby',
          value: `mostly ${vote.label} · ${vote.votes} of ${vote.neighbours}`,
        },
        {
          label: 'Nearest real code',
          value: far
            ? `${vote.nearestDistance.toFixed(2)} — far from every real digit`
            : vote.nearestDistance.toFixed(2),
        },
        {
          label: 'Code spread / scale',
          value: `σ ${stats.aggregateStd.toFixed(2)} · ×${stats.scale.toFixed(2)}`,
        },
      ];
    },
    dispose() {
      map.dispose();
      real.dispose();
      boxes.dispose();
      beam.dispose();
    },
  };
}
