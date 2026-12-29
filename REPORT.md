# Local MCP and CLI audit

Base `10a7d3bc9083014d91edd401111dfebcfe036de6`, Linux, Node 24.22.3. Tests use the built npm stdio server and the checkout's CLI dispatcher. No Worker, network requests from the tools, or URL visits. All paths below are relative to the repository root. Commands use `archlang` to mean `node dist/cli.js`. JSON excerpts show only the relevant fields.

Run `npm ci --no-audit --no-fund`, `npm run build` and `npm run build --workspace packages/mcp`. Then run the scripts below. The shared matrix contains **58 distinct source strings, 3 with confirmed findings** in the targeted calls below (`entrance`, `single`, `empty`). That is a count of tested witnesses, not an incidence estimate. The topic lookup takes no drawing. There are 34 fixed cases including zero bytes, whitespace, a valid empty plan, parse and resolution errors, overlap, expectations, imports, loops, CRLF with a BOM, and storeys. Another 24 rectangles or pairs use an LCG seeded with 36. Repeated calls, controls and edits produced from the inputs do not add drawings.

- `node --import tsx report/matrix.mjs --details` makes 1,433 calls and 1,476 CLI runs. It runs all 16 source tools on every input and checks the two source-free tools separately against all 342 catalogue codes and 37 topics. It also reads the topic resources and the six context resources locally. All code entries and topic responses matched. Nine proposed openings and one loop compiled after insertion. All successful default SVG pages matched CLI bytes. The 24 generated first-room areas matched width × depth ÷ 1,000,000.
- `node --import tsx report/guards.mjs` checks graph results, misspellings and scoring. `node --import tsx report/contracts.mjs` checks optional fields and format behavior. The scripts compare decoded results, verify input and rewrite hashes, collect CLI exit codes and search replies for path markers without printing any paths. No local path surfaced in this normal installation.
- `report/local.mjs` starts `node packages/mcp/dist/server.js` via the SDK. It calls `runCli` with captured streams, stdin or a private temporary file under `report/` removed on exit. The matrix prints one-sided fields and deltas. It compares common diagnostic fields including code, location, hint and fix after removing CLI stage labels. It skips CLI delivery metadata, diff and summary, checks output pages separately and uses `--dry-run` for `finish` and `fix`.

## Deduplication

I checked [the roadmap cards](docs/plans/product-roadmap/cards.md) at the base above, including completed entries. A single cause affecting two formats counts once. A documentation error on both clients counts once. P1 indicates a wrong decision or loss of plan data, P2 an incorrect result with a workaround, P3 a misleading description or missing hint. Each finding names the nearest related card.

## Confirmed findings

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

## Observed differences without a confirmed MCP defect

- Seven inputs failed resolution. For the zero-byte file and `brief.json` containing `{}`, `archlang score plan.arch --brief brief.json --json` exits 0 with `{"ok":false,"score":1}`. MCP gives `error_kind:"source"`, two `E_PARSE` diagnostics and no score, as its description requires. With a valid C1 plan and `{"roomDimensions":[{"room":"a","widthMm":{"min":3100,"source":"at least 3100 mm"}}]}`, both score 0. Only CLI score and both validation reports expose `measures` showing 3,000 − 3,100 = −100 mm. See `src/cli/commands-analyze.ts` → `cmdScore` and `packages/mcp/src/tools.ts` → `score`. RM9.504 explicitly asked for measures on MCP **validate**. The score tool makes no such promise.
- For the same empty file, `archlang repair plan.arch --json` returns `ok:true`, an unresolved plan and exit 0. MCP returns the unchanged text, `ok:false`, `error_kind:"source"` and both parse errors. This CLI exception is documented in [What's new](docs/whats-new.md#L700) and RM9.197. `cmdRepair` in `src/cli/commands-author.ts` returns before compilation in JSON mode. `fix` carries remaining errors as diagnostics on MCP and unresolved codes on CLI. The import refusal in CLI `cmdEdit` deliberately suppresses diagnostics from the file-free resolver.
- `lint` omits the CLI coverage block, and `validate` omits CLI stage labels, summary and keep rows. The MCP descriptions do not promise those fields. On C1, `validate` with `taste:"generic"` and `archlang validate plan.arch --taste generic --json` both give `next.code:"W_ROOM_DISCONNECTED"` without a separate taste score. The README wording “add ... a taste score” could suggest that one is returned. The tool's parameter explicitly describes ranking `next`, so this remains a wording question.
