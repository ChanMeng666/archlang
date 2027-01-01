# HUNT-49: does 1.88.0, or the batch after it, break plans that used to be right?

Reference: npm `@chanmeng666/archlang@1.87.0`. Candidate: `integration/batch-0101e` at
`e65a1e4485f5cb4e653f1b92353650da7ea9c3a5` (1.88.0 plus Unreleased). Read-only: nothing outside
`report/` is changed on this branch. Each issue below was rerun through the CLI from an empty directory,
against a freshly unpacked npm package.

## Result

- **One regression** that the CHANGELOG does not announce (medium). It is in the published 1.88.0 too.
- **One older defect**, the same in 1.87.0 (low). It is not a regression.
- Of the 8,451 plans compared, none that compiled in 1.87.0 stopped compiling. The one announced way to get there
  (`E_OPENING_NIB` beside an `open between` boundary) was tried separately and behaves as written. No build threw.
- Every other difference fits a CHANGELOG entry (table below).

| Plans compared in both builds | Count | Different output | Show issue 1 |
|---|---:|---:|---:|
| Hand-written: this repository's examples, fixtures and documentation blocks | 1,522 | 1 | 0 |
| Hand-written for this hunt (`report/hand.mjs`) | 78 | 45 | 0 |
| Hand-written plans with one to three seeded edits (`report/mutate.mjs`) | 1,411 | 17 | 0 |
| Random (`report/gen.mjs`, seeds 49 to 55) | 5,440 | 1,148 | 11 |
| **Total** | **8,451** | **1,211** | **11** |

The brief asked for half random, half hand-written. The real split is 64 % random, 36 % hand-written or edited from
a hand-written plan. Both builds refuse 2,256 of the plans, many of them error examples from the documentation;
for those there is no drawing to compare, only the diagnostics.
Another 33 repository plans use `import` and were skipped.

Two more sets are not in that table: a sweep of 4,102 plans around a wall step (`report/steps.mjs`, 40 show
issue 1), and the rule checks against hand calculation (`report/laws.mjs`).

## Confirmed issues

### 1 · Medium · Regression · A wall that only changes thickness is reported as not closed

Two `face` walls meet flush and the thick one is more than twice the thin one. A partition meets the thin wall
just past the step. `lint` now gives `W_WALL_END_SHORT`, and `lint --strict` exits 2. 1.87.0 is clean.

```arch
plan "P" {
  grid 0
  wall id=a exterior thickness 450 face left { (0,0) (4000,0) }
  wall id=b exterior thickness 200 face left { (4000,0) (8000,0) }
  wall id=e exterior thickness 200 face left { (8000,0) (8000,5000) }
  wall id=s exterior thickness 200 face left { (8000,5000) (0,5000) }
  wall id=w exterior thickness 200 face left { (0,5000) (0,0) }
  wall id=p partition thickness 100 { (4120,200) (4120,4800) }
  room id=l at (200,200) size 3920x4600 uses living
  room id=r at (4120,200) size 3680x4600 uses bedroom
  door between l and r at center width 800
  door on w at 2500 width 900
  window on s at 2000 width 1800
  window on s at 6000 width 1800
}
```

Command: `archlang lint step.arch --strict`

| Build | Exit | Output |
|---|---:|---|
| 1.87.0 | 0 | clean |
| 1.88.0 from npm | 2 | `W_WALL_END_SHORT` |
| candidate | 2 | `W_WALL_END_SHORT` |

> An exterior wall on the line y 225 ends 70 mm short of a partition on the line x 4120, counting each loose
> wall end as running on half its own thickness past its last point. The two do not meet, so the walls do not
> close.

**Expected: no warning.** Three independent reasons:

1. Wall `a` is not loose. It ends on the first point of wall `b`. `src/geometry/free-ends.ts` says so itself:
   "A flush step is connected, so it is never a free end." `docs/error-codes.md` limits this rule to "a wall's
   free end".
2. The walls do close. By hand, the floor inside them is 3.8 × 4.35 + 3.8 × 4.6 = 34.01 m², and `describe`
   gives `gross_internal_area_m2: 34.01`.
