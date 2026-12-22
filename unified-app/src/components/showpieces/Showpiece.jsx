import React from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import config from '../../config/showpieces.yaml';
import { useSimulation } from './useSimulation.js';
import './showpiece.css';

const PLAYBACK = {
  playing: { Icon: Pause, label: 'Pause' },
  paused: { Icon: Play, label: 'Play' },
  ended: { Icon: RotateCcw, label: 'Run again' },
};

const defaultParams = (controls) => Object.fromEntries(
  controls.filter(({ type }) => type !== 'action').map(({ id, value }) => [id, value]),
);

function Control({ control, value, onChange, onAct }) {
  if (control.type === 'action') {
    return <button type="button" className="ua-showpiece-button" onClick={() => onAct(control.id)}>{control.label}</button>;
  }
  if (control.type === 'choice') {
    return (
      <div className="ua-showpiece-choice" role="group" aria-label={control.label}>
        <span>{control.label}</span>
        <div>
          {control.options.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={option.id === value}
              onClick={() => onChange(control.id, option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (control.type === 'text') {
    return (
      <label className="ua-showpiece-field">
        <span>{control.label}</span>
        <input
          type="text"
          value={value}
          maxLength={control.maxLength}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck="false"
          onChange={(event) => onChange(control.id, event.target.value)}
        />
      </label>
    );
  }
  return (
    <label className="ua-showpiece-field">
      <span>{control.label} <output>{Number(value).toFixed(control.digits)}</output></span>
      <input
        type="range"
        min={control.min}
        max={control.max}
        step={control.step}
        value={value}
        onChange={(event) => onChange(control.id, Number(event.target.value))}
      />
    </label>
  );
}

function ShowpieceStage({ lessonId, refs }) {
  const { title, caption, controls, timeline } = config[lessonId];
  const [params, setParams] = React.useState(() => defaultParams(controls));
  const change = React.useCallback((id, value) => setParams((current) => ({ ...current, [id]: value })), []);
  const { status, readouts, progress, engine } = useSimulation(lessonId, params, refs, change);
  const playback = PLAYBACK[status];

  return (
    <figcaption>
      <div className="ua-showpiece-copy">
        <h2>{title}</h2>
        <p>{status === 'unsupported' ? 'This simulation needs WebGL 2, which this browser does not provide.' : caption}</p>
      </div>
      <dl className="ua-showpiece-readouts">
        {readouts.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <div className="ua-showpiece-controls">
        {playback && (
          <button
            type="button"
            className="ua-showpiece-button is-primary"
            onClick={() => engine.current.toggle(status)}
          >
            <playback.Icon size={17} aria-hidden="true" />
            {playback.label}
          </button>
        )}
        {timeline && (
          <label className="ua-showpiece-field is-timeline">
            <span>Timeline</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.002"
              value={progress}
              disabled={!playback}
              onChange={(event) => engine.current.seek(Number(event.target.value))}
            />
          </label>
        )}
        {controls.map((control) => (
          <Control
            key={control.id}
            control={control}
            value={params[control.id]}
            onChange={change}
            onAct={(id) => engine.current.act(id)}
          />
        ))}
      </div>
    </figcaption>
  );
}

export default function Showpiece({ lessonId }) {
  const [refs, setRefs] = React.useState(null);
  const plateRef = React.useRef(null);
  const sceneRef = React.useRef(null);
  const overlayRef = React.useRef(null);

  React.useEffect(() => {
    setRefs({ plate: plateRef.current, scene: sceneRef.current, overlay: overlayRef.current });
  }, []);

  return (
    <figure className="ua-showpiece" data-showpiece={lessonId}>
      <div ref={plateRef} className="ua-showpiece-plate" role="img" aria-label={config[lessonId].caption}>
        <canvas ref={sceneRef} />
        <canvas ref={overlayRef} />
      </div>
      {refs && <ShowpieceStage lessonId={lessonId} refs={refs} />}
    </figure>
  );
}
