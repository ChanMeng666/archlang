# Plan JSON round trips and validation

Reviewed `src/plan-json` at `c46b0d14a83b48662c330ecaf4a7b727dd92441f` with Node 24.22.3.
**559 of 3,301 distinct generated inputs** had at least one discrepancy. Of those,
239 started as valid drawings and 320 were deliberate schema violations.
The 15 findings below group related symptoms and include separate focused probes.
The most consequential failures changed a fixture's orientation, a sheet's scale
or a door's host while all three CLI invocations exited successfully.

## Reproduce

From the repository root, run

```sh
npm ci --no-audit --no-fund
npm run build
timeout 180s node --max-old-space-size=512 report/sweep.mjs
node report/repro.mjs --cli
```

Each command below with `--input` prints the complete input and selected actual
outputs. Add `--cli` to compare the direct SVG, JSON export and JSON import for
the drawing cases. Exit codes are in that order. For a numbered generated case,
use e.g. `node report/sweep.mjs 2982`. The scripts report differences as data.
A successful script exit means the run finished.

**Contracts used throughout**

- **Drawing.** `src/plan-json.ts:20–24` requires “byte-identical SVG” for grouped,
  non-scripting plans. `.claude/rules/plan-json.md:21–28` adds “What the format
  has no field for is reported, never silently lost”. See also
  `docs/language-reference.md:694–720,4930–4937` for placements and `dropped`.
- **Input.** `.claude/rules/plan-json.md:35–39` requires “Every field's type and
  word shape is checked”. For malformed fields `docs/recognition-to-plan-json.md:111–123`
  says “Everything else that is wrong is an error with its JSON path, and no plan
  comes out”. `test/plan-json-malformed.test.ts:27–30` allows later semantic
  errors and requires “NO `E_PARSE`”. The checks below distinguish the schema,
  the JSON reader, the parser and the compiler.
- Paths such as `emit.ts` below are relative to `src/plan-json/`. Line numbers
  refer to the revision above. Where the issue spans modules, both are listed.

**Duplicate review.** Used `npm run -s lookup` and `git grep` over `docs/backlog.md`
and the six `docs/plans/*/cards.md` files. Related records excluded from the count
include G.10, U.7, CO.1, CO.2, PS0.18, PS0.20, PS0.21, PS3.9, PS3.12, PS3.13,
PS4.10, PS4.11, J16, RM0.7c, RM3.1, RM9.12, RM9.539, RM9.548, RM9.549,
RM9.563, RM9.595 and RM9.611.

## What ran

`report/sweep.mjs` uses seed `306413`. It rejects duplicate inputs. The 1,920
source plans and 1,381 JSON documents are counted once each, including plans
with two floors. Replays and the focused probes are excluded. A repeat with the
same seed took 39.6 s and peaked at 472,728 KiB RSS (Node `process.resourceUsage`).
There was no timeout or memory exhaustion in these runs.

| Input family | Inputs | With a difference | Observation |
| --- | ---: | ---: | --- |
| Grouped rooms, doors or openings, windows, fixtures | 512 | 0 | Chinese names, Chinese and empty labels, north, paper, grid, dimensions |
| One component placed twice | 432 | 0 | All pairs of four turns × three mirror choices, three times each |
| Two storeys | 144 | 0 | Reversed declarations, repeated room ids, elevator, per-level drops and connections |
| Fractional scale operands | 96 | 79 | Schema, SVG and sheet facts, first input 1093 |
| Compound component or instance name | 96 | 96 | Rejected on read, first input 1090 |
| Model limits and semicircles | 192 | 0 | ±33,554,432 mm edges, 100,000 mm height, both arc directions |
| Declared losses | 128 | 0 | `accTitle`, `accDescr`, `schedule rooms`, `legend`, `label at` |
| Single invalid field, 16 paths × 80 | 1,280 | 320 | `closed`, `centered`, `scale`, `rotate`, first input 1601–1604 |
| Sliding door and diagnostic boundaries | 101 | 0 | `open` at 0, 1, −0.001 and 1.001, plus 124, 125, 126, 1,000 and 10,000 empty room rows |
| Bottom anchor, four turns | 128 | 32 | Every explicit zero, first input 2982 |
| Wall mirror, grids 50, 100 and 200 | 96 | 32 | Every grid 200, first input 3112 |
| Two placements with different arguments | 96 | 0 | Resolved variant, transform and `component arguments` loss |
| **Total** | **3,301** | **559** | **2,742 matched their checks** |

