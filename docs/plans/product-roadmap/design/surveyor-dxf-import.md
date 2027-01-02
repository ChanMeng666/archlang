# Reading a surveyor's DXF as a site

**Status** Draft · RM9.980 (BW16) · Design only, nothing here is built · 2027-01-02

Scope: [BW16](../../borrow-archify-section/README.md). The request is
[#1106](https://github.com/ChanMeng666/archlang/issues/1106). The ground it writes into is
[terrain and retaining walls](terrain-and-retaining.md), already released.

## 1. What goes in, what comes out

```mermaid
flowchart LR
  F["Survey DXF (ASCII)<br/>entities on named layers"] --> R{"Does one rule<br/>fit this entity?"}
  Q["The author's answers<br/>unit · origin · direction · zero height<br/>which layer is what · wall thickness"] --> R
  R -->|"yes, and answered"| M["MAPPED<br/>terrain faces → site terrain tri<br/>one closed parcel → site boundary<br/>closed building outline → wall … status existing"]
  R -->|"a form exists,<br/>an answer is missing"| U["TO CONFIRM<br/>open or several parcel lines<br/>outline with no thickness<br/>retaining wall faces<br/>a layer nobody named"]
  R -->|"no form in ArchLang"| S["SKIPPED<br/>contours, spot heights, text<br/>faces with four different corners<br/>hatches, paper space"]
  M --> A[".arch source<br/>+ one georeference comment"]
  U --> L["Report: every entity counted once<br/>read = mapped + to confirm + skipped"]
  S --> L
  M --> L
```

| You get | You are asked | You lose, and are told |
|---|---|---|
| The surveyor's own triangles, in plan millimetres, heights from ±0 | What unit the file is in, if its header does not say | Contours and spot heights: the triangles already carry the ground |
| The lot line | Which point is the plan's origin, and which way the page runs | Text and block attributes (quoted in the report) |
| Existing buildings as `status existing` walls | Which layer is the lot, the ground, the buildings | Anything with no site meaning (hatches, dimensions, title blocks) |
| A `north` bearing and the absolute height of ±0 | Which elevation is ±0, and in which height system | |
| | How thick the existing walls are: an outline does not say | |

**The rule behind the picture.** The importer never guesses. A unit, an origin, a height zero or a
layer's meaning comes from the file's header or from the author. Until the whole-file answers are there, it writes
no source and prints the questions with what it measured. Text inside the file is shown, never obeyed.

## 2. What a run looks like

These flags are proposals. None exists yet.

**First run: no answers.** It writes nothing and exits 2, like any import that cannot produce a plan.

```text
$ archlang import --from dxf lot.dxf
error[E_IMPORT_UNCONFIRMED]: nothing written: 2 answers are missing
  origin       coordinates run from 691228.400 to 691258.000 E, 5334567.000 to 5334593.200 N
               answer with --origin <E,N>, for example --origin 691234,5334567
  layers       answer with --map <terrain|boundary|existing>=<layer>
unit           metres, from the header ($INSUNITS 6); the drawing is 29.600 × 26.200 m
7 entities     FLURSTUECK 1 LWPOLYLINE (closed) · GEBAEUDE 1 LWPOLYLINE (closed) · DGM 2 3DFACE
               FESTPUNKT 1 POINT · BESCHRIFTUNG 1 TEXT · 0 1 LINE
```

**Second run: answered.**

```text
$ archlang import --from dxf lot.dxf -o lot.arch \
    --origin 691234,5334567 --page-right 691258,5334574 \
    --zero 680.960 --height-system DHHN2016 \
    --map boundary=FLURSTUECK --map terrain=DGM
```

| Flag | Meaning | When it is missing |
|---|---|---|
| `--units <mm\|cm\|m>` | The file's unit | The header's `$INSUNITS` (4, 5, 6). Absent, 0 or any other value: asked |
| `--origin <E,N>` | The file point that becomes plan `(0,0)` | Asked, with the extents |
| `--page-right <E,N>` | A second file point; the page's right runs from the origin towards it | Page right is the file's +x, and the output says `north up` |
| `--zero <z>` | The file height that becomes ±0, in the file's unit | Asked, only if a terrain layer is mapped. `--zero 0` says "already relative" |
| `--height-system "<name>"` | The name for `site { datum … }` | No `datum` is written; the report says why |
| `--map <role>=<layer>` or `=#<handle>` | What a layer, or one entity, is. Repeatable | The layer's entities are *to confirm* |
| `--existing-thickness <mm>` | Thickness of the existing walls | The outlines are *to confirm* |

A flag that had no effect (a layer that is not in the file, a thickness with no mapped outline) is an error that
names it. If `--units` contradicts the header, the author's answer is used and the report shows both, because
survey headers are often left at a template's value.

**Two points instead of an angle.** A surveyor's drawing has corner coordinates, not angles. It also keeps
trigonometry out of every coordinate: the direction is the two points' difference over its length.

## 3. Coordinates

With `e,n` a file point, `(E0,N0)` the origin, `(u,v)` the unit vector from `--origin` to `--page-right` and `k` the
millimetres in one file unit:

```text
X =  k · ( u·(e − E0) + v·(n − N0) )
Y =  k · ( v·(e − E0) − u·(n − N0) )      the page's y points down
Z =  k · ( z − zero )
north = atan2(v, u) in degrees, clockwise from the top of the page, 0 ≤ north < 360
```

- **Subtract first.** A UTM northing in millimetres is about 5.3 × 10⁹, far outside `MODEL_RANGE_MM`
  (33,554,432). After the subtraction a site is well inside. Each result is range-checked; one outside is
  `E_OUT_OF_RANGE`, naming the handle and suggesting an origin near the site.
- **Rounding.** `tri` takes whole millimetres, so each terrain corner moves by at most 0.5 mm per axis, 0.71 mm in
  plan. Lot corners and walls take fractions and are printed to 0.001 mm. The report gives the largest move that
  happened. Corners shared in the file stay shared, because equal inputs round equally.
- **Tolerance.** Lot corners within 0.001 mm per axis and lot edges within 0.002 mm of the formula above. Terrain corners
  within 0.5 mm per axis and terrain edges within 1.42 mm.
- **`north` is grid north.** `atan2` is used for this one printed figure (two decimals), not for a coordinate. The
  difference between grid and true north is not computed.
- **Grid length is not tape length.** A UTM distance is a projected one. At the central meridian and 681 m above sea level
  it is about 0.51 mm per metre short of the ground: 13 mm on a 25 m edge. The importer changes no scale. The
  report prints the sentence so that nobody "corrects" a parcel by hand without knowing why it differs.

**Georeference comment.** One line in the output is enough to go back to the survey:
`# Survey frame: origin E 691234 N 5334567, page right towards E 691258 N 5334574, ±0 = 680.96, metres.`
It is built from the numbers only. No layer name, file name or text of the drawing is written into the source.

## 4. Checked by hand

### 4.1 Two control points: the #1106 survey

The extract is in metres, its heights already from the garage floor. Answers: `--origin 0,21 --zero 0`. The raw
values are the file's first face, quoted in the [terrain design § 6](terrain-and-retaining.md).

| Control point | File (x, y, z) m | By hand: 1000x, 1000(21 − y), 1000z | In [`slope-1106.arch`](../../../../test/terrain-fixtures/slope-1106.arch) |
|---|---|---|---|
| A | 38.517, 8.360, 5.659 | 38517, 12640, 5659 | the same |
| B | 39.245, 6.363, 6.154 | 39245, 14637, 6154 | the same |

Distance A to B: √(0.728² + 1.997²) = 2.12556 m in the file, 2125.56 mm in the plan. Allowed 1.42 mm, found 0.

An independent check, from a profile the surveyor's client published rather than from the faces: at y = 13 m the ground is given as −0.35, −0.23,
−0.10, −0.13, +1.04, +2.31, +3.88, +5.46 and +6.83 m. Interpolating the fixture's triangles there gives −351, −227, −105,
−129, 1036, 2314, 3885, 5455 and 6832 mm. Each is within 5 mm of a figure quoted to the centimetre.

### 4.2 One parcel edge: a second, made-up survey

**The #1106 extract has no parcel line**, so the edge BW16 asks for cannot come from it: the anonymised file holds terrain, spot
heights, contours, building and retaining-wall outlines and one note. The edge below comes from a small
synthetic file, in UTM-like metres and turned against grid north, with numbers chosen so that every result is
whole. The page-right direction is (24, 7)/25.

| Entity | Layer | File E, N (and z), m | Plan mm |
|---|---|---|---|
| closed `LWPOLYLINE` | `FLURSTUECK` | 691234.000, 5334567.000 | (0, 0) |
| | | 691258.000, 5334574.000 | (25000, 0) |
| | | 691252.400, 5334593.200 | (25000, −20000) |
| | | 691228.400, 5334586.200 | (0, −20000) |
| 2 `3DFACE` | `DGM` | the same four corners, z 680.510, 681.760, 683.010, 681.010; split corner 1 to 3 | z −450, 800, 2050, 50 |
| closed `LWPOLYLINE` | `GEBAEUDE` | (691239.720, 5334575.960) (691249.320, 5334578.760) (691247.640, 5334584.520) (691238.040, 5334581.720) | (8000, −7000) (18000, −7000) (18000, −13000) (8000, −13000) |
| `POINT` | `FESTPUNKT` | 691242.480, 5334573.640, 681.260 | (10000, −4000), z 300 |
| `TEXT` | `BESCHRIFTUNG` | "Flst. 123/4" | none |
| `LINE` | `0` | 691236.880, 5334567.840 to 691231.280, 5334587.040 | none |

**The edge.** From corner 1 to corner 2 the file moves 24.000 m east and 7.000 m north: √(576 + 49) = 25.000 m. The
plan edge is (0,0) to (25000,0): 25000 mm. Bearing: atan2(7, 24) = 16.26°.

**The control point.** From the origin: 8.480 east, 6.640 north. X = (24 × 8480 + 7 × 6640)/25 = 10000.
Y = (7 × 8480 − 24 × 6640)/25 = −4000. Z = 1000 × (681.260 − 680.960) = 300. The first face gives the same height
there: −450 + 0.05 × 10000 + 0.0625 × 4000 = 300.

What the answered run of § 2 should write:

```arch
plan "lot" {
  units mm
  north 16.26
  site {
    boundary (0,0) (25000,0) (25000,-20000) (0,-20000)
    datum 680960 "DHHN2016"
    terrain {
      tri (0,0,-450) (25000,0,800) (25000,-20000,2050)
      tri (0,0,-450) (25000,-20000,2050) (0,-20000,50)
    }
  }
}
```

**Evidence.** The synthetic file was written by one script, read back by ezdxf 1.4.5 and converted in exact fractions. The result was
compiled with this repository's CLI: no error, `lot_area_m2` 500, `lot_bbox` 25000 × 20000,
`datum_absolute` 680960. Both scripts were throwaway; the first card writes the file as a fixture.

## 5. The account: every entity once

**Counting unit.** One entity of the `ENTITIES` section. `VERTEX`, `SEQEND` and `ATTRIB` records belong to the
entity before them and are counted beside it as `parts`, never as entities. An `INSERT` is one entity; block definitions are not
entities. For each layer and entity type `read = mapped + to confirm + skipped`, and the three totals add up to the file's.
A file where they do not is a bug in the importer, which reports an error and writes nothing.

*To confirm* means: ArchLang has a form for this, and one answer settles it. *Skipped* means: no answer would help.

### 5.1 The #1106 extract

The counts are those recorded in the [terrain design § 1.1](terrain-and-retaining.md). Here only the 271 faces could
be counted again (271 faces, 158 corners, from the fixture): this session's network could not reach the gist.

| Layer, type | Read | Mapped | To confirm | Skipped | Why |
|---|---|---|---|---|---|
| `TERRAIN_TIN` `3DFACE` | 271 | 271 | | | one `tri` each |
| `EXISTING_BUILDING` `LWPOLYLINE` | 2 | | 2 | | no thickness. Both are also cut off at the extract's edge, so part of the line is not a wall |
| `RETAINING_WALL` `LWPOLYLINE` | 4 | | 4 | | open face lines: which two are one wall, and how thick, is the author's to say |
| `SPOT_HEIGHT` `POINT` | 116 | | | 116 | spot heights are parked (RM-D208); 29 of them lie outside the net, some on a building |
| `TERRAIN_CONTOUR` `POLYLINE` | 90 | | | 90 | derived from the net; 30,412 `VERTEX` and 90 `SEQEND` as `parts` |
| `NOTE` `TEXT` | 1 | | | 1 | quoted in the report: it names the unit and ±0 |
| **Total** | **484** | **271** | **6** | **207** | 271 + 6 + 207 = 484 |

### 5.2 The synthetic file, with the answers of § 2

| Layer, type | Read | Mapped | To confirm | Skipped | Why |
|---|---|---|---|---|---|
| `FLURSTUECK` `LWPOLYLINE` | 1 | 1 | | | |
| `DGM` `3DFACE` | 2 | 2 | | | |
| `GEBAEUDE` `LWPOLYLINE` | 1 | | 1 | | closed outline on a layer nobody named |
| `0` `LINE` | 1 | | 1 | | a line on a layer nobody named: a parcel line, a fence or a pipe? |
| `FESTPUNKT` `POINT` | 1 | | | 1 | no form for a spot height |
| `BESCHRIFTUNG` `TEXT` | 1 | | | 1 | quoted |
| **Total** | **7** | **3** | **2** | **2** | 3 + 2 + 2 = 7 |

### 5.3 A file that does not say enough

Take the synthetic file, set `$INSUNITS` to 0 and put everything on layer `0`. Nothing can be mapped, so
nothing is written. The first run asks for 1 to 4. The fifth question comes only once a terrain layer is named, as § 2 says:

1. **The unit.** "The drawing is 29.6 × 26.2 units. Metres make a 29.6 m site, millimetres a 30 mm one." Both readings are shown; neither is chosen.
2. **The origin**, as before.
3. **Which entity is the lot.** Two closed outlines share one layer. Each is listed with its handle, edge lengths and
   area, so the author can write `--map boundary=#10`.
4. **Which faces are the ground.** `3DFACE` can be a roof. The height range is shown, with `--map terrain=0`: a role
   takes only the entity types it can use, so this maps the two faces and not the outlines.
5. **Which elevation is ±0**, on the run that names the terrain. The faces run from 680.510 to 683.010. Nothing in the file says where the floor is.

## 6. Rules for each form

**Terrain.** A `3DFACE` whose fourth corner repeats the third is one `tri`. A face with four different corners is
skipped, not split: on uneven ground only the surveyor knows which diagonal is real. Spots and contours are never
triangulated. The importer runs the compiler's own terrain check on what it is about to write. If rounding had
produced a flat, overlapping or torn face, it writes nothing and names the faces' handles. On the #1106 net this does not happen: turned
through 98 directions between 0° and 359° and rounded, it compiled every time without a diagnostic, and the largest move was 0.704 mm.
Its narrowest triangle is 3.17 mm across, so another survey could be less lucky.

**Lot line.** Exactly one closed polyline without arcs: closed by its flag, or by a last point equal to the first. To confirm: several
closed rings, an open ring, separate `LINE`s, a ring with a bulge (`boundary` has straight edges only). Lines are not
joined in this design. A plan has one `boundary`, so neighbouring parcels stay in the report.

**Existing buildings.** A survey gives the outer face. With a thickness, each closed outline becomes one
`wall id=existing_<n> exterior thickness <t> status existing { … close }` whose points are the outline moved inwards by
half the thickness. For the synthetic building at 300 mm that is (8150,−7150) (17850,−7150)
(17850,−12850) (8150,−12850); it compiles, and lints with no warning.

- *Not* `wall … face left|right`, although that form takes a measured face: it accepts one horizontal or vertical
  run of two points, and a 1 mm tilt is already `E_WALL_FACE`. Measured buildings are never that square.
- The importer moves its own result back out and compares it with the outline. If the inward line collapses or crosses itself
  (a niche narrower than the wall), the outline stays to confirm.
- It writes no rooms, doors or heights, and says in the report that the walls stand at the default storey height.

**Retaining walls.** Always to confirm. `retaining left|right` is the author's own mark and an importer must not write it (RM-D205).

**Height.** `--zero` is subtracted from every z. `site { datum … }` is written only with `--height-system`, since an absolute
height without its system is the mistake `E_SITE_DATUM` exists for.

**Reasons an entity of a mapped layer is still not mapped:** paper space (group 67 = 1); an extrusion direction other than
(0,0,1), which would mirror it; inside a block (`INSERT`, not expanded); a polyface or polygon mesh; an arc. Each is its own line in the report.
Layers that are off or frozen are read like the others and marked.

## 7. What the reader accepts

- **ASCII DXF only**, R12 (`AC1009`) onwards, hand-written, no dependency. Binary DXF and DWG are recognised by their first
  bytes and refused with "save as ASCII DXF". This is not a general DXF reader and never becomes an IFC or DWG one.
- **Text encoding.** From `AC1021` the file is UTF-8. Before that, `$DWGCODEPAGE` decides, and `ANSI_1252` covers the usual German, French and
  Dutch files. Another code page is refused by name. The present CLI refuses anything that is not UTF-8, so a layer called
  `Höhe` would fail without this. `\U+00F6` escapes are decoded.
- **Broken structure** (a group code that is not a number, a missing `ENDSEC`, a coordinate that is not a number) is
  `E_IMPORT_FORMAT` with the line number. Group codes the reader does not know are ignored, as the format intends.
- **Bounded.** Each group-code pair costs a step before anything is stored, and each face, corner and pair compared costs its own,
  against the existing `MAX_EVAL_STEPS`. Past it: `E_IMPORT_LIMIT`, nothing written. Vertices of a skipped polyline are counted, never kept. No limit
  is raised.
- **The report is bounded too.** It groups by layer, type and reason, lists at most 20 handles a group and "and N more", at most 20
  quoted texts of 80 characters, and at most 200 groups before one summary line. Counts are always complete.
- **Hostile text.** Layer names and texts are data. They go to the report only, never to the source, a path or a command.
  The CLI's `displayName` cuts a name to 80 characters but keeps control characters, so the report first replaces every control character
  (`\p{Cc}`) with `?` and then cuts. This holds for layer names, quoted texts and diagnostics; `--map` still matches the name as the file has it.

**Where the code goes.** `src/import/dxf-read.ts` (pairs to entities) and `src/import/dxf-site.ts` (entities, answers, account, source), pure
and synchronous like the OpenPlan3D importer. The CLI command decodes bytes and prints. No new package export until somebody
needs one. The size gates must show that the playground's first-use and embed bundles do not grow.

**Codes.** `W_IMPORT_DROPPED`, `E_IMPORT_FORMAT`, `E_IMPORT_LIMIT` and `E_OUT_OF_RANGE` are reused. The catalogue texts of the first three speak
of OpenPlan3D only and are widened; `E_OUT_OF_RANGE` is already general and stays as it is. New: `E_IMPORT_UNCONFIRMED` (a whole-file answer is missing, nothing written) and
`W_IMPORT_UNCONFIRMED` (source written, something is waiting for an answer; the message gives the flag). One message per layer, type and reason.

**Not touched:** the language, `spec.llm.md`, `compile()`, `describe()`, `lint()`, every drawing and every golden.

## 8. Cards

Days are AI-assisted, ±50 %. No id is reserved; the coordinator numbers them.

| Card | Delivers | Days | After |
|---|---|---|---|
| **A** | The reader, the account and the terrain | 3 | |
| B | Lot line, `--page-right` and `north` | 1.5 | A |
| C | Existing outlines with a thickness | 1.5–2 | B |
| D | A section in `docs/import.md` with the whole walk-through | 0.5 | B |

Parked: spot heights (with BW15.6, RM-D208), expanding blocks, joining loose lines, pairing retaining-wall faces. Each waits for a
file that needs it.

### The first card

**`archlang import --from dxf`: account for a survey and bring in its ground.** One file, `--units`, `--origin`, `--zero`,
`--height-system` and `--map terrain=`. It is the smallest piece that gives a surveyor's client something they
cannot get today, and the expected answer already exists in the repository, made by another route.

**First step.** Somebody with network access saves `slope_example.dxf` from the
[#1106 gist](https://gist.github.com/gerontec/359748ea92f3a937f543f911e453e4d8) under `test/fixtures/dxf-survey/`, with its SHA-256,
source and author in a README; the author agreed to its use as a fixture on 2026-12-02. If it is too large for the repository, keep every entity except the contours and say so there. The
synthetic file of § 4.2 is written by hand beside it. The card must also record the real file's `$INSUNITS`, `$ACADVER` and size, which no
document here states.

**Done when** (`test/import-dxf-survey.test.ts`):

1. With `--origin 0,21 --zero 0` (and `--units m` if the header is silent) the real file gives the 271 `tri` lines of `slope-1106.arch`, in the same
   order, number for number. Control points A and B are asserted from the values typed in § 4.1, not read from the fixture.
2. Dropped into the fixture's garage plan, that terrain makes `describe --json` report `ground_at` 1036.398, 5455.323, 5361.187, 786.353.
3. The account of the real file is § 5.1's. Only terrain is mappable in this card, so the six outlines are to confirm with the reason "not read yet". The totals are also checked
   against a count made by a different method: a plain scan of the group-0 records between `ENTITIES` and its `ENDSEC`,
   leaving out `VERTEX`, `SEQEND`, `ATTRIB` and the `ENDSEC` itself (§ 5). That gives 484. The `VERTEX` and `SEQEND` records, counted apart, give the `parts`: 30,412 and 90.
4. The synthetic file: z −450, 800, 2050, 50 with `--zero 680.960`; `datum 680960 "DHHN2016"` only when the system is named. Until card B
   the lot is to confirm, and the corners are those of an unturned page.
5. § 5.3's file writes nothing, exits 2 and asks for the unit, the origin and the terrain layer, and not for ±0. With those three answered it still writes nothing and asks for ±0 alone. No existing output file is touched.
6. Each answer changes the result: another origin moves every corner by exactly that much, another zero every height; the same file in millimetres gives the same plan.
7. Refused with the catalogued code and a line number: binary DXF, a DWG, a cut-off file, a non-numeric coordinate, an unknown code page. An `ANSI_1252` file
   with a layer `Höhe` is read, and `--map terrain=Höhe` finds it.
8. Skipped or set aside with its own reason: a four-cornered face, paper space, a reversed extrusion, a face inside a block. A flag without effect is an error.
9. Changing the order of the file's entities changes the order of the `tri` lines and nothing else. Two runs give the same bytes.
10. A very long polyline on a skipped layer, thousands of layers and a 60,000-character text each return with a bounded report; a work-count test shows that the steps are
    charged before anything is stored.
11. `import --from openplan3d` gives the same bytes as before, and both embed-path totals are in the PR.

**Not in it:** the lot line, rotation, buildings, new syntax, a raised limit, a changed golden.

## 9. What this does not show

- **One real survey.** The real layer names here (`TERRAIN_TIN`, `SPOT_HEIGHT` and the others of § 5.1) come from one anonymised extract and are
  English. The German ones (`FLURSTUECK`, `GEBAEUDE`, `DGM`, `FESTPUNKT`, `BESCHRIFTUNG`) belong to the made-up file of § 4.2 and are no evidence of what
  surveyors write. [#1106](https://github.com/ChanMeng666/archlang/issues/1106) says that the full survey has its spot heights as block attributes and also holds parcel lines. That file was
  not seen, and which entity type the parcel lines are is not known.
- **No editing claim.** That exported DXF opens in CAD is separate evidence. Whether a receiver can go on working in CAD
  needs a record of someone doing it. This importer says nothing about either.
- **Demand.** One person asked. They have since [reported](https://github.com/ChanMeng666/archlang/issues/1106#issuecomment-7708633700) a plan of their own
  whose 646-triangle `terrain` comes partly from a surveyor's net, so they got it in without this importer.

## 10. Decisions

Taken here, each reversible by one sentence: two points instead of an angle; missing whole-file answers stop the run; outlines become
ordinary closed walls; four-cornered faces are not split; lines are not joined.

**For the owner, when wanted:** whether card A is scheduled. RM-D300 keeps BW16 at design only, and RM-D123 places it after the cards already
queued. Recommendation: leave it until a second survey or a second request arrives. Nothing waits for this answer.
