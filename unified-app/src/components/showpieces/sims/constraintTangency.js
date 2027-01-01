import {
  SHIPPED, contourLevels, penaltySolve, solveLine,
} from '../../../animations/lagrange-kkt/kktModel.js';
import { createRandom } from '../../terrain/terrainModel.js';
import { FULLSCREEN_VERTEX, createProgram, hexToRgb } from '../../terrain/glKit.js';

// Exact constrained quadratic from the lesson model: contour ellipses
// of f(x, y) = 0.5[(x-2)^2 + k(y-1)^2] grow from the target until
// the gold contour is tangent to the rose budget line x + y = c.
// The tangent point is the KKT optimum; lambda (the shadow price)
// and the violet quadratic-penalty point, which busts the budget at
// every finite rho, come from the same closed forms. Mint dots are
// seeded feasible samples, paired across control changes; they are
// decoration for the feasible half-plane and feed no readout.
const FIELD_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform vec3 uNight;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float vignette = exp(-length(uv - 0.5) * 1.4);
  vec3 color = uNight * (0.85 + 0.5 * vignette);
  outColor = vec4(color, 1.0);
}`;

const SECONDS = 7;
const DOTS = 160;
const RHO = 4;

function buildState(params, seed) {
  const problem = { ...SHIPPED, k: params.k, c: params.c };
  const sol = solveLine(problem);
  const pen = penaltySolve({ ...problem, rho: RHO });
  const random = createRandom(seed);
  const dots = [];
  let guard = 0;
  while (dots.length < DOTS) {
    guard += 1;
    if (guard > DOTS * 100) {
      throw new RangeError('feasible-dot rejection sampling exceeded its cap');
    }
    const x = -1.5 + random() * 5;
    const y = -1 + random() * 3.5;
    if (x + y <= params.c) dots.push([x, y]);
  }
  return { sol, pen, dots, levels: contourLevels(6, 3) };
}

export function createSimulation({ gl, context, fontFamily, palette, params: initialParams, config }) {
  const field = createProgram(gl, FULLSCREEN_VERTEX, FIELD_FRAGMENT);
  const emptyArray = gl.createVertexArray();
  const seed = config?.seed ?? 17;
  let params = initialParams;
  let size = null;
  let clock = 0;
  let state = buildState(params, seed);

  const progress = () => Math.min(1, Math.max(0, clock / SECONDS));

  return {
    resize(next) { size = next; },
    setParams(next) {
      if (next.c === params.c && next.k === params.k) return;
      params = next;
      clock = 0;
      state = buildState(params, seed);
    },
    restart() { clock = 0; },
    finish() { clock = SECONDS; },
    update(seconds) { clock += seconds; return clock < SECONDS + 0.5; },
    draw() {
      const { width, height, pixelRatio } = size;
      const resolution = [gl.drawingBufferWidth, gl.drawingBufferHeight];
      gl.viewport(0, 0, ...resolution);
      gl.disable(gl.BLEND);
      gl.useProgram(field.program);
      gl.bindVertexArray(emptyArray);
      gl.uniform2f(field.uniform.uResolution, ...resolution);
      gl.uniform3fv(field.uniform.uNight, hexToRgb(palette.night));
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);

      const left = width * 0.08;
      const right = width * 0.95;
      const top = height * 0.16;
      const bottom = height * 0.78;
      const xOf = (x) => left + ((x + 1.5) / 5) * (right - left);
      const yOf = (y) => bottom - ((y + 1) / 3.5) * (bottom - top);
      const sx = (right - left) / 5;
      const sy = (bottom - top) / 3.5;
      const { sol, pen } = state;
      const t = progress();
      // Growing contour level eases up to the optimal level f*.
      const growLevel = Math.max(sol.f, 1e-9) * (1 - Math.exp(-3 * t)) / (1 - Math.exp(-3));

      context.font = `600 13px ${fontFamily}`;
      context.fillStyle = palette.paper;
      context.textAlign = 'left';
      context.fillText(
        sol.active
          ? `Contours grow until tangent to x + y = ${params.c.toFixed(1)}: optimum (${sol.x.toFixed(2)}, ${sol.y.toFixed(2)}), lambda = ${sol.lambda.toFixed(2)}`
          : `Budget x + y = ${params.c.toFixed(1)} is slack: optimum is the target, lambda = 0`,
        left, 26,
      );

      // Seeded feasible dots.
      context.fillStyle = palette.mint;
      const shown = Math.floor(t * DOTS);
      for (let i = 0; i < shown; i += 1) {
        const [x, y] = state.dots[i];
        context.beginPath();
        context.arc(xOf(x), yOf(y), 1.8, 0, 2 * Math.PI);
        context.fill();
      }

      // Static contour family.
      context.strokeStyle = palette.sky;
      context.lineWidth = 1;
      for (const level of state.levels) {
        context.beginPath();
        context.ellipse(
          xOf(SHIPPED.a), yOf(SHIPPED.b),
          Math.sqrt(2 * level) * sx, Math.sqrt((2 * level) / params.k) * sy,
          0, 0, 2 * Math.PI,
        );
        context.stroke();
      }

      // Growing gold contour, tangent at the end when active.
      if (sol.f > 1e-9) {
        context.strokeStyle = palette.gold;
        context.lineWidth = 2.5;
        context.beginPath();
        context.ellipse(
          xOf(SHIPPED.a), yOf(SHIPPED.b),
          Math.sqrt(2 * growLevel) * sx, Math.sqrt((2 * growLevel) / params.k) * sy,
          0, 0, 2 * Math.PI,
        );
        context.stroke();
      }

      // Budget line.
      context.strokeStyle = palette.rose;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(xOf(-1.5), yOf(params.c + 1.5));
      context.lineTo(xOf(3.5), yOf(params.c - 3.5));
      context.stroke();

      // Target, optimum, penalty point.
      const dot = (x, y, color, r) => {
        context.fillStyle = color;
        context.beginPath();
        context.arc(xOf(x), yOf(y), r, 0, 2 * Math.PI);
        context.fill();
      };
      dot(SHIPPED.a, SHIPPED.b, palette.paper, 4);
      dot(sol.x, sol.y, palette.gold, 5);
      if (pen.active) dot(pen.x, pen.y, palette.violet, 4);

      context.font = `12px ${fontFamily}`;
      context.fillStyle = palette.steel;
      context.fillText('target (2, 1)', xOf(SHIPPED.a) + 8, yOf(SHIPPED.b) - 8);
      context.fillText(
        `optimum (${sol.x.toFixed(2)}, ${sol.y.toFixed(2)})`,
        xOf(sol.x) + 8, yOf(sol.y) + 16,
      );
      if (pen.active) {
        context.fillText(
          `penalty rho=${RHO} violates by ${pen.violation.toFixed(3)}`,
          xOf(pen.x) + 8, yOf(pen.y) - 8,
        );
      }
      const lines = sol.active
        ? [
          `Exact KKT: f* = ${sol.f.toFixed(3)}, lambda = ${sol.lambda.toFixed(3)} is the shadow price, df*/dc = ${sol.shadowPrice.toFixed(3)}.`,
          `Quadratic penalty at rho = ${RHO} sits violet-side of the line, violation ${pen.violation.toFixed(3)}; augmented Lagrangian with the right price is exact.`,
        ]
        : [
          'Complementary slackness through the slack factor: lambda = 0, the budget costs nothing.',
          'Drag c below 3 to make the constraint bind and watch lambda switch on.',
        ];
      lines.forEach((line, i) => {
        context.fillText(line, left, height - 38 + i * 17);
      });
    },
    readouts: () => {
      const { sol, pen } = state;
      return [
        {
          label: 'KKT optimum and price',
          value: sol.active
            ? `Optimum (${sol.x.toFixed(3)}, ${sol.y.toFixed(3)}), f* = ${sol.f.toFixed(3)}, lambda = ${sol.lambda.toFixed(3)}; relaxing the budget buys objective at rate lambda`
            : 'Constraint slack: optimum is the target (2, 1), f* = 0, lambda = 0 by complementary slackness',
        },
        {
          label: 'Tangency, not projection',
          value: `Gradient at the optimum is parallel to the constraint normal (1, 1); with k = ${params.k} the split gives up more of the cheap coordinate`,
        },
        {
          label: 'Penalty bias',
          value: pen.active
            ? `Quadratic penalty rho = ${RHO} violates the budget by ${pen.violation.toFixed(4)} (mu = ${pen.mu.toFixed(3)} vs lambda* = ${pen.lambdaStar.toFixed(3)}); finite rho always cheats`
            : 'Budget slack, so penalty and constraint agree at the target',
        },
      ];
    },
    dispose() {
      gl.deleteProgram(field.program);
      gl.deleteVertexArray(emptyArray);
    },
  };
}
