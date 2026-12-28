# Hosted export and honest descriptions: HX.1, HX.4, HX.2, HX.3

The development plan for the backlog entries HX.1 to HX.4 (`docs/backlog.md`, section "Hosted export and
agent access") and for decision 4 of `docs/adr/0036-no-local-bridge-agents-reach-archlang-through-text.md`.
It holds the decisions, the open design points, the acceptance checklist and the order of work. The
cards that put it in the queue are `product-roadmap/cards.md` RM9.38 to RM9.40, and the rulings are
RM-D117 and RM-D118 (`product-roadmap/rulings.md` § 6.49). **Planning only: this note changes no code,
no tool, no schema, no manifest, no site copy and no behaviour.** Numbers are from core 1.69.0, measured
2026-11-30 unless a line says otherwise.

## 0. Authority, and what is not decided

- **The owner's words (2026-11-30, in chat, verbatim):** 请你帮我做出最佳决策，然后记录下来，本次对话不做具体的开发，仅做开发规划。
  (A gloss, not a translation she gave: make the best decision for me and record it; this conversation does
  no concrete development, only development planning.)
- **Who decided.** The two decisions below (HX.1 in § 1, HX.4 in § 4) were taken on 2026-11-30 by the coordinating
  Claude session, under that delegation, for this one occasion. They are the coordinator's, not the
  owner's, and the owner can overrule either in one sentence. The owner has not ruled on them.
- **Not decided.** ADR 0036's decisions 1 to 3 (no local bridge, the three agent surfaces stay, copying a
  reference is parked) remain proposals the owner has not ruled on. HX.3 stays parked. Nothing here
  starts a release: that is the coordinator's (RM-D470); paid evaluation, the npm account, DNS and the Workers plan stay with the
  owner (`docs/agents/iron-laws.md`).
- **Known, inferred, not determined** are kept apart in each section below. "Inferred" is the author's
  reading, not a recorded fact.

## 1. Decision on HX.1: build a hosted DXF download URL

**Decision (coordinator, under delegation, 2026-11-30).** The hosted server gets `GET /dxf/<payload>`,
modelled on `GET /svg/<payload>` (`packages/mcp-worker/src/app.ts`, `handleSvg`):

