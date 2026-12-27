# Local MCP and Worker parity review

**11 reproduced discrepancies** on `c46b0d14a83b48662c330ecaf4a7b727dd92441f`. Seven give wrong results, three reject or flag valid inputs, and one ends a request with a caught HTTP 500. No process crash, timeout or out-of-memory failure occurred in these runs.

The most consequential differences are silent. Both MCP servers can give a clean lint result for a misspelled furniture item that draws as a blank rectangle, accept drawing options that disappear from Plan JSON, and label a strict error as a warning. The stdio server can also return two successful links that the destination decoder refuses.

All paths and line numbers refer to the reviewed commit. No product files changed. The Worker ran as a local module under Node v24.22.3. No live requests, browser, edge cache, platform CPU enforcement or real rate bindings were involved.

## Reproduce from the repository root

```sh
npm ci --no-audit --no-fund
npm run build
npm run build -w packages/mcp
npm run build -w packages/mcp-worker
node report/repro.mjs
timeout 300s node --max-old-space-size=512 report/generated.mjs
timeout 180s node --max-old-space-size=512 report/boundaries.mjs
timeout 120s node --max-old-space-size=512 report/guidance.mjs
```

[repro.mjs](report/repro.mjs) prints the relevant fields for each finding. Each command below runs one case. [local.mjs](report/local.mjs) sends JSON-RPC over pipes to `packages/mcp/dist/server.js`, calls `packages/mcp-worker/dist/worker.js` via its exported `fetch`, and pipes text to `node dist/cli.js`. It never opens a returned URL. The other scripts assert separate controls and exit nonzero on a mismatch. A clean control run can coexist with the failures below.

## Tool results

### 1. Lint misses two spelling warnings — wrong result

```sh
node report/repro.mjs lint
```

```arch
plan "p" { theme Rendered furniture grand_pianno at (0,0) size 1500x1500 }
```

**Observed.** Both `lint` tools returned `{"ok":true,"diagnostics":[]}` apart from the hash. CLI `lint - --json` and Worker `POST /check` both returned `ok:true` with `["W_UNKNOWN_FURNITURE","W_UNKNOWN_THEME"]`. Changing the two words to `grand_piano` and `rendered` cleared the CLI warnings.

**Expected.** Report both warnings in CLI order. Non-strict lint can still pass. The tool says “`ok:true` with an empty list means no warning” at `packages/mcp/src/tools.ts:1354`. The CLI rule in `src/lint/report.ts:49–53,68–76` explicitly includes these two codes. The blank rectangle is explained at `src/error-catalog/furniture.ts:101–105`.

**Cause and fix.** `packages/mcp/src/tools.ts:1367–1371` filters the resolution down to errors, then returns the library's bare `lint()` list. Use the public `lintReport()` diagnostics after validating the profile, keeping the existing MCP envelope and an older-core fallback. Test each spelling separately, the combined order and the corrected control on both transports against CLI and `/check`.

### 2. A second error hides strict overlap severity — wrong result

```sh
node report/repro.mjs strict
```

```arch
plan "p" { room at (0,0) size 3000x3000 room at (1,1) size 3000x3000 room at (0,0) size 0x1 }
```

**Observed.** With `strict:true`, both MCP `compile` replies give `[["E_ROOM_SIZE","error"],["W_ROOM_OVERLAP","warning"]]`. CLI `compile - --json --strict` and Worker `validate` with strict enabled give `[["E_ROOM_SIZE","error"],["W_ROOM_OVERLAP","error"]]`. The verdict already fails. It is the severity that changes.

**Expected.** Keep the overlap code and label it an error even if another error exists. See “`W_ROOM_OVERLAP` an error” at `packages/mcp/src/tools.ts:253–257`, `src/diagnostics-format.ts:23–30` and the CLI failure path at `src/cli/commands-render.ts:271–278`.

**Cause and fix.** `packages/mcp/src/tools.ts:1185–1186` returns before strict relabelling at lines 1199–1203. Apply the existing strict helper to the compile diagnostics before serializing this early return. Keep lint off the broken-plan path. Test this combination with strict on and off, and again after removing the third room.

### 3. Plan JSON silently discards requested drawing features — wrong result

```sh
node report/repro.mjs flags
```

```json
{"source":"plan \"p\" {room at (0,0) size 3000x4000}","format":"json","accessible":true}
```

