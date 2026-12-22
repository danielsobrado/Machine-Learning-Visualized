import React from 'react';
import config from '../../config/showpieces.yaml';
import { SHOWPIECE_SIMS } from './registry.js';

const { runtime, palette } = config;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function sizeCanvas(canvas, { width, height, pixelRatio }) {
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
}

function localPoint(event, element) {
  const box = element.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
}

/*
 * A simulation exposes resize(size), setParams(params), update(seconds) -> still running,
 * draw(), finish(), restart(), readouts() and dispose(). Optional: act(id), pointer(kind, point),
 * progress() and seek(fraction). emit(id, value) lets it change one of its own controls.
 */
export function useSimulation(lessonId, params, refs, onParam) {
  const engineRef = React.useRef(null);
  const paramsRef = React.useRef(params);
  const [status, setStatus] = React.useState('loading');
  const [readouts, setReadouts] = React.useState([]);
  const [progress, setProgress] = React.useState(0);
  paramsRef.current = params;

  React.useEffect(() => {
    const { plate, scene, overlay } = refs;
    let simulation = null;
    let frame = 0;
    let previous = 0;
    let lastReadout = 0;
    let visible = false;
    let playing = !window.matchMedia(REDUCED_MOTION).matches;
    let disposed = false;

    const publish = () => {
      setReadouts(simulation.readouts());
      setProgress(simulation.progress?.() ?? 0);
    };

    const tick = (now) => {
      frame = 0;
      const seconds = Math.min(runtime.maxFrameSeconds, previous ? (now - previous) / 1000 : 0);
      previous = now;
      const running = simulation.update(seconds);
      simulation.draw();
      if (now - lastReadout > runtime.readoutIntervalMs || !running) {
        lastReadout = now;
        publish();
      }
      if (!running) {
        playing = false;
        setStatus('ended');
        return;
      }
      schedule();
    };

    function schedule() {
      if (frame || !playing || !visible || !simulation) return;
      frame = requestAnimationFrame(tick);
    }

    const halt = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      previous = 0;
    };

    const play = () => {
      playing = true;
      setStatus('playing');
      schedule();
    };

    const pause = () => {
      playing = false;
      halt();
      setStatus('paused');
    };

    const repaint = () => {
      simulation.draw();
      publish();
    };

    engineRef.current = {
      toggle(current) {
        if (current === 'playing') {
          pause();
          return;
        }
        if (current === 'ended' || simulation.progress?.() >= 1) simulation.restart();
        play();
      },
      setParams(next) {
        if (!simulation) return;
        simulation.setParams(next);
        repaint();
        play();
      },
      act(id) {
        simulation?.act?.(id);
        play();
      },
      seek(fraction) {
        pause();
        simulation.seek(fraction);
        repaint();
      },
    };

    const resizeObserver = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height || !simulation) return;
      const size = {
        width,
        height,
        pixelRatio: Math.min(window.devicePixelRatio || 1, runtime.maxPixelRatio),
      };
      sizeCanvas(scene, size);
      sizeCanvas(overlay, size);
      simulation.resize(size);
      simulation.draw();
    });

    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) schedule();
      else halt();
    });

    const forward = (kind) => (event) => {
      if (!simulation?.pointer) return;
      if (kind === 'down') plate.setPointerCapture(event.pointerId);
      if (simulation.pointer(kind, localPoint(event, plate))) {
        repaint();
        if (kind === 'up') play();
      }
    };
    const listeners = {
      pointerdown: forward('down'),
      pointermove: forward('move'),
      pointerup: forward('up'),
      pointercancel: forward('cancel'),
    };

    SHOWPIECE_SIMS[lessonId]()
      .then(async ({ createSimulation }) => {
        await document.fonts?.ready;
        if (disposed) return;
        const gl = scene.getContext('webgl2', { antialias: true, alpha: false, premultipliedAlpha: false });
        if (!gl) {
          setStatus('unsupported');
          return;
        }
        simulation = createSimulation({
          gl,
          context: overlay.getContext('2d'),
          fontFamily: getComputedStyle(plate).fontFamily,
          config: config[lessonId].sim,
          palette,
          params: paramsRef.current,
          emit: onParam,
        });
        if (!playing) simulation.finish();
        resizeObserver.observe(plate);
        visibility.observe(plate);
        Object.entries(listeners).forEach(([name, listener]) => plate.addEventListener(name, listener));
        publish();
        setStatus(playing ? 'playing' : 'ended');
      })
      .catch((error) => {
        console.error(`Showpiece ${lessonId} failed`, error);
        if (!disposed) setStatus('unsupported');
      });

    return () => {
      disposed = true;
      halt();
      resizeObserver.disconnect();
      visibility.disconnect();
      Object.entries(listeners).forEach(([name, listener]) => plate.removeEventListener(name, listener));
      simulation?.dispose();
    };
  }, [lessonId, refs, onParam]);

  const firstRun = React.useRef(true);
  React.useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    engineRef.current?.setParams(params);
  }, [params]);

  return { status, readouts, progress, engine: engineRef };
}
