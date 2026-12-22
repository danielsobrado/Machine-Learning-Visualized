const subtract = (a, b) => a.map((value, axis) => value - b[axis]);
const dot = (a, b) => a.reduce((sum, value, axis) => sum + value * b[axis], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalise = (a) => a.map((value) => value / Math.hypot(...a));

function multiply(a, b) {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      for (let k = 0; k < 4; k += 1) out[column * 4 + row] += a[k * 4 + row] * b[column * 4 + k];
    }
  }
  return out;
}

export function orbitMatrix({ yaw, pitch, distance, target, fieldOfView, aspect, near = 0.1, far = 20 }) {
  const eye = [
    target[0] + distance * Math.cos(pitch) * Math.sin(yaw),
    target[1] + distance * Math.sin(pitch),
    target[2] + distance * Math.cos(pitch) * Math.cos(yaw),
  ];
  const back = normalise(subtract(eye, target));
  const right = normalise(cross([0, 1, 0], back));
  const up = cross(back, right);
  const view = [
    right[0], up[0], back[0], 0,
    right[1], up[1], back[1], 0,
    right[2], up[2], back[2], 0,
    -dot(right, eye), -dot(up, eye), -dot(back, eye), 1,
  ];
  const f = 1 / Math.tan(fieldOfView / 2);
  const projection = [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) / (near - far), -1,
    0, 0, (2 * far * near) / (near - far), 0,
  ];
  return { matrix: multiply(projection, view), eye, right, up, back, focal: f };
}

const DRAG_YAW = 0.006;
const DRAG_PITCH = 0.005;
const TAP_DISTANCE = 7;

/*
 * Orbit camera shared by the 3D showpieces. aim() must run once per frame before project() or pick().
 * pointer() reports 'drag' while turning and 'tap' for a press that did not move.
 */
export function createOrbit(settings) {
  let { yaw, pitch } = settings;
  let size = { width: 1, height: 1 };
  let view = null;
  let grabbed = null;
  let travelled = 0;

  const aspect = () => size.width / size.height;

  return {
    resize(next) { size = next; },
    face(nextYaw, nextPitch, amount) {
      yaw += (nextYaw - yaw) * amount;
      pitch += (nextPitch - pitch) * amount;
    },
    aim({ yawOffset = 0, zoom = 1 } = {}) {
      view = orbitMatrix({
        yaw: yaw + yawOffset,
        pitch,
        target: settings.target,
        fieldOfView: settings.fieldOfView,
        aspect: aspect(),
        distance: (settings.distance * Math.max(1, settings.fitAspect / aspect())) / zoom,
      });
      return view;
    },
    project([x, y, z]) {
      const m = view.matrix;
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return [
        ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * 0.5 * size.width,
        (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5 * size.height,
        w,
      ];
    },
    pick({ x, y }, planeY) {
      const across = ((x / size.width) * 2 - 1) * (aspect() / view.focal);
      const upward = (1 - (y / size.height) * 2) / view.focal;
      const ray = view.back.map((value, axis) => view.right[axis] * across + view.up[axis] * upward - value);
      const reach = (planeY - view.eye[1]) / ray[1];
      return reach > 0 ? [view.eye[0] + ray[0] * reach, view.eye[2] + ray[2] * reach] : null;
    },
    pointer(kind, point) {
      if (kind === 'down') {
        grabbed = point;
        travelled = 0;
        return null;
      }
      if (kind === 'up' || kind === 'cancel') {
        const tapped = grabbed && kind === 'up' && travelled < TAP_DISTANCE;
        grabbed = null;
        return tapped ? 'tap' : null;
      }
      if (!grabbed) return null;
      const [dx, dy] = [point.x - grabbed.x, point.y - grabbed.y];
      travelled += Math.abs(dx) + Math.abs(dy);
      yaw -= dx * DRAG_YAW;
      pitch = Math.min(settings.maxPitch, Math.max(settings.minPitch, pitch + dy * DRAG_PITCH));
      grabbed = point;
      return 'drag';
    },
  };
}
