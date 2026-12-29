import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { materializeStaticRoutePages } from '../../scripts/static-route-plan.mjs';

const GENERIC = '<title>Machine Learning Visualized - Interactive AI and ML Visualizations</title>';
const LESSON = '<title>Q-Learning: Off-Policy, Optimistic Max - Machine Learning Visualized</title>';

function makeDeployDir(t) {
  const deployDir = fs.mkdtempSync(path.join(os.tmpdir(), 'static-route-pages-'));
  t.after(() => fs.rmSync(deployDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(deployDir, 'index.html'), GENERIC);
  // The postbuild route-meta page, as copied from dist before materializing.
  const lessonDir = path.join(deployDir, 'animation', 'q-learning');
  fs.mkdirSync(lessonDir, { recursive: true });
  fs.writeFileSync(path.join(lessonDir, 'index.html'), LESSON);
  return deployDir;
}

test('materializing SPA routes keeps per-lesson route metadata', (t) => {
  const deployDir = makeDeployDir(t);

  materializeStaticRoutePages(deployDir, [
    ['labs'],
    ['animation', 'q-learning'],
    ['animation', 'q-learning', 'questions'],
    ['animation', 'no-route-meta'],
    ['glossary', 'some-term'],
  ]);

  const read = (...parts) => fs.readFileSync(path.join(deployDir, ...parts, 'index.html'), 'utf8');
  assert.equal(read('animation', 'q-learning'), LESSON, 'lesson page must not be overwritten');
  assert.equal(read('animation', 'q-learning', 'questions'), LESSON, 'section inherits lesson meta');
  assert.equal(read('animation', 'no-route-meta'), GENERIC);
  assert.equal(read('labs'), GENERIC);
  assert.equal(read('glossary', 'some-term'), GENERIC);
});

test('materializing SPA routes without a root page fails loudly', (t) => {
  const deployDir = fs.mkdtempSync(path.join(os.tmpdir(), 'static-route-pages-'));
  t.after(() => fs.rmSync(deployDir, { recursive: true, force: true }));

  assert.throws(() => materializeStaticRoutePages(deployDir, [['labs']]), /Cannot materialize SPA routes/);
});