**Observed.** Both MCP `compile` calls returned `ok:true`, no diagnostics and the same model as plain CLI `compile - -f json -o -`. Replacing `"accessible":true` with `"overlay":"circulation"` or `"overlays":["headroom","woflv"]` gave the same outcome. CLI exit 3 says `--accessible cannot be combined with -f json` or `--overlay cannot be combined with -f json`. Both MCP transports already reject `annotate:true` here.

**Expected.** Return `ok:false`, `error_kind:"arguments"`, no output and a hint to drop the drawing option or use SVG. `packages/mcp/README.md:150–153` says “An argument that would do nothing is refused”. The CLI lists the conflicting flags at `src/cli/io.ts:895–908`.

**Cause and fix.** `packages/mcp/src/tools.ts:1137–1184` passes accessibility and overlay options to drawing, then lines 1207 and 1225–1229 project the source alone. Extend the existing JSON option guard to these three cases. Test both overlay spellings, `accessible:true`, and plain JSON and SVG controls.

### 4. Stdio creates links too large for either destination — wrong result

```sh
node report/repro.mjs limit
```

The source is exactly `'plan "p" {}'.padEnd(1048577)` in JavaScript. The command also runs the same case at 1,048,576 bytes.

**Observed.** Stdio `link` and CLI `link - --json` returned `ok:true` in both cases. Stdio reported 1,046 compressed bytes for each. At the boundary, both returned fragments decoded to the exact input. One byte above it, the public `dist/share.js` web decoder returned `{"ok":false,"code":"source_too_large"}` for both `playground` and `embed`. This defect is shared with the CLI.

**Expected.** Tell callers that the plan cannot be opened from these links. The tool promises “two URLs that show a plan in the browser” at `packages/mcp/src/tools.ts:1822`. Stdio accepts 4 MiB of plan text (`packages/mcp/README.md:69–71`), but both destination pages use a 1 MiB inflate limit (`playground/src/share.ts:1–5,21–31,37–47`, `src/cli/share-codec.web.mjs:41–46`).

**Cause and fix.** `packages/mcp/src/tools.ts:1830–1836` uses the compile verdict alone. Before minting links, check the UTF-8 length against the shared browser constant. Return an argument error naming the link limit and suggesting a smaller source. Apply the same check to the CLI link path. Test both sizes with compressible ASCII and multibyte text, decoding both fragments at the accepted boundary.

### 5. The same Playground link gets conflicting verdicts — false positive

```sh
node report/repro.mjs imports
```

```arch
plan "p" { import "lib/bathrooms.arch": bathroom }
```

**Observed.** CLI `link - --json` returned `{"ok":true,"bytes":46}` after omitting URLs. Both MCP tools produced the identical URL pair with `{"ok":false,"errors":1,"bytes":46}`. Worker `compile` reports `E_IMPORT_NOT_FOUND`. Replacing `bathrooms` with `missing` made the CLI verdict false too.

**Expected.** Return `ok:true` for the Playground links using the library shipped with this checkout. This is specifically about the link destination. Ordinary hosted compilation reads no files. `src/cli/link.ts:36–43` says “`ok` says what the person opening the link sees”. `src/cli/commands-share.ts:15–23,27–43` limits resolution to the bundled Playground modules. See also `packages/mcp/src/tools.ts:1822–1824`.

**Cause and fix.** `packages/mcp/src/tools.ts:1833–1837` compiles without a module resolver for both the link verdict and DXF availability. Give the link verdict a virtual world backed only by the bundled modules, inlined at build time for the Worker. Keep DXF eligibility tied to what the download route can resolve. Test the bundled import and a missing sibling, and check that no unusable DXF URL is introduced.

## Worker HTTP routes

### 6. Plain-text lint points at the wrong character after a BOM — wrong result

```sh
node report/repro.mjs bom
```

The complete request is `POST /check`, `Content-Type: text/plain`, with the JavaScript string `'\uFEFFplan "宅" { ? }'` encoded as UTF-8. The first character is an actual U+FEFF.

**Observed.** Plain text gave `{"code":"E_PARSE","span":[11,12],"text":" "}`. CLI `lint - --json` and sending the same source in a JSON body both gave `{"code":"E_PARSE","span":[12,13],"text":"?"}`. Here `text` is the original string sliced with the reported span.

**Expected.** The span must select `?`. The HTTP contract at `packages/mcp-worker/http-contract.openapi.json:791–794` promises the CLI lint document with “the same keys and bytes”. The core deliberately keeps the BOM in source offsets while hiding it from the displayed first column (`src/diagnostics-format.ts:8–13`). The lexer accepts the plan prefix in all three paths.

