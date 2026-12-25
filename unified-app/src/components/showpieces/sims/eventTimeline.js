import { planEventTimeline } from '../../../animations/data-engineering-for-ml-track/dataEngineeringModel.js';
import { createOrbit } from './camera.js';
import { createGlowField } from './glowField.js';
import { createRibbonField } from './ribbonField.js';
import { beginOverlay, beginScene, drawLabel, rgbPalette } from './scene.js';

/*
 * Event lanes around one prediction time (the gold vertical line).
 * Each point sits at its event time; its ribbon runs to its arrival
 * time, so a ribbon crossing the gold line is an event that existed
 * but was not knowable. Rose ribbons are exactly those late in-window
 * events a hindsight join would leak. Violet points after the line
 * already reflect the outcome. The join-mode control brightens the
 * events that mode includes; readouts are AUCs over all rows.
 */
export function createSimulation({ gl, context, fontFamily, config, palette, params: initial }) {
  const colours = rgbPalette(palette);
  const orbit = createOrbit(config.camera);
  const ribbons = createRibbonField(gl, 1024);
  const glow = createGlowField(gl, 1024);
  let params = { ...initial };
  const build = () => planEventTimeline({
    seed: config.seed, lateShare: params.lateShare, lanes: config.lanes,
  });
  let plan = build();
  let clock = 0;
  let size = null;
  let finished = false;
  const x = (hours) => (hours - plan.t) * config.scaleX;
  const y = (lane) => (lane - (plan.lanes - 1) / 2) * config.laneGap;
  const included = (event) => {
    if (params.mode === 'future') return event.future;
    if (params.mode === 'hindsight') return event.inWindow;
    return event.inWindow && event.availableAt <= plan.t;
  };

  return {
    resize(next) { size = next; orbit.resize(next); },
    setParams(next) {
      if (next.lateShare !== params.lateShare || next.mode !== params.mode) {
        const rebuild = next.lateShare !== params.lateShare;
        params = { ...next };
        if (rebuild) plan = build();
        clock = 0; finished = false;
      }
    },
    update(seconds) { clock += seconds; return true; },
    finish() { finished = true; },
    restart() { clock = 0; finished = false; },
    pointer: (kind, point) => orbit.pointer(kind, point) === 'drag',
    progress: () => (finished ? 1 : Math.min(1, clock / config.seconds)),
    draw() {
      const view = orbit.aim({
        yawOffset: Math.sin(clock * config.camera.spin) * config.camera.sway,
      });
      const grown = finished ? 1 : Math.min(1, clock / config.seconds);
      ribbons.clear(); glow.clear();
      const top = y(plan.lanes - 1) + 0.35;
      const bottom = y(0) - 0.35;
      // Prediction line and feature-window start.
      ribbons.add({
        from: [0, bottom, 0], to: [0, top, 0],
        colour: colours.gold, alpha: 0.95, width: 3, lift: 0, grown: 1,
      });
      ribbons.add({
        from: [x(plan.t - 24), bottom, 0], to: [x(plan.t - 24), top, 0],
        colour: colours.steel, alpha: 0.5, width: 2, lift: 0, grown: 1,
      });
      plan.events.forEach((event, i) => {
        const on = included(event);
        const colour = event.leaked ? colours.rose
          : event.future ? colours.violet
            : event.inWindow ? colours.mint : colours.steel;
        const alpha = on ? 0.95 : 0.18;
        const arrival = Math.min(event.availableAt, plan.t + 30);
        ribbons.add({
          from: [x(event.eventTime), y(event.entity), 0],
          to: [x(arrival), y(event.entity), 0],
          colour, alpha: alpha * 0.8, width: event.leaked && on ? 4 : 2,
          lift: 0.05,
          grown: Math.max(0, Math.min(1, grown * 1.4 - i * 0.002)),
        });
        glow.add(
          [x(event.eventTime), y(event.entity), 0],
          colour, event.duplicate ? 7 : 11, alpha,
        );
      });
      for (let lane = 0; lane < plan.lanes; lane += 1) {
        glow.add([0, y(lane), 0], colours.gold, 15, 0.9);
      }
      beginScene(gl, colours.night);
      ribbons.draw(view, { time: clock, pixelRatio: size?.pixelRatio ?? 1 });
      glow.draw(view, { pixelRatio: size?.pixelRatio ?? 1 });
      if (size) {
        beginOverlay(context, size);
        const label = (point, text, colour) => {
          const [px, py] = orbit.project(point);
          drawLabel(context, text, Math.min(size.width - 170, Math.max(170, px)),
            Math.min(size.height - 14, Math.max(14, py)), {
              font: `600 13px ${fontFamily}`, night: palette.night, colour,
            });
        };
        label([0, top + 0.25, 0], 'prediction time', palette.gold);
        label([x(plan.t - 24), bottom - 0.3, 0], 'feature window opens (t-24h)', palette.steel);
        label([x(plan.t + 14), bottom - 0.3, 0], 'violet: already reflects the outcome', palette.violet);
      }
    },
    readouts() {
      return [
        { label: 'AUC, point-in-time join', value: plan.pitAuc.toFixed(3) },
        { label: 'AUC, hindsight join', value: plan.hindsightAuc.toFixed(3) },
        { label: 'Rows changed by hindsight', value: `${(plan.changedShare * 100).toFixed(0)}%` },
      ];
    },
    dispose() { ribbons.dispose(); glow.dispose(); },
  };
}
