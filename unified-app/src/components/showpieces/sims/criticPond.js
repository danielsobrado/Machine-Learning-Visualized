import { createOrbit } from './camera.js';
import { createActorCritic } from './fieldActorCritic.js';
import { createGlowField } from './glowField.js';
import { createHeightMesh } from './heightMesh.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, clamp01, drawLabel, rgbPalette } from './scene.js';

const LOW = [0.03, 0.1, 0.18];

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams }) {
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const [columns, rows] = config.mesh;
  const { halfX, halfY } = config;
  const mesh = createHeightMesh(gl, { columns, rows, halfX, halfZ: halfY, relief: config.relief });
  const agents = createGlowField(gl, config.agents);
  const trails = createRibbonField(gl, config.agents * (config.trail + 1));
  const levels = new Float32Array(columns * rows);
  let params = initialParams;
  let seed = config.seed;
  let learner;
  let owed;
  let clock = 0;
  let size = null;

  const levelOf = (value) => clamp01((value - config.valueRange[0]) / (config.valueRange[1] - config.valueRange[0]));
  const refresh = (amount) => {
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const x = (column / (columns - 1)) * 2 * halfX - halfX;
        const y = (row / (rows - 1)) * 2 * halfY - halfY;
        const index = row * columns + column;
        levels[index] += (levelOf(learner.value(x, y)) - levels[index]) * amount;
      }
    }
    mesh.load(levels);
  };
  const begin = () => {
    learner = createActorCritic({ ...config, seed });
    owed = 0;
    refresh(1);
  };
  begin();
  const over = () => learner.steps() >= config.maxSteps;
  const lift = ([x, y], extra) => [x, levelOf(learner.value(x, y)) * config.relief + extra, y];

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams(next) {
      params = next;
      begin();
    },
    act() {
      seed += 1;
      begin();
    },
    restart: begin,
    finish() {
      while (!over()) learner.advance(params.gamma);
      refresh(1);
    },
    update(seconds) {
      clock += seconds;
      owed += seconds * config.stepsPerSecond;
      while (owed >= 1) {
        if (!over()) learner.advance(params.gamma);
        owed -= 1;
      }
      refresh(1 - Math.exp(-seconds * config.easing));
      return !over();
    },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    draw() {
      const view = orbit.aim({ yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway });
      agents.clear();
      trails.clear();
      learner.crowd.forEach(({ spot, trail, surprise }) => {
        const colour = surprise > config.surpriseFloor ? colours.gold : surprise < -config.surpriseFloor ? colours.rose : colours.paper;
        agents.add(lift(spot, 0.025), colour, 58);
        trail.slice(1).forEach((step, index) => trails.add({
          from: lift(trail[index], 0.02), to: lift(step, 0.02), colour, alpha: (0.6 * (index + 1)) / trail.length, width: 2,
        }));
      });
      beginScene(gl, colours.night);
      mesh.draw(view, {
        low: LOW, middle: colours.sky, high: colours.gold, night: colours.night, bands: config.bands, pixelRatio: size.pixelRatio,
      });
      trails.draw(view, { time: 0, pixelRatio: size.pixelRatio });
      agents.draw(view, { pixelRatio: size.pixelRatio });

      beginOverlay(context, size);
      context.lineCap = 'round';
      const [across, down] = config.arrows;
      for (let row = 0; row < down; row += 1) {
        for (let column = 0; column < across; column += 1) {
          const x = ((column + 0.5) / across) * 2 * halfX - halfX;
          const y = ((row + 0.5) / down) * 2 * halfY - halfY;
          const [dx, dy] = learner.heading(x, y);
          const conviction = Math.hypot(dx, dy);
          if (conviction < 0.06) continue;
          const reach = config.arrowLength * conviction;
          const [x1, y1] = orbit.project(lift([x - dx * reach, y - dy * reach], 0.02));
          const [x2, y2] = orbit.project(lift([x + dx * reach, y + dy * reach], 0.02));
          const angle = Math.atan2(y2 - y1, x2 - x1);
          context.globalAlpha = 0.2 + 0.6 * conviction;
          context.strokeStyle = '#ffffff';
          context.lineWidth = 1.6;
          context.beginPath();
          context.moveTo(x1, y1);
          context.lineTo(x2, y2);
          [-0.6, 0.6].forEach((turn) => {
            context.moveTo(x2, y2);
            context.lineTo(x2 - Math.cos(angle + turn) * 5, y2 - Math.sin(angle + turn) * 5);
          });
          context.stroke();
        }
      }
      const mark = ([x, y, radius], text, colour) => {
        context.globalAlpha = 1;
        context.beginPath();
        for (let i = 0; i <= 40; i += 1) {
          const angle = (i / 40) * Math.PI * 2;
          const [sx, sy] = orbit.project(lift([x + Math.cos(angle) * radius, y + Math.sin(angle) * radius], 0.02));
          if (i) context.lineTo(sx, sy);
          else context.moveTo(sx, sy);
        }
        context.strokeStyle = colour;
        context.lineWidth = 2.5;
        context.stroke();
        const [sx, sy] = orbit.project(lift([x, y], 0.03));
        drawLabel(context, text, sx, sy, { font: `680 14px ${fontFamily}`, night: palette.night, colour });
      };
      mark(config.goal, 'goal', palette.gold);
      config.rocks.forEach((rock) => mark(rock, 'rock', palette.rose));
    },
    readouts: () => [
      { label: 'Steps', value: learner.steps().toLocaleString('en') },
      { label: 'Reach the goal', value: `${Math.round(learner.success(config.successWindow) * 100)}%` },
      { label: 'Critic surprise', value: learner.surprise().toFixed(3) },
    ],
    dispose() {
      mesh.dispose();
      agents.dispose();
      trails.dispose();
    },
  };
}
