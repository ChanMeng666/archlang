---
paths:
  - "docs-site/**"
  - "playground/**"
  - "brand/**"
---

# Working on the brand or either public site
- Light only (AGENTS.md): no `.dark` rule; keep `appearance: false` and `color-scheme: only light`
  (ADR 0014). A logo variant is a fill-swap of the byte-sacred master, never a re-trace.
- The brand token block is byte-identical in `docs-site/.vitepress/theme/style.css` and
  `playground/src/styles/tokens.css`; the `--syn-*` palette also lives in `scripts/gen-grammars.ts` and
  the `archlangLight` Shiki theme: change every copy, then `npm run gen:grammars`
  (`test/site-lockstep.test.ts`).
- The playground has a Worker (`playground/worker/`, ADR 0034) for `/s/*` and `/api/*` only; every
  other path stays a byte-identical static asset (`scripts/playground-static-sweep.mjs`, `scripts/smoke.mjs`), except that a missing
  `/assets/` file's 404 is `no-store` (`playground/test/share-worker.test.ts`).
  A short link stores a plan only when the user asks for one. The docs Worker has no worker-first
  routes or navigation override. Its fallback changes only Cache-Control to `no-store` on GET/HEAD
  404s under `/assets/` ending in `.js` (`docs/agents/iron-laws.md`, hosting).
- Every way in (ChatGPT app, claude.ai connector, agent prompt, VS Code, playground) lives once in
  `site-shared/doors.json`; `npm run gen:doors` writes the "Try it" blocks into the READMEs and
  `llms.txt`, and `test/site-doors.test.ts` fails on any retyped URL. Copy rules:
  `docs/plans/public-surfaces/`.
- The package list lives once in `site-shared/community.json`; `gen:doors` writes it out.
- The playground opens in view mode: the drawing first, the header at ≤ 5 controls (the brand's
  two links are its name, not controls), the editor and compiler lazy
  (`e2e/startup-chunks.baseline.json`). A plain visit compiles nothing at boot (the drawing and
  `#planData` are in the HTML); renders compile in `playground/src/compile-worker.ts`, the page the fallback.
  Hash flags `&edit` and `&3d` follow the `#z=`/`#src=` token; a copied link keeps `&3d`, never
  `&edit`.
- The 3D pictures on the sites (`docs-site/public/3d/`) come only from `npm run gen:3d-assets`;
  they change only when what they show changes (`packages/archlang-3d/DEVELOPMENT.md`).

## Docs loading and first use

- Derive example data and links together in `sync-docs.mjs`. Keep SSR links and Markdown. Deferred
  hydration still downloads static imports.
- Count preload and prefetch hints through restore, and check cold and warm mobile `/javascript`
  paint; the steps are in [the measurement guide](docs-perf.md).
- See [first use](../../docs/plans/public-surfaces/first-use.md) and sibling `archlang-lab/README.md`.
  Rehearsals cannot prove unaided comprehension or design preference.

## Traps

- **VitePress `.vp-doc a:hover` (0,2,1) outranks a two-class rule (0,2,0).** A control whose colour
  must survive hover re-asserts `color` in its own `:hover` rule. Check hover/focus/active states.
- **A fixed hex in the site CSS is a fossil**: convert it to a token. The one legitimate literal is
  the CodeMirror lint squiggle's data-URI hex (a `var()` cannot enter an SVG data URI).
- **Changing a public host**: grep the host prefix without dots (`archlang-playground`), because some
  references are regexes with escaped dots. Schema `$id`s live in `src/plan-json/schema.ts`/`src/intent.ts`
  (regenerate with `gen:*-schema`), agent-context URLs in `skills/archlang/SKILL.md` (`gen:llms`).
- **SEO** (`docs/seo.md`): crawlers execute no JavaScript, so only static bytes count; the
  killed-claim regexes on `PAGE_META`/`EXAMPLE_ROWS` are never widened — fix the copy; `/embed.html`
  is de-indexed by an `X-Robots-Tag` header, not a `robots.txt` Disallow; `_headers` binds to the
  request path, so `/` and `/index.html` each need their own rule.
- **`vitepress preview` caches its file index at startup.** A page can return 200 while its hashed
  CSS returns 404. Restart after each build on a dedicated port and verify a marker unique to that
  build.
- **`check:quick` picks the nearest tests**, so `docs-page-meta`, `docs-sync-list`, `docs-fences`
  and `docs-topics` may run only in CI for a docs-site PR; read its CI before calling it green.
- **No PR check executes `_redirects`**: the first proof is the post-deploy `smoke.mjs` run, so a
  bad rule turns `main` red. Replay it on `wrangler dev` first; a bare-origin destination comes back
  with a root slash in `Location`, and matching is exact and case-sensitive.
- **Cloudflare static assets answer a `Range` request with 200, not 206**, so an MP4 may not play
  on Safari: every replay on the sites keeps its poster and an MP4 link as the fallback.
- **The playground's startup budget is a sum, not a per-PR limit**: ordinary core growth reaches it
  eventually. Confirm no 3D marker is in the chunks, then re-take `playground/e2e/startup-chunks.baseline.json`
  with the reason in the commit. The budget stays.
