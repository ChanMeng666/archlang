# HUNT-50 — where an agent editing a plan step by step goes wrong

Base: `origin/integration/batch-0101e` = `e65a1e4485f5cb4e653f1b92353650da7ea9c3a5`, Node 22, Linux. Read-only: this branch adds `REPORT.md` and `report/*.mjs`, nothing else.

## Result

Four confirmed findings: two P2, two P3.

| | Severity | Finding |
|---|---|---|
| F1 | P2 | The default `fix` carries an interior door that lost its wall onto an exterior wall, metres away, and the plan then passes `validate --strict` |
| F2 | P2 | `suggest` offers a door whose leaf hits furniture in the neighbouring room, though its contract says door approaches avoid furniture |
| F3 | P3 | `suggest` knows a choice adds a warning and returns it without saying so (jamb too close to a junction; position off the plan's `grid`) |
| F4 | P3 | `impact` says nothing changed after an edit of `axes` or of a zone, and does not list either as unread; `diff` does list them |

**Tool names.** `inspect_plan` and `prepare_edit` do not exist at this commit or on `main`. Their nearest equivalents, `describe` and `edit`, were used. `rename` exists only in the library and the language server (`renameOutcome`); `transform` and `diff` are CLI only.

## What was run

| Script | Runs | With a problem |
|---|---|---|
| `fuzz.mjs`, generated plans, seeds 1–200 | 200 sequences of 15 steps (3,000 steps) | F2: 5 sequences. F3: 9 sequences |
| `fuzz.mjs`, shipped plans (`HUNT_BASE=examples`), seeds 1–36 | 36 sequences of 10 steps (360 steps) | F1: 1 sequence (an `--unsafe` step, but both edits were `machine-applicable`) |
| `drift.mjs`, seeds 1–100 | 100 sequences, 1,048 tool calls | F1: 5 sequences |
| `cross.mjs`, seeds 1–185 | 185 plans | F2: 8 plans |
| `hints.mjs`, seeds 1–300 | 300 plans, 217 quoted statements pasted | 0 |
| `sweep-loop.mjs`, seeds 2001–2140 | 280 `repair`/`fix` alternations | 0 |
| `sweep-rename.mjs`, indexes 0–120 | about 2,100 renames, about 1,670 refusals | 0 |
| `sweep-fields.mjs` | 85 one-clause edits | F4: 2 edits |

Lines of output are not defect counts; the last column is. So 336 distinct edit sequences ran, and 18 contained F1, F2 or F3 (two contained both F2 and F3). Each step was judged by comparing resolved plans directly, not by the tools' own reports.

These held on every step: `edit` applied exactly what was asked; its `output_hash` matched the returned text; a stale hash was refused; undo gave the original bytes; nothing locked moved; `edit`'s impact agreed with `impact --against`, and `--set` with `--against`; a rename and its reverse restored the text; `transform` by 2 and by 0.5 restored the drawing; `fmt` and `reroll` kept the plan. CLI writers (`fix`, `finish`, `fmt`, `reroll`, `transform`) refused a wrong `--expected-hash` without writing, and each `.bak` that was made matched the original, for LF, CRLF and BOM files.

## Confirmed findings

Everything below is replayed by `node report/cases.mjs`, which prints `REPRODUCED` or `not reproduced` per case. It was run again in a fresh clone with its own install and build.

### F1 · P2 · Default `fix` turns an interior door into an exterior one

```arch
plan "P" {
  let W = 3000
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=mid partition thickness 100 { (W,0) (W,4000) }
  room id=a at (0,0) size W x 4000
  room id=b at (W,0) size (8000 - W) x 4000
  door id=front at (1000,4000) width 900
  door id=side at (7000,4000) width 900
  door id=d at (3000,700) width 900
}
```

Commands, in order:

1. `archlang edit f1.arch --room a --set size.w=3800 --old 3000 --via W --lock shell,front,side --expected-hash <sha256> --json` and save its `source` as `f1-fixed.arch`. It succeeds, moves `mid` to x = 3800, and reports the new `W_DOOR_OFF_WALL` on `d`.
2. `archlang fix f1-fixed.arch --json` (no `--unsafe`).
3. `archlang validate f1-fixed.arch --strict --json`.

**Actual.** `fix` applies `attach the door to wall "shell" at 12.5%` as `machine-applicable`. The door becomes `door id=d on shell at 12.5% width 900`. `describe` gave it `between: ["a","b"]` before step 1 and gives `["exterior","a"]` after step 2. Step 3 exits 0 with no warning. Rooms a and b are no longer joined, and there is a new way in from outside.

There is no distance limit. Delete the partition from a 18,000 × 5,000 plan with a door at (9000,2400) and `fix` moves that door 2,400 mm to the exterior wall:

```arch
plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (18000,0) (18000,5000) (0,5000) close }
  room id=a at (0,0) size 9000x5000
  room id=b at (9000,0) size 9000x5000
  door id=front at (1000,5000) width 900
  door id=d at (9000,2400) width 900
}
```

It becomes `door id=d on shell at 19.565% width 900`. Windows and openings take the same path.

**Expected.** No automatic edit: offer it as `maybe-incorrect`, or leave it. By hand, in the first plan the door is 800 mm from its own wall and 700 mm from the exterior wall. A 100 mm difference between two walls does not prove which one the author meant. [ADR 0011](docs/adr/0011-machine-applicable-fixes.md) defines `machine-applicable` as "provably correct; safe to apply unattended" and says "the moment there is a choice, it emits `maybe-incorrect` instead". Its example, a "single unambiguous nearest wall", is what the code implements; here the nearest wall is unique but the answer is wrong. Possible tests are a limit on the distance moved, or refusing when the door would change which rooms it joins or turn from interior to exterior.

**Where.** `src/fix-producers.ts`, the off-wall producer that titles its fix `attach the … to wall`. `near.unique` only says that no other wall is equally near, and it alone sets `machine-applicable`.

**Overlap.** Not in the reports for `hunt-34` to `hunt-48`. RM9.704 (todo) asks for `maybe-incorrect` when a column stands in front of the door, and hunt 17 covers doors placed in a blocked spot. Neither covers the distance or the change of rooms.

### F2 · P2 · `suggest` offers a door that hits the neighbour's furniture

```arch
plan "P" {
  room id=a at (0,0) size 2600x3800 uses office
  room id=b at (2600,0) size 2400x3800 uses storage
  room id=c at (5000,0) size 3100x3800 uses storage
  walls from rooms exterior 200 partition 100
  door id=front on a.left at 1000 from start width 900
  furniture id=t table at (700,1500) size 1200x800
}
```

Commands: `archlang suggest f2.arch --json`; paste the choice `door at (2600, 1900) width 900` for room `b` before the closing `}`; `archlang validate f2-pasted.arch --json`.

**Actual.** The pasted door adds `W_SWING_OBSTRUCTED`: the table is 701 mm from the hinge, 199 mm short of the 900 mm leaf. Other seeds add `W_DOORWAY_BLOCKED` as well (`cross.mjs` seeds 20, 36, 49, 147 and 166).

**Expected.** The `suggest` tool description in `packages/mcp/src/tools.ts` says "Door approaches avoid furniture". By hand, the table covers y = 1500 to 2300 of a partition that runs from 0 to 3800, so a 900 mm door fits clear of it at either end, for example centred at y = 700.

**Where.** `src/suggest.ts`, `site` inside `suggestStorey`: `furnitureBlockedRuns` is given only the furniture of the room being served, not of the room on the other side. `pasteCheck` then sees the new warning but only ranks the choice lower.

**Overlap.** New. RM9.773 (done) checks that a pasted door compiles, joins the two named rooms and clears its own warning. RM9.822 concerns several choices pasted together; this is one. RM9.807 and RM9.864 (both todo) are general audits and ranking, and could carry the fix.

### F3 · P3 · `suggest` does not say that a choice adds a warning

```arch
plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (6800,0) (6800,4300) (0,4300) close }
  wall id=mid partition thickness 100 { (5300,0) (5300,4300) }
  room id=a at (0,0) size 5300x4300 uses storage
  room id=b at (5300,0) size 1500x4300 uses bedroom
  door id=front at (900,4300) width 900
  door id=d1 on mid at 1000 width 800 swing into b
}
```

Commands: as for F2.

**Actual.** Three windows are offered for `b`. The first is clean. The other two, `window on shell at 27.252% width 1200` and `window on shell at 53.378% width 1200`, each add `W_OPENING_AT_JUNCTION` (a jamb 50 mm from a wall that needs 100 mm). Each choice carries only `insertText` and `rationale`, so nothing tells the three apart. In this variant of the plan, room b drawn 2,400 mm wide, even the first choice adds the warning.

A second form, on a plan with `grid 100`:

```arch
plan "P" {
  grid 100
  room id=a at (0,0) size 2400x4500 uses living
  room id=b at (2400,0) size 3600x4500 uses kitchen
  room id=c at (6000,0) size 2700x4500 uses storage
  walls from rooms exterior 200 partition 100
  door id=front on a.bottom at center width 900
  door between b and c at center width 900
}
```

`suggest` offers `door at (2400, 2250) width 900`. Pasted, it gives `W_GRID_SNAPPED`: the door "was snapped to (2400, 2300)". The position printed is not the one drawn.

**Expected.** The tool calls its statements "ready-to-paste". By hand, the clear length along the top wall of `b` is 6700 − 5350 = 1350 mm. Two 100 mm nibs leave 1,150 mm, so a 1,200 mm window cannot fit there; 1,100 mm can. Either compose a choice that fits, round coordinates to the declared grid, or return the warning with the choice.

**Where.** `src/suggest.ts`: `pasteCheck` returns `"warning"`, and `suggestionsInOrder` uses it for order and drops it. `composeOpening` rounds the width to the grid but not the `at (x, y)` point.

**Overlap.** New. RM9.864 (todo) changes the ranking rules, not what a choice tells its reader.

### F4 · P3 · `impact` is silent about `axes` and zones

```arch
plan "P" {
  axes {
    x at 0, 4000
    y at 0, 3000
  }
  zone north "North" {
    room id=a at (0,0) size 4000x3000
  }
}
```

Change `y at 0, 3000` to `y at 0, 3500`, or `"North"` to `"South"`. Commands: `archlang impact after.arch --against before.arch --json`, then `archlang diff before.arch after.arch`.

**Actual.** `describe --json` differs for both edits. `impact` returns `ok: true`, `changed: []` and the summary `Changed (0): none`; no `not_read` list in its `coverage` names either. `diff`, on the same pair, ends its list of unread fields with `plan.settings, element.zone, keep`. An agent that uses only `impact` is told nothing changed.

**Expected.** RM9.546's acceptance rule: every clause an author can write has a row in `impact`, or is named in `coverage.not_read`. The MCP description also says "`coverage` lists storeys compared and skips (`not_read`)". The two extra names are in `docs/analysis.md` only for `diff`.

**Where.** `src/diff-report.ts:155`, `ALSO_NOT_READ`, which only the `diff` text uses. The `coverage` that `impact` returns does not include it.

**Overlap.** RM9.546 (done, #2417) set the rule for furniture clauses. These two are remaining cases.

## Not confirmed

- **U1 · `repair`'s `unresolved[].span` indexes the text you sent, while the reply returns the changed text.** Any earlier piece that `repair` rewrites shifts it, so an agent cutting the returned `source` at that span gets the wrong characters (`cases.mjs` prints both slices). `src/repair.ts` states "in the ORIGINAL source" for `changes[].span` but not for `unresolved[].span`, and the MCP description says neither. It may only need a sentence. RM9.855 is the nearest card.
- **`repair` can leave a moved sofa in front of the exit.** It reports that the piece "cleared the doorway approach", but the piece now stands 900 mm inside the front door and lint adds `W_EXIT_APPROACH_BLOCKED`, which needs 914 mm. `unresolved` is empty. Nothing promises that `repair` checks that rule. `sweep-loop.mjs` seed 2047; RM9.864 asks for such samples to be judged.
- **`repair` can move a fridge in front of a window** (`sweep-loop.mjs` seed 2103, `W_FURNITURE_OVER_WINDOW`), for the same reason.
- **`finish` adds `W_OPENING_NOT_DIMENSIONED`** on a plan with a slanted wall (`fuzz.mjs` seeds 1 and 183). It follows from the dimensions `finish` adds.

Checked and dismissed: advice to "swap W and H … then re-run repair" works. Renaming a `let` to an existing name breaks the plan, but that is documented as the author's call. `extract-let` followed by `inline-let` can leave spaces around `x` in a size; the plan is the same.

## Replay

```sh
git fetch origin claude/hunt-50 && git checkout claude/hunt-50
bash scripts/cloud-setup.sh
(cd packages/mcp && npm ci && npm run build)
node report/cases.mjs                            # every finding, a few seconds
node report/fuzz.mjs 1 20 15                     # seeds 1–20, 15 steps each, about a minute
HUNT_BASE=examples node report/fuzz.mjs 28 36 10 # shipped plans; seed 34 shows F1
node report/drift.mjs 1 100
node report/cross.mjs 1 45
node report/hints.mjs 1 100
node report/sweep-loop.mjs 2001 2035
node report/sweep-rename.mjs 0 9
node report/sweep-fields.mjs
```

Seeds are fixed. Each argument pair is a range, so the rest can be split into parallel runs. `fuzz.mjs` and `cross.mjs` print one JSON line per step worth a look, not per defect: most lines are warnings that an earlier fault had hidden.
