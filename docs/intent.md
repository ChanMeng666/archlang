# The intent contract

ArchLang can read a plan back as [facts](analysis.md) — rooms, areas, adjacencies,
access. The **intent contract** goes one step further: it lets you write down *what a
brief asked for* as data, then checks that data against those facts. A brief like
"a two-bedroom flat, one bathroom about 6 m², around 55 m² total" becomes an
`intent.json`; `archlang validate --intent` measures a plan against it and tells you, code by
code, which expectations the drawing meets and which it misses — **without ever rendering
an image**.

> **One judge, two places.** The same checker runs here and in the project's offline
> authorability eval. Lifting the eval's scoring core into the package (`src/intent.ts`)
> means the contract a brief is *measured* against during research is the identical
> contract you can check while *authoring*. There is no second, drifting definition of
> "does this plan satisfy the brief".

## What it is

An `Intent` is a brief's checkable expectations, as structured data. Every field is
**brief-grounded** — derived from the prompt's words, not from any one reference drawing's
labels or geometry. You give it room concepts, optional count/area/window/fixture bands, and
optional adjacency/reachability, and the checker lowers that to a flat list of
predicates, evaluates each against `describe()`'s facts, and returns typed, catalogued
violations.

Two entry points, a gate and a meter:

- **`archlang validate --intent intent.json`** is the **gate** — it fails (exit `2`) when any
  *gating* expectation is missed, the same way `--strict` gates on lint warnings.
- **`archlang score --brief intent.json`** is a **continuous meter** — it always succeeds
  (exit `0`) and reports a satisfaction fraction and per-dimension subscores, so you can
  watch a plan get closer to the brief across edits.

## The shape

