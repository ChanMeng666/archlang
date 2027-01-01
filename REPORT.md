# HUNT-56: completion, rename and quick fixes in the editor

Base: `origin/main` at `c3bf5f5b9` (`ee8dc4440` is already in it). Linux, Node 22 or later, no code changed.

## Result

**Nine confirmed findings: three P2, six P3.** No rename changed a drawing silently, nothing crashed, and every multi-word completion item compiled when it was typed fresh.

| # | Severity | Finding |
| --- | --- | --- |
| F1 | P2 | The preferred spelling fix writes a word the statement cannot take. It can set the storey height of the whole building |
| F2 | P2 | After a line ending in `swing in`, the next statement gets no room or wall ids |
| F3 | P2 | A function's parameters are not offered while its body is typed |
| F4 | P3 | Inside `around [a …]` and `except a …`, only the first room is completed |
| F5 | P3 | Hover picks its text by spelling: `swing in` is explained as the `in` of a `for` loop |
| F6 | P3 | 14 plan-only keywords are offered inside bodies that refuse them |
| F7 | P3 | `paper`, `legend`, `site`, `notes`, `keep` and `expect` have neither completion nor hover |
| F8 | P3 | In an unfinished `1500x`, the `x` is taken for a parameter named `x` |
| F9 | P3 | Hover states an `open` default hinged doors do not have, and shows optional furniture clauses as required |

P2 is a wrong edit or a broken feature in ordinary use. P3 is misleading or missing help.

## Replay

```sh
npm ci && npm run build
node report/cases.mjs        # every finding, smallest input first
```

`cases.mjs` prints each finding under its number, F1 included at the "preferred spelling fix" and "storey heights" lines. I ran it again from a new directory holding only `dist/`, `report/`, `examples/`, `package.json` and `src/grammar/`, with the same output. In the inputs below `|` marks the caret and is not part of the text. Every input starts with

```
plan "P" {
units mm
wall id=w1 exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
room id=a at (0,0) size 6000x4000
```

unless it is shown whole.

## Findings

### F1 · P2 · The preferred spelling fix writes a word the statement cannot take

```
door on w1 at 2000 from start width 900 heights 2100
}
```

`node dist/cli.js fix plan.arch` prints ``applied [E_PARSE] write `height` `` and `1 fix, 1 pass`. The editor offers the same edit with `isPreferred: true`.

A door has no `height` clause, so the parser reads the corrected word as the plan's own `height` setting. `describe --json` of the same door with no extra word has no `heights`. After the fix it has

```json
"heights": { "storey_height": 2100, "elevation": 0, "walls": [{ "id": "w1", "height": 2100 }] }
```

The file compiles and `lint` reports no warnings, so nothing tells the author that a typo on one door made the building 2100 mm high.

More often the fix only leaves the same error behind. For `window casement on w1 … panels 2`, `Unknown statement "panels"` becomes `Unknown statement "panel"`. For `room … bedrooms`, `"bedrooms"` becomes `"bedroom"`.

