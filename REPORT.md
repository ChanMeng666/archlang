# ArchLang intent and change audit

**4,180 distinct before/edit/requirement triples, 15 reproducible findings.** Tested
`9ad05707a093064d72241deb325d4de918551d8d` on Linux, Node 24.22.3.
The highest-impact failure gives a sealed plan a working entrance. Two others let an
extra bedroom escape an exact count and let one room satisfy two net-area requirements.

## How to read and replay the results

Run from the repository root. Both scripts clean up their own temporary files under `report/`.

```sh
npm ci
npm run build
node --import tsx report/hunt.mjs
node report/repro.mjs
node report/repro.mjs 1 4
```

[The generator](report/hunt.mjs) uses xorshift32 with seed 92689. Its printed fractions
are mismatches per check in a deliberately selected family. Several checks can cover
the same triple. The fractions measure repeatability under those conditions, with no
estimate of prevalence in real plans. [The small cases](report/repro.mjs) print the
exact files, run the built CLI in a fresh directory and show the relevant fields.
Each numbered command below runs independently. The hand calculations use millimetres
and square metres. Plan fragments go inside `plan "P" {` and `}`, one statement per
line. Where a band is described in words, its JSON `source` is `"brief"`.

The audit compares the following outputs separately.

- `node dist/cli.js validate p.arch --intent brief.json --json` and `validateIntent`
  report the gates and the individual scores. Adjacency and reachability are advisory.
  A miss on either can correctly exit 0. `intent.scope.holds` also requires advisory
  passes and sufficient net area ([intent contract](docs/intent.md)).
- `node dist/cli.js impact p.arch --against old.arch --json` compares versions.
  A successful comparison can report broken keeps. `--lock` has its own exit status.