The drawing comparison uses direct `compile` against compilation after
`planToJson`, JSON serialization, parsing and `planFromJson`. It also compares
`describe` fields except `ok`, `diagnostics` and `freedom`, and `lint` without
`span`, `fixes` and `relatedSpans`. For declared losses it uses separately written
controls with the listed clauses removed. Independent checks use transformed
rectangle corners, centre points, areas, the half-disc formula, expected graph
edges and elevator footprints. For malformed JSON, Ajv 2020 reads the checked-in
`schemas/plan.schema.json`. Both readers are checked against the field changed
in a hand-written document. A bad `north.deg` may point to `/north`.

## Round trips

### 1. An explicit zero turn becomes a half turn · Wrong result

`node report/repro.mjs --input turn twice`

```arch
plan "p" {
  walls from rooms exterior 200 partition 100
  room id=r at (0,0) size 4000x3000
  furniture id=f wc in r anchor bottom rotate 0
}
```

**Observed.** No loss or import error. The emitted line ends in `anchor bottom size 400x700`.
The turn changes from 0 to 180, `W_FIXTURE_BACK_TO_ROOM` goes from one to zero,
and the SVG changes. With a second placement at `rotate 90 mirror x`, the turns
change from `[0,90]` to `[180,270]` and both lint findings disappear. Both CLI
runs give `[0,0,0]`.

**Expected.** Keep the turns and warnings. `docs/language-reference.md:2797–2801`
says “an explicit `rotate` always wins”.

**Cause and fix.** `src/elements/furniture.ts:561,592,597` distinguishes an
omitted turn during placement, then elides zero in the resolved result.
`to-json.ts:393` also tests truthiness. For an anchor with a written turn,
use the nonempty `_rotateSpan` (`src/elements/furniture.ts:271,345–347`)
to export `rotate: 0` when appropriate. `emit.ts:376` already prints numeric
zero. Test all four turns, omitted rotation and both placements, including lint.

### 2. A fractional drawing scale silently becomes automatic · Wrong result

`node report/repro.mjs --input scale badscale`

```arch
plan "p" {
  paper A4
  scale 1:50.5
  room id=r at (0,0) size 4000x3000
}
```

**Observed.** The exporter stores `"1:50.5"`. Ajv rejects it. Import succeeds,
omits the scale line and changes `[scale_denominator,scale_auto]` from
`[50.5,false]` to `[50,true]`. The SVG changes with `dropped=[]` and CLI
`[0,0,0]`. A hand-written `"1/50"` also disappears without a diagnostic.

**Expected.** Keep the authored 50.5 and reject malformed ratios at `/scale`.
`docs/language-reference.md:55,125–127` makes the authored scale operative on
paper and specifies auto-fit when omitted. `src/parser.ts:1493–1504` reads two
numbers and `src/sheet.ts:522–529` accepts decimal operands.

**Cause and fix.** `to-json.ts:498` carries the resolved scale. `schema.ts:129–133`
and `emit.ts:51` accept digits only. The header checks in `from-json.ts:203–219`
skip scale. Share the decimal ratio syntax, validate before emission and keep
the `scale_auto` exception. Test decimals on both sides, a genuine auto-fit,
a malformed string and a non-string.

### 3. A door gains a host and loses its warning · Wrong result

`node report/repro.mjs --input host`

```arch
plan "p" {
  wall id=w partition thickness 100 { (0,0) (4000,0) }
  door id=d at (2000,0) width 900 wall exterior
}
```

**Observed.** Export reports `W_DOOR_OFF_WALL` and no loss. The door row has no
`wall`. After import the access edge's `hostWallId` changes from absent to `"w"`,
the warning disappears and the SVG changes. CLI exits `[0,0,0]`.

