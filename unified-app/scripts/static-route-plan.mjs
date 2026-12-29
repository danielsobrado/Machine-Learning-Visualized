import fs from 'node:fs';
import path from 'node:path';

import { allAnimations } from '../src/data/animations.js';
import { glossaryTerms } from '../src/data/glossaryRepository.js';
import { getLessonStaticRouteParts } from '../src/data/lessonSections.js';

export function toStaticRouteDirectories(animations = allAnimations, terms = glossaryTerms) {
  const animationRoutes = animations.flatMap((animation) => getLessonStaticRouteParts(animation.id));
  const glossaryRoutes = terms.map((term) => ['glossary', term.slug]);

  return [['labs'], ['settings'], ['glossary'], ...animationRoutes, ...glossaryRoutes];
}

// Materialize an index.html for every SPA route directory inside deployDir,
// which already holds the built dist. The postbuild route-meta step writes a
// per-lesson page at animation/<id>/index.html, so an existing page must
// never be overwritten with the generic root page. Lesson section subroutes
// (animation/<id>/<section>) inherit their lesson page, keeping its title
// and description; every other route falls back to the root page.
export function materializeStaticRoutePages(deployDir, routeDirectories = toStaticRouteDirectories()) {
  const rootIndexFile = path.join(deployDir, 'index.html');
  if (!fs.existsSync(rootIndexFile)) {
    throw new Error(`Cannot materialize SPA routes without ${rootIndexFile}`);
  }

  for (const routeParts of routeDirectories) {
    const directory = path.join(deployDir, ...routeParts);
    const targetFile = path.join(directory, 'index.html');
    if (fs.existsSync(targetFile)) {
      continue;
    }

    let sourceFile = rootIndexFile;
    if (routeParts[0] === 'animation' && routeParts.length > 2) {
      const lessonIndexFile = path.join(deployDir, 'animation', routeParts[1], 'index.html');
      if (fs.existsSync(lessonIndexFile)) {
        sourceFile = lessonIndexFile;
      }
    }

    fs.mkdirSync(directory, { recursive: true });
    fs.copyFileSync(sourceFile, targetFile);
  }
}
