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
nothing is painted by script. That is why the playground serves a visible heading and lede (the header's brand and a line under the drawing) and 34 static
example pages: a Vite shell with five empty mount points and a `#z=` fragment (which never reaches a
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
| Playground sitemap (36 URLs: `/`, `/examples/`, 34 pages) and its per-URL `lastmod`: each example page from `git log -1 --format=%cI` over its `examples/<name>.arch`, floored by the newest commit of the files every page depends on (`PAGE_INPUTS`: the generator, `plan-constructs.mjs`, `example-rows.mjs`, `playground/src/examples.ts`, and the `#z=` permalink encoder `scripts/gen-permalink.mjs` with the codec it re-exports, `src/cli/share-codec.mjs`); `/` and `/examples/` take the newest of those | `playground/scripts/gen-static.mjs` (`exampleDates`, `PAGE_INPUTS`) | `test/playground-examples-rows.test.ts`; `scripts/smoke.mjs`. The git call is wrapped in try/catch, as the docs writer is: no git emits no dates rather than failing the build |
| Canonical, per-page `<title>` and description, `og:*` / `twitter:*` | `PAGE_META` + `transformPageData` + `transformHead` in `docs-site/.vitepress/config.ts` | `test/docs-page-meta.test.ts` (two-way route coverage, 80–170 chars, sentence shape, killed-claim regexes); `@prod` "head metadata" |
| JSON-LD (`WebSite` + `Person` + `SoftwareApplication` + `SoftwareSourceCode` on `/`; `TechArticle` + `BreadcrumbList` elsewhere). The ids `#website`, `#author`, `#software`, the `SoftwareApplication`'s `sameAs` (every first-party listing: GitHub, both npm packages, skills.sh, VS Code Marketplace, Open VSX, the MCP registry entry, Glama, Context7, PulseMCP, the Hugging Face dataset, the Zenodo concept DOI) and its `disambiguatingDescription` come from `site-shared/identity.json`; the `Person.sameAs` adds the ORCID read from `CITATION.cff`; each `TechArticle` carries `dateModified`, the same date as its sitemap entry (`lastmod.json`, else VitePress's git date for a tracked page, else omitted) | `structuredData()` in `docs-site/.vitepress/config.ts`; `site-shared/identity.json` | `@prod` "head metadata" parses it; descriptions come from `PAGE_META`, so the wording law is enforced in one place. A `sameAs` URL is added only after it was fetched and resolved |
| Five topic pages, one search cluster each: `/floor-plans-as-code`, `/floor-plan-dsl`, `/mcp`, `/javascript`, `/vs-mermaid` (added 2026-11-03, PR #452, from the SERP study in §8). Each opens with the standalone definition, carries a `.arch` plan compiled and linted clean, and ends in a visible `## FAQ` (no FAQPage markup, §11) | `docs-site/<page>.md`, rows in `PAGE_META` and `sync-docs.mjs` `PAGES` | `test/docs-page-meta.test.ts`; `test/docs-flags.test.ts`; `test/docs-sync-list.test.ts` |
| The docs H1 keyword sub-line | `docs-site/.vitepress/theme/CompileSeam.vue` | **No gate of its own.** `npm run docs:build` compiles it; the `@prod` home case asserts the agents band, not this line. Treat it as hand-checked |
| Playground heading, lede, `<noscript>`, JSON-LD (ruling PG-D6, card PG4: the one `h1` is the header's brand, "ArchLang Playground" as real text; the lede is the canonical line from `site-shared/doors.json`, filled in at build time, small and visible at the right of the stage's foot; the `<noscript>` note sits under the header). Every `archlang.uk` `@id` it references is a node the docs home defines; its `SoftwareApplication` (the web app, a different entity from the library, so it carries no `sameAs`) has `softwareVersion` from the root `package.json`, filled at build time, and `isPartOf`/`isBasedOn` the docs `#software` | `playground/index.html`; the `identityJsonLd` and `canonicalLine` plugins in `playground/vite.config.js` | `scripts/smoke.mjs` (`<h1 class="tb-brand">`, the lede paragraph with the canonical line read from `doors.json`); `playground/e2e/boot.spec.ts` `@prod` case, which navigates with `waitUntil: "commit"` so it reads pre-hydration bytes |
| `/embed.html` de-indexed | `playground/public/_headers` (`X-Robots-Tag: noindex, follow`) plus a `<meta name="robots">` in `playground/embed.html` | `scripts/smoke.mjs`'s `header()` assertion — the one check in that file that reads a response header rather than a body |
| 34 static example pages, `/examples/` index and its gallery thumbnails (`/examples/thumbs/*.svg`), the `#z=` deep link on each; on `/` itself, the header's plan gallery (card PG3, ruling PG-D2), one `<a href="/examples/<name>.html">` card per example plus "All plans" to `/examples/`, in the served bytes (it replaced the thumbnail strip, whose crawl links it carries, one for one) | `playground/scripts/gen-static.mjs`, driven by `EXAMPLE_ROWS` in `playground/src/examples.ts`; the `/examples/` rewrite in `playground/public/_redirects`. The page's tokens are sliced from `playground/src/styles/tokens.css` and its `@font-face` rules harvested from `playground/dist/assets/*.css` — neither is retyped | `test/playground-examples-rows.test.ts` (both directions against `examples/*.arch`, blurb length and killed claims, the gallery's card template); `playground/e2e/examples-static.spec.ts` (incl. the `document.fonts` case and the thumbnail case); `playground/e2e/gallery.spec.ts` (every example's card link in the pre-hydration bytes of `/`, in `EXAMPLE_ROWS` order); `scripts/smoke.mjs` (`<a class="gal-card" href="/examples/`) |
| Redirects for dead inbound URLs on the docs host: `/error-codes` → `/errors`, `/language-reference` → `/reference`, 301 (added 2026-11-06; the Worker has no `main` script, so these are static-asset rules), plus dead inbound URLs from old repo-relative links, some reported as 404 by Search Console and the rest found in review (`/examples/museum-wing.arch`, `/examples/museum-wings.arch`, `/brand/README`, `/dataset/CARD`, `/dataset/README`, `/eval/README`, `/CHANGELOG`, `/CHANGELOG.html`, `/CHANGELOG.md` → the file on GitHub; `/schemas/plan.schema.json` → `/plan.schema.json`; `/playground`, `/playground/`, `/playground/index`, `/playground/index.html` → the playground origin; added 2026-11-17); the synced pages and ADRs no longer link them, because `docs-site/link-rewrite.mjs` rewrites their repo-relative links to site routes (2026-11-09); and on the playground host `/examples` → `/examples/`, 301 | `docs-site/public/_redirects`; `playground/public/_redirects`; `docs-site/link-rewrite.mjs` | `scripts/smoke.mjs` (`redirectCheck`: status 301 and the `Location`, both hosts); `test/docs-site-links.test.ts` (every link in a site copy resolves) |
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

Both consoles belong to the owner. **No account address, property id or verification token is
recorded here or anywhere else in this public repository** — ask the owner rather than re-verifying.

- **Google Search Console** holds the `archlang.uk` **Domain** property (verified 2026-09-14) by DNS
  TXT. A Domain property covers every subdomain, so
  `playground.archlang.uk` needs none of its own — which is why TXT beat the meta tag: no repository
  change, one property for both hosts. Decline the one-click Cloudflare verification Google offers;
  it grants write access to the whole DNS account, and the manual path proves the same thing.
- **Bing Webmaster Tools** holds the same property, imported from Search Console. **The import does not
  carry sitemaps** — observed on two separate imports, despite the card promising it — so submit them
  by hand afterwards, every time.
- **Two sitemaps** (counted live 2026-11-07): `archlang.uk` 69 URLs, `playground.archlang.uk` 36
  (34 and 29 at the 2026-09-14 setup). Both
  engines report Success on both and agree on every number; a disagreement means a deploy or a
  generator has drifted, not that a console is being odd.
- **The generative-AI impressions report** in Search Console is where AI-Overview visibility shows
  up, worldwide since 2026-08-31. Export it by hand, monthly, for three months before automating.
- **IndexNow** — mechanics (public key, repository variable, a script that always exits 0) in
  [`hosting-and-domains.md`](hosting-and-domains.md) § IndexNow. The first live pings both returned
  **HTTP 202**, for 34 URLs on the docs host and 29 on the playground. Bing's IndexNow panel stays
  empty until a ping arrives: the key is validated at ping time against the hosted file, never
  registered in advance through the dashboard.
- **Snapshot, 2026-11-27** (read by hand, read-only; last 28 days, 2026-10-30..11-26). `archlang.uk`:
  72 clicks, 1,370 impressions, average position 6.2 (8 clicks and 372 impressions at the 11-06
  snapshot); top queries `archlang` (16 clicks, 301 impressions), `arch lang` (5, 33), `floorplan code`
  (1, 84); top pages `/` (37, 465), `/floor-plans-as-code` (9, 179), `/javascript` (5, 80); first
  countries by clicks the UK, Canada, the US. 102 indexed, 51 not: Crawled, not indexed 25; Not found
  (404) 7; noindex 6, intended; redirects 5; Discovered, not indexed 7; other 4xx 1
  (`mcp.archlang.uk/mcp`, expected). The 404 validation started 2026-11-17 **failed on 2026-11-24 on
  one URL**, `https://playground.archlang.uk/s/` (the share-link prefix with no id; a 404 there is the
  Worker's normal answer and is kept, §11). Its other six URLs are pending: the 2026-11-17 redirects, last crawled
  before them, all answering 301 live. The GitHub repository's first referrer is now Google (165
  unique visitors in 14 days). The full SERP and AI Overview study of the same day (212 Google
  requests, the GEO panel typed into Google, repeat samples) is in the private growth repository
  (`research/2026-11-27-serp-study/`, with its data); its finding for this file: the brand AI Overview
  names ArchLang correctly in every US sample, while the head category terms (`floor plans as code`,
  `floor plan DSL`, `floor plan MCP server`) are not on the US first page.
- **Bing and Brave, 2026-11-27** (read by hand, read-only). Bing Webmaster Tools' **AI Performance**
  report (preview since 2026-02; citations in Microsoft Copilot, Bing's AI summaries and partners,
  clicks not shown), last three months: `archlang.uk` **67 citations**, all from 2026-11-15 on (days
  of 20 and 22), pages `/` 52, `/gallery` 13, `/floor-plans-as-code` 2, one grounding query shown
  (`archlang`, 8, citation share 22.22%); `archcanvas.uk` 21 citations, all on `/features`, grounding
  query `architecture canvas`. Bing web search over the same months: `archlang.uk` 6 clicks, 94
  impressions; `archcanvas.uk` 5 and 48. The domain property covers the playground (no property of
  its own). Bing's **Recommendations** for `archlang.uk`: one low item, an `<img>` without alt on `/`,
  which is the header logo whose empty `alt` is deliberate (the site title beside it is the text), so
  it stays. The same head terms Google US does not rank (above) do rank on the engines behind the
  assistants: Brave puts archlang.uk **#1** for `floor plans as code`, **#2** for `floor plan DSL` and
  **#4** for `floor plan MCP server`, Bing **#5** for the last (`/mcp`); for `archcanvas`, Brave #3 and
  Bing #2, against none of 12 Google samples. Brave had only five archcanvas.uk pages, with a stale
  snippet, so the pages it lacked were submitted (§ 8).
- **Snapshot, 2026-11-09** (read by hand): `archlang.uk` 84 indexed, 46 not. 404: four ADR links
  (`/dataset/CARD`, `/dataset/README`, `/eval/README`, `/brand/README`), fixed by rewriting
  repo-relative links in the site copies. Redirects: http/www variants and a stale `/adr`. Noindex:
  `/arch-plan-demo(.html)`, intended. 4xx: `mcp.archlang.uk/mcp` 405, expected. Crawled, not indexed
  (15): mostly raw files (now noindex). Discovered, not indexed (20): 17 playground example pages
  plus `/axonometric`, `/relational` and `adr/0014`. The film's `VideoObject.uploadDate` carries
  YouTube's own timestamp with its offset (Google warned on the bare date).
- **Snapshot, 2026-11-06** (read by hand, read-only; Google data to 2026-11-04). `archlang.uk`:
  53 pages indexed, 34 not (24 "Discovered - currently not indexed", the usual sign of thin
  external authority; 5 "Crawled - currently not indexed"; 4 redirects; 1 "Blocked due to other
  4xx", which is `mcp.archlang.uk/mcp` and expected). Last three months 561 impressions, 13 clicks,
  average position 6.5; last 28 days 372 impressions, 8 clicks; top query `archlang` (79
  impressions, 7 clicks). The **Generative AI features** report (Beta, impressions only) shows 88
  impressions over three months and 55 over 28 days: the first reading of that report. External
  links 70 (archcanvas.uk 17, reddit.com 12, github.com 8, libraries.io 8, mcpservers.org 7).
  Bing: 45 pages indexed, 17 impressions since 2026-09-18, IndexNow submissions arriving.
  `archcanvas.uk`: 16 pages indexed, 12 not; 129 impressions, 10 clicks; 38 AI impressions.
  **Do not add properties under any other Google account**: on 2026-11-03 an agent did so by
  mistake and removed them; the owner's account already holds them.
- **Both ArchLang sites run Cloudflare Web Analytics** (free, cookie-free, injected at the edge;
  the owner kept it on 2026-11-07). Its dashboard counts page views per referring site, so a
  referrer count from `chatgpt.com` or `perplexity.ai` can be read there; the beacon strips the
  `?` and `#` parts of every address, so a playground plan never reaches it. `docs-site/privacy.md`
  discloses it. Quote only numbers read from that dashboard; never invent one.

## 7. Safe Browsing incident, 2026-09-14

Search Console reported a site-level **"Deceptive pages"** verdict against the `archlang.uk` apex:
one issue, **no sample URLs** (the field reads `N/A`), no first-detected date, manual actions clean,
and **no Chrome interstitial** at any point — a meaningful negative, because Google's own Safe
Browsing test page *was* blocked in the same profile. The transparency report gave the same verdict
for every path under the apex, the shape of a host-level classification rather than a page detection;
`www` and the playground host carried nothing.

The audit found nothing to fix: across every published docs page, zero forms, zero inputs, zero
iframes, zero cross-origin scripts, no ads, no downloads, no login, and no `eval` / `atob` /
`new Function` / `document.write`. The DNS zone holds four records and both hosts are static Workers,
so no subdomain and no writable endpoint could have served a deceptive page, and the edge log shows
no traffic anomaly. The likeliest explanation is a classifier false positive on a two-month-old
domain. A review was requested on **2026-09-15** through both channels — Search Console's *Request
review* and the separate "report incorrect phishing warning" form; Google documents reviews as taking
several days.

**Cleared.** Search Console's Security issues report read "No issues detected" on 2026-11-03.

Two mitigations shipped anyway (PR #99), because both are right regardless of the verdict:

- **The playground shell refuses to be framed; `/embed.html` deliberately still allows it.** `/` and
  `/index.html` send `X-Frame-Options: SAMEORIGIN` and `frame-ancestors 'self'`; the embed viewer,
  the surface that is *meant* to sit in other people's pages, carries neither. **Both paths are
  listed because `_headers` binds to the REQUEST path**, not to the file the asset layer resolves to —
  proved on a local `wrangler dev` with two probe rules carrying different values, where `/` came
  back with only the `/` rule's header, so the `/  /index.html  200` rewrite carries nothing across.
  `scripts/smoke.mjs` asserts the presence on both and the **absence** on `/embed.html`; that
  negative check is the embed contract.
- **A shared plan is attributed.** A load whose decoded `#z=` payload is not byte-equal to a bundled
  example shows a dismissible `role="status"` strip saying the text was written by whoever shared the
  link. Silent for stock-example permalinks, so the notice never becomes furniture.

**If it recurs:** re-run the audit above, request the review once rather than repeatedly, and **never
add a `robots.txt` Disallow for `/embed.html`** — a page a crawler cannot fetch is a page the
`noindex` header cannot de-index. The one real mechanism on the domain is the `#z=` channel: labels
are author text, so a room called `Session expired — sign in` is a lint-clean plan. The language
cannot police the words and should not try; framing and attribution are the levers.

## 8. Off-site

Third-party mentions correlate with being cited by an answer engine far more strongly than backlinks
do, so off-site work belongs to this surface even though no file here expresses it. **No post or
outreach is published to a third party by an agent.** Drafts live in the private growth repository
under `marketing/offsite/`, with the manual submission guide at
`marketing/launches/runbook-2026-09.md`; the owner posts. Opened 2026-09-14 from the owner's
account, awaiting maintainers (except where marked):

| List | Pull request |
|---|---|
| punkpeye/awesome-mcp-servers | [#14383](https://github.com/punkpeye/awesome-mcp-servers/pull/14383) — merged 2026-11-17 |
| punkpeye/awesome-remote-mcp-servers | [#4579](https://github.com/punkpeye/awesome-remote-mcp-servers/pull/4579) — opened 2026-11-13 (hosted `https://mcp.archlang.uk/mcp`, Art & Design); rebased 2026-11-17, conflict-free on 2026-11-27. From 2026-11-24 the list prioritised entries whose site or README linked back to the Glama connector, so archlang.uk/mcp links to the connector page since 2026-11-27 (a plain link counts; no badge image, so the page makes no third-party request). On 2026-12-02 the list made that backlink a merge requirement for a page on the project's own site (a README or the Glama page does not count), and the branch was rebased again that day. The README entry has carried the connector badge since the PR opened, and the PR description has named `https://archlang.uk/mcp` as the backlink since 2026-11-26. Mergeable and clean on 2026-12-04, awaiting the maintainers; its `merge-conflict` label is stale |
| Appnova-EU-OU/awesome-remote-mcp-servers | [#1726](https://github.com/Appnova-EU-OU/awesome-remote-mcp-servers/pull/1726) — opened 2026-11-23 by `freemcp-bot`, not by us: an automatic freemcp.space directory entry copied from an awesome list (filed under `cloud-infra`). Left alone; claiming it is the owner's GitHub sign-in on a third-party site, optional |
| osama-ata/Awesome-AECO | [#13](https://github.com/osama-ata/Awesome-AECO/pull/13) — merged 2026-10-03 |
| Daviidro/awesome-aec-mcp | [#1](https://github.com/Daviidro/awesome-aec-mcp/pull/1) |
| steven2358/awesome-generative-ai | [#1375](https://github.com/steven2358/awesome-generative-ai/pull/1375) |
| semlinker/awesome-typescript | [#192](https://github.com/semlinker/awesome-typescript/pull/192) |
| BehiSecc/awesome-claude-skills | [#1212](https://github.com/BehiSecc/awesome-claude-skills/pull/1212) — opened 2026-11-06 |
| THUCBIMS/Awesome-AIGC4AEC | [#21](https://github.com/THUCBIMS/Awesome-AIGC4AEC/pull/21) — opened 2026-11-06; a papers list, so ArchLang is offered as a project and may be declined |
| hashgraph-online/awesome-ai-plugins | [#1209](https://github.com/hashgraph-online/awesome-ai-plugins/pull/1209) — merged 2026-11-07 (opened at the owner's word on their outreach issue [archlang#554](https://github.com/ChanMeng666/archlang/issues/554); Agent Skills section; their source scan passed at 80 after #558); listed in the [HOL Registry](https://hol.org/registry/plugins); the fork is deleted. HOL Guard ownership verification (owner's GitHub OAuth, `read:user` + `user:email`) is optional and declined (RM-D98, 2026-11-28: it does not affect any listing, hands the owner's email to HOL, and buys only a badge); ignore the bot's reminders |

On 2026-11-06, with the owner's approval in chat, an agent rebased #14383 and #1375 (both had
conflicts; the re-added lines no longer claim DXF/PDF from the MCP server), left one short comment
on #1375, #192 and aec-mcp #1, and opened the two new entries above, every text disclosing the
maintainer's account and the AI draft. `mlightcad/awesome-cad` was skipped then (no merge since
2026-06-05); its later entry [#28](https://github.com/mlightcad/awesome-cad/pull/28) merged 2026-11-29 (fork deleted);
`punkpeye/awesome-remote-mcp-servers` waited for the registry `remotes`, which
published with 0.2.41 on 2026-11-11 (the entry is #4579 above); `VoltAgent/awesome-openclaw-skills` #610 is recorded under ClawHub below.

**Backlink round, 2026-11-28** (after Bing Webmaster Tools said archcanvas.uk "lacks inbound links
from high-quality domains"). The owner approved the batch and every exact text in chat; an agent
opened these from the owner's account, each body disclosing the maintainer and the AI draft. The
same day the GitHub repository description lost its "Every star you give…" prefix, which
directories had been copying as the product description. The record of truth (targets, the six
emails, replies) is the private growth repository's `research/outreach-state.json` and the ledger
campaign `bing-inbound-links-2026-11-27`. Each fork is deleted once its PR is merged or closed.
State read 2026-12-01:

| List | Pull request |
|---|---|
| hashgraph-online/awesome-codex-plugins | [#810](https://github.com/hashgraph-online/awesome-codex-plugins/pull/810) — blocked by the HOL catalog scan at 71/100 (listing needs at least 75). Cause: the scanner's "no eval" check is the regex `\beval\s*\(` over every `.js`/`.ts` file, and it matched the plugin API's `ctx.eval(...)` and four test loaders using `new Function`. Fixed by #1045 (`ResolveCtx.evaluate`; `"eval"` kept as a deprecated alias; guard `test/no-dynamic-code.test.ts`); `main` scores 77 with `plugin-scanner` 3.0.123 locally. Their `sweep-open-prs.yml` re-scans open PRs daily at 03:17 UTC; explained in a comment. Left as is by design: `LICENSE.txt` (the Claude plugin directory needs it), `deploy.yml`'s `workflow_run` checkout (main pushes only) |
| davila7/claude-code-templates | [#1739](https://github.com/davila7/claude-code-templates/pull/1739) — merged 2026-11-27 (`cli-tool/components/mcps/devtools/archlang.json`, hosted MCP); fork deleted |
| ChessMax/awesome-programming-languages | [#560](https://github.com/ChessMax/awesome-programming-languages/pull/560) |
| TensorBlock/awesome-mcp-servers | [#7128](https://github.com/TensorBlock/awesome-mcp-servers/pull/7128) — merged 2026-11-28; fork deleted |
| toolsdk-ai/toolsdk-mcp-registry | [#1650](https://github.com/toolsdk-ai/toolsdk-mcp-registry/pull/1650) — merged 2026-12-01; fork deleted |
| Piebald-AI/awesome-gemini-cli-extensions | [#173](https://github.com/Piebald-AI/awesome-gemini-cli-extensions/pull/173) — merged 2026-11-30; fork deleted |
| Piebald-AI/awesome-gemini-cli | [#422](https://github.com/Piebald-AI/awesome-gemini-cli/pull/422) — merged 2026-11-30; fork deleted |
| karanb192/awesome-claude-skills | [#821](https://github.com/karanb192/awesome-claude-skills/pull/821) |
| sylviangth/awesome-remote-mcp-servers | [#457](https://github.com/sylviangth/awesome-remote-mcp-servers/pull/457) |
| davepoon/buildwithclaude | [#871](https://github.com/davepoon/buildwithclaude/pull/871) — merged 2026-11-28; fork deleted; the reviewer's two follow-ups are backlog SK.1 and SK.2 |
| etewiah/awesome-real-estate | [#147](https://github.com/etewiah/awesome-real-estate/pull/147) |
| QuantumNovice/awesome-civil-engineering | [#68](https://github.com/QuantumNovice/awesome-civil-engineering/pull/68) |

A catalog that scores a repository with a source scanner (HOL above) reads every code file, tests
included, so a dynamic-code pattern anywhere fails the whole listing; the
guard test keeps both patterns out of the repository.

**First independent write-up.** MeltFlex tested ArchLang's skill in Claude Code against other
floor-plan skills and ranked it first ("Claude Floor Plan Skill: Which One Draws a Real, Measured
Plan", meltflexai.com, updated 2026-11-15; organic, found 2026-11-28). Its findings and the cards
they produced are in [`plans/product-roadmap/2026-11-meltflex-review.md`](plans/product-roadmap/2026-11-meltflex-review.md)
(RM9.19–RM9.27). The owner shared it on LinkedIn and X on 2026-11-28.

**One exception on record, 2026-11-03.** A SERP study run from the owner's `serpdata-api-test`
repository (`reports/arch-projects-analysis.md`, with an errata block at its head) led an agent,
on a broad "implement the recommendations" instruction and without reading this file, to post a
disclosed reply on [mermaid-js/mermaid#6134](https://github.com/mermaid-js/mermaid/issues/6134#issuecomment-6596671947)
(the floorplan-syntax request, Google's first result for "mermaid for floor plans") and to open a
duplicate awesome-mcp-servers PR (#18435, closed in favour of #14383). The owner kept the reply; it
is logged with its approval gap in the owner's private interaction ledger (`chanmeng-social-ledger`,
mounted in the growth repository; until 2026-11-17 the growth repository's `data/community-replies.json`).
Read this section before any off-site step. The SERP studies themselves (2026-11-03, 2026-11-27) and
their data now live in the private growth repository's `research/` folder and
`data/serp-rankings-history.csv`; `serpdata-api-test` keeps only the probe tooling. The open wave of authority, agent-discovery and
measurement work is planned in [`plans/geo-seo/README.md`](plans/geo-seo/README.md).

**Registries and directories are a different class from posts**: a listing is how an agent finds
the tool. This section is the single statement of the submission policy (owner, 2026-10-14): an
agent may drive a submission form or publish step through the owner's logged-in browser or CLI when
the owner has asked for that listing. The owner personally does account creation, logins, 2FA/OTP,
API-token and secret creation, acceptance of terms and attestations, native file pickers, and the
final submit of anything that accepts terms, and edits in the Cloudflare dashboard (WAF rules, DNS,
custom domains): the agent's browser session is refused there by its permission layer, so the agent
writes the exact steps and verifies the result afterwards (for a rate limit: a burst of requests and
the 429s). An agent never passes a CAPTCHA or pays. State on
2026-10-25, with the rows a release moves re-read on 2026-11-13 after 1.60.0 and the Claude plugin
directory and Cursor Marketplace rows on 2026-11-17 (the site, not this table, is the truth for what
is live):

| Where | State | Kept current by |
|---|---|---|
| Official MCP registry (`io.github.ChanMeng666/archlang-mcp`) | live, latest 0.2.55 with the OLD description: "Floor plans as code: compile, lint and repair ArchLang (.arch) floor plans to SVG, DXF and PDF." The NEW description on main (version 0.2.55 in `server.json`) is: "Floor plans as code: compile, describe, lint and repair ArchLang (.arch) plans (SVG, facts, lint)." A lockstep test forbids dxf/pdf in the description. The new description publishes on the owner's next release (`release.yml` on a `v*` tag). The 1.60.0 run's first attempt failed here with 401 "token is expired", because the registry JWT was minted before the npm-visibility wait of 6m27s, and `gh run rerun --failed` passed; #739 now logs in before every publish attempt. 0.2.41 was the first version whose entry carries the hosted `remotes` | `release.yml` on a `v*` tag |
| [Context7](https://context7.com/chanmeng666/archlang) | live | parsed from the public repository |
| Smithery | gone: acquired by Arcade on 2026-08-05, publishing and its MCP proxy closed on 2026-10-31; the `chanmeng-dev/archlang` page is a 404 (checked 2026-11-04) and the `.smithery.mcpb` variant is retired | — |
| Claude plugin directory (claude.ai) | not live; "Needs changes". v1.64.0 to v1.68.1 passed and sat at "ready to publish" unpublished; every version from v1.68.2 (Nov 24, a version-only change, so the directory's policy changed, not the plugin) through v1.72.1 at `3c23df7` is AUTO_REFUSED with finding `Runs an npx or uvx package`, although PR #1124 (in every release since v1.71.0) removed all npx/uvx from `plugins/archlang/` and `scripts/check-no-npx-in-plugin.mjs` passes. The portal says the finding was recorded "When this plugin was submitted" and "A new commit may not clear this check". On 2026-12-08, with the owner's approval, appeal CASE-E4AEBBE0 was sent on v1.72.1 (reasons: not a violation; the check looked at the wrong thing; evidence: PR #1124 and `plugins/archlang` at `3c23df7`); a new version refused for the same reason keeps it open. Owner-approved fallback if no answer by about 2026-12-22: withdraw the submission (Settings; closes the appeal) and submit the same repository and path again. "Publish new versions automatically" is on (it does not apply to the first version). "This plugin collects or transmits user data" is off, though the portal asks plugins that call a remote MCP server to say yes and link the privacy policy: an owner decision, left until the appeal is answered. Earlier: 1.63.0 at `573b7fe` (after #921) passed the security scan; `2c9a8d7` and earlier were refused for the local (`npx`) MCP server and a file outside allowed types (`rules/archlang.mdc`); #921 moved the Claude plugin to the hosted server and the Cursor plugin to `plugins/archlang-cursor/` | reads `plugins/archlang/`; the directory scans new `main` commits roughly every 7 hours. The push-updates webhook it offered is not set up (backlog O.3) |
| mcpservers.org | live, approved 2026-10-10 | — |
| [Glama](https://glama.ai/mcp/servers/ChanMeng666/archlang) | listed and claimed; builds from the Dockerfile set in its admin (installs `@chanmeng666/archlang-mcp`, runs `archlang-mcp` behind `mcp-proxy`), release 0.1.0 passed on 2026-10-25 and was rated A (TDQS 4.3/5 over 11 tools, maintenance A); the description leads with the canonical line since 2026-11-06; the listing description was set to the canonical one-liner on 2026-11-06 and the listing shows the hosted `https://mcp.archlang.uk/mcp` remote | Glama's Auto-Release on each GitHub release; the badge is on #14383 (backlog O.1) |
| mcp.so | not listed: submission is paid | — |
| VS Code Marketplace (`ChanMeng.archlang`) | live, 0.58.1 (publisher page and `vspackage/0.58.1` 200, 2026-12-08); earlier 0.48.0 (core 1.60.0; the gallery's `vspackage` URL for 0.48.0 returned 200 on 2026-11-13; the coordinator uploaded it on the web, after the owner granted the Chrome extension permission for marketplace.visualstudio.com on 2026-11-13; 0.47.0 was core 1.59.0; the API lags minutes after an upload) | `publish-openvsx.yml` on the release tag, `vsce publish --oidc` through the Marketplace's Trusted Publishing policy on publisher `ChanMeng` (created 2026-12-08: owner `ChanMeng666`, repository `archlang`, workflow `publish-openvsx.yml`, no environment); the web upload in the owner's Chrome is the fallback (`/release-check`). 0.58.1 is the live version (publisher page, 2026-12-08) |
| [OpenAI plugin directory](https://chatgpt.com/plugins/plugin_asdk_app_6acf8381cca08191bfb3eb7305fb6970) (Codex, ChatGPT) | live: 1.72.1 (portal read by the agent 2026-12-08: Published, Listed publicly; MCPs tab: server instructions and 13 tools "Published", last checked 5 days before, Rescan offered; the same day, after PR #1291 deployed, the agent pressed Rescan: instructions and 13 tools "Published", no findings, and the cached `compile` definition in the portal (reviewed 2026-12-08) reads the title "Compile a floor plan to a drawing" and the formats `svg`, `txt`, `json` (backlog O.11 closed on it; ChatGPT's own tool card was not opened); after publication OpenAI rescans the hosted server itself, see [`integrations.md`](integrations.md)); earlier 1.60.0, published by the owner in person on 2026-11-13 (the coordinator created the draft through Claude in Chrome with "Create draft from ZIP" on `archlang-plugin-1.60.0.zip`, metadata no findings, all five skills "Checks passed"; the owner submitted the attestations and published, because the portal's Submit is blocked for the coordinator by the permission guard as a commit in a connected app; the portal list reads Publication "Version 1.60.0"; the page renders client-side, so this is the coordinator's observation in the portal, not a read by an agent); before it 1.59.0, published 2026-11-12 by the coordinator at the owner's request after the owner confirmed the six attestations in chat (replacing 1.58.0); 1.58.0, submitted by the owner (reported published on 2026-11-11), and 1.55.0, uploaded by an agent and submitted and published by the owner on 2026-11-05 (portal: "Listed publicly", ChatGPT page reads 1.55.0), no findings, its skills pinning CLI 1.55.0; earlier 1.43.0, 1.50.0 and 1.50.1; all three starter prompts verified in ChatGPT; hosted MCP server `archlang` with no authentication, domain verified through the Worker's `OPENAI_APPS_CHALLENGE`, 12 tools at 1.60.0 (13 today); the review information on file holds countries, five test cases, three negative cases, release notes and the video walkthrough (the unlisted narrated demo of the command line; its URL lives in the portal and in the private `archlang-demo-video` repo, never here) | `npm run build:openai-plugin` in the primary checkout, from `plugins/archlang/` (generated by `gen:agent-manifests`); steps in [`integrations.md`](integrations.md) |
| [Awesome Copilot](https://github.com/github/awesome-copilot) (Copilot CLI marketplace) | submitted by the owner as an issue, not a pull request: [github/awesome-copilot#5075](https://github.com/github/awesome-copilot/issues/5075) (ref `v1.43.0`, commit `f07a3b4`, path `plugins/archlang`), closed as not relevant on 2026-10-21 (its intake had failed quality gates on 2026-10-14); the owner used its external-plugin issue form | `plugins/archlang/` (`plugin.json` + `skills/`), generated by `gen:agent-manifests` |
| [Open VSX](https://open-vsx.org) | live, 0.58.1 (`open-vsx.org/api/ChanMeng/archlang/0.58.1` 200, read 2026-12-08); earlier 0.48.0 (`open-vsx.org/api/ChanMeng/archlang/0.48.0` exists, read 2026-11-13; `publish-openvsx.yml --ref v1.60.0`, run 43407395046, success; 0.47.0 was published by the workflow on the `v1.59.0` tag, before the Marketplace upload; earlier 0.38.0 published by the workflow on 2026-11-01, in Open VSX's review at first); namespace `ChanMeng` verified ([EclipseFdn/open-vsx.org#14189](https://github.com/EclipseFdn/open-vsx.org/issues/14189) closed as completed 2026-10-15) | `publish-openvsx.yml` by manual dispatch on the release tag, after its Marketplace step, tokenless through its registered trusted publisher (`editors/vscode/DEVELOPMENT.md`) |
| Hosted MCP (`https://mcp.archlang.uk`) | live: Worker `archlang-mcp`, deployed on every `main` push by `deploy.yml`'s `deploy-mcp`; custom domain attached in the dashboard (the workers.dev URL also answers); renders `compile` as an MCP App card in a claude.ai custom connector (no sign-in); the precise guard is the zone WAF rule `mcp abuse guard` (100 requests per 10 s per IP to every path on `mcp.archlang.uk`, block 10 s, dashboard-only), because the Worker's own bindings are best-effort (ADR 0026 addendum) | `deploy.yml` |
| `@chanmeng666/arch-plan` | on npm, 0.1.2 (published by `release.yml` with 1.58.0, unchanged in 1.59.0 and 1.60.0, read 2026-11-13; `archlang.uk/arch-plan.js` loads the compiler 1.60.0 from jsDelivr, which serves `archlang@1.60.0`); 0.1.0 was published by the owner by hand, the first version a trusted publisher can be registered on; jsDelivr serves `dist/arch-plan.js` | `release.yml`'s `publish-arch-plan` job (OIDC trusted publisher registered 2026-10-15) |
| [Cursor Marketplace](https://cursor.com/marketplace/publish) | publisher application submitted by the owner under the owner's own Cursor account (organization ArchLang, handle @archlang, logotype `plugins/archlang/.claude-plugin/icon.png` at the v1.43.0 tag, the subfolder note, repository and website); awaiting Cursor's manual review. The application named the path `plugins/archlang`; the Cursor plugin is now `plugins/archlang-cursor` (also named by the root `.cursor-plugin/marketplace.json`). The application cannot be edited on the publish page, so on 2026-11-17 the owner emailed `marketplace-publishing@cursor.com` (the contact that page names) from the owner's address, asking Cursor to review `plugins/archlang-cursor` instead and pointing to the root `marketplace.json`. A follow-up email was sent 3 December 2026 around 13:00 NZ from the owner's chanmeng.dev address to marketplace-publishing@cursor.com as a reply to the earlier thread; no reply recorded | `plugins/archlang-cursor/` (`.cursor-plugin/plugin.json`, `mcp.json`, `rules/`), generated by `gen:agent-manifests` |

| [GitHub MCP Registry](https://github.com/mcp/ChanMeng666/archlang-mcp) (feeds the VS Code MCP gallery and Copilot) | live: approved and listed. Owner applied from chanmeng6666@gmail.com to partnerships@github.com on 16 November 2026 (request 175682); GitHub Support replied 17 November 2026 09:03 PST confirming the MCP server was reviewed and approved for inclusion. The listing's short text currently still says "Floor plans as code: compile, lint and repair ArchLang (.arch) floor plans to SVG, DXF and PDF." — the same lag as the official registry 0.2.55. It should follow the official registry after the owner's next release, when `server.json` on main publishes the SVG/facts/lint description. Earlier: intake discussion [github/github-mcp-server#3711](https://github.com/github/github-mcp-server/discussions/3711) was the wrong venue | the official registry entry, which carries the hosted `remotes` since 0.2.41 (2026-11-11) |
| Gemini CLI extensions gallery | `gemini-extension.json` at the repo root (#531, generated by `gen:agent-manifests`) and the `gemini-cli-extension` topic (swapped for `zero-dependency` on 2026-11-06); the gallery crawls tagged repositories daily, listing unverified | `gen:agent-manifests`; the version in the manifest follows each release |
| Cline MCP marketplace | deferred by the owner on 2026-11-07: its issue form requires a hands-on test with Cline (a model key, one setup run) and covers one client; the filled text and a 400×400 logo are kept in the session archive should it be wanted later | `llms-install.md` at the repo root (#531) |
| Docker MCP Catalog | submitted: [docker/mcp-registry#6704](https://github.com/docker/mcp-registry/pull/6704), opened 2026-11-06 from the owner's fork after `task validate` and `task build` both passed locally (11 tools found, image `mcp/archlang`); still open on 2026-11-11, its `source.commit` moved to the 1.58.0 release commit `e68fd576` the same day, then to the 1.59.0 release commit `e354ddc7` (archlang-mcp 0.2.42), and on 2026-11-13 to the 1.60.0 release commit `6d18d137` (archlang-mcp 0.2.43; commit `37acd209` on the `add-archlang` branch, still open that day); later moved release by release; on 2026-12-07 from the 1.71.1 release commit `96883ee0` to the 1.72.0 release commit `d228def1` (archlang-mcp 0.2.58; commit `169a77ce` on `add-archlang`), and on 2026-12-08 to the 1.72.1 release commit `d083d4b5` (archlang-mcp 0.2.59; commit `79fe4e0b` on `add-archlang`); awaiting Docker's review | `packages/mcp/Dockerfile` (#531); the entry pins an archlang commit, so a later release means a follow-up PR there |
| [ClawHub](https://clawhub.ai/chanmeng666/skills/archlang) (OpenClaw skill registry) | live: `archlang` 1.60.0 is the latest version (`tags.latest` and `latestVersion` both read 1.60.0 from `clawhub.ai/api/v1/skills/archlang` on 2026-11-13, after the security scans); 1.59.0 was published the same day and passed its scan (`clawhub inspect archlang`: latest 1.59.0, `scanner.llm.clean`; the API's `tags.latest` still read 1.58.0 minutes later); 1.57.0 was published 2026-11-07 from the owner's account (`clawhub skill publish skills/archlang`), scan clean; the `VoltAgent/awesome-openclaw-skills` entry was filed on 2026-11-07 at the owner's word as [#610](https://github.com/VoltAgent/awesome-openclaw-skills/pull/610), with the skills.sh and repository links as evidence of use and an offer to withdraw, because that list says it declines brand-new skills; it merged on 2026-11-29 (fork deleted) | `skills/archlang/`; republish with `clawhub skill publish skills/archlang --version <core>` at a release |
| dev.to (two articles) | published 2026-11-07 by an agent at the owner's instruction in chat (an owner-directed exception to the "owner posts" rule; recorded in the growth repository's `data/social-posts.json`): "Floor plans that compile" and "Reproducible is not correct", every quoted output re-run on 1.57.0 | the growth repository's `marketing/content/posts/` drafts |
| YouTube (the narrated demo) | the 4:46 narrated demo `youtu.be/HVRRvgif8cQ` (1.36.0-era) was made public on 2026-11-07 at the owner's word, with a last description line linking archlang.uk and the playground; a current film would supersede it | the owner's channel |
| Install deep links (`/mcp`, README) | the Cursor stdio link was verified on 2026-11-06 (it wrote the `archlang` entry into `~/.cursor/mcp.json`); the VS Code links decode to the documented configs but are unverified in VS Code, which this machine does not have | `docs-site/mcp.md`, `README.md` |
| Brave Search (feeds Claude web search, Le Chat and Leo) | nine URLs submitted through `search.brave.com/submit-url` on 2026-11-06 (home, `/mcp`, the five topic pages, `/3d`, the playground and its `/examples/`), each confirmed; Brave already returned archlang.uk pages for a `site:` query. On 2026-11-27, eleven more, each answered "Success" (the form's human check passed with no interaction): `/text-to-dxf-floor-plan`, `/check-a-floor-plan`, `/from-an-image`, `/floor-plan-tools-for-ai-agents`, `/floor-plan-with-a-coding-agent`, and archcanvas.uk `/`, `/features`, `/ai-floor-plan-generator-dxf`, `/free-ai-floor-plan-generator`, `/text-to-floor-plan`, `/showcase` | no IndexNow at Brave: re-submit each new page by hand. Brave answers scripted queries with 429; read it one page load at a time |
| [MCP.Directory](https://www.mcp.directory) | submitted 2026-11-28 through its form (it imports from the GitHub repository; "review within 24 hours"); not yet confirmed live | — |
| MCP Market | skipped 2026-11-28: listing is now paid only | — |
| [cursor.directory](https://cursor.directory/plugins/archlang) | live. The page currently shows stdio `npx -y @chanmeng666/archlang-mcp` and a short text that mentions SVG, DXF, PDF and PNG. That sentence is true of the language/CLI, not of the MCP tools. A proposed replacement exists but has not been applied | — |

**Claude Connectors Directory** (claude.ai/directory, separate from the Claude plugin directory): **live**: submitted 3 December 2026, approved, and published by the agent on 8 December 2026 at the owner's request (https://claude.ai/directory/archlang; `https://mcp.archlang.uk/mcp`, 13 tools, auth None, name ArchLang, slug `archlang`, author Chan Meng / https://archlang.uk, categories Development tools and Creative). Edits to the listing go through review before they replace it. Do not submit a second listing. Tool descriptions must not contain instructions about model behavior per the submission policy checkbox. If reviewers flag `read_me`, `finish` or `repair` descriptions for this, the owner decides any description change. The approval email (2026-12-08) listed it as a community connector and asked for two changes, both made by PR #1291 and read back from the live server the same day: the server instructions no longer tell the assistant to run `npx` or the CLI (they name only the MCP tools and the authoring loop), and the hosted `compile` no longer offers `format: "png"` or `width` (the npm server keeps both). Still open, backlog HX.5: `spec.llm.md`, which the instructions send the reader to as `archlang://spec`, still says to run `npx` from a shell; a reviewer may raise it.

**Hosted MCP traffic.** The growth repository's weekly metrics job reads the Analytics Engine
dataset through the SQL API (an Account Analytics Read token held as secrets there). It counts
`tools/call` only, so `tools/list` traffic and WAF-blocked requests never appear, and the first
~1,500 requests on 2026-10-14 were the owner's own burst tests: discount them in any reading.

**Two lists forbid AI-authored submissions** — `travisvn/awesome-claude-skills` and
`hesreallyhim/awesome-claude-code`. An agent never opens a pull request or issue there; only the
owner can, by hand.

**Wikidata is on HOLD.** Items were drafted for both projects and deliberately not submitted:
notability needs an independent source, and an item created without one is deleted rather than
ignored. **Kept on hold on 2026-11-28 (RM-D97, delegated by the owner;
[`plans/product-roadmap/README.md`](plans/product-roadmap/README.md) § 6.43).** The MeltFlex test
above is independent but is not a serious reference: it is a competing vendor's content-marketing
blog that ranks its own product in the same article, and the owner has since emailed MeltFlex.
The hold lifts on one write-up in an edited trade or technical publication (Hackaday, Console.dev,
AEC Magazine editorial and the like) or a paper that cites ArchLang, with MeltFlex as a supporting
reference. Then ArchLang only, created by the owner by hand with the connection disclosed (growth
`marketing/launches/runbook-2026-09.md` § F).

## 9. Measurement: the frozen prompt panel

The growth repository holds 25 prompts across five bands in `marketing/offsite/geo-prompt-panel.md`,
run monthly against the answer engines with results appended to `data/geo-citations.csv`. **The
prompt text is frozen** — changing one makes months non-comparable, exactly as changing
`JUDGE_VERSION` does in `eval/`. Append rows; never edit one. Baseline of 2026-09-14, taken before
any of this work had been crawled:

| Engine | Prompts | Mentions | Citations |
|---|---|---|---|
| Perplexity | 25 | 8 | 6 |
| Google AI Mode | 15 | 11 | 7 |

The split by band matters more than either total, and it splits at our own name: **5 of 5**
direct-name prompts produced a mention, **1 of 5** category prompts did, and **0 of 10** across the
buyer-word and competitor bands. An engine told what to look for finds it; nothing yet surfaces the
project to somebody who does not already know it exists. That is the number to move.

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
