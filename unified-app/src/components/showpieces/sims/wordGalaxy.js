import asset from '../assets/glove.json';
import { createBuffer, createProgram, createVertexArray } from '../../terrain/glKit.js';
import { createOrbit } from './camera.js';
import { createLexicon } from './embeddingModel.js';
import { analogyMargin } from '../../../animations/embeddings/embeddingsModel.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, drawLabel, rgbPalette } from './scene.js';

const STAR_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec4 aColour;
uniform mat4 uCamera;
uniform float uSize;
out vec4 vColour;
void main() {
  gl_Position = uCamera * vec4(aPosition, 1.0);
  gl_PointSize = uSize * (0.7 + 0.9 * aColour.a) / gl_Position.w;
  vColour = aColour;
}`;

const STAR_FRAGMENT = `#version 300 es
precision highp float;
in vec4 vColour;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.16, 0.26, r);
  float halo = pow(max(0.0, 1.0 - r), 2.6) * 0.7;
  outColor = vec4(mix(vColour.rgb, vec3(1.0), core * 0.7), (core + halo) * vColour.a);
}`;

const FLOATS = 7;
const GROUP_COLOURS = ['gold', 'rose', 'mint', 'ice', 'violet', 'coral', 'sky', 'paper'];
const LABEL_PADDING = 5;

export function createSimulation({ gl, context, fontFamily, config, palette, params: initialParams, emit }) {
  const lexicon = createLexicon(asset);
  const orbit = createOrbit(config.camera);
  const colours = rgbPalette(palette);
  const star = createProgram(gl, STAR_VERTEX, STAR_FRAGMENT);
  const data = new Float32Array(lexicon.words.length * FLOATS);
  const buffer = createBuffer(gl, data.byteLength, gl.DYNAMIC_DRAW);
  const vertexArray = createVertexArray(gl, [[0, 3, buffer, 0, FLOATS * 4, 0], [1, 4, buffer, 0, FLOATS * 4, 12]]);
  const links = createRibbonField(gl, config.neighbours + 4);
  const colourOf = (index) => GROUP_COLOURS[lexicon.groupOf[index] % GROUP_COLOURS.length];

  let params = initialParams;
  const flat = lexicon.layout.map((point) => [...point]);
  const positions = lexicon.layout.map((point) => [...point]);
  let brightness = lexicon.words.map(() => 0.6);
  let focus;
  let goal;
  let centre = [0, 0, 0];
  let zoom = 1;
  let clock = 0;
  let sinceChange = 0;
  let size = null;

  const arrange = () => {
    sinceChange = 0;
    if (params.view === 'map') {
      const chosen = lexicon.indexOf(params.word);
      const near = chosen < 0 ? [] : lexicon.neighbours(chosen, config.neighbours);
      focus = { kind: 'map', chosen, near, lit: new Set([chosen, ...near.map(({ index }) => index)]) };
      goal = lexicon.layout;
      return;
    }
    const relation = lexicon.analogy(config.analogies[params.view]);
    const { a, b, c, d, plane, target } = relation;
    const corners = [plane[a], plane[b], plane[c], plane[d], target];
    const [low, high] = [0, 1].map((axis) => [
      Math.min(...corners.map((point) => point[axis])),
      Math.max(...corners.map((point) => point[axis])),
    ]).reduce(([lows, highs], [min, max]) => [[...lows, min], [...highs, max]], [[], []]);
    const scale = config.planeSpan / Math.max(high[0] - low[0], (high[1] - low[1]) * 1.3);
    const settle = ([x, y]) => [(x - (low[0] + high[0]) / 2) * scale, (y - (low[1] + high[1]) / 2) * scale, 0];
    focus = { kind: 'analogy', ...relation, target: settle(target), lit: new Set([a, b, c, d]) };
    goal = plane.map(settle);
  };
  arrange();

  const heart = () => (focus.kind === 'map' && focus.chosen >= 0 ? lexicon.layout[focus.chosen] : [0, 0, 0]);
  const ease = (amount) => {
    centre = centre.map((value, axis) => value + (heart()[axis] - value) * amount);
    zoom += ((focus.kind === 'map' && focus.chosen >= 0 ? config.focusZoom : 1) - zoom) * amount;
    positions.forEach((position, index) => {
      goal[index].forEach((value, axis) => { flat[index][axis] += (value - flat[index][axis]) * amount; });
      flat[index].forEach((value, axis) => { position[axis] = value - centre[axis]; });
      const wanted = focus.lit.has(index) ? 1 : focus.kind === 'map' ? 0.42 : 0.12;
      brightness[index] += (wanted - brightness[index]) * amount;
    });
    if (focus.kind === 'analogy') orbit.face(0, 0, amount);
  };

  const drawWords = () => {
    const taken = [];
    const canFit = (box) => taken.every((other) => (
      box.right < other.left || box.left > other.right || box.bottom < other.top || box.top > other.bottom
    ));
    const order = lexicon.words
      .map((word, index) => {
        const [x, y, depth] = orbit.project(positions[index]);
        const lit = focus.lit.has(index);
        return { word, index, x, y, lit, rank: index === focus.chosen ? -20 : lit ? -10 : depth };
      })
      .filter(({ x, y, lit }) => (lit || focus.kind === 'map') && x > 0 && x < size.width && y > 0 && y < size.height)
      .sort((left, right) => left.rank - right.rank);
    let quiet = 0;
    order.forEach(({ word, index, x, y, lit }) => {
      const chosen = index === focus.chosen || focus.kind === 'analogy';
      const fontSize = chosen ? 21 : lit ? 16 : 12.5;
      const font = `${lit ? 680 : 520} ${fontSize}px ${fontFamily}`;
      context.font = font;
      const half = context.measureText(word).width / 2 + LABEL_PADDING;
      const high = fontSize + 4;
      const spots = [[0, -high / 2 - 12], [0, high / 2 + 12], [half + 12, 0], [-half - 12, 0]].map(([dx, dy]) => ({
        x: x + dx, y: y + dy, left: x + dx - half, right: x + dx + half, top: y + dy - high / 2, bottom: y + dy + high / 2,
      }));
      const spot = lit ? spots.find(canFit) : spots.slice(0, 1).find(canFit);
      if (!spot || (!lit && quiet >= config.quietLabels)) return;
      if (!lit) quiet += 1;
      taken.push(spot);
      drawLabel(context, word, spot.x, spot.y, {
        font, night: palette.night, colour: lit ? '#ffffff' : palette[colourOf(index)], alpha: lit ? 1 : 0.72,
      });
    });
  };

  return {
    resize(next) {
      size = next;
      orbit.resize(next);
    },
    setParams(next) {
      params = next;
      arrange();
    },
    restart() {},
    finish() { ease(1); sinceChange = 10; },
    update(seconds) {
      clock += seconds;
      sinceChange += seconds;
      ease(1 - Math.exp(-seconds * config.easing));
      return true;
    },
    pointer(kind, point) {
      const gesture = orbit.pointer(kind, point);
      if (gesture !== 'tap' || focus.kind !== 'map') return gesture === 'drag';
      const [closest] = positions
        .map((position, index) => {
          const [x, y] = orbit.project(position);
          return { index, distance: Math.hypot(x - point.x, y - point.y) };
        })
        .sort((left, right) => left.distance - right.distance);
      if (closest.distance < config.tapRadius) emit('word', lexicon.words[closest.index]);
      return false;
    },
    draw() {
      const turning = focus.kind === 'map' ? clock * config.camera.spin : 0;
      const view = orbit.aim({ yawOffset: focus.kind === 'map' ? Math.sin(turning) * config.camera.sway : 0, zoom });
      positions.forEach((position, index) => {
        data.set([...position, ...colours[colourOf(index)], brightness[index]], index * FLOATS);
      });

      links.clear();
      const grown = Math.min(1, Math.max(0, sinceChange - 0.5) / 0.7);
      if (focus.kind === 'map' && focus.chosen >= 0) {
        focus.near.forEach(({ index, similarity }) => links.add({
          from: positions[focus.chosen],
          to: positions[index],
          colour: colours[colourOf(focus.chosen)],
          alpha: 0.75,
          width: 1 + similarity * 6,
          grown,
        }));
      }
      if (focus.kind === 'analogy') {
        links.add({ from: positions[focus.a], to: positions[focus.b], colour: colours.gold, alpha: 0.95, width: 6, grown });
        links.add({ from: positions[focus.c], to: focus.target, colour: colours.gold, alpha: 0.95, width: 6, grown });
        links.add({ from: positions[focus.a], to: positions[focus.c], colour: colours.ice, alpha: 0.4, width: 3, grown });
      }

      beginScene(gl, colours.night);
      links.draw(view, { time: clock * 0.6, pixelRatio: size.pixelRatio, behind: true });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(star.program);
      gl.uniformMatrix4fv(star.uniform.uCamera, false, view.matrix);
      gl.uniform1f(star.uniform.uSize, config.starSize * size.pixelRatio);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      gl.bindVertexArray(vertexArray);
      gl.drawArrays(gl.POINTS, 0, lexicon.words.length);

      beginOverlay(context, size);
      drawWords();
      if (focus.kind === 'analogy' && grown === 1) {
        const [x, y] = orbit.project(focus.target);
        context.beginPath();
        context.arc(x, y, 13, 0, Math.PI * 2);
        context.setLineDash([4, 4]);
        context.strokeStyle = palette.gold;
        context.lineWidth = 2;
        context.stroke();
        context.setLineDash([]);
        drawLabel(context, 'predicted spot', x, y + 27, { font: `560 13px ${fontFamily}`, night: palette.night, colour: palette.gold });
      }
    },
    readouts() {
      if (focus.kind === 'analogy') {
        const [first, second] = focus.ranked;
        return [
          { label: 'Closest word', value: first.word },
          { label: 'Similarity', value: first.similarity.toFixed(2) },
          { label: 'Runner-up', value: `${second.word} ${second.similarity.toFixed(2)}` },
          { label: 'Margin', value: analogyMargin(focus.ranked).toFixed(2) },
        ];
      }
      if (focus.chosen < 0) return [{ label: 'This word', value: 'Not in the map' }];
      return [
        ...focus.near.slice(0, 2).map(({ word, similarity }, index) => ({
          label: ['Closest', 'Second'][index],
          value: `${word} ${similarity.toFixed(2)}`,
        })),
        { label: 'Gap to second', value: analogyMargin(focus.near).toFixed(2) },
      ];
    },
    dispose() {
      gl.deleteProgram(star.program);
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vertexArray);
      links.dispose();
    },
  };
}
