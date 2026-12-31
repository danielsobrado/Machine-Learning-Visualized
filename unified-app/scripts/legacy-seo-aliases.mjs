// Legacy SEO alias pages.
//
// Some root `<slug>-animation/` directories predate the unified catalog and
// have no lesson of their own (their standalone apps were folded into a
// catalog lesson). Left alone they are orphan SEO pages: a static page whose
// canonical points at itself, with no lesson behind it, and the deploy script
// never published them at all (it only writes entry pages for catalog ids).
//
// Each such directory is registered here as an alias of the catalog lesson
// that now owns its topic. The deploy script publishes a redirect page for
// every alias, the checked-in `<alias>-animation/index.html` carries the same
// page, and `src/data/legacySeoAliases.test.mjs` guards the registry: every
// root `*-animation` directory must be either a catalog lesson or a
// registered alias redirecting to one, with the canonical on the target
// lesson rather than on itself.
//
// Targets were verified against the legacy pages' own content:
// - clip-text-encoder: "Understanding CLIP's text encoder in Stable
//   Diffusion 3" (tokenization, transformer, pooled/sequence embeddings,
//   CLIP vs T5) -> clip-encoder, which covers the text tower, the pooled
//   objective and generators borrowing per-token vectors.
// - diffusion-tokenizer: BPE plus CLIP-vs-T5 tokenization inside the SD3
//   pipeline -> sd3-overview, which accounts for the CLIP (77-token) and
//   T5-XXL (256-token) encoders feeding the MMDiT denoiser. (tokenizer-bpe
//   covers BPE alone, with no CLIP/T5/SD3 context.)
// - dit-transformer: overview / block structure / AdaLN / conditioning /
//   scaling panels -> dit, whose lesson carries those same panels. (Not
//   unet-vs-dit, which is the backbone comparison and links onward to dit.)
// - t5-text-encoder: "Understanding T5-XXL's role in Stable Diffusion 3"
//   (bidirectional attention, SentencePiece, encoder-only use) -> t5-encoder,
//   which covers exactly that, including the SD3/Flux encoder borrowing.

export const SITE_BASE_URL = 'https://danielsobrado.github.io/Machine-Learning-Visualized';
export const APP_BASE_PATH = '/Machine-Learning-Visualized';

export const LEGACY_SEO_ALIASES = [
  {
    alias: 'clip-text-encoder',
    targetId: 'clip-encoder',
    title: 'CLIP Text Encoder',
    description:
      "CLIP's text encoder and the dual-encoder objective: symmetric InfoNCE, pooled and per-token embeddings, and how image generators borrow the text tower.",
  },
  {
    alias: 'diffusion-tokenizer',
    targetId: 'sd3-overview',
    title: 'Diffusion Tokenizer',
    description:
      'How Stable Diffusion 3 tokenizes prompts: the CLIP (77-token) and T5-XXL (256-token) text encoders feeding the MMDiT denoiser.',
  },
  {
    alias: 'dit-transformer',
    targetId: 'dit',
    title: 'DiT Transformer',
    description:
      'DiT, the diffusion transformer: patchify, AdaLN-Zero conditioning, MM-DiT blocks and scaling.',
  },
  {
    alias: 't5-text-encoder',
    targetId: 't5-encoder',
    title: 'T5 Text Encoder',
    description:
      'T5 as a text encoder: bidirectional attention, relative position buckets, SentencePiece, and the T5-XXL encoder SD3 and Flux borrow.',
  },
];

const escapeHtml = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

// The canonical URL of a catalog lesson, matching generate-route-meta.mjs.
export function lessonCanonicalUrl(lessonId) {
  return `${SITE_BASE_URL}/animation/${lessonId}/`;
}

export function lessonRoute(lessonId) {
  return `${APP_BASE_PATH}/animation/${lessonId}`;
}

// Same shape as the catalog static entry pages (meta refresh + JS replace +
// a plain link), except the canonical and og:url name the target lesson, not
// the alias itself, so the alias never competes with the lesson in search.
export function renderLegacySeoAliasPage(entry, target) {
  if (!target || target.id !== entry.targetId) {
    throw new Error(
      `Legacy SEO alias ${entry.alias} targets ${entry.targetId}, got ${target?.id ?? 'no target lesson'}`,
    );
  }
  const title = escapeHtml(`${entry.title} | Machine Learning Visualized`);
  const description = escapeHtml(entry.description);
  const route = lessonRoute(entry.targetId);
  const canonical = lessonCanonicalUrl(entry.targetId);

  return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta name="keywords" content="${escapeHtml(`${entry.title}, ${target.name}, machine learning visualization, Machine Learning Visualized`)}" />
    <meta name="robots" content="index, follow" />
    <meta http-equiv="refresh" content="0; url=${route}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:site_name" content="Machine Learning Visualized" />
    <meta property="og:image" content="${SITE_BASE_URL}/favicon.svg" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${SITE_BASE_URL}/favicon.svg" />
    <link rel="canonical" href="${canonical}" />
    <link rel="icon" type="image/svg+xml" href="${APP_BASE_PATH}/favicon.svg" />
</head>
<body>
    <main>
        <h1>${escapeHtml(entry.title)}</h1>
        <p>${description}</p>
        <p><a href="${route}">Open ${escapeHtml(target.name)}</a></p>
    </main>
    <script>
        window.location.replace('${route}');
    </script>
</body>
</html>
`;
}

// Root `*-animation` directory names that are neither a catalog lesson nor a
// registered alias: orphan SEO pages. Kept pure so the guard test can prove
// it fires on a reintroduced orphan without touching the filesystem.
export function findOrphanSeoAnimationDirs(
  dirNames,
  lessonIds,
  aliases = LEGACY_SEO_ALIASES,
) {
  const lessons = new Set(lessonIds);
  const registered = new Set(aliases.map((entry) => entry.alias));
  return dirNames
    .filter((name) => name.endsWith('-animation'))
    .map((name) => name.slice(0, -'-animation'.length))
    .filter((slug) => !lessons.has(slug) && !registered.has(slug))
    .sort();
}