3. The CHANGELOG does not mention this rule.

**The hint undoes the fix made in 1.88.0.** It says to extend the exterior wall to the partition's face. With
`(4000,0)` changed to `(4070,0)` in wall `a` the warning goes, but the thick part runs on again and the area
drops to 33.94 m².

**Extent.** With a 100 mm partition, sampled every 5 mm (distance from the step to the partition's centreline):

| Thick / thin (mm) | False warning in 1.87.0 | False warning now |
|---|---|---|
| 300/100 | 205 to 300 mm | 55 to 150 mm |
| 450/200 | 280 to 375 mm | 55 to 150 mm |
| 600/200 | 355 to 450 mm | 55 to 150 mm |
| 720/300 | 415 to 500 mm (sampling stopped at 500) | 55 to 150 mm |
| 300/150, 450/225, 600/300, 720/360, 300/200, 720/450 | none | none |

So the false warning is not new as a kind: it moved closer to the step. Plans with a partition in the near band were
clean and now warn; those in the far band warned and are now clean. Sampled every 1 mm, the 450/200 band starts at
51 mm. It is the same for either wall order, `face left` and `face right`, and under every rotation and mirror tried.

**Where.** `src/lint/rules/enclosure.ts`, `scanShortEnds` (`slitAt`). It measures from the middle of the thick
wall's end face, y 225 here. That point is outside the thin wall (y 0 to 200) when half the thick wall is more
than the whole thin wall, so the scan treats the end as loose and walks on to the partition. The end face moved
with the change in `src/geometry/free-ends.ts` (RM9.852). A likely fix is to skip an end that is paired at a
measured step; not tried.

**Duplicates.** None in `cards.md` or in the reports of hunts 34 to 48. RM9.896 covers other leftovers of the same change.

### 2 · Low · Not a regression · The move hint of `W_OPENING_PAST_WALL_END` leaves the warning on a slanted wall

```arch
plan "P" {
  grid 0
  wall id=w exterior thickness 300 { (700,-300) (3298.0762,1200) }
  door id=o at (1046.4102,-100) width 1650
}
```

Command: `archlang lint skew.arch`. Both builds say: move the door to `at (1414, 113)`, "that position was checked
clear". After that edit both still warn: "runs 0 mm past the free end of its wall at (700, -300)".

**Expected:** a position called clear gives no warning, and no warning reports 0 mm. The exact centre is 825 mm
along the wall, (1414.47, 112.5); rounding it to whole millimetres puts the edge about 0.16 mm past the end. In the
`ends` check this happens in 27 of 1,435 hints in the candidate and the same 27 in 1.87.0.

**Where.** `src/lint/rules/openings.ts`, `openingPastWallEnd` and the text built from `m.shift`.
**Duplicates.** No card names it. RM9.864 (todo) mentions unspecified samples that still warn after a move hint, so
it could be handled there.

## Every difference, by CHANGELOG entry

`report/attribute.mjs` sorts the differences; one plan can be in several rows. Counts are over the 8,451 plans.

| Entry | Plans | Checked how |
|---|---:|---|
| 1.88.0, step at the written point (#2613) | 616 | 700 plans against a hand-calculated area: 0 wrong now, 648 wrong in 1.87.0 |
| 1.88.0, coordinates in the `W_WALL_FACE_OVERRUN` hint | 76 | The hint was applied; only slopes with a `grid` fail, 12 of 88 (known, RM9.896) |
| 1.88.0, `W_FURN_CLEAR_*` figures and moves | 71 | 336 warnings: figures add up and every move clears the warning; 210 of 485 moves failed in 1.87.0 |
| 1.88.0, furniture of repeated component calls in `impact` | 26 | 900 edits: 0 wrong now; 1.87.0 gave false moves in 150 |
| 1.88.0, demolished walls and `E_OPENING_NIB` | 10 | Both directions tried by hand, with the hint applied |
| Unreleased, `W_STAIR_NO_VOID` for escalators | 235 | 700 two-storey and 597 taller plans against a separate calculation: 0 wrong |
| Unreleased, `W_NO_ENTRANCE` escalator hint | 96 | 299 hints applied: the storey is reached each time |
| Unreleased, `W_OPENING_PAST_WALL_END` | 143 | Straight, joined and curved ends: see below |
| Unreleased, room adjacency without point contacts | 18 | 900 constructed pairs: 0 wrong now; 1.87.0 missed or invented 192 |
| Unreleased, measured areas in `lint` and briefs | 8 | 900 limits against exact integer arithmetic: 0 wrong |
| A finding or area of the edited plan, seen through `impact` or `diff` | 20 | Follows from the rows above |

## "Behaviour change" sentences, checked one by one

| Sentence | Result |
|---|---|
| 720 then 450 mm at 5 m: the thick part ends at 5 m, even with a partition just beyond | Matches |
| If another wall crosses or ends exactly there it still runs past, as in 1.87.0 | Matches, same area in both builds |
| Both endpoints at 4640: the step is now at 4640 | Matches: 59.63 became 59.73 m² |
| Moving only the thick wall's end back gives the previous result | Matches: 59.63 m² in both |
| A partition that ended on the old overrun may leave a gap that joins two inferred rooms | Matches: two inferred rooms now give `E_ROOM_SEED_DUPLICATE`. 1.87.0 already refused the plans tried, with `E_ROOM_WALL_SHAPE` |
| `E_OPENING_NIB` when only a demolished wall continues past an `open between` boundary | Matches; the position in the hint compiles |
| 900 x 1220 mm WC is under 1.1 m² | Matches: `W_ROOM_TOO_SMALL`, and `--strict` exits 2 |
| `W_STAIR_NO_VOID` for an escalator under a floor | Matches |
| `W_OPENING_PAST_WALL_END` for a centre beyond the end; "Compilation is unchanged" | Matches; the SVG is byte for byte the same |
| `describe()` leaves out point contacts | Matches |

Entries not marked as behaviour changes that were also tried, and match: `theme from "#abc"` and `"#abc8"`, opacity in
PDF strokes, `import --from openplan3d` with a byte order mark and with invalid UTF-8, exit codes of `fix --refactor`,
completions after `allow`, and shortened labels in 13 scripts and emoji (975 plans, no split character).

## Not confirmed

- **A very short return.** A 450 mm wall ends at (3700,0), where a 150 mm long, 450 mm thick wall starts. Both builds
  say "No wall meets it there" for a door over that end. The second wall is shorter than half its own thickness, so it
  is unclear whether it should count as a wall that meets the end.

## Not covered

- The 3D package, PNG output, the MCP server, `import` plans and the VS Code extension were not compared.
- The list that `transform --scale` prints was not checked; only the scaled source, which is the same in both builds.
- PDF was compared on one plan in four of the corpus and of seed 51, by hash. DXF was compared on those sets and the hand-written plans.
- No test suite was run; that is CI's work.

## Rerun

Unpack npm 1.87.0 somewhere (`OLD`), build this checkout (`npm run build`), then from the repository root:

```sh
node report/corpus.mjs > corpus.jsonl
node report/hand.mjs > hand.jsonl
node report/mutate.mjs corpus.jsonl 1800 > mutants.jsonl
node report/gen.mjs 800 49 > random.jsonl      # also 1600 50, 640 51, 800 52, 800 53
node report/gen.mjs 3200 54 | grep '"group":"face"' > faces.jsonl   # also seed 55
node report/attribute.mjs "$OLD" . corpus.jsonl hand.jsonl mutants.jsonl random.jsonl faces.jsonl
report/pair.sh "$OLD" . random.jsonl <scratch dir>   # full output of each difference
node report/surfaces.mjs "$OLD" . corpus.jsonl       # DXF, PDF, isometric, repair, suggest, finish
node report/steps.mjs "$OLD" .                       # issue 1 sweep
node report/laws.mjs .                               # hand-calculated rules; give "$OLD" for 1.87.0
```
