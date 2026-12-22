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

## SEO Coverage

All public pages are expected to be SEO-ready. This includes:

- Static pages in each animation directory (`*-animation/index.html`) with core metadata (`title`, description, canonical, Open Graph, Twitter).
- Unified app entry page (`unified-app/index.html`) with matching base metadata.
- Route-aware metadata updates inside `unified-app/src/App.jsx` for dynamic routes (`/`, `/animation/:id`, `/glossary/:slug`) so crawlers see route-specific titles and descriptions.