**Expected.** Preserve the unsatisfied pin or report `opening host` for `d`.
`docs/language-reference.md:2211–2213` says “`wall <ref>` pins the door to a wall
by `id` or `kind`”. Lines 4930–4937 and 4963 describe the loss report.
This case has a single standing partition and no demolition.

**Cause and fix.** `to-json.ts:328` exports only a resolved host category.
`emit.ts:316` consequently omits the pin. `to-json.ts:166–173` skips unhosted
openings in the loss check. For these rows, look up the emitted point without
a filter and report a change if it gains a host. Test a coincident wall, a
distant wall that still cannot host, and the same pin on a window.

### 4. A valid grid-snapped mirror fails to compile on return · Wrong result

`node report/repro.mjs --input snap`

```arch
plan "p" {
  grid 200
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  furniture id=m mirror against wall w offset 2000 side left
}
```

**Observed.** The original has `W_GRID_SNAPPED`. The only loss is
`{"clause":"snap warnings","count":1}`. Import emits `size 1000x0`.
Compilation now gives `E_FURN_SIZE` and CLI exits `[0,0,2]`.

**Expected.** A drawable mirror. `docs/language-reference.md:2706–2712`
specifically permits this case “with a warning and no error”. Line 4971
describes a warning loss.

**Cause and fix.** `to-json.ts:389–392` saves the snapped dimensions and
`emit.ts:343–348,373` writes them as an explicit size. Carry the defaulted-size
fact for this zero-side case and omit the size on re-emission. Exclude any
reproduced warning from the loss count. Test the three grids, both wall and
edge placement, and the existing refusal of an explicitly written zero.

### 5. Valid compound names fail to re-import · False positive

`node report/repro.mjs --input names component`

```arch
plan "p" {
  component c() { room id=r at (0,0) size 4000x3000 }
  place c() as top-left at (0,0)
}
```

**Observed.** Clean export, no loss, valid schema. Import returns `E_JSON_SCHEMA`
at `/instances/0/name` and `/rooms/0/instance`. CLI exits `[0,0,2]`.
Renaming the instance to `west` gives identical SVG. A component named
`right-of` fails at `/components/0/name` and `/instances/0/component`.

**Expected.** These are single identifiers under `src/lexer.ts:571–599`.
`docs/language-reference.md:636–639,694–705` describes undotted declarations
and the reconstruction of every carried placement.

**Cause and fix.** `from-json.ts:257,279,311,360` applies an ASCII identifier
regex and then loses the name during reference checking. Use `isLexWord` plus
the no-dot rule. Test each lexer-supported compound in both positions and
retain negative tests for `a-b` and `a.b`.

## Connectivity facts

Both cases use a vertical partition at `x=4000` and a 900 mm door centred at
`(4000,1500)`. The room rectangles cover `x=0…4000` and `x=4000…7000`, both
at `y=0…3000`. The probes one wall thickness either side are at `x=3900`
and `x=4100`, inside different rooms (`docs/analysis.md:91`). Changing only the
first id to `a` gives an interior edge, `{"a":["b"],"b":["a"]}` and a matching
`checkGraph` result. All three CLI round trips preserve SVG.

### 6. A room disappears from the serialized adjacency dictionary · Wrong result

`node report/repro.mjs --input dict control`

**Observed.** With room id `__proto__`, `edges` correctly says `interior` and
`checkGraph` accepts the connection. The serialized `input_graph` is only
`{"b":["__proto__"]}`. Export has no diagnostic.

**Expected.** `{"__proto__":["b"],"b":["__proto__"]}`. `input-graph.ts:7–11`
requires “every room id” and `schema.ts:815–818` defines the neighbour lists.

**Cause and fix.** `input-graph.ts:31–34` assigns keys to an ordinary object.
This id does not become an own enumerable property. Construct the dictionary
with `Object.fromEntries`. Test both keys and the two lists after actual JSON
serialization, including a room with no neighbours.

### 7. Naming a room “exterior” turns an internal door into an entrance · Wrong result

`node report/repro.mjs --input outside control`

**Observed.** No export error. The edge is
`{"from":"exterior","to":"b","via":"door","type":"front"}`,
`input_graph` is `{"exterior":[],"b":[]}` and `checkGraph` returns `ok:false`.

