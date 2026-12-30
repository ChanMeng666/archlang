# First-use audit of ArchLang 1.84.0

Baseline `c2530c28cc38a9fe687ca706f669f84ff6177678` (origin/main at branch creation), Linux, Node 24.22.3. I wrote the briefs and plans from scratch using README.md (R), spec.llm.md (S), skills/archlang/SKILL.md (K) and local CLI output. No paid generation or product source inspection. The roadmap and peer reports serve only for deduplication and routing. This is a structured authoring exercise by one author, with deliberate first-use choices, not a measurement of users or a model benchmark.

## Replay

Run `npm ci`, `npm run build`, then `python3 report/replay.py` at the repository root. Seed 440060 fixes replay order. Text and edits are literal. Each header in `report/drafts*.txt` gives an ID, category and brief. Dimensions are nominal mm unless stated otherwise. The runner wraps each body in a named plan. `python3 report/replay.py show 02 0` prints the first draft, `show 02 -1` the final. Pipe either into `node dist/cli.js lint - --strict --json`. One round means one edited source between strict runs, even if several lines changed. Deterministic reruns and isolated probes are excluded.

[Edit log](report/edits.json) records the judgement and document trail per diagnostic code per round, then the exact substitutions. [Run logs](report/logs) preserve exit, stderr, **all** diagnostic objects in order, including repeated codes, and final room IDs and centreline areas from `node dist/cli.js describe - --json`. Empty diagnostics and exit 0 are both required. No warning suppression. “Yes” means the given message, fix or hint supplied a usable correction on the next draft for that issue. Other issues can remain. Clean lint does not certify the layout or code compliance. CLI functions and document sections below identify observable responsibilities. Internal function ownership remains unverified where the allowed evidence does not name it.

## Interim results

60 of 60 complete, 24 initial failures. All finished clean. Compared with cards.md and available hunt-34 through hunt-47 reports excluding self. No root report at 45 or 46 at first fetch. Final comparison pending.

### P1 · High · Program · A removed partition still blocks an opening on a retained wall

```arch
plan "P" { room id=r at (0,0) size 4000x4000 walls from rooms exterior 200 partition 100 wall partition thickness 100 status demolish { (2000,0) (2000,4000) } door on r.bottom at center width 900 }
```

`node dist/cli.js lint - --strict --json` → 2, `E_OPENING_NIB`, “Door \"door_1\" is refused, not moved: wall \"partition_1\" stands inside its span x 1550–2450. A jamb needs at least 100 mm of wall to a meeting wall's face (the larger of 100 mm and half the 200 mm wall)”. The hint moves it 600 mm either way. The host is the retained bottom edge. Only the perpendicular partition is removed.

| Single change to the reduction | Observed | Expected |
|---|---|---|
| Delete the partition | 0, [] | 0 |
| Change demolish to existing | 2, E_OPENING_NIB | 2 |
| Replace `on r.bottom at center` by `at (2000,4000)` | 0, [] | 0 |
| Replace door by opening | 2, E_OPENING_NIB | 0 |
| Replace the door statement with `window on r.top width 900` | 2, E_OPENING_NIB | no nib error, entrance still missing |

Expected original exit 0. S73 and `node dist/cli.js explain E_OPENING_ON_DEMOLISHED_WALL --json` say the removed wall “encloses nothing, hosts nothing and counts in no area”. By S75 both live corners leave 2000 − 450 − 100 = 1450 mm to the jamb, above 100 mm. In [44](report/logs/44.json) the suggested change moves the entrance from 4600 to 4730. Using `at (gallery.cx,gallery.bottom)` keeps it centred, lint 0. Net area 8.96 × 4.96 = 44.4416 m², reported 44.44.

Filter demolished meeting walls out of the room-hosted nib test and its suggestions. Keep the refusal for hosting **on** a removed wall (45). Route to `compile()` opening resolution, likely `src/opening-junctions.ts` (RM9.545) and `src/opening-relation.ts` (RM9.563). Related RM9.566/571 fixed `open between` width, RM9.543 concerns `openRunsOf` reachability. This is an explicit opening refused before lint. No exact card or peer match.