An intent is a small JSON object. The machine-readable schema is served at
[`/intent.schema.json`](https://archlang.uk/intent.schema.json); a
representative, annotated example:

```json
{
  "rooms": 4,
  "roomsInclude": [
    {
      "concept": "bathroom",
      "count": { "min": 1 },
      "areaM2": { "min": 5.4, "max": 6.6, "source": "a bathroom of about 6 m²" }
    },
    {
      "concept": "bedroom",
      "count": { "min": 2 },
      "windows": { "min": 1, "facing": "S" }
    }
  ],
  "totalAreaM2": { "min": 49.5, "max": 60.5, "source": "around 55 m² total" },
  "adjacency": {
    "requiredEdges": { "kitchen": ["living-room"] },
    "source": "an open kitchen off the living room"
  },
  "reachable": true
}
```

| Field | Meaning |
|-------|---------|
| `rooms` | exact expected room count, over every storey — assert it **only when the brief enumerates the rooms** (see the count discipline below) |
| `roomsInclude[].concept` | a room concept to check on any storey, matched against produced rooms by label → `room_type` → `uses` |
| `roomsInclude[].count` | how many rooms of the concept across all storeys. The minimum defaults to 1, or to 0 for `{ "max": 0 }` |
| `roomsInclude[].areaM2` | a per-room floor-area band, with a `source` quote from the brief that licensed the number |
| `roomsInclude[].windows` | a required window count for the concept's rooms. A `glazed_sliding` door to the outside (including a terrace or a [court](analysis.md#taste--a-separate-score-that-never-gates) across a partition) and a `roof_window` over the room that is not `status demolish` each count towards `min`, as they do for `W_BEDROOM_NO_WINDOW`; they are not held against a `max` of 1 or more, and `{ "max": 0 }` asks for no window of any kind. The minimum defaults to 1, or to 0 when the maximum is 0. A window two rooms touch counts for both, but one between two rooms indoors lights neither and counts for none, as for `W_BEDROOM_NO_WINDOW`. Optional `facing` (`N`/`S`/`E`/`W`) restricts the count to windows whose host wall faces that **true compass** direction (`describe().windows[].facing`, and the same for a glazed door; a roof window faces none — the page direction read against the plan's [`north`](language-reference.md#plan-level-settings), so `facing: "S"` means compass south, not "toward the bottom of the page"). `facing` also accepts the five **names** a plan's [`site` block](language-reference.md#site-and-orientation) derives — `street`, `back`, `equator_side`, `sunrise_side`, `sunset_side` — each of which resolves to one of those letters through that plan's own site; see [Symbolic facings](#symbolic-facings-naming-a-direction-instead-of-a-letter) |
| `roomsInclude[].fixtures[]` | how many pieces of a furniture category the brief asks for in the concept's rooms, `{ category, min?, max? }` with at least one bound, summed over the rooms credited to the concept on every storey. A category stands for its family (`wc` counts a `toilet` too). A piece counts in the room it is declared `in`, else in the room whose floor holds its footprint's centre. How many fixtures a room holds is the brief's to say, so lint never reports it: "a bathroom with one WC" is `{ "category": "wc", "min": 1, "max": 1 }`. See [Fixture counts](#fixture-counts) |
| `totalAreaM2` | a floor-area band over every storey, with a `source` quote. See [Floor-area limits](#floor-area-limits) |
| `adjacency` | interior-door adjacency the brief licenses, `{ conceptA: [conceptB, …] }`, on any one storey — **advisory** |
| `grossInternalAreaM2` | a band on the plan's **gross internal area** — the floor inside the exterior walls' inner faces (`describe().totals.gross_internal_area_m2`), which is what a client's "about 70 m²" means; `totalAreaM2` runs to wall centrelines and reads several per cent larger. On a plan with `level` blocks it binds the building: the sum over every storey (`totals.gross_internal_area_all_levels_m2`). Same band rules and `source` |
| `roomDimensions[]` | sizes the brief **states**, each bound to one room on any storey by `room` (its id, or its exact label): `widthMm`/`depthMm` bands on its centreline extent along x/y, an exact `sizeMm` `{ w, h, tolerance? }` in either orientation, or a `clearSpanMm` band on the shorter clear span between wall faces. See [Brief-bound sizes](#brief-bound-sizes) |
| `reachable` | assert every room is reachable from a modeled entrance on **any storey** — **advisory**. A successful check counts all rooms in the building. On a multi-storey plan every storey must also have a way in (its own exterior door, or a stair/lift/escalator from a room you can reach), and every room on it must be reached from where a person arrives there (`unreachable on level 2: …`); a door over a lower storey's footprint is no way in when its storey has another arrival (`W_EXTERIOR_DOOR_ONTO_ROOF`) |

Every quantitative band carries a `source`: the brief phrase that justified the number.
When a band fails, the failure message cites it back, so a reader sees both the measured
value and the words that set the target.

A brief describes a building, so the intent reads every storey: two bedrooms upstairs count
toward `rooms` and `roomsInclude`, and their windows toward `windows`. `describe --json` reports
it differently: its top-level `rooms` and `totals` are the lowest storey, and `levels[]` holds
each storey's own ([multi-storey plans](analysis.md#levels--one-storeys-facts-at-a-time-v121)).

### Floor-area limits

A room that measures **exactly the maximum passes**. A room that merely *prints*
the maximum can still exceed it. For example, a 4040 × 9901 mm room prints 40 m²
and fails a maximum of 40 m². The detail shows why it failed with
`total 40.00004 m² outside [0, 40]`. A room of 4000 × 10000 mm passes the same check.

`roomsInclude[].areaM2` and `totalAreaM2` use the measured outline because
[the schedule](analysis.md) rounds each row to hundredths of a square metre.
That can hide a shortfall or an excess, and those rounding differences add up.
Five rooms measuring 40 m² together can print 40.01 m² and still pass a maximum of 40.
The checker rounds once to the nearest whole mm², with halves up, for each
room limit and **after summing** for a total. Both ends of a band are inclusive.
If a printed row hides the difference at a limit, the room check can quote a
measurement alongside the count.

A rectangle, a polygon and a room found from walls use the same rule.
The checker reads the vertices in `floor_polygon`, includes the circular segments
in `floor_arcs` and uses the radius for `floor_circle`. A summary read back from
JSON carries the same measurements. For reported overlaps, each measured union
counts once. Groups without an outline measurement contribute individual rooms
as in the schedule. If the geometry cannot reproduce a supplied room figure or
storey total, or the overlap calculation is unavailable, the checker falls back
to the printed total. `grossInternalAreaM2` uses the printed figure because the
summary has no unrounded gross measurement.

### Brief-bound sizes

A brief that says "about 70 m²", "the living room at least 4 m wide" or "a 3.2 × 3.6 m
bedroom" binds those numbers and leaves every other one free to flex. Write each as an
assertion, and an edit that breaks one fails the gate:

```json
{
  "grossInternalAreaM2": { "min": 67, "source": "about 70 m²" },
  "roomDimensions": [
    { "room": "living", "widthMm": { "min": 4000, "source": "the living room at least 4 m wide" } },
    { "room": "Bedroom 1", "sizeMm": { "w": 3200, "h": 3600, "tolerance": 50, "source": "a 3.2 × 3.6 m bedroom" } }
  ]
}
```

`validate --intent --json` reports each one under `intent.measures`: the value measured, the
signed residual (mm or m²; `0` inside a band) and the verdict. The MCP `validate` tool returns the same
rows as `intent.measures`, and what each one reads as `intent.scope.bases[].reads` under the same `path`. By default, `widthMm`, `depthMm` and
`sizeMm` read wall centrelines. They can also read an axis-aligned rectangle written as a
four-corner polygon. A circle has no such dimensions. The selector must name exactly one
room across all storeys, including matches by both id and label. On a multi-storey plan the
message names the storey. A plan with no closed exterior wall ring has no gross internal
area (`totals.gross_internal_area_omitted` says why). An unavailable measure fails with
`E_INTENT_UNMEASURED`.

If the plan fails to resolve, any `rooms: N` request, including `rooms: 0`, gives
`E_INTENT_UNMEASURED`. The checker lists `/rooms` in `scope.unmeasured` and sets
`subscores.rooms` to 0. Only a measured count can give `E_INTENT_ROOM_COUNT`.
The same rule leaves the requested room counts by concept, area bands, windows and
fixtures unmeasured, even for a minimum of zero. Their paths appear in
`scope.unmeasured` and they earn no credit.
Requested adjacency and reachability checks also appear there. They stay advisory and
earn no credit on an unresolved plan, so `subscores.adjacency` is 0. It is `null` only
when the brief requests neither check.

An unresolved `totalAreaM2` also earns no credit, even with only a maximum. Its path
appears in `scope.unmeasured`, and `net_total` has verdict `unmeasured` with no number.
A measured total outside the band gives `E_INTENT_TOTAL_AREA`.

Centreline widths, depths and sizes are compared before display rounding. The
checker removes floating-point noise from expressions and translated endpoints.
For example, a width of `26787.74 - 24510.26` mm meets an exact 2277.48 mm band. The size tolerance
defaults to zero and includes both endpoints on each axis. A width of 2999.999 mm
misses a minimum of 3000 mm by 0.001 mm and meets a target of 3000 mm with a
tolerance of 0.001 mm. The reading and residual keep extra digits when displaying
hundredths would hide a miss or reverse the verdict.

#### Shorter clear span

Write a clear-span requirement in the brief before drawing. Each band is independent, so
one room can have both a centreline width and a clear span to meet.

```json
{
  "roomDimensions": [{
    "room": "lounge",
    "widthMm": { "min": 3600, "source": "3.6 m wide on centrelines" },
    "clearSpanMm": { "min": 3600, "source": "at least 3.6 m clear across the shorter side" }
  }]
}
```

For a 3,600 × 4,200 mm room with a 100 mm partition on the left and 200 mm exterior walls
elsewhere, the width passes. The clear spans are 3,450 and 4,000 mm. The shorter one
fails by **150 mm**. The `clearSpanMm` row has `measured: [3450]`, `residual: [-150]` and
`pass: false`. Each path has its own `scope.bases[].reads`. Use `min`, `max` or both, in
millimetres even for plans written in feet and inches.

The checker uses the [language reference](language-reference.md)'s `keep min clear` scan.
It takes the widest free interval between spanning wall bodies along each axis and reads
the smaller of the two. Removing or lowering a drawing's keep leaves the brief intact.
A directional requirement cannot be checked this way. The JSON reader rejects a direction
or axis on the band. Leave such a requirement explicitly unchecked in the original brief.

Only walls are read: a column in the room does not shorten the span, as with `keep`. A room drawn
to the faces of its walls has no wall inside its outline, so its span is refused; draw the room to the
walls' centrelines. This is deliberate. Such an outline does not say where the walls stand: the same rectangle
can belong to a room drawn to its finished faces, or to one whose wall was forgotten or misplaced. Taking the
room's own size as the clear span would pass both. Under `--stage`, a clear span is due at `walls`.

A clear span requires a rectangular `size` room. Like `keep`, it refuses even a four-corner
polygon. The brief also refuses a missing wall, an open side or any segment the scan
skips (`skipped_walls`), even if a keep reports a number. These are
`E_INTENT_UNMEASURED` with no reading or residual. The row gives the selector or shape
`reason` or the wall scan's `clearSpanIssue`. Use `validateIntent` with source for this
check. A summary alone gives `checkPredicates` no resolved walls. For `windows` it then counts
`describe().windows` only, each in the room its `room` names: no glazed door, no roof window, and
a window between two rooms for the first of them. The evaluation harness scores that way.

The MCP resource `archlang://intent-schema` uses the generated intent schema. An already
published MCP package carries its own copy, which changes only with its next version.

### Fixture counts

A brief that says "one bathroom with a WC, a basin and a shower" fixes the bathroom's pieces as
well as the room. A count is the brief's: a public toilet holds several pans, so lint never judges
how many a room should have. Write it on the concept:

```json
{
  "concept": "bathroom",
  "count": { "min": 1, "max": 1 },
  "fixtures": [
    { "category": "wc", "min": 1, "max": 1 },
    { "category": "basin", "min": 1 },
    { "category": "shower", "min": 1 }
  ]
}
```

Each entry is one gating assertion: a bathroom drawn with two WCs fails it as
`E_INTENT_FIXTURE_COUNT`, with the count in the message. An intent with no `fixtures` checks
what it always did.

### Symbolic facings: naming a direction instead of a letter

Briefs rarely say "a west-facing window". They say "the living room should get the
afternoon light", or "bedrooms at the back, away from the road". When the plan declares a
[`site` block](language-reference.md#site-and-orientation), `windows.facing` can assert
those directions **by name**:

```json
{ "concept": "living-room", "windows": { "min": 1, "facing": "sunset_side" } }
```

`street`, `back`, `equator_side`, `sunrise_side` and `sunset_side` each resolve to a
compass letter through the plan's own site, and then the check runs exactly as it does for
a letter. It is the same assertion, written the way the brief was: `"facing":
"equator_side"` against a plan with `site { street north }` *is* `"facing": "S"`. Nothing
about the tier changes — `windows` gates either way.

Two things worth stating plainly:

- **A symbolic facing against a plan with no `site` is a refusal, not a failure.** It
  reports [`E_INTENT_NO_SITE`](error-codes.md#e_intent_no_site) and gates. The question
  "does this window face the equator?" has no answer for a plan that never said where it
  is, and answering "no" would be a wrong answer rather than an unanswerable one.
- **`equator_side` / `sunrise_side` / `sunset_side` assert an *aspect*, not daylight.**
  They are a drafting heuristic — see the note in the
  [language reference](language-reference.md#site-and-orientation). If the brief says "a
  sunny living room", `equator_side` is a *translation* of that sentence into something
  checkable, and translating it is your judgement to state, not a measurement the compiler
  made. ArchLang has no sun model, latitude or date and will not acquire one.

## Two normative disciplines

The whole point of a brief-grounded contract is that it does not invent expectations the
brief never stated. Two rules — carried verbatim in the schema's field descriptions —
keep it honest.

**Area band conventions.** Turn a brief's words about size into a band the same way
everywhere:

- "about / around / ~N m²", or a bare "N m²" → set both bounds to **±10% of N**.
- "at least N m²" → set `min` only (an open top).
- Qualitative size words (compact, generous, large, spacious) → **assert nothing** — omit
  the band rather than invent bounds.

**Count discipline.** Assert the top-level `rooms` count **only when the brief enumerates
the rooms**. Do not derive a count from under-determined wording ("a few rooms", "some
bedrooms"). The circulation allowance under policy B below is at most one extra room per storey.

These are the two requirements Gate G1 cleared for the intent channel before it shipped:
an NL→intent generator that follows them produces per-assertion judgments faithful to the
brief. If you author intents by hand, following them keeps your checks measuring the brief
and not a particular drawing.

## Concept matching

`roomsInclude` names **concepts**, not literal labels, so "bathroom" matches a room
labelled "Bath", "WC", or "Ensuite" without you enumerating synonyms. A small vocabulary
maps common concept keys (`bathroom`, `bedroom`, `living-room`, `hall`, …) to the labels,
`room_type`s, and `uses` tags that satisfy them. An **unknown** concept falls back to a
literal match — the plan's room `id` → `label` → `uses` → `room_type` — so a niche concept
still works, it just matches by name.

`dining-room` and `dining` are one concept, so a room labelled just "Dining" meets either, and so
does a room that is a kitchen and a dining room in one.

Label words are a convenience. A concept's English words are compared whole-word and exactly
(an accent counts). **`uses` is the language-neutral channel**: a room's `uses`, and
the `room_type` they imply, satisfy a concept whatever the label says, in any language. A room
with no authored `uses` takes them from its label through the use classifier, which reads
English and a small, closed set of Spanish and Portuguese room words and compares
without accents ("Baño" and "Bano" are one word; see [`uses`](language-reference.md)). So a
room labelled "Dormitorio" reads as `uses bedroom` and satisfies `bedroom`.

Six concepts carry neither a room kind nor a `room_type` and match by label alone:
`consulting-room`, `meeting-room`, `private-office`, `reception`, `suite` and `unit`. These and
`master-bedroom` also read a small, closed set of Spanish and Portuguese names, with or without
accents: a room labelled "Recepción" satisfies `reception`. The name has to come first in the
label, or first after a `/`, `+` or `&`, so "Quarto de banho principal" is a bathroom and not the
main bedroom. A word that can mean another room is not read: "Suíte" alone satisfies nothing, and
neither does "Oficina", a workshop in Portuguese. "Suite" without the accent is the English word
and still satisfies the commercial `suite`. A "de" straight after the name of an office, a
reception or the main bedroom can lead to another room ("Recepción de mercancías" is a goods entrance), so the
label is then not read. That also leaves out "Despacho de dirección", "Escritório de advocacia"
and "Recepção de clientes": label such a room with the name alone. A room labelled in any other language never
satisfies one of the six; name such a requirement with a concept that has a room kind, or label
the room in English. With labels in another language, write `uses` on every room.

The vocabulary has a version, `SYNONYMS_VERSION` in the library, now 2. A plan can score
differently under another version because the words changed and not the plan, so never compare
scores or evaluation rates taken under two versions.

Matching is a **one-room-one-concept assignment**: a room is credited to at most one
concept, and an entry's area, window and fixture checks count over exactly the rooms it was
credited with. A single "WC" room still cannot clear both a `bathroom` and a separate `wc`
expectation. The assignment looks for the rooms that suit the brief best, in this order:

1. as many of the rooms each `count` asks for as the plan can give;
2. as many of the brief's checks met as possible;
3. for the checks it cannot meet, the smallest shortfall or excess;
4. the area bands met on the net area too, where there is a choice.

So of two bedrooms, the larger goes to the entry that asks for the area and the one with the
window to the entry that asks for a window, whichever the brief or the plan names first. Entries
that ask for exactly the same are interchangeable: the first of them in the brief gets the first
rooms.

A room that some entry names is always credited to one of the entries that name it, so an extra
bedroom counts against a bedroom entry's `max`. The one exception is a hall that the room count
excuses as a surplus (policy B, next paragraph). A hall that matches an entry with
`count: { "max": 0 }` cannot be left out as surplus. It can still be credited to a different
entry, just as a bathroom credited to `bathroom` does not count a second time against `wc`.

The search reads rooms and entries in an order of its own, so the order of `roomsInclude` and of
the rooms in the source does not choose the result. It is bounded: if a brief passes, the credited
rooms prove it, but where rooms have to answer an entry together it can miss a combination that
would pass, or one that would also meet the area bands on the net area. On a very large plan it can
stop early and keep the best assignment found by then. Only in those cases can a different order
still change the result.

When the brief fails, another assignment may meet more checks. For example, two rooms labelled
"WC" can both go to a `bathroom` entry asking for two rooms, leaving two separate `wc` entries
unmet. The `label` detail says `found 0` for each `wc` entry because neither of the two WCs on
the plan was assigned to it. Giving one room to each `wc` entry would meet two checks instead
of one, but the `bathroom` count would then fall short. Both assignments credit two rooms
toward the requested counts. The second ranks higher under the rules above because it meets
more checks, but the bounded search misses it. On a failing brief, the checker can report
fewer satisfied checks than 1.82.0, as it does here when the two `wc` entries come first.

Under **policy B**, an exact room count passes. The plan may have up to one extra room per
storey if it has that many circulation rooms beyond those named in the brief. A hall, landing
or corridor counts as circulation. So does a room with `uses kitchen hall`, since the
`hall` tag alone qualifies. The checker adds up the minimum counts for circulation concepts
in `roomsInclude` before matching rooms. Asking for a `landing` counts toward that minimum.
Asking for a `kitchen` does not, even if the kitchen also serves as a hall.

The checker reads independent measures and the room count before matching.
If matching runs out of steps, the checks that need an assignment are
unmeasured. Independent checks keep their own results.

## Gating vs. advisory

Not every expectation gates. The split mirrors what the deterministic tools can and cannot
resolve on their own.

**Gating** (a real deliverable miss — these fail `validate --intent`, exit `2`):

| Code | Fires when |
|------|-----------|
| `E_INTENT_INFEASIBLE` | the area requirements contradict one another under the applicable floor accounting (see [An impossible brief](#an-impossible-brief)). Listed **first** |
| `E_INTENT_ROOM_COUNT` | the room count is off (subject to policy B) |
| `E_INTENT_ROOM_MISSING` | too few or too many rooms match a required concept |
| `E_INTENT_ROOM_AREA` | a concept's rooms fall outside their area band |
| `E_INTENT_TOTAL_AREA` | total floor area is outside its band |
| `E_INTENT_GROSS_AREA` | the gross internal area is outside its band |
| `E_INTENT_ROOM_DIMENSION` | a bound room's width, depth, clear span or exact size misses what the brief states (the residual is in the message) |
| `E_INTENT_UNMEASURED` | a gating check has no measurement because the plan did not resolve, the check ran out of steps, or a requested measure is unavailable (a missing or ambiguous room, an unsupported shape, incomplete walls or no gross internal area). Adjacency and reachability stay advisory (see below) |
| `E_INTENT_FIXTURE_COUNT` | a concept's rooms hold more or fewer pieces of a category than its `fixtures` entry allows |
| `E_INTENT_NO_WINDOW` | a room has fewer windows than the brief wants (optionally facing a direction), or more than its `max` |
| `E_INTENT_NO_SITE` | a `facing` names a [site-derived direction](#symbolic-facings-naming-a-direction-instead-of-a-letter) but the plan declares no `site` block. A **refusal**, not a miss: the assertion could not be evaluated at all, and reporting it as an absent window would answer a question that was never askable. Declare `site`, or assert a compass letter |

**Advisory** (`gate: false` — listed and scored as subscores, but they **never** drive the
exit code):

| Code | Fires when |
|------|-----------|
| `E_INTENT_UNMEASURED` | adjacency or reachability could not be checked, for example because the plan did not resolve. These two checks do not affect `ok` |
| `E_INTENT_NOT_ADJACENT` | a required interior-door adjacency is absent |
| `E_INTENT_NO_DOOR` | `reachable` was asserted but the plan has no modeled entrance |
| `E_INTENT_UNREACHABLE` | `reachable` was asserted but some room, or a whole storey, is cut off |

Adjacency and reachability are advisory on purpose. One-shot topology — which rooms open
onto which — is exactly what v1.13's loop tools (`archlang fix`, `archlang suggest`,
`archlang validate --graph`) exist to repair after the fact, not something a single generation
pass is expected to nail. Whether iterating with those tools beats simply resampling the
same generator under an equal token budget is **unmeasured**. The owner ratified one live run
of that experiment on 2026-11-15, and it ran that day; its analysis was pre-registered before the
run in `eval/live-runs/2026-11-t3-preregistration.md`, and its record is published in
`eval/live-runs/2026-11-t3-result.md`. Nothing here claims the answer either way: the published record is the only
statement of the result, and any other claim needs an owner decision. The run does not change
this channel: these checks report and score the miss, but they never fail the gate
(`gate: false`, permanently).

### An impossible brief

Each `roomsInclude[i].areaM2.min` asks for `count.min` rooms of at least that area.
The minimum count defaults to 1, or to 0 when `count.max` is 0. For non-overlapping
rooms, `validateIntent` adds the required areas, counting each room for one entry.
For example, one 4 m² room labelled "Bedroom Kitchen" matches both names. If the brief
asks for a bedroom and a kitchen of at least 4 m² each, the two entries need 8 m²
between them. When the sum exceeds `totalAreaM2.max` by more than the rounding
allowance below, `E_INTENT_INFEASIBLE` leads the violations with the sum written out.

```text
E_INTENT_INFEASIBLE: intent /roomsInclude/0/areaM2 + /roomsInclude/0/count + /roomsInclude/1/areaM2 + /roomsInclude/2/areaM2 + /totalAreaM2: no plan with non-overlapping rooms (counting each room for one entry) can meet these numbers together: 3 "bedroom" × at least 12 m² = 36 m² + 1 "living-room" × at least 10 m² = 10 m² + 1 "bathroom" × at least 3.5 m² = 3.5 m² = 49.5 m² of rooms, above the total floor area of at most 40 m² (/totalAreaM2)
```

A reported overlap changes that calculation. Two 12 m² rooms sharing 6 m² cover
18 m² together and can meet a cap of 18 m². The overlap warning remains. Since the
shared area may be unknown, the checker uses only the largest single required room
minimum against the cap in this case. A union that actually exceeds the cap still
fails the total-area check.

The feedback asks which of the named numbers can change. It carries no automatic fix. The band misses it causes are still
listed after it, and `satisfied`, `total`, the subscores and `score --brief` are what the
assertions alone give, so the meter does not move. A floor above a ceiling on the same rooms is
reported the same way. Every number in the message is printed exactly as written, and the products
and the sum are exact (`3 × 12.006` is `36.018`). It is a `brief`-stage finding: `validate --stage
brief` shows it even before rooms are drawn. In `--json` it carries `conflicts`,
the intent paths it names.

The proof is conservative. For related concepts such as bathroom and WC, it uses only
the largest demand in the group. For a concept named by two entries it drops both count
multipliers. A sum must exceed the ceiling by more than 0.005 m² per room
it counts plus 0.005 m², the bound of the 0.01 m² display rounding that a plan's total can fall
back to. "Three bedrooms of
at least 12 m², a living room and a bathroom, all inside 40 m²" with no stated floor for the
living room or the bathroom is **not** reported: 36 m² leaves 4 m² that the contract does not
forbid. The derivation is the eval's (`eval/fidelity.ts` re-exports it from
`src/intent-feasibility.ts`), and nothing is solved: no layout is searched for.

## From the CLI

Author the intent JSON, then check a plan against it.

**Gate — `archlang validate --intent` (exit `2` on a gating miss).** Against
`examples/studio.arch` (four rooms, 42 m²) with an intent that over-asks — five rooms, a
~10 m² bathroom, a garage, ~80 m² total:

```jsonc
// archlang validate examples/studio.arch --intent wrong.json --json   → exit 2
{
  "ok": false,
  "intent": {
    "ok": false,
    "satisfied": 1,
    "total": 5,
    "subscores": { "rooms": 0.5, "labels": 0.5, "area": 0, "adjacency": null },
    "violations": [
      { "code": "E_INTENT_ROOM_COUNT", "message": "intent /rooms: expected 5, got 4", "gate": true },
      { "code": "E_INTENT_ROOM_AREA",  "message": "intent /roomsInclude/0/areaM2: only 0 room(s) matching \"bathroom\" within [9, 11] m² (needed 1) (about 10 m² bathroom)", "gate": true },
      { "code": "E_INTENT_ROOM_MISSING", "message": "intent /roomsInclude/1: no room matching concept \"garage\" (needed 1, found 0)", "gate": true },
      { "code": "E_INTENT_TOTAL_AREA", "message": "intent /totalAreaM2: total 42 m² outside [72, 88] (around 80 m²)", "gate": true }
    ]
  }
}
```

Each violation names the path into the intent (`/roomsInclude/0/areaM2`), the measured
fact, and — for a band — the `source` phrase that set the target. `subscores` grades the
four dimensions. For a dimension with no assertions, `rooms` and `labels` default to `1`,
while `area` and `adjacency` default to `null`. These defaults add nothing to the assertion count.

**`--feedback` — deterministic correction prompts.** Add `--feedback` to append one
actionable prompt per violation (advisory data in the sense of
[ADR 0005](adr/0005-no-invisible-architect.md) — never auto-applied):

```jsonc
"feedback": [
  "Room count is off (expected 5, got 4). Add or remove rooms to hit the target; one extra circulation room (a hall/corridor) is allowed (policy B).",
  "Resize the \"bathroom\" room(s) so their floor area falls in the target band (…).",
  "Add a room for \"garage\" — a `room` whose label, `uses`, or type matches the concept (…).",
  "Adjust room sizes so the total floor area lands in the target band (…)."
]
```

**`scope` — what was checked, apart from the score.** The intent block ends with `scope`
(and so does `score --brief --json`): `checked` is the denominator (`total`), `holds` is true
only when something was checked, the plan compiles, every checked assertion holds (advisory
ones included) and every room-area and total-area band also holds read net (as many assigned rooms as it needs, and the net total, read `within`).
`unmet` lists each miss by path with its `gate`. Only paths with `E_INTENT_UNMEASURED`
appear in `unmeasured`. A symbolic facing without a street direction gives
`E_INTENT_NO_SITE` and appears only in `unmet`. `coverage` is always `"unknown"`: the check sees only the assertions written from a
brief, never the brief, so a requirement no assertion states is not checked. An empty intent
still scores `1` and exits `0`, but its `holds` is `false`. `bases` says what each area or size
band reads: a room's `areaM2` reads the floor to the wall centrelines (the exact figure
`area_m2` prints rounded), and beside it each room assigned to that entry with its net area
(inside the wall faces). A printed room net area at most 0.005 m² from a minimum,
including exactly 0.005 m², is `undetermined`. For example, 12.00 m² against a minimum
of 11.995 m² is too close to call. A maximum met on centrelines also holds net,
since walls can only reduce floor area. The printed net figure may exceed the
maximum by up to 0.005 m² through rounding. A room measuring 12 m² on both bases
is `within` a maximum of 12 m². If the outline exceeds the maximum, a printed
net figure whose rounding interval straddles the maximum is `undetermined`.
A printed 12 m² still suffices for a maximum of 12.005 m².
An unavailable reading is `unmeasured`. Neither
`undetermined` nor `unmeasured` counts toward `holds`. A clear miss is `outside`,
as in this example.

```jsonc
// a bedroom 12.67 m² on centrelines, 11.97 m² net, against "areaM2": { "min": 12 }
"scope": {
  "checked": 2, "satisfied": 2, "holds": false, "unmet": [], "unmeasured": [], "coverage": "unknown",
  "bases": [{
    "path": "/roomsInclude/0/areaM2",
    "reads": "the room's floor to its wall centrelines (the exact figure `area_m2` prints rounded), not net_area_m2",
    "net": [{ "room": "bed", "net_m2": 11.97, "verdict": "outside" }]
  }]
}
```

The verdict is the centreline one, as `areaM2` always measured, so nothing is `unmet`; but the
same number read net falls short, so `holds` is `false`: a brief that meant 12 m² net is not met.
A `totalAreaM2` band carries `net_total`, the plan's net floor and its verdict, the same way, but
that verdict is judged before any rounding. `net_m2` is the printed total, a sum of rooms each
rounded to 0.01 m², so close to a bound it can read on the other side of it: four rooms of
21.73576 m² print 86.96 and cover 86.94304 m², which is `outside` a minimum of 86.95.
If a known net total exceeds the maximum but its printed sum fits, `net_total.measured_m2`
gives the measured total beside `net_m2`. Floor that
rooms share counts once in it, even where they overlap by too little for `W_ROOM_OVERLAP`. Where
measuring the shared floor would pass the plan's work limits, the total is known only as a range,
and a bound inside that range is `undetermined`. Where `describe()` gives no net total (a room, or
overlapping rooms together, too costly to measure net) it is `unmeasured`. With either verdict
`holds` is `false`.
For gross internal area and room dimensions, `reads` identifies the requested measure. Only `clearSpanMm` checks the shorter clear span.
`scope` is left out under `--stage`, and the human-readable output does not show it.

**Advisory misses don't gate.** An intent whose gating expectations all pass but whose
adjacency is unmet still exits `0` — the miss is reported and drags the `adjacency`
subscore to zero, but `ok` stays true:

```jsonc
// requiredEdges { bathroom: [bedroom] } — studio's bath opens off the hall, not the bedroom
{
  "ok": true,
  "intent": {
    "ok": true,
    "satisfied": 3,
    "total": 4,
    "subscores": { "rooms": 1, "labels": 1, "area": null, "adjacency": 0 },
    "violations": [
      { "code": "E_INTENT_NOT_ADJACENT", "message": "intent /adjacency: \"bathroom\" not connected to \"bedroom\" (bathroom off the bedroom)", "gate": false }
    ]
  }
}
```

**Meter — `archlang score --brief` (always exit `0`).** Where `validate --intent` is the gate,
`score` is the continuous reading — a satisfaction fraction and the same subscores, so you
can watch a plan approach the brief as you edit. It reports; it never fails:

```jsonc
// archlang score examples/studio.arch --brief wrong.json --json   → exit 0
{
  "ok": false,
  "satisfied": 1,
  "total": 5,
  "score": 0.2,
  "subscores": { "rooms": 0.5, "labels": 0.5, "area": 0, "adjacency": null }
}
```

`validate --intent` composes with the rest of the ship gate — it layers onto
`--strict` and `--graph`, each contributing its own block and its own exit condition.

## The library API

Everything the CLI does is exported from the package for programmatic use:

- **`validateIntent(source, intent)`** → `IntentCheckResult` — compile the intent to
  predicates, check them against `describe(source)`, and return `{ ok, satisfied, total,
  subscores, violations, assertions, diagnostics }`.
- **`intentFromJson(value)`** → `{ intent, errors }` — a zero-dependency, no-throw walker
  that validates an untrusted intent shape and returns pathed error strings (e.g.
  `/roomsInclude/0/concept: expected a string`).
- **`feedbackForResult(result)`** → `string[]` — the deterministic per-violation correction
  prompts `--feedback` prints.
- **`INTENT_JSON_SCHEMA`** — the description-rich JSON Schema (2020-12) the generator is
  prompted with; the single source of `schemas/intent.schema.json` (drift-tested).

```ts
import { validateIntent, intentFromJson } from "@chanmeng666/archlang";

const { intent, errors } = intentFromJson(JSON.parse(raw));
if (intent) {
  const res = validateIntent(source, intent);
  // res.ok, res.subscores, res.violations[{ code, message, gate }]
}
```

Like `describe` and `lint`, `validateIntent` is pure, synchronous, and deterministic — it
renders nothing, so a text-only agent can hold a plan to a brief with no image in the loop.
