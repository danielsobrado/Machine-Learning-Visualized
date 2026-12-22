@C:\Users\User\.codex\RTK.md

# Repository Notes

## GitHub Pages Publishing

Automated publishing is allowed (Daniel, 2026-12-19). `.github/workflows/deploy-github-pages.yml` runs on every push to `main` that touches `unified-app/**` (or the deploy script/workflow): it installs dependencies, then runs the repo deploy script, which builds `unified-app` and publishes `unified-app/dist` to the `gh-pages` branch. It can also be started manually from the Actions tab (`workflow_dispatch`).

The same script still works locally for a manual publish:

```bash
rtk node scripts/deploy-github-pages.mjs
```

GitHub Pages is configured in repository settings as:

- Source: `Deploy from a branch`
- Branch: `gh-pages`
- Folder: `/ (root)`

## Visual Theme Audit

The unified app uses a Cloudflare-inspired product UI drawn like a survey chart: neutral white/gray surfaces, thin borders, small radii, no decorative shadows, and deep navy as the accent. Chart magenta (`--cf-route`) marks only the reader's next step.

- Tokens, including the type scale (`--ui-text-*`, 12px floor), live in `unified-app/src/styles/cloudflare/tokens.css`; accent colours live in `navy-theme.css`, which must stay the last import in `cloudflare-theme.css`.
- Type is self-hosted Archivo (width axis carries hierarchy) with JetBrains Mono for code and readouts. Labels use sentence case: all-caps turns κ and α into Latin letters.
- The WebGL loss surface is in `unified-app/src/components/terrain/`, configured by `unified-app/src/config/terrain.yaml`. It renders on demand, not in a permanent loop.
- Signature simulations for flagship lessons are in `unified-app/src/components/showpieces/`: register a lesson in `registry.js`, add its copy, controls, and constants to `src/config/showpieces.yaml`, and implement the interface documented in `useSimulation.js`. Each must run the lesson's real algorithm, pause off screen, and honour reduced motion. Reuse the shared engines in `sims/` first: `tileWorld.js` (grid worlds), `boxField.js`, `ribbonField.js`, `glowField.js`, `traceField.js` (timed paths), `heightMesh.js`, `particleFlow.js` (GPU particles), `spriteCloud.js`, `tileText.js`, `tinyTransformer.js`, and `denoiseRun.js` (the miniature SD3). Keep `showpieces.yaml` free of `<<` merge keys, which the build and test parsers read differently. The trained weights and data in `showpieces/assets/` are reproducible from `unified-app/scripts/showpiece-data/` (Python with torch, scikit-learn, and PyYAML; sources and licences are noted in its `config.yaml`).
- Layout switches at 900px (`unified-app/src/config/layout.yaml` and the matching media queries).

Use the repo skill at `.agents/skills/visual-theme-audit/SKILL.md` when the user asks to check every screen, capture Playwright screenshots, inspect visual theme consistency, or fix contrast/alignment/button/tab discrepancies.

The audit command is:

```bash
rtk node .agents/skills/visual-theme-audit/scripts/audit-unified-app.mjs
```

## Questions and Coding Exercises

- Each lesson has a five-step question path, three drills and one build task in `unified-app/src/data/practice/*.yaml`, listed in `practiceIndex.js`.
- A number question gives values in `with`, a formula in `answer`, a reason for each typical wrong result in `traps`, and the working in `steps`. Values rotate, so write text with `{name}` or `{= formula}`. A choice question gives a reason for every wrong option.
- A question must not state the formula that it asks for, and each step should need more than one operation or a real idea. Wrong options must be mistakes that a learner could really make, never jokes. The length of an option must not give the answer away, which a test checks.
- Drills are always a piece to write, a realistic bug to find (`broken`), and a step towards the build. Each has a `hint` and a sentence in `learned` that says why it matters. The task says what to compute, never the code. `warmups` maps the names of short exercises in `src/labs/lesson-code` to a `task` and a `hint` in plain language. Leave out exercises that repeat a drill or compute a value the function name does not promise.
- `unified-app/src/labs/build/codingRamp.js` puts warm-ups, drills and build in order. `extraCases.js` adds cases to warm-ups with a single check.
- Solving all five question steps completes a lesson.
- `recall` holds at least eight `[question, answer]` cards per lesson, from basics to interview questions. A card asks about the subject, never about the page, and the answer includes the reason.
- The older question bank in `lessonAssessments.js` is not shown. `plugins/lessonExtras.js` takes only its situations and experiments into the build, one small file per lesson.
- `src/data/practiceContent.test.mjs` runs every answer, solution, starter and example. No exercise may pass before the learner writes something.

## SEO Coverage

All public pages are expected to be SEO-ready. This includes:

- Static pages in each animation directory (`*-animation/index.html`) with core metadata (`title`, description, canonical, Open Graph, Twitter).
- Unified app entry page (`unified-app/index.html`) with matching base metadata.
- Route-aware metadata updates inside `unified-app/src/App.jsx` for dynamic routes (`/`, `/animation/:id`, `/glossary/:slug`) so crawlers see route-specific titles and descriptions.