### H1 · Medium · Unclear hint · One rejected use turns into missing rooms

```arch
plan "P" { room id=r at (0,0) size 4000x4000 uses shop window on r.top width 900 }
```

`node dist/cli.js lint - --strict --json` → 2, `E_PARSE` “Expected one or more room uses (living|kitchen|dining|bedroom|bath|wc|hall|circulation|storage|utility|office|entry|garage) after "uses" but found "shop"”, then `E_UNKNOWN_REF` “Unknown room \"r\" in the datum `r.top`”. Its fix starts “Declare it with `let`, pass it as a parameter, or fix the typo”. Inserting `let r = 1` reproduces both errors. Changing only `uses shop` to `label "Shop"` clears both and leaves the independent missing-wall error in this reduction. In complete [19](report/logs/19.json) the same edit clears **eight** diagnostics, including “no room is written beside it” despite two room statements. In [13](report/logs/13.json) four secondary errors clear too.

Expected from S74 (the datum belongs to a room), K230–233 and the list in the parse message: suggest fixing the rejected room first. For a room-edge reference, point to the room declaration and omit the scalar advice. In S74 replace the ellipsis after garage with “repeat listed uses only, use a label for other names”. Routing: `spec.llm.md` room grammar (generated), CLI `lint()` and `explain E_UNKNOWN_REF` fix selection. No duplicate. RM9.664 concerns recommending function names, RM9.563 concerns JSON losing a binding.

### H2 · Medium · Unclear hint · An upper room is called unknown to the plan

```arch
plan "P" { level 0 { room id=a at (0,0) size 4000x4000 } level 1 { room id=b at (0,0) size 4000x4000 } }
```

`node dist/cli.js describe - --room b --json` → 3 with empty stdout and stderr `error: unknown room "b" (did you mean "a"?) (plan has 1: a)`. Adding `--level 1` → 0, `"filtered": true`, room b, area 16. Same with `--room sleep` in 42, “plan has 1: office”. K413–415 recommends filtering, S93 says IDs are scoped to levels. `describe --help` explains top-level display selection. Keep the scope and say “No b on level 0. Try --level 1 --room b” before spelling guesses. Add that example to K. See `src/cli/commands-analyze.ts` → `cmdDescribe`, `src/describe/select-rooms.ts` → `describeRooms` per hunt-36 C7/G3, which cover empty filters and fixture schedules. No exact card or peer match.

### H3 · Medium · Unclear hint · Excluding the only room creates another refusal

```arch
plan "P" { room id=r polygon (0,0) (4000,0) (0,4000) walls from rooms exterior 200 partition 100 }
```

`node dist/cli.js lint - --strict --json` → 2, `E_ROOM_NOT_RECTANGLE`. Hint “Leave the room out with `except r` and draw its walls by hand, or split it into rectangles.” Append the following before the closing brace.

```arch
{ except r } wall exterior thickness 200 { (0,0) (4000,0) (0,4000) close } door at (2000,0) width 900
```

Same command → 2, `E_WALLS_FROM_NO_ROOMS`, “`walls from rooms` has no room to derive walls from: `except` leaves out every room written beside it”. Delete `walls from rooms exterior 200 partition 100 { except r }` → 0, `[]`. A triangle cannot be tiled exactly by finitely many axis-aligned rectangles. S74, S88 and K220 imply explicit vertices and 1 − 1 = 0 eligible rooms. Say “Replace walls from rooms with a wall tracing the polygon. Use except only if other rooms remain.” Route to the `compile()` wall derivation diagnostic and `skills/archlang/SKILL.md` placement section. See [55](report/logs/55.json). RM9.33 concerns disconnected groups that can retain rooms. No exact card or peer match.

### D3 · Medium · Documentation · An enclosed court needs centreline coverage

