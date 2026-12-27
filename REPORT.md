# Vertical circulation and headroom audit

Tested commit `c46b0d14a83b48662c330ecaf4a7b727dd92441f` from `origin/main` on Linux, Node 24.22.3, npm 11.19.1. Only this report and the two scripts under `report/` are deliverables. All line numbers refer to that commit.

**Eleven reproduced findings.** Start with 1–5. Two suggested edits introduce a new obstruction or a hard compilation error. Three floor checks miss a hole, overstate a landing or sample the wrong side of a riser. Findings 6–9 cover a polygon seam, roof readings and exact numerical boundaries. Findings 10–11 cover two more edit failures.

## Reproduce

From the repository root, run the following commands.

```sh
npm ci --no-audit --no-fund
npm run build
timeout 120s node --max-old-space-size=512 report/sweep.mjs --examples
node report/repro.mjs
node report/repro.mjs 1 --full
node report/repro.mjs 1 --arch | node dist/cli.js lint - --json --code W_STAIR_RISER_TOO_HIGH
node report/repro.mjs 1 --arch hint | node dist/cli.js describe - --facts stairs --json
```

The last command intentionally fails on the proposed edit. Substitute a finding number in `node report/repro.mjs 1 --full` to see its results for each variant and the full stair and shaft diagnostics. The script reads the literal ArchLang blocks below and runs controls alongside them. It runs `compile`, then `describe` and `lint` on valid sources through `dist/index.js`. In all reported projections, `codes` keeps stair and shaft warnings only. An empty array says nothing about other warning families. `--arch` prints the original or a named variant. The sweep records differences and exits normally so later cases still run.

### Coverage and controls

The deterministic sweep (seed `0x130013`) ran **3,441 distinct valid sources** plus **192 compile probes**. A further 256 edits were replayed separately. The run made 18,912 comparisons. These include the validity probes. The table gives source counts before edits.

| Inputs | Independent calculation or control | Observed deviations |
| ---: | --- | --- |
| 512 | Two placements per stop, eight rotation and reflection combinations, flat landings and 2–8 winders including final fans. Explicit step counts, signed datum, walking arc πw/4, integer going capacity and transformed entry edge. | None |
| 640 | 320 arrival floors and 320 intermediate slabs. Known coverage intervals, 2 mm gaps, L-shaped holes, both axes, missing stops and nonconsecutive level numbers. | 64 + 64 false positives in 6 |
| 480 | 160 each of elevators, stairs and escalators. Integer tenths of a millimetre, equal footprints and shifts either side of half width. | 7 + 5 + 2 false positives in 9 |
| 600 | 45° gables from both eaves, clear-height caps, 1 mm roof overrun and 2000 mm headroom boundaries and their neighbours. | 14 false positives in 8 |
| 320 | Lined gables, two overlapping holes, slab caps. Integrate strips above 1 m and 2 m and subtract the holes by inclusion-exclusion. | None |
| 256 | Clear heights in integer micrometres, signed elevations, zero clearance and differences of 0.001 mm. | None |
| 256 | Straight stair hints under default, CN, US and UK settings. Derive the minimum run and implied riser height from the pasted size, then lint the edited shaft. | None in this range |
| 185 | Three storeys with one entrance, a mixture of directed escalators, stairs, lifts and absent links, plus an optional direct lift. Enumerate valid paths to each room. | None |
| 192 | Landing doors, 0–2 intervening storeys and a datum above the basement. Compute the sill, door head and absolute level by the fraction of risers below the door. | None |

The 156 failed comparisons cluster in findings 6, 8 and 9. The other findings came from targeted inputs and targeted controls. The sweep includes Chinese names and empty labels. The compile probes cover 1/2/1101/1102 risers, runs of 308139/308140 mm, size and height limits, slanted holes and unsupported forms. `ramp at (0,0) size 3000x1000 dir up` gives `E_PARSE` (“Unknown statement "ramp"”). `stair arc (0,0) (2000,500) dir up` also gives `E_PARSE`. The grammar lists stair, elevator and escalator at `docs/language-reference.md:3016–3026` and explicitly excludes a true helix at lines 3165–3172. Curved travel was tested using the documented fan of winders. Ramp geometry could not be evaluated because this version has no ramp statement.

