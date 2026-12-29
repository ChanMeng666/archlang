# Multi-file ArchLang audit

Tested on Linux, Node 24.22.3, against `origin/main` at `f405442b7e857c0c6115d27964a78286b5cf5f1a`. Only the report and its reproducers are changes to the tree.

## Reproduction and counting

Run `npm ci`, then `npm run build` from the repository root. The scripts use the built package and CLI. They create their own inputs. Every code block below ends in one LF. CLI examples use `archlang` for the absolute path to `node dist/cli.js` from the build, run in the example directory. Output excerpts retain the relevant fields. Positions are one-based, spans are half-open UTF-16 ranges.

**7 projects checked, 5 affected.** Counts combine 4 source-location cases (3 affected) and 3 output-directory cases (2 affected). Each project counts once across commands. These cases use fixed literals.

## Confirmed after checking [roadmap cards](docs/plans/product-roadmap/cards.md)

### F1 · P1 · Moving the finished source can silently replace the drawing

`main.arch`

```arch
plan "P" {
import "a.arch" as c
place c() as u at (0,0)
}
```

`a.arch`

```arch
plan "P" {
wall exterior thickness 200 { (0,0) (5000,0) }
}
```

First leave `out/a.arch` absent. Then use this `out/a.arch` in a fresh project. For the control, use the original 5000 mm wall in both directories.

```arch
plan "P" {
wall exterior thickness 200 { (0,0) (50000,0) }
}
```

Run `node report/finish.mjs` to execute each sequence in a fresh directory.

```sh
archlang describe main.arch --json
archlang lint main.arch --json
archlang finish main.arch -o out/main.arch --json
archlang describe out/main.arch --json
```

The input has `bbox: {w:5000,h:0}` and no lint diagnostics. In all three cases finish exits 0 with `{"ok":true,"changed":true,"wrote":true,"unresolved":[]}`.

| out/a.arch | Final describe exit | Output width (mm) | Diagnostic codes |
| --- | ---: | ---: | --- |
| absent | 2 | 0 | E_IMPORT_NOT_FOUND, E_UNKNOWN_COMPONENT, W_EMPTY_PLAN |
| different | 0 | 50000 | W_SCALE_OVERFLOW |
| identical | 0 | 5000 | none |

The written wall must still span 5000 − 0 = **5000 mm**. Preserve the binding or report the problem before writing. [Language reference](docs/language-reference.md#finish) says “`finish` rejects changes that add compile errors.” [CLI reference](docs/cli-reference.md#archlang-finish) includes “finished source (to the input file or -o)”. [src/finish.ts](src/finish.ts) also specifies that a sheet it chooses fits. [src/cli/commands-author.ts](src/cli/commands-author.ts) `cmdFinish` builds a world from the input location, checks there and passes unchanged relative imports to `writeBack`. The next reader resolves them from the output directory. This is one unchecked relocation with two failure modes. **Cards** — no match. RM9.708 concerns CR and tab preservation during insertion. The examples here are LF-only and retain the exact import text.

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

### D3 · P2 · A furniture error highlights the import instead of the furniture

Use F1's `main.arch` with this `a.arch`, including the empty second line.

```arch
plan "P" {

furniture bed at (0,0) in r
}
```

Run `node report/locations.mjs` or `archlang describe main.arch --json`. Exit 2, no `file`.

```json
{"code":"E_FURN_ROOM","severity":"error","message":"Furniture \"u.bed_1\" is placed `in u.r` but no room has that id","line":2,"col":2,"span":[12,39]}
```

`compile().errors` also says 2:2, inside the word `import`. The 27-unit furniture statement follows the 11-unit header and a blank line. Expect **a.arch:3:1**, `file:"a.arch"`, `[12,39)` by the same module diagnostic rule as D1. [src/ir/checks.ts](src/ir/checks.ts) `checkFurnitureRooms` copies `el.span` without `el._file`. It is a separate validation pass from D1 and D2. **Cards** — RM9.664's legacy coordinate symptom overlaps, but this producer drops the file in the raw diagnostic too. No furniture-specific match.
