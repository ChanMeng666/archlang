# Testing & verification

What runs where, what to do when a guard goes red, and how to add a test. Contributor
documentation — not published to the docs site. Each guard's own header comment and failure message
say what it enforces; this file does not inventory them.

## 1. Tiers

**Local.**

| Command | Notes |
|---|---|
| `npm run check:quick` | the local pre-push check: Biome, the typecheck the changes need, `check:drift` and the nearest tests (by import distance, `--max` 20) for the files the branch changed, plus extras outside `--max`: the five cheap whole-tree guards every change runs (`ALWAYS_GUARDS`, at most 10 recorded seconds), the source-tree scanners a change wakes, the tests named after a changed module and the reachable corpus pins (`--pins`, representatives of distinct checks first, cheapest first within each group), each under its own cap, the tests that `src/manifest.ts`, the catalogue, a lint rule, a stair's reading, a `describe` fact, a browser test file, the package root, the error value's files or the MCP servers' text has reddened in CI (`WAKE_RULES`, uncapped), and the text guards `lint-fix-texts`, `opaque-literal-guard` and `docs-flags`, uncapped, each only on its own inputs: the guard-read and fix-text triggers derived from the files' text, the catalogue, fix-producers, IndexNow and `.gitleaksignore` triggers named paths (`docs/agents/commands.md` § Non-obvious scripts); and the tests with hand-written expectations the change reaches (`handTests`: each changed module's nearest named test always, then at most 60 recorded seconds of the others; the rest are named at the end as not run); and the tests named after [what the change is about](#tests-named-after-what-a-change-is-about). It selects [offline tool checks](#offline-tool-checks) from their inputs. It also names each added line the nightly secret scan is likely to report, a name with `access`, `key` or `token` beside 64 hex digits, and fails nothing on it (`scripts/digest-rows.mjs`). A change under `src/` also runs the offline golden gate, `eval:ci` (about 3 s; it writes nothing here). A test file the branch changed fails it when one of its tests takes over 1.5 s under the default limit, or half or more of a limit it was given (`scripts/slow-tests-reporter.mjs`). A change to the core's geometry or to `packages/archlang-3d/src/` runs the 3D package's pins it can move (`pins3d`, at most 100 recorded seconds, the rest named at the end). Where a typecheck reads `dist/`, one built from another `src/` is refused at once: run `npm run build`. Every step runs even when an earlier one failed, and the failures are listed together. `-- --only <test file>...` runs just those files, to show a new test red without its fix; it is not the gate. Usually a few minutes (`lint-fix-texts` alone takes about a minute); not merge evidence |
| `npm run check` | typecheck (`src/` only) + Biome + `check:test-wiring` + `npm test`. CI's floor; not run locally |
| `npm run check:drift` | every generator re-run and byte-compared. Separate from `check`; its own CI gate |
| `npm run typecheck:all` | the only typecheck of `test/`, `eval/`, `dataset/`, `scripts/`, `bench/` and the workspaces. `npm run build` first |
| `npm run docs:build` | the only thing that compiles the VitePress site |
| `npm run e2e:playground` / `e2e:docs` | Playwright against the BUILT site: `npm run build && npm run playground:build:only` (or `docs:build:only`) first |
| `npm run check:dxf` | the DXF through ezdxf, an independent reader (`e2e/dxf_check.py`, `scripts/check-dxf.ts`): blocks and dimensions exploded back to the flat file, with an audit that has nothing to fix; then every page of every example and showcase plan read back as a strict CAD reader takes it (`e2e/dxf_readback.py`, below). Skips loudly with no reader, fails under `CI`. Set `ARCHLANG_DXF_PYTHON` to a Python with `e2e/requirements.txt` installed (`e2e/requirements-render.txt` for the local-only render); `-- --report <dir>` names the report directory |
| `npm run eval:ci` / `eval:fidelity` | offline eval gates; separate corpora, never compared. `eval:ci` fails only on a regression against `eval/judge-fixture.json`, never because a golden recorded as failing still fails |
| `node scripts/compat-check.mjs` (`test/release-compat.test.ts`) | this checkout against the LAST PUBLISHED core and MCP shim (`npm pack <pkg>@latest`, cached in `node_modules/.cache/archlang-compat/`): public types (`dist/index.d.ts` of the tarball vs `src/index.ts`), every MCP tool's `inputSchema` and `outputSchema`, the Plan JSON schema, the `ERROR_CODES` set. Types by variance: what a caller builds (a parameter, an input type: one named `…Options`/`…Opts`/`…Input`/`…Params` or taken by an exported function) may only widen, what it reads (a return, any other type, a constant) may only narrow, and each finding prints the classification it used. A union of literals, an `as const` list and a tagged union (object variants told apart by a discriminant: a property every variant has with its own literal type, such as `kind`, refined by a second one where variants share a value) are enum-like sets in BOTH roles: a member may be added (a minor release, such as a new element kind; an exhaustive `switch` must handle unknown members), never removed (`enum member removed`, `variant removed`); a variant on both sides keeps the strict variance of its role. A union is read as tagged only as a type alias or an object member's type, spelled out member by member; one that is not cleanly discriminated, one in a function's parameter or return, and one that names another union (`Expr \| undefined`) are compared as printed. A constant typed by a mapped type whose keys come from a literal union (`Record<K, V>`, also under `Readonly<…>` or `Partial<…>`) is read one member per key, like an `as const` object: a key may be added, never removed, and its declared literal member types are compared; `Readonly<{ … }>` (`Object.freeze`) and `Readonly<SomeInterface>` are compared as printed. Schemas and codes are additive-only. The schema check covers tightened bounds, `format`, closing `additionalProperties`, property dependencies (`dependentRequired` and `dependentSchemas`) and new or changed `anyOf` rules. For Plan JSON and MCP inputs it accepts proven widenings such as optional decimal parts on digit runs. Removing `anyOf` is always reported. MCP outputs keep strict pattern and type checks and compare existing `anyOf` branches by position. The check names changes it cannot prove safe, including changes to conditionals, `not`, `oneOf`, `allOf`, `$ref`, `const`, `items: false` and `uniqueItems`. Not compared: generic constraints, `readonly`, and a single literal on both sides of a constant not keyed by a set (its own value, or an inferred `as const` object's member). The published shim is exercised against the repo's current zod and MCP SDK; after a major bump of either, pin the old versions in the compat cache (card). Needs the npm registry: skips loudly offline, fails under `CI`. A deliberate break passes only with a waiver under CHANGELOG's `## [Unreleased]`: `BREAKING: <surface>: item, item` (`public-types`, `mcp-schemas`, `plan-schema`, `error-codes`; an export, tool, code or schema path) or `BREAKING: <surface> (all)`; prose naming a thing waives nothing. `--against <core> --against-mcp <shim>` compares an older pair |
| `npm run test:coverage` | report-only v8 coverage over `src/`; no thresholds, nothing fails on a number. Runs nightly (`nightly.yml` `coverage`, three shards merged by `coverage-report`), not on PRs |
| Nightly mutants (report-only): `node scripts/mutants.mjs` | a seeded sample of mutation sites (40 a night, seed the UTC date) in `src/num-format.ts` and `src/expr.ts`, each run against its nearest tests (`nightly.yml` `mutants`; the operators and verdicts are in the script's header; `--dry-run` lists the sample and runs nothing). A survivor becomes either a new test or an allow-list row with a reason (`test/mutants.allow.json`); never gates merge. It rewrites the target files in place, restores them byte for byte, and refuses a target with uncommitted changes; it starts no run past `--budget-minutes` (85 nightly) and rewrites its report after every mutant, so a cancelled night keeps its verdicts |

**Public types and sample warnings in the quick gate.** Outside `--max`, a change to a TypeScript
file reachable from `src/index.ts`, including through type re-exports, selects both `public-surface`
and `release-compat`. The former also reads `docs/agents/public-surface.md`. The latter also follows
its own imports, including the MCP tools.

Changes to lint, finish, repair or their runtime imports always select the playground samples,
`cli-transform`, `tools-extend-without-fork` and `tools-reusable-parts`. The gate also finds tests
that read published inputs (including `dataset/`) directly or through test helpers and check for
no warnings. It recognises multiline assertions, a variable holding the lint result, successful
strict validation and recipe replays. Editing a sample itself triggers its group, such as one
tool's recipes. This file-level scan can pair an example with an assertion about another plan
or miss a new way of asserting cleanliness.

The public surface and sample checks share **80 recorded seconds** outside `--max`. The five
regressions took 61.5 seconds combined on Linux. Multiplying by the gate's 1.3 calibration factor
and rounding up gives 80. When triggered, they run even if estimates rise past that budget.
The remaining seconds buy the cheapest other readers first. The gate uses `test/.durations.json`
with local measurements for missing rows and a floor for the underestimated extension recipe.
These are worker estimates. Collection, concurrency and other gate steps affect elapsed time.
`npm run check:quick -- --list` and the gate name each omitted reader that no other rule selects.
CI runs them all. The separate 60-second hand-written budget gives known links such as the
refusal step table in `af9-fixes` priority over cheaper import walkers.

### Tests of how `src/` is put together

Some tests read the sources themselves: they scan `src/`, walk its imports or ask the TypeScript checker. Any module can
redden one, and no import leads to it. After a change to code under `src/` the gate runs every such test in `test/` that
costs up to 8 recorded seconds, outside all slots and budgets (`structureTests` in `scripts/gate-select.mjs`). It
recognises them by what their text does, so a new one needs no entry anywhere. One with no recorded time runs too, and a
dearer one that no other rule runs is named at the end as not run.

### Tests named after what a change is about

A file's own name does not always lead to its tests. Two rules in `scripts/gate-select.mjs` run after every other one,
so they only add files:

- **The folder** (`folderTests`). A change under `src/plan-json/` runs the reachable tests named `plan-json-*`, then the
  ones that hold that name, within 80 recorded seconds for each folder.
- **The changed lines** (`lineTests`). `src/ir.ts` holds many subjects. The gate reads the words of the diff, three
  lines of context included, and matches them to the first word of test names: an edit in a block about plugins runs
  `plugin-*`. A word counts by its share of one file's change. It is a subject when it has six letters or more and
  starts 2 to 12 test names. All subjects together have 50 recorded seconds.

What does not fit is named at the end as not run. In a batch of 60 or more source files the 50 seconds can go to other
subjects. A family that starts with a common word (`lint`, `cli`), or a failure in a table no test name mentions, is
still CI's to find.

**The DXF in other CAD programs.** The read-back half of `check:dxf` proves, for every page, that
ezdxf reads the file strictly and its audit has nothing to fix, that `recover` finds no error, that
every LAYER carries a lineweight (group 370) a DXF accepts (`-3`, default, only on `0` and
`Defpoints`), that the LAYER table declares `0` and every layer an entity names, that `$LWDISPLAY` is
1, and that every pattern HATCH carries its definition lines (group 78 above 0, which a reader with no
pattern library needs to draw anything) and a lineweight of its own. A hatch may go by name alone
only on a page the driver names as expected to hold one (a drawing kilometres across, which the
read-back includes), and only when its definition, recomputed from ezdxf's own pattern table at the
hatch's scale and angle, would write a length past `MODEL_RANGE_MM`; anywhere else it fails, whatever
its scale says. It reads the tables from the file's own groups, because ezdxf adds a missing layer `0`
on load. Before trusting a green it plants each failure it looks for (an audit fix, in the file and in
the flat file; a layer with no 370; a pattern HATCH with no definition lines, also with a scale past the
range; a pattern HATCH by name alone on the one page that may hold one, though its definition fits the
range; a pattern HATCH with no 370 of its own; a pattern HATCH a thousand times too fine; an entity on
an undeclared layer; no layer `0`; `$LWDISPLAY` 0; a lost and a moved INSERT), and each must be refused
with its own message.

**DXF measurements.** The reader checks each storey's model space before audit. Both the file and
ezdxf must report AC1015 and millimetres (`$INSUNITS` 4). The AC1027 test changes the header to
detect a version change. It makes no claim about opening or saving newer drawings in a CAD program.
`scripts/dxf-expectations.ts` takes written dimensions from the resolved plan. It reads automatic
dimensions from the final strokes and text, then checks the layout that supplies the CAD parts
against those marks. The reader matches repeated dimensions at their stations and measures
along the dimension line. A positive span whose endpoints coincide at four decimals is counted
but reported as unchecked for length.

With `roomAreas`, match each closed `A-AREA` loop to its room in `describe()` by id and label.
Check that the loop lies in the model XY plane with the normal pointing up. Compare the vertices
in order, reversing Y for CAD. Check each arc's radius and signed sweep.
A circle has two semicircles. The loop area must differ by less than 0.1% from the unrounded
area, including the circular segments or the full circle. Divide mm² by 1,000,000 for the
separate check against the rounded `area_m2`.
The stamp has its own precision and basis. In `scripts/dxf-receiver/partition.arch`, the left outline
is 36 m², its net area is 33.93 m² and the stamp reads 33.9 m². A star marks an outline fallback.

For that drawing, `check:dxf` reads 18 editable dimensions, two loops and one basis note from the
original Scene. Object spread and structured cloning keep only the note of those three. A JSON round
trip loses all three. To recover the geometry, recompile the source and pass the original page Scene
to `toDxf(scene, { roomAreas: true })`. An empty plan has no loops. If the export runs out of steps,
it omits the entire layer, including earlier rooms.

No pattern HATCH may draw more than `MAX_HATCH_SEGMENTS` short lines (`src/export/dxf-patterns.ts`),
counted the writer's way from the file: the lines of each family across the boundary times the dashes
and dots along each (gaps draw nothing). The bound is half the density at which Autodesk Viewer was
seen to leave a hatch out; the writer scales a denser hatch by the smallest whole number that brings it
within. The read-back names each page's densest pattern HATCH.

**The render is local only.** With PyMuPDF and Pillow installed (`e2e/requirements-render.txt`), each
page is drawn by ezdxf's drawing add-on, lineweights absolute, at the plan's scale (`describe()`'s
`scale`; with none, the scale its pens are sized for), to PDF and PNG beside the compiler's SVG in
`index.html` (`-- --report <dir>`, by default `archlang-dxf-report` in the OS temp directory, cleared
before each run). The drawing is for a person to look at; it fails the check only if drawing throws.
PyMuPDF is AGPL-3.0 (or commercial) and bundles MuPDF, and it stays out of CI (owner, 2026-12-07): CI
installs only `e2e/requirements.txt` (wheels only), never imports PyMuPDF and prints `render skipped:
never under CI (its AGPL licence is not cleared for CI)`; locally, without it, the check prints `render
skipped: PyMuPDF not installed (local only; …)`. Either way it checks everything else. The render
strokes a hatch's lines in chunks through ezdxf's undocumented `draw_solid_lines` and `finish_line`;
with an ezdxf that lacks them it says so and draws with the stock backend.

Two readers run only locally, because their licences are not cleared for CI; each is skipped with a
line that says so: when its variable is unset, `*** SKIPPED … is not set (local only, docs/testing.md)
***`, and always under `CI`, `skipped …: local only, never under CI`:

- `ARCHLANG_ODA` names `ODAFileConverter.exe` (the ODA File Converter, AutoCAD's lineage of reader):
  every DXF goes to DWG (ACAD2018) with its audit on, and back to DXF. A missing output or an error
  line in its `.err` file fails (it exits 0 whatever happened); the round trip must keep every layer,
  its lineweight and the count of every entity type in model space. ODA's audit may drop a hatch the
  read-back allowed by name alone; the round trip says so rather than failing.
- `ARCHLANG_ACCORECONSOLE` names `accoreconsole.exe` from Autodesk DWG TrueView (AutoCAD's own engine,
  headless): every DXF is opened and regenerated; exit 0 and `Regenerating model.` pass, anything else
  fails with the lines AutoCAD printed before `Invalid or incomplete DXF input`. A page that opens is
  also plotted by AutoCAD to PDF ("DWG To PDF.pc3", the plan's scale, lineweights on), linked from the
  report. TrueView's console has no AUDIT.

A manual round, not in CI, for a change to the DXF writer: open a few examples' DXF in Autodesk DWG
TrueView (free, Windows), turn on the lineweight display if it is off, look at the walls, hatches and
text, and print one to PDF ("DWG To PDF.pc3", at the plan's scale, lineweights on); open the same
files in Autodesk Viewer (in the browser) and note whether it shows the lineweights and the hatches.
Record what you saw, with the PDF, in the PR.

Locally: `check:quick`, plus `docs:build` for `docs/*.md`; then push. CI never runs the `check`
script itself; it runs its parts, plus `check:drift`, `typecheck:all` and the E2E (Node 22 for the
gating legs). Node 18, Node 20 and Windows run in full on same-repository train, release and
integration code PRs, unproven code pushes to `main` and nightly. The PR's CI green is
the only merge evidence.

**PR** (`ci.yml`, `codeql.yml`) and **nightly** (`nightly.yml`): the job map is the workflow file
itself (`.github/workflows/ci.yml`, its header and each job's comment). Red in nightly's `e2e-prod` means production is
broken or stale, not that a PR is bad.

### Offline tool checks

The test shards in `.github/workflows/ci.yml` run these suites. The 3D pack test also runs
the stair script against both built packages. `check:quick` runs the source check without either
build. The table gives one Linux run per suite on Node 24 with no `dist/`, using
`npm run check:quick -- --only test/tools-<directory>.test.ts` (for the extension, use
`test/author-check.test.ts`). Seconds include Vitest collection. They vary by machine.

| Under `tools/` | Source and data read by the check | Seconds |
|---|---|---:|
| `bed-access/check.mjs` | Core plan resolution, description and door leaves, `passage.mjs`, turning-space categories, `room.arch` | 7.07 |
| `door-widths/check.mjs` | Core description, `example.arch`, `section.json`, the `docs/lessons/entry-route` plans, `examples/two-storey.arch` and inline plans | 7.21 |
| `dishwasher-door/check.mjs` | Core geometry, placement, impact, lint and description, turning-space categories, `example.arch` and inline plans. The exit tests bundle the core entry. | 15.68 |
| `reusable-parts/check.mjs` | Parser, resolution and virtual files, `replay.mjs` and CLI, `parts.json`, `cases.json`, `task.json`, `results.txt`, cabin, guest pair and both plans in `parts/` | 10.66 |
| `stair-elevations/check.mjs` | Core compilation, overrides, description, lint and resolution, 3D adaptation, mesh and sections, `stair.arch` | 3.76 |
| `window-swing/check.mjs` | Core resolution, SVG compilation, Plan JSON, description and lint, `w.arch`, `host.json` and inline plans | 32.92 |
| `extend-without-fork/author_check.mjs` | Public core API, installed host, survey marker, symbol cases and inline examples | 7.88 |
| `mask-to-plan/check_areas.mjs` | CI checks the area calculation via plan conversion, compilation and description on `example/{areas.json,plan.json,plan.arch}`. It does not run the converter or the standalone command. | 7.16 |
| `remodel/check.py` and `check_status.py` | One CLI bundle, Python reconciliation, line and status helpers, `before.arch`, `examples/remodel.arch` and inline plans. Python is optional locally. | 40.72 |

`npm run check:quick -- --list` shows each selected suite, its triggering input or earlier pick,
the unrelated count and any checks left to CI. The gate follows value imports from the
programs and suites, including literal bundle entries, named public re-exports and quoted
fixture paths. Namespace imports can bring in a whole package entry. A newly computed path
can escape this scan. Give a new tool directory a `test/tools-<directory>.test.ts` reader
and import its `check.mjs` there or bundle it as an entry. The wiring test scans the index.

Already selected tests run once. Extra suites use the remaining named-test allowance
(5 files, 50 recorded seconds) and sample allowance (80 recorded seconds), cheapest first.
Each goes into the smaller remainder it fits. For example, the remodel suite costs 72.9
recorded seconds, so a change that already triggers the required sample readers can leave
it to CI. The CI shards and pack test keep their full coverage.

## 2. Goldens and snapshots

| Kind | Where | Update (only after reading the diff) |
|---|---|---|
| vitest snapshots | `test/__snapshots__/*.snap` | `vitest -u` |
| PNG visual goldens | `test/__goldens__/*.png` (`test/visual.test.ts`) | `UPDATE_GOLDENS=1 vitest run test/visual.test.ts` |
| ASCII goldens | `test/__ascii__/*.txt` (`test/ascii.test.ts`) | `ASCII_UPDATE=1 vitest run test/ascii.test.ts` |
| README/docs SVGs | `examples/*.svg` (`test/example-svgs-drift.test.ts`) | `npm run gen:example-svgs`, then look at the drawing |
| 3D pins (Mesh3D, GLB, event table, key-frame pixels) | `packages/archlang-3d/test/`, `e2e/fixtures/` | by hand with the reason in the commit; key frames per `e2e/fixtures/README.md` |

**Policy.** `compile()` is byte-stable, so an unexplained golden change is a regression, not a
snapshot to bless. Justify every changed byte or fix the source; never run an update to make a red
suite green. When a rendering change legitimately moves a PNG golden, pixel-diff it and confirm the
diff's bounding box lands where the geometry changed.

## 3. A guard went red — what now

"Regenerate" and "consciously update the pin" are different actions.

| Guard class | Examples | Red ⇒ |
|---|---|---|
| Generated-artifact drift | `check:drift`, `example-svgs-drift` | run the matching `gen:*` and commit. Never hand-edit |
| Lockstep pins (two copies that cannot share an import) | `site-lockstep`, `brand-assets`, `share-codec` (the three `#z=` ENCODERS, Node zlib, the playground's and the docs widget's `CompressionStream`, and the Node decoder; the browser decoder is one copy, `@chanmeng666/archlang/share`), `level-filename-lockstep`, `docs-level-svgs`, `svg-sanitize` (three copies of the browser SVG sanitiser: `playground/test/svg-sanitize.test.ts`), `workspace-seams` (the 3D package's `world.ts` against `src/cli/io.ts`'s `makeNodeWorld`: one shared case table) | change the OTHER copy; keep the shared case table green. A changed `share-codec` hash breaks every shared link — fix the copy, never re-pin |
| Intentional-friction pins | `packages/mcp/test/lockstep.test.ts` and `editors/vscode/test/lockstep.test.ts` dep range (string `^` + root version) | red on every core release by design: re-pin the range, rebuild, bump the shim (`package.json` + both `server.json` versions). Never relax to a semver check |
| MCP baked resources | `packages/mcp/scripts/check-dist-resources.mjs` | `npm run mcp:build` (`gen:all` first if the repo artifact is stale) |
| VS Code bundle freshness | `editors/vscode/test/stdio.test.ts` | `npm run vscode:build:only` |
| Docs tripwires | `docs-table-pipes`, `docs-fences`, `docs-flags`, `readme-permalink`, `docs-examples-figures`, `docs-page-meta`, `playground-examples-rows` | fix the prose from the tool's answer, never the plan to suit the prose; never widen a killed-claim regex; regenerate a permalink with `scripts/gen-permalink.mjs` |
| Byte-identity digests | `roof-void-byte-identity`, `height-byte-identity`, `iso-byte-identity` (baseline `test/byte-identity-baseline.ts`), `site`, `doors`; the digests several laws read are in `test/corpus-digests/` | a finding to explain before anything is re-measured (see below) |
| The weak `keep` law (K1) | `keep-byte-identity` (baseline `test/keep-byte-identity-baseline.ts`) | a finding to explain. A PR that legitimately moves a hashed output and touches no keep code re-takes the whole table with `npx tsx test/keep-weak-law-gen.ts "<why, on which commit>"`, never by hand, and lists the moved files in its commit message (plan-soundness D24) |
| Work counts | `work-counts` (table `test/tables/work-counts.json`: evaluation steps and drawing units per example and bench plan) | a moved count is an algorithmic change to explain; re-take the table with `npx tsx test/work-counts-gen.ts "<why>"`, never by hand |
| CLI flag matrix / envelope table | `cli-flag-matrix` (table `test/tables/cli-flags-exercised.ts`), `cli-contract` (table `test/tables/cli-envelopes.json`) | a flag without an exercising test, or an envelope that lost a key, is a finding; add the flag's row (the test that passes it, or a `TODO` with the reason), and regenerate the envelope table with `npx tsx test/cli-envelopes-gen.ts "<why>"` (it refuses to drop a key) |
| Message wording | `lint-messages-id-free`, `lint-fix-texts` | a message that quotes an id: name the thing through `src/naming.ts` / `src/lint/element-phrases.ts` and move the id to the `hint`; never add an allowance |
| Stage table | `stages` | a new lint code needs its row in the test's `DECIDED` table (the stage is reviewed with the rule); a red default view means `validate --json` moved beyond its one `stage` key |
| Platform-discriminating | `cli-flush` | a truncated piped output: route the exit through `exitFlushed()` (`src/cli.ts`). It can fail only on Linux, so a green Windows run proves nothing |
| Property tests without a seed | `reroll-findrun-oracle` "generated sources" (a law; ~0.5 % flake) | policy: a NON-VACUITY or "at least one" property is seeded (`fast-check-policy`); a universal law may stay unseeded, and fast-check prints seed + path on a failure. Run counts go through `runs(n)` / `FC_SCALE` (`test/setup/fast-check.ts`): 1 on a PR, 0.25 in `check:quick`, 10 in nightly's `fuzz-deep`. A property with a small limit grows it with the count (`fuzzOptions`, up to 120 s); in the files `fuzz-deep` runs, one with a fixed limit shares its runs out over several tests instead (`fuzzParts`), and the shares add up to the same count (`fast-check-policy`). A lone red is re-run, a repeat is a real defect, and a counterexample becomes a pinned regression case |
| Model-vs-truth gates | `circulation-hand-derived`, `nav-grid-residual`, `joinery-oracle`, `joinery-pipeline` | a real defect. Never re-bless a number, add a tolerance, enlarge a radius or drop an example |
| Fixture symbol snapshots | `fixture-byte-identity` | group 1 (PERMANENT) red is always a bug; groups 2–4 are re-blessable only with each diff explained (scope `-u`, see `docs/agents/gotchas.md`) |
| Handedness and symmetry of the drawing | `glyph-chirality` (the `HANDED` record, the survey `HANDED_ON_MAIN`, the grid `test/handedness-grid-baseline.ts`, the `symmetric` pilots), the D4 sweeps in `glyphs-living`, `glyphs-outdoor` and `glyphs-misc`, `equivariance-scene` | a symbol that GAINED handedness, or a pinned `symmetric` family that stopped mapping onto itself, is a drawing defect: fix the glyph. A handed mark removed as decoration goes in `LOST_HANDEDNESS` with its reason. Never re-measure to green (see below) |
| Playwright flaky | `scripts/playwright-flaky.mjs` (`test/playwright-flaky.test.ts`), the `Flaky tests` step of `e2e-playground-chromium`, `e2e-playground-engines`, `e2e-docs-shard` and nightly `e2e-prod` | a passed-on-retry case is annotated on the PR and fails nightly; fix the test or the page, never raise `retries`. Seen once and not pinned: `docs-site/e2e/homepage-links.spec.ts` "a sheet shows and opens the SAME plan" timed out twice on #771 (`60601be6`) with `main` green; if it does so again, pin the race first (`docs/agents/gotchas.md`) |
| Property/fuzz | `escape-fuzz`, `fuzz`, `security`, `dataset` | a shrunk counterexample is pinned as a regression case; never delete a pin |
| Public surface | `public-surface` | re-export the named type from `src/index.ts` |
| Release compatibility | `release-compat` | a removed/narrowed input, a widened output, a removed enum member or tagged-union variant, or a key removed from a constant keyed by a set is a breaking change (an added member, variant or key is not): either restore it or add the `BREAKING: <surface>: item` waiver and plan a MAJOR. A finding the check cannot prove compatible (a reshaped member) is for a human to read; never weaken the comparison |

**Recurring Playwright failures.** The advisory nightly job `flaky-issues` runs
`scripts/playwright-flaky-issues.mjs` on this repository's E2E artifacts, excluding fork runs.
A test that passes only on retry in three distinct workflow runs within 14 days gets a
`flaky` issue. Its file, Playwright project and full title identify it. The issue gives the
UTC cutoff date for that snapshot and links to up to 50 recent runs. You can rename the
issue. Keep the hidden case marker in its body so nightly can find and update it.
Nightly warns if it hits the limit of 150 artifact pages or 200 downloads, or if it has
more than 20 issues to write. It skips writes if it cannot finish checking for duplicates.
The production E2E gate still fails on a single retry pass.

Use the linked runs to reproduce the race and add a regression test. Close the issue manually
once the fix has landed and the affected test passes without a retry. Nightly never closes it
automatically. Reopening requires three distinct retry passes after closure in the same rolling
14-day window.

**Red here, green in CI: the tools' versions.** Deflate output depends on the zlib Node was built with. The
nodejs.org builds measured (Linux x64, Node 18 to 26) agree with CI; a Node linked to the system's zlib (often a distribution package) writes other
bytes for the same content. There `share-codec` checks its payloads against that zlib and
`woflv-table-byte-identity` checks the PDF content under the compression; CI always holds the pins (`test/helpers/zlib-bytes.ts`). npm 12 prints
`npm pack --json` as an object, not an array: read it through `test/helpers/npm-pack.ts`. When reporting such a
failure, give `node -p "process.version + ' zlib ' + process.versions.zlib + ' shared ' + process.config.variables.node_shared_zlib"`,
`npm -v`, the platform and the failed assertion.

**Re-measuring a byte-identity digest.** A prose edit to an example can move its digest without a
compiler change: a diagnostic's `span` shifts by the UTF-16 code units added above it. Diff the `lint()` payloads
field by field — if only `span`s moved, uniformly, and the SVG did not, re-measure and record the
reason in the row's comment and the commit message (`test/byte-identity-baseline.ts` § "The evidence a
re-measure needs"; the file's header keeps only the rules). Anything else is a compiler change and must be explained. Copy
the test's own `digest()` body verbatim for the baseline. A new height-authoring example goes in
`AUTHORS_HEIGHT` only. A drawing change moves only the SVG part of a row: prove it by putting the
old SVG back into the new payload and reproducing the old digest, then re-measure the row.

**One digest, one row.** A digest that several laws assert (the same digest function over the same plan)
is one row of `test/corpus-digests/`: a file per digest function, a row per plan, its history in the
comment above it. A law names its rows (`WHOLE.rows([…])`), so an agreed change edits the row and every
law follows; `npm run digest:preview` lists the lines that hold the moved rows, each with its row's name.
A plan that `import`s and is compiled with no World has its own row (`… (no world)`). A pin only one
law holds stays in that law, as does one whose payload differs. `test/corpus-digests.test.ts` fails
when a law writes a shared digest out again, and keeps the blank line between rows that lets two
branches move different plans without a conflict. After an edit to a table run `npm run digest:preview`:
`check:quick` reaches only the 20 nearest of the laws that read it, and says so.

**Re-measuring the handedness baselines** is legitimate only when the instrument changes (the
handedness key in `src/elements/glyph-chirality.ts`), never because a glyph moved. Read both sides
with the same key: `git archive` the baseline tree, patch only that file's key to the new one,
and run `npx tsx test/helpers/handedness-survey.ts <extract>` (add `--grid` for the grid); it prints the
table literal. Record the measured tree and the patch in the baseline's header.

## 4. Adding a test

- **Derive, never retype.** Parse the source of truth (`sync-docs.mjs`'s tuple tables,
  `buildManifest()`, `copy-resources.mjs`); if you parse a literal table, assert its shape too.
- **Anchor on content, not line numbers**, so moving code is free and changing a value is not.
- **A byte-identity law for every new language form**, and a cross-feature test whenever two
  branches edit a shared literal or predicate — with a control case on the identical geometry, so the
  test can tell "it works" from "the check never ran".
- **Find a fixture folder.** `test/DATA.md` lists every data directory under `test/` with its README and readers; a new one is added there (`test/data-manifest.test.ts`).
- **Find the test first, then use the shared helpers.** `test/INDEX.md` (generated; `npm run gen:test-index`) lists,
  per test file, its header's first sentence and what it imports, and per helper what it imports: search it for a
  module's path to find its tests (repeat for each helper line); `npm run gen:test-index -- --unimported` prints the
  modules no test reaches. A new test file starts with a header comment whose first sentence says what it pins
  (the generator fails without one). Do not paste a local copy of what `test/helpers/` provides:
  `corpus.ts` (`corpusFiles()` returns the `.arch` files under `CORPUS_DIRS`; the § 5 sweep adds the Markdown
  fences, via `extractArchBlocks`; `exampleNames()` / `libNames()` the examples, `walkFiles()` the recursive listing), `world.ts` (`worldFor(dir)`, the on-disk World for imports), `digest.ts`
  (`sha256`), `diag.ts` (`codes` / `lintCodes` / `codesOf`), `tmp.ts` (`mkTmp`, `withTmpDir`), `cli.ts` (below).
  A test that needs a different set says why beside it. `test/no-duplicate-helpers.test.ts` fails a new local
  `worldFor`, `createHash("sha256")` or `readdirSync("examples")` unless it is on that file's allow-list.
- **Where shared code lives.** Pure helpers under `test/helpers/`; data tables (plan sources, case lists, decided
  rows) under `test/tables/`; neither is collected (only `*.test.ts` is). A digest several byte-identity laws read
  is a row of `test/corpus-digests/` (§ 3); a digest one law reads stays in that law or in the `test/*baseline*.ts`
  beside it. `scripts/risk-tier.mjs` rates all of these medium (only a `*baseline*.json` is high), so a PR that
  changes a value there says so itself.
- **CLI: run it in-process** with `runArch(args, { input?, cwd? })` from `test/helpers/cli.ts`
  (`{ status, stdout, stderr }`, through `runCli` and a capturing `CliIo`): no child process, so it
  costs milliseconds and coverage sees the commands. `spawnArch` (same shape) is only for what a
  process shows: exit flushing, a real stdin pipe, the exit code reaching the shell, `watch`. Every
  file that starts a CLI process (`spawnArch`, `ARCH_ARGV` or its own spawn) is in
  `test/no-cli-spawn.test.ts`'s allow-list with its reason.
- **MCP: drive the server** through `packages/mcp/test/helpers.ts` (real `Client`, in-memory
  transport); malformed args must return an MCP error result, never throw.
- **VS Code: inject, don't import.** Test handlers in `editors/vscode/src/handlers.ts` with text in,
  LSP payload out; test the artifact in `stdio.test.ts`.
- **Playground: extract the pure part** into a module `playground/test/` can unit-test; real DOM,
  pointer or download belongs in `playground/e2e/`.
- **A missing optional dependency skips visibly locally and fails under `CI`.** A suite must never
  go green having asserted nothing.
- **`@prod`** only for a case that purely navigates, reads and asserts (no downloads, clipboard,
  forms, persisted state or typing). Follow each spec file's stated tagging rule. A `@prod` case
  that depends on a third party (the real jsDelivr core in `docs-site/e2e/arch-plan.spec.ts`) also
  skips unless `E2E_PROD=1`, which the nightly e2e-prod job sets; run it by hand after a release.
- **`@alone`** for a playground case judged by the clock (long tasks): CI runs those after the shard, one at a
  time, because beside other workers they can go red with no fault. A run by hand, where one is allowed, needs the
  same: `--grep=@alone --workers=1`.
- **A new Playwright spec** (playground or docs site) goes in exactly one shard's `specs` list in
  `ci.yml`; `test/e2e-shards.test.ts` fails otherwise. The hosted MCP viewer's specs
  (`packages/mcp-worker/e2e/`) have their own step in the same job, which runs
  all of them; by hand, `npm run mcp-worker:build` first, then `npm run e2e:mcp-viewer`.
- **Docs are scanned too**: every tracked `.md` by `docs-table-pipes`; published pages by
  `docs-fences`; the `DOCS` list in `docs-flags.test.ts` for `arch …` flags. Publishing a page means
  adding it to `sync-docs.mjs`'s `PAGES`, which also enrols it in the smoke test and the docs E2E.
- **Place tests inside `vitest.config.ts`'s include globs** or they never run.

## 5. Ad-hoc sweeps ("did anything move?")

- **Diagnostic locations after a single edit.** `npx tsx scripts/slip-sweep.ts` samples edits
  in clean plans under `examples/` and prints the first diagnostic's coverage, the count and
  whether `archlang fix --dry-run` restored the original bytes. Add `--sample` for the two
  inputs used in `test/slip-sweep.test.ts`. The full report is in the repository at
  `docs/plans/ai-first-language/slip-sweep.md`.
- **Printed text, pasted back.** `npx tsx scripts/paste-sweep.ts` takes the same edits, pastes each fix, quoted
  statement and `suggest` candidate where it points and counts what the plan raises then. `--draws N` takes
  more edits, `--jobs N` runs plans side by side. The report is `docs/plans/ai-first-language/paste-sweep.md`.
- **Prove a sweep can fail before trusting it to pass.** Plant a change (append bytes to one baseline
  file), confirm the sweep names that file, then restore. Pair each file with its own digest (join on
  the name) rather than stripping text.
- **Multi-storey examples emit one SVG per storey**, and `arch compile <f> -o -` is a usage error on
  them — hash every storey, and count storeys, not files.
- **An SVG + `describe()` + `lint()` sweep carries no parse- or resolve-stage diagnostic.** When a
  change can reach the resolver, add `compile().diagnostics` as a fourth payload.
- **The byte-identity sweep** (the "did anything move?" check for a change that must not move a
  plan): hash EACH payload separately per storey and per corpus row — the SVG, `compile().diagnostics`,
  `describe()`, `lint()` with the default ruleset, `lint()` with `profile: "accessibility-advisory"`,
  and the `--overlay circulation` SVG — so a move names the payload that moved. Also compute the
  repo's combined digest, `allStoreysDigestWithDiagnostics` in `test/helpers/byte-identity-digest.ts` (over
  `allStoreysDiagnosticsPayload` in `test/helpers/byte-identity-payload.ts`), which is what the baseline files
  pin. It hashes only: every page's SVG in `pages[]` order, `describe()`, `lint()` (default ruleset)
  and `compile().diagnostics`, joined by single spaces — not the accessibility profile or the
  overlay. Corpus: `examples/` (incl. `lib`), `test/fixtures`, `test/recovery-corpus`, the eval
  goldens, `fidelity-plans` and faults, AND every `arch` fence in `docs/`, README and spec (skills hold none: `test/task-skills.test.ts` bans it).
  The "before" side is a `git archive` of the integration tip, never a rebuilt working tree; plant a
  change first, and cross-check with a differently-shaped second measurement.
- **That corpus is not every plan a digest pins.** Inline plan tables in `test/*.ts` are outside it, and `test/import-module-lets.test.ts` keeps its own table. Evaluation steps and `compile().scene` are payloads too: K1 pins steps. Run every test that hashes output before calling a change byte-identical.
- **`npm run digest:preview` runs the 64-hex digest pins under `test/` and `packages/archlang-3d/test/`, without vitest (optional).** It loads
  each test file whose reach (its local imports, transitively, and the JSON tables they name) holds a
  64-hex literal with `vitest` resolved to a stand-in, so the digest bodies, inline tables and pins are the
  tests' own, and lists each moved row with its pinned and new hex; a table loop reports every row, not the
  first. It does not cover snapshot-pinned laws (`fixture-byte-identity`, `snapshot`, `iso-snapshot`, …;
  it names them) or tests in any other folder. It took 8.7 minutes in one process (one run) and 4.6–6.0 with
  `--jobs 2` (eight runs) on this laptop; `check:quick -- --digests` runs it last. When only comments, types or page text
  changed since the merge base, it runs just the tests that can read such text and says what it left out and why
  (`scripts/digest-preview/unmoved.ts`; `--all` runs everything). It is a preview of CI, not a "before" side: a listed
  row is still a finding to explain.
  Its stand-in's `vi` has `fn`, `spyOn` on an object, `hoisted` and `mocked`, but replaces no module: a test that
  steers one (`vi.mock`) is listed as not run and stays CI's. Keep a digest pin out of such a test.
- **Read the verdict before the replay.** The text report prints the moved rows, pin locations
  and summary first. Then `digest:preview` shows the first differing line for each row as its
  file finishes. It replays only affected files, first in a temporary `git archive` of the merge
  base with `--base` (default `origin/main`) and then here, using the installed dependencies.
  Each file gets two minutes per side. Replay leaves the exit status and test counts alone.
  A clean run needs no archive. `--no-replay` skips this step, as `digest-moves` already
  collects both outputs.
  The preview checks the bytes against both hashes. Long lines show the area around the first
  changed byte. Line endings are escaped, and `<EOF>` marks a missing line. With `--json`,
  replay progress goes to stderr and stdout holds one report in declaration order. Each
  `moved[].difference` holds a one-based `line`, `old` and `new` (null at EOF), or an
  `unavailable` reason such as a stale pin, missing history or a timeout. `--no-replay` omits
  `difference`.
- **Zero corpus movement is not evidence the new path ran.** Instrument it with a counter, show which
  examples reach it, then remove the counter.
- **A clean corpus sweep still misses three kinds of guard** (the first two are not digests, so a clean
  `digest:preview` misses them too); each went red in CI after a clean sweep:
  - laws that assert a coordinate or a verdict rather than a hash (`test/witness-lines.test.ts`
    pins aquarium's corner witness at y 40150 on purpose). Grep the tests for the numbers of each plan
    a change moves, and run the changed and nearest test files (`npm run check:quick -- --max <n>`
    when the default cut leaves a changed test out);
  - laws over plans with an error (`test/error-value-law.test.ts`, AF3: no follow-on diagnostic);
  - tests that compile an example with no World, so its `import` fails and what it imported is
    missing (`examples/museum-wings.arch` in several byte-identity tables). A sweep that resolves
    imports never sees that plan. Sweep once without a World as well.

## 6. Environment notes

- `editors/vscode` tests need the built bundle (`npm run vscode:build:only`); without it they skip.
  In a `.claude/worktrees/*` checkout `wrong-core.test.ts` fails by design — the bundler refuses to
  bundle another checkout's core — so a worktree's test count is not the repo's.
- Node below 21.2 has no `deflate-raw` in Web streams; the `#z=` codec falls back to `#src=`, so
  compressed expectations are capability-gated.
- `test/roof.test.ts`'s PDF export (a dynamic `import("pdfkit")`) can time out under heavy parallel
  load. Do not raise the global `testTimeout` (`docs/backlog.md` 4.10). `npm run test:coverage` alone
  passes 30 s on its command line, because instrumentation slows every test (RM-D308).
- A test that walks all of `examples/` or the corpus in one `it` takes its own limit (`}, 30_000)`, as in
  `test/plan-json-malformed.test.ts`), however fast it is on Linux: a Windows runner is several times slower, and the
  default 5 s was passed there first on `main`. Read each plan once when several laws walk them. No guard reads the
  source for this, since a walk that only reads names is fast and would be named too: `check:quick` measures instead, and
  fails a changed test file whose test takes over 1.5 s with no limit of its own (write `{ timeout: 60_000 }`), or
  half or more of the limit it was given: make that test do less before raising its limit (a Windows runner can take twice Linux's time).
  Property tests run at a quarter of CI's count in the gate (`FC_SCALE` 0.25), so one that takes a quarter of its limit
  here can still reach it in CI. The nightly's
  Windows summary lists tests at 70 % or more of their own limit and those on the default limit past 2.5 s.
  Each coverage shard lists test bodies and `beforeAll`, `afterAll`, `beforeEach` and `afterEach` callbacks
  at 50 % or more of their own limit, timed separately. Both summaries are advisory.
- `npx vitest run --maxWorkers=N` alone errors before any test runs; add `--minWorkers=1`. Under
  heavy load visual/sheet/roof tests can time out: rerun the file alone first.
- `playground/e2e/knobs.spec.ts`'s long-task case (Hillside Villa at 4× CPU, no task over 100 ms) goes red
  now and then on changes that cannot reach it (102–126 ms): rerun the failed job. The fix is card RM9.198;
  never a higher threshold, a lower throttle or retries (a weaker check is the owner's call).
- `scripts/coverage-zero-report.mjs` lists modules at zero coverage; CLI modules appear there because
  `test/cli*.test.ts` spawn the real `arch` in a child process.
