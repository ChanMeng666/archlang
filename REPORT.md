# HUNT-51: is every checkable sentence in the docs true of the program?

**41 confirmed mismatches: 13 P2 and 28 P3. No P1.** Base `e65a1e4485f5cb4e653f1b92353650da7ea9c3a5`
(`integration/batch-0101e`), version 1.88.0, Linux, Node 22. Read only: this branch adds this report and
[`report/run.mjs`](report/run.mjs), nothing else.

P2: a wrong result, or a page that sends the reader the wrong way. P3: a wrong number, limit or list.

## Replay

`npm ci && npm run build`, then `node report/run.mjs` (or `node report/run.mjs L1 L9`). Inputs are fixed and there is
no randomness. The script works in a new temporary directory. 42 checks run 1,125 inputs: 42 mismatches
(L39 is the second case of L1), and 33 control inputs that must behave as documented all do. It was run twice from
an empty directory with the same output. A row prints `AGREE` once page and program match.

## What was checked

- **Code fences.** 787 distinct `arch` fences from 131 Markdown files were compiled. 13 gave an error or did not raise
  the code beside them. 12 are syntax templates or fragments without their plan; the other is L12.
- **Claims.** `spec.llm.md`, `docs/cli-reference.md` with `--help`, `docs/language-reference.md`, `docs/analysis.md`,
  `docs/intent.md`, `docs/furniture.md`, `docs/error-codes.md`, the MCP tool descriptions and README, and the short
  guides were read and turned into inputs: limits at, below and above; each member of a list; exit codes; each remedy
  of a `fix`. That was some thousands of small inputs. They were not logged one by one, so only the replay's
  count is exact.
- **Held.** The CLI's exit codes and refusals, the examples of all 18 MCP tools, every claim tried in `spec.llm.md`, the
  worked JSON in `analysis.md`, the catalogue's fixture sizes and the lint profiles' thresholds.

Each finding was compared with `cards.md` and with the reports of HUNT-17 to HUNT-48, by code, function and
subject. HUNT-46 has no report. **None is a duplicate.** Near misses are named in the finding.

Inputs below go inside `plan "E" { units mm … }` unless they say otherwise.

## Summary

