# The SEO / GEO surface

What the two public sites publish for search engines and answer engines, which file owns each
piece, and which gate catches it when it drifts.

This is contributor documentation. It is **not** published to the docs site — it is absent from
`docs-site/sync-docs.mjs`'s `PAGES` table on purpose, the same way [`testing.md`](testing.md) is,
because publishing it would add a route to every list downstream (the sitemap, the raw `/<page>.md`
copies, `PAGE_META`, the smoke checks) for a page no reader of the language needs.

---

## 1. What the surface is, and why it is bytes

No AI crawler executes JavaScript. Measured over roughly a billion requests, the answer-engine
fetchers render nothing: what they read is the HTML the server sent. So everything here is **static
bytes in the response** — a heading, a lede, a canonical link, a description, a JSON-LD block — and
nothing is painted by script. That is why the playground serves a visible heading and lede (the header's brand and a line beside the plan's name) and one static
example page per plan: a Vite shell with five empty mount points and a `#z=` fragment (which never reaches a
server at all) is, to every engine, one contentless URL. The tactics with measured lift are
quotations, statistics, cited sources and answer-first prose; **keyword stuffing is the one tactic
measured to hurt**, which is why no page carries a `keywords` meta and every description is gated to
read as a sentence.

## 2. Surface → owner → gate

