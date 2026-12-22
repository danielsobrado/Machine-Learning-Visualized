import { drawLabel } from './scene.js';

// Places items of known width into centred rows no wider than maxWidth. Returns the centre of every item.
export function flowRows(widths, { maxWidth, gap, rowGap }) {
  const rows = [];
  widths.forEach((width, index) => {
    const row = rows.at(-1);
    if (!row || row.width + gap + width > maxWidth) rows.push({ width, items: [index] });
    else {
      row.width += gap + width;
      row.items.push(index);
    }
  });
  const spots = [];
  rows.forEach(({ width, items }, row) => {
    let cursor = -width / 2;
    items.forEach((index) => {
      spots[index] = { x: cursor + widths[index] / 2, y: -row * rowGap };
      cursor += widths[index] + gap;
    });
  });
  return { spots, rows: rows.length };
}

// World width that fills the view of an upright scene at this aspect ratio.
export const wallWidth = ({ width, height }, { view, widest }) => Math.min(widest, (view * width) / height);

// Steps the camera back when a wall of tiles is taller than the view.
export const wallZoom = (tall, { tallest }) => Math.min(1, tallest / tall);

export function addTile(boxes, { x, y, width, height, depth, colour, glow = 0.2 }) {
  boxes.add([x, y - height / 2, depth / 2], [width, height, depth], colour, glow);
}

export function writeOnTile(context, orbit, { text, x, y, height, depth, share = 0.62, weight = 680, colour, night, alpha = 1, fontFamily }) {
  const [sx, sy] = orbit.project([x, y, depth]);
  const [, below] = orbit.project([x, y - height, depth]);
  drawLabel(context, text, sx, sy, { font: `${weight} ${Math.abs(below - sy) * share}px ${fontFamily}`, night, colour, alpha });
}
