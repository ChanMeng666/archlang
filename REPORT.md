# Local MCP and CLI audit

Base `10a7d3bc9083014d91edd401111dfebcfe036de6`, Linux, Node 24.22.3. Tests use the built npm stdio server and the checkout's CLI dispatcher. No Worker, network requests from the tools, or URL visits. All paths below are relative to the repository root. Commands use `archlang` to mean `node dist/cli.js`. JSON excerpts show only the relevant fields.

Run `npm ci --no-audit --no-fund`, `npm run build` and `npm run build --workspace packages/mcp`. Then run the scripts below. **81 distinct .arch inputs, 11 with confirmed findings** in the targeted calls below. The shared matrix covers 63 (`entrance`, `single`, `empty`, `unassigned`, `assigned`, `shortComment`, `comment`, `partial` and `upper` are witnesses). Four comment-padded variants exercise byte boundaries, of which two expose the documentation gap C3. Four title-padded inputs test the independent response cap. The shipped examples and tutorial checks add ten distinct source strings. Neither set added any witnesses. These counts include malformed and zero-byte input, exclude source-free calls, and describe this corpus only. There are 39 fixed cases including zero bytes, whitespace, a valid empty plan, parse and resolution errors, overlap, expectations, imports, loops, CRLF with a BOM, and storeys. Another 24 rectangles or pairs use an LCG seeded with 36. Repeated calls, controls and edits produced from the inputs do not add drawings.

- `node --import tsx report/matrix.mjs --details` makes 1,523 calls and 1,569 CLI runs. It runs all 16 source tools on every input and checks the two source-free tools separately against all 342 catalogue codes and 37 topics. It also reads the topic resources and the six context resources locally. All code entries and topic responses matched. Nine proposed openings and one loop compiled after insertion. All successful default SVG pages matched CLI bytes. The 24 generated first-room areas matched width × depth ÷ 1,000,000.
- `node --import tsx report/guards.mjs` checks graph results, misspellings and scoring. `node --import tsx report/contracts.mjs` checks optional fields and format behavior. The scripts compare decoded results, verify input and rewrite hashes, collect CLI exit codes and search replies for path markers without printing any paths. No local path surfaced in this normal installation.
- `node --import tsx report/examples.mjs` runs all 18 examples directly from `tools/list` and checks the advertised example fields and CLI verdicts. Sixteen succeed. The other two demonstrate strict warnings (`validate`) and a changed lock (`impact`), both CLI exit 2. The `reference` starter compiles, describes and passes strict validation before and after `finish`. The wrapped `explain` example reproduces `E_ROOM_SIZE` and its correction compiles. Wrong types give SDK errors for every tool. With no arguments, 16 give SDK errors and `compile` and `reference` return JSON argument refusals.
- `node --import tsx report/arguments.mjs` checks 39 paired argument cases plus malformed Plan JSON, topic limits (8 accepted, 9 refused), unknown codes, absent IDs and parameter edits. Suggested `L-1/a` and `L1/a` disambiguate repeated IDs. Following the parameter refusal and then reversing the edit restores the source. Unsafe fix results and both finish modes agree in the targeted checks.
- `node --import tsx report/formats.mjs` compares 112 TXT or Plan JSON page outputs. All matched. The 41 round trips without reported losses preserved the SVG. PNG defaults to width 1,600 on C1. Widths 1 and 4,097 became 256 and 4,096. The tall room below produced 1,268 × 4,094. Image bytes matched CLI at the effective sizes. A 64-character accessibility prefix worked on both clients, 65 gave an SDK error and CLI exit 0.
- `node --import tsx report/responses.mjs` checks output limits separately from source size. A one-room plan with JSON-escaped title characters produces a compact CLI tree of exactly 4,194,304 bytes. MCP returns the same tree. One more byte gives MCP `error_kind:"source"` without an AST while CLI still succeeds. The two wider controls produce trees of 4,170,357 and 4,200,357 bytes. Both clients stop their edits at `step-limit`. For a long absent lock on C1, MCP keeps `lock-unchecked` and names the cap in a 245-byte refusal. In-process CLI returns the same reason with 7,702,125 compact bytes, exit 2. This check bypasses the operating system's argument length limit.
- `report/local.mjs` starts `node packages/mcp/dist/server.js` via the SDK. It calls `runCli` with captured streams, stdin or a private temporary file under `report/` removed on exit. The matrix prints one-sided fields and deltas. It compares common diagnostic fields including code, location, hint and fix after removing CLI stage labels. It skips CLI delivery metadata, diff and summary, checks output pages separately and uses `--dry-run` for `finish` and `fix`.