**Expected.** [E_PARSE](docs/error-codes.md#e_parse) says the fix is for a word “one slip from the word that belongs there”, and is machine-applicable only against “that position's closed list”. Neither `height` nor `panel` belongs there. Offer no fix, or one that is not preferred.

**Extent.** `node report/words.mjs` puts a near miss of each grammar word after ten valid statements. Of 4,160 inputs, 2,349 got a preferred fix, and **1,863** of those still said `Unknown statement`. `height`, `grid` and `north` are the words that compile as settings of the whole plan. This measures the rule, not how often people make these typos.

**Where.** `src/parser.ts`, `#wordsAt`: in the middle of a line it returns all of `ATTRIBUTE_KEYWORDS`, all enum words and the statement words, whatever the statement is. Only the roof, `outdoor` steps, `turn` and `fill` words are held back. `#fail` then treats that list as closed and `spellingFix` (`src/fix-producers.ts`) marks it machine-applicable. No card found.

### F2 · P2 · After a line ending in `swing in`, the next statement gets no ids

```
door on w1 at 2000 from start width 900 swing in
window on |w1 at 9000 from start width 900
}
```

| At the caret | First line ends `swing out` | First line ends `swing in` |
| --- | --- | --- |
| `window on \|w1` | `w1`, `a` | 55 general keywords |
| `furniture bed in \|a centered` | `a` | 55 general keywords |
| `room id=b right-of \|a size 2000x2000` | `a` | 55 general keywords |
| `window on \|w1` on the same line as the door | `w1`, `a` | nothing |

All of these texts compile. The general list holds neither `w1` nor `a`.

A component declared after such a line also leaks its rooms. With `component c() { room id=inner … }` next, `furniture bed in |` offers `a` and `inner`. Accepting `inner` gives `E_PLACE_REF`.

**Expected.** The [extension README](editors/vscode/README.md#features) promises “the room and wall ids declared in this file … after … a door's, window's or opening's `on` … a furniture's `in` … and a room's `right-of`”.

**Extent.** In 400 generated plans, all 286 missing ids among 5,059 id slots followed a statement ending in `in`. Shipped examples are affected too, such as the `window` after the entrance door in `examples/one-room.arch`.

**Where.** `src/lsp.ts`. `referenceHead` skips a statement word when the token before it is in `NAMING`, which contains `in`, without checking that the `in` belongs to the same statement. `idHeader` does the same through `NAME_PREFIXES`, which causes the leak. Related cards RM9.642 and RM9.778 fixed other cases. Hunt 35 does not have this one.

### F3 · P2 · A function's parameters are not offered while its body is typed

```
plan "P" {
units mm
let f(w, h) = |
}
```

| Body typed so far | Offered of `f`, `w`, `h` |
| --- | --- |
| `\|` | none |
| `w * \|` | none |
| `w\|` | all three |
| `w * h\|` | all three |

In a component, `component c(w) { room at (0,0) size | }` does offer `w`.

The server asks for completion on a space (`triggerCharacters: [" "]`), so this is the list opened after `= ` and after `* `. It is not marked incomplete, so a client may filter it instead of asking again. I could not check that in a desktop editor.

**Expected.** The README lists “parameters … declared in this file that are in scope”. [RM9.583](docs/plans/product-roadmap/cards.md#rm9-583) removed names declared too late. These are declared before the caret.

**Where.** An unfinished `let` becomes an `error` statement, and `resolveNames` (`src/lsp-scope.ts`) binds parameters only for a parsed `let`. `completion` (`src/lsp.ts`) has no fallback.

### F4 · P3 · Only the first room of a list is completed

```
plan "P" {
units mm
room id=a at (0,0) size 3000x3000
room id=b at (3000,0) size 3000x3000
room id=c at (6000,0) size 3000x3000
wall exterior thickness 200 around [a |b]
}
```

This gives 55 general keywords and no room. At `[|a b]` it gives `a`, `b`, `c`. `walls from rooms exterior 200 partition 100 { except a |b }` behaves the same way and compiles.

**Expected.** The README lists `around` and `except` among the words followed by room ids, and the [language reference](docs/language-reference.md) writes `around [<A> <B> …]`. `examples/showcase/cafe-bakery.arch` lists seven rooms, six of which get no help.

**Where.** `src/lsp.ts`, `referenceItems`: a list is followed only for `wall (a, b)` after a roof's overhang, by its commas. `test/lsp-ref-completion.test.ts` tests only the first place.

### F5 · P3 · Hover picks its text by spelling

| Word under the cursor | Hover says |
| --- | --- |
| `door … swing \|in` | “Separates the loop variable from its iterable in a `for`.” |
| `wall … material brick \|scale 2 { … }` | “Drawing scale, e.g. `scale 1:50`.” |
| `section A (…)->(…) look \|north` | “North orientation: up, down, left, right, degrees.” |
| `room id=\|stair …` and `furniture bed in \|stair centered` | The `stair` element's help |
| `room id=\|scale …` | “Drawing scale” |

Every plan compiles.

**Expected.** The README calls hover “documentation for the element or keyword under the cursor”. `wall`'s own help describes this `scale` as a “Hatch tile-size multiplier”. Show that or nothing.

**Where.** `src/lsp.ts`, `hover`: the element, `SETTING_KW` and `CONTROL_KW` lookups use the word alone. Hunt 35 F05 reported a room named `abs`, and RM9.778 fixed it for built-in functions only. Ids spelled like an element or setting remain, as do the clause words.

### F6 · P3 · Plan-only keywords are offered inside bodies that refuse them

On an empty line inside a `component`, `for` or `level` body, these are offered and refused: `units grid scale north title dims axes accTitle accDescr schedule sheet theme style component`. In a `strip` body, `height`, `level` and `strip` are refused too. There only `room` may stand (`Expected "room" but found "units"`).

`cases.mjs` writes one full statement for each word. All are valid at plan level, so the refusal is caused by the place.

**Expected.** `completion` already drops `height`, `level` and `strip` in nested bodies for this reason. The same test should cover the other 14.

**Where.** `src/lsp.ts`, the `SETTING_KW` loop in `completion`. Hunt 35 counted raw compile failures without reporting this case.

### F7 · P3 · Six statements have neither completion nor hover

`paper`, `legend`, `site`, `notes`, `keep` and `expect` are not offered on an empty line at plan level, and hovering over them shows nothing. A valid statement with each has no syntax error.

**Expected.** The README offers “keywords such as `zone`” and hover on “the element or keyword under the cursor”. Hunt 35 F12 reported the same gap for `strip` and `zone`, and RM9.778 added those two.

**Where.** `src/lsp.ts`, `SETTING_KW` and `CONTROL_KW`, which are typed by hand. Comparing them with `STATEMENT_STARTS` (`src/grammar/tokens.ts`) finds all six.

### F8 · P3 · The `x` of an unfinished size is taken for a parameter

```
plan "P" {
units mm
component c(x) {
room at (x,0) size 1500|x
}
c(0)
}
```

Go to definition jumps to the parameter at `[32,33)`, and hover says `parameter x of c`. Once the size reads `1500x2000`, the same position correctly gives nothing.

**Expected.** The `x` is the multiplication sign of `WxH`. Components with an `x` parameter are common, as in `examples/lib/fixtures.arch`.

**Where.** `src/lsp.ts`, `bindingAt`: in text that did not parse, any identifier with a binding's name counts as a use. Rename was not affected in the runs below.

### F9 · P3 · Two hover facts are false

- **Door, `open`**: “How far the panel is drawn open, 0–1 (default 0.5).” A plain hinged door has no such clause. Writing the stated default gives `E_DOOR_KIND_CLAUSE`, “is a "hinged" door, which has no `open` clause”. The line above it says “sliding family only” for `slide`, and this one should too.
- **Furniture signature**: `furniture category <name> at (x, y) size WxH [label <string>]`. Brackets mark optional parts, so `at` and `size` read as required. `furniture bed at (1000,1000)` and `furniture bed in a centered` both compile, and completion says of the same word “any placement may omit `size`”.

**Where.** `src/element-docs.ts`, the `door` and `furniture` entries.

## What was run

Seed 56. The corpus has 68 shipped `.arch` files and 720 generated plans: 320 from HUNT-49's generator and 400 from `report/gen-lang.mjs`, which covers scopes, storeys, components, placements, strips, zones, edges, jamb marks and interpolation. All 400 compile. 46 of the 320 do not, and the rename run skips them.

| Check | Command | Ran | Outcome |
| --- | --- | --- | --- |
| Rename, examples | `ONLY=examples node report/sweep-rename.mjs 400000 2` | 1,290 requests, 741 renames | 6 flagged, known policy (below) |
| Rename, random | `ONLY='^(?!lang\|examples)' node report/sweep-rename.mjs 2500 3` | 6,260 requests, 4,288 renames | 0 |
| Rename, name-heavy | `ONLY=lang node report/sweep-rename.mjs 1400 3` | 353 plans, 10,524 requests, 6,648 renames | 19 flagged, known policy |
| Known names offered, examples | `ONLY=examples node report/sweep-recall.mjs 30000` | 4,338 references, 8,532 requests | 278 misses: F2, F3, F4, and slots the README does not promise |
| Known names offered, name-heavy | `ONLY=lang node report/sweep-recall.mjs 6000` | 7,257 references, 29,020 requests | F2, F3, and unpromised slots |
| Edits as the server sends them | `node report/server-edits.mjs <handlers.cjs>` | 733 plans, 18,563 edits | 891 flagged, no new finding (below) |
| Multi-word items typed fresh | `node report/clauses.mjs` | 150 jamb, 1,232 `allow`, 43 `fill`, 35 `from walls at` | 0 |
| Quick fixes on one mistake | `node report/sweep-fixes.mjs 14 1300` | 672 plans, 7,441 mutants, 3,857 fixes | 285 flagged: F1, placeholders and later errors (below) |
| Misspelt keywords | `node report/sweep-spelling.mjs 5000` | 3,063 typos, 1,721 with a fix | 1,674 restored the text, no wrong preferred fix |
| Cut-off and damaged text | `node report/sweep-partial.mjs 8 3000` | 5,880 texts, 389,710 requests | 0 crashes, 5 wrong positions, all F8 |
| Hover and completion numbers | `node report/hover.mjs` | 130 fixture footprints, 4 kinds of default | Footprints all match the resolved size. `open` is F9 |

- **Ten names**: `left`, `landing`, `start`, `door`, `x`, `厨房`, `my room`, `abs`, `zqFresh`, `wall`. Each accepted rename was compiled. Where the new name was unused, `describe()` had to match apart from the name, `lint()` codes had to match, and renaming back had to restore the text. Where it was already in use, only areas, boxes and counts were compared.
- **Names refused correctly**: `厨房` and `my room` were refused everywhere, as documented.
- **Coverage limits**: renames are sampled at 2 or 3 names per plan from the declaration, not from every use. Three large examples hit the time limit in the recall run. Completion was requested at words and in the listed slots, not at every character. Hunt 35 covered every position on its own plans.
- **Numbers in hover**: hover shows no measured room or wall figures, so there is nothing there to compare with `describe()`. Footprints and defaults were checked instead.

### Flagged by a script, not counted

- **Rename onto a name in use** (`let WALL` to `x` inside a loop that binds `x`, or a `let` to `abs`): documented as the author's call, and K01 in Hunt 35.
- **Server edits**: choosing a wall where the text has `on a.top`, or a bare room where it has `on w1`, needs more typing (`at …` or `.edge`). Choosing another valid id can name a wall that is not there. Hunt 35 ruled on the same kind of choice in K04 and K05.
- **Quick fixes**: `E_OPENING_DATUM` inserts `<start or end>`, a placeholder by design and never preferred. Correcting `rom` to `room` can reveal the next error, such as overlapping rooms.

## Not confirmed

- A misspelt `at ecnter` is offered “Use `at ecnter from start|end`”, not `center`. The fix is not preferred, and an expression may stand there, so this may be intended.
- After `right-of`, the list offers rooms that are themselves placed from this one. Choosing one fails. Completion does not promise an acyclic choice.
- No desktop VS Code was available. Edits were checked through the extension's own `createHandlers`, not in the editor.

## Duplicates checked

`docs/plans/product-roadmap/cards.md` at the base, and the reports on `wip/codex/hunt-34` to `hunt-48` and `claude/hunt-49` to `hunt-52`. `wip/codex/hunt-46` holds no report. RM9.915 to RM9.917 are not in `cards.md` at this commit. Their subject, measuring from another opening's mark, was left out as asked.

`server-edits.mjs` needs the handlers bundled first:

```sh
OUT=$(mktemp -d)
npx esbuild editors/vscode/src/handlers.ts --bundle --format=cjs --platform=node --outfile="$OUT/handlers.cjs"
node report/server-edits.mjs "$OUT/handlers.cjs"
```
