# Multi-file ArchLang audit

Tested on Linux, Node 24.22.3, against `origin/main` at `f405442b7e857c0c6115d27964a78286b5cf5f1a`. Only the report and its reproducers are changes to the tree.

## Reproduction and counting

Run `npm ci`, then `npm run build` from the repository root. The scripts use the built package and CLI. They create their own inputs. Run `node report/run.mjs` for the complete reproduction set. Each `.arch` block has a final LF. In the example directories, `archlang` stands for `node /absolute/path/to/archlang/dist/cli.js`. Output excerpts retain the relevant fields. Positions are one-based, spans are half-open UTF-16 ranges.

**240 logical drawings checked, 9 with confirmed problems.** The 8 distinct findings comprise one P1, six P2s and one P3. Another 3 drawings are listed separately as unconfirmed. The highest risk is a successful `finish -o` that changes a 5 m wall to 50 m.

One logical drawing per pair or standalone project, including intentionally invalid inputs. A failure means a wrong result or location. An expected rejection passes. An output-directory change counts as a separate project. Repeated commands, formatting passes and exploratory reductions are excluded. Scripts run from the repository root in any order.

| Command | Drawings | Affected | Check |
| --- | ---: | ---: | --- |
| `node report/pairs.mjs` | 204 | 0 | Each in two forms, then recheck formatted modules |
| `node report/locations.mjs` | 4 | 3 | Raw diagnostics, legacy line/column, four CLI commands |
| `node report/finish.mjs` | 3 | 2 | Output relocation, including an identical-module control |
| `node report/graphs.mjs` | 13 | 1 | Cycles, missing files, nested parse errors, name and arity errors |
| `node report/dimensions.mjs` | 1 | 1 | Overlapping dimensions, comment and formatter controls |
| `node report/offsets.mjs` | 2 | 2 | Storey tags and clearance advice with matching offsets in distinct files |
| `node report/scope.mjs` | 10 | 0 | Name precedence, parameters, defaults and valid CLI round trips |
| `node report/open.mjs` | 3 | — | Observed behavior with an unsettled interpretation |
| **Total** | **240** | **9** | **228 pass, 9 confirmed affected, 3 unresolved** |

I checked the [roadmap cards](docs/plans/product-roadmap/cards.md) at the tested commit by diagnostic code, symptom and function, including completed cards. I grouped command variants under the code that first produces the discrepancy. F1 covers two affected projects. D1–D3 have separate producers, each already missing the file before JSON projection. P1 means a silently incorrect or unusable delivered drawing, P2 a misleading diagnosis or changed lint result, and P3 loss of optional advice.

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

