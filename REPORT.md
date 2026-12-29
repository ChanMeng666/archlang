# Local MCP and CLI audit

Base `10a7d3bc9083014d91edd401111dfebcfe036de6`, Linux, Node 24.22.3. Tests use the built npm stdio server and the checkout's CLI dispatcher. No Worker, network requests from the tools, or URL visits. All paths below are relative to the repository root. Commands use `archlang` to mean `node dist/cli.js`. JSON excerpts show only the relevant fields.

Run `npm ci --no-audit --no-fund`, `npm run build` and `npm run build --workspace packages/mcp`. Then run the scripts below. The initial contract checks use fixed literals, one nonempty drawing and the empty byte stream. One drawing shows a documented no-op. The topic lookup takes no drawing.

## Deduplication

I checked [the roadmap cards](docs/plans/product-roadmap/cards.md) at the base above, including completed entries. A single cause affecting two formats counts once. A documentation error on both clients counts once. P1 indicates a wrong decision or loss of plan data, P2 an incorrect result with a workaround, P3 a misleading description or missing hint. Each finding names the nearest related card.

## Confirmed findings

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

## Unconfirmed

No additional finding attributed to the shim in this batch.
