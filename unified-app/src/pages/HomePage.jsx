import React from 'react';
import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import ConceptSketch from '../components/catalog/ConceptSketch';
import PrerequisiteMap from '../components/catalog/PrerequisiteMap';
import LossChart from '../components/terrain/LossChart';
import layout from '../config/layout.yaml';
import { allAnimations, categories, curriculumTracks } from '../data/animations';
import { ACTIVE_LESSON_COUNT } from '../data/catalogStats';
import { formatLessonCatalogNumber } from '../data/lessonCatalogNumbers';
import { applyLessonMetadataOverrides } from '../data/lessonMetadataOverrides';
import { HUB_LEARNING_PATHS } from '../data/learningPaths';
import { LEARNING_PROGRESS_EVENT, readCompletedLessons } from '../data/learningProgress';

const MAP_WINDOW = 10;

function ProgressRule({ completed, total }) {
  const percent = total ? Math.round((completed / total) * 100) : 0;
  return (
    <div className="ua-progress-rule">
      <span className="ua-progress-rule-line" aria-hidden="true"><i style={{ width: `${percent}%` }} /></span>
      <span>{completed} of {total} complete</span>
    </div>
  );
}

function TrackRoute({ lessons, completedLessons, nextId }) {
  return (
    <ol className="ua-track-route" aria-hidden="true">
      {lessons.map((lesson) => (
        <li
          key={lesson.id}
          title={lesson.name}
          className={[
            completedLessons.has(lesson.id) ? 'is-done' : '',
            lesson.id === nextId ? 'is-next' : '',
          ].filter(Boolean).join(' ')}
        />
      ))}
    </ol>
  );
}

function CatalogSection({ category, categoryIndex, animationById, initiallyOpen }) {
  const [open, setOpen] = React.useState(initiallyOpen);
  return (
    <details className="ua-toc-section" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="ua-toc-head">
        <h3>{category.name}</h3>
        <span>{category.items.length} lessons</span>
        <ChevronDown size={18} aria-hidden="true" />
      </summary>
      {open && (
        <div className="ua-toc-list">
          {category.items.map((item, itemIndex) => {
            const lesson = animationById.get(item.id);
            return (
              <Link className="ua-toc-item" key={item.id} to={`/animation/${item.id}`}>
                <ConceptSketch animation={lesson} label={lesson.name} />
                <span className="ua-toc-title">{lesson.name}</span>
                <span className="ua-toc-num">{formatLessonCatalogNumber(categoryIndex, itemIndex)}</span>
                <span className="ua-toc-desc">{lesson.description}</span>
              </Link>
            );
          })}
        </div>
      )}
    </details>
  );
}