The written wall must still span 5000 − 0 = **5000 mm**. Preserve the binding or report the problem before writing. [Language reference](docs/language-reference.md#L6026-L6031) says “`finish` rejects changes that add compile errors.” [CLI reference](docs/cli-reference.md#archlang-finish) includes “finished source (to the input file or -o)”. [src/finish.ts](src/finish.ts) also specifies that a sheet it chooses fits. [src/cli/commands-author.ts](src/cli/commands-author.ts) `cmdFinish` builds a world from the input location, checks there and passes unchanged relative imports to `writeBack`. The next reader resolves them from the output directory. This is one unchecked relocation with two failure modes. **Cards** — no match. RM9.708 concerns CR and tab preservation during insertion. The examples here are LF-only and retain the exact import text.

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

### D4 · P2 · A cycle through the entry is reported one import late

`main.arch`

```arch
plan "P" {
import "a.arch": *
component cell() {}
}
```

`a.arch`

```arch
plan "P" {

  import "main.arch": *
}
```

Run `node report/graphs.mjs`, or `archlang describe main.arch --json` and `archlang finish main.arch --dry-run --json`. Both exit 2. The first error and the unexpected second code are

```text
E_IMPORT_CYCLE  Cyclic import of module "a.arch"  file="main.arch" span=[11,29]
E_IMPORT_CONFLICT
```

The API gives main.arch:2:1. There is only one declaration of `cell` in the project. Removing it leaves the misplaced cycle error. The entry first visits `a.arch`. Its back edge to the already active `main.arch` closes the cycle at **a.arch:3:3**, after 11 + 1 + 2 units, span **[14,35)**. Expect that site and no conflict with the entry's own declaration. The [cycle regression test](test/import.test.ts) states “a cycle names the statement that closes it”. This is also what the same walk does for main → a → lib/b → a, where the reported file is lib/b.arch.

[src/import.ts](src/import.ts) `link` starts with an empty stack. `loadModule` only pushes files it reads, so the back edge reloads the entry as a new module and `mergeImport` can bring the entry's own symbols back via `*`. [src/cli/io.ts](src/cli/io.ts) `makeNodeWorld` gets the base directory. The CLI knows the input path, while a source-only caller cannot in general know that two texts name the same file. The finding is about a real CLI file. **Cards** — no exact match. RM9.635 fixed which importer owns a nested failure. Here the traversal picks the wrong edge before the span is attached.

### D5 · P2 · A root keep hides the storey of two imported errors

`main.arch`

```arch
plan "P" {
keep stacked r on levels 1 2
import "a.arch" as c
level 1 { room id=r at (0,0) size 3000x2000
place c() as u at (4500,0) }
level 2 { room id=r at (0,0) size 3000x2000
place c() as u at (4500,0) }
}
```

`a.arch`

```arch
plan "P" {
room at (0,0) size bad x 3000
}
```

Run `node report/offsets.mjs` or `archlang describe main.arch --json`. Exit 2. The two `E_UNKNOWN_REF` diagnostics both identify the correct token, a.arch:2:20. Neither has a `level`. Add only `# padding` on a new line before the module's room and both levels appear.

```text
single file    [75,78) level=1         [75,78) level=2
as above       a.arch [30,33)          a.arch [30,33)
with comment   a.arch [40,43) level=1  a.arch [40,43) level=2
```

The control replaces the import with `component c() {`, the room and `}` on three lines. Each of levels **1 and 2** runs one placement, so the errors should carry those level numbers. [Diagnostic.level](src/diagnostics.ts) says “Every level resolves separately, so the same source span can be reported once per storey”. [src/ir.ts](src/ir.ts) `resolveLevelsImpl` → `inRootKeep` compares the diagnostic's offsets with the root keep's [11,39) without checking its file. The 10-unit comment moves the token outside that unrelated interval. **Cards** — RM2.3 covers preview and impact attribution. This is loss of the level in the resolver itself. No exact match.

### L1 · P2 · A comment in an imported file changes the count and targets of dimension warnings

Multi-file `main.arch`

```arch
plan "P" {
import "a.arch" as mid
place mid() as u at (0,0)
dim (0,0)->(2000,0) offset 500
dim (2500,0)->(4500,0) offset 500
}
```

`a.arch` (the comment is significant to the reproducer)

```arch
plan "P" {
# 01234567890123456789012345678901234567890123456789012345678901234567890123456789
dim (1000,0)->(3500,0) offset 500
}
```

For the single file, replace the import line with `component mid() {`, both lines inside the module (comment and dimension), then `}` on its own line. Leave the placement and two root dimensions in place.

Run `node report/dimensions.mjs`. It runs `archlang lint main.arch --json` on each version, including the result of `archlang fmt main.arch --json` and `archlang fmt a.arch --json` using both `formatted` strings. All lint calls exit 0. Each row lists the actual `W_DIM_OVERLAP` targets and offsets from the proposed fixes.

| Version | Count | File, span and target offset (mm) |
| --- | ---: | --- |
| Single | 2 | main.arch [174,204) → 698 and [205,238) → 698 |
| Split | 1 | a.arch [94,127) → 698 |
| Split, remove only the comment | 2 | main.arch [60,90) → 698 and [91,124) → 698 |
| Split, format both files | 2 | a.arch [110,145) → 698 and main.arch [114,149) → 896 |

All four have identical SVG bytes and serialized descriptions. The middle run [1000,3500] overlaps each outer run by **1000 mm**. The outer runs are **500 mm** apart. The three lines share y and offset. Expect the same two warnings as the single file, on the same two outer runs. [Language reference](docs/language-reference.md#L761-L762) says “`lint` names one of two overlapping dimensions by which stands first in the source.” Neither the order within either file nor the order of expansion changed.

[src/lint/rules/dims.ts](src/lint/rules/dims.ts) `band` stores `span.start` as `at`. `dimOverlap.check` compares these offsets across files, then suppresses repeated reports on the chosen later statement. In the split version 94 exceeds both 60 and 91. Removing the comment makes it 11. **Cards** — RM9.566 addresses checking that a proposed move clears other dimensions. Here the set of warnings changes before any fix is applied. No exact match.

### L2 · P3 · Equal offsets in separate files suppress a usable clearance hint

`main.arch`

```arch
plan "P" {
import "a.arch" as aa
import "b.arch" as bb
aa()
bb()
}
```

`a.arch`

```arch
plan "P" {
furniture id=x fridge at (0,0) size 500x500
}
```

`b.arch`

```arch
plan "P" {
furniture id=y box at (0,1000) size 500x800
}
```

Run `node report/offsets.mjs` or `archlang lint main.arch --json`. Exit 0. The single-file version puts the two furniture statements directly in the plan in that order. It and the version with one extra blank line before the box in b.arch give four `W_FURN_CLEARANCE` hints. The split version above gives three, omitting exactly this suggestion.

```text
Or shrink "box" by 50 mm (`at (0,1050) size 500x750`) on the axis facing "fridge".
```

SVG and serialized descriptions match in all three cases. The gap is 1000 − 500 = 500 mm. The suggested change gives **550 mm** and leaves the far edge at 1050 + 750 = **1800 mm**, as before. There is one box, so the same suggestion applies in each version. [src/lint/shrink-hint.ts](src/lint/shrink-hint.ts) `placedSmaller`, called via `shrinkWords` from [furniture.ts](src/lint/rules/furniture.ts), assumes two elements with the same start (11 here) came from one loop statement. It ignores the file. **Cards** — RM9.553 rules out infeasible shrink suggestions. This case loses a feasible one solely because of unrelated source offsets.

## Checks that passed

- Seed 24 fixes all generated coordinates and dimensions. Each of the 12 outer rotation/reflection spellings is paired with all 12 inner ones (144), plus named, renamed, wildcard, whole-file and deliberately disconnected cases (60). The two files in a nested library use a relative import. For all **204 pairs**, SVG bytes and serialized `describe()` match. The two versions also match the independently computed room ID and bounds. The script reflects each of four corners, applies one `(x,y) → (−y,x)` per clockwise quarter turn and adds the translation, inside out. It runs the same comparisons after formatting the imported project and checks formatter idempotence.
- Raw `lint()` JSON matches for 192 pairs. In the 12 disconnected cases it must identify two different sources. After checking the file and replacing the location with its actual statement, the warnings match, including messages and hints. After formatting, the comparison accounts for the space added after the coordinate comma.
- On two cycles, a missing library and a broken nested module, `ast --json` and `fmt --json` exit 0 for a parseable entry. AST retains the import and only local components. Formatting keeps the import. These commands parse the entry only ([CLI reference](docs/cli-reference.md)). `describe` and `finish --dry-run` exit 2. Finish returns the input unchanged. For the nested parse failure the import is at a.arch:3:3 and its message correctly gives lib/b.arch:5:1. A comment containing a non-BMP character before a missing import also gives the correct 3:3 in a.arch.
- Local versus named, alias, whole-file and wildcard collisions all give `E_IMPORT_CONFLICT`. Repeated placement aliases identify the second alias. The arity error identifies the call. A module importing itself and a cycle wholly inside the library both identify the closing statement.
- Nine scope checks cover module constants, entry precedence, caller-local isolation, parameters, local bindings, value-function closures, re-exports, private helpers in whole-file imports and per-key door defaults under a reflected quarter turn. A tenth project checks a valid named alias through the CLI. The AST retains the call and its argument. For `place cell(3200) as u at (0,0) rotate 90 mirror y` the local room at (100,200) with size 3200 × 3000 maps to **(200,100), 3000 × 3200**. Both the formatted source and the same-directory finish preview recompile with the same room facts.

## Unconfirmed interpretations

The observations below reproduce with `node report/open.mjs`, which runs `archlang describe main.arch --json`. Their expected behavior needs a language or diagnostic policy decision. The priorities below are provisional. None contributes to the confirmed count.

### U1 · Potential P1 · Which helper should a named import call?

`main.arch`

```arch
plan "P" {
import "a.arch": c
component h() { room id=r at (0,0) size 5000x3000 }
place c() as u at (0,0)
}
```

`a.arch`

```arch
plan "P" {
component h() { room id=r at (0,0) size 2000x3000 }
component c() { h() }
}
```

The single file with the module definitions and placement yields width **2000**. Importing only `c` without an entry `h` gives exit 2, `E_UNKNOWN_COMPONENT` at a.arch [79,82). With the entry helper shown above the output is **5000**, exit 0, no diagnostics. Lexical lookup would keep 2000. [The reference](docs/language-reference.md#L771-L799) explicitly protects private helpers for whole-file imports. [The set tests](test/import-module-sets.test.ts) describe caller lookup for named calls, including calls a module never defined. They leave the collision policy less clear. [src/ir/expand.ts](src/ir/expand.ts) `expandScopeFrame` uses `comp.scope ?? components` and [src/import.ts](src/import.ts) `wholeFileComponent` supplies the private scope. **Cards** — no exact match. RM9.555 concerns defaults. Decide whether a locally defined helper takes precedence when importing its caller by name.

### U2 · Potential P2 · Is a module fallback writable?

Use U1's entry without its `component h` line. Replace `a.arch` with

```arch
plan "P" {
let W = 2000
component c() {
W = W + 500
room id=r at (0,0) size W x 3000
}
}
```

Combining the definitions and placement in one file yields 2000 + 500 = **2500 mm** with `W_REASSIGN_DEPRECATED`, exit 0. Splitting gives the same warning plus `E_ASSIGN_UNDEF` at a.arch [40,51), exit 2. [Language reference](docs/language-reference.md) says “Once a name is bound, `name = <expr>` updates it” but describes imported bindings in terms of lookup. [The module tests](test/import-module-lets.test.ts) restrict the fallback to formerly unknown references and functions. [src/ir/expand.ts](src/ir/expand.ts) `Scope.owner` searches parents for writes while `Scope.flatten` includes the fallback for reads. **Cards** — no exact match. RM9.635 concerns binding evaluation and diagnostic attribution. Decide whether deprecated assignments should reach fallback bindings or explicitly remain unsupported.

### U3 · Potential P3 · One missing path, two referring files

`main.arch`

```arch
plan "P" {
import "a.arch": *
import "b.arch": *
}
```

`a.arch`

```arch
plan "P" {
import "missing.arch": *
}
```

`b.arch`

```arch
plan "P" {
import "./missing.arch": *
}
```

Both orders exit 2. The order shown reports one `E_IMPORT_NOT_FOUND` at a.arch [11,35). Reversing the two root lines reports one at b.arch [11,37). Both imports are broken at 2:1, but there is only one missing path. [The catalog](docs/error-codes.md#e_import_not_found) says to check the path relative to the importing file. It gives no multiplicity rule. [src/import.ts](src/import.ts) `loadModule` caches a null result and returns it without re-emitting the error at a second site. **Cards** — no exact match. RM9.635 addresses attribution of an emitted nested error. Decide whether to keep one report per path or identify all referencing sites.