## Deduplication

I checked [the roadmap cards](docs/plans/product-roadmap/cards.md) at the base above, including completed entries. A single cause affecting two formats counts once. A documentation error on both clients counts once. P1 indicates a wrong decision or loss of plan data, P2 an incorrect result with a workaround, P3 a misleading description or missing hint. Each finding names the nearest related card.

## Confirmed findings

Eleven distinct findings after deduplication. One P1, three P2 and seven P3. G1 and G4 affect both clients. C7 concerns the CLI. C4 requires a simulated incomplete local installation.

### P1 · G1 · An impossible requested connection passes strict validation

Run `node --import tsx report/guards.mjs`. The one-room version below keeps strict lint clean, so the graph alone decides the result.

```arch
plan "P" { wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close } room id=a at (0,0) size 3000x3000 door on a.top at center width 900 }
```

Call `validate` with that source, `strict:true` and `graph:{"a":["a"]}`. Put `{"a":["a"]}` in `graph.json` and run `archlang validate plan.arch --strict --graph graph.json --json`. Both give

```json
{"ok":true,"graph":{"ok":true,"missing_rooms":[],"missing_connections":[],"extra_connections":[]},"next":null}
```

CLI exits 0. The same happens for `{"a":["Room"]}`, where the type resolves to the same room. The control `{"a":["b"]}` fails with `missing_rooms:["b"]`, exit 2. The plan has zero interior connections. Its only door joins `["exterior","a"]` and `describe.input_graph` is `{"a":[]}`. The request specifies one connection. The [CLI reference](docs/cli-reference.md#archlang-validate) and the tool both say “A mismatch or shared label fails the check.” Expect a failed check or explicit invalid-graph refusal when both ends resolve to the same room.

Location — `packages/mcp/src/tools.ts` → `registerTools` → `validate` and `src/cli/commands-analyze.ts` → `loadGraphCheck` share `src/plan-json/check-graph.ts` → `checkGraph`. Its local `addEdge` skips equal endpoints for both intended and actual edges. No matching card found. RM9.549 addresses repeated IDs across storeys and RM9.582 covers non-string neighbours.

### P2 · G2 · A typo silently removes a requested lock or strict check

Run `node --import tsx report/guards.mjs`. Use C1's one-room source. Start with `edit`, `room:"a"`, `old:"3000"`, `set:"size.w=3200"`, `expected_hash` from `fmt.source_hash` and **`locks:["a"]`**. The result is `{"ok":true,"locks":{"requested":false},"source":"plan \"P\" { room id=a at (0,0) size 3200x3000 }"}`. No file is written. The correct spelling `lock` instead gives `{"ok":false,"reason":"lock-changed"}`. The room would widen by 200 mm.

```sh
H=$(node dist/cli.js fmt plan.arch --json | node -p 'JSON.parse(require("fs").readFileSync(0)).source_hash')
node dist/cli.js edit plan.arch --room a --set size.w=3200 --old 3000 --expected-hash "$H" --locks a --json
```

CLI exits 3 with ``unknown flag "--locks" for `archlang edit` — did you mean `--lock`?``. The correct spelling exits 2. The same root cause affects `plan "P" {}` with `validate({source,strcit:true})`, returning `{"ok":true,"strict":false}` with `W_EMPTY_PLAN`. `archlang validate plan.arch --strcit --json` exits 3 and suggests `--strict`. With `strict:true` both fail and CLI exits 2.

Expected an argument refusal or a visible unknown-key warning. [The repository's MCP rule](.claude/rules/mcp.md) says a tool “returns an error result for bad arguments” and the edit description says “never drop a lock without asking.” This is a usability risk for a malformed call. The published schema does not explicitly forbid extra keys. The correctly spelled lock works.

Location — `packages/mcp/src/tools.ts` → `registerTools` uses raw shapes. The SDK's `objectFromShape` and `McpServer.validateToolInput` strip the key before the handler runs. CLI `src/cli/run.ts` → `dispatch` checks unknown flags. No matching card found. RM9.548 addresses unknown keys **inside** Plan JSON and two simultaneous source arguments.

### P2 · G3 · A partial fixture schedule claims to cover the whole storey

Run `node --import tsx report/schedules.mjs`. Minimal `plan.arch`

```arch
plan "P" { room id=a at (0,0) size 3000x3000 furniture wc at (500,500) schedule fixtures }
```

Compare `describe({source,select:"schedule_fixtures"})` with the same call plus `room:"a"`. Run `archlang describe plan.arch --select schedule_fixtures --json` with and without `--room a`. The whole list is `[{"family":"wc","count":1}]` on both. Both filtered lists are empty. CLI exits 0. Only MCP adds this scope information

```json
{"schedule_fixtures":[],"scope":{"omitted":{"diagnostics":0},"not_narrowed":["schedule_fixtures"]}}
```

The one WC has no declared owner, so the filtered list is correct per the [fixture schedule rules](docs/language-reference.md#L4594). The [MCP room contract](packages/mcp/README.md#one-room-of-a-plan) says “`scope.omitted` counts the rows `room` left out of each list” and “`scope.not_narrowed` names what still covers the whole storey or plan.” Expect `omitted.schedule_fixtures:1` (one row minus zero), with this list absent from `not_narrowed`. The second witness adds room `b` and places the WC explicitly in it. Filtering to `a` still presents a partial schedule as complete.

Location — `src/describe/select-rooms.ts` → `describeRooms` filters the rows. `packages/mcp/src/tools.ts` → `narrowed` uses `ROOM_LISTS`, which omits this list. No matching card found. AF33 shipped room scope and RM4.2 later added fixture schedules.

### P2 · G4 · Completion one unit past EOF loses the cursor context

Run `node --import tsx report/formats.mjs`. Minimal input is exactly two ASCII bytes, `#x` without a final newline. Call `complete({"source":"#x","at":2})` and repeat with `at:3`.

```sh
printf '#x' | node dist/cli.js complete - --at 2 --json
printf '#x' | node dist/cli.js complete - --at 3 --json
```

Both clients give `{"ok":true,"items":[]}` at 2. At 3 both give 53 items starting with `units`. Both CLI calls exit 0. The complete C1 plan with ` # text` appended gives the same 0 → 53 change at 53 → 54. For the partial statement `plan "P" { furniture b`, 22 → 23 gives 202 fixture items starting with `wc` → 53 general items starting with `units`.

The tool says “An offset past the end answers for the end.” Expect equal item arrays at each pair of offsets. `packages/mcp/src/tools.ts` → `complete` and `src/cli/commands-author.ts` → `cmdComplete` pass the original offset to `src/lsp.ts` → `completion`, which tests it directly against the comment span and passes it to `completionAnchor`. RM9.561 fixed suggestions **inside** comments. This separate out-of-range case also affects a fixture slot. The existing past-end test in `packages/mcp/test/tools.test.ts` checks only the response shape. No exact duplicate found.

### P3 · C1 · Accessibility silently has no effect on two formats

Run `node --import tsx report/contracts.mjs`. The minimal `plan.arch` used for both formats is

```arch
plan "P" { room id=a at (0,0) size 3000x3000 }
```

Call `compile` with this source, `format:"txt"` or `"png"`, then repeat with `accessible:true`. Compare `archlang compile plan.arch -f txt -o -` with the same command plus `--accessible`, then repeat with `-f png`. The script compares each format against its own control, including the decoded image digest and the CLI output bytes.

Both MCP calls with the flag return `{"ok":true,"diagnostics":[]}` with the same content as their controls. Both CLI pairs exit 0 with identical bytes. The [MCP README](packages/mcp/README.md#what-compiles-accessible-and-annotate-do-here) says “An argument that would do nothing is refused with `error_kind:"arguments"`” and explicitly allows `annotate` on text. It gives no such exception for `accessible`. Expect an argument refusal under that rule or an explicit exception for both formats. The tool schema already describes this as SVG metadata.

Location — `packages/mcp/src/tools.ts`, `registerTools` → `compile`, checks `accessible` only for JSON. CLI counterpart — `src/cli/io.ts`, `refuseJsonDrawingFlags`. No matching card found. RM9.643 covers the JSON combination, as recorded in `CHANGELOG.md`.

### P3 · C2 · A spelling suggestion is optional in a reference refusal

Run `node --import tsx report/contracts.mjs`. There is no `.arch` argument. Call `reference({"topics":["zzzzz"]})` and `archlang context --for zzzzz --json`. Both give `{"ok":false,"reason":"unknown","unknown":[{"topic":"zzzzz"}]}`, 37 available topics and a hint listing them. CLI exits 3. The control `dooor` gets `{"topic":"dooor","did_you_mean":"door"}`.

The tool promises “the nearest spelling in `unknown[].did_you_mean`” and the [README](packages/mcp/README.md#tools) says “every topic and the nearest spelling.” Expect the description to mark that key optional, as the CLI help says “suggest close matches.” A caller cannot index it unconditionally. `packages/mcp/src/tools.ts` → `registerTools` → `reference` forwards `src/spec-reference.ts` → `lookupReference`, which omits the key when `closest` returns null. No matching card found. RM9.194 already covers the related wording about counting **distinct** topics. Nine copies of `room` correctly count as one.

### P3 · C3 · The tool descriptions omit the preflight refusal shape

Run `node --import tsx report/limits.mjs`. For each boundary start with C1's one-room source and append ` #庭` and ASCII spaces to reach the stated UTF-8 length. The script's `padded(n)` constructs the exact `.arch` without changing the drawing. No large file is checked in.

- At 4,194,305 bytes, `fmt({source})` returns `{"ok":false,"error_kind":"arguments","argument":"source"}` with `E_INPUT_TOO_LARGE`, `error` and `source_hash`. No `parsed`, `refusal`, `formatted`, `changed` or `output_hash`. The `fmt` tool says “On refusal, `ok` and `parsed` are false, `error_kind` is \"source\", `formatted` holds the unchanged input”. That describes formatter refusals only. `archlang fmt large.arch --json` exits 0 and formats the same input.
- At 1,048,577 bytes, `link({source})` and `archlang link large.arch --json` return `ok:false`, `error_kind:"arguments"`, `E_INPUT_TOO_LARGE` and no URLs. CLI exits 2. At 1,048,576 bytes both succeed and report `bytes:1091`. The tool's “A plan that does not compile still gets links” and its environment-failure caveat omit this lower limit. The [README](packages/mcp/README.md#tools) explicitly documents both caps. Its general statement “Every tool's description says which of these it returns” does not hold here.

Expect the tool descriptions to distinguish input refusals from normal source failures and to name the lower share limit. Keep the actual caps and short errors. Location — `packages/mcp/src/tools.ts` → `registerTools`, `hashingGuarded`, `oversizePlan` and `link`. CLI counterparts — `cmdFmt` and `cmdLink`. RM9.159 and RM9.643 cover enforcement, which works. No matching card found for the descriptions.

All 16 source tools returned `E_INPUT_TOO_LARGE` for the 4 MiB + 1 input. At this size 14 CLI counterparts exited 0, `edit` exited 2 with its independent `step-limit` and `link` exited 2. `compile` accepted exactly 4 MiB both as text and compact Plan JSON, and refused the next byte. Oversized `impact.against` was named correctly. A succeeding call on the same connection worked.

### P3 · C4 · A missing local link module puts installation paths in the reply

Run `node report/missing-link.mjs` with Node 22.15+ on Linux. It tests the built server in memory. A process-local resolution hook makes just the optional `./link` import resolve to a missing sibling. No installed files move. Minimal input is `plan "P" {}`. A normal `archlang link plan.arch --json` and the unmodified server succeed for this source. The simulated broken installation gives `{"ok":false,"error_kind":"environment"}` with this error excerpt (root redacted)

```text
link could not load @chanmeng666/archlang/link; the core install looks incomplete, reinstall it (Cannot find module '<root>/packages/mcp/dist/absent-link.js' imported from <root>/packages/mcp/dist/server.js)
```

The script prints only `localPath: true, importer: true`. There are zero paths in the input. For the requested local path check, the expected number in the result is zero. The package name and reinstall advice suffice. The README promises the failure category, without a path-redaction guarantee. This is limited to an installation failure on the local shim. No ordinary call reproduced it.

Location — `packages/mcp/src/server.ts` → `loadPlanLinks` includes the first line of Node's `ERR_MODULE_NOT_FOUND` verbatim. The `link` handler in `packages/mcp/src/tools.ts` forwards it. The missing-module test in `packages/mcp/test/tools.test.ts` even expects a path. No matching card found. RM9.18 covers failure categories. The simulated fault reuses `empty` and adds no drawing to the count.

### P3 · C5 · The general multi-storey contract overstates what PNG returns

Run `node --import tsx report/formats.mjs`. C5 and C6 share one witness. The upper label makes it possible to distinguish the images and the diagnostics.

```arch
plan "P" { level 0 { room id=a at (0,0) size 3000x3000 } level 1 { room id=b at (0,0) size 3000x3000 label "B🌲" } }
```

Call `compile({source,format:"png",width:512})` and run `archlang compile plan.arch -f png --width 512 --json`. MCP gives `{"ok":true,"levels":[0,1],"width":512,"height":512,"diagnostics":[]}` plus one image and no `output` or `pages`. CLI exits 0 with `"pages":[{"level":0,"bytes":5552},{"level":1,"bytes":5893}]` and a warning from level 1.

The [README](packages/mcp/README.md#tools) says “A multi-storey plan returns every storey in `pages[]`” and the tool also promises `output` and `pages[]` before its more specific PNG sentence. Expect the general statement to cover SVG, TXT and JSON, and the PNG exception to spell out `levels`, a single image and one render-time check. The image matches CLI `--level 0` byte for byte. Requesting each level separately works.

Location — `packages/mcp/src/tools.ts` → `registerTools` → `compile` returns early through `pngResult`. `packages/mcp/test/tools.test.ts` explicitly expects one image. No matching card found. RM9.643 addresses JSON flags and share links.

### P3 · C6 · A PNG warning loses the storey on the selected page

Use C5's source, script and command, adding `level:1` to the call and `--level 1` to the CLI. Both succeed. CLI exit 0. Both report `W_GLYPH_UNSUPPORTED` for the one U+1F332 on the upper floor. The MCP diagnostic starts `"message":"PNG text has 1 character ..."` and has no `level`. The CLI diagnostic starts `"message":"Level 1: PNG text has 1 character ..."` and has `"level":1`.

The [language reference](docs/language-reference.md#L5259) says “Diagnostics aggregate across storeys and each carries a `level`”. Expect the warning itself to carry `level:1`. The top-level MCP result identifies the requested page, so callers can recover it if they retain the envelope. `packages/mcp/src/tools.ts` → `pngResult` collects raw warnings. `src/cli/serialize.ts` → `collectInto` adds the page. No matching card found. RM9.161 concerned hosted diagnostic wording.

### P3 · C7 · Empty filters after splitting are accepted only on the CLI

Run `node --import tsx report/arguments.mjs`. Use C1's one-room `plan.arch`. Compare `describe({source,room:","})` and `describe({source,select:" "})` to

```sh
node dist/cli.js describe plan.arch --room "," --json
node dist/cli.js describe plan.arch --select " " --json
```

MCP gives `ok:false`, `error_kind:"arguments"` and respectively “`room` names no room: give one id, or several with commas” and “`select` names no field: give one, or several with commas”. CLI exits 0 twice, returning `{"ok":true,"rooms":[],"selected_rooms":[],"filtered":true}` and `{"ok":true,"plan":"P","units":"mm","diagnostics":[]}`. The literal empty string `--room ""` gives CLI exit 3 and `error: --room needs a value`.

Each input contains zero names after splitting and trimming. The [MCP contract](packages/mcp/README.md#one-room-of-a-plan) says “an empty `room` or `select` are `ok:false` with `error_kind:"arguments"`.” MCP follows it. Expect CLI usage error 3 for the same empty selection, consistent with its literal empty value and the comment in `cmdDescribe` about avoiding silently empty results. This is a CLI-side parity gap.

Location — `src/cli/commands-analyze.ts` → `csv` and `cmdDescribe` pass an empty array to `describeRooms` or `describeKeys` in `src/describe/select-rooms.ts` and `src/describe/select-keys.ts`. MCP `packages/mcp/src/tools.ts` → `names`, `narrowed` and `selectRefusal` check for zero names. No matching card found. AF33 covers MCP room scope.

## Unconfirmed and intentional differences

- For `plan "P" { room id=a at (0,0) size 3000x40000 }`, `compile` with `strict:true` and `archlang compile plan.arch --strict --json` both fail (CLI 2). Only MCP adds `overprint.subject.text:"120.0 m²"` to `W_ANNOTATION_OVERLAP`. The room is 3 × 40 = 120 m². The rest of this diagnostic matches exactly. `toJsonWithRule` includes `diagnosticOverprint` while CLI `cmdCompile` requests `rule` alone. I found no promise of this extra field on strict CLI compile.

- Nine inputs failed resolution. For the zero-byte file and `brief.json` containing `{}`, `archlang score plan.arch --brief brief.json --json` exits 0 with `{"ok":false,"score":1}`. MCP gives `error_kind:"source"`, two `E_PARSE` diagnostics and no score, as its description requires. With a valid C1 plan and `{"roomDimensions":[{"room":"a","widthMm":{"min":3100,"source":"at least 3100 mm"}}]}`, both score 0. Only CLI score and both validation reports expose `measures` showing 3,000 − 3,100 = −100 mm. See `src/cli/commands-analyze.ts` → `cmdScore` and `packages/mcp/src/tools.ts` → `score`. RM9.504 explicitly asked for measures on MCP **validate**. The score tool makes no such promise.
- For the same empty file, `archlang repair plan.arch --json` returns `ok:true`, an unresolved plan and exit 0. MCP returns the unchanged text, `ok:false`, `error_kind:"source"` and both parse errors. This CLI exception is documented in [What's new](docs/whats-new.md#L700) and RM9.197. `cmdRepair` in `src/cli/commands-author.ts` returns before compilation in JSON mode. `fix` carries remaining errors as diagnostics on MCP and unresolved codes on CLI. The import refusal in CLI `cmdEdit` deliberately suppresses diagnostics from the file-free resolver.
- `lint` omits the CLI coverage block, and `validate` omits CLI stage labels, summary and keep rows. The MCP descriptions do not promise those fields. On C1, `validate` with `taste:"generic"` and `archlang validate plan.arch --taste generic --json` both give `next.code:"W_ROOM_DISCONNECTED"` without a separate taste score. The README wording “add ... a taste score” could suggest that one is returned. The tool's parameter explicitly describes ranking `next`, so this remains a wording question.
- On C5's input, `describe` for room `b` on level 0 correctly fails in both clients. MCP points to level 1 and CLI exit 3 suggests `a`. For a misspelled profile `residential-basi`, CLI suggests `residential-basic` and MCP lists the choices. A malformed `expected_hash:"bad"` in G2's edit with no lock gets MCP `changed-draft` and CLI usage error 3. With a well-formed stale hash CLI returns 4 and `E_STALE_SOURCE`. Both protect the draft.
- For `plan "P" { let W = 3000` followed on the next line by `room id=a at (0,0) size W x 3000 }`, `impact` with `set:"W=0"` gives MCP `ok:false` and `error_kind:"arguments"`. `archlang impact plan.arch --set W=0 --json` gives `ok:false` and exit 0. CLI `cmdImpact` in `src/cli/commands-analyze.ts` explicitly bases this exit on a failed lock. The exit semantics for an unresolved proposal deserve clarification.
- With `plan_json:{}` and `printf '{}' | node dist/cli.js compile - --from-json --json`, both clients accept the empty object with `W_EMPTY_PLAN` (CLI 0). [The JSON schema](schemas/plan.schema.json#L7) requires five root keys. The comment at `src/plan-json/from-json.ts:365` explicitly permits absent root arrays. This looks like a permissive reader. Both refuse `{"rooms":"bad"}` with `E_JSON_SCHEMA` (CLI 2).