**Expected.** An interior edge with mutual adjacency and a matching intent.
`schema.ts:805–817` defines `front` as connecting to the exterior.
`check-graph.ts:52–58` specifies undirected comparison by room id.

**Cause and fix.** The shared analysis uses the string `"exterior"` as a
sentinel (`src/analyze/connectors.ts:21` and `src/analyze/access-graph.ts:183–189`).
`to-json.ts:127–133` copies the classification and `input-graph.ts:26`
discards the edge. Carry a distinct outside marker through analysis, converting
it to the wire spelling on output. A smaller interim fix is to diagnose this
id collision explicitly. Test the two-room fixture and a real outside entrance.

## Input validation and diagnostics

### 8. String “false” closes a wall or moves a bed · Wrong result

`node report/repro.mjs --input closed centered`

**Observed.** Ajv rejects each document. The reader and compiler return `[]`
diagnostics for both. `"closed":"false"` yields
`wall partition thickness 100 { (0,0) (4000,0) (4000,3000) close }`.
With coordinates `(200,200)` and a room, `"centered":"false"` yields
`furniture bed in r centered`.

**Expected.** `E_JSON_SCHEMA` at `/walls/0/closed` or `/furniture/0/centered`
with no source. Both properties have `type: "boolean"` in `schema.ts:375,525`.

**Cause and fix.** `from-json.ts:579–604,827–831` misses these type checks.
Coordinates suffice for placement there, while `emit.ts:154,360` uses truthiness.
Validate each optional boolean as for `mirror` at `from-json.ts:850`.
Test true, false, omission, null, 0 and both string spellings, including
a placement with coordinates.

### 9. A single supplied furniture dimension disappears · Wrong result

`node report/repro.mjs --input size height pair`

**Observed.** A bed at `(200,200)` with `width:1234` passes the schema. Import
prints `furniture bed at (200,200)` and compilation is clean. The scene spans
`x=200…1700`, a width of 1,500 mm. Adding `height:2000` gives `x=200…1434`.
A lone `height:1234` also disappears.

**Expected.** Honor the stated dimension or flag the missing partner before
emission. `schema.ts:517–518` calls width the “Plan-axis width in millimetres”.
`docs/language-reference.md:2647,2692–2704` allows a size pair or omission
of the whole size to use the catalogue.

**Cause and fix.** `from-json.ts:825–826` accepts the numbers independently.
`emit.ts:373` prints only a pair. Check presence in both directions and point
to the missing field, e.g. `/furniture/0/height`. Document the pairing in the
schema. Test both partial inputs, a complete pair and both omitted.

### 10. A window accepts and drops a sliding door's clauses · Wrong result

`node report/repro.mjs --input clauses`

**Observed.** A window with `door_kind:"sliding"`, `slide:"left"` and `open:1`
passes Ajv. Import prints only `window at (1000,0) width 800`. Reader and
compiler diagnostics are empty.

**Expected.** Refuse the incompatible clauses with their JSON paths, starting
at `/openings/0/door_kind`. `schema.ts:449–473` distinguishes the two kind
fields and says “Sliding family only” for `slide` and `open`. The window
grammar in `docs/language-reference.md:2565–2566` has no such clauses.

**Cause and fix.** `from-json.ts:756–785` checks individual values but misses
their applicability here. `emit.ts:307,317–326` prints these fields only for
doors. Check the opening family as for `window_kind` and `swing_building`.
Test each field alone and together, with a sliding door and hinged casement as
positive controls.

### 11. JSON enum and range errors reach the compiler · Wrong result in validation

`node report/repro.mjs --input angle lift fullturn`

**Observed.** Ajv rejects both inputs. The JSON reader produces source with
no diagnostics. `rotate 45` then gives `E_FURN_ROTATE` and `lift high 0` gives
`E_DOOR_LIFT` during compilation. The `rotate 360` probe also passes
compilation.