**Cause and fix.** `packages/mcp-worker/src/app.ts:333,818–820,884–890` decodes the whole request with the default `TextDecoder`, which consumes the leading BOM before lint receives the plain source. Preserve it for plain text with `ignoreBOM:true`, keeping JSON envelope decoding separate. Compare the whole report and the original slice for plain text, JSON and CLI, including a multibyte label.

### 7. An invalid profile can turn a client error into HTTP 500 — request failure (caught exception)

```sh
node report/repro.mjs profile
```

Send this JSON to `POST /check` with `Content-Type: application/json`.

```json
{"source":"plan \"p\" {}","profile":{"toString":0}}
```

**Observed.** HTTP 500 with `{"ok":false,"error":"internal error"}`. An empty object for `profile` gives HTTP 400 and the available profile names. The outer handler caught the exception. The process stayed alive.

**Expected.** HTTP 400 with an invalid-profile message. `packages/mcp-worker/http-contract.openapi.json:804–814,891–892` requires a string from the profile list and describes this refusal as 400.

**Cause and fix.** `packages/mcp-worker/src/app.ts:832–839` tries `String(profile)` when constructing the error. The supplied object shadows its string conversion method, so control goes to the generic catch at lines 956–958. Return a fixed type error for non-strings before quoting an unknown string. Test this object, an array, null, an unknown string and a real profile.

### 8. A media type prefix changes how the Worker reads the body — false positive

```sh
node report/repro.mjs media
```

Send the full body `plan "p" {}` to `POST /check` with `Content-Type: application/json-patch+json`.

**Observed.** HTTP 400 with `{"ok":false,"error":"not JSON: send { source, profile?, strict? }"}`. With `text/plain`, it returned 200, `ok:true` and no diagnostics, matching CLI lint.

**Expected.** The same plain-source result. The contract at `packages/mcp-worker/http-contract.openapi.json:794,837,854` says “any other content type is the source itself”. Only `application/json` selects the object form.

**Cause and fix.** `packages/mcp-worker/src/app.ts:808` uses a prefix match. Compare the trimmed, lowercased media type before the first parameter delimiter with exactly `application/json`. Test the longer type, `text/plain`, and a real JSON body with `application/json; charset=utf-8`.

### 9. DXF refuses a storey advertised by the same server — false positive

```sh
node report/repro.mjs level
```

```arch
plan "p" { level 0 {} level 1000000000000000 {room at (0,0) size 3000x4000} }
```

**Observed.** Worker `link` listed `dxf.levels:[0,1000000000000000]`. Inserting `L1000000000000000/` before the payload as instructed gave HTTP 404 with `{"ok":false,"error":"not a level number: /dxf/L<level>/<payload>"}`. CLI `compile - -f dxf --level 1000000000000000 -o -` exited 0 and produced 7,681 bytes. At 999999999999999 the download returned 200 and matched the CLI byte for byte.

**Expected.** HTTP 200 with the CLI's DXF for each advertised storey. This 16-digit value is an exactly representable safe integer. `packages/mcp-worker/src/server.ts:102` says “each level in `dxf.levels` has its own file”. See also `spec.llm.md:94` and `docs/plans/hosted-export.md:132–138`.

**Cause and fix.** `packages/mcp/src/tools.ts:822–828` advertises all pages. `packages/mcp-worker/src/app.ts:715–718` rejects more than 15 digits before checking for the page at lines 778–783. The generated contract reflects this restriction at `packages/mcp-worker/http-contract.openapi.json:1894–1897`. Accept canonical decimal spellings through the safe integer range, regenerate the contract and verify that every advertised level is addressable. Test both boundary values, negative levels, a missing level and noncanonical `L02`.

### 10. Conditional downloads can hide a refusal — wrong result

```sh
node report/repro.mjs conditional
```

The smallest request is `GET /svg/a` with `If-None-Match: *`. The script repeats it for DXF and generates the other payloads locally with raw DEFLATE and base64url.

| Input | Plain GET | GET with wildcard | Expected with wildcard |
| --- | ---: | ---: | ---: |
| Invalid payload `a` | 400 | 304 | 400 |
| Plan text `?` | 422 | 304 | 422 |
| 65,537 inflated spaces | 413 | 304 | 413 |
| Level 2 of `plan "p" { level 1 {} }` (DXF) | 404 | 304 | 404 |
| Valid `plan "p" {}` | 200 | 304 | 304 |

