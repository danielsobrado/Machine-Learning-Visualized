import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  LEGACY_SEO_ALIASES,
  findOrphanSeoAnimationDirs,
  lessonCanonicalUrl,
  lessonRoute,
  renderLegacySeoAliasPage,
} from '../../scripts/legacy-seo-aliases.mjs';
import { allAnimations } from './animations.js';

const repoRoot = new URL('../../../', import.meta.url);
const lessonById = new Map(allAnimations.map((animation) => [animation.id, animation]));

test('legacy SEO aliases target real lessons and never shadow one', () => {
  const aliases = LEGACY_SEO_ALIASES.map((entry) => entry.alias);
  assert.equal(new Set(aliases).size, aliases.length, 'alias slugs should be unique');
  for (const entry of LEGACY_SEO_ALIASES) {
    assert.ok(
      lessonById.has(entry.targetId),
      `${entry.alias} targets ${entry.targetId}, which is not a catalog lesson`,
    );
    assert.ok(
      !lessonById.has(entry.alias),
      `${entry.alias} is a catalog lesson, so it must not also be an alias`,
    );
    assert.notEqual(entry.alias, entry.targetId, `${entry.alias} must not alias itself`);
  }
});

test('no orphan SEO animation directories at the repo root', () => {
  const dirNames = readdirSync(repoRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const orphans = findOrphanSeoAnimationDirs(
    dirNames,
    allAnimations.map((animation) => animation.id),
  );
  assert.deepEqual(
    orphans,
    [],
    'every root *-animation dir must be a catalog lesson or a registered ' +
      `legacy SEO alias; orphans: ${orphans.join(', ')}`,
  );
});

test('orphan guard fires when an unregistered SEO dir is reintroduced', () => {
  const lessonIds = allAnimations.map((animation) => animation.id);
  assert.deepEqual(
    findOrphanSeoAnimationDirs(
      ['clip-encoder-animation', 'clip-text-encoder-animation', 'made-up-topic-animation', 'docs'],
      lessonIds,
    ),
    ['made-up-topic'],
  );
  // Dropping the registry turns every alias back into an orphan.
  assert.deepEqual(
    findOrphanSeoAnimationDirs(
      LEGACY_SEO_ALIASES.map((entry) => `${entry.alias}-animation`),
      lessonIds,
      [],
    ),
    LEGACY_SEO_ALIASES.map((entry) => entry.alias).sort(),
  );
});

for (const entry of LEGACY_SEO_ALIASES) {
  test(`${entry.alias}-animation redirects to ${entry.targetId} with the lesson canonical`, () => {
    const target = lessonById.get(entry.targetId);
    const html = readFileSync(
      new URL(`${entry.alias}-animation/index.html`, repoRoot),
      'utf8',
    );
    // The checked-in page is exactly what the deploy publishes.
    assert.equal(html, renderLegacySeoAliasPage(entry, target));
    assert.ok(
      html.includes(`<link rel="canonical" href="${lessonCanonicalUrl(entry.targetId)}" />`),
      'canonical must name the target lesson',
    );
    assert.ok(
      !html.includes(`${entry.alias}-animation/`),
      'alias page must not canonicalise (or og:url) to itself',
    );
    assert.ok(
      html.includes(`<meta http-equiv="refresh" content="0; url=${lessonRoute(entry.targetId)}" />`),
      'meta refresh must redirect to the target lesson',
    );
    assert.ok(
      html.includes(`window.location.replace('${lessonRoute(entry.targetId)}');`),
      'JS redirect must go to the target lesson',
    );
  });
}

test('deploy and static-page generator publish the alias registry', () => {
  for (const script of ['scripts/deploy-github-pages.mjs', 'scripts/generate-static-animation-pages.mjs']) {
    const source = readFileSync(new URL(script, repoRoot), 'utf8');
    assert.ok(
      source.includes('legacy-seo-aliases.mjs') && source.includes('renderLegacySeoAliasPage'),
      `${script} must publish legacy SEO alias pages from the shared registry`,
    );
  }
});