No uncaught exception, timeout or memory failure occurred in these runs. The 120 s limit applies to the whole sweep. The 512 MiB flag limits V8 old space. The recorded sweep peaked at 410 MiB RSS and the slowest valid case took 62 ms, including its assertions. These are observations on this machine. No full suites ran.

### Duplicate screening

Used `npm run -s lookup --` with the relevant IDs and `git grep` across `docs/backlog.md` and all tracked `*cards.md` files in English and Chinese. The separate three-point footprint miss reproduced during triage belongs to **SR.29 item 3**. Exclusions and related prior work include M.4, SR.33, PS2.11e, PS2.15, PS2.34, H4 (#398), RM1.2f, RM9.355, RM9.450, RM9.478, RM9.486, RM9.501, RM9.503, RM9.533, RM9.553, RM9.568, RM9.576, RM9.608 and RM9.623. The distinctions below matter where a rule already has a card.

## 1. A stair edit raises a landing door through its host wall

**Wrong result · `node report/repro.mjs 1`**

```arch
plan "Door" {
  height 3000
  wall id=m exterior thickness 200 height 2850 { (-500,-100) (1500,-100) }
  stair id=s dir up width 1000 {
    flight at (0,1000) size 1000x500
    landing at (0,0) size 1000x1000
    flight at (1000,0) size 2400x1000
  }
  door at (500,-100) width 800 wall m on s.landing
}
```

**Observed.** `W_STAIR_RISER_TOO_HIGH` says “Redraw flight 1 of `s` from `flight at (0,1000) size 1000x500` to `flight at (0,1000) size 1000x700`”. Pasting that one change produces `E_OPENING_ABOVE_WALL` with “Door "door_1" on "s.landing": its head is at 2957.143 mm but its host wall is only 2850 mm tall”.

**Expected.** With a 2100 mm door, the original head is 2100 + 3000 × 3/13 = 2792.308 mm. The proposed first flight adds a riser below the landing, giving 2100 + 3000 × 4/14 = 2957.143 mm. Reject that candidate. Lengthening only flight 2 to 2660 mm instead gives 2100 + 3000 × 3/14 = 2742.857 mm and `codes: []` in the control. `docs/language-reference.md:2300–2314` says “A change to the stair moves the door” and specifies the lower host wall limit. `docs/error-codes.md:6522` tells the reader to paste the hint.

**Cause and regression.** `src/lint/stair-redraw.ts:97–107,381–396,409–419` checks stair warnings on the changed flight with the old door. It never reevaluates the wall test in `src/elements/door-landing.ts:155–179`. Recompute the sill for doors on the changed climb before quoting the candidate. Reject a newly excessive head, try the other end or withhold the edit. Recompile the suggested text with a wall below, exactly at and above the new door head.

## 2. A count-only edit drops a landing into a wall

**Wrong result · `node report/repro.mjs 2`**

```arch
plan "Wall" {
  height 3000
  wall id=w interior thickness 100 height 1550 { (0,500) (1000,500) }
  stair id=s dir up width 1000 {
    flight at (0,1000) size 1000x1320 risers 7
    landing at (0,0) size 1000x1000
    flight at (1000,0) size 1600x1000 risers 6
  }
}
```

**Observed.** `W_STAIR_RISER_TOO_HIGH` recommends changing flight 2 from `risers 6` to `risers 7` at the same size. After that edit lint reports `W_STAIR_NO_LANDING`. The turn changes from `"clear_mm":1000` to `"clear_mm":0,"by":{"kind":"wall","id":"w"}`.

**Expected.** The first seven risers reach 3000 × 7/13 = 1615.385 mm, above the 1550 mm wall. With 14 risers they reach only 1500 mm. A valid alternative tested here is `size 1000x1540 risers 8` on flight 1 with flight 2 unchanged. The landing reaches 1714.286 mm and lint returns `codes: []`. See `docs/analysis.md:1593–1598` (“A wall extending above it can obstruct the landing”) and `docs/error-codes.md:6522`. All footprint edges stay fixed in the failing edit, so this is distinct from the growth into a landing in RM9.553.

**Cause and regression.** `src/lint/stair-redraw.ts:214–229,381,391` calls `moved` for the stop being checked. It copies position and size only. The nearby `climbing` also applies the new counts. Apply the count change to the affected climb during the trial, including the corresponding down stop. Keep the counts of independent climbs. Test a count-only edit with wall heights 1500 and 1550 and verify the actual edited source.

## 3. A mirrored continuation loses the arriving head at a shared edge

**Wrong result · `node report/repro.mjs 3`**

```arch
plan "Return" {
  component a() { stair id=s at (0,0) size 1200x3000 dir up }
  component b() { stair id=s at (0,0) size 1200x3000 dir down }
  level -1 { place a() as m at (1000,2000) }
  level 0 {
    place a() as m at (1000,5000) mirror y
    void at (1000,2000) size 1200x3000
    void at (1000,1000) size 150x800
  }
  level 1 { place b() as m at (1000,5000) mirror y }
}
```

**Observed.** Level 0 has `codes: []` and a single landing row `{"end":"foot","need_mm":1200,"clear_mm":1200,"by":null}`. Moving only the basement instance from y = 2000 to 2001 makes `W_STAIR_HEAD_VOID` appear.

**Expected.** Emit `W_STAIR_HEAD_VOID` on level 0 in the original. The lower climb arrives at y = 2000. Its 1200 mm square extends over x = 1000–2200 and y = 800–2000. The second void occupies 150 × 800 mm inside it. The outgoing foot shares the edge and the void misses its middle-half probe. `docs/error-codes.md:6346` explicitly includes “the head of a flight from below that continues upward” and requires the full square at the head. Both climbs agree with their own directions.

**Cause and regression.** `src/lint/stair-facts.ts:148–161` merges the two obligations on rectangle and edge equality. `src/lint/rules/stairs.ts:634–639` then skips the remaining foot. Retain the head role on a shared edge, or derive the arrival square separately for this rule using the lower width. Test exact coincidence, a 1 mm translation, the mirrored x-axis equivalent and removal of the side void.

## 4. A 600 mm indoor landing is reported as 1000 mm clear

**Wrong result · `node report/repro.mjs 4`**

```arch
plan "Floor" {
  room at (0,0) size 4000x4600 label "厅"
  stair at (1000,1000) size 1000x3000 dir up
}
```

**Observed.** `codes: []` and `{"end":"foot","need_mm":1000,"clear_mm":1000,"by":null}`. Reducing the room depth to 4400 gives `W_STAIR_NO_LANDING` and 0 mm clear. At 5000 it reports 1000 mm clear.

**Expected.** The rising flight starts at y = 4000. The only floor ends at 4600. Report `W_STAIR_NO_LANDING` with 600 mm clear and 400 mm short. `docs/error-codes.md:6372` covers the case where “the floor ends, nearer than the landing the flight needs” and includes a room as floor. `docs/analysis.md:1395` describes `clear_mm` and `no-floor`. This case uses one rectangular room and no outdoor surface.

**Cause and regression.** `src/lint/stair-facts.ts:521–539` tests only the midpoint y = 4500. A hit gives the full depth. A miss falls through to outdoor ground and can discard partial indoor coverage. Measure the continuous floor from the step using the existing landing band, including room coverage in the bounded interval calculation. Test indoor depths 400, 500, 600, 999 and 1000 mm in both directions.

## 5. A skipped floor is checked on the far side of the first riser after a landing

**Wrong result against the documented probe · `node report/repro.mjs 5`**

```arch
plan "Split" {
  level -2 height 1500 {
    stair id=s dir up width 1000 {
      flight at (0,1000) size 1000x1680 risers 7
      landing at (0,0) size 1000x1000
      flight at (1000,0) size 1680x1000 risers 7
    }
  }
  level -1 height 1300 {
    room at (-2000,-2000) size 8000x8000
    void at (1000,0) size 1680x1000
  }
  level 0 {
    stair id=s dir down width 1000 {
      flight at (0,1000) size 1000x1680 risers 7
      landing at (0,0) size 1000x1000
      flight at (1000,0) size 1680x1000 risers 7
    }
  }
}
```

**Observed.** `codes: []`. Moving the void to cover just the landing (`at (0,0) size 1000x1000`) gives `W_STAIR_NO_VOID` on level −1. Covering both leaves it silent.

**Expected.** The stated test is “the line across the flight just before the first riser that reaches that floor” (`docs/error-codes.md:6449`, specified as 1 mm before in `src/lint/rules/stairs.ts:715–718`). Each rise is (1500 + 1300)/14 = 200 mm. Riser 7 reaches 1400 mm, riser 8 reaches 1600 mm. Riser 8 is at x = 1000, leaving the landing towards increasing x. The test line is x = 999 across y = 0–1000. The original has floor there and should give `W_STAIR_NO_VOID`. The landing-only variant should clear this particular line test. This comparison covers only the specified line.

**Cause and regression.** `src/lint/rules/stairs.ts:723–735` resets the riser number per flight. For local riser 1, `Math.max(1, … - 1)` changes −1 into +1 and samples x = 1001. Permit the signed offset when coming off a level landing. Keep the special handling of the initial boarding edge separate. Test the three openings and reflect the second flight.

## 6. An internal grid line makes a continuous stairwell look closed

**False positive · `node report/repro.mjs 6`**

```arch
plan "Well" {
  level -1 { stair id=s at (1000,1000) size 1000x3000 dir up }
  level 1 {
    room at (0,0) size 6000x6000 label ""
    stair id=s at (1000,1000) size 1000x3000 dir down
    void polygon (1000,1000) (2000,1000) (2000,1001) (3000,1001) (3000,4000) (1000,4000)
  }
}
```

**Observed.** `W_STAIR_NO_VOID` says “No void opens across the head of the flight that climbs from level -1 to the stair in the room on level 1”. Changing both y = 1001 vertices to 1002 clears the warning. Removing the opening restores it.

**Expected.** No `W_STAIR_NO_VOID`. The polygon contains the entire rectangle x = 1000–2000, y = 1000–4000. It is open on both sides of y = 1001 across the flight. The rule checks the “whole width” on “the line just inside its head edge” (`docs/error-codes.md:6449`). The same failure occurs on an intermediate floor in the sweep. This is independent of SR.29 item 3. The line has no exposed interval on which a room sample could matter.

**Cause and regression.** `src/elements/void.ts:114–128` cuts the ring into cells. `src/lint/rules/stairs.ts:684–703` requires `lo < line && line < hi` for each cell individually. Neither cell owns their shared edge. Include the overlap of the intervals approaching a seam from opposite sides of the same void, preserving the exclusion of a true exterior edge. Test both axes at the cut, 1 mm away, on a crossed storey and with a real 2 mm gap.

## 7. Widening a polygonal stairwell hides a 500 mm roof overrun

**Wrong result relative to the public description · `node report/repro.mjs 7`**

```arch
plan "Roof" {
  level -1 height 2500 {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
    roof overhang 300 ridge x pitch 45 eaves 1400
    stair id=s at (1000,2000) size 3000x1000 dir up
  }
  level 1 {
    stair id=s at (1000,2000) size 3000x1000 dir down
    void polygon (1000,500) (4000,500) (4000,2000) (4500,2000) (4500,3000) (1000,3000)
  }
}
```

**Observed.** Only `W_STAIR_HEADROOM_LOW` fires. The stair reports `{"roof_level":-1,"unlined":true,"head_at_most_mm":1000,"flight_at_most_mm":1000}`. Deleting the right-hand extension, leaving `void at (1000,500) size 3000x2500`, yields `W_STAIR_PAST_ROOF`, `"past_line":true` and `"past_mm":500`.

**Expected.** The larger opening must still report those 500 mm. The wall's outside face is y = −100. From the eaves the roof rises 1 mm per mm, so 1400 + (y + 100) = 2500 at y = 1000. The very same opening runs to y = 500 for the entire 3000 mm span in x. `docs/language-reference.md:3389–3395` defines the plane. `docs/error-codes.md:6484` includes “the stair, or the `void` over it” and gives the overrun precedence. See also `docs/analysis.md:1553–1555`.

**Cause and regression.** `src/analyze/stair-headroom.ts:33–34,410–417,459–462` intentionally tests overlap separately for each generated cell. The extension creates a horizontal cut at y = 2000. The cell above the cut only touches the stair, so the reader loses the entire low end of the hole. Establish overlap per authored void first, then check that void's cells for overrun, charging for them as today. Test the original, the rectangle, and a separate low void disjoint from the stair. If the cell-based definition is intended, the public description needs to disclose the dependence on unrelated corners.

## 8. The exact 2000 mm headroom limit fails under a 45° gable

**False positive · `node report/repro.mjs 8`**

```arch
plan "Limit" {
  level -1 height 2500 {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
    roof overhang 300 ridge x pitch 45 eaves 1750
    stair id=s at (1000,2650) size 3000x500 dir up
  }
  level 1 { stair id=s at (1000,2650) size 3000x500 dir down }
}
```

**Observed.** `W_STAIR_HEADROOM_LOW` reports “less than 2000 mm of headroom at its head”. The fact has `"head_at_most_mm":2000`. Both stops moved to y = 2649 give 1999 and a warning. At y = 2651 the fact gives 2001 and lint is silent.

**Expected.** No low-headroom warning at equality. The minimum along the head is at y = 2650. From the outside face at −100 the exact height is 1750 + 2750 − 2500 = 2000 mm. This follows from the specified exact 1:1 rise at 45° (`docs/language-reference.md:3391–3395`), independently of rounding in the fact. `docs/error-codes.md:6310` says “only when the roof itself is below the limit”.

**Cause and regression.** `src/analyze/stair-headroom.ts:235–251` interpolates the corners. `src/lint/rules/stair-under-roof.ts:350–353` compares the raw result. The float cleanup at lines 63–80 affects wording only. Allow arithmetic noise at the comparison, well below 0.001 mm, without rounding the verdict to display precision. Test both slopes and heights 1999.999, 2000 and 2000.001 mm.

## 9. Shaft matching rejects equal lift coordinates and exactly half overlap

**False positives · `node report/repro.mjs 9 --full`**

```arch
plan "Shafts" {
  level -1 {
    elevator id=e at (100.1 + 200.2,0) size 1000x1000
    stair id=s at (222.6,2000) size 846x3000 dir up
  }
  level 1 {
    elevator id=e at (300.3,0) size 1000x1000
    stair id=s at (645.6,2000) size 846x3000 dir down
  }
}
```

**Observed.** Two `W_SHAFT_FOOTPRINT_MISMATCH` warnings. The elevator hint quotes “at (300,0) size 1000x1000” twice. The stair message says “the footprints overlap by 50% of the smaller, under half.” Using escalators instead of stairs gives the same pair. Using a literal 300.3 on both levels and translating both stair positions by −0.6 mm gives `codes: []`.

**Expected.** No mismatch for either pair. In tenths of a millimetre, 1001 + 2002 = 3003, and the stair displacement is 6456 − 2226 = 4230, exactly half of 8460. The rule requires identical lift footprints and flags overlap “by less than half of the smaller one” (`docs/error-codes.md:6266`). Increasing each upper x by 0.001 mm correctly reports both.

**Cause and regression.** `src/lint/rules/vertical.ts:206–215,223–226` uses exact binary equality and a strict comparison on a computed fraction. In Node the sum is 300.29999999999995 and the share is 0.4999999999999999. Use a small coordinate tolerance for lifts as for block stairs, and bound numerical error when comparing doubled overlap area to the smaller area. Test translated and reflected shafts, both run kinds, equal decimal expressions and genuine offsets on either side of 50%.

## 10. The fallback after 64 attempts gives a length that fails the riser check

**Wrong result · `node report/repro.mjs 10`**

```arch
plan "High" {
  height 16501
  stair id=s at (0,0) size 1000x2800 dir up
}
```

**Observed.** `W_STAIR_TOO_STEEP` says “Lengthen `s` along its flight to at least 16500 mm”. At exactly that length the new warning is `W_STAIR_RISER_TOO_HIGH`, with 60 risers of 275.017 mm. Its next hint gives 20860 mm. That edit clears both warnings.

**Expected.** The first hint should give 20860 mm or withhold a numerical fix. `docs/error-codes.md:6520` says “its hint then quotes one redrawing that answers both, so pasting it never raises this one”. The climb requires ceil(16501/220) = 76 risers. A run of 16500 meets the minimum going test but draws only 59 treads. To draw 75 takes (75 − 0.5) × 280 = 20860 mm (`docs/language-reference.md:3106–3109`).

**Cause and regression.** The original draws 11 risers. Adding 65 exceeds `MAX_RISER_TRIES` at `src/lint/stair-facts.ts:771`. `src/lint/rules/stairs.ts:1219–1223,1558–1559` returns no joint answer. Lines 949–961 then offer the going minimum alone. For a straight run, compute the required length directly with `runForTreads`, take the greater bound, snap up and perform the normal fit checks. Test heights 16500 and 16501 at this run. The 64-addition control already suggests 20580 mm correctly. H4 (#398) covered advice to split a stair.

## 11. The last-stop direction hint invalidates its landing door

**Wording and edit guidance · `node report/repro.mjs 11`**

```arch
plan "Last" {
  height 2800
  level 0 {
    stair id=s dir up width 1000 {
      flight at (0,1000) size 1000x1680
      landing at (0,0) size 1000x1000
      flight at (1000,0) size 1680x1000
    }
  }
  level 1 {
    wall id=m exterior thickness 200 { (-500,-100) (1500,-100) }
    stair id=s dir up width 1000 {
      flight at (0,1000) size 1000x1680
      landing at (0,0) size 1000x1000
      flight at (1000,0) size 1680x1000
    }
    door at (500,-100) width 800 wall m on s.landing
  }
}
```

**Observed.** The top landing says `"level_omitted":"no-stop-above"`, yet the door gives `"level":4200`. `W_STAIR_DIR_MISMATCH` asks “Is it `dir down` here? Write `dir down` on `s` on level 1 if the stair ends on this storey.” Applying just that instruction gives `E_DOOR_LANDING` with “Door "door_1" on "s.landing": the stair is `dir down` here”.

**Expected.** Keep the direction warning. Explain that if this is the final stop, the landing door must refer to the rising run below, with a suitable host there. In the tested control, moving the door and wall to level 0 and changing the top direction gives `codes: []` and a door level of 2800 × 7/14 = 1400 mm. If an onward climb is intended, the existing alternative to add a stop is useful. `docs/language-reference.md:2283–2286,2315–2317` says “Write it on the storey the stair climbs from”. `docs/analysis.md:94,1539–1541` ties the threshold to its landing and defines the omission.

**Cause and regression.** `src/lint/rules/vertical.ts:112–125` suggests the direction change without checking doors on that stair. `src/elements/door-landing.ts:129–130` forbids the result. The door currently gets a nominal height at lines 155–172 even where `src/lint/stair-step-facts.ts:165–185` declines to give the landing a level. Qualify the hint when a door references that last stop and explain the provisional level. Test both outcomes above and a last stop without a door. The error here is the dependent edit, separate from RM9.568's detection of a stray up arrow.