**Expected.** A failed download has no current representation to reuse. RFC 9110 §13.2.1 requires ignoring preconditions when the ordinary response would be outside 2xx and 412. The route errors are specified at `packages/mcp-worker/http-contract.openapi.json:1597–1653,2384,2490–2568`. The source cap is also explicit in `docs/adr/0026-hosted-mcp-worker.md:137–143`.

**Cause and fix.** `packages/mcp-worker/src/app.ts:539–543,609,748` accepts the wildcard before checking cache presence, decoding, compiling or selecting a level. Use a matching cached representation to answer early. On a miss, defer the wildcard verdict until the requested artifact is known to exist. Test the table above on each applicable route and preserve the successful ETag path.

### 11. Failed HEAD responses still contain the error body — wrong result in the local handler

```sh
node report/repro.mjs head
```

**Observed.** For both `HEAD /svg/a` and `HEAD /dxf/a`, the exported handler returned HTTP 400 and 84 body bytes containing `{"ok":false,"error":"not a #z= payload: it does not inflate (deflate-raw)"}` when parsed. For compressed `?`, both returned HTTP 422 with 2,497 bytes. Successful HEAD calls returned zero bytes.

**Expected.** Keep the status and headers, with zero body bytes for every HEAD. RFC 9110 §9.3.2 says a server “MUST NOT send content in the response”. The HEAD error entries at `packages/mcp-worker/http-contract.openapi.json:1826–1836,3631–3642` describe no response content. A platform may strip bodies later. Only the local handler was measured here.

**Cause and fix.** The wrappers at `packages/mcp-worker/src/app.ts:577–578,710–711` apply to successful responses. Errors at lines 631, 637, 769 and 775 return JSON directly. Apply the body removal once to the final HEAD response. Test 200, 400, 404, 413, 422 and mocked 429 cases, comparing each status to GET and reading the actual body.

## Coverage and duplicate triage

- [generated.mjs](report/generated.mjs) used seed 808 and **2,304 distinct generated plans**. It made 2,329 calls per MCP transport and 177 CLI invocations. All control assertions passed. The 1,024 geometry plans each have two levels and two placements of one component per level, Chinese names, repeated ids and alternating empty and Chinese labels. The independent oracle mirrors four corners, rotates by quarter turns, translates, then measures the extrema and area. The transform order comes from `docs/language-reference.md:6251–6255`. Sampled SVG, text, Plan JSON and per-level DXF were compared to the CLI.
- The other cases comprised 512 faulty plans, 512 edits and 256 fixes for missing `=` signs. They checked diagnostic codes and sampled spans, manual UTF-8 edit offsets, area changes, stale hashes, locks and the corrected text. Each returned fix went through `/check`. The CLI compiled a separate sample of the corrected plans.
- [boundaries.mjs](report/boundaries.mjs) passed 266 assertions. These cover all 16 tools that take source, bad types and conflicting arguments, multibyte input around 65,536 and 4,194,304 bytes, compact Plan JSON, `against`, 16 MiB stdio framing including LF, 256 KiB HTTP bodies, 8-message batches, nesting, rate stubs, PNG sizing, response limits, model range and compiler budgets. Peak RSS for the parent process was 247,128 KiB on the final run. This excludes child processes. The 512 MiB V8 heap flag applies to the runner only.
- [guidance.mjs](report/guidance.mjs) tried all 18 shared tool examples and queried 335 diagnostic codes on each transport. In 266 before/after pairs per transport the original code appeared and its correction removed it without an error. The `W_IMPORT_SECTION` pair needs a separate `wing.arch` and was excluded. All four suggested graph names per transport worked when resubmitted. Strict and profile variants of `validate.next` matched the CLI on the repeated-id example.
- Duplicate search used `npm run -s lookup` and `git grep` over `docs/backlog.md` and all six tracked `cards.md` files. Related records excluded as findings in their own right include A.6/A.7, HX.1, NR.8, AF33, AF50, RM1.4b, RM9.39, RM9.67, RM9.99, RM9.124, RM9.159, RM9.168, RM9.186, RM9.292 and RM9.548. The mixed-error path in §2, plain-request decoding in §6 and advertised level boundary in §9 are distinct from those entries.
- The hosted server deliberately omits PNG and strips `width` (`docs/adr/0026-hosted-mcp-worker.md:101–106`). Its source limit differs from stdio and the CLI. A clean `/check` only certifies lint. These differences were treated as controls.