export default function HomePage() {
  const startsCollapsed = window.matchMedia(`(max-width: ${layout.compactMaxWidth}px)`).matches;
  const [activePathId, setActivePathId] = React.useState(HUB_LEARNING_PATHS[0].id);
  const [showPrerequisites, setShowPrerequisites] = React.useState(true);
  const [showCompleted, setShowCompleted] = React.useState(true);
  const [showEntireMap, setShowEntireMap] = React.useState(false);
  const [completedLessons, setCompletedLessons] = React.useState(() => readCompletedLessons());
  const animationById = React.useMemo(() => new Map(
    allAnimations.map((item) => {
      const resolved = applyLessonMetadataOverrides(item);
      return [resolved.id, resolved];
    }),
  ), []);
  const activePath = HUB_LEARNING_PATHS.find((path) => path.id === activePathId) || HUB_LEARNING_PATHS[0];
  const getPathProgress = React.useCallback((path) => {
    const completedCount = path.nodes.filter((id) => completedLessons.has(id)).length;
    const nextIndex = path.nodes.findIndex((id) => !completedLessons.has(id));
    const resolvedIndex = nextIndex < 0 ? Math.max(0, path.nodes.length - 1) : nextIndex;
    return {
      completedCount,
      totalCount: path.nodes.length,
      nextIndex: resolvedIndex,
      nextAnimation: animationById.get(path.nodes[resolvedIndex]),
    };
  }, [animationById, completedLessons]);
  const activePathProgress = getPathProgress(activePath);
  const compactStart = Math.max(0, activePathProgress.nextIndex - 3);
  const visiblePathNodes = showEntireMap ? activePath.nodes : activePath.nodes.slice(compactStart, compactStart + MAP_WINDOW);

  React.useEffect(() => {
    const updateCompletedLessons = () => setCompletedLessons(readCompletedLessons());
    window.addEventListener(LEARNING_PROGRESS_EVENT, updateCompletedLessons);
    window.addEventListener('storage', updateCompletedLessons);
    return () => {
      window.removeEventListener(LEARNING_PROGRESS_EVENT, updateCompletedLessons);
      window.removeEventListener('storage', updateCompletedLessons);
    };
  }, []);

  return (
    <div className="ua-home">
      <section className="ua-home-hero">
        <div className="ua-home-hero-copy">
          <h1 className="ua-home-title">Machine learning, built so you can see it</h1>
          <p className="ua-home-subtitle">
            {ACTIVE_LESSON_COUNT} interactive lessons on the mathematics, models, and systems behind modern
            machine learning. Move a control and watch what changes.
          </p>
          <div className="ua-home-actions">
            <Link className="ua-action primary" to={`/animation/${activePathProgress.nextAnimation.id}`}>
              {activePathProgress.completedCount > 0 ? 'Continue learning' : 'Start learning'}
            </Link>
            <a className="ua-action" href="#catalog-title">Browse all lessons</a>
          </div>
          <div className="ua-home-next">
            <strong>{activePathProgress.nextAnimation.name}</strong>
            <span>Lesson {activePathProgress.nextIndex + 1} on the {activePath.label} route</span>
            <ProgressRule completed={activePathProgress.completedCount} total={activePathProgress.totalCount} />
          </div>
        </div>
        <LossChart />
      </section>

      <section className="ua-tracks" aria-labelledby="curriculum-title">
        <header className="ua-section-heading">
          <h2 id="curriculum-title">Curriculum</h2>
          <p>Chapters are ordered for study. Each mark is a lesson, and it fills in as you finish.</p>
        </header>
        <div className="ua-track-list">
          {curriculumTracks.map((track) => {
            const lessons = [...new Set(track.animationIds)].map((id) => animationById.get(id)).filter(Boolean);
            const completedCount = lessons.filter(({ id }) => completedLessons.has(id)).length;
            const nextLesson = lessons.find(({ id }) => !completedLessons.has(id)) || lessons[0];
            if (!nextLesson) return null;
            return (
              <Link className="ua-track-row" key={track.id} to={`/animation/${nextLesson.id}`}>
                <ConceptSketch animation={nextLesson} label={track.title} />
                <div className="ua-track-copy">
                  <h3>{track.title}</h3>
                  <p>{track.description}</p>
                </div>
                <div className="ua-track-progress">
                  <TrackRoute lessons={lessons} completedLessons={completedLessons} nextId={nextLesson.id} />
                  <span><b>{completedCount} of {lessons.length}</b> Next: {nextLesson.name}</span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="ua-knowledge-map" aria-labelledby="knowledge-map-title">
        <header className="ua-section-heading">
          <h2 id="knowledge-map-title">Prerequisites and next steps</h2>
          <p>{activePath.description}</p>
        </header>
        <div className="ua-path-picker" role="tablist" aria-label="Learning path">
          {HUB_LEARNING_PATHS.map((path) => (
            <button key={path.id} type="button" className={path.id === activePath.id ? 'active' : ''} onClick={() => setActivePathId(path.id)} role="tab" aria-selected={path.id === activePath.id}>
              {path.label} <small>{getPathProgress(path).completedCount}/{path.nodes.length}</small>
            </button>
          ))}
        </div>
        <PrerequisiteMap
          pathIds={visiblePathNodes}
          animationById={animationById}
          completedLessons={completedLessons}
          nextId={activePath.nodes[activePathProgress.nextIndex]}
          showPrerequisites={showPrerequisites}
          showCompleted={showCompleted}
        />
        <div className="ua-map-footer">
          <p className="ua-map-legend">
            <span><i className="ua-map-key is-done" aria-hidden="true" />Studied</span>
            <span><i className="ua-map-key is-next" aria-hidden="true" />Next on this route</span>
            <span><i className="ua-map-key is-support" aria-hidden="true" />Prerequisite from another route</span>
          </p>
          <div className="ua-map-options" role="group" aria-label="Knowledge map display">
            <label><input type="checkbox" checked={showPrerequisites} onChange={(event) => setShowPrerequisites(event.target.checked)} />Prerequisites</label>
            <label><input type="checkbox" checked={showCompleted} onChange={(event) => setShowCompleted(event.target.checked)} />Completed</label>
            <label><input type="checkbox" checked={showEntireMap} onChange={(event) => setShowEntireMap(event.target.checked)} />Whole route</label>
          </div>
        </div>
      </section>

      <section className="ua-toc" aria-labelledby="catalog-title">
        <header className="ua-section-heading">
          <h2 id="catalog-title">Every lesson</h2>
          <p>Browse by subject when you need a specific model, mechanism, or mathematical tool.</p>
        </header>
        {categories.map((category, categoryIndex) => (
          <CatalogSection
            key={category.id}
            category={category}
            categoryIndex={categoryIndex}
            animationById={animationById}
            initiallyOpen={!startsCollapsed}
          />
        ))}
      </section>
    </div>
  );
}