- `node dist/cli.js compile p.arch --review -o -` exits 3 with `unknown flag "--review"`.
  This checkout documents [the review sheet](docs/cli-reference.md#archlang-preview)
  under `preview`. Cases 1 and 10 run both spellings, including
  `node dist/cli.js preview p.arch --review --json -o sheet.png`, and inspect the SVG
  used for that sheet. The unsupported spelling is excluded from the findings.
- Case 15 runs `node dist/cli.js compile p.arch --annotate --combine-levels -o -`.

Reviewed the exclusions using `npm run -s lookup --` with AF12 (AF12b), RM9.651,
RM9.652, RM9.664 and RM9.667. Display-only area rounding, window provenance and the
known closed-ground fallback are outside the findings.

## Findings in descending order of user impact

### 1. A room named `exterior` turns an internal door into an entrance

`node report/repro.mjs 1` · **120/120** with this ID, **0/120** with `a`.

```arch
room id=exterior at (0,0) size 3000x4000 label "甲"
room id=b right-of exterior size 3000x4000 label "乙"
walls from rooms exterior 200 partition 100
door between exterior and b at center width 800
```

With `{"reachable":true}`, validation gives 1/1 and `scope.holds=true`. The sheet
labels the partition door `ENTRANCE`. A separate
`{"adjacency":{"requiredEdges":{"甲":["乙"]},"source":"brief"}}` fails with
`E_INTENT_NOT_ADJACENT`.

There is one edge, 甲–乙, and zero exterior cuts. Neither room is reachable from outside.
The adjacency must pass and reachability must fail. The room ID is accepted, including in
[test/describe-provenance.test.ts](test/describe-provenance.test.ts#L789).
Suspect `src/analyze/connectors.ts:21`, `src/analyze/access-graph.ts:189–195,368–379`
and `src/cli/review.ts:525–559`. The outside node and a user room share one string key.

### 2. A required hall can excuse an extra bedroom

`node report/repro.mjs 2` · **60/60** Chinese label selectors and **60/60** ID
selectors, **0/60** with the concept `hall`.

```arch
room id=a at (0,0) size 2000x4000 label "过厅" uses hall
room id=b right-of a size 3000x4000 uses bedroom
```

`{"rooms":1,"roomsInclude":[{"concept":"过厅"}]}` exits 0, 2/2, saying the surplus
is circulation. Changing only `过厅` in the brief to `hall` exits 2 with
`E_INTENT_ROOM_COUNT`. The one required room consumes the sole hall either way.
The extra room is a bedroom, so both should fail under
[policy B](docs/intent.md#concept-matching).
Suspect `src/intent.ts:372,385–392,886–905`. Only two literal concept keys
increment the expected circulation count, even when the assigned room is explicitly a hall.

### 3. One qualifying bedroom counts twice in the net-area verdict

`node report/repro.mjs 3` · **160/160** pairs with one qualifying net area.

```arch
room id=a at (0,0) size 3000x4000 label "卧室"
room id=b right-of a size 3500x4000 label "卧室"
walls from rooms exterior 200 partition 100
```

Put **two** copies of `{"concept":"卧室","areaM2":{"min":12,"source":"brief"}}`
in `roomsInclude`. The centreline score is correctly 4/4. Both net lists give
credit to `b` and `scope.holds` is true.

The centreline areas are 12 and 14. Each room loses 100 mm at its outer side,
50 mm at the partition and 200 mm in depth. The net areas are
2.85 × 3.8 = 10.83 and 3.35 × 3.8 = 12.73. Two separate claims require two rooms.
Only one qualifies, so `holds` must be false. See the
[assignment rule](docs/intent.md#concept-matching) and [scope contract](docs/intent.md#from-the-cli).
Suspect `src/intent.ts:2785–2792,2805–2810`. The net check reselects every matching
room per entry, losing the distinct claims from `assignRooms` at line 1027.

### 4. A door or window whose jambs rotate with its wall is listed as held

`node report/repro.mjs 4` · **90/90** doors and **90/90** windows rotated about their centres.

```arch
wall id=p partition thickness 100 { (0,0) (4000,0) }
door id=d on p at 2000 width 900
```

Replace the two endpoints with `(2000,-2000) (2000,2000)`. Only `p` is in
`changed`, and `d` is in `held`. Adding `--lock d` detects the movement and exits 2.

The centre stays at (2000,0). Half the width is 450. The jambs move from
(1550,0) and (2450,0) to (2000,−450) and (2000,450). Both `p` and `d` changed.
Suspect `src/impact.ts:833–842,1728–1737`. The opening comparison drops its host,
then skips equal fingerprints when width and host identity survive the edit.

### 5. A room ID hides a derived exterior wall from impact

`node report/repro.mjs 5` · **100/100** with `exterior`, **0/100** with `a`.

```arch
room id=exterior at (0,0) size 4000x4000
walls from rooms exterior 200 partition 100
```

Change exterior thickness from 200 to 400. Impact reports `changed=[]` and
`held=[]`, although its net total drops from 14.44 to 12.96.
One derived shell was rethickened. The clear square goes from 3.8² to 3.6²,
losing 1.48 m². This reproduces without doors or any access query.
Suspect `src/impact.ts:815–820,861–869`. The room occupies the key before the
wall loop reaches `if (side.kind.has(w.id)) continue`.

### 6. An entrance above the lowest storey is ignored

`node report/repro.mjs 6` · **120/120** upper entrances. The reverse direction passes
in **120/120**, with the wrong room count in every success message.

```arch
level 0 {
  room id=a at (0,0) size 4000x4000
  walls from rooms exterior 200 partition 100
  stair id=s at (500,700) size 900x2600 dir up
}
level 1 {
  room id=a at (0,0) size 4000x4000
  walls from rooms exterior 200 partition 100
  door on a.top at center width 900
  stair id=s at (500,700) size 900x2600 dir down
}
```

`{"reachable":true}` gives 0/1, `E_INTENT_NO_DOOR`, “no modeled entrance”.
The route is outside → level 1 room → stair → level 0 room, so two of two rooms
are reachable. `describe` also reports `reachable_levels=[0,1]` and both
rooms reachable. Moving the door to level 0 gives 1/1 but says “all 1 room(s)”.
Suspect `src/intent.ts:955–971,983–998,1717`. The building check and the success
count depend on the lowest storey's `access`.

### 7. A passing overlap is declared arithmetically impossible

`node report/repro.mjs 7` · **160/160** overlapping rectangular pairs with a union cap.

```arch
room id=a at (0,0) size 3000x4000 label "卧室"
room id=b at (1500,0) size 3000x4000 label "卧室"
```

```json
{"roomsInclude":[{"concept":"卧室","count":{"min":2},"areaM2":{"min":12,"source":"brief"}}],"totalAreaM2":{"max":18,"source":"brief"}}
```

Exit 0 and 3/3 coexist with a gating `E_INTENT_INFEASIBLE` claiming a demand of
24 m². The two 12 m² rooms share 1.5 × 4 = 6 m², so their measured union is
12 + 12 − 6 = 18 m². The overlap warning is warranted. The claim that **no plan**
can pass all three gates is disproved by this input under the
[documented union rule](docs/intent.md#the-shape).
Suspect `src/intent-feasibility.ts:196–214` and `src/intent.ts:691–696,1841–1846`.
The proof adds disjoint floors while the actual gate counts their union.

### 8. Downgrading a hard keep to soft disappears from impact

`node report/repro.mjs 8` · **120/120** grade-only changes on holding keeps.

```arch
room id=a at (0,0) size 3000x4000
keep fixed a.left at 0
```

Append ` soft` to the keep. Impact gives `keeps.unchanged_count=1` and all five
lists are empty. The edge and the target are both zero, so the residual stays
zero. The grade changes from hard to soft, removing the compile warning that
a future violation would raise. The
[keep reporting contract](docs/language-reference.md) (lines 4915–4927) promises
`grade: {before:"hard", after:"soft"}` for a changed grade. No break is expected.
Suspect `src/impact.ts:2820–2830`. The code computes `flipped` and the two grades
but discards the row when both sides hold and the geometry stays fixed.

### 9. An unresolved plan gets full credit for an area cap

`node report/repro.mjs 9` · **140/140** plans with a valid first room and a missing width name.

```arch
room id=a at (0,0) size 3000x4000
room at (5000,0) size missing x 3000
```

`{"totalAreaM2":{"max":1,"source":"brief"}}` correctly exits 2 for
`E_UNKNOWN_REF`. Yet the intent reports 1/1, area score 1, no violations,
`unmeasured=[]` and a net total of 0 marked `within`. The API says
“total 0 m² within [0, 1]”.

Room `a` alone has 3 × 4 = 12 m². No completed plan retaining it can fit 1 m².
The unresolved total cannot earn a pass. Overall `ok` and `scope.holds` are already
false. Suspect `src/describe.ts:1208` and `src/intent.ts:914–928,1885–1886,2794–2802`.
The empty error summary supplies zeros to the band and net checks.

### 10. The review sheet marks a straight chord through empty space on a curved wall

`node report/repro.mjs 10` · **120/120** circular arcs, both sweep directions.

```arch
grid 100
wall id=p exterior thickness 210 { (0,0) arc (4000,0) radius 2500 cw }
```

The valid `W_GRID_SNAPPED` points to `p` and correctly reports 210 → 200.
The sheet's ring path is `M0 0L4000 0` with box `y=-146.45,h=292.91`.
The half-chord is 2000 mm. The centre lies √(2500² − 2000²) = 1500 mm from
the chord, so the wall midpoint is 1000 mm away, outside the marked strip.
The ring should follow the curved wall. Suspect `src/cli/review.ts:222–233,301–303`.
Only the wall vertices reach the straight line commands.

### 11. Rounding centreline dimensions changes both pass and fail decisions

`node report/repro.mjs 11` · **240/240** widths 0.001–0.004 mm below an integer,
in both directions.

```arch
room id=a at (0,0) size 2999.999x4000
```

```json
{"roomDimensions":[{"room":"a","widthMm":{"min":3000,"source":"brief"},"sizeMm":{"w":3000,"h":4000,"source":"brief"}}]}
```

Exit 0, 2/2, with width 3000 and residuals zero. The width is short by
0.001 mm. The minimum and the exact size with default tolerance zero both fail.
Replace the two measures with only `widthMm` at `min=max=2999.999`. That exact
match instead exits 2 with `E_INTENT_ROOM_DIMENSION` and a zero residual.
Suspect `src/intent.ts:1505–1521,1550–1558`. Rounding the dimensions and size
differences to hundredths precedes the comparisons.

### 12. A fixed edge can move by exactly half a lattice step without breaking its keep

`node report/repro.mjs 12` · **8/240** positive 0.0005 mm edits to integer widths.

```arch
room id=a at (0,0) size 1000x4000
keep fixed a.right at 1000
```

Change the width to `1000.0005`. The keep holds with residual 0 and no
`W_KEEP_VIOLATED`. Impact puts it in `keeps.held`. The difference is +0.0005 mm.
[ADR 0033](docs/adr/0033-keep-invariants.md) specifies sign-symmetric rounding of
the difference once. At the tie, round(0.0005 × 1000) = 1, so the residual is
+0.001 mm and the keep should break.
Suspect `src/keep-measure.ts:63–66,883–889` and `src/keep.ts:70–73`.
In binary arithmetic `(1000.0005 - 1000) * 1000` is just below 0.5.

### 13. An exact half-mm² area tie can fail both minimum gates

`node report/repro.mjs 13` · **14/240** exact half-mm² products failed each check.

```arch
room id=a at (0,0) size 4096.003x3500
```

```json
{"roomsInclude":[{"concept":"a","areaM2":{"min":14.336011,"source":"brief"}}],"totalAreaM2":{"min":14.336011,"source":"brief"}}
```

Exit 2, 1/3, `E_INTENT_ROOM_AREA` and `E_INTENT_TOTAL_AREA`. The total used is
14.336010 m². In integer micrometres, 4,096,003 × 3500 ÷ 1000 = 14,336,010.5 mm².
Rounding once to a whole mm² gives 14,336,011 mm², exactly the minimum in both
gates. Expect 3/3. This changes the verdict before display formatting.
Suspect `src/intent.ts:591–599,618–627,697–706`. The floating product falls
just below the half before `Math.round`.

### 14. The net-area uncertainty rule loses its inclusive boundary

`node report/repro.mjs 14` · **65/160** exact differences of 0.005 m² were credited.

```arch
room id=a at (0,0) size 3200x4200
walls from rooms exterior 200 partition 100
```

Use `{"roomsInclude":[{"concept":"a","areaM2":{"min":11.995,"source":"brief"}}]}`.
The centreline pass is correct. Scope returns `net_m2=12`, `verdict="within"`,
`holds=true`. Clear dimensions are 3000 × 4000 mm. The printed 12.00 is exactly
0.005 above 11.995. The [scope rule](docs/intent.md#from-the-cli) withholds credit
at this distance, so the expected *evidence verdict* is `undetermined` and
`holds=false`. The physical room is large enough.
Suspect `src/intent.ts:2566–2578`. The comparison uses `<= 0.005`, but
`12 - 11.995` evaluates to 0.005000000000000782.

### 15. Combined SVG annotation rewrites a literal room label

`node report/repro.mjs 15` · **50/50** labels starting with `url(#`, **0/50** plain Chinese labels.

```arch
level 0 { room id=a at (0,0) size 3000x4000 label "url(#卧室)" }
level 1 { room id=a at (0,0) size 3000x4000 label "url(#卧室)" }
```

The two `data-arch-label` values become `url(#L0-卧室)` and `url(#L1-卧室)`.
Both source labels are identical, so the [source anchors](docs/language-reference.md#source-anchors-annotate-mode)
must both equal `url(#卧室)`. This is a narrow input pattern. Suspect
`src/cli/combine-levels.ts:121–122,163`. The SVG reference replacement matches
the start of any attribute value, including the annotation text.

## Checks with no discrepancy in the stated scope

All **4,180** triples ran the built library and the in-process CLI dispatcher
(`src/cli/run.ts`) on the edited source, plus `impact` on the pair. CLI status,
intent `ok`, satisfied and total counts, violation codes and measure rows agreed
with the library. The replay script separately exercised the built CLI as a process.
Agreement checks for transport errors only. The expected geometry and verdicts below
come from the input parameters.

| Sample | Checks that agreed with the independent calculation |
| --- | --- |
| 600 adjacent pairs | Width × depth, sum, gross inside the shell, shorter clear span, exact turned size at 10 mm tolerance, room and window counts, bed count, door adjacency and reachability. Both rooms, the exterior and partition, and every present dependent opening and bed appeared in the change set. Fixed, alignment and minimum-clear residuals and transitions agreed. |
| 400 pairs of placed instances | All eight rotations and reflections, 50 each. Width/depth swap, true window side, two beds, duplicate-label refusal, changed IDs in the edited instance, fixed-edge residual and warning owner. All 400 review sheets ringed the two disconnected rooms separately. |
| 360 two-level pairs | Repeated IDs were ambiguous, unique Chinese labels bound to the correct level, windows stayed on their floor, summed area and counts agreed. Upper changes and stacked right-edge residuals agreed. Reachability failed correctly in all 120 cases with no entrance. |
| 1,000 local annotations and 100 imports | Exactly one primary per expected ID and correct UTF-16 statement spans across the 600 pairs and 400 instance cases. Stripping attributes reproduced the plain SVG in all 600 pairs. All 100 imports had correct module-relative spans, width and moved instance ID. |
| 120 open-side or polygon cases | All 60 open shells and 60 four-corner polygons allowed centreline width and explicitly refused clear span as unmeasured. |
| 120 three-room equalities | Both component residuals and the changed room ID agreed when a second room became unequal without overtaking the largest deviation. |
| Review and cross-checks | 120 strip sheets had correct entrance and keep warning counts, 90 upper sheets had the right entrance state, 160 overlapping pairs had both rooms ringed, and all 180 pivot locks detected jamb movement. |

The generator derives rectangles and unions directly from lengths, deducts half-thicknesses
at shared and outside edges, projects local axes through each placement, and traverses
a graph built from the doors and stairs it wrote. It predicts moved IDs from the
edited parameter and dependent positions. For gross area at an exact half-cent
of m² the accepted band spans both display neighbours to exclude the known printing
issue. Other numerical tie tests use integer products or explicit decimal differences.
The scope covers these generated families. It does not establish correctness for
arbitrary layouts, general curved geometry or physical egress.
