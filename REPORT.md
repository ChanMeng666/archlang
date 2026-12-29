# Multi-file ArchLang audit

Tested on Linux, Node 24.22.3, against `origin/main` at `f405442b7e857c0c6115d27964a78286b5cf5f1a`. Only the report and its reproducers are changes to the tree.

## Reproduction and counting

Run `npm ci`, then `npm run build` from the repository root. The scripts use the built package and CLI. They create their own inputs. Every code block below ends in one LF. CLI examples use `archlang` for the absolute path to `node dist/cli.js` from the build, run in the example directory. Output excerpts retain the relevant fields. Positions are one-based, spans are half-open UTF-16 ranges.

So far, **3 drawings checked, 2 affected**. Each project counts once across commands. The three cases are fixed literals. Run `node report/locations.mjs`.

## Confirmed after checking [roadmap cards](docs/plans/product-roadmap/cards.md)

### D1 · P2 · A duplicate ID in a module points past the end of the entry file

The user cannot navigate from the error to the duplicate declaration. Use this `main.arch` for D1 and D2.

```arch
plan "P" {
import "a.arch": c
place c() as u at (0,0)
}
```

D1 uses this `a.arch`.

```arch
plan "P" {
component c() {
room id=r at (0,0) size 2000x3000
room id=r at (3000,0) size 1000x2000
}
}
```

Run `node report/locations.mjs`. All four commands below exit 2 and return the same location.

```sh
archlang compile main.arch --json
archlang describe main.arch --json
archlang lint main.arch --json
archlang finish main.arch --dry-run --json
```

```json
{"code":"E_DUP_ID","severity":"error","message":"Duplicate id \"r\"","line":5,"col":1,"span":[61,97]}
```

There is no `file`. The same error in `compile().errors` says `"line":5,"col":1`. The entire entry is 56 units. The second declaration starts after 11 + 16 + 34 = 61 units in **a.arch**, at **4:1**. Expect `file:"a.arch"` and `[61,97)` in CLI JSON, and that file with 4:1 in the API.

[Language reference, module bindings](docs/language-reference.md#a-module-keeps-its-own-lets) says “A diagnostic raised inside an imported body names its file.” [src/ir/groups.ts](src/ir/groups.ts) `assignIds` → `assignId` receives the file but constructs the primary diagnostic with just the span. [src/diagnostic-json.ts](src/diagnostic-json.ts) `located` consequently looks it up in the entry. **Cards** — related to RM9.664 and AF1, distinct producer. RM9.664 mentions legacy error coordinates. Here the file is missing already in raw `compile().diagnostics`, before any line calculation.

### D2 · P2 · The overlap warning directs the reader to the wrong file

Keep D1's `main.arch`. Use this `a.arch`.

```arch
plan "P" {
component c() {
room id=r at (0,0) size 2000x3000
room id=t at (0,0) size 1000x2000
}
}
```

Run `node report/locations.mjs`. Both `archlang compile main.arch --json` and `archlang describe main.arch --json` exit 0 and include the following fields, with no `file`.

```json
{"code":"W_ROOM_OVERLAP","severity":"warning","line":5,"col":1,"span":[61,94]}
```

The second rectangle lies entirely inside the first. The warning is justified. Its 33-unit statement starts at **a.arch:4:1**, the same offset 61 as D1. Expect that file with `[61,94)` and `compile().warnings` at 4:1. Actual API result is 5:1 in the entry. The module diagnostic rule quoted in D1 applies. [src/ir/checks.ts](src/ir/checks.ts) `checkRoomOverlaps` → `report` takes `r2.span` but drops `r2._file`. **Cards** — RM9.67 concerns overlap area and severity, RM9.664 mentions legacy errors. Neither covers this warning's primary span.

**Positive control for D1 and D2.** Replacing line 4 with `room id=t at (3000,0) size bad x 2000` gives `E_UNKNOWN_REF`, `"file":"a.arch","span":[88,91]`, API 4:28 and a related placement at main.arch:3:1. CLI JSON deliberately omits line and column for a foreign span ([DiagnosticJson](src/diagnostic-json.ts)). The two findings concern offsets assigned to the wrong source.