```arch
plan "P" { room id=u polygon (0,0) (9000,0) (9000,6000) (6000,6000) (6000,3000) (3000,3000) (3000,6000) (0,6000) room id=s at (0,6000) size 9000x3000 walls from rooms exterior 200 partition 100 outdoor paving at (3100,3100) size 2800x2800 }
```

`node dist/cli.js lint - --strict --json` → 2, `E_ROOMS_NOT_TILING` includes “the rooms enclose a hole x 3000–6000, y 3000–6000 that is uncovered” and “a hole must be covered exactly by `outdoor` surfaces (a courtyard) or by a `void`”. The sole hint says “Write the leftover floor (a corridor, a lobby) as a room of its own, so every part of the floor belongs to a room and the rooms meet edge to edge.” That changes the brief. At (3000,3000) size 3000x3000 the tiling error disappears. This reduction still has no doors.

S88 asks for rooms “tiling one floor”, K214–216 says to make the corridor a room, S86 puts outdoor ground outside the building. Add one sentence to the generated `spec.llm.md` walls rule and K214. “For a courtyard enclosed by rooms, cover the hole exactly to wall centrelines with outdoor surfaces. Outdoor area includes the parts under the walls.” Give this option in `lint()` hints too. On [32](report/logs/32.json), `python3 report/replay.py show 32 -1 | node dist/cli.js describe - --json --select totals,outdoor` gives `"outdoor_area_m2": 16`. The clear rectangle is (4 − 0.2)² = 14.44 m². S86 does not promise net outdoor quantities. No geometry defect claimed. Related RM9.33 (detached floors), RM8.5b (JSON), hunt-42 G2 (gap rounding), no matching coverage instruction.

### D1 · Low · Documentation · The first anchor instruction promises too much

K243–246 says “Both are closed-form and never float or penetrate.” In plan 01 that led to a wall collision. K251–256 and S78 give the correct distinction. In `skills/archlang/SKILL.md`, placement sugar, replace that sentence with “For an edge or corner against walls, add `flush` to measure from the inner face.” The `lint()` wall-collision check works.

```arch
plan "P" { room id=r at (0,0) size 4000x4000 walls from rooms exterior 200 partition 100 door on r.bottom at center width 900 furniture bed in r anchor right }
```

`node dist/cli.js lint - --strict --json` → 2, `W_FURNITURE_WALL_COLLISION`, “Furniture \"bed\" penetrates the exterior wall at x 4000 — 100 mm into its 200 mm thickness.” The inner face is x=3900. Adding `flush` → 0, `[]`. No matching card or peer finding. RM9.604 concerns repair at negative coordinates.

### D2 · Low · Documentation · Garage accepts a lift clause

```arch
plan "P" { room id=r at (0,0) size 4000x4000 walls from rooms exterior 200 partition 100 door garage on r.bottom at center width 2400 lift vertical }
```

`node dist/cli.js lint - --strict --json` → 0, `[]`. K364–365 says “`garage` takes no clause at all”. S75 lists `garage: lift` and distinguishes the head requirement, which [20](report/logs/20.json) hits with standard lift. Replace the K sentence with “A garage accepts lift. Standard and high need head. Omit swing, hinge, slide and open.” Surface: `skills/archlang/SKILL.md`, pick the door kind. Related `src/elements/door.ts:resolveLift` per hunt-38 L6. Group with that report for triage. L6 targets the error summary, hunt-40 exercised the panel, neither identifies the K sentence. Fold the correction into RM9.786 L6. Count it as related existing work.

## Confirmed duplicate kept out of the new findings

**Medium · Documentation · hunt-38 M2.** `plan "P" { level 0 { height 3300 } }` via `node dist/cli.js lint - --strict --json` reports `E_PARSE`, “Unknown statement \"height\"” instead of S93’s `E_LEVEL_MIX`. In [40](report/logs/40.json) moving the height into the header fixes it. Align the generated spec and suggest the header directly. Peer routing identifies `scripts/gen-llm-spec.ts` level template and `src/parser.ts` → `#parseLevel`, `#readBodyStatement`, `#checkLevels`. Already covered by RM9.786 M2.