| Surface | Owning file | Gate that catches drift |
|---|---|---|
| Docs `robots.txt` (every crawler named and allowed, `Sitemap:`) | `docs-site/public/robots.txt` | `test/docs-page-meta.test.ts` (names + sitemap line); `scripts/smoke.mjs` docs route; `docs-site/e2e/routes.spec.ts` `@prod` |
| Playground `robots.txt` | `playground/public/robots.txt` | `scripts/smoke.mjs` playground route |
| Docs sitemap + per-route `lastmod` | `docs-site/.vitepress/config.ts` `sitemap.transformItems`, dates written to `.vitepress/lastmod.json` by `sync-docs.mjs` from `git log` over each page's source | `@prod` "sitemap lists every page route"; `scripts/smoke.mjs`. The writer is wrapped in try/catch — a shallow clone emits no dates rather than failing the build |
| Playground sitemap (`/`, `/examples/` and one page per example) and its per-URL `lastmod`: each example page from `git log -1 --format=%cI` over its `examples/<name>.arch`, floored by the newest commit of the files every page depends on (`PAGE_INPUTS`: the generator, `plan-constructs.mjs`, `example-rows.mjs`, `playground/src/examples.ts`, and the `#z=` permalink encoder `scripts/gen-permalink.mjs` with the codec it re-exports, `src/cli/share-codec.mjs`); `/` and `/examples/` take the newest of those | `playground/scripts/gen-static.mjs` (`exampleDates`, `PAGE_INPUTS`) | `test/playground-examples-rows.test.ts`; `scripts/smoke.mjs`. The git call is wrapped in try/catch, as the docs writer is: no git emits no dates rather than failing the build |
| Canonical, per-page `<title>` and description, `og:*` / `twitter:*` | `PAGE_META` + `transformPageData` + `transformHead` in `docs-site/.vitepress/config.ts` | `test/docs-page-meta.test.ts` (two-way route coverage, 80–170 chars, sentence shape, killed-claim regexes); `@prod` "head metadata" |
| JSON-LD (`WebSite` + `Person` + `SoftwareApplication` + `SoftwareSourceCode` on `/`; `TechArticle` + `BreadcrumbList` elsewhere). The ids `#website`, `#author`, `#software`, the `SoftwareApplication`'s `sameAs` (every first-party listing: GitHub, both npm packages, skills.sh, VS Code Marketplace, Open VSX, the MCP registry entry, Glama, Context7, PulseMCP, the Hugging Face dataset, the Zenodo concept DOI) and its `disambiguatingDescription` come from `site-shared/identity.json`; the `Person.sameAs` adds the ORCID read from `CITATION.cff`; each `TechArticle` carries `dateModified`, the same date as its sitemap entry (`lastmod.json`, else VitePress's git date for a tracked page, else omitted) | `structuredData()` in `docs-site/.vitepress/config.ts`; `site-shared/identity.json` | `@prod` "head metadata" parses it; descriptions come from `PAGE_META`, so the wording law is enforced in one place. A `sameAs` URL is added only after it was fetched and resolved |
| The public byline, "ArchLang by Chan Meng" with archlang.uk, in the README, both sites' footers, the package descriptions and the listings; and the visible sentence that other projects of the name are not related, in the README's last lines and on `/related-work` | `byline` in `site-shared/identity.json`; `scripts/templates/README.md`; `docs/related-work.md`; `TitleBlockFooter.vue`; `playground/scripts/gen-static.mjs` | `test/byline.test.ts` |
| Five topic pages, one search cluster each: `/floor-plans-as-code`, `/floor-plan-dsl`, `/mcp`, `/javascript`, `/vs-mermaid` (from the SERP study in the growth repository). Each opens with the standalone definition, carries a `.arch` plan compiled and linted clean, and ends in a visible `## FAQ` (no FAQPage markup, §11) | `docs-site/<page>.md`, rows in `PAGE_META` and `sync-docs.mjs` `PAGES` | `test/docs-page-meta.test.ts`; `test/docs-flags.test.ts`; `test/docs-sync-list.test.ts` |
| `/use-cases`: one section per job, with who has it, a picture, examples, steps and its limit. The words are `site-shared/jobs.json`'s, which the home page, the README and `llms.txt` read too | `docs-site/use-cases.md`, `docs-site/.vitepress/theme/JobCards.vue`, `site-shared/jobs.json` | `test/site-jobs.test.ts` (the words, and each step's edit compiled); `test/docs-page-meta.test.ts`; `test/docs-sync-list.test.ts` |
| The docs home's category line, under the h1 | `docs-site/.vitepress/theme/CompileSeam.vue` | `test/docs-home-copy.test.ts` pins the line and its place outside the h1 |
| Playground heading, lede, `<noscript>`, JSON-LD (ruling PG-D6, card PG4, moved by RM9.875: the one `h1` is the header's brand, "ArchLang Playground" as real text; the lede is the headline from `site-shared/doors.json`, filled in at build time, small and visible beside the plan's name in the header; the `<noscript>` note sits under the header). Every `archlang.uk` `@id` it references is a node the docs home defines; its `SoftwareApplication` (the web app, a different entity from the library, so it carries no `sameAs`) has `softwareVersion` from the root `package.json`, filled at build time, and `isPartOf`/`isBasedOn` the docs `#software` | `playground/index.html`; the `identityJsonLd` and `headline` plugins in `playground/vite.config.js` | `scripts/smoke.mjs` (`<h1 class="tb-brand">`, the lede paragraph with the headline read from `doors.json`); `playground/e2e/boot.spec.ts` `@prod` case, which navigates with `waitUntil: "commit"` so it reads pre-hydration bytes |
| `/embed.html` de-indexed | `playground/public/_headers` (`X-Robots-Tag: noindex, follow`) plus a `<meta name="robots">` in `playground/embed.html` | `scripts/smoke.mjs`'s `header()` assertion — the one check in that file that reads a response header rather than a body |
| The static example pages (one per plan), `/examples/` index and its gallery thumbnails (`/examples/thumbs/*.svg`), the `#z=` deep link on each; on `/` itself, the header's plan gallery (card PG3, ruling PG-D2), one `<a href="/examples/<name>.html">` card per example plus "All plans" to `/examples/`, in the served bytes (it replaced the thumbnail strip, whose crawl links it carries, one for one) | `playground/scripts/gen-static.mjs`, driven by `EXAMPLE_ROWS` in `playground/src/examples.ts`; the `/examples/` rewrite in `playground/public/_redirects`. The page's tokens are sliced from `playground/src/styles/tokens.css` and its `@font-face` rules harvested from `playground/dist/assets/*.css` — neither is retyped | `test/playground-examples-rows.test.ts` (both directions against `examples/*.arch`, blurb length and killed claims, the gallery's card template); `playground/e2e/examples-static.spec.ts` (incl. the `document.fonts` case and the thumbnail case); `playground/e2e/gallery.spec.ts` (every example's card link in the pre-hydration bytes of `/`, in `EXAMPLE_ROWS` order); `scripts/smoke.mjs` (`<a class="gal-card" href="/examples/`) |
| Redirects for dead inbound URLs on both hosts (static-asset rules; the synced pages no longer link the dead paths because `docs-site/link-rewrite.mjs` rewrites repo-relative links to site routes) | `docs-site/public/_redirects`; `playground/public/_redirects`; `docs-site/link-rewrite.mjs` | `scripts/smoke.mjs` (`redirectCheck`: status 301 and the `Location`, both hosts); `test/docs-site-links.test.ts` (every link in a site copy resolves) |
| Raw `/<page>.md` copies and `rel=alternate` links to them | `docs-site/sync-docs.mjs` `PAGES`; `transformHead` | `test/docs-sync-list.test.ts`; the `@prod` byte-equality cases, which double as a deploy-staleness probe |
| `X-Robots-Tag: noindex` on each raw `/<page>.md` copy, the raw `/examples/*.arch`, `/gallery/*.arch` and `/3d/*.glb` files, and the MCP worker's `GET /` README on `mcp.archlang.uk`, and on nothing else (`/llms.txt`, `/llms-full.txt`, the JSON schemas and the HTML pages stay indexable; see §5) | `scripts/gen-docs-headers.ts` → the generated block of `docs-site/public/_headers` | `test/docs-headers-drift.test.ts` (closed-world: only the `.md` and raw-file rules carry it); `packages/mcp-worker/test/worker.test.ts`; `scripts/smoke.mjs` (present on `/showcase.md`, `/examples/one-room.arch`, `/3d/bungalow.glb` and the MCP root, absent on `/showcase` and the `llms` files) |
| Cross-host example links: each plan's widget on the docs `/examples` page links its static playground page, and each static page links back to the docs `/examples` | `page="<name>"` on each `<ArchLive>` in `docs-site/examples.md` (rendered by `ArchLive.vue`, and as a link in the raw copy by `site-markdown.mjs`); `examplePage()` in `playground/scripts/gen-static.mjs` | `test/playground-examples-rows.test.ts` ("the two hosts link each example plan both ways") |
| Per-page content and docs-host entry points for the static example pages (GSC 2026-11-09: 17 "Discovered", 3 "Crawled", not indexed): each page lists "What this plan uses", the constructs read off its parse tree, each linked to its `/reference#…` heading, then "More in" its group and previous/next in `EXAMPLE_ROWS` order; the docs home gallery ("Plan and source") and `/3d` ("Example page") cards link the page as a plain href, only for a plan with a row | `playground/scripts/plan-constructs.mjs` (the construct → anchor table); `playground/scripts/example-rows.mjs` (the one `EXAMPLE_ROWS` parser, for `gen-static.mjs`, `sync-docs.mjs` → `example-pages-data.js`, and the e2e); `HomeGallery.vue`, `ThreeDPlans.vue` | `test/plan-constructs.test.ts` (each anchor is a heading id under VitePress's own slug function, which skips only on an un-installed checkout and fails under CI; each row fires on some example; comments do not count); `test/playground-examples-rows.test.ts`; `playground/e2e/examples-static.spec.ts` ("follow EXAMPLE_ROWS", untagged); `docs-site/e2e/homepage-links.spec.ts`, `docs-site/e2e/three-d.spec.ts` (a link only to a published page) |
| `llms.txt` / `llms-full.txt` | repo root, copied by `sync-docs.mjs`; `llms-full.txt` from `npm run gen:llms` | `npm run check:drift`; `scripts/smoke.mjs`. See §5 |
| IndexNow key file and post-deploy ping | `docs-site/public/<key>.txt`, `playground/public/<key>.txt`, `scripts/indexnow.mjs`, a step per matrix leg in `deploy.yml` | `test/indexnow-script.test.ts` (sitemap parsing; the always-exit-0 promise, checked by spawning the script). The key is public by design and lives in a repository **variable**, not a secret — see `docs/hosting-and-domains.md` § IndexNow |

## 3. Crawler policy: allow everything

Both sites allow every crawler, **training crawlers included**, and name them one by one so the
policy is legible to an auditor rather than implied by a wildcard. The reason is the project's own
thesis: this language is written by models as much as by people, so a corpus containing ArchLang
source and its error catalogue is a distribution channel, not a leak. Everything published is MIT
and already on npm and GitHub.

- **Search and answer indexes** — `Googlebot`, `Bingbot`, `Applebot`, `Amazonbot`,
  `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, `DuckDuckBot`, `ShapBot` (Parallel Web
  Systems, a Claude web-search provider since 2026-10-15).
- **Live per-request fetchers** (a user asked something now) — `ChatGPT-User`, `Claude-User`,
  `Perplexity-User`.
- **Training and corpus crawlers** — `GPTBot`, `ClaudeBot`, `Google-Extended`, `CCBot`
  (Common Crawl), `Meta-ExternalAgent`, `Bytespider`, `Applebot-Extended`.

Two things that are easy to get wrong. **A Cloudflare crawler block is a zone setting no test in this
repo can see**, so it is part of this surface even though no file here expresses it — audited by hand
on 2026-09-14, when nothing was blocked on either zone; the per-crawler table and its two companion
switches are written down in [`hosting-and-domains.md`](hosting-and-domains.md). And `/embed.html` is
de-indexed by a header, never by a `Disallow`: a `Disallow` stops the fetch, and a header nobody
fetches de-indexes nothing.

## 4. The wording law

Every public string here traces to the approved boilerplate in the private growth repository, at
`marketing/copy/messaging-library.md`. Two hand-written tables carry that text — `PAGE_META` in the
VitePress config and `EXAMPLE_ROWS` in the playground — and a hand-written table is acceptable
**because** the regexes run over it: `test/docs-page-meta.test.ts` and
`test/playground-examples-rows.test.ts` reject the Typst/LaTeX analogy as a differentiation claim
(it stays in body copy), novelty claims of the "first"/"only" shape, the retired positioning lines
(`Design Compiler`, `Code as CAD`, `checked design`, `every clearance measured`) and hype
vocabulary. Each regex is paired with the reason it exists, so a failure says what was decided.

Exactly three measurements are claimable, because exactly three are things the compiler computes:
**room reachability from an entrance**, **exact floor areas**, and **byte-identical determinism**.
The statistics sentence on each example page is built from `describe()`, and its reachability
clause is emitted only when `describe()` reports it.

## 5. `llms.txt`: kept, never claimed

**No engine is known to read `llms.txt`.** A 300,000-domain study by SE Ranking found no
correlation between serving one and being cited; Google has said publicly that it does not support
the convention; Anthropic's crawler documentation describes `robots.txt` and nothing else. Ours is
kept because it is genuinely useful to an agent pointed at the repo, and because it costs a
generator run. It is **not** an SEO channel, must never be described as one in any copy, and must
not be expanded in the hope that it becomes one. Applied on 2026-11-03 (PR #456): of the five topic
pages it lists only `/mcp` and `/javascript`, which carry agent setup and API facts found nowhere
else in the file; the three search-intent pages stay out.

The raw `/<page>.md` copies send `X-Robots-Tag: noindex` (GS-D7, 2026-11-06), because a raw copy
had become a `site:` result (`/showcase.md`, with no navigation and no structured data) in place of
its HTML page. The copies stay fetchable for agents and every page keeps its `rel=alternate` link;
`llms.txt` and `llms-full.txt` carry no such header. The raw `.arch` and `.glb` files and the MCP
worker's root README follow (2026-11-09): Search Console listed them "Crawled - currently not indexed".

## 6. Dashboards

Which Cloudflare, Search Console, Bing Webmaster and IndexNow dashboards watch the three hosts, and their dated readings, are in
the private growth repository: `ops/seo-dashboards.md` (configuration) and `ops/seo-dashboard-readings.md` (readings).
No repository file can hold that state, so none is kept here.

## 7. Safe Browsing incident, 2026-09-14

A site-level "Deceptive pages" verdict hit the sites on 2026-09-14. The record is `archlang-lab/plans/geo-seo/safe-browsing-incident-2026-09-14.md`;
what it left behind is the allow-everything crawler policy of § 3 and the guards of § 10.

## 8. Off-site

Third-party mentions correlate with being cited by an answer engine far more strongly than backlinks do, so off-site work belongs to
this surface. The per-listing state (every list, directory and registry entry, with dates) is the private social ledger's generated `ledger/_index/listings.md`;
drafts are in the growth repository's `marketing/offsite/`. For evidence of third-party coverage and downstream use, start with its
`research/REACH-HANDOFF.md` and its machine-readable companion `research/reach-state.json`. The policy, stated once (owner, 2026-10-14):

- **No post or outreach is published to a third party by an agent**; the owner posts. An agent never opens a pull request or issue on a list that forbids
  AI-authored submissions (`travisvn/awesome-claude-skills`, `hesreallyhim/awesome-claude-code`).
- **Registries and directories are a different class**: an agent may drive a submission form or publish step through the owner's logged-in browser or CLI when
  the owner has asked for that listing.
- The owner personally does account creation, logins, 2FA/OTP, API-token and secret creation, acceptance of terms and attestations, native file pickers, the final
  submit of anything that accepts terms, and edits in the Cloudflare dashboard (WAF rules, DNS, custom domains): the agent writes the exact steps and verifies
  the result afterwards. An agent never passes a CAPTCHA or pays.

## 9. Measurement: the frozen prompt panel

The growth repository holds 25 prompts across five bands in `marketing/offsite/geo-prompt-panel.md`, run monthly against the answer engines with results
appended to `data/geo-citations.csv`. **The prompt text is frozen**: changing one makes months non-comparable, exactly as changing `JUDGE_VERSION`
does in `eval/`. Append rows; never edit one. The baseline and every later reading are in that file and `data/geo-citations.csv`.

## 10. When a guard goes red

- **`test/docs-page-meta.test.ts`** — a route without a `PAGE_META` row means a new page would ship
  the site description; write the row. An orphaned row means a page was renamed; delete it. A
  length or sentence failure means the description was written as a keyword list. A killed claim
  means the copy is off the approved boilerplate. **Never widen a regex to green the suite.**
- **`test/playground-examples-rows.test.ts`** — a missing row means a new `examples/*.arch` is
  invisible in the playground and absent from the sitemap (this happened to `garden-house`); add
  the row, or add the file to `EXCLUDED_EXAMPLES` with a reason. A parse failure means the tuple
  table stopped being literal; keep it literal, because `gen-static.mjs` parses it too.
- **`test/indexnow-script.test.ts`** — a non-zero exit means the ping can now fail a deploy. Fix the
  script, not the test.
- **`@prod` head cases (docs), `boot.spec.ts` / `examples-static.spec.ts` (playground)** — red here
  means production is broken or stale, not that a pull request is bad. Check the deploy first.
- **`scripts/smoke.mjs`** — it retries a network error or non-200 six times; a 200 whose body fails
  an assertion is never retried, because waiting cannot fix wrong bytes.

## 11. What is deliberately not done

- **No FAQPage or HowTo structured data.** Both rich results were retired by Google in May 2026;
  the markup would be work with no surface left to earn. (PR #452 briefly emitted FAQPage on the
  topic pages; removed 2026-11-03. Their visible FAQ sections stay.)
- **No Cloudflare log analysis.** The free plan exposes no per-user-agent request dimension
  (Logpush is an Enterprise feature), so a script to "read the crawler logs" would be a script that
  cannot answer the question.
- **No `keywords` meta anywhere**, per §1.
- **Hash permalinks are not indexable and never will be.** A `#z=` fragment never reaches the
  server, so all the shared plan links collapse onto one URL. The static example pages exist
  precisely to give each plan an address a crawler can fetch.
- **No redirect for the bare short-link prefix `playground.archlang.uk/s/`** (decided 2026-11-27).
  It names no plan, so 404 is the true answer, and a 404 on a URL that never had content costs the
  rest of the site nothing in Google. `/s/*` belongs to the playground Worker (ADR 0034: the script
  runs first for exactly those prefixes), so a redirect would be handler code and tests for no
  reader's benefit, and sending a missing short link to the home page is the soft-404 pattern Google
  asks sites to avoid. Search Console will keep listing it under "Not found (404)"; that row is
  expected and needs no validation. A real dead inbound link still gets a `_redirects` rule (§2).