| Id | Severity | Finding |
|---|---|---|
| [L1](#l1) | P2 | `impact --lock` and `diffPlans` do not see a changed placement rule |
| [L9](#l9) | P2 | The soil band of a retaining wall tapers along the whole straight run at a sharp arc corner |
| [L4](#l4) | P2 | A second `title` block drops every field of the first, and the warning says either line may go |
| [L2](#l2) | P2 | “or add a `flat`” never clears `E_ROOF_CEILING` for linings that miss each other |
| [L3](#l3) | P2 | The fixes of `E_LEVEL_MIX` and `E_STRIP_NEST` send a `strip` back and forth |
| [L5](#l5) | P2 | `W_CONNECTOR_AMBIGUOUS` stops 50 mm before its stated limit |
| [L6](#l6) | P2 | An 850 mm gap is reported as 950 mm, “wider than a 900 mm doorway” |
| [L7](#l7) | P2 | A table under a pergola, gazebo, umbrella or greenhouse warns as a collision |
| [L8](#l8) | P2 | A lining in front of the shell loses its ground figures |
| [L10](#l10) | P2 | The MCP `compile` tool's list of what Plan JSON loses is short by ten kinds of thing |
| [L11](#l11) | P2 | `style furniture { fill }` does not drop the pale floor wash |
| [L12](#l12) | P2 | The first example of `expect` marks a warning that is never raised |
| [L13](#l13) | P2 | “No leader line is drawn.” One is |
| [L14](#l14) | P3 | The 0.05 m² limit of `diffPlans` reports smaller changes and misses larger ones |
| [L15](#l15) | P3 | Seven more kinds raise `W_FOOTPRINT_TRANSPOSED` than the page lists |
| [L16](#l16) | P3 | `W_HOB_UNDER_WINDOW` reaches 30 mm from the wall face, not 300 mm from its centreline |
| [L17](#l17) | P3 | `W_DIM_INSIDE` ignores `offset 0` and a line in the outer wall's body |
| [L18](#l18) | P3 | `W_SWING_OBSTRUCTED` reports “0 mm short” |
| [L19](#l19) | P3 | A WC pan of exactly twice the figure is skipped |
| [L20](#l20) | P3 | `E_OUTDOOR_RAIL` is never raised for an unknown edge word |
| [L21](#l21) | P3 | An absolute import path inside the root does not resolve |
| [L22](#l22) | P3 | The page calls ground a balcony that writes `steps`; no balcony can |
| [L23](#l23) | P3 | The walk grid is sized from the bounding box, not the plan's area |
| [L24](#l24) | P3 | Room adjacency uses a fixed 200 mm, not “one partition thickness” |
| [L25](#l25) | P3 | `walls[].height` appears though no `height` is written |
| [L26](#l26) | P3 | Symmetry reads a lift's entry side, which the table leaves out |
| [L27](#l27) | P3 | The German `sheet text` starter leaves an English line |
| [L28](#l28) | P3 | The WoFlV table's notes cannot be translated |
| [L29](#l29) | P3 | Three more options change the SVG |
| [L30](#l30) | P3 | `data-arch-kind` takes seven values the page does not list |
| [L31](#l31) | P3 | Ten of 63 lint skip reasons are nowhere on the page that lists “The reasons:” |
| [L32](#l32) | P3 | Two old counts in `axonometric.md` |
| [L33](#l33) | P3 | `datum level` is missing from the closed list of what may stand beside `level` blocks |
| [L34](#l34) | P3 | `W_ROOM_TOO_NARROW` leaves out the UK hall width |
| [L35](#l35) | P3 | “Family” does not yield to storage, utility or office |
| [L36](#l36) | P3 | The stage table leaves out three element kinds |
| [L37](#l37) | P3 | Most `--json` runs print no `source_hash` |
| [L38](#l38) | P3 | The count of unexplained overrides is out of date |
| [L40](#l40) | P3 | One remedy for `W_SEAT_DRAWN_TWICE` raises another warning |
| [L41](#l41) | P3 | `validate --help` leaves out kinds of brief that fail the gate |
| [L42](#l42) | P3 | The step figure for the shipped examples is out of date |

## Findings

<a id="l1"></a>
### L1 · P2 · `impact --lock` and `diffPlans` do not see a changed placement rule

- **Page:** `docs/language-reference.md:6426` “A different placement rule on the same wall between the same spaces gives `changed`, even if the centre stays put.” Also `:5306`, `docs/edit-one-room.md:62`, `docs/cli-reference.md` (`impact`) and `docs/error-codes.md:2033` (“changed its placement rule”).
- **Input:**

```text
room id=a at (0,0) size 4000x4000
room id=b at (4000,0) size 4000x4000
walls from rooms exterior 200 partition 100
door id=k between a and b at center width 900      # new file: at 2000 from start
```

- **Run:** `archlang impact new.arch --against old.arch --lock k`; `diffPlans(old, new)`
- **Actual:** exit 0, `Locked (1): none changed`; `openings: []`. The same for `2000 from start` → `2000 from end` and `center` → `2000 from end`.
- **Expected:** exit 2 and one `changed` row. The two rules are not the same: with both rooms grown to 5000 the door lands at y 2500 and y 2000. A lock therefore passes an edit that will move the door at the next resize. Second case (L39): room b rewritten from `at (4000,0)` to `right-of a` also gives `lock.ok: true`.
- **Where:** `src/describe/fabric.ts` (the relation keeps the host and drops `at …`), `diffOpenings` in `src/diff.ts`, `openingDetail` in `src/impact.ts`, `compareLocks` in `src/lock.ts`

<a id="l9"></a>
### L9 · P2 · The soil band of a retaining wall tapers along the whole straight run at a sharp arc corner

- **Page:** `docs/language-reference.md:1336` “The band runs along the marked face and is one wall thickness wide”; `:1343` a band is cut only “where the other edge becomes the nearer”.
- **Input:**

```text
wall id=w exterior thickness 200 retaining right { (0,0) (20000,0) arc (18500,400) radius 3000 cw }
```

- **Run:** `archlang compile ret.arch -o ret.svg`, then read the `hatch-soil` path
- **Actual:** `M 0,100 L 19561.64,100 L 19531.25,105.66 L 18476.56,197.55 L 0,300 Z`: at x 10000 the outer edge is y 244.6, a band of 145 mm. No diagnostic.
- **Expected:** y 300 at x 10000 (200 mm of band). That point is 300 mm from its own edge and about 8.5 m from the arc. The same corner with a straight return does give 300.
- **Where:** `byRays` in `src/elements/wall-soil-band.ts`, the last loop that thins the outer points: it drops a point when the chord stays below the limit, however far below

<a id="l4"></a>
### L4 · P2 · A second `title` block drops every field of the first, and the warning says either line may go

- **Page:** `docs/error-codes.md:6888` “A clause of the earlier statement the later one does not write still applies, and the warning names it”; `docs/language-reference.md:104`.
- **Input:**

```text
title { project "ALPHA" }
title { drawn_by "BETA" }
room at (0,0) size 4000x3000
```

- **Run:** `archlang compile t.arch --json`
- **Actual:** ALPHA is not on the sheet. `W_SETTING_REPEATED` names no lost field; its hint is “delete the earlier or the later one”, and either choice loses a field.
- **Expected:** ALPHA still applies and the warning names it, as it does for `scale 1:50 hidden` then `scale 1:100`. Or the page leaves `title` out and the warning names the lost field.
- **Where:** `#settingWritten` in `src/parser.ts`: callers pass no clauses for `title`

<a id="l2"></a>
### L2 · P2 · “or add a `flat`” never clears `E_ROOF_CEILING` for linings that miss each other

- **Page:** `docs/error-codes.md:2579` “bring the two heights closer or add a `flat`”; the message says the same.
- **Input:**

```text
wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
roof overhang 500 ridge x pitch 45 eaves 4400 ceiling 4400 flat 5000 up ceiling 400
```

- **Run:** `archlang compile r.arch --json`, with `flat` from 4400 to 12400 in 50 mm steps
- **Actual:** `E_ROOF_CEILING` for all 161 values, and without `flat`.
- **Expected:** The advice should work or go. By hand: the linings miss when high ≥ low + slope × span (4400 ≥ 400 + 1 × 3800). A flat part must sit at or above 4400, which the low side reaches only past the far wall, and that is refused. Closer heights do work (`up ceiling 601`).
- **Where:** `sidedLining` in `src/elements/roof.ts`, `src/error-catalog/walls.ts`

<a id="l3"></a>
### L3 · P2 · The fixes of `E_LEVEL_MIX` and `E_STRIP_NEST` send a `strip` back and forth

- **Page:** `docs/error-codes.md` E_LEVEL_MIX names `strip` and says “Move the statement inside the `level` block it belongs to”; E_STRIP_NEST says “Move the `strip` to the plan body”.
- **Input:**

```text
strip right at (0,0) gap 0 height 3000 { room size 3000 }
level 1 { room at (0,4000) size 3000x3000 }
```

- **Run:** `archlang compile s.arch --json`; then the same with the strip moved into `level 1`
- **Actual:** `E_LEVEL_MIX`, then `E_STRIP_NEST`.
- **Expected:** Both entries should say a plan with `level` blocks cannot hold a `strip` (place the rooms with `right-of`/`below`), or one of the two places should be accepted. E_STRIP_NEST's list of causes also leaves out `level`.
- **Where:** `#checkLevels` in `src/parser.ts`, `src/level-mix-fix.ts`, the two catalogue entries

<a id="l5"></a>
### L5 · P2 · `W_CONNECTOR_AMBIGUOUS` stops 50 mm before its stated limit

- **Page:** `docs/error-codes.md:4568` “at least two rooms each cover `max(minStraddleCoverMm, …)` of that face (100 mm by default), net of the body of the wall meeting the host there”.
- **Input:**

```text
wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
wall partition thickness 100 { (4000,0) (4000,5000) }
room id=a at (0,0) size 4000x5000
room id=b at (4000,0) size 4000x5000
door on s at 4251 width 900
```

- **Run:** `archlang lint d.arch --json`, door from 4200 to 4310
- **Actual:** The last position that warns is 4250, where its own message says room a has 150 mm.
- **Expected:** 4300. By hand, room a's cover is 3950 − (x − 450): 149 mm at 4251, 100 mm at 4300, 99 mm at 4301.
- **Where:** `straddlesRooms` in `src/lint/rules/openings.ts`: the test reads a path inset 50 mm from each jamb, the message the whole width

<a id="l6"></a>
### L6 · P2 · An 850 mm gap is reported as 950 mm, “wider than a 900 mm doorway”

- **Page:** `docs/analysis.md:2854` it fires when “more than a doorway's width of it (900 mm) has no wall”; a wall counts “when its body stands on their shared edge”.
- **Input:**

```text
room id=a at (0,0) size 4000x4000 uses bedroom
room id=b at (4000,0) size 4000x4000 uses storage
wall exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
wall partition thickness 100 { (4000,0) (4000,3050) }
```

- **Run:** `archlang lint b.arch --json`
- **Actual:** `W_BOUNDARY_NO_WALL`, “open for 950 mm (x 4000, y 3050–4000)”. With a 400 mm shell a 750 mm gap warns too.
- **Expected:** Quiet: the shell's body covers y 3900–4100, so 3900 − 3050 = 850 mm is open. A comment in the code says the run is measured to the centreline on purpose; then the page must say so.
- **Where:** `openStretches` in `src/lint/rules/enclosure.ts`

<a id="l7"></a>
### L7 · P2 · A table under a pergola, gazebo, umbrella or greenhouse warns as a collision

- **Page:** `docs/furniture.md`, table of furniture rules: no `W_FURNITURE_OVERLAP` for “an overhead piece and what stands under it”; the gazebo row says “the furniture in it reads through”.
- **Input:**

```text
outdoor paving at (0,0) size 6000x6000
furniture gazebo at (1000,1000) size 3000x3000
furniture table at (2000,2000) size 1000x1000
```

- **Run:** `archlang lint g.arch --json`
- **Actual:** `W_FURNITURE_OVERLAP`, for each of the four kinds.
- **Expected:** Quiet, or the page says that only wall-hung kinds count as overhead. `docs/backlog.md` (5.7) keeps the overhead set to four wall-hung kinds on purpose, so the page is the cheaper fix.
- **Where:** `collidesInPlan`, `cutPlaneLayer` in `src/fixtures-catalog-facts.ts`

<a id="l8"></a>
### L8 · P2 · A lining in front of the shell loses its ground figures

- **Page:** `docs/language-reference.md:5790` “a lining in front of the shell … keeps its figures, since beyond it is the building's edge, not a room.”
- **Input:**

```text
site { terrain { tri (-9000,-9000,500) (90000,-9000,500) (-9000,90000,500) } }
wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
room at (0,0) size 6000x4000
wall id=l lining thickness 50 { (100,125) (5900,125) }
```

- **Run:** `archlang describe l.arch --json`, `heights.walls`
- **Actual:** `{"id":"l","height":3000,"ground_omitted":"interior"}`
- **Expected:** `ground_max: 500`, as for `s`. It is kept when the room is drawn to the shell's inner face, and lost when it is drawn to the centreline, which is how these docs draw rooms.
- **Where:** `interiorWalls` in `src/terrain.ts`

<a id="l10"></a>
### L10 · P2 · The MCP `compile` tool's list of what Plan JSON loses is short by ten kinds of thing

- **Page:** `packages/mcp/src/tools.ts:1265` Plan JSON passed back “compiles to the same drawing, unless the plan uses what Plan JSON does not carry (sheet tables, styles, circular rooms, roofs, storeys, accessibility metadata)”.
- **Input:**

```text
wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
room id=a at (0,0) size 6000x4000
stair id=x at (500,500) size 1000x3000 dir up
```

- **Run:** `compile` with `format:"json"`, then `compile` with `plan_json` (library: `planFromJson(planToJson(s).json)`)
- **Actual:** The stair is gone from the drawing. So are or so change: `elevator`, `escalator`, `void`, `axes`, `notes`, `section`, wall `retaining`, `site boundary`, a room's `label … at`.
- **Expected:** The list names them, or points to the reply's `dropped`, which does report each.
- **Where:** the `compile` description in `packages/mcp/src/tools.ts`

<a id="l11"></a>
### L11 · P2 · `style furniture { fill }` does not drop the pale floor wash

- **Page:** `docs/language-reference.md:6099` overriding the furniture fill by `theme rendered { furniture: … }` or `style furniture { fill: … }` “drops the pale wash a `timber`, `carpeting` or `stone` floor takes”.
- **Input:**

```text
theme rendered
style furniture { fill: "#eeeeee" }
room id=r at (0,0) size 6000x4000 floor timber
furniture sofa at (500,500) size 2000x900
```

- **Run:** `archlang compile f.arch -o f.svg`, the floor's `fill`
- **Actual:** `#f8f2e7`, the same as without the style. The `theme` form gives `#fffefb`. Carpeting and stone behave the same.
- **Expected:** `#fffefb` in both forms.
- **Where:** the per-kind theme merge in `src/scene-build.ts`, `roomFloorFill` in `src/elements/room.ts`

<a id="l12"></a>
### L12 · P2 · The first example of `expect` marks a warning that is never raised

- **Page:** `docs/analysis.md:3232` “For example, this store is smaller than the default minimum.”
- **Input:**

```text
expect W_ROOM_TOO_SMALL reason "Only the meter and fuse box go here"
room id=store at (0,0) size 1500x2000
walls from rooms exterior 100 partition 100
door on store.bottom at center width 800
```

- **Run:** `archlang lint st.arch --json`, with and without the `expect` line
- **Actual:** No warning either way.
- **Expected:** `W_ROOM_TOO_SMALL`. The id `store` reads as storage, which has no minimum by default. The same room with `uses office` does warn.
- **Where:** the page; `minRoomAreaByUseM2` in `src/lint/ruleset.ts`

<a id="l13"></a>
### L13 · P2 · “No leader line is drawn.” One is

- **Page:** `docs/language-reference.md:1980`, which also says such a label stays in its room and `W_ANNOTATION_OVERLAP` reports it. `:968` of the same page does charge for a leader.
- **Input:**

```text
room id=a at (0,0) size 600x3000 label "Bathroom"
room id=b at (600,0) size 5000x4000 label "Hall"
walls from rooms exterior 200 partition 100
```

- **Run:** `archlang compile n.arch -o n.svg`
- **Actual:** “Bathroom” is drawn in room b at x 1170, with a line from (715.69, 1523.56) to (300, 1500).
- **Expected:** The page should describe the leader (ADR 0035).
- **Where:** the page; `fitLabels` in `src/label-fit.ts`

<a id="l14"></a>
### L14 · P3 · The 0.05 m² limit of `diffPlans` reports smaller changes and misses larger ones

- **Page:** `docs/language-reference.md:6525` “*resized* only past **0.05 m²** of area drift or **10 mm** on any bbox edge”.
- **Input:**

```text
room id=r at (0,0) size 4500x5000      # against 4500x5010; and 7200x5000 against 7200x4993
```

- **Run:** `diffPlans(a, b).rooms`
- **Actual:** 4500 × 10 mm = 0.045 m² is reported; 7200 × 7 mm = 0.0504 m² is not. In a sweep of 244 pairs, 11 at or under the limit are reported and 14 over it are missed.
- **Expected:** The reverse. The areas are rounded to 0.01 m² before they are subtracted.
- **Where:** `pushRoomChange` in `src/diff.ts`

<a id="l15"></a>
### L15 · P3 · Seven more kinds raise `W_FOOTPRINT_TRANSPOSED` than the page lists

- **Page:** `docs/furniture.md:859` “(bed, bunk bed, crib, bath, WC, bidet, `sofa_l`, loveseat, bar counter, TV, mirror, treadmill)”.
- **Input:**

```text
furniture console_table at (500,500) size 350x1200
```

- **Run:** `archlang lint`
- **Actual:** Also warns for `console_table`, `towel_rail`, `whiteboard`, `wall_ac`, `wall_art`, `hospital_bed`, `slide`.
- **Expected:** The full list, which `archlang explain W_FOOTPRINT_TRANSPOSED` prints.
- **Where:** the page; `fixedAspect` in `src/fixtures-catalog.ts`

<a id="l16"></a>
### L16 · P3 · `W_HOB_UNDER_WINDOW` reaches 30 mm from the wall face, not 300 mm from its centreline

- **Page:** `docs/error-codes.md:5736` “within `fixtureWallTolMm` (300 mm) of the wall's centreline, the band `W_FURNITURE_OVER_WINDOW` reads”.
- **Input:**

```text
wall id=w exterior thickness 200 { (0,0) (4000,0) }
window at (2000,0) width 1200 wall w
furniture stove at (1700,131) size 600x600
```

- **Run:** `archlang lint`, y from 100 to 310
- **Actual:** Warns up to y 130. A `fridge` against the same window warns up to 299.
- **Expected:** 299, or the page states the 30 mm contact (“stands against” does hint at it).
- **Where:** `hobUnderWindow`, `hobWindowCover` in `src/lint/rules/clearances.ts`

<a id="l17"></a>
### L17 · P3 · `W_DIM_INSIDE` ignores `offset 0` and a line in the outer wall's body

- **Page:** `docs/error-codes.md:4705` the line “falls inside the building (… on a room's floor or in a wall …)”.
- **Input:**

```text
wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
room at (0,0) size 6000x4000
dim (0,2000)->(6000,2000) offset 2050
```

- **Run:** `archlang lint`
- **Actual:** Quiet at 2050 (the line is at y −50, in the wall's body, −100 to 100) and at 0 (the line crosses the room). Offsets 1 and 1950 warn.
- **Expected:** A warning, or both exceptions on the page.
- **Where:** `dimReadsInside` in `src/geometry/dim-side.ts`; `dimInside` in `src/lint/rules/dims.ts`

<a id="l18"></a>
### L18 · P3 · `W_SWING_OBSTRUCTED` reports “0 mm short”

- **Page:** `docs/error-codes.md:7325` “A gap equal to the requirement is enough.”
- **Input:**

```text
wall id=p partition thickness 100 { (0,0) (5000,0) }
door on p at 2000 width 900 swing in
furniture sofa at (500,900) size 3000x900
```

- **Run:** `archlang lint`
- **Actual:** “the swing needs 900 mm of clear radius but "sofa" is 900 mm from the hinge (0 mm short)”. y 901 is quiet.
- **Expected:** Quiet: the default requirement is a 0 mm gap. HUNT-47 reports the same wording for `W_ROOM_TOO_NARROW`, another rule.
- **Where:** `src/lint/rules/doors.ts`

<a id="l19"></a>
### L19 · P3 · A WC pan of exactly twice the figure is skipped

- **Page:** `docs/error-codes.md:4227` left out when “more than twice the figure wide (`wide-wc-pan`)”.
- **Input:**

```text
wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
room id=r at (0,0) size 6000x5000 label "Accessible WC" uses wc
furniture wc at (2000,100) size 1000x700 in r
```

- **Run:** `archlang lint`
- **Actual:** 1000 mm (2 × 500) is skipped; 999 warns.
- **Expected:** 1000 is judged, or “twice or more”.
- **Where:** `measureWcSides` in `src/lint/rules/clearances.ts`

<a id="l20"></a>
### L20 · P3 · `E_OUTDOOR_RAIL` is never raised for an unknown edge word

- **Page:** `docs/error-codes.md:2285`, title and cause.
- **Input:**

```text
outdoor balcony at (0,0) size 1200x1500 rail sideways
```

- **Run:** `archlang compile`
- **Actual:** `E_PARSE`. The same for `rail west`.
- **Expected:** `E_OUTDOOR_RAIL`, or the entry drops that half.
- **Where:** the parser answers before the check in `src/elements/outdoor.ts`

<a id="l21"></a>
### L21 · P3 · An absolute import path inside the root does not resolve

- **Page:** `docs/error-codes.md:1421` “a `..`, an absolute path, a drive letter or a link must still resolve under one of the two roots.”
- **Input:**

```text
import "<working dir>/lib/x.arch": a      # in plans/abs.arch; lib/x.arch exists
```

- **Run:** `archlang compile plans/abs.arch --json`, Linux
- **Actual:** `Cannot resolve imported module "<working dir without its leading slash>/lib/x.arch"`. `../lib/x.arch` from the same file works.
- **Expected:** It resolves, or the page says import paths are relative.
- **Where:** `joinPath` in `src/import.ts`

<a id="l22"></a>
### L22 · P3 · The page calls ground a balcony that writes `steps`; no balcony can

- **Page:** `docs/analysis.md:2320` “(it writes `steps`, or it or a deck it touches meets paving or a lawn)”.
- **Input:**

```text
outdoor balcony at (0,0) size 3000x1200 steps down bottom risers 3 going 280 drop 450
```

- **Run:** `archlang compile`
- **Actual:** `E_OUTDOOR_STEPS`: a balcony carries no `steps`.
- **Expected:** Drop the branch; the error entry is right.
- **Where:** the page, and the comment above `egressWalk` in `src/analyze/egress-walk.ts`

<a id="l23"></a>
### L23 · P3 · The walk grid is sized from the bounding box, not the plan's area

- **Page:** `docs/analysis.md:536` “Every plan up to **2500 m²** … grids at exactly **100 mm**.”
- **Input:**

```text
room id=r polygon (0,0) (60000,0) (60000,10000) (10000,10000) (10000,60000) (0,60000) uses hall
wall exterior thickness 200 { (0,0) (60000,0) (60000,10000) (10000,10000) (10000,60000) (0,60000) close }
door at (5000,60000) width 1000
```

- **Run:** `archlang describe --json`
- **Actual:** 1100 m² of floor, `circulation.cellSizeMm: 120`.
- **Expected:** 100. The program uses the 60 × 60 m box: ceil(√(3.6e9 / 250000)) = 120.
- **Where:** the page; `navExtent` in `src/analyze/nav-grid.ts`

<a id="l24"></a>
### L24 · P3 · Room adjacency uses a fixed 200 mm, not “one partition thickness”

- **Page:** `docs/analysis.md:164`.
- **Input:**

```text
room id=a at (0,0) size 2000x2000
room id=b at (2150,0) size 2000x2000
wall partition thickness 100 { (2075,0) (2075,2000) }
```

- **Run:** `archlang describe --json`, `rooms[].adjacent`
- **Actual:** Adjacent across 150 mm with a 100 mm partition; not adjacent across 400 mm with a 400 mm one.
- **Expected:** “200 mm by default”, as `:334` of the page says.
- **Where:** the page; `DEFAULT_TOL` in `src/analyze/rooms.ts`

<a id="l25"></a>
### L25 · P3 · `walls[].height` appears though no `height` is written

- **Page:** `docs/analysis.md:2237` “Absent when no `height` is written on the plan, a storey or a wall”.
- **Input:**

```text
wall id=w exterior thickness 200 { (0,0) (4000,0) }
door at (2000,0) width 900 head 2000
```

- **Run:** `archlang describe --facts walls --json`
- **Actual:** `height: 3000`, the default, which now reads as written.
- **Expected:** Absent, or the page adds “or a `sill` or `head`”.
- **Where:** the page; `plansAuthorHeights` in `src/ir.ts`

<a id="l26"></a>
### L26 · P3 · Symmetry reads a lift's entry side, which the table leaves out

- **Page:** `docs/analysis.md:1237` “lifts … (footprint, the way the arrow points, a stair's break-line hand)”.
- **Input:**

```text
room id=a at (0,0) size 6000x6000
elevator id=x at (2200,2200) size 1600x1600
```

- **Run:** `archlang describe --facts symmetry --json`
- **Actual:** `full` is D1. A column of the same square gives D4.
- **Expected:** The table names the entry side.
- **Where:** the page; `verticalRec` in `src/analyze/symmetry.ts`

<a id="l27"></a>
### L27 · P3 · The German `sheet text` starter leaves an English line

- **Page:** `docs/language-reference.md:4984` “It covers the fixed words of a plain sheet.”
- **Input:** the block at `docs/language-reference.md:4987`, unchanged
- **Run:** `archlang compile`
- **Actual:** “Room areas net of walls (* room outline)” is printed.
- **Expected:** The block needs the `area_basis` key; with it the line is replaced.
- **Where:** the page

<a id="l28"></a>
### L28 · P3 · The WoFlV table's notes cannot be translated

- **Page:** `docs/language-reference.md:4975` “Every fixed word on a sheet is English … `sheet text` replaces them”; “What it never reaches” does not list them.
- **Input:**

```text
height 2600
sheet text { total "SUMME" name "RAUM" }
wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
room id=a at (0,0) size 8000x5000 label "A"
roof overhang 500 ridge x pitch 40 eaves 1500 ceiling 1300
```

- **Run:** `compile(src, { overlays: ["woflv"] })`
- **Actual:** “(t) total withheld: a room's figure above is withheld” and “(u) use not known to be an ordinary room of the dwelling”.
- **Expected:** Keys for them, or a line under “What it never reaches”.
- **Where:** `src/overlays/woflv-table.ts`

<a id="l29"></a>
### L29 · P3 · Three more options change the SVG

- **Page:** `docs/language-reference.md` “`annotate`, `overlays`, `accessible`, `drawingOnly` and `onError: "svg"` are the only options that change SVG output”.
- **Input:** any one-room plan
- **Run:** `compile(s, {width:500})`, `{theme:{wallStroke:"#123456"}}`, `{view:"iso"}`
- **Actual:** All three differ from `compile(s).svg`.
- **Expected:** `width`, `theme` and `view` in the list.
- **Where:** the page

<a id="l30"></a>
### L30 · P3 · `data-arch-kind` takes seven values the page does not list

- **Page:** `docs/language-reference.md:7003` “currently one of `room`, `door`, `window`, `opening`, `furniture`, `dim`, or `column`”.
- **Input:** one each of the seven (see the script)
- **Run:** `compile(s, {annotate:true})`
- **Actual:** `outdoor`, `fence`, `stair`, `escalator`, `elevator`, `void`, `roof`.
- **Expected:** They are listed.
- **Where:** the page; `ElementKind` in `src/ast.ts`

<a id="l31"></a>
### L31 · P3 · Ten of 63 lint skip reasons are nowhere on the page that lists “The reasons:”

- **Page:** `docs/analysis.md`, table under “The reasons:”.
- **Input:**

```text
room id=a at (0,0) size 4000x3000 uses wc label "Accessible WC"
wall id=s exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
door on a.bottom at center width 900
furniture wc at (500,100) size 1100x700
```

- **Run:** `archlang lint --json`, `coverage`
- **Actual:** `wide-wc-pan` is printed. Missing: `block-stair`, `annotation-budget`, `curved-wc-wall`, `curved-landing-wall`, `wide-wc-pan`, `outdoor-budget`, `net-area-cap`, `net-area-budget`, `enclosure-pieces`, `chain-line-budget`. Only `wide-wc-pan` was triggered; the rest come from the type.
- **Expected:** A row each.
- **Where:** the page; `LintSkipReason` in `src/lint/coverage.ts`

<a id="l32"></a>
### L32 · P3 · Two old counts in `axonometric.md`

- **Page:** `docs/axonometric.md:40` museum draws “eleven” columns; `:154` “all thirty shipped examples”.
- **Input:** `examples/museum.arch`; `ls examples/*.arch`
- **Run:** `compile(museum, {annotate:true})`
- **Actual:** 20 columns; 38 examples, and the named test asserts 38.
- **Expected:** 20 and 38, or no number.
- **Where:** the page

<a id="l33"></a>
### L33 · P3 · `datum level` is missing from the closed list of what may stand beside `level` blocks

- **Page:** `docs/error-codes.md`, E_LEVEL_MIX fix, “Only settings (…)”. The message prints the same list.
- **Input:**

```text
datum level 0
level 0 { room at (0,0) size 1000x1000 }
level 1 { room at (0,0) size 1000x1000 }
```

- **Run:** `archlang compile`
- **Actual:** No error.
- **Expected:** `datum level` is in the list.
- **Where:** `LEVEL_MIX_STAYS_OUTSIDE` in `src/ast.ts`

<a id="l34"></a>
### L34 · P3 · `W_ROOM_TOO_NARROW` leaves out the UK hall width

- **Page:** `docs/error-codes.md:6633` gives “a hall 914 mm under `us`” and no `uk` hall.
- **Input:**

```text
room at (0,0) size 600x6000 uses hall
```

- **Run:** `archlang lint --profile uk-residential-advisory`
- **Actual:** “under the 900 mm the profile asks of a hall”.
- **Expected:** The entry names 900 mm, as `docs/analysis.md` does.
- **Where:** the catalogue entry

<a id="l35"></a>
### L35 · P3 · “Family” does not yield to storage, utility or office

- **Page:** `docs/language-reference.md:2016` “that alias yields to any other kind the label names, except dining”.
- **Input:**

```text
room id=r at (0,0) size 3000x3000 label "Family Laundry"
walls from rooms exterior 200 partition 100
door on r.bottom at center width 900
```

- **Run:** `archlang lint`
- **Actual:** `W_ALIAS_MATCH` and `W_HABITABLE_NO_WINDOW`: read as a living room. “Laundry” alone is quiet.
- **Expected:** `test/vocabulary-fallback.test.ts` pins “Family Store” as living, so the sentence should name the exceptions.
- **Where:** the page; `classifyLabelUses` in `src/vocabulary.ts`

<a id="l36"></a>
### L36 · P3 · The stage table leaves out three element kinds

- **Page:** `docs/language-reference.md:6206` “The stage of each element kind is fixed by the compiler”.
- **Input:** none: a comparison of the table with the constant
- **Run:** `node report/run.mjs L36`
- **Actual:** Missing: `section` and `route` (drafting), `roof_window` (walls).
- **Expected:** All kinds.
- **Where:** the page; `ELEMENT_KIND_STAGES` in `src/stages.ts`

<a id="l37"></a>
### L37 · P3 · Most `--json` runs print no `source_hash`

- **Page:** `docs/edit-one-room.md:190`, `docs/common-mistakes.md:89`: the hash is “the `source_hash` of a `--json` run”.
- **Input:**

```text
room id=a at (0,0) size 4000x3000
walls from rooms exterior 200 partition 100
```

- **Run:** `archlang <command> h.arch --json`
- **Actual:** Absent from `validate`, `lint`, `describe`, `compile`, `takeoff`; present in `fix`, `repair`, `finish`, `fmt`.
- **Expected:** The sentence names the commands that print it, as an agent is likely to have just run `validate`.
- **Where:** the two pages

<a id="l38"></a>
### L38 · P3 · The count of unexplained overrides is out of date

- **Page:** `docs/analysis.md:2768` “6 of the 26 single-number overrides of the examples' top-level lets, all in `townhouse.arch`”.
- **Input:** `examples/two-storey.arch`
- **Run:** `archlang impact examples/two-storey.arch --set W=8100`
- **Actual:** “furniture bed_1 moved 100 mm right; why: no recorded dependency reaches a change”. Adding 100 to each plain-number top-level `let` gives 7: three in `two-storey`, three in `townhouse`, one in `garden-house`.
- **Expected:** Not all in `townhouse.arch`. How the page chose its overrides is not stated, so only the place is certain, not the count.
- **Where:** the page

<a id="l40"></a>
### L40 · P3 · One remedy for `W_SEAT_DRAWN_TWICE` raises another warning

- **Page:** `docs/error-codes.md:6820` “a `counter` for a bar counter”.
- **Input:**

```text
room id=r at (0,0) size 6000x6000 uses office
furniture bar_counter at (2000,3000) size 2400x600
furniture stool at (2300,3650) size 400x400 rotate 180
```

- **Run:** `archlang lint`, then with `counter`
- **Actual:** `W_SEAT_DRAWN_TWICE` becomes `W_FIXTURE_FLOATING`.
- **Expected:** The remedy is limited to a counter against a wall.
- **Where:** the catalogue entry

<a id="l41"></a>
### L41 · P3 · `validate --help` leaves out kinds of brief that fail the gate

- **Page:** `archlang validate --help` and `docs/cli-reference.md:369` “a failing gating assertion (room count/existence/area/windows) → exit 2”.
- **Input:**

```text
{"rooms": 1, "roomDimensions": [{"room": "a", "widthMm": {"min": 9000, "source": "nine metres"}}]}      # brief.json, on any one-room plan
```

- **Run:** `archlang validate p.arch --intent brief.json --json`
- **Actual:** Exit 2, `E_INTENT_ROOM_DIMENSION`. A `fixtures` count does the same with `E_INTENT_FIXTURE_COUNT`.
- **Expected:** Sizes and fixture counts in the list, as in `docs/intent.md`.
- **Where:** the flag's text for `--intent`

<a id="l42"></a>
### L42 · P3 · The step figure for the shipped examples is out of date

- **Page:** `docs/language-reference.md:1009` “The largest shipped example spends under 6,000 steps”.
- **Input:** `examples/courtyard-family.arch`
- **Run:** pad the plan with empty loops until `E_STEP_LIMIT`, compare with a blank plan
- **Actual:** About 9,450 steps.
- **Expected:** A current figure, or none.
- **Where:** the page

## Not confirmed

Seen once by one reader, not replayed, and not counted:

- `docs/language-reference.md:5390`: the table of `dropped` clauses has no row for `roof_window`, `route`, `show route`,
  `hidden`, `sheet text`, `decimal mark` or `site ground`. Most are described elsewhere on the page.
- `docs/analysis.md:2153`: a walled “Winter garden” is `withheld_by: open-air` in the WoFlV facts.
- `docs/error-codes.md` E_RECURSION describes components only; about 136 nested `if` blocks raise it too.
- `docs/error-codes.md` E_PARTITION_TOO_SHORT: “meet at a corner” leads to `E_ROOMS_NOT_TILING` when there are only two
  rooms.
- `docs/error-codes.md` E_SITE_DATUM lists `1e3`; that value raises `E_NUMBER_EXPONENT` alone.
- `docs/furniture.md:609`: the rug as “the only floor-level symbol” with no fill; the greenhouse has none either.
- The `finish` table: a plan with plain walls only also gets a `legend`.
- `docs/axonometric.md`: “Four combinations exit 3”; `-f json` and `--combine-levels` with `--view` do too.

## Already reported, not counted

- `E_LEVEL_MIX` promised for `level 0 { height 3300 }`: HUNT-38 M2, HUNT-44.
- `--view` leaves out walls made by `walls from rooms`: HUNT-34.
- “0 mm short” in `W_ROOM_TOO_NARROW`, and the taste rules at their limits: HUNT-47.

## Not run

- The hosted MCP server; the repository's own stdio server was driven instead.
- 3D preview statements, PDF pages by eye, the playground, the VS Code extension and the web component.
- `docs-site/` pages beyond their code fences and `mcp.md`; `docs/seo.md`, `docs/testing.md`, `docs/hosting-and-domains.md`,
  `docs/showcase.md`, `docs/whats-new.md` and `docs/integrations.md` beyond their code fences.
- Most paths that end in a budget, and the figures quoted for them, other than L42.
- The error catalogue's `example`/`fixed` pairs that `test/error-catalog-examples.test.ts` excuses, as literal pairs.
- `npm run check:quick`: this branch changes no code, docs page or generated file.
