# First-use audit of ArchLang 1.84.0

**60 original plans, all 60 clean in both strict commands after editing.** Twenty-four first drafts failed strict lint. One more (11) passed lint with a broken hard constraint and failed strict validation. In total **25 plans needed edits**. Routine drafting mistakes are included in that count.

The most consequential finding is P1. A removed partition can still force a retained entrance to move. On plan 44 changing only the way the same centre is addressed cleared the refusal. **Run `validate --strict` as well as `lint --strict`** for plans with hard constraints.

[Every trial and hint assessment](report/ledger.md) · [Drafts and logs](report/) · [Minimal inputs, controls and actual outputs](report/probes.json) · [Ten most frequent obstacles](#ten-most-frequent-obstacles)

## Outcomes

Each category has six distinct briefs. The last column counts every reported diagnostic, including consequences of one parse error. Clean trials have zero edits and no hint to grade.

| Plans | Type | First lint failed | Additional validate failure | Edit rounds | Diagnostics |
|---|---|---:|---:|---:|---:|
| 01–06 | Home | 3 | 0 | 4 | 6 |
| 07–12 | Office | 1 | 1 | 2 | 2 |
| 13–18 | Clinic | 2 | 0 | 3 | 7 |
| 19–24 | Shop | 4 | 0 | 4 | 12 |
| 25–30 | School | 3 | 0 | 3 | 3 |
| 31–36 | Yard or courtyard | 2 | 0 | 2 | 8 |
| 37–42 | Multiple storeys | 1 | 0 | 1 | 1 |
| 43–48 | Retrofit | 2 | 0 | 2 | 2 |
| 49–54 | L-shaped rooms | 4 | 0 | 4 | 4 |
| 55–60 | Slanted edges | 2 | 0 | 3 | 5 |
| **Total** | | **24** | **1** | **28** | **50** |

- **35** needed no change, **22** needed one round and **3** needed two. The second rounds were kitchen landings after sizing the table (06), a wide leaf after restoring the room (13), and a new refusal introduced by following the exclusion hint (55).
- The 88 distinct plan revisions produced **41 errors and 8 warnings in strict lint**. Strict validation added one warning in 11. Of the 28 edits, 22 had a usable next edit for every reported code. Six required interpretation, manual conversion or ignoring part of the advice (13, 19, 21, 40, 44, 55). In 19, a single edit resolved eight diagnostics. In 32, six missing walls all pointed to the correct root error.
- **Eight distinct findings** after setting aside two existing work items. One concerns program behaviour, four concern hints and three concern documentation. These eight touched ten plans (01, 11, 13, 19, 29, 32, 42, 44, 55, 58), including one follow-up inspection on a clean plan (42). The commands used for reductions, comparison runs and verification are excluded from trial counts.

Baseline `c2530c28cc38a9fe687ca706f669f84ff6177678` (origin/main at branch creation), Linux, Node 24.22.3, Python 3.12. I wrote the briefs and plans from scratch using README.md (R), spec.llm.md (S), skills/archlang/SKILL.md (K) and local CLI output. No paid generation or product source inspection. The roadmap and peer reports serve only for deduplication and routing. This is a structured exercise by one author with deliberate first-use choices. Frequencies describe only these 60 plans.

## Replay

Run `npm ci`, `npm run build`, then `python3 report/replay.py` at the repository root. Seed 440060 fixes replay order. Text and edits are literal. Each header in `report/drafts*.txt` gives an ID, category and brief. Dimensions are nominal mm unless stated otherwise. The runner wraps each body in a named plan. `python3 report/replay.py show 02 0` prints the first draft, `show 02 -1` the final. Pipe either into `node dist/cli.js lint - --strict --json`. One round means one edited source between strict runs, even if several lines changed. Deterministic reruns and isolated probes are excluded.

[Edit log](report/edits.json) records the judgement and document trail per diagnostic code per round, then the exact substitutions. [Run logs](report/logs) preserve exit, stderr, **all** diagnostic objects in order, including repeated codes, and final room IDs and centreline areas from `node dist/cli.js describe - --json`. Empty diagnostics and exit 0 are both required. No warning suppression. “Yes” means the given message, fix or hint supplied a usable correction on the next draft for that issue. Other issues can remain.

The default replay is read-only. It compares the diagnostic objects and measurements with the saved records, rechecks the extra validation failure and requires clean final `lint` and `validate`. It checks 111 room occurrences against independently calculated **plan sums** in `AREAS`, every storey once, and checks reachable levels in 37–42. It checks selected net measurements separately. Example 01 gives (4.4 − 0.2) × (3.8 − 0.2) = 15.12 m² net. No inference about actual accessibility, daylight or structural safety follows from a pass.

Run `python3 report/probes.py` to replay 36 reduced cases and controls. [Probe results](report/probes.json) give the exact command, source, exit, stderr and relevant JSON, including full diagnostics. Markdown quotes excerpts. All CLI invocations use the local build. Report lines refer to the baseline [README](README.md), [spec](spec.llm.md) and [skill](skills/archlang/SKILL.md). Internal file and function references are leads taken from the allowed material, cards and peer reports. Where those identify no private symbol, I give the documented function, CLI operation and diagnostic or documentation section. No source-level ownership claim is implied.

## Deduplication before ranking

I grouped repeated symptoms by the correction and checked [cards.md](docs/plans/product-roadmap/cards.md) and the peer REPORT.md files for the same trigger, observed result and requested change. I searched by diagnostic code, wording, feature and nearby topics, including Chinese card descriptions. A shared error code alone does not establish duplication. Each “no match” below refers to these snapshots, with the missing report excluded.

| hunt | tip | hunt | tip |
|---|---|---|---|
| 34 | 48d00c5b6 | 41 | c460a2685 |
| 35 | 3fd17c3c5 | 42 | 4f9aad7ab |
| 36 | 124bd1a8a | 43 | 6142162ef |
| 37 | 8c671aedd | 44 | this report |
| 38 | 8d6066a0a | 45 | 030817334 |
| 39 | 498092189 | 46 | 002a89893, opening commit only, no report to compare |
| 40 | 31c462ac3 | 47 | 9d8e05832 |

I removed **hunt-38 M2** (exact duplicate, RM9.786) and grouped **D2** with hunt-38 L6 under that same card. The two anchor collisions count as one finding, as do the two unsupported room uses. Details of already tracked work follow the new findings.

## New findings in severity order

High means the recommended workflow can reject a viable drawing or change a fixed requirement. Medium means a misleading check, cascade or documented path that can require a second correction. Low means a local contradiction with a working remedy nearby.

### P1 · High · Program · A removed partition still blocks an opening on a retained wall

```arch
plan "P" { room id=r at (0,0) size 4000x4000 walls from rooms exterior 200 partition 100 wall partition thickness 100 status demolish { (2000,0) (2000,4000) } door on r.bottom at center width 900 }
```

`node dist/cli.js lint - --strict --json` → 2, `E_OPENING_NIB`, “Door "door_1" is refused, not moved: wall "partition_1" stands inside its span x 1550–2450. A jamb needs at least 100 mm of wall to a meeting wall's face (the larger of 100 mm and half the 200 mm wall)”. The hint moves it 600 mm either way. The host is the retained bottom edge. Only the perpendicular partition is removed.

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

`node dist/cli.js lint - --strict --json` → 2, `E_PARSE` “Expected one or more room uses (living|kitchen|dining|bedroom|bath|wc|hall|circulation|storage|utility|office|entry|garage) after "uses" but found "shop"”, then `E_UNKNOWN_REF` “Unknown room "r" in the datum `r.top`”. Its fix starts “Declare it with `let`, pass it as a parameter, or fix the typo”. Inserting `let r = 1` reproduces both errors. Changing only `uses shop` to `label "Shop"` clears both and leaves the independent missing-wall error in this reduction. In complete [19](report/logs/19.json) the same edit clears **eight** diagnostics, including “no room is written beside it” despite two room statements. In [13](report/logs/13.json) four secondary errors clear too.

Suggest fixing the rejected room first. S74 and K230–233 tie that datum to a room, and the parser already identifies the unsupported use. For a room-edge reference, point to the room declaration and omit the scalar advice. In S74 replace the ellipsis after garage with “repeat listed uses only, use a label for other names”. Check the `spec.llm.md` room grammar (generated), `src/parser.ts` (parser entry per hunt-38 M2), CLI `lint()` and `explain E_UNKNOWN_REF` fix selection. No duplicate. RM9.664 concerns recommending function names, RM9.563 concerns JSON losing a binding.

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

Same command → 2, `E_WALLS_FROM_NO_ROOMS`, “`walls from rooms` has no room to derive walls from: `except` leaves out every room written beside it”. Delete `walls from rooms exterior 200 partition 100 { except r }` → 0, `[]`. A triangle cannot be tiled exactly by finitely many axis-aligned rectangles. S74, S88 and K220 imply explicit vertices and 1 − 1 = 0 eligible rooms. Say “Replace walls from rooms with a wall tracing the polygon. Use except only if other rooms remain.” Route to the `compile()` wall derivation diagnostic in the area of `src/elements/walls-from-rooms.ts` (cards.md line 225) and `skills/archlang/SKILL.md` placement section. See [55](report/logs/55.json). RM9.33 concerns disconnected groups that can retain rooms. No exact card or peer match.

### D3 · Medium · Documentation · An enclosed court needs centreline coverage

```arch
plan "P" { room id=u polygon (0,0) (9000,0) (9000,6000) (6000,6000) (6000,3000) (3000,3000) (3000,6000) (0,6000) room id=s at (0,6000) size 9000x3000 walls from rooms exterior 200 partition 100 outdoor paving at (3100,3100) size 2800x2800 }
```

`node dist/cli.js lint - --strict --json` → 2, `E_ROOMS_NOT_TILING` includes “the rooms enclose a hole x 3000–6000, y 3000–6000 that is uncovered” and “a hole must be covered exactly by `outdoor` surfaces (a courtyard) or by a `void`”. The sole hint says “Write the leftover floor (a corridor, a lobby) as a room of its own, so every part of the floor belongs to a room and the rooms meet edge to edge.” That changes the brief. At (3000,3000) size 3000x3000 the tiling error disappears. This reduction still has no doors.

S88 asks for rooms “tiling one floor”, K214–216 says to make the corridor a room, S86 puts outdoor ground outside the building. Add one sentence to the generated `spec.llm.md` walls rule and K214. “For a courtyard enclosed by rooms, cover the hole exactly to wall centrelines with outdoor surfaces. Outdoor area includes the parts under the walls.” Give this option in `compile()` wall derivation hints (`src/elements/walls-from-rooms.ts` per cards.md line 225) too. On [32](report/logs/32.json), `python3 report/replay.py show 32 -1 | node dist/cli.js describe - --json --select totals,outdoor` gives `"outdoor_area_m2": 16`. The clear rectangle is (4 − 0.2)² = 14.44 m². S86 does not promise net outdoor quantities. No geometry defect claimed. Related RM9.33 (detached floors), RM8.5b (JSON), hunt-42 G2 (gap rounding), no matching coverage instruction.

### D4 · Medium · Documentation · A column’s position and the axis check use different points

```arch
plan "P" { axes { x at 1200, 4000 y at 1200, 4800 } column id=c at (axis.1,axis.A) size 300x300 keep on axis 1 c }
```

| Command | Actual |
|---|---|
| `node dist/cli.js lint - --strict --json` | 0, “no warnings”, `[]` |
| `node dist/cli.js validate - --strict --json` | 2, `W_KEEP_VIOLATED`, “that column is 150 mm right of the axis.” Hint includes “`c` at 1350, `axis 1` at 1200.” |
| Same validate after `at (axis.1 - 150,axis.A - 150)` | 0, `[]` |

S80 shows only `column [id=…] at (x,y) size <W>x<H>`. S101 says a broken hard keep “fails --strict”. R33–35 and K39–40 give the precise command and `node dist/cli.js explain W_KEEP_VIOLATED --json` says it “never reaches `lint()`”. The measured centre is 1200 + 300/2 = 1350. In generated `spec.llm.md` mark the column origin top-left, show subtracting half the size for a centred column, and put `validate` before `--strict` in the keep line. Keep the two commands' behaviour. See the [extra validation round](report/logs/11.json). RM9.15 concerns keep wording generally, RM9.87 room spans. No matching card or peer finding.

### H4 · Low · Unclear hint · A slanted room still gets an anchor suggestion

```arch
plan "P" { room id=r polygon (0,0) (4500,0) (4500,4000) (1000,4000) furniture bed in r anchor right }
```

`node dist/cli.js lint - --strict --json` → 2, `E_PLACE_POLY`. The message correctly says “Place it with `at (x,y)` (plus `rotate`) instead.” The separate `fix` field starts “Name a side with one run or a corner that is a vertex of the ring”. Right is already one 4 m vertical run. Changing to the actual vertex `top-right` gives the same error. S74 says a slanted polygon refuses anchors. A model following S157 may read only `fix`. Limit the side/corner advice to rectilinear rings and lead with `at` otherwise. See [58](report/logs/58.json), where the message worked, and compare 51 where the general fix makes sense. Review `compile()` placement and `explain E_PLACE_POLY`, generated `spec.llm.md` S74, S157. No matching card or peer finding.

### D1 · Low · Documentation · The first anchor instruction promises too much

K243–246 says “Both are closed-form and never float or penetrate.” In plans 01 and 29 that led to a wall collision. K251–256 and S78 give the correct distinction. In `skills/archlang/SKILL.md`, placement sugar, replace that sentence with “For an edge or corner against walls, add `flush` to measure from the inner face.” The `lint()` wall-collision check works.

```arch
plan "P" { room id=r at (0,0) size 4000x4000 walls from rooms exterior 200 partition 100 door on r.bottom at center width 900 furniture bed in r anchor right }
```

`node dist/cli.js lint - --strict --json` → 2, `W_FURNITURE_WALL_COLLISION`, “Furniture "bed" penetrates the exterior wall at x 4000 — 100 mm into its 200 mm thickness.” The inner face is x=3900. Adding `flush` → 0, `[]`. No matching card or peer finding. RM9.604 concerns repair at negative coordinates.

## Existing work excluded from the new findings

**Medium · Documentation · hunt-38 M2.** `plan "P" { level 0 { height 3300 } }` via `node dist/cli.js lint - --strict --json` reports `E_PARSE`, “Unknown statement "height"” instead of S93’s `E_LEVEL_MIX`. In [40](report/logs/40.json) moving the height into the header fixes it. Align the generated spec and suggest the header directly. Peer routing identifies `scripts/gen-llm-spec.ts` level template and `src/parser.ts` → `#parseLevel`, `#readBodyStatement`, `#checkLevels`. Already covered by RM9.786 M2.

### D2 · Low · Documentation · Garage accepts a lift clause

```arch
plan "P" { room id=r at (0,0) size 4000x4000 walls from rooms exterior 200 partition 100 door garage on r.bottom at center width 2400 lift vertical }
```

`node dist/cli.js lint - --strict --json` → 0, `[]`. K364–365 says “`garage` takes no clause at all”. S75 lists `garage: lift` and distinguishes the head requirement, which [20](report/logs/20.json) hits with standard lift. Replace the K sentence with “A garage accepts lift. Standard and high need head. Omit swing, hinge, slide and open.” See the door-kind section in `skills/archlang/SKILL.md`. Related `src/elements/door.ts:resolveLift` per hunt-38 L6. Group with that report for triage. L6 targets the error summary, hunt-40 exercised the panel, neither identifies the K sentence. Fold the correction into RM9.786 L6. Count it as related existing work.

## Unconfirmed and scope limits

**U1 · Potential medium · Escalator opening policy.** The language guide S81 says “MULTI-STOREY (`elevator`, `escalator` too)” before describing shared shafts and a void above the flight. `node dist/cli.js explain W_STAIR_NO_VOID --json` specifically describes a stair. This leaves the intended escalator rule unclear.

```arch
plan "P" { level 0 { room id=r at (0,0) size 6000x6000 walls from rooms exterior 200 partition 100 door on r.bottom at center width 900 escalator id=s at (1200,2000) size 3600x1000 dir up } level 1 { room id=r at (0,0) size 6000x6000 escalator id=s at (1200,2000) size 3600x1000 dir down } }
```

`node dist/cli.js lint - --strict --json` → 0, `[]`. Replace both `escalator` words by `stair` → 2, `W_STAIR_NO_VOID`, “No void opens across the head of the flight that climbs from level 0 to the stair in the room on level 1”. Same comparison on the full drawing below.

```sh
python3 report/replay.py show 39 0 | node dist/cli.js lint - --strict --json
python3 report/replay.py show 39 0 | sed 's/escalator/stair/g' | node dist/cli.js lint - --strict --json
```

NEED-DECISION Should the shared-id rule alone extend to escalators, or should the missing-void warning extend too? If stair-only, qualify the second half of S81. If the check is shared, the solid floor above should produce a warning. Related RM9.780 and hunt-40 probe concern the coverage test for stairs (`src/lint/rules/stairs.ts`, `arrivesUnderFloor`). No exact match found. Excluded from the confirmed issue and failure totals.

The exact internal causes and duplication against hunt-46 remain unverified.

## Verification

The complete replay and the 36-control comparison passed. `docker-init -s -- npm run check:quick` passed all four steps, including 49 tests across seven files. An earlier run flagged report JSON formatting. After formatting, the index guard caught two newly written probe files before staging. Both conditions were corrected in the report files or index. No product edits, timeout changes, full test run or CI result.

## Ten most frequent obstacles

Count one plan per cause across all rounds. A plan can have several causes. A cascade counts once. Separate a real short jamb from the false refusal P1. Rank by frequency, then higher severity, then first ID. This list includes correctly enforced rules encountered while writing. Keys name controls in [probes.json](report/probes.json). Each is directly reproducible on stdin. Suggested changes to the quick reference are small authoring aids.

| Rank | Plans | Obstacle and evidence | Smallest useful change |
|---:|---|---|---|
| 1 | 3 · 07, 13, 25 | Wide hinged leaf, `leaf` → W_LEAF_TOO_WIDE | Add the 1219 mm limit from K354 to S75. Show `double` at 1600 and `sliding` when two leaves cannot pass at the stated width. |
| 2 | 2 · 13, 19 | Custom room use, H1 → E_PARSE and secondary references | Close the S74 list explicitly. Show `label "Clinic"` and direct dependent errors to the failed room. |
| 3 | 2 · 01, 29 | Bare anchor, D1 → W_FURNITURE_WALL_COLLISION | Add `flush` in the first K243 example and remove the unconditional promise. |
| 4 | 2 · 02, 06 | No default sofa or dining table size, `size` → E_FURN_SIZE | Next to S78’s list give two counterexamples, `sofa … size 2000x900` and `dining_table … size 1600x900`. |
| 5 | 2 · 02, 54 | Jamb too near a live wall, `nib` → E_OPENING_NIB | Add the calculation to K219. For a 900 door, a 200 end wall and 100 nib, minimum centre offset is 450 + 100 + 100 = 650 mm. |
| 6 | 2 · 20, 27 | Door-kind clauses, `lift` → E_DOOR_LIFT and `slide` → E_DOOR_KIND_CLAUSE | In K363–365 show `lift standard head 2400` and omit `swing` on plain sliding doors, as in S75. |
| 7 | 2 · 21, 24 | Room openings lack a valid datum, `datum` → E_OPENING_DATUM | Mark percentages as wall-only in K235. Say “write at center for a cased opening too”. For 21 replace 20% of 6800 by 1360 from start. |
| 8 | 2 · 50, 53 | Two shared runs, `shared` → E_OPENING_HOST_AMBIGUOUS | Link K217 to the S40 example. Lead with the two measured alternatives already in the hints. |
| 9 | 2 · 51, 58 | Polygon placement, H4 → E_PLACE_POLY | In K243 distinguish L side anchors from slanted rooms. Give an `at` example for a table in one leg. |
| 10 | 1 · 44 | Removed wall still forces a move, P1 → E_OPENING_NIB | Ignore removed **meeting** walls in the nib calculation. Keep checking the host itself. |

Other one-plan causes tied for tenth include kitchen worktop requirements (06), the column origin (11), pocket storage (17), court coverage (32), deck rail (34), a misplaced height (40), an actually demolished host (45) and excluding the last room (55). The extra room-filter inspection on 42 did not require a drawing edit and is outside this ranking.
