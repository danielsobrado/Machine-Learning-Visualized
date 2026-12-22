import { normalisedLoss } from './terrainModel.js';

const INK = '#0a2a4a';
const PAPER = '#ffffff';
const CASING_WIDTH = 5;
const TRACE_WIDTH = 2.4;

export function toScreen([x, y], { width, height }) {
  return [((x * height) / 2) + width / 2, height / 2 - (y * height) / 2];
}

export function toDomain(screenX, screenY, { width, height }) {
  return [(2 * screenX - width) / height, (height - 2 * screenY) / height];
}

function drawFrame(context, size, { frame, frameDivisions }) {
  const { width, height } = size;
  const unit = (frameDivisions * height) / 2;
  context.fillStyle = PAPER;
  context.fillRect(0, 0, width, frame);
  context.fillRect(0, height - frame, width, frame);
  context.fillRect(0, 0, frame, height);
  context.fillRect(width - frame, 0, frame, height);

  context.fillStyle = INK;
  const inset = 2.5;
  const bar = frame - inset * 2;
  const checker = (length, draw) => {
    const first = Math.ceil(-(length / 2) / unit) - 1;
    for (let index = first; index * unit < length / 2; index += 1) {
      if (index % 2 !== 0) continue;
      const from = Math.max(inset, length / 2 + index * unit);
      const to = Math.min(length - inset, length / 2 + (index + 1) * unit);
      if (to > from) draw(from, to - from);
    }
  };
  checker(width, (from, span) => {
    context.fillRect(from, inset, span, bar);
    context.fillRect(from, height - frame + inset, span, bar);
  });
  checker(height, (from, span) => {
    context.fillRect(inset, from, bar, span);
    context.fillRect(width - frame + inset, from, bar, span);
  });
  context.strokeStyle = INK;
  context.lineWidth = 1;
  context.strokeRect(0.5, 0.5, width - 1, height - 1);
  context.strokeRect(frame - 0.5, frame - 0.5, width - frame * 2 + 1, height - frame * 2 + 1);
}

function drawSoundings(context, size, surface, range, chart, fontFamily) {
  const { width, height } = size;
  const { soundingSpacing: spacing, soundingJitter: jitter, frame, lossScale } = chart;
  context.font = `500 11px ${fontFamily}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (let row = 0, y = spacing / 2; y < height - frame * 2; row += 1, y += spacing) {
    for (let column = 0, x = spacing / 2; x < width - frame * 2; column += 1, x += spacing) {
      const offsetX = Math.sin(row * 12.9 + column * 78.2) * jitter * spacing;
      const offsetY = Math.sin(row * 39.3 + column * 11.1) * jitter * spacing;
      const screenX = Math.min(width - 24, Math.max(24, x + offsetX));
      const screenY = Math.min(height - 24, Math.max(24, y + offsetY));
      const loss = normalisedLoss(surface, range, ...toDomain(screenX, screenY, size));
      context.fillStyle = loss < 0.42 ? 'rgb(255 255 255 / 0.82)' : 'rgb(10 42 74 / 0.66)';
      context.fillText((loss * lossScale).toFixed(1), screenX, screenY);
    }
  }
}

function drawTrace(context, size, trace, progress) {
  const last = progress * (trace.path.length - 1);
  const whole = Math.floor(last);
  const points = trace.path.slice(0, whole + 1).map((point) => toScreen(point, size));
  if (whole < trace.path.length - 1) {
    const [x1, y1] = points[points.length - 1];
    const [x2, y2] = toScreen(trace.path[whole + 1], size);
    points.push([x1 + (x2 - x1) * (last - whole), y1 + (y2 - y1) * (last - whole)]);
  }

  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.beginPath();
  points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.strokeStyle = PAPER;
  context.lineWidth = CASING_WIDTH;
  context.stroke();
  context.strokeStyle = trace.color;
  context.lineWidth = TRACE_WIDTH;
  context.stroke();

  const [x, y] = points[points.length - 1];
  context.beginPath();
  context.arc(x, y, 5.5, 0, Math.PI * 2);
  context.fillStyle = trace.color;
  context.fill();
  context.strokeStyle = PAPER;
  context.lineWidth = 2;
  context.stroke();
}

function drawStart(context, size, start) {
  const [x, y] = toScreen(start, size);
  context.lineWidth = 1.5;
  context.strokeStyle = INK;
  context.fillStyle = PAPER;
  context.beginPath();
  context.arc(x, y, 7, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.beginPath();
  context.arc(x, y, 1.8, 0, Math.PI * 2);
  context.fillStyle = INK;
  context.fill();
}

export function drawOverlay(canvas, { size, pixelRatio, surface, range, chart, traces, progress, start }) {
  const context = canvas.getContext('2d');
  const pixelWidth = Math.round(size.width * pixelRatio);
  const pixelHeight = Math.round(size.height * pixelRatio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, size.width, size.height);
  drawSoundings(context, size, surface, range, chart, getComputedStyle(canvas).fontFamily);
  traces.forEach((trace) => drawTrace(context, size, trace, progress));
  drawStart(context, size, start);
  drawFrame(context, size, chart);
}
