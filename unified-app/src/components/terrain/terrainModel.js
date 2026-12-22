const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function createSurface({ bowl, wells, ripples }) {
  const rawHeight = (x, y) => {
    let value = bowl * (x * x + y * y);
    wells.forEach(([cx, cy, depth, sharpness]) => {
      value -= depth * Math.exp(-sharpness * ((x - cx) ** 2 + (y - cy) ** 2));
    });
    ripples.forEach(([fx, fy, phase, amplitude]) => {
      value += amplitude * Math.sin(fx * x + fy * y + phase);
    });
    return value;
  };

  const gradient = (x, y) => {
    let dx = 2 * bowl * x;
    let dy = 2 * bowl * y;
    wells.forEach(([cx, cy, depth, sharpness]) => {
      const pull = 2 * sharpness * depth
        * Math.exp(-sharpness * ((x - cx) ** 2 + (y - cy) ** 2));
      dx += pull * (x - cx);
      dy += pull * (y - cy);
    });
    ripples.forEach(([fx, fy, phase, amplitude]) => {
      const slope = amplitude * Math.cos(fx * x + fy * y + phase);
      dx += slope * fx;
      dy += slope * fy;
    });
    return [dx, dy];
  };

  return { bowl, wells, ripples, rawHeight, gradient };
}

export function measureRange(surface, aspect, samples) {
  let low = Infinity;
  let high = -Infinity;
  for (let row = 0; row <= samples; row += 1) {
    for (let column = 0; column <= samples; column += 1) {
      const x = ((column / samples) * 2 - 1) * aspect;
      const y = (row / samples) * 2 - 1;
      const value = surface.rawHeight(x, y);
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
  }
  return { low, high };
}

export function normalisedLoss(surface, range, x, y) {
  return clamp((surface.rawHeight(x, y) - range.low) / (range.high - range.low), 0, 1);
}

const UPDATE_RULES = {
  momentum({ rate, beta }) {
    const velocity = [0, 0];
    return (gradient) => gradient.map((slope, axis) => {
      velocity[axis] = beta * velocity[axis] + slope;
      return -rate * velocity[axis];
    });
  },
  adam({ rate, beta, beta2, epsilon }) {
    const mean = [0, 0];
    const variance = [0, 0];
    let step = 0;
    return (gradient) => {
      step += 1;
      return gradient.map((slope, axis) => {
        mean[axis] = beta * mean[axis] + (1 - beta) * slope;
        variance[axis] = beta2 * variance[axis] + (1 - beta2) * slope * slope;
        const correctedMean = mean[axis] / (1 - beta ** step);
        const correctedVariance = variance[axis] / (1 - beta2 ** step);
        return (-rate * correctedMean) / (Math.sqrt(correctedVariance) + epsilon);
      });
    };
  },
};

export function descend(surface, start, optimizer, steps, aspect) {
  const update = UPDATE_RULES[optimizer.kind](optimizer);
  const path = [[...start]];
  for (let step = 0; step < steps; step += 1) {
    const [x, y] = path[path.length - 1];
    const [dx, dy] = update(surface.gradient(x, y));
    path.push([clamp(x + dx, -aspect, aspect), clamp(y + dy, -1, 1)]);
  }
  return path;
}

export function hashSeed(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

export function createRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSeededSurface(seedText, seeded, ripples) {
  const random = createRandom(hashSeed(seedText));
  const between = ([low, high]) => low + random() * (high - low);
  const wells = Array.from({ length: seeded.wellCount }, () => {
    const sign = random() < seeded.hillChance ? -1 : 1;
    return [
      (random() * 2 - 1) * seeded.spreadX,
      (random() * 2 - 1) * seeded.spreadY,
      sign * between(seeded.depth),
      between(seeded.inverseRadius),
    ];
  });
  return createSurface({
    bowl: seeded.bowl,
    wells,
    ripples: ripples.map(([fx, fy, , amplitude]) => [fx, fy, random() * Math.PI * 2, amplitude]),
  });
}