- the same payload token (the playground's `#z=` value, `base64url(deflate-raw(source))`), the same caps
  (88,406 characters of payload, inflating to at most 64 KiB), the same refusals (400 for a payload that
  is not base64url or does not inflate, 413 over the caps, 422 with the diagnostics for a plan that has
  errors) and the same per-address check on a cache miss (429 with `E_RATE_LIMITED`);
- the same caching: a pinned path `/v/<render version>/dxf/<payload>` that is `immutable`, an unpinned
  `/dxf/<payload>` that is fresh for five minutes, a strong `ETag` derived from the render version and the
  payload, the pinned path as the edge-cache key, and a pin from an older compiler redirected;
- DXF only, from the core's `toDxf(scene, { roomAreas: true })` (`src/export/dxf.ts`), which is already in the hosted bundle;
- a file download: a DXF content type and `Content-Disposition: attachment` with a filename (open point C).

**Not chosen, and why.**

| Option | Why not |
|---|---|
| `format:"dxf"` as text in `compile` | Costs the same order of tokens as the SVG already returned (0.8 to 1.4 times, measured 2026-11-30), and the user still has no file. |
| Short-link `.dxf` or `.pdf` (`/s/<id>.dxf`) | A plan is stored only when its owner asks (ADR 0034), and the MCP `link` tool "fetches nothing" by design (`openWorldHint:false`, `packages/mcp/src/tools.ts`). Storing a plan to mint a link would reverse both. |
| A DXF format in the stdio server | A local agent has the CLI, the primary agent interface (ADR 0012, ADR 0015). The stdio server needs no origin and no URL. |
| A playground deep link that opens on an export | Needs a new hash flag and a playground change; the PDF it reached was the raster one when this was written (vector since card RM4.2, backlog U.18). Not ruled out later; not the first step. |

**How an agent learns the URL is part of the build.** The hosted server names it where ADR 0026 deferred
"A `link` result that also names the `/svg/` URL". The `link` tool's promise must stay true: the
`playground` and `embed` URLs keep the plan in the fragment, which a browser never sends. A download URL
carries the plan in the path and so reaches the hosted server when it is opened, exactly as `/svg/` does
(`docs-site/privacy.md`, "The hosted MCP endpoint"). The descriptions must say so in the same build:
the `link` tool description (`packages/mcp/src/tools.ts:871`; it is shared by both servers and says the
plan "is never sent to a server"), the hosted `read_me` (`packages/mcp-worker/src/server.ts`), the
`archlang-export` skill ("When the CLI cannot run": DXF by the download URL, PDF and PNG by the
playground as now), `docs/integrations.md`, `docs-site/privacy.md` and the generated
`packages/mcp/capabilities.md` (§ 3 lists every file, ten in all).

**A hosted-only statement needs a per-server override.** The `link` description is registered once, in
`registerTools`, and the stdio server serves the same text; a sentence about a download URL is untrue
there (it has no origin and gets no DXF URL, as decided above). The repository already has the
mechanism: `ToolOptions` (`packages/mcp/src/tools.ts:96-107`) carries per-server fields, and
`pngUnavailable` is the model. `compile`'s description reads `opts.pngUnavailable ?? compilePngSentence()`
(`tools.ts:420`) and the hosted server sets it (`packages/mcp-worker/src/server.ts:72`). A new optional
field of the same kind, set only by the hosted server, carries the DXF sentence of the `link`
description and the field in its result.
*Amended 2026-12-08 (Anthropic's MCP Directory review of the hosted server):* `pngUnavailable` is now a
boolean. When it is set, `compile` registers a schema whose `format` is `svg`, `txt` or `json`, with no
`width`, and a description that names no image; the stdio server is unchanged. It is still a per-server
field of `ToolOptions`, so it stays the model for a hosted-only field, but the png sentence it carried is
gone from the hosted description.

**Where the URL sits: an open design point for the build's review (open point A).**

| | In the `link` tool's result (hosted only) | In the hosted `compile` result | Both |
|---|---|---|---|
| For | The agent calls `link` when it hands a plan to a person, so the URL costs tokens only then. `link` already mints plan URLs from a source. | The agent sees it on every compile and cannot miss it. | Discoverable and available when sharing. |
| Against | The agent must know to call `link` for a download; that is what the skill and `read_me` say. The `link` description's "never sent to a server" sentence needs a qualifier for this URL. The shared tool is also served by the stdio server, which has no origin (ADR 0026), so the field and the sentence are hosted-only, through a per-server override (above). | The URL carries the plan: 590 to 7,403 characters for the examples (`one-room` 590, `studio` 2,146, `courtyard-house` 6,883, `hillside-villa` 7,403, measured 2026-11-30), added to every compile result, used or not. `compile` is also the viewer's input. | Both costs. |
| Inferred lean | The coordinator leans to `link`, with `read_me` and the `compile` description naming it. The review decides on the token cost above and on a test of what a host does with a long URL. | | |

## 2. Open design points for HX.1

Each says what must be decided and by what evidence. None is decided here.

- **A. Where the URL sits** (table above). Evidence: the per-call token cost from the payload lengths
  above, and a check in the hosts that matter of whether a 7,000-character URL survives being shown to a
  user (not determined today).
- **B. The storey selector.** `/svg/` serves the lowest storey only and has no `level` parameter
  (`handleSvg` uses the compile's first `svg`). A multi-storey plan needs one URL per storey. Candidates:
  a query parameter (`/dxf/<payload>?level=2`) or the CLI's naming as a path suffix. Whichever is chosen,
  the result must say how many storeys there are, so the agent can offer each. The pinned path, the
  `ETag` and the edge-cache key must include the level. Evidence: `compile`'s `pages[]` and `levels`
  (already in the hosted `compile` result), and a test that every storey of `hillside-villa` (two
  storeys, 2026-11-30) is reachable and matches the CLI's per-storey DXF.
- **C. The content type and the filename.** The playground's DXF download uses `application/dxf`
  (`playground/src/actions.ts`, `downloadCurrent`). Whether a registered type such as `image/vnd.dxf` is
  better is not verified in this repository. The filename follows the repository's one scheme:
  `floorplan.dxf`, and `floorplan.L2.dxf` for a storey, which the playground mirrors from the CLI
  (`playground/src/levels.ts` `levelFileName`, held by `test/level-filename-lockstep.test.ts`; a third
  copy would join that test). The response also needs `x-content-type-options: nosniff` and a
  restrictive `content-security-policy`, as `/svg/` sets (`SVG_BASE`). Evidence: open the URL in the
  browsers and hosts that matter and see that a file is saved with that name.
- **D. The rate-limit binding.** `/svg/` is metered by `RATE_SVG` (3,000 cache misses a minute per
  address, namespace 2602). A `/dxf/` miss does about the same work plus 4 to 22 ms of `toDxf` in Node
  (2026-11-30), so it could share that binding or have its own. A separate binding needs a new
  `namespace_id` (2601, 2602 and 2605 are this Worker's; 2603, 2604 and 2606 are the playground's), a row
  in `wrangler.jsonc`, `src/env.d.ts` and `src/limits.ts`, and the test that pins the bindings
  (`worker.test.ts`, "bounds spend"). Evidence: the platform CPU measurement in § 3, and whether the
  owner wants a separate cap for a file download. The zone rule outside the repository (100 requests per
  10 s per IP, ADR 0026) already covers every path on the host.
- **E. A `resource_link` or `downloadFile` follow-up.** The installed `@modelcontextprotocol/ext-apps`
  2.1.0 has `App.downloadFile`, taking an embedded resource or a `resource_link` the host fetches. Which
  hosts honour it is not determined. Do this only once host support is known, by a test in each host that
  matters, and as a hand-off of the same URL, not a second route.
- **F. How a very long URL behaves.** Not determined: whether a host truncates or refuses a URL of
  several thousand characters. If it does, the options are a shorter payload (no) or a stored short link
  (ADR 0034, which stores a plan and so needs its own ruling). That is a reason to measure early, in
  the build's first step, before the docs are written around the URL.

### 2.1 What the build chose (RM9.39, 2026-12-25)

Recorded by the session that built the route, on the evidence each point names; the build's review can
change any of them. Points E and F stay open.

- **A. The URL sits in the hosted `link` result only**, as `dxf: { url, storeys, levels? }`, and only for
  a plan that compiles (the route answers 422 for any other). `compile` is unchanged. Evidence: the
  payload lengths in § 1 (590 to 7,403 characters) would be added to every `compile` result, and `link`
  already costs them once. The token cost of one URL a storey decided the shape too: the result gives the
  lowest storey's URL and the level numbers, and the description gives the rule for another storey.
- **B. The storey is a path segment before the payload: `/dxf/L<level>/<payload>`.** A query parameter
  would sit outside the path that is the edge-cache key, the pinned path and the contract's template; a
  suffix after the payload (`.L2.dxf`) makes two templates match one path. With the level before it, the
  payload stays the last segment, as on `/svg/`, and the pinned path, the `ETag` and the cache key hold
  the level because they hold the path. `/dxf/<payload>` answers the lowest storey, as `/svg/` does. A
  level is an integer in its one spelling (`L02` names nothing); one the plan lacks is a 404 that lists
  the levels it has.
- **C. `application/dxf`, `Content-Disposition: attachment`, `floorplan.dxf` and `floorplan.L<level>.dxf`.**
  The type is the one the playground's download uses; with `attachment` and `nosniff` a browser saves the
  file whichever type it is, and an `image/*` type invites a host to draw it inline. The filename is the
  third copy in `test/level-filename-lockstep.test.ts`. Not checked: a save in each browser and host.
- **D. The `/svg/` binding, shared.** A `/dxf/` miss charges `RATE_SVG`, so new images and new files
  count together against 3,000 a minute per address, and the `/dxf/` refusal names both paths (the `/svg/` refusal's text is unchanged and names its own). Evidence: a miss
  is the same compile plus the serializer (the measurement below), and a second binding is a deploy-config
  change with a `namespace_id` only the account can show to be free. A separate cap stays the owner's call.

## 3. Acceptance criteria for the HX.1 build card (RM9.39)

The card is done when all of these hold, each shown by a test or a recorded measurement.

- [x] **Bytes.** For every example in `examples/` (and each storey of a multi-storey plan), the bytes the
  route serves equal `toDxf(compile(source).scene, { roomAreas: true })`, including closed `A-AREA`
  centrelines with room id and label in `ARCHLANG` XDATA, as in the CLI's `compile -f dxf` at the same core
  version (a golden test; a plan with errors gets 422, not a file).
- [x] **Behaves as `/svg/` does.** One `/dxf/` test for each of the 14 tests in the `/svg/` describe block
  of `packages/mcp-worker/test/worker.test.ts` (lines 630 to 771), named after the one it mirrors
  (re-derived from the file on 2026-11-30; the list is the block's `it` titles in order):
  1. "/svg/ answers compile()'s SVG, fresh for five minutes, with an ETag and the pinned path" becomes
     "/dxf/ answers `toDxf`'s bytes, fresh for five minutes, with an ETag and the pinned path" (the
     response is a download: `Content-Type` and `Content-Disposition: attachment; filename=…`);
  2. "the pinned path is the only immutable one, with the same bytes and the same ETag";
  3. "the ETag names the compiler: another render version, another validator";
  4. "If-None-Match with the current ETag is 304 with no body";
  5. "a pin from another compiler redirects to the unpinned URL instead of serving new bytes under it";
  6. "the edge cache is keyed by render version: a new compiler never reads the old one's file";
  7. "a cache miss over the address's /dxf/ rate is 429 E_RATE_LIMITED";
  8. "a plan that does not compile is 422 with its diagnostics, not a file";
  9. "a payload that inflates past the cap is 413 E_INPUT_TOO_LARGE, inflated no further";
  10. "a payload one byte over the cap is 413 with the E_INPUT_TOO_LARGE envelope; at the cap it opens";
  11. "If-None-Match uses the weak comparison: W/ tags, lists and * all give 304";
  12. "a malformed pin is a 404 with a JSON reason, never a 500";
  13. "the /dxf/ refusals that need a decode write their reasons too: rate, inflate cap";
  14. "garbage is 400".
  The refusal-reasons test outside the block (line 441, "each other refusal site writes its own reason:
  body, /svg/ rate, both /svg/ payload checks") gains the `/dxf/` rate and payload checks.
- [x] **Storey by storey.** A multi-storey plan is reachable storey by storey, and the result that names
  the URLs says how many storeys there are (open point B).
- [ ] **Measured on the platform, not only in Node.** *(Half done, 2026-12-25: measured on `wrangler dev --local`, § 3.1; the platform reading waits on a deploy.)* Response size and CPU time for the 60 KB synthetic
  plan (`measure-cpu.mjs`'s generator; 61,293 bytes of source and 481,652 bytes of DXF in Node on
  2026-11-30) inside the Worker's `limits.cpu_ms: 5000`, with p50 and p95 recorded for the examples and
  for that plan, on `wrangler dev --local` and, after the deploy, from the dashboard's CPU-time
  percentiles (`packages/mcp-worker/scripts/measure-cpu.mjs` gains a `GET /dxf/ (cache miss)` row).
- [x] **Bundle size.** *(§ 3.1: not none, +4,702 bytes.)* The change in `dist/worker.js` is recorded. Expected: none, since `toDxf` is already
  bundled (a scratch build on 2026-11-30 was 3,599,227 bytes, 1,024 KiB gzip, with the DXF header text
  present once). Verify, do not assume.
- [ ] **Additive schema.** *(The field is optional and only in a result; `compat-check` runs in CI, not in the session.)* `scripts/compat-check.mjs` (run by `test/release-compat.test.ts`) passes: the
  new `link` field or `compile` field is optional.
- [ ] **Every file that carries the wording updated in the same PR: ten.** *(Nine of ten: file 3, `skills/archlang-export/SKILL.md` and its two generated copies, was outside what the build session was allowed to edit, and `plugins/archlang/README.md` line 26 with it; both wait for a follow-up.)* Counted from the lists in § 1
  and § 4.1:
  1. `packages/mcp/src/tools.ts`: the `link` description (line 871) and the per-server override in
     `ToolOptions` (lines 96 to 107);
  2. `packages/mcp-worker/src/server.ts`: the hosted `read_me` (lines 46 to 63) and the override it sets
     (line 72);
  3. `skills/archlang-export/SKILL.md`: "When the CLI cannot run" (line 67), with its two generated
     copies in `plugins/archlang/skills/` and `plugins/archlang-cursor/skills/` (`npm run gen:plugin`);
  4. `docs/integrations.md` (lines 66 and 180 to 182);
  5. `docs-site/privacy.md` ("The hosted MCP endpoint");
  6. `packages/mcp/scripts/gen-capabilities.ts`, whose output `packages/mcp/capabilities.md` is
     regenerated (it must say "DXF by a hosted download URL", not only "CLI only");
  7. `docs-site/mcp.md`;
  8. `docs-site/text-to-dxf-floor-plan.md` (lines 105 to 107, "Neither MCP server writes DXF");
  9. `docs-site/floor-plan-with-a-coding-agent.md` (line 148, "DXF and PDF come from the CLI or the
     playground");
  10. `packages/mcp/README.md` (the `link` row, line 89).
  Besides these: the route and its tests (`app.ts`, `worker.test.ts`), the public smoke check
  (`scripts/smoke.mjs --site mcp` compares `/svg/` bytes with `compile()`; add `/dxf/`), `measure-cpu.mjs`,
  a `CHANGELOG.md` line under `[Unreleased]`, and, if open point D chooses a separate binding,
  `wrangler.jsonc`, `src/env.d.ts` and `src/limits.ts` of the Worker.
- [x] **The shim version.** The change touches `packages/mcp`, so the shim's version moves only through
  `npm run release:pin` at release, as `.claude/rules/mcp.md` requires. The hosted Worker deploys on a
  push to `main` when something it bundles changed (ADR 0026); the coordinator decides the release (RM-D470).

### 3.1 Measurements of the build (RM9.39, 2026-12-25)

Where: one machine (a 4-core cloud container, Intel Xeon 2.30 GHz), the Worker built from this branch
merged with `main` at `e5718fcbe`, run by `wrangler dev --local` (wrangler 4.108.0, workerd, no rate
bindings so no request is refused). Times are wall time read by the client for one request, every
request a cache miss; the handler's own clock reads 0 there. They are not CPU time on the platform, which
was not read: the deployed host was not called.

| plans | route | p50 ms | p95 ms | max ms | largest response |
|---|---|---:|---:|---:|---:|
| the 38 examples, 7 requests each | `/svg/` | 13 | 38 | 73 | 197,559 bytes (`library.arch`) |
| the 38 examples, 7 requests each | `/dxf/` | 13 | 35 | 59 | 249,996 bytes (`library.arch`) |
| the 60 KB synthetic plan (61,293 bytes, 963 rooms), 20 requests | `/svg/` | 285 | 330 | 371 | 456,725 bytes |
| the 60 KB synthetic plan, 20 requests | `/dxf/` | 295 | 414 | 431 | 988,427 bytes |

`dist/worker.js`: 4,469,911 bytes (1,366,545 gzip) on `main` at `e5718fcbe`, 4,474,613 (1,367,839) on
this branch: +4,702 bytes, +1,294 gzip. `toDxf` was already bundled; the growth is the route and the text.

**The 60 KB plan is not the most expensive one.** It has rooms and no walls. When this was measured, `toDxf` joined
the walls a second time to file them by layer (`wallRefiling`, `src/export/dxf.ts`), and the drawing meter is live
only inside `compile()` and `lint()` (`src/draw-meter.ts`), so that second pass was counted against
nothing. Card RM9.589 has since removed it: the readings after it are at the end of this section. Plans built to sit just under a cap, each the largest `n` that still compiles (the next one is
`E_DRAWING_LIMIT`), 7 requests each on the same local workerd:

| plan | source bytes | `/svg/` p50 ms | `/dxf/` p50 ms | `/dxf/` p95 ms | `/dxf/` response bytes |
|---|---:|---:|---:|---:|---:|
| 139 × 139 crossing walls in one loop each (under `MAX_JOINERY_WORK`) | 206 | 719 | 1,777 | 1,887 | 9,711,811 |
| 803 walls drawn over one another (under `MAX_JOINERY_SPLIT_WORK`) | 99 | 1,038 | 2,057 | 2,094 | 7,433 |
| 114 walls fanned from one point (under `MAX_JOINERY_WORK`) | 102 | 672 | 1,335 | 1,371 | 99,697 |
| two storeys, the first grid and a 100 × 100 one (under `MAX_JOINERY_WORK_TOTAL`), level 1 asked for | 416 | 989 | 2,092 | 2,156 | 9,711,811 |
| 5,000 cabinets, each another width | 148 | 109 | 206 | 233 | 6,795,551 |
| refused by `compile()`: 401 walls fanned from one point (422, no file) | 102 | 2,101 | 2,039 | 2,125 | 970 |

In Node 22 on the same machine, on the built core, `compile()` then `toDxf()` took 1,010 + 1,576 ms for
the grid and 1,515 + 1,544 ms for the stacked walls: the second pass costs about what the first did.

What this shows, and what it does not:

- The dearest `/dxf/` request found is about 2.1 s here, twice the same plan's `/svg/`, and 42 per cent of
  `limits.cpu_ms: 5000` if the platform's CPU ran at this machine's speed, which is not known. A request
  that runs out answers the platform's 5xx, not JSON.
- A plan `compile()` refuses costs the same 2.1 s on `/svg/` and every tool today: the refusal comes
  after the work is counted. That is older than this route.
- **Not done: charging the export to the drawing meter.** It needs a change in the core (`toDxf`
  run under the meter, started from what the storey counted in `compile()`, and a way to answer
  `E_DRAWING_LIMIT` in place of a file), which then refuses a DXF for a storey past half a cap. That is a
  core change with its own law and an owner's question (the CLI's `-f dxf` reads the same function); it is
  left for a decision, with these numbers. No cap was raised. RM9.589 removed most of that work, not all of
  it. Still counted against nothing in an export: laying the walls' bands again, chaining their edges for each
  layer, classifying again the edges where equal walls of two layers tie (each time at most a
  whole classification, and a search for the ties with a cap of its own, `NEAR_WORK`; a storey with a
  `status new` wall does this twice, the second time to split those walls by material), and the whole join for a Scene
  whose join was not kept.
- A response has no size cap of its own: 206 bytes of source answer a 9.7 MB file (2.3 MB as SVG). The
  drawing budget (`MAX_DRAW_UNITS`) bounds it.

**After RM9.589 (2026-12-26).** `compile()` keeps who owns each side of every wall edge, and `toDxf` reads that
instead of splitting and classifying the walls again. Both columns were read on one machine (a 4-core cloud
container), `main` at `78e27704` and then the branch, on local workerd (wrangler 4.108.0), 7 requests each,
every request a cache miss. The plans were written again from the table's descriptions, so their bytes and
their counts differ a little from the table above (96 fanned walls, not 114): this table counts the walls drawn,
and a loop over `0..138` draws 138.

| plan | `/svg/` p50 ms, before and after | `/dxf/` p50 ms, before | `/dxf/` p50 ms, after |
|---|---:|---:|---:|
| 138 × 138 crossing walls | 709, 736 | 1,805 | 1,260 |
| 802 walls drawn over one another | 1,246, 1,358 | 2,413 | 1,489 |
| 96 walls fanned from one point | 691, 737 | 1,445 | 801 |
| two storeys, level 1 asked for | 1,020, 1,087 | 2,204 | 1,552 |
| 4,999 cabinets (no walls) | 57, 52 | 89 | 78 |
| 138 × 138 crossing walls, exterior one way and partition the other | 755, 747 | 2,086 | 1,721 |

What `/dxf/` still takes over `/svg/` on the grids is not a second join. In Node, about half of it is
writing the 9.7 MB file and the rest is chaining the kept edges into loops for each layer. In the last row, equal walls of
two classes tie at every crossing, and only the edges near a crossing are classified again to say which
layer they go on.

**Effort estimate: about 3 days (the roadmap's unit: AI-collaboration days, plus or minus 50 per cent).**
Basis, read on 2026-11-30: the `/svg/` route is about 125 lines (`app.ts`, lines 473 to 598) and its
tests about 140 lines (`worker.test.ts`, the `describe` block at lines 630 to 771: 14 tests), most of
which a `/dxf/` route reuses (`parseSvgPath`, the caps, the cache key, the ETag, the rate check). The new
work is: the route and the storey selector (about 1 day with tests), the `link` or `compile` field with
its description, the per-server override and the `capabilities.md` generator change (about 0.5), the ten
files above and the smoke check (about 0.5), and the platform measurement and the hosts check for open
points A, C and F (about 1). The estimate is lower than the `/svg/` route's own cost because the cache,
ETag and cap code exists; it is higher than a copy because of the storey selector and the documents.

## 4. Decision on HX.4: correct the wording first, independently of HX.1

**Decision (coordinator, under delegation, 2026-11-30).** The public descriptions that read as if the MCP
tools produce DXF and PDF are corrected now, in two steps, without waiting for HX.1.

**Reason.** A public description should be true on the day it is read, not conditional on work that has
not shipped. And after HX.1 the PDF half would still be untrue, because PDF stays with the CLI and the
playground.

### 4.1 The sweep (read-only, 2026-11-30, `main` at `44875536`)

Every public surface that describes what the MCP server or its tools produce, or that sits beside one
that does. "Reads as if" means a reader could take the sentence to say the MCP tools return DXF or PDF.
Most pages describe the language and the CLI, and those sentences are accurate; they are listed in 4.2.

| # | Surface | Line | Exact sentence | Verdict |
|---|---|---|---|---|
| 1 | `packages/mcp/server.json` | 5 | "Floor plans as code: compile, lint and repair ArchLang (.arch) floor plans to SVG, DXF and PDF." | **Reads as if.** Pinned and capped (4.3). It describes the package and the hosted remote both; the `.mcpb` manifest copies it (`packages/mcp/scripts/build-mcpb.ts:101`; held by `mcpb-manifest.test.ts`), and that bundle runs the local stdio server (`build-mcpb.ts:109-111`). |
| 2 | `docs-site/mcp.md` | 3 to 5 | "ArchLang is an open-source language for floor plans, created by [Chan Meng]: you write `.arch` text and compile it to SVG, DXF or PDF." | **Reads as if** (the page is about the MCP server). The same opening sentence is on four other pages, where it is accurate. |
| 3 | `.claude-plugin/marketplace.json` | 12 | "The archlang skill and MCP server: author .arch floor plans and compile them to SVG/DXF/PDF with linting and geometric validation." | **Reads as if.** Hand-written, not version-pinned, risk tier high. |
| 4 | `llms-install.md` | 3 to 4 | "ArchLang is a text language for floor plans: `.arch` source compiles to SVG, DXF or PDF. Its MCP server gives an agent the tools `compile`, …" | **Reads as if** (an MCP install file; the two sentences sit together). |
| 5 | `plugins/archlang/README.md` | 3 to 4 | "ArchLang is a text language for floor plans (`.arch` files) and a deterministic compiler that turns them into SVG, DXF and PDF drawings and checks them. This plugin gives the agent:" | Accurate for the language; the list that follows includes the hosted server. Low risk; optional tightening. |
| 6 | `docs-site/floor-plan-tools-for-ai-agents.md` | 19 | The ArchLang row: outputs "SVG, DXF, PDF, PNG, an ASCII preview" and interface "CLI …, skills …, MCP (local from npm, or hosted …)" | Accurate for the product; the columns are separate. Reads as if only to a reader who joins them. Optional: say which formats the MCP tools return. |
| 7 | `docs-site/mcp.md` | 19, 81, 135 | "no PNG output" (hosted row); "Source to SVG (or ASCII, Plan JSON, or PNG on the local server)"; "the `compile` tool draws it as SVG" | Accurate. Silent on DXF and PDF; HX.1 adds a sentence. |
| 8 | `packages/mcp/README.md` | 78 | The `compile` row: SVG, `txt`, `json`, `png` | Accurate (it lists the enum). |
| 9 | `packages/mcp/capabilities.md` | 46, 49, 58 | "`dxf`: no dependency, CLI only"; "`dxf`, `pdf` come only from the CLI, not from `compile`." | Accurate (generated). Changes with HX.1. |
| 10 | Hosted `read_me` (`packages/mcp-worker/src/server.ts`, 46 to 63) and the `compile` description (`packages/mcp/src/tools.ts`, 419 to 420) | | Name png as unavailable on the hosted server; name svg and `/svg/` | Accurate. Silent on DXF and PDF. (Amended 2026-12-08, MCP Directory review: the hosted `compile` description no longer names png; `read_me` names the formats it draws, `svg`, `txt` and `json`.) |
| 11 | `docs/integrations.md` | 66, 180 to 182 | "the hosted server has no PNG or PDF renderer"; "`archlang-export` hands PDF, PNG and DXF to the Playground through the `link` tool" | Accurate; incomplete (DXF needs no renderer and is not returned either). Changes with HX.1. |
| 12 | `skills/archlang-export/SKILL.md` | 67 ("When the CLI cannot run") | "For PDF, PNG or DXF, call the `link` tool and give the user its `playground` URL." | Accurate. Changes with HX.1 (DXF by the download URL). Generated copies in `plugins/archlang/skills/` and `plugins/archlang-cursor/skills/`. |
| 13 | `docs-site/text-to-dxf-floor-plan.md` | 105 to 107 | "Neither MCP server writes DXF; DXF and PDF come from the CLI or the playground, and the MCP `link` tool opens the plan in the playground, where the DXF can be downloaded." | Accurate. Changes with HX.1. |
| 14 | `docs-site/floor-plan-with-a-coding-agent.md` | 148 | "DXF and PDF come from the CLI or the playground." | Accurate. Changes with HX.1. |
| 15 | `docs-site/agents.md` | 40, 49 | "`archlang-export`: deliver SVG, PNG, PDF or DXF files"; the prompt "Export that plan as DXF." | Accurate (a skill; the agent routes to the CLI or the playground). |
| 16 | `plugins/archlang/plugin.json` | 4, 17, 39 | Description "…export .arch plans through the archlang CLI, and the ArchLang MCP server."; keyword `dxf`; starter prompt "Put plan.arch on an A3 sheet and give me a link to download it as a PDF." | Accurate (the PDF comes from the playground's export, `link` then Share, Export, Download; a raster when this was written, vector since card RM4.2). |
| 17 | `plugins/archlang/.claude-plugin/plugin.json`, `plugins/archlang-cursor/.cursor-plugin/plugin.json`, `gemini-extension.json`, `packages/mcp/package.json`, root `package.json` | descriptions | No DXF or PDF claim about the MCP server | Accurate. (The plugins' keyword `dxf` and the root keywords `dxf`, `pdf` name the product.) |
| 18 | `README.md` 10; `llms.txt` 3; `docs/overview.md` 11; `docs-site/.vitepress/config.ts` 105 to 106, 181, 231, 654; `editors/vscode/README.md` 3; `docs-site/{floor-plan-dsl,floor-plans-as-code,javascript,vs-mermaid,guide}.md` | | "compiles `.arch` source to SVG/DXF/PDF" and the like | Accurate: they describe the compiler and the CLI, not the MCP tools. `README.md` 10 is pinned by `test/site-doors.test.ts`; the home title by `test/docs-page-meta.test.ts`. |
| 19 | `llms-full.txt`, `spec.llm.md`, `skills/archlang/SKILL.md`, the copilot and cursor instruction files | | "render a plan to SVG/DXF/TXT/PDF/PNG" under `archlang compile` | Accurate (CLI manifest text; generated). |

**Verdict.** Four surfaces read as if (1 to 4); two more are accurate but ambiguous (5, 6); the rest are
accurate and, where they mention the hosted server, say what is missing (7 to 14). No surface is
**false** about the language or the CLI. The hosted `read_me` and the tool descriptions make no DXF or PDF
claim at all.

**Not found.** The text of the external listings themselves is not kept in the repository. What is kept
is the manifests those listings are built from (`packages/mcp/server.json`, `.claude-plugin/marketplace.json`,
`plugins/archlang/plugin.json`, the Cursor and Gemini manifests, rows 1, 3, 16 and 17 above). `docs/seo.md`
§ 8 records submissions made elsewhere (the awesome-list pull requests, the
OpenAI directory); their text lives in those external places.

### 4.2 Replacement wording

Where a surface needs a change it gets the wording that is true today. Surfaces that describe only the
hosted server also get a second sentence that becomes true when HX.1 ships (DXF by a download URL from the
hosted server; PDF stays with the CLI and the playground). **The pinned manifests get one wording only,
true today and after HX.1** (the ruling of the coordinating session, 2026-11-30): they describe what the
package's tools return and send DXF and PDF to the CLI, and carry no hosted-only claim, because the
`.mcpb` bundle that copies them runs the local stdio server, which gets no DXF link.

| # | True today | True after HX.1 |
|---|---|---|
| 1 `server.json` description (max 100 characters), copied into the `.mcpb` manifest | "Compile, lint, repair .arch floor plans. Tools return SVG, ASCII, JSON; the CLI adds DXF and PDF." (**97 characters**) | **The same wording.** No variant. Both servers return SVG, ASCII and Plan JSON, and the CLI writes DXF and PDF, before and after HX.1. |
| 2 `docs-site/mcp.md` 3 to 5 | "ArchLang is an open-source language for floor plans, created by [Chan Meng]: you write `.arch` text and compile it to SVG, DXF or PDF with the CLI or the library. The MCP tools return the drawing as SVG, with ASCII and Plan JSON; PNG comes from the local server, not the hosted one." | Add after it: "The hosted server also gives a DXF download link for a plan; PDF comes from the CLI or the playground." |
| 3 `marketplace.json` 12 | "The archlang skill and MCP server: author .arch floor plans, check them with linting and geometric validation, and draw them as SVG (DXF and PDF through the CLI)." | "…and draw them as SVG (DXF by a download link from the hosted server; DXF and PDF through the CLI)." |
| 4 `llms-install.md` 3 to 4 | "ArchLang is a text language for floor plans: the library and the CLI compile `.arch` source to SVG, DXF or PDF, and the MCP tools return SVG, ASCII and Plan JSON (PNG from the local server). Its MCP server gives an agent the tools …" | Add: "The hosted server also returns a DXF download link." |
| 5 `plugins/archlang/README.md` 3 to 4 | Optional: "…turns them into SVG, DXF and PDF drawings with the CLI and checks them. This plugin gives the agent:" | Unchanged. |
| 6 comparison row (`docs-site/floor-plan-tools-for-ai-agents.md` 19) | Optional: put the formats the MCP tools return in the interface cell: "MCP (SVG, ASCII, Plan JSON; …)". | "MCP (local from npm, or hosted at …; the hosted server also returns a DXF download link)". |

**How each "after HX.1" sentence was checked: which servers does the surface cover, and is the sentence true
for each?** Row 1 covers the package, the hosted remote and the local bundle, so it takes no claim that
only one of them satisfies. Row 2 is a page about both servers, and its sentence names the hosted server.
Row 3 describes the Claude plugin, whose manifest (`plugins/archlang/.claude-plugin/plugin.json`, `mcpServers`, lines 20 to 25) declares the hosted server
(`docs/integrations.md`), and its sentence names the hosted server. Row 4 is an install page for both
servers, and its sentence names the hosted server. Row 6 covers the product, and its sentence names the
hosted server. Row 5 does not change. None of them says the local server returns a DXF link.

### 4.3 Constraints per surface

- **`packages/mcp/server.json`.** Version-pinned: the registry accepts a `description` of at most 100
  characters (`packages/mcp/test/lockstep.test.ts:58-59`, `server.test.ts:36`), and a change to any
  `server.json` field needs the shim version bump in `packages/mcp/package.json` and in both `version`
  fields of `server.json` (`.claude/commands/release-check.md`, `.claude/rules/mcp.md`). The bump is made
  by `npm run release:pin` at release, never by hand on a feature PR; the coordinator decides a release (RM-D470).
  The `.mcpb` manifest `description` is copied from it at build time and checked by
  `mcpb-manifest.test.ts`; the MCP registry receives it only on publish. The same string therefore
  describes the npm package, the hosted remote that `server.json` also lists (`remotes`) and the `.mcpb`
  bundle, which runs the local stdio server; that is why it takes one wording that is true for all three.
- **`.claude-plugin/marketplace.json`.** Not generated and not version-pinned (it carries no `version`,
  `test/claude-plugin.test.ts`), but it is in risk tier **high** (`scripts/risk-tier.mjs`:
  `^\.claude-plugin\/`), so it goes in its own small PR. Whether Anthropic's directory re-reads it before
  a resubmission is not determined (`docs/integrations.md`).
- **`docs-site/mcp.md` and `llms-install.md`.** Hand-written; public text, risk tier medium. `llms-install.md`
  is listed in `test/docs-flags.test.ts` (which checks CLI flags it names, not this sentence). No length
  limit found for either.
- **Generated or pinned elsewhere, unchanged by this plan:** `capabilities.md` (generated, changes with
  HX.1), `plugins/*/skills/` (copies, `gen:plugin`), `README.md` 10 and the home title (tests pin them).

### 4.4 Two steps

- **(a) A docs-only PR for the surfaces that are not version-pinned** (card RM9.38), first: `docs-site/mcp.md`,
  `llms-install.md`, and the optional tightenings 5 and 6. The high-tier `.claude-plugin/marketplace.json`
  goes in its own small PR the same day. All use the "true today" wording. No code, no manifest that is
  version-pinned, no release.
- **(b) The pinned manifests at the next release** through `release:pin` (coordinator): `server.json`
  and, through it, the `.mcpb` manifest. The wording is ready in 4.2, row 1: one wording that is true
  today and after HX.1, so it does not depend on whether HX.1 is in that release.
- **What is pushed to an external store and so changes only on a publish or a resubmission:** the MCP
  registry entry (from `server.json`, on the release's publish), the `.mcpb` bundle (built at release),
  the OpenAI directory listing (a ZIP built
  from `plugins/archlang/` and cached at review, `docs/integrations.md`), the awesome-list submissions
  (`docs/seo.md` § 8) and Glama's listing. Step (a) fixes the repository and the sites; those catalogues
  update when their next publish happens.

## 5. Sequence, and what each step unblocks

1. **HX.4 step (a)** (RM9.38, docs only). Unblocks: true public text today; a smaller documentation
   delta for HX.1 (the pages already say what the tools return). It depends on nothing.
2. **HX.1** (RM9.39, about 3 days). Unblocks: a hosted-only user gets a DXF without a session; the
   "after HX.1" sentences on the surfaces that describe the hosted server (4.2, rows 2, 3, 4 and 6); the `resource_link` and `downloadFile` follow-up (open point E);
   the measurement harness and route skeleton HX.2 reuses. Depends on 1 only for the documents.
3. **HX.2 as a time-boxed test** (RM9.40, § 6). Unblocks: a decision on a `/pdf/` route, or a recorded
   reason that PDF stays CLI and playground only.
4. **HX.3 stays parked** (no request is recorded). It wakes only on a request a text reference would not
   answer (ADR 0036, decision 3).
5. **HX.4 step (b)** rides the next release; it does not gate any of the above.

## 6. HX.2 as a time-boxed test

**Question.** Does `pdfkit`'s browser build plus the bundled font run in a Worker inside the CPU limit, and
what does it do to the bundle? Known (2026-11-30): `pdfkit` 0.20.2 ships `js/pdfkit.browser.mjs` (240,873
bytes); the font is `assets/fonts/Roboto-Regular.ttf` (515,100 bytes); the Worker build replaces
`pdfkit` with a module that throws (`packages/mcp-worker/scripts/build.mjs:71-72`); the playground Worker
already imports the same font as a `Data` module (`playground/worker/index.ts:13`); `toPdf` loads the font
through lazy `node:fs` (`src/backends/font.ts`). Not determined: everything about whether it runs.

**Time box: one AI-collaboration day** (RM9.40 is estimated at 0.5, with the box as the ceiling). A scratch
build, not shipped, in `wrangler dev --local`, over `one-room`, `studio`, `courtyard-house`,
`hillside-villa` and the 60 KB plan, the font passed as bytes, nothing added to the product.

**Record:** valid PDF or not (compared with the CLI's bytes for the same plan, which are deterministic,
`src/export/pdf.ts` fixed creation date); CPU p50 and p95 per plan; the change in `dist/worker.js` size and
gzip size.

**Stop condition (the coordinator's proposal; adjustable).** Stop, and record PDF as "CLI and playground
only" in HX.2 and in the wording of HX.4, if any one holds: the browser build does not produce a valid PDF
for the examples within the box; the p95 CPU for any example exceeds 1,000 ms or for the 60 KB plan exceeds
2,500 ms (half of `cpu_ms: 5000`); or the Worker's gzip size grows by more than 1 MiB (the repository
states a platform limit of 10 MiB compressed, ADR 0034, and the hosted Worker was 1,024 KiB gzip on
2026-11-30). If it passes, the next step is a `/pdf/` route like § 1, as its own card. (The playground's PDF is
vector since card RM4.2, backlog U.18.)

### 6.1 Result of the test (RM9.40, 2026-12-25)

**It passes: no stop condition holds.** `toPdf` ran in a Worker under `wrangler dev --local` (wrangler
4.108.0, `nodejs_compat`) with `pdfkit` 0.20.2's `js/pdfkit.browser.mjs` and the font passed as bytes, and
answered a valid PDF for every plan. The build was a scratch one in a temporary directory; nothing of it is
in the repository, and `pdfkit` was added to no package.

| plan | Worker PDF bytes | CLI PDF bytes | same bytes | same objects, decoded | wall p50 ms | wall p95 ms | of which `toPdf` p50 ms |
|---|---:|---:|---|---|---:|---:|---:|
| one-room | 9,092 | 9,059 | no | yes | 27 | 40 | 21 |
| studio | 14,798 | 14,311 | no | yes | 33 | 37 | 23 |
| courtyard-house | 27,616 | 26,320 | no | yes | 46 | 67 | 34 |
| hillside-villa, level 1 | 35,240 | 33,469 | no | yes | 60 | 79 | 40 |
| hillside-villa, level 2 | 26,510 | 25,264 | no | yes | 54 | 87 | 32 |
| 60 KB synthetic (963 rooms) | 30,502 | 28,993 | no | yes | 330 | 432 | 71 |

- **Valid, and not the CLI's bytes.** `pdfinfo` reads each file (one page, creation date 1970). Every
  object and every stream, once inflated, equals the CLI's (read with pypdf 6.21.4), as do the trailer
  `/ID`, the text `pdftotext` extracts and a 1,600-pixel `pdftoppm` raster. Only the compressed bytes
  differ: the browser build deflates with `fflate`, the Node build with `zlib`. A `/pdf/` route could
  therefore not promise "the file the CLI writes" byte for byte as `/dxf/` does; a test would compare the
  inflated objects, or the route would state that the bytes differ.
- **Time.** Wall time for one request on this machine, 20 requests a plan, read by the client; the
  stop condition is written in CPU time on the platform, which was not measured. The largest example
  p95 is 87 ms against the 1,000 ms line and the 60 KB plan 432 ms against 2,500 ms; of the 60 KB plan's
  330 ms, 71 ms is `toPdf` and the rest is the compile a `/svg/` miss also pays.
- **Size.** Measured on the scratch Worker (the core, the link codec and the route, minified): 1,889,973
  bytes, 671,511 gzip without `pdfkit`; 2,431,270 and 888,172 with it and its dependencies (+541,297,
  +216,661 gzip); 3,118,428 and 1,202,211 with the font inlined as base64 as well. The whole growth is
  +1,228,455 bytes and +530,700 gzip (518 KiB), against the 1 MiB line. Imported as a `Data` module, as the
  playground does, the font would cost its 515,100 bytes (261,231 gzip) in place of the base64 text; that
  form was not built. The hosted Worker measured 1,363,935 bytes gzip on this branch.

**What the scratch build had to change, and a route would have to do properly:**

1. **The core has no way to take the font as bytes.** `bundledFontPath()` and `fontCoverage()`
   (`src/backends/font.ts`) read `node:fs`, and `toPdf` registers a path. The test replaced three places in
   the built core. A route needs a seam for the bytes in the core, which is a core change with its own
   byte-identity law.
2. **`pdfkit.browser.mjs` fails to load in a bundled Worker.** Its top level runs
   `new URL('./data/sRGB_IEC61966_2_1.icc', import.meta.url)`, which throws `Invalid URL string` there;
   the core's `catch` reports that as "needs the optional dependency 'pdfkit'". The test replaced the
   expression with a string (the profile is read only for PDF/A output).
3. **The browser build has no standard font.** `new PDFDocument()` opens Helvetica and throws until
   `registerStdFonts()` is called with `pdfkit/js/standard-fonts/Helvetica.mjs` (6,173 bytes). With it
   registered the font numbering equals the CLI's.

**Not tested:** a deployed Worker and its CPU time; a plan with CJK text (the optional CJK face is an
11 MB package and is not in the Worker, so such a plan would report missing glyphs); a sheet-sized or
hatched plan beyond these five; memory; `pdfkit.node.mjs` under `nodejs_compat`.

**Next step, if the owner wants it:** a `/pdf/` route as its own card, after the font seam in item 1. Until
a route ships, PDF stays CLI and playground only, and no public text changes.

## 7. What this plan does not touch

- ADR 0036's decisions 1 to 3, and HX.3.
- Any release, any deploy, the version of `packages/mcp`, `server.json`, `plugin.json` or any generated
  file. This PR is planning documents only.
