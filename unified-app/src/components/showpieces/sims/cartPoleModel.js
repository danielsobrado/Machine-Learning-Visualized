import { scoreFunctionGradient } from '../../../animations/policy-gradients/policyGradientModel.js';
import { createRandom } from '../../terrain/terrainModel.js';

// Standard cart-pole constants (Barto, Sutton and Anderson, 1983).
const PHYSICS = { gravity: 9.8, cart: 1, pole: 0.1, half: 0.5, push: 10, tick: 0.02 };
export const LIMITS = { position: 2.4, angle: (12 * Math.PI) / 180 };
const FEATURE_SCALE = [1 / 2.4, 1 / 2, 1 / 0.21, 1 / 2];

export function stepCartPole([x, speed, angle, spin], right) {
  const { gravity, cart, pole, half, push, tick } = PHYSICS;
  const total = cart + pole;
  const force = right ? push : -push;
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const shared = (force + pole * half * spin ** 2 * sin) / total;
  const spinUp = (gravity * sin - cos * shared) / (half * (4 / 3 - (pole * cos ** 2) / total));
  const speedUp = shared - (pole * half * spinUp * cos) / total;
  return [x + tick * speed, speed + tick * speedUp, angle + tick * spin, spin + tick * spinUp];
}

const features = (state) => [...state.map((value, index) => value * FEATURE_SCALE[index]), 1];

export function createSwarm({ carts, maxSteps, rate, discount, seed }) {
  const random = createRandom(seed);
  let weights = new Array(5).fill(0);
  let update = 0;
  let lanes;
  const history = [];
  const fresh = () => Array.from({ length: 4 }, () => (random() - 0.5) * 0.1);
  const begin = () => {
    lanes = Array.from({ length: carts }, () => ({ state: fresh(), alive: true, log: [], steps: 0 }));
  };
  begin();

  // REINFORCE with rewards-to-go and a per-moment average as the baseline.
  const learn = () => {
    const longest = Math.max(...lanes.map(({ steps }) => steps));
    const returns = lanes.map(({ steps }) => {
      const list = new Array(steps).fill(0);
      for (let i = steps - 1, sum = 0; i >= 0; i -= 1) {
        sum = 1 + discount * sum;
        list[i] = sum;
      }
      return list;
    });
    const baseline = Array.from({ length: longest }, (_, i) => (
      returns.reduce((sum, list) => sum + (list[i] ?? 0), 0) / carts
    ));
    const advantages = returns.map((list) => list.map((value, i) => value - baseline[i]));
    const flat = advantages.flat();
    const spread = Math.sqrt(flat.reduce((sum, value) => sum + value * value, 0) / flat.length) || 1;
    const gradient = weights.map(() => 0);
    lanes.forEach(({ log }, lane) => log.forEach(({ inputs, action, chance }, i) => {
      const push = scoreFunctionGradient([1 - chance, chance], action)[1] * (advantages[lane][i] / spread);
      inputs.forEach((value, k) => { gradient[k] += (push * value) / flat.length; });
    }));
    weights = weights.map((value, k) => value + rate * gradient[k]);
    history.push(lanes.reduce((sum, { steps }) => sum + steps, 0) / carts);
    update += 1;
    begin();
  };

  return {
    lanes: () => lanes,
    updates: () => update,
    history: () => history,
    clockStep: () => Math.max(...lanes.map(({ steps }) => steps)),
    advance() {
      lanes.forEach((lane) => {
        if (!lane.alive) return;
        const inputs = features(lane.state);
        const chance = 1 / (1 + Math.exp(-inputs.reduce((sum, value, k) => sum + value * weights[k], 0)));
        const action = random() < chance ? 1 : 0;
        lane.log.push({ inputs, action, chance });
        lane.state = stepCartPole(lane.state, action === 1);
        lane.steps += 1;
        lane.alive = Math.abs(lane.state[0]) < LIMITS.position && Math.abs(lane.state[2]) < LIMITS.angle && lane.steps < maxSteps;
      });
      if (lanes.every(({ alive }) => !alive)) learn();
    },
  };
}
