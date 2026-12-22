import React from 'react';
import config from '../../config/terrain.yaml';
import { drawOverlay, toDomain } from './chartOverlay.js';
import { createTerrainRenderer } from './createTerrainRenderer.js';
import { createSurface, descend, measureRange, normalisedLoss } from './terrainModel.js';
import './terrain.css';

const { render, descent, chart } = config;
const surface = createSurface(config.surface);
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const easeOut = (t) => 1 - (1 - t) ** 3;

export default function LossChart() {
  const plateRef = React.useRef(null);
  const terrainRef = React.useRef(null);
  const overlayRef = React.useRef(null);
  const dropRef = React.useRef(() => {});
  const [customStart, setCustomStart] = React.useState(false);
  const [losses, setLosses] = React.useState(() => descent.optimizers.map(() => null));

  React.useEffect(() => {
    const plate = plateRef.current;
    const renderer = createTerrainRenderer(terrainRef.current, surface, render);
    const animated = !window.matchMedia(REDUCED_MOTION).matches;
    let size = { width: 0, height: 0 };
    let range = null;
    let start = descent.start;
    let traces = [];
    let light = render.light;
    let reveal = animated ? 0 : 1;
    let progress = animated ? 0 : 1;
    let mountedAt = null;
    let launchedAt = null;
    let frame = 0;

    const drawTerrain = () => {
      const pixelRatio = Math.min(window.devicePixelRatio || 1, render.maxPixelRatio);
      renderer?.draw({ ...size, pixelRatio, range, light, reveal });
    };

    const drawTraces = () => {
      const pixelRatio = Math.min(window.devicePixelRatio || 1, render.maxPixelRatio);
      drawOverlay(overlayRef.current, { size, pixelRatio, surface, range, chart, traces, progress, start });
      setLosses(traces.map(({ path }) => {
        const point = path[Math.round(progress * (path.length - 1))];
        return (normalisedLoss(surface, range, ...point) * chart.lossScale).toFixed(2);
      }));
    };

    const tick = (now) => {
      frame = 0;
      mountedAt ??= now;
      if (reveal < 1) {
        reveal = Math.min(1, (now - mountedAt) / render.revealMs);
        drawTerrain();
      }
      launchedAt ??= now;
      if (progress < 1) {
        progress = easeOut(Math.min(1, (now - launchedAt) / descent.durationMs));
        drawTraces();
      }
      if (reveal < 1 || progress < 1) frame = requestAnimationFrame(tick);
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };

    const plot = () => {
      const aspect = size.width / size.height;
      const origin = [Math.max(-aspect * 0.86, Math.min(aspect * 0.86, start[0])), start[1]];
      start = origin;
      traces = descent.optimizers.map((optimizer) => ({
        color: optimizer.color,
        path: descend(surface, origin, optimizer, descent.steps, aspect),
      }));
    };

    dropRef.current = (point) => {
      start = point;
      plot();
      progress = animated ? 0 : 1;
      launchedAt = null;
      drawTraces();
      schedule();
    };

    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      size = { width, height };
      range = measureRange(surface, width / height, render.normaliseSamples);
      plot();
      drawTerrain();
      drawTraces();
      schedule();
    });

    const moveLight = (event) => {
      if (event.pointerType !== 'mouse' || !range) return;
      const box = plate.getBoundingClientRect();
      const x = ((event.clientX - box.left) / box.width) * 2 - 1;
      const y = 1 - ((event.clientY - box.top) / box.height) * 2;
      light = [
        render.light[0] + x * render.lightReach,
        Math.max(0.12, render.light[1] + y * render.lightReach),
      ];
      drawTerrain();
    };

    observer.observe(plate);
    plate.addEventListener('pointermove', moveLight);
    document.fonts?.ready.then(() => range && drawTraces());

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      plate.removeEventListener('pointermove', moveLight);
      renderer?.dispose();
    };
  }, []);

  const dropAtPointer = (event) => {
    const box = plateRef.current.getBoundingClientRect();
    if (!event.detail) {
      setCustomStart(false);
      dropRef.current(descent.start);
      return;
    }
    setCustomStart(true);
    dropRef.current(toDomain(event.clientX - box.left, event.clientY - box.top, box));
  };

  return (
    <figure className="ua-loss-chart">
      <button
        ref={plateRef}
        type="button"
        className="ua-loss-chart-plate"
        onClick={dropAtPointer}
        aria-label="Loss surface chart. Activate to run three optimizers downhill again."
      >
        <canvas ref={terrainRef} aria-hidden="true" />
        <canvas ref={overlayRef} aria-hidden="true" />
      </button>
      <figcaption>
        <span className="ua-loss-chart-hint">
          {customStart
            ? 'Tap anywhere to try another starting point.'
            : 'SGD settles in the first dip. Momentum carries through to the deeper one. Tap to start elsewhere.'}
        </span>
        <ul>
          {descent.optimizers.map((optimizer, index) => (
            <li key={optimizer.id} style={{ '--trace': optimizer.color }}>
              <span>{optimizer.label}</span>
              <output>{losses[index]}</output>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
