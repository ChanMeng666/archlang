# HUNT-57: editing plans with the MCP tools alone

An agent's view: only the tool descriptions and replies of `packages/mcp`, run as the local stdio server built from `c3bf5f5b9`. Product code was not changed.

**Confirmed: 6 findings (2 × P2, 4 × P3).** Each was re-run from an empty directory. The rerun gave the same result.

| # | Sev | Tool | Finding |
|---|---|---|---|
| [F1](#f1) | P2 | `impact` | Warnings are `healed` when the new plan does not resolve, and `broke` when a broken plan is repaired |
| [F2](#f2) | P2 | `impact` | Putting a flat plan in `level 0 { }` reports every old warning as both healed and broken, and every id as undecided |
| [F3](#f3) | P3 | `finish` / `lint` | A bathroom with no bath or shower: `finish` names only the basin, then nothing; `lint` still warns |
| [F4](#f4) | P3 | `impact` | An edit of the `walls from rooms` statement is `unexplained` |
| [F5](#f5) | P3 | `edit` | Most refusals are a bare code; the sentence that explains it exists only in the CLI |
| [F6](#f6) | P3 | `finish` | An MCP reply says to rerun with `--reissue`, a command-line flag |

## What was run

| Script | Run | With a problem |
|---|---|---|
| `tasks.mjs` | 53 tasks on two small plans, 240 calls | 12 tasks: F1 in 3, F2 in 1, F3 in 1, F4 in 4, F5 in 3 |
| `findings.mjs` | 14 cases and 2 controls, 26 calls | 14 |
| `fuzz.mjs` seeds 1–480 | 460 random one-line edits of shipped examples, 439 resolve, 4,066 calls | 5 of the 21 that do not resolve show F1; 5 notes, all harmless (below) |
| `gen.mjs` seeds 1–160 | 160 generated flats, 158 changed by `repair`, 364 suggestions pasted, 125 `edit` calls | 70 plans where `repair` adds a warning of another kind (known, below) |
| `clauses.mjs` | 39 edits of one clause each | 0 new (below) |

```sh
bash scripts/cloud-setup.sh && npm run mcp:build
node report/findings.mjs; node report/tasks.mjs; node report/clauses.mjs
node report/fuzz.mjs 1 480; node report/gen.mjs 1 160
```

Seeds are fixed. To run a copy elsewhere, set `ARCH_MCP` to `packages/mcp/dist/server.js`; `fuzz.mjs` also needs `examples/` beside `report/`.

`describe` of each side was the independent check on `impact` and `lock`. In the 439 resolving edits, no changed room, opening or piece was missing from `impact`, no lock let a change through, `totals` agreed, and `fmt` and `reroll` left the plan unchanged. Every pasted suggestion removed its warning, and every accepted `edit` changed only the text it named.

Older reports (HUNT-34 to 45 and 47 to 52) and `cards.md` were searched for each finding. The HUNT-46 report could not be obtained, so nothing here was compared with it.

## Findings

Base plan `ONE` for F1, F2, F5 and F6:

```
plan "P" {
  wall id=e exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=r at (0,0) size 4000x3000 uses bedroom
  door id=d at (1000,3000) width 900 wall e swing out
}
```

### F1

**P2 · `impact` calls warnings healed when the new plan does not resolve**

- **Input.** `ONE`, which has one warning, `W_BEDROOM_NO_WINDOW`. The edit: `door id=d` becomes `door id=r`, a duplicate id. No window is added.
- **Call.** `impact { source: edited, against: ONE }`
- **Actual.** `broke: [E_DUP_ID]`, `healed: [W_BEDROOM_NO_WINDOW]`, while `coverage.diagnostics.status` is `unresolved`. The summary says "Not compared: a side does not resolve" and then "Healed (1): W_BEDROOM_NO_WINDOW on r". Swapping the sides gives `healed: [E_DUP_ID]`, `broke: [W_BEDROOM_NO_WINDOW]`: repairing the error appears to break the bedroom.
- **Expected.** `healed` and `broke` hold errors only. `docs/analysis.md:2532`, status `unresolved`: "a side does not resolve, so nothing was compared. `diagnostics` still lists the **errors** only one side has". Lint did not run on the broken side, and the code itself says "A finding on a level the other side could not check is neither healed nor new" (`src/impact.ts:2710`).
- **Why it matters.** It is an everyday path: moving a kitchen, whose door then joins no shared edge, reports the kitchen's own warnings as healed (tasks 2 and 3).
- **Where.** `src/impact.ts`, `diagnosticDelta` → `project`: the filter checks `uncheckedTransfers`, not whether the other side resolved.
- **Duplicates.** None found.

### F2

**P2 · Putting a flat plan in `level 0` reports every warning twice and every id as undecided**

- **Input.** `ONE`, and the same statements inside `level 0 { … }`. This is the first step of adding a storey: `E_LEVEL_MIX` refuses a `level` beside statements at plan level.
- **Call.** `impact { source: wrapped, against: ONE }`
- **Actual.** `changed: []`, yet `broke` and `healed` each hold `W_BEDROOM_NO_WINDOW` on `r` with the same message; the only difference is `level: 0`. `unchanged_count` is 0. `id_deltas` has all three written ids, `d`, `e` and `r`, as `undecided`. `coverage.diagnostics` says `compared`. The reverse edit does the same.
- **Expected.** `broke` and `healed` empty, `unchanged_count: 1`. Nothing in the building changed, and `impact` has already paired the two storeys: `coverage.elements` compares the whole plan with level 0. The description offers `impact` for "diagnostics broken or healed".
- **Note.** `docs/analysis.md:2507` says two diagnostics match when they have the same code and storey, so the code follows that sentence literally. The sentence does not foresee a side with no `level`. The same happens when the only storey is renumbered from 0 to 1. Whether ids stay undecided there is documented (`no_common_storey`); the false pair of findings is the defect.
- **Where.** `src/impact.ts`, `diagnosticDelta` → `project`: `head` contains `d.level ?? ""`, and `paired` is dropped when `lowestOf(A) !== lowestOf(B)`.
- **Duplicates.** None found. RM9.575 and RM9.504 (done) concern storeys that both sides number.

### F3

**P3 · `finish` and `lint` disagree about what a bathroom needs**

- **Input.** `ONE` with `uses bath`, plus `furniture wc at (1700,100) size 400x700`; then also `furniture basin at (2800,100) size 600x450`.
- **Calls.** `finish { source, only: "furnish" }` and `lint { source }`

| Room holds | `finish.unresolved` | `lint` |
|---|---|---|
| `wc` | "bath: `basin` missing" | "has no bathtub or shower: the piece that makes it a bathroom" |
| `wc`, `basin` | empty | the same warning |

- **Expected.** The missing bath or shower is named. The `finish` description promises that a room that "lacks a piece its use requires is named in `unresolved` with the missing pieces", and that `changed:false` with an empty `unresolved` "means nothing was missing". An agent that adds the basin is told it is done while `W_ROOM_MISSING_DEFINING` remains.
- **Note.** `docs/furniture.md:727` marks `bathtub` or `shower` optional, so `finish` follows its own table. The two tools contradict each other; which one is right is for the owner.
- **Where.** `src/furnish-table.ts`, the `bath` row of `FURNISH_TABLE`; `src/furnish.ts`, which reports only `required` items; `src/lint/defining.ts`.
- **Duplicates.** None found.

### F4

**P3 · An edit of `walls from rooms` is "unexplained"**

- **Input.**

```
plan "P" {
  room id=a at (0,0) size 4000x3000
  room id=b at (4000,0) size 3000x3000
  walls from rooms exterior 200 partition 100 { open between a and b width 1000 }
}
```

- **Call.** `impact { source: edited, against: original }`

| Edit | Row | `root` |
|---|---|---|
| `width 1000` → `width 2000` | opening between a and b, 1000 → 2000 mm | `unexplained` |
| the `{ open … }` block deleted | opening between a and b, removed | `unexplained` |
| `partition 100` → `partition 150` | the partition between "a" and "b", 100 → 150 mm | `unexplained` |
| control: `partition T`, `let T = 100` → `150` | the same row | `let` |
| control: a written wall, `thickness 100` → `150` | `p`, 100 → 150 mm | `edited` |

- **Expected.** `edited`. The summary says "no recorded dependency reaches a change", but the statement that makes the element is the one that was edited. `docs/analysis.md:2504` defines `edited` as "that element's own statement changed", and line 2786 keeps `unexplained` for a position "found by search rather than read from a name".
- **Why it matters.** In a six-room plan, one partition edit gives eight unexplained rows (task 13). Deleting a corner room leaves the derived exterior wall unexplained too (task 12).
- **Where.** `src/impact.ts`, `rootOf` and the `edited` test it calls, which finds no changed statement for a derived wall or opening.
- **Duplicates.** RM9.683 (done) fixed the cause when a written wall is *replaced* by `walls from rooms`. It does not cover an edit of the statement.

### F5

**P3 · Most `edit` refusals are a bare code**

- **Input.** `ONE`, and variants with `size 4m x 3000` and with `size (W * 2) x 3000` under `let W = 2000`.
- **Call.** `edit { source, expected_hash, room, set, old }`, with the right hash and `set: "size.w=4200"` unless shown

| Request | Reply | What the agent is not told |
|---|---|---|
| `room: "bedroom"` | `room-id` | that the room's written id is needed, or which ids exist |
| width `4m`, `old: "4m"` | `invalid-literal` | that widths are digits only. The `old` description asks for "The width written now" |
| width `4m`, `old: "4000"` | `changed-number` | the same. Read with the description, the two refusals lead back to each other |
| `old: "4000"`, width `(W * 2)` | `expression` | that the width is an expression, and that this is why it cannot be set |
| `set: "size.h=3200"` | `unsupported-field` | that only `size.w` can be set |
| `set: "size.w=4.2m"` | `invalid-literal` | as above |

All six have `diagnostics: []` and no `error`.

- **Expected.** One sentence, as `unsupported-shape` has had since RM9.548. Those sentences are already written in `SAID` (`src/cli/commands-edit.ts:32`), which the CLI prints on stderr. The tool description explains only `changed-draft`, `parameter` and the lock.
- **Note.** The comment above `SAID` says the bare `reason` is intended for `--json` and MCP, so this is a usability finding against a recorded choice, not a broken rule.
- **Where.** `src/edit.ts`, `refuse` and `fail`; the `edit` tool in `packages/mcp/src/tools.ts`.
- **Duplicates.** RM9.548 (done) covers `unsupported-shape` only. RM9.341 (done) covers which reason is chosen.

### F6

**P3 · `finish` tells an MCP caller to use a command-line flag**

- **Input.** `ONE` with `paper A4` and `scale 1:10`.
- **Call.** `finish { source, only: "sheet" }`
- **Actual.** "the drawing does not fit the authored `paper A4 landscape` at `scale 1:10`, so nothing was added; rerun with `--reissue` to let finish choose the sheet".
- **Expected.** The argument this tool has: `reissue: true`.
- **Where.** `src/finish.ts:773`, `rerun`, which the MCP tool passes on unchanged.
- **Duplicates.** RM9.161 and RM9.185 treat command-line wording in catalogued fixes and hints. This sentence is in `unresolved`, outside both.

## Checked and not reported as new

- **`repair` adds a warning of another kind** in 70 of 160 generated flats: a shower moved off the door swing stands in the exit approach, or a fridge snapped to the nearest wall stands in front of a window. HUNT-50 already lists both kinds as observations. In many cases `unresolved` is empty, so an agent must run `lint` after `repair`; the description does not say so.
- **`impact` is silent on `north`, `title`, `notes` and `theme`**, which change the drawing. This has the same cause as HUNT-50 F4 (`axes` and zones).
- **A wall's `material`, `status` and `category`** have no row. This is documented in `coverage.not_read`.
- **25 of the 39 clause edits read only `changed`**, with no old or new value. This is documented.
- **Five `fuzz.mjs` notes "nothing-said"**: four openings written up to 200 mm off their wall's line, and the line of a wall marked `status demolish`. Neither changes what `describe` reports; the demolished wall is documented as not read.
- **Removed written ids appear under "Automatic ids"** with `undecided`. `docs/analysis.md` says that removing a written id requires review.
- **Three checks that came out right:** `suggest` inside a component, after a zone and on an L-shaped room; `repair` in a rotated component, with coordinates in the component's own frame; `repair` beside a curved wall, which declines and says why.

## Unconfirmed

- `complete` after `uses `, `swing ` and `door ` offers the same list of statement keywords as an empty line, and none of the words that can follow. The description says "mostly one keyword list", so this may be intended.
- In `plan_json`, widening a room past the shell while leaving the old `area` and `floor_polygon` in place compiles without a word that they were ignored. The rule for stale output-only keys was not looked up.

## Not run

- The hosted Worker, its `read_me` tool and its size limits.
- Plans with `import`, which these tools cannot read.
- The published npm version of the shim.
- Any model, paid or free: the tasks were carried out by hand and by script.
- The repository's test suite.
