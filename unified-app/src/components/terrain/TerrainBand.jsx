import React from 'react';
import config from '../../config/terrain.yaml';
import { createTerrainRenderer } from './createTerrainRenderer.js';
import { createSeededSurface, measureRange } from './terrainModel.js';
import './terrain.css';

const { render, seeded } = config;

export default function TerrainBand({ seed }) {
  const canvasRef = React.useRef(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    const surface = createSeededSurface(seed, seeded, config.surface.ripples);
    const renderer = createTerrainRenderer(canvas, surface, render);
    if (!renderer) return undefined;

    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      renderer.draw({
        width,
        height,
        pixelRatio: Math.min(window.devicePixelRatio || 1, render.maxPixelRatio),
        range: measureRange(surface, width / height, render.normaliseSamples),
        light: render.light,
        reveal: 1,
      });
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      renderer.dispose();
    };
  }, [seed]);

  return <div className="ua-terrain-band" aria-hidden="true"><canvas ref={canvasRef} /></div>;
}