**Expected.** Reject at `/furniture/0/rotate` and `/openings/0/lift_high` before
emitting. `schema.ts:519` specifies `[0,90,180,270]` and `schema.ts:479–485`
specifies `exclusiveMinimum: 0` and `maximum: MAX_HEIGHT`. Both constraints
can be checked without resolving host geometry.

**Cause and fix.** `from-json.ts:846,791–795` only checks numeric type and the
presence of `lift: "high"` for the latter. Share the quarter-turn set and
use the existing positive height predicate. Test all four legal angles, 45,
360 and lift heights 0, 1, 100000 and 100001 at the JSON validation stage.
Keep the independent head-height check at resolution.

### 12. A valid word in category position yields a parser error · Wrong result

`node report/repro.mjs --input category fixture prefix`

**Observed.** A wall with `category:"id"` and no id passes the schema.
`planJsonToArch` returns `wall id thickness 100 { (0,0) (4000,0) }` without
diagnostics. `planFromJson` returns `E_PARSE` with
`Expected equals but found "thickness"`. A fixture with this category also
gives `E_PARSE`. The wall with an explicit `id:"x"` compiles as `wall id=x id …`.

**Expected.** Emit parseable source or give `E_JSON_SCHEMA` at
`/walls/0/category`. See the input contract and the two wall productions in
`docs/language-reference.md:1078–1079`.

**Cause and fix.** `from-json.ts:596,815` checks a lexical word. At the start
of the declaration, `emit.ts:40,141,336` leaves `id` where the parser expects
an assignment. Reject this category when no id prefix will be emitted. Test
walls and furniture with and without that prefix.

### 13. Applying both suggested renames introduces a new error · Wording

`node report/repro.mjs --input hint`

**Observed.** With `type:"window"` and `side:"left"`, the reader reports a
missing `kind` and suggests `type → kind` and `side → hinge`. Applying both
gives `E_JSON_SCHEMA` at `/openings/0/hinge`, “only a `casement` or `tilt_turn`
window has a `hinge`”. Renaming `type` and removing `side` compiles cleanly.

**Expected.** Suppress the invalid hinge suggestion or explain its prerequisite.
`unknown-keys.ts:37–38` says “Following a hint must leave a plan that compiles
and says what was written”.

**Cause and fix.** `unknown-keys.ts:121–130,141–145` falls back to a hinged
door while suggesting a fix for a missing discriminator. Resolve a recognized
`type` alias for `kind` before choosing the side hint. Test applying all
suggested edits for a plain window, a casement, a door and a cased opening.

## Other public exports in scope

### 14. An unknown room type returns a function · Wrong result

`node report/repro.mjs --input types`

**Observed.** For `"constructor"` and `"toString"`, `usesForRoomType` returns
a one-element array whose element has type `"function"`. The probe prints
the type for non-strings. `"unknown"` returns `[]` and `"Kitchen"` returns
`["kitchen"]`. This is a direct helper call.

**Expected.** Both unknown names should return `[]` under
`room-type-uses.ts:48`, “empty for `Room` / unknown”.

**Cause and fix.** `room-type-uses.ts:49–51` reads inherited members from the
lookup table. Require `Object.hasOwn` before indexing. Test those two names,
`Room` and `Kitchen`.

### 15. AST inspection drops written settings and spans · Wrong result

`node report/repro.mjs --input ast`

```sh
printf '%s\n' 'plan "p" { height 2700 clear 2400 schedule rooms room id=r at (0,0) size 4000x3000 }' | node dist/cli.js ast - --json
```

**Observed.** Parsing is clean. Of the five keys `height`, `heightSpan`, `clear`,
`clearSpan` and `schedule`, the parsed plan has all five. The serialized
`astToJson` result and CLI AST have none.

**Expected.** Preserve these fields in the inspection output. `src/plan-json.ts:25–27`
promises “a faithful, span-bearing projection” and `docs/cli-reference.md:524–529`
describes the parse-only command. `src/ast.ts:2011–2021,2060–2065` defines the
fields. The separate Plan JSON loss of `schedule rooms` is documented.

**Cause and fix.** `ast-json.ts:18–42` enumerates a subset of header fields.
Copy these optional fields when present. Compare their values and source spans
with the parsed node in both the API and CLI, also testing an empty header.
