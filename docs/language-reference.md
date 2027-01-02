# ArchLang Language Reference

ArchLang is a small declarative language that compiles to a professional SVG
floor plan. It is **explicit and parametric**: you give every element exact
coordinates and sizes in millimetres, so the same source always renders the
same drawing, and changing one number changes exactly one thing.

It is also a small, pure **scripting language** — values, control flow, functions,
arrays, and string interpolation — but it stays **expand-time and deterministic**:
every loop, conditional, and function call is evaluated while the drawing is built
(there is no runtime, no I/O, no clock), so the same source always produces
byte-identical output.

The output is professional CAD: layers, line weights, line types, wall poché
hatches by material, openings that void their wall, dimensions, a north arrow,
scale bar, and a title block — exportable to **SVG, DXF, PDF, or PNG**. Rooms can
be placed absolutely or **relative to one another** (`right-of` / `below` / …),
classified by what they're for (`uses bedroom`), and furnished with fixtures that
draw real plan symbols — placed by coordinate or snapped **`against`** a wall.
Plans can `import` components from other modules, select named **themes**, and be
formatted with `archlang fmt`.

Beyond rendering, ArchLang **reads back** what you wrote: `archlang describe` returns
the rooms, areas, adjacencies, a modelled **access graph** (what connects to what,
and how far each room is from the entrance), and **human-circulation** facts (how
far you walk to each room, the narrowest pinch on the way, and how circuitous the
route is); `archlang lint` flags habitability problems against advisory profiles. Both
are pure, text-only, and image-free — see [Analysis: describe & lint](analysis.md).

This reference tracks the current language; for the exact version and per-release
history see [`CHANGELOG.md`](../CHANGELOG.md).

- **Unit:** millimetres (integers recommended), within ±33,554,432 mm (see
  [Modelling range](#modelling-range)).
- **Coordinate system:** origin top-left, **+x** right, **+y** down (matches SVG).
- **Comments:** `#` to end of line.
- **Strings:** double-quoted; `\"`, `\\`, `\n` escapes supported, plus `{…}`
  interpolation (see [Strings & interpolation](#strings--interpolation)).

A program is a single `plan` block:

```
plan "My Home" {
  <statements…>
}
```

## Line breaks inside a statement

A statement may run over several lines. A line can break before any clause and before its value, except in these
places, where the word at the start of the next line would be read as a new statement:

| Statement | Stays on the line of the word before it |
|---|---|
| `room` | the pattern after `floor` (`floor tile`, `floor boards`); `clear <W>x<D>`; `faces <edge> <class>` |
| `wall` | `face left\|right` |
| `door` | a kind word among the clauses; `lift` and its value; `leaf`; `clear opening`; `on <stair>.landing <n>` |
| `window` | a kind word among the clauses; `reveal` and `frame` with their values |
| `furniture` | `allow <kind>` and `within` |
| `stair` | `rail` and its sides |
| `roof` | every clause after the `polygon`'s points or the `overhang`, but `wall <id>` |
| `roof_window` | `roof`; `status` |
| `outdoor` | `steps` and all its words |
| `zone` | `fill` |
| `datum` | `level` and its number (`datum level 0`) |
| Settings | `hidden` after `scale`, `north` or `title`; `clear` after `height` or `dims auto rooms`; `route` after `show` |

`floor_offset` or `mirror` at the start of a line with `=` or `(` after it is an assignment or a component call, never the
clause. Most other clause words are still the clause there: under `furniture sofa at (0,0) size 2000x900`, a line
`rotate (90)` turns the sofa, and `rotate = 2` is an error.
`archlang fmt` puts each statement's clauses back on one line.

## Line endings and source edits

An LF or CRLF ends a line. In a file with CR and no LF, CR ends a line instead.
This matters for `#` comments. Inserting an LF into a CR-only file can extend
a comment over the next statement.

`archlang finish`, the `while` rewrite in `archlang fix`, the `extract-let`
refactoring and `archlang reroll` use the line ending immediately before an
insertion. At the start of the file they use the first available line ending.
A file without line breaks gets LF. On a single-line plan such as `plan "P" { … }`,
`finish` keeps the original spaces before `}` and any tabs just after `{`.

`archlang fmt` keeps LF, CRLF or CR on files and standard input. Standard output,
`--json` and `--write` use the same formatted text. Once the file is formatted,
`archlang fmt plan.arch --json` reports `changed: false`. The MCP `fmt` tool uses
the same rule. `archlang repair plan.arch -o fixed.arch` and its `--json` preview
keep each original line ending, even in a file with mixed endings. The `repair()`
API and the MCP `repair` tool preserve them too.

When a file mixes LF and CRLF, a whole-file reprint preserves endings on a
best-effort basis. It matches identical lines first, then pairs the remaining
statements by leading word in order of appearance. A blank line stays with
the line above it. New lines inherit the preceding ending. Splitting or joining
statements can change which endings survive.

In JavaScript, `format(source)` and `formatChecked(source)` print with LF by
default. Use `formatChecked(source, { preserveLineEndings: true })` for the CLI
behaviour. If restoring CR would split a string, the returned `FormatResult`
has `lineEndingConflict: true`, `parsed: false` and `refusal: "readback"`.
Its `formatted` field holds the unchanged input.

## Plan-level settings

| Statement | Meaning | Default |
|-----------|---------|---------|
| `units mm` | Measurement unit (only `mm` is allowed). | `mm` |
| `grid <n>` | Snap module in mm. All *built* coordinates round to the nearest multiple, a coordinate halfway between two going away from zero (`25` and `-25` on `grid 50` are `50` and `-50`), so a written coordinate and its mirror image snap to mirror images. That holds for one coordinate, not for a whole shape: a room snaps its written corner and its size, each on its own, so a room that crosses `x = 0` or two rooms that meet on a half step on either side of it can part (on `grid 100`, `a at (-1050,0) size 2100x3000` ends at `1000` and `b at (1050,0)` starts at `1100`). Write such coordinates on the grid. The `round()` function is not the snap: `round(-2.5)` is `-2`, a half toward +∞. (A `dim`'s endpoints do not snap: a dimension measures, it is not built.) `0` disables. | `0` |
| `paper A4\|A3\|A2\|A1\|A0 [landscape\|portrait]` | The sheet the drawing is issued on. Declaring it makes `scale` **operative** — every annotation size becomes a fixed number of millimetres on that sheet (see [Paper and scale](#paper-and-scale-the-sheet)). Orientation defaults to `landscape`. | none |
| `scale 1:50 [hidden]` | Drawing scale. On its own, the title block reads `NOT TO SCALE`. **With `paper`, it is the operative scale** every size derives from; omit it and the sheet auto-fits one. `hidden` draws no scale bar: see [Hiding the sheet marks](#hiding-the-sheet-marks). | none |
| `north up\|down\|left\|right\|<deg> [hidden]` | North direction — where compass north points on the page. Draws the north arrow, and orients the **compass facing** [`describe()` reports for every window](analysis.md#describe--the-semantic-summary) (and therefore what an intent `windows.facing` assertion means): with `north right`, a window on the page's right edge faces `N`. A `<deg>` bearing (clockwise from the top of the page) snaps to the nearest cardinal for that facing — an exact 45° tie rounds clockwise — while the arrow is drawn at the exact bearing. `hidden` draws no arrow and keeps the bearing: see [Hiding the sheet marks](#hiding-the-sheet-marks). | `up` |
| `site { [street north\|south\|east\|west] [hemisphere north\|south] [boundary …] [ground <mm>] [datum <mm> "<system>"] [terrain { tri … }] }` | Where the building sits relative to its **street**, so a brief can name a direction instead of a letter. Only a `boundary` draws (the lot line); the other fields draw nothing and move nothing. It gives five directions a name (`street`, `back`, `equator_side`, `sunrise_side`, `sunset_side`) that `describe()`, `lint` and an intent's `windows.facing` can all use. Any one field makes a site. Without a `street` it names no direction (no `describe().site`, no intent name); a `hemisphere` alone still orients `W_ROOM_NOT_EQUATOR_FACING` and the taste aspect criterion. See [Site and orientation](#site-and-orientation). | none |
| `dims auto [overall\|rooms [clear]\|walls\|all]` | Auto-draw dimension **chains** without hand-placing each `dim`, in the GB/T 50104 exterior convention — every chain outside the building, measured from the outer wall faces (see [Automatic dimension chains](#automatic-dimension-chains)): `overall` (one outer-face-to-outer-face span per dimensioned facade), `rooms` (the room/partition axis chain, with optional `clear` sizes below the room areas), `walls` (a walls chain on each facade, ticking both faces of every wall that meets it, plus the wall thicknesses no walls chain states, in one line outside the chains), or `all` (the openings chain + the axis chain + the overall span, and the default when no scope is given). | off |
| `axes { x at … y at … }` | The plan's **positioning axes** (定位轴线) — declared structural datum lines, drawn dash-dot with a labelled bubble and used as the ticks of the middle dimension chain. See [Positioning axes](#positioning-axes-定位轴线). | none |
| `schedule rooms` | Draw the **ROOM SCHEDULE** table in the sheet's bottom band — number, name and area per room, closed by a total. Rows are derived from the rooms, never authored. See [Sheet tables](#sheet-tables--room-schedule--legend). | off |
| `schedule openings` | Tag every door (`D01`…) and window (`W01`…) beside it and draw the **DOOR & WINDOW SCHEDULE** — tag, room(s), width, kind and a hinged door's hand. Derived; composes with `schedule rooms`. See [Sheet tables](#sheet-tables--room-schedule--legend). | off |
| `schedule fixtures` | Draw the **FIXTURE SCHEDULE** of furniture and sanitary fittings by room, family and label. | none |
| `schedule outdoor` | Draw the **OUTDOOR SCHEDULE** — name, kind and area of every `outdoor` with a written id or a label, grouped by zone with subtotals and a total. Outside the floor area; composes with the other two. See [Sheet tables](#sheet-tables--room-schedule--legend). | off |
| `legend [all]` | Draw the **LEGEND** table beside the schedule — one row per hatch (wall, ground or room `floor`), wall `status`, window kind and [zone colour](#colouring-a-zones-ground-surfaces) the drawing actually uses, each with a real swatch. Furniture symbols explain themselves and get no row; `legend all` lists them too. Fully derived. See [Sheet tables](#sheet-tables--room-schedule--legend). | off |
| `notes "…" ["…" …]` | The sheet's general **NOTES**, drawn as a numbered table in the same band. Repeated statements append. See [Sheet tables](#sheet-tables--room-schedule--legend). | none |
| `sheet text { … }` | The sheet's fixed **words** and the **decimal mark** of its drawn numbers, as the plan writes them. See [Sheet text](#sheet-text). | none |
| `height <mm>` | The building's default **floor-to-floor** storey height. The vertical datum: it draws nothing at all, because a floor plan is a horizontal cut. A `level` may override it and a `wall` may override that. See [Heights (the datum layer)](#heights-the-datum-layer). | `3000` |

Each setting above that takes one value is written once. A second `units`, `grid`, `paper`,
`scale`, `height`, `datum level`, `north`, `dims auto`, `title`, `theme <name>` or `theme from`
still overrides the first one's value (the last one wins), and is
[`W_SETTING_REPEATED`](error-codes.md#w_setting_repeated), on the later line with the earlier one
named; so is a field written twice in one `site { … }` or `title { … }` block. A clause of the
earlier statement the later one does not write still applies, and the warning says so: a `height`'s
`clear`, a `scale` or `north` `hidden`, a `theme <name> { … }` block's keys, a `title` block's
fields; keep one statement and move such a clause onto it. For a `title` the warning also names the
fields it overrides. Lists that append
(`axes`, `notes`), flags that only turn on (`schedule`, `legend`, `hidden`) and the keyed
`theme { … }` and `style` blocks are not repeats.

### Paper and scale (the sheet)

`scale` has two quite different jobs, and which one it does depends entirely on whether
the plan also declares `paper`.

**Without `paper`, a declared `scale` prints `NOT TO SCALE`.** Lint reports
`W_SCALE_WITHOUT_PAPER`. The scale bar still measures model distances. Every drawn size — room label height, wall line weight,
hatch pitch, page margin — is a fraction of the drawing's own *reference dimension*
(the larger of its width and height). That is self-similar, so a small dwelling looks
right at any zoom; but it does not scale to a large building. A 100 m museum gets 3 m
room labels, 280 mm wall strokes and 17 m margins, because the annotations grow with the
building instead of staying fixed on the page.

**With `paper`, `scale` becomes operative** — the way a drawing board works. Every
annotation size is a constant number of millimetres **on the sheet**, multiplied by the
scale denominator to land in plan millimetres:

| Annotation | Sheet size |
|-----------|------------|
| Room name | 3.5 mm, down to 2 mm where it does not fit |
| Room area, dimension text | 2.5 mm (a room's area figure steps down with its name, from 2.5 mm) |
| Furniture / fixture label | 2 mm |
| Cut wall outline (the heavy pen) | 0.5 mm |
| Dimensions, glazing, chrome (the thin pen) | 0.18 mm |
| Poché hatch pitch | 1.2 mm |
| Page margin | 15 mm per side |

So a 3.5 mm room label is 3.5 mm of ink whether the building is 7 m or 100 m across;
only how much building fits on the sheet changes.

```arch static
plan "City Museum" {
  paper A1 landscape   # 841 x 594 mm
  scale 1:200          # operative: 3.5 mm labels land at 700 plan mm
  dims auto all
  # …
}
```

Orientation defaults to **`landscape`** — floor plans are wider than they are tall.
Paper sizes are the ISO 216 series: A4 210 × 297, A3 297 × 420, A2 420 × 594,
A1 594 × 841, A0 841 × 1189 mm (portrait; `landscape` swaps them).

#### Auto-fit

Declare `paper` and **omit `scale`**, and the sheet picks the *finest* scale that still
fits, from a fixed list — 1:50, 1:100, 1:200, 1:500. The chosen scale is stamped into the
title block, the scale bar, and `describe()`:

```arch static
plan "House" {
  paper A3        # no `scale` — auto-fit chooses one
}
```

The fit test is closed-form: the building's **outer-face** extent has to fit the sheet
minus the page margins, each grown where something stands further out than it — the
`dims auto` chains (on the sides that mode draws them), the `axes` bubbles — and the bottom
one grown to hold the chrome band (scale bar and title block) and the **margin-table row**
that `schedule rooms` / `legend` occupy below that band. That row, its tables side by side
from the drawing's left edge, has to fit across the paper too, beside the left margin the
building and its chains ask for. The tables are part of the sheet, so asking for a schedule can
legitimately be what makes a scale stop fitting — auto-fit then steps out to the next coarser
one instead of quietly running the table off the paper. A row too wide for the paper beside
that margin is no narrower at a coarser scale, so auto-fit keeps the building's scale and the
sheet reports that it does not fit. Where hand-written dimensions or an axis drawn left of the
building push the row out, the drawing is what does not fit
([`W_DRAWING_OVERFLOW`](error-codes.md#w_drawing_overflow)), and a coarser scale can help.

A room's or ground's name, or a `dim … text`, that would run past the page's edge is moved or wrapped
instead, at the size it has, clear of other text, lines, walls, the north arrow and the title block. A name
goes to clear space on its own floor, off that floor's own outline and railings, then to clear paper beside it, never onto another room. The name of a
room that stands inside another or on a lawn may go to clear paper or onto the lawn, and a thin line then leads from it to a dot
on its own floor. A name pinned with `at` only wraps, and one pinned off the page stays there.
A dimension's text slides along its own line, or crosses to the other side of that line; it stays nearer that
line than any other dimension's, and never between it and another one close beside it. A line of text ends at a
space or beside a Chinese or other full-width character. Text with no clear place stays where it is and
the page's margins make room for it. If the page is then larger than the `paper`, `W_DRAWING_OVERFLOW` quotes the text.

#### When it does not fit

An authored `scale` is **never silently overridden** — a drawing is issued at the scale
printed in its own title block. If the building does not fit at that scale you get the
advisory [`W_SCALE_OVERFLOW`](error-codes.md#w_scale_overflow). Nothing is clipped: where the
drawing needs the room, the page grows past the paper, and it keeps its margins. It can grow
by less than the overrun the warning's two quoted extents imply (the building's, and the
drawing area's), or not at all, where the fit reserves room the page does not draw: a
`dims auto` band along a facade no chain runs along, or, on a multi-storey plan, another
storey's deeper margin tables (every storey reserves the deepest).
It can also grow by more, since what is drawn beyond the building (ground, say) grows the
page too. Fix it by choosing a coarser scale, a larger sheet, or by dropping the `scale` line
and letting auto-fit choose; a row of tables too wide for the paper wants a wider sheet or one
table fewer.

#### What paper mode changes in the output

- **SVG** — the root carries the true paper size (`width="841mm" height="594mm"`), so the
  file opens and prints at sheet size and at its declared scale. The `viewBox` becomes
  the whole sheet in plan millimetres, with the drawing centred on it and the scale bar
  and title block moved to the sheet's bottom corners. An explicit `--width` still wins.
- **PDF** — the page is the true ISO size in PostScript points, so `-f pdf` prints 1:200
  on a real A1. If the drawing makes either side exceed 14,400 pt, the PDF shrinks
  the whole page uniformly and reports `W_PDF_SCALE_REDUCED`. The scale row reads
  `NOT TO SCALE` or the value of `not_to_scale` in your `sheet text` block.
  Choose a coarser scale to print at the declared ratio.
- **`describe()`** — gains a [`sheet`](analysis.md#the-sheet) block. It is absent for a
  plan with no `paper`.

Without `paper`, the SVG takes its displayed size from its container and the PDF uses the
padded drawing extent, 1 mm to 1 pt, shrunk whole where a side would pass 14,400 pt (the longest
page a PDF reader opens). Add `paper` to give either export a physical scale.

### Site and orientation

`north` says which way the *page* points. `site` says which way the *building* points:

```arch static
site {
  street south          # the frontage faces compass south
  hemisphere north      # optional; `north` unless you say otherwise
}
```

It is a **plan-level setting that draws nothing** and changes no geometry: a plan with a
`site` block renders byte-for-byte like the same plan without one. What it buys is a
vocabulary. `street` is a *true compass* direction, so it is read **with** `north`, never
instead of it, and it gives five directions a name — every one of them a compass letter,
reported on `archlang describe --json` under `site`:

| Name | Value | Reads `hemisphere`? |
|------|-------|---------------------|
| `street` | the direction you declared | no |
| `back` | its opposite — the garden/rear aspect | no |
| `equator_side` | `S` in the northern hemisphere, `N` in the southern | **yes** — this is the only thing `hemisphere` decides |
| `sunrise_side` | `E`, in both hemispheres | no |
| `sunset_side` | `W`, in both hemispheres | no |

```json
"site": { "street": "S", "back": "N", "equator_side": "S",
          "sunrise_side": "E", "sunset_side": "W", "hemisphere": "north" }
```

Two consumers read those names. An [intent](intent.md)'s `windows.facing` may assert one
of them instead of a letter — `"facing": "equator_side"` is the same assertion as
`"facing": "S"` once the site is known — and one advisory lint rule,
[`W_ROOM_NOT_EQUATOR_FACING`](error-codes.md#w_room_not_equator_facing), reports a
habitable room whose windows (and `glazed_sliding` doors to the outside) all miss the equator-facing aspect.

> **These names are a drafting heuristic, not a daylight measurement.** "Habitable rooms
> want the equator-facing aspect" is a rule of thumb; a south window in Reykjavík and one
> in Singapore are not the same daylight, and ArchLang will never say they are. There is
> **no sun model, no latitude, no date, no solar hours and no daylight factor** anywhere
> in the language, by decision — computing any of them means simulating a sky, which
> breaks determinism and the zero-dependency core. `equator_side` asserts *a window on
> the equator-facing facade*, and nothing more. The names are spelled `_side` rather than
> `_sun` precisely so that step stays visible.

Rules, all of them refusals rather than defaults:

- A site writes at least one of `street`, `hemisphere`, `boundary`, `ground`, `datum` and `terrain`: an empty block
  declares nothing ([`E_SITE_NO_STREET`](error-codes.md#e_site_no_street)).
- The five names come only with a `street`. A site without one (only a `hemisphere`, a
  `boundary`, a `ground` or a `datum`) has no `site` key in `describe --json`; its lot, if it writes a
  `boundary`, is the top-level `lot` (`lot_area_m2`, `lot_bbox`, as below), its `ground` is
  `heights.ground`, its `datum` is `heights.datum_absolute` and `heights.datum_system`, and an intent's `windows.facing` name is `E_INTENT_NO_SITE`, as with no
  `site`. A `hemisphere` written without a `street` still orients the plan for
  `W_ROOM_NOT_EQUATOR_FACING` (and the taste score's aspect criterion), though `describe()` names
  no direction for it; with neither a `street` nor a `hemisphere` no orientation rule runs.
- **One block per plan** ([`E_SITE_DUP`](error-codes.md)). Repeated `axes` blocks merge
  because two axis lists append; two `street` values contradict. A field written twice inside
  one block is the later one, and [`W_SETTING_REPEATED`](error-codes.md#w_setting_repeated).
- **Plan level only**, and like `north`, an **imported** module's `site` is ignored — one
  drawing is issued at one orientation, so an imported wing cannot re-orient the building.
- `archlang fmt` prints it after `north`, when the plan writes one: `street` and `hemisphere` (defaulted or not)
  when the block writes a `street`, otherwise only the fields written.
- `ground <mm>` is a fourth field: one constant outdoor ground level, reported in
  `describe --json`'s `heights` and drawn nowhere ([§ The datum storey and the ground level](#the-datum-storey-and-the-ground-level)).
- `datum <mm> "<system>"` is a fifth: the absolute elevation of ±0 and its vertical datum's name,
  reported in `heights` and drawn nowhere ([§ The absolute elevation of the datum](#the-absolute-elevation-of-the-datum)).
- `terrain { tri (x,y,z) … }` is a sixth: the ground as surveyed triangles, checked and drawn
  nowhere ([§ The terrain](#the-terrain)).

#### The lot line — `boundary` (v1.31)

`site` gained a third field, and it is the only one that **draws**:

```arch static
site {
  street south
  boundary (-4000,-4000) (14000,-4000) (14000,11000) (-4000,11000)
}
```

An implicitly-closed ring naming the piece of ground the building sits on. It is drawn as
a dash-dot **property line** on the `C-PROP` CAD layer — the drafting convention for a
legal datum, the same line type the [positioning axes](#positioning-axes-定位轴线) use —
and it **joins the page bounds**, so the sheet contains the lot. On a multi-storey plan it is
drawn on the pages of the storeys that draw ground (a `fence`, or an `outdoor` surface other
than a `balcony`, which is part of its storey rather than the site), or on the lowest storey's
page when none does. Any other storey's page is laid out on its own
building, with no lot line round it. `describe` still reports the lot on every storey.

Everything else about `site` is unchanged, and that is a pinned law: a `site` block with
only `street`/`hemisphere` still renders byte-for-byte like a plan with no `site` at all.

`describe --json`'s `site` object gains two keys when a boundary exists, and neither is
present without one:

| Key | Meaning |
|-----|---------|
| `lot_area_m2` | the **exact shoelace** area of the ring, in m² to 2 dp — never its bounding box |
| `lot_bbox` | the ring's extent as `{x, y, w, h}`, for framing a viewport; `w` and `h` to 0.01 mm |

A splayed or L-shaped lot is measured by its ring; the `lot_bbox` is reported beside it so
a consumer can tell the two apart, and no number is derived from it.

Two refusals, both the `room polygon` precedent: a ring with fewer than three effective
vertices is [`E_SITE_BOUNDARY_DEGENERATE`](error-codes.md#e_site_boundary_degenerate) and
one whose edges cross is
[`E_SITE_BOUNDARY_SELF_INTERSECT`](error-codes.md#e_site_boundary_self_intersect). A
refused ring draws nothing at all — no half-valid property line reaches the sheet. Testing a
ring costs evaluation steps by the square of its vertices, so a `boundary` traced from a survey
at about 3,000 vertices spends most of the budget and a longer one reaches `E_STEP_LIMIT`: thin
a long survey outline before pasting it in.

### Accessible metadata (`accTitle`, `accDescr`)

Two optional plan-level keywords supply explicit accessible metadata:

```
plan "Flat 2B" {
  accTitle "Two-room flat — accessible floor plan"
  accDescr "A living room with the entrance and a bedroom off it, joined by an interior door."
  …
}
```

- `accTitle "<text>"` — a human title for the drawing.
- `accDescr "<text>"` — a one-sentence description of the drawing.

They exist for the accessible SVG (`compile(src, { accessible: true })` /
`archlang compile --accessible` — see [Compilation result](#compilation-result)): in that
mode `accTitle` overrides the plan name in the SVG `<title>`, and `accDescr` overrides the
auto-derived one-sentence caption (`describe(src, { captionAreaBasis: true }).caption` with each way in said in
words, see [Analysis](analysis.md)) in the SVG `<desc>`. **They have no effect on the default (non-accessible) output** — it stays
byte-identical whether or not they are present; this is metadata only, never geometry.

The deprecated `--view iso` and `--view axon` options keep `accTitle` but ignore `accDescr`.
Their `<desc>` describes the viewing direction and identifies the picture as an illustration
so that measurements in a plan description cannot be mistaken for measurements of the view.

- Both are **plan-level only**. Writing either inside a `component` body or a control-flow
  block is [`E_ACC_PLACEMENT`](error-codes.md).
- Repeating either at plan level is [`W_DUP_ACC_METADATA`](error-codes.md) (a warning; the
  **last** value wins).
- `archlang fmt` prints and preserves both.

See [`examples/accessible.arch`](../examples/accessible.arch).

## Values & expressions

Expressions appear anywhere a value is expected (coordinates, sizes, widths,
thickness, offsets, labels). A value is one of:

| Type | Examples |
|------|----------|
| **number** (unitless mm) | `3000`, `12.5`, `WALL + 300` |
| **boolean** | `true`, `false`, `a < b` |
| **string** | `"Bed"`, `"Studio {i}"` |
| **array** | `[1, 2, 3]`, `0..n` (a range) |
| **function** | `let area(w, h) = w * h` |

```
room at (0, 0) size (3000) x (3000 - 500)
furniture bed at (WALL + 300, 300) size 1500x2000
```

Where a **number** is specifically required (a coordinate, a size, …), a
non-number value is a type error with a clear diagnostic — it never crashes the
compile.

### Operators

Lowest-to-highest precedence (use parentheses to override):

| Group | Operators |
|-------|-----------|
| logical or | `\|\|` |
| logical and | `&&` |
| equality | `==`  `!=` |
| comparison | `<`  `>`  `<=`  `>=` |
| range | `a..b` |
| additive | `+`  `-` |
| multiplicative | `*`  `/`  `%` |
| unary | `-x`  `+x`  `!x` |
| postfix | `arr[i]`  `f(args)` |

- `&&` / `||` **short-circuit** (the right side is skipped when the result is
  already known).
- `==` / `!=` compare values of any type (different types are never equal;
  arrays compare deeply); the ordering operators require numbers.
- **Numbers are non-negative literals**; write `-x` for negation. Division /
  modulo by zero is a compile error.
- `%` is modulo **everywhere except an opening's `on <wall> at <pos>`**, where it
  is the percent suffix and always ends the expression — parenthesise a remainder
  there (`at (5000 % 3000)`). See [Door](#door).
- **Sizes** accept either the `WxH` literal (`4000x3000`) or `<expr> x <expr>`
  (`(2000+W) x H`). The bare `x` separates width and height.

### Metric unit suffixes

A numeric literal may carry an optional metric unit suffix, folded to
millimetres by the lexer — so bare numbers still mean millimetres and every
existing plan is unchanged:

| Written | Value (mm) |
|---------|-----------|
| `3` | `3` (bare = mm) |
| `3mm` | `3` (explicit, a no-op) |
| `3cm` | `30` |
| `3m` | `3000` |
| `3.5m` | `3500` |
| `40cm` | `400` |

The conversion is exact (decimal-point shifting, never a floating-point
multiply), so `3.333m` is exactly `3333` and `0.0005m` is exactly `0.5`. The
suffix must sit **immediately** after the digits with no space (`3m`, not
`3 m`), and it does not fire when a letter follows it — `3meters` is the number
`3` followed by the identifier `meters`. Each component of a `WxH` literal may
carry its own suffix (`3mx4m`, `3.5mx4200`, `30cmx40cm`). There is deliberately
**no area unit** (`m²`); areas come from `describe()`. The formatter normalises a
suffixed literal to its millimetre value (`3.5m` → `3500`).

### Imperial input

A length may also be written in feet and inches, in three forms: `12ft`, `6in`
and `12ft6in` (feet before inches; each part a plain decimal, such as `0.5in` or
`1.5ft`). The conversion is exact (1 in = 25.4 mm, 1 ft = 12 in) and the literal
is then **rounded half away from zero to a whole millimetre**:

| Written | Exact (mm) | Value (mm) |
|---------|-----------|-----------|
| `12ft` | `3657.6` | `3658` |
| `6in` | `152.4` | `152` |
| `12ft6in` | `3810` | `3810` |
| `1in` | `25.4` | `25` |
| `1ft1in` | `330.2` | `330` |
| `0.5in` | `12.7` | `13` |

The rounding applies to each **literal**, before any arithmetic, so a plan
written in feet holds the same integers a millimetre plan would (`3 * 1in` is
`75`, not `76.2`; write `3in` for `76`). The suffix follows the metric rules: it
sits immediately after the digits, does not fire when a letter follows (`6inch` is
`6` then the identifier `inch`), and either component of a `WxH` literal may carry
it (`12ftx10ft`). Input only: every output (SVG, `describe()`, `lint()`, the
formatter) stays in millimetres.

Because each literal rounds on its own, a length written once and the same length
written as a sum can differ by a millimetre or more (up to half a millimetre per
literal): `24ft` is `7315`, but `12ft` + `12ft` is `3658 + 3658 = 7316`. A shell
drawn to `24ft` around two stacked rooms `a` and `b` of `12ft` each then leaves
`b`'s far edge 1 mm off the wall, and a door on that edge fails with
`E_OPENING_NO_SHARED_WALL` ([#1273](https://github.com/ChanMeng666/archlang/issues/1273)),
whose first hint then names the edge's coordinate and the wall's, and says the gap
may be this rounding. It does so for a wall parallel to the line and overlapping it,
off it by no more than half a millimetre per imperial literal the plan (and the
modules it imports) writes, and 5 mm at most; never for a demolished wall, nor for a
partition where the edge needs an exterior wall. Write each length once and build on
it (`let H = 12ft`, then `2 * H` for the shell), or draw the wall to the room's datum
(`b.bottom`), rather than adding literals again. `archlang fmt` writes each literal as its
millimetres, so a formatted plan, or one passed through Plan JSON, no longer gets that
hint. A literal whose total is a whole number of inches divisible by 5 converts
exactly (`5in` is `127`; so are `5ft`, `2.5ft` and `12ft6in`), so it never drifts.

The feet-and-inch marks, glued fractions and inches before feet are refused with
`E_IMPERIAL_FORM`, whose message names the accepted forms: `12'6"` (`"` opens a
string and `'` is no token), `1/2in` (`/` is division; a spaced `1 / 2in` is a
division), `6in12ft` and `12ft6`. The refused literal reads as `0`, like an
`E_NON_FINITE` one, so the rest of the plan still reports.

A number has no exponent form. `1e3`, `2E-3` and `1.5e+3` are each one literal, refused
with `E_NUMBER_EXPONENT` and read as `0`: write the digits out (`1000`, `0.002`) or a
product (`2 * 1000`).

### Modelling range

The modelling range is **±33,554,432 mm** (2²⁵ mm, about 33.5 km). ArchLang checks
each element's bounds, including rectangle corners, ring vertices and wall faces.
For a rectangular room, ArchLang derives the corners from `at` and `size`. It checks
the corner coordinates without separately limiting the width or height. For example,
`room at (-33554432,0) size 67108864x1000` spans twice the limit. Both ends are in
range. A turning stair has an extra check. The width and height of each `flight`
and `landing` must each be at most 33,554,432 mm.

ArchLang also checks coordinates and lengths the bounds do not capture, such as an
opening's centre and width, a wall's thickness and arc radii, a dimension's offset and
a room's `label … at` anchor. The same limit applies to every `axes` position, every
`site` boundary vertex and the `grid`. Within this range the geometry's integer
orientation test is exact ([ADR 0020](adr/0020-algebraic-core.md)).

The check runs on final plan coordinates after `place`, `strip` and relational placement.
It catches a component placed 40 km away even if every number in it is small.
ArchLang reports `E_OUT_OF_RANGE` once at the offending element's statement and
withdraws its other diagnostics. It drops the element from the plan along with any
doors, windows or openings it hosts. Nothing draws or measures the dropped element.

For `floor boards`, ArchLang first checks the origin and the seam point half a pitch
away in the component's own coordinates. If either point is out of range there,
ArchLang reports `E_OUT_OF_RANGE` and keeps the room without its boards. If both
points pass but one falls outside the range after placement, the final check drops
the room.

The settings that scale a drawn length are held too, so the drawing they produce stays
inside the range. A wall's hatch `scale` and a theme `lineWeight` are held by what they draw
on THIS drawing: the pattern tile (the hatch module, a fraction of the drawing's size, × the
scale) and the heaviest pen (likewise × the weight) must stay inside the range, so a coarse
`scale 10` on a house is fine and only a tile or pen past 33.5 km is refused. A numeric `north`
bearing runs from 0 to 33,554,432 degrees inclusive. A minus sign (`north -30`) gives `E_PARSE`
before the range check. A hatch `angle` can range from −33,554,432 to 33,554,432 degrees.
On a `paper` plan the
`scale` denominator must be at most the one that keeps the sheet inside the range (1:28220 on A0,
1:112977 on A4). Exceeding a bound gives `E_OUT_OF_RANGE` at the value. A `lineWeight` passed through
`compile()`'s options (`theme`, or a registered theme the plan selects) is held to the same
rule and reported at the `plan "…"` header, since it has no source span. A plan-level setting
out of range is reported once for the plan, not once per storey page. The bounds are
`MODEL_RANGE_MM` and its neighbours in `src/num-format.ts`. A number past the floating-point
range altogether is `E_NON_FINITE`, and a `stair` or `escalator` run longer than about 308 m
is `E_RUN_TOO_LONG`. A value that draws nothing (a `let` binding no element uses, a label's
text, a `scale` without `paper`, a storey `level` number) is not held to the range.

With `paper`, both terms of `scale` and their quotient must be positive and finite.
A zero on either side, as in `scale 1:0` or `scale 0:1`, gives `E_NON_FINITE` at `scale`.
An extreme enlargement can also make a page's physical width or height infinite when
the page grows to hold the drawing. If this happens on any storey, the same error
stops the whole set. Use a smaller enlargement or omit `scale` for automatic fitting.
Without `paper`, the ratio is only a title-block annotation.

### Arrays & ranges

```
let widths = [3000, 3500, 4000]
let n = widths[1]              # indexing (0-based; out-of-range is an error)
for i in 0..3 { … }           # 0..3 is the array [0, 1, 2] (half-open)
```

An index that is not a whole number drops its fraction, with no diagnostic: `widths[1.9]` is
`widths[1]`, and `widths[-0.9]` is `widths[0]`. An index of `-1` or less is out of range
(`E_INDEX`). Write `round(x)` or `floor(x)` where the index is computed, to say which you mean.

### Conditional expression

`if` is also an **expression** that yields a value (the `else` is required):

```
let w = if compact { 2400 } else { 3000 }
```

### Strings & interpolation

A string may embed `{ <expr> }`; each hole is evaluated and converted to text:

```
room at (x, 0) size W x H label "Studio {i + 1}"
dim (0,0)->(L,0) offset 700 text "{L / 1000} m"
```

- Literal braces are written `\{` and `\}`.
- Interpolated text is **escaped at output**, so labels are always XSS-safe.

### Bindings — `let`

Bind a name to a value with `let`; later statements can use it:

```
let WALL = 200
let W = 4000
let H = W - 1000
room at (0, 0) size W x H
```

- Evaluated **top to bottom**; a name must be defined before it is used
  (no forward references).
- Re-defining a name in the same scope is an error. An inner scope (a component
  body or a control-flow block) may **shadow** an outer name.
- In an expression, `true` or `false` on its own is a boolean literal. A qualified
  reference such as `true.r.right` still works after `place C() as true at (0,0)`.
  ArchLang 2.0 will reject either spelling as a `let` or component name, a function
  or component parameter, a `for` variable or an `as` alias for an import or placed
  component. Older plans still compile with `W_BOOLEAN_NAME_DEPRECATED` at each
  declaration. Before 2.0, rename the declaration and its references (for example,
  `as true` and `true.r.right` become `as wing` and `wing.r.right`). Leave boolean
  literals unchanged. Room IDs can still use either spelling.
- An unknown name may get a `did you mean …?` hint.

**Reassignment (deprecated).** Once a name is bound, `name = <expr>` updates it
(this is how a `while` loop makes progress — see [Control flow](#control-flow)).
Assigning to an undefined name or to a built-in is an error (`E_ASSIGN_UNDEF`).
For example, `max = 1` fails on its own. If you first write `let max = 0`,
the assignment updates your own binding and leaves the built-in unchanged.

```
let i = 0
i = i + 1            # reassigns the existing binding
```

Reassignment breaks the one property every equational tool in ArchLang relies
on — that a `let` names a value, substitutable wherever it is used — so it is
**deprecated** (`W_REASSIGN_DEPRECATED`) and will be removed in a future major
version. It still parses, compiles and renders exactly as before. A
reassignment inside a `while` body does not raise this on its own — see
[Control flow](#control-flow) for that loop's own warning and, for the
canonical counted-loop shape, a `for`-over-a-range rewrite `archlang fix` can
prove sound (against this file's own expansion) and apply for you.

### Functions

`let NAME(params) = <expr>` defines a pure **value-function** (a closure over the
names visible where it is defined):

```
let area(w, h) = w * h
let scaled(x)  = x * GRID          # captures the outer `GRID`
room at (0, 0) size area(40, 30) x 100
```

- A function may call itself; recursion is bounded (deep recursion is reported,
  not a crash).
- Calling with the wrong number of arguments is an error.
- This is distinct from `component`, which emits **elements** rather than
  returning a value.

### Components

Define a reusable, parameterised sub-plan with `component`, then instantiate it
by name. A component body may contain elements, `let`s, and calls to earlier
components (composition).

```
component bath(x, y) {
  room at (x, y) size 2000x2000 label "Bath"
  door at (x + 1000, y) width 700 wall exterior
}

bath(0, 0)
bath(3000, 0)
```

- **Scope:** a component body sees its **parameters**, its own `let`s, and the
  **plan-level** `let`s (plan scope is global) — but not the caller's locals.
  For an **imported** component, "the plan" it was written against is its own
  module: a name none of those bind (nor a built-in) resolves against the
  module's plan-level `let`s and value-functions, evaluated in the module's own
  scope. The importing plan's `let` wins when both define a name, and the
  module's `let`s are not exported — see [imports](#a-module-keeps-its-own-lets).
- Auto-assigned ids stay unique across instantiations (the whole drawing is
  numbered per kind), so two `bath(...)` calls yield `room_1`/`room_2`, etc.
- Infinite recursion is bounded and reported as an error.

See [`examples/parametric.arch`](../examples/parametric.arch) for a worked
example using all of these.

A bare `bath(0, 0)` call is an **inline macro**: it splices the body into the
caller's coordinate system and the caller's id space. That is exactly what you
want for a small parameterised motif, and it is unchanged. When you want a
*reusable piece of building* instead — a wing, a ward, a unit — use `place`.

### Placing instances — `place` (v1.22)

```
component wing() {
  wall id=shell exterior thickness 300 { (0,0) (18000,0) (18000,12000) (0,12000) close }
  room id=main  at (0,0) size 18000x9000 label "Gallery"  uses living
  room id=corr  at (0,9000) size 18000x3000 label "Corridor" uses circulation
  opening id=o1 on shell at 50% width 2400
}

place wing() as west at (0,0)
place wing() as east at (42000,0) mirror x
```

**If you know React, you already know this.** `component` is the component,
`place … as <name>` is the element, `at`/`rotate`/`mirror` are its props, and
`west.main` is how the parent reaches a child by name. The component is written
once, in its **own local coordinates from `(0,0)`**, and knows nothing about
where it ends up — the `place` supplies that. Composition is the parent's job.

`as` and `at` are both **required**, and deliberately so. An instance that
cannot be addressed is not a component, and one that lands wherever its literals
happen to point is the old inline macro (still spelled `wing()`). The grammar
refuses to blur the two.

**Ids are namespaced.** Every id born inside the instance becomes
`<instance>.<id>`, and auto-id counters restart per instance — so two instances
of one component are **order-independent** (`west.exterior_1` / `east.exterior_1`, never
`exterior_1` / `exterior_4`). A wall without an `id=` takes its category and its place
among all the walls of the instance (outside one, of the storey): a partition after an exterior wall is `partition_2`. Dotted names then work in every **reference** position:

```
door id=d_west at (18000,10500) width 1800 wall west.shell swing into hall
furniture id=desk desk in west.main centered size 1600x800
```

```bash
archlang describe museum.arch --room west.main --json
```

Use plain names for **declarations**, including ids, bindings, import and
placement aliases, zones, and component and function parameters. A dotted name
such as `west.main` is a reference. Declaring it gives
[`E_DOTTED_DECL`](error-codes.md#e_dotted_decl) and suggests `main`. When the
last part starts with a digit, the suggestion replaces dots with underscores,
so `axis.3` becomes `axis_3`. Write nested zones as `zone west { zone main { … } }`.

Parameters may shadow an outer `let`. Repeating a name in the same parameter
list gives [`E_REDEF`](error-codes.md#e_redef) at the second occurrence.
The placeholder `_` may appear more than once.
Reusing an instance name is [`E_DUP_INSTANCE`](error-codes.md#e_dup_instance).

**`rotate` and `mirror` are exact.** `rotate 0|90|180|270` and `mirror x|y` are
integer isometries — no trigonometry, no floating-point drift, and they compose,
so a `place` inside a component body just multiplies frames. `mirror x` flips
the instance left↔right; `mirror y` flips it top↔bottom.

A mirror is **physics, not decoration**: the instance is genuinely reflected, so
door swings come out mirror-image, an outward-opening fire exit stays outward,
and a fixture's facing follows. A mirror also reverses the handedness of the
symbol. For example, `mirror x` moves the return of an unrotated `sofa_l` from
the left to the right. A quarter-turn preserves handedness.

**An instance is a closed world — one way.** It resolves entirely in its own
frame, against its **own** walls and rooms (and those of the instances it places
itself), and one rigid transform then carries the result into the plan. That is
what makes `anchor top-left`, `against wall … side left`, `swing into`,
`right-of` and `hinge left` mean inside a rotated instance exactly what they
mean when the component is drawn on its own. The consequence to know: **the plan
can reach into an instance (`wall west.shell`), and so can a component into the
instances it places, at any depth — but a component cannot reach out of
itself.** A component that needs to touch its surroundings takes the reference
as a parameter, or the parent draws the connecting element — as
`examples/museum-wings.arch` does with its hall doors.

**One exception: a door with no wall of its own.** A `door`, `window` or `opening`
written at a point (`at (x,y)`) in a component, which lies on none of the walls
that component can see, is hosted after placement by the nearest standing wall of
the plan, where that wall reaches its placed point. The wall is cut, the door is `between` the
rooms on its two sides, `W_NO_ENTRANCE` counts it, and its heights are read
against that wall, so it has the host, the heights and the reports of the same
statement written in the plan. A component can therefore be an entrance set or a
bay of windows, and the plan draws the walls. The component's statements still see
nothing outside: `wall <id>` and `on <wall>` name only its own walls (in a component
that draws none, `wall <id>` is reported as `W_DOOR_OFF_WALL`, or the window's or
opening's code), and
`swing into` and `swing inward` read only what it can see (`wall exterior` and the
other categories do filter the plan's walls). Where two different walls are
equally near, neither is cut and `W_OPENING_HOST_TIE` says how to choose. A curved
wall segment and a wall being demolished do not host this way. Reached by no
wall, the opening is as it was.

Reaching in is not only by id. Every rule that searches walls or rooms by position
or category finds the instances a component places, exactly as the same rule at
the plan level finds the plan's instances: a door, window or opening hosted by
position or by a category (`wall exterior`), `against wall <category>`,
`dim faces` / `dim clear`, a curve `dim` naming a wall category, the wall
height an opening inherits, an `outdoor` rail derived from the walls, and
`swing into`. An instance's walls come before the component's own, so where a
child's wall coincides with the component's, the child's hosts the door; and
`against wall exterior` fails with `E_FURN_AGAINST` once a child adds a second
exterior wall. Name the wall by id when that matters.

**Analysis still sees one building.** Flattening happens before `lint`,
`describe()` and the wall union run, so two overlapping instances raise
`W_ROOM_OVERLAP` across the instance boundary, `dims auto` measures the whole
composed facade, and the positioning axes pick up instance openings.

**An instance is implicitly a [zone](#zones--wings-and-departments-v122)**, named
after the instance. Composing by wing therefore *gives* you the grouping:
`describe().zones`, `archlang describe --zone west` and the grouped room schedule all
work with no `zone` declaration. (An explicit `zone` around a `place` still nests
— but note the zone path and the id namespace are separate: wrapping a `place` in
`zone north` makes the zone `north.west` while the rooms stay `west.*`, because a
zone is metadata and never renames anything.)

**`describe()` reports the composition.** Each entry in `instances[]` gives the name,
component, origin and transform of one placement. Rooms, fixtures, doors, windows
and cased openings created inside it carry its name in `instance`. Rooms and
fixtures also carry `component`. A bare call at plan level adds no `instance`.
In `freedom`, the same `instance` marker tells you which placement to edit
to move the whole wing.

**Plan JSON.** A placed plan is exported twice over. Every instance row sits in
`rooms`/`walls`/`openings`/`furniture` under its dotted id, in plan coordinates, marked
`instance: "<name>"`: that is the plan as drawn, for a reader. And the payload carries what
the `place`s said: `components` (each component's body, in its own frame and names, with a
`walls from rooms` statement as written) and `instances` (`name`, `component`, `at`, `rotate`,
`mirror`, in source order). The way back prints a `component <name>() { … }` per body, before
the root statements, and a `place` per instance:

- A marked row is **regenerated from its component; an edit to it is ignored**. Edit the
  component's `body` or the `instances` entry instead. A marked row's `id` must start with
  `<name>.` (a dimension has no id), so a root row marked by mistake is refused
  (`E_JSON_SCHEMA`) rather than dropped.
- A component that takes parameters comes back **parameterless**: its body is the
  resolved instance, arguments already applied. Instances whose arguments resolve to
  different bodies are carried as one component with `variants` (`body` is the first,
  `variants[n-1]` the body an instance names with `variant: n`); it comes back as one component
  that takes the variant's number. The drawing and `describe()` are the same, and `dropped`
  reports `component arguments`, because a `lint` rule that compares two statements now finds two
  where the source had one.
- **Where each `place` stood is restated.** A `place` expands where it is written, so its
  rows draw among the root's. The way back prints each `place` before the first root row that
  follows one of its rows in the same array. For a root written in the document's order (walls,
  `walls from rooms`, rooms, openings, furniture, dimensions) every position comes back: the
  same SVG, the same `describe()` and the same `lint()`, once each finding's `span`, `fixes`
  and `relatedSpans` are stripped. Two parts of `describe()` are outside that: `freedom`, which
  names how the source wrote a position, and the text of an opening's `relation`, which comes
  back with its position as a number where the body wrote a parameter.
- **A position the arrays cannot hold is reported** as `place order` in `dropped`. There are
  five:
  - a root that is not grouped round the `place` (a room, a wall's door, the `place`, another
    room);
  - a `place` written between two kinds that share a drawing pass: after the root's rooms and
    before its `outdoor`, or after its furniture and before a column or a fence;
  - a `place` written before the root's `walls from rooms`, when its component has a
    `walls from rooms` of its own, or has an opening while the root's statement has an `open`
    clause. The way back writes the root's statement before every `place`;
  - a `place` whose component derives an opening (`open … between`), unless it stands after
    the root's last opening. The document has no row for a derived opening, so the way back
    cannot place it among the root's;
  - a component's `dim` written after a root `dim`, or after a later component's. `lint` names
    one of two overlapping dimensions by which stands first in the source.
- A nested `place` and a component that comes in through an `import` are not carried: the plan
  is exported flattened only, and `dropped` reports `place`. A `place` whose component drew
  nothing (an empty body, an `if` that was false) has no row to mark and is reported the same way. A flattened document does not
  round-trip (the dotted ids are a pathed `E_JSON_SCHEMA` on the way back). Where such a
  component also derives its walls the export is refused
  ([`E_JSON_DERIVED_IN_INSTANCE`](error-codes.md#e_json_derived_in_instance)) rather than lose
  those walls.

### Whole-file instantiation — `import "…" as <name>` (v1.22)

```
import "wing.arch" as wing

place wing() as west at (0,0)
```

**One `.arch` file authors one room, one wing, one unit.** With `as` instead of
an item list, `import` binds the module's own top-level **drawable statements**
as an implicit zero-parameter component — so a file that draws a wing *is* the
wing component, with no `component` wrapper and no export list.

Two rules follow from "one drawing is issued on one sheet at one scale":

- the module's **plan-level settings** (`units`, `grid`, `paper`, `scale`,
  `north`, `dims`, `title`, `axes`, `schedule`, `legend`) are **ignored** — the
  root plan's settings govern. The module keeps them so it still compiles, and
  reads correctly, on its own;
- a module's `level` blocks are **dropped** (a storey is a page, and a component
  is a piece of one page), and so is its plan-level [`section`](#section-mark--where-a-section-cuts-the-plan)
  mark, which cuts the whole building: a mark this plan does not write under the same name warns with
  [`W_IMPORT_SECTION`](error-codes.md#w_import_section). A module with no drawable body at all warns with
  [`W_IMPORT_EMPTY_FILE`](error-codes.md#w_import_empty_file) rather than binding
  silence.

The module's own `component`s stay available to its body, so a file may call its
private helpers even though the importer knows only the file's name. Parametric
components keep the named form: `import "lib/fixtures.arch": wc, basin`.

#### Where the CLI reads a module from

The `archlang` CLI reads an imported module only from under its **import root** (the
directory it was started in, or the one `archlang compile plan.arch --import-root ..` names;
every command that compiles a file takes the flag) or from under the plan's own directory. The
path is resolved with symbolic links and junctions followed, so `..`, an absolute path or a link
cannot leave them, while a library beside the plan, or in a sibling directory under the root,
still imports. Only a `.arch` file of at most
1 MiB is read. Anything else is refused at the `import`, never read:
[`E_IMPORT_OUTSIDE_ROOT`](error-codes.md#e_import_outside_root),
[`E_IMPORT_NOT_ARCH`](error-codes.md#e_import_not_arch),
[`E_IMPORT_TOO_LARGE`](error-codes.md#e_import_too_large). A module that does not parse is
[`E_IMPORT_PARSE`](error-codes.md#e_import_parse), which gives the module's own error code and
`<path>:<line>:<col>` but none of its text; `archlang lint` on the module shows the error in full.
The playground, the MCP servers and `compile()` with a virtual World read no files at all.
The playground carries one fixed library, the modules of `examples/showcase/lib/` as
`lib/<file>.arch`, so a plan opened there,
from its gallery, the editor or a shared link, that imports `"lib/bathrooms.arch"` reads that copy,
whatever file of that name sat beside it when the link was made. Any other path is
[`E_IMPORT_NOT_FOUND`](error-codes.md#e_import_not_found). `archlang link` compiles a link against
the same library, and names an imported module that differs from the playground's copy.

#### A module keeps its own `let`s

A component imported by name
(`import "m.arch": s1`), or one the whole-file component calls, sees the
plan-level `let`s and value-functions of the module it was written in, so a
library component written against a module constant keeps working when it is
imported:

```
# m.arch
plan "m" {
  units mm
  let W = 5000
  component s1() { room id=r at (0,0) size W x 3000 }
}
```

`import "m.arch": s1` then `place s1() as g at (0,0)` draws the 5000 mm room,
exactly as the same component written inline beside a `let W = 5000` would.

- **The module is the last place a name is looked up.** Its parameters, its body's
  own `let`s, the **importing plan's** `let`s and the built-ins all come first,
  so where the importer also defines `W`, the importer's wins (as it always has —
  this rule only gives a meaning to a name that used to be
  [`E_UNKNOWN_REF`](error-codes.md#e_unknown_ref)), and a module `let` named like
  a built-in (`min`, `max`, …) does not replace it inside the component.
- **The module's `let`s are not exported.** The importer's own statements, and
  components the importer declares, cannot see them.
- **Each component sees the module it was written in.** A component that `m.arch`
  itself imports from `n.arch` sees `n.arch`'s `let`s, not `m.arch`'s.
- **They are the module's top-level bindings, evaluated in the module's scope:**
  its top-level `let`s (and reassignments, and those inside a top-level `zone`
  or the control flow that reaches them) as they stand at the end of its top
  level; a `level` block's `let`s belong to that storey. They are evaluated only
  when a component first needs one, and a `let` that fails there reports the
  same diagnostic it does in the module, naming the module's `file`.
- The whole-file component itself is unchanged: its body runs the module's `let`s
  as its own statements, as before.

**And its own components.** A component imported by name calls the components of the
file it was written in, whether that file writes them or imports them, without your
importing them too:

```
# m.arch
plan "m" {
  units mm
  component leg() { column at (0,0) size 100x100 }
  component table() { furniture dining_table at (0,0) size 1600x900 leg() }
}
```

`import "m.arch": table` is enough to call `table()`. A component named `leg` in your
plan does not replace the one in `m.arch`, and your plan cannot call `m.arch`'s `leg`
without importing it. This is the other way round from a `let`, where yours comes first.
A call looks in the file its component is written in, then in the file of the
component that called that one, and so on up to your plan; a file imported whole
(`import … as`) looks only in itself. So a library can leave one component for you to write.

**A diagnostic raised inside an imported body names its file.** Its `span` is
measured in *that* module, so `Diagnostic.file` says which one, and
`archlang fix` **refuses** to apply a fix whose edits belong to another file — it
tells you where the real edit goes instead of splicing foreign offsets into
the importer.

See [`examples/museum-wing.arch`](../examples/museum-wing.arch) (the wing, a
complete plan in its own right) and
[`examples/museum-wings.arch`](../examples/museum-wings.arch) (the building that
places it twice, once mirrored).

## Control flow

`for`, `if`, and `while` **expand** into the element stream while the drawing is
built — there is no runtime. Each block is its own scope.

```
for i in 0..COUNT {
  let x = i * W
  room at (x, 0) size W x H label "Unit {i + 1}"
}

if rooms > 1 {
  wall partition thickness 100 { (W, 0) (W, H) }
} else {
  furniture sofa at (300, 300) size 2000x900
}

let i = 0
while i < COUNT {
  column at (i * 600, 0) size 300x300
  i = i + 1                       # progress (see Reassignment)
}
```

- `for x in <array|range>` binds `x` for each item, in order.
- `if <cond> { … } [else { … }]` expands one branch; the condition must be a
  boolean.
- `while <cond> { … }` repeats until the condition is false; it is capped at
  10,000 iterations (a runaway loop is reported, not hung). Separately, one storey
  (or the plan, when it has no `level`) may expand at most 5,000 elements: past that
  `E_ELEMENT_LIMIT` is raised once and expansion stops, so a `while` that creates
  elements without ever finishing reports `E_ELEMENT_LIMIT`, not `E_WHILE_LIMIT`.
  Likewise `W_ROOM_OVERLAP` lists the first 200 overlapping room pairs and then one
  summary warning counting the rest.
- Two budgets hold what those per-loop and per-storey caps multiply. Evaluation as a
  whole (every storey, component and import together) is held to 5,000,000 steps,
  where a step is an expression evaluated, a statement run, a loop iteration, a value
  or character produced (charged before it is built), a binding copied, a diagnostic
  raised, a pair of a polygon ring's edges tested, a few edges read when two polygon
  or round rooms have overlapping boxes, or a distance tested to cut a `retaining` wall's
  soil band at an arc corner: loops nested in loops, a recursion that
  calls itself twice, a string that doubles, a polygon of thousands of vertices, or many
  polygon or round rooms whose boxes overlap stop with `E_STEP_LIMIT` at the statement
  or the pair of rooms or the wall that crossed the budget, in about a second or two. And before
  anything is drawn, `compile` estimates the drawing over every
  storey (an upper bound per kind: a room 3 primitives, 4 with a floor finish and 2 more
  for a leader's line and dot when it is named and its label is not pinned; a door 5; a run one or two lines
  per tread, a fixture its own symbol, plus one per point of each outline and what
  `dims auto`, the axes and the tables add): past 300,000 the plan is
  `E_DRAWING_LIMIT`, which keeps the largest drawing under about 0.35 GB of memory.
  While it draws, `compile` also counts, each storey on its own and before the work, what
  the estimate cannot see: joining the walls, at most 24,585,000 units a storey (a unit is a read
  of an edge near a probe; each edge a containment test walks is an eighth of one, each group of
  coincident edges read forty, each edge indexed the larger of forty and the index cells it
  fills, charged before it is inserted, and each opening's cut the cells it fills in the index of
  cuts past forty for each of its edges, charged before any cut is inserted), placing the opening tags, at
  most 2,960,000 tests a storey, and cutting the walls where they cross, at most 3,374,000 units
  a storey. Each edge costs one unit plus one for each index cell it fills after the first. Arcs
  with identical bounding boxes share those extra cells. If an arc would fill more cells than there
  are edges, the splitter keeps it in a list and checks for a shared cell once per pair instead.
  Each pair of boxes tested costs an eighth of a unit, rounded up per edge. Each pair that meets
  costs one more unit and each new split inside an arc costs five. A query also pays an eighth
  per cell, key or entry it reads beyond its own cells, rounded up per query. This includes reads
  of the separate list and the checks a listed arc makes. An arc walking its own cells pays that
  rate for every bucket entry it reads, including repeats. A straight edge pays no extra for those
  visits. The splitter charges before each operation. Each count is also summed over every storey, at most
  34,942,000 units, 2,960,000 tests and 3,374,000 units a plan. Each cap is at least ten times the largest storey, or
  the largest whole plan, of the shipped examples and the tests' plans; past one, the plan is
  `E_DRAWING_LIMIT` at the plan header, naming the storey being drawn when it ran out (and, past the
  plan's total, what the storeys before it counted), and nothing is drawn. Only constructed inputs reach them: walls stacked
  a millimetre apart by the hundred, one wall traced through about 5,000 or more points (the work
  grows with the points, whatever the shape; draw a long curved wall as an `arc`), hundreds of
  windows at one spot, hundreds of openings tens of metres wide among narrow ones (the narrow ones
  set the cell of the index of cuts, and a wide cut fills thousands), or tens of long walls crossing walls a millimetre thick and long. A site of
  1,409 walls (a 120 m boundary, a 400-point curved wall, a 25 by 25 grid of 4 m bays and 100
  diagonal 80 m walls) counts under a third of the splitting cap.
  `describe` draws nothing and is held by none of these. `lint` draws a storey only for its
  annotation rules, and that drawing is held to the same caps, the storeys of one run summed: past
  one, those rules skip the storey (`annotation-budget` in its coverage) and nothing is drawn. It is
  also held to the room labels' relocation, at most 147,002,000 reads a storey and 742,112,000 a run (a
  read is one test of a box, a cell or a floor edge, charged before it is made; finding where a label stands on a
  polygon, and indexing the walls and lines it keeps off, is bounded work too), as `compile` is,
  which is never refused by it: past either cap `compile` stops moving labels, leaves each label it
  had not moved where it is drawn without the move, stands a polygon's label it had not placed at the
  polygon's centroid (and leaves out a piece's that does not fit there), draws the plan and warns `W_LABEL_LIMIT` at the
  plan header for each storey where it stopped, while `lint` skips those rules there. 2,000 small rooms
  whose long names bury one another would spend about 470,000,000; no shipped example spends 550,000 a
  storey. Every shipped
  example spends at most a hundredth of the step limit and is estimated at under a tenth of
  the drawing limit; a 24-storey tower of 200 flats a floor is estimated at about 108,000.

**`while` is deprecated** (`W_WHILE_DEPRECATED`) and will be removed in a
future major version: it is the one construct that needs a reassignment to
make progress, and `for x in a..b` covers every counted loop `while` is used
for. It still parses, compiles and renders exactly as before — `compile()`
never offers a fix for it. The canonical shape above — `let i = 0`
immediately before `while i < COUNT { …; i = i + 1 }`, with no other
reassignment in the body — has a fix **`archlang fix` proves and applies**,
rewriting it to the equivalent, and equally shorter, range form:

```
for i in 0..COUNT {
  column at (i * 600, 0) size 300x300
}
```

The fix is proved ONLY against this file's own expansion (same SVG,
`describe()` and `lint()`) — a body that merely looks like this shape, but
calls a component reading or writing `i`, that never actually ran (inside a
component this file never instantiates, or a dead `if` branch), or a loop
that runs past `while`'s 10,000-iteration cap, is left as a warning with no fix.
A proven fix at plan level is `machine-applicable`; one inside a `component`
is `maybe-incorrect` and needs `archlang fix --unsafe`, since the proof cannot
see how an IMPORTER instantiates it. Anything that does not fit the shape at
all (a decrementing counter, a second reassignment, a condition other than
`<`) needs a hand rewrite.

### Re-roll repetition into a loop — `archlang reroll`

Three units written out by hand, at x = 0, 4000, 8000, is exactly what a `for`
loop already expresses — and `archlang reroll` finds the repetition and offers the
loop, proven equivalent (twin-compiled: no new diagnostic, byte-identical SVG on
every storey, matching `describe()`/`lint()`) before it is ever suggested. It
never rewrites silently (ADR 0005) — run it, review the suggestion, then apply.

```arch static
room at (0, 0) size 4000x5000 label "Studio"
room at (4000, 0) size 4000x5000 label "Studio"
room at (8000, 0) size 4000x5000 label "Studio"
```

`archlang reroll plan.arch` offers:

```arch static
for i in 0..3 {
  room at (i * 4000, 0) size 4000x5000 label "Studio"
}
```

It looks for ≥3 CONSECUTIVE statements — in the plan body, a component, a
`for`/`if`/`while` body, a `level`, or a `zone` — with the same kind and
structure, where every differing slot is a numeric literal in an EXACT
arithmetic progression (`vals[0] + j*d === vals[j]`, not merely equal once
rounded for display — everything else, including a label string, must match
exactly, and no `#` comment may fall inside the run or trail its last
statement) and none carries an explicit `id=` (an id can't be generated inside
a loop). `archlang reroll plan.arch --json` prints each candidate as
`{ span, replacement, count, loopVar, tokensBefore, tokensAfter }`; `--write`
applies every non-overlapping suggestion and re-verifies the COMBINED result's
compiled SVG is byte-identical to the original before writing — `{ ok, wrote,
target, applied, skipped }`, the same `wrote`/`target` names `archlang fix` uses.
There is no `--dry-run`/`--backup`: every suggestion is already proven
byte-for-byte equivalent before it is offered, so a failed re-verify simply
writes nothing.
The search is bounded: proving costs about one compile of the plan per candidate,
and on a large plan with many runs it stops once a fixed step budget is spent, offering
the loops proven so far. In the API, `rerollChecked()` returns
`{ suggestions, complete }`, where `complete` is `false` when it stopped early; on a
plan that does not parse or carries an error it offers nothing and also returns
`diagnostics`, the plan's error diagnostics.
See `archlang help reroll`.

## Built-in functions

A frozen set of pure helpers is always in scope (a `let` of the same name
shadows one):

| Function | Result |
|----------|--------|
| `min(a, b, …)` / `max(a, b, …)` | smallest / largest number |
| `abs(x)` | absolute value |
| `sqrt(x)` | square root (negative input is an error) |
| `floor(x)` / `ceil(x)` / `round(x)` | rounding; `round` sends a half toward +∞ (`round(2.5)` is `3`, `round(-2.5)` is `-2`), unlike the `grid` snap and printed numbers, which send it away from zero |
| `len(x)` | length of an array or string |
| `str(x)` | value rendered as a string |

```
column at (max(0, x - GAP), 0) size 300x300
room at (0,0) size 1000x1000 label "Room {floor(area / 1000000)} m²"
```

## Set rules

`set <kind>(attr: value, …)` overrides the default for subsequent elements of
that kind, scoped to the enclosing block. An attribute the element states
explicitly always wins.

```
set door(swing: out)             # later doors swing out…
door at (1000, 0) width 800      # → out
door at (3000, 0) width 800 swing in   # explicit → in
```

`set` reads two keys, both a door's: `swing` (`in`/`out`) and `hinge` (`left`/`right`). It does not
take `inward`/`outward`. Any other key does nothing (`set furniture(rotate: 90)`,
`set dim(offset: 900)`, `set door(head: 2400)`), and so does any other value written out for these
two (`swing: inward`, `swing: "inward"`, `hinge: 1`). Each warns with
[`W_SET_VALUE_WORD`](error-codes.md#w_set_value_word); write the value on each element. A value worked
out from a name (`swing: "{S}"`) is not checked.

**Across an `import`**, a component starts from the `set` rules at the top level of the file it is
written in, so a door in it opens as it does when that file is compiled alone:

- A component imported by name reads them as they stand at the end of its file, wherever the plan
  places it. One that a whole-file component (`import … as`) places reads them as they stand at
  that `place`, as in the file itself.
- They win over the importing plan's `set`, key by key. A key the module's file does not set still
  comes from the importing plan's `set`: with `set door(hinge: right)` in the plan, an imported
  door that states no `hinge`, in a file that sets none, is hinged right. A value no element reads
  (`set door(swing: inward)`) counts as not set.
- A `set` in the component's own body, and an attribute on the element, win over both.
- A module's `set` never reaches the importing plan's own elements or components, also where a
  component of the module calls one of them, nor those of another module it does not import.
- A module's `set` runs before the first of its components expands, and counts toward the evaluation
  budget (`E_STEP_LIMIT`). A key no element reads is not evaluated. A value written out runs nothing
  else; one that reads a name (`set door(swing: "{S}")`) runs the module's plan-level `let`s, so one of them that
  fails is reported even if the component does not use it.

## Elements

**Expected warnings.** Write `expect <CODE> reason "…"` immediately before one
element in the same block. The quoted reason must contain a non-whitespace character.
For example, put `expect W_ROOM_TOO_SMALL reason "Meter cupboard"` before a small
room. The [warning stays in the report by default](analysis.md#expected-warnings).
The [error catalogue](error-codes.md) lists which elements can take each code.
An element whose warnings are all meant takes up to four prefixes, one for each code.
The same code twice, a fifth prefix, a group such as `walls from rooms`, a code for a
different kind of element or a `correctness` warning is a source error. A room inside a `strip` and an
`open` or `between` clause inside `walls from rooms` cannot take a prefix.
Write a standalone element to attach an expectation.

**Clause order.** In `room`, `furniture`, `door`, `window`, `opening` and `outdoor` (and a room
inside a `strip`), the clauses after the placement come in any order, each at most once. So
`furniture bed at (500,500) rotate 90 label "Bed" size 1500x2000` is the same piece as the line
written in the order the grammar lines below show. The words that belong to the placement stay with
it, in the order those lines show: `align` and `gap` after `right-of a`, `flush` and `inset` after
`anchor top`, `segment`, `offset` and `side` after `against wall w`. A clause written twice is
[`E_DUP_CLAUSE`](error-codes.md#e_dup_clause). An `id=` may also follow the kind word
(`furniture bed id=b1 …`, `door double id=d1 …`, `wall exterior id=w1 …`). A `door`'s or
`window`'s kind word may instead come among its clauses on the same line
(`door on w1 at 50% width 900 sliding`), once: it is the door the kind after `door` gives, and
`archlang fmt` moves it there. A kind word that starts a line begins the next statement. Out of that order, a
clause word followed by `=` or `(` starts a statement of its own (`size = 3`, `rotate(1)`), as it
always did: write a parenthesised value (`rotate (90)`) in the order shown, or drop the parentheses.

### Wall

```
wall <kind> thickness <mm> [material <name> [scale <n>] [angle <deg>]] { (x,y) (x,y) … [close] }
wall id=<id> <kind> thickness <mm> [material <name> …] { … }
wall [id=<id>] <kind> thickness <mm> [other head clauses] face left|right { (x,y) (x,y) }
```

A polyline of ≥2 points, drawn with the given thickness and a poché hatch.
With at least three points, `close` connects the last point back to the first.
On a two-point wall it adds no segment, even when the wall is an arc.
To draw the straight return across the arc, write the first point again after the arc.
`<kind>` is a free label (e.g. `exterior`, `partition`).

The points you write follow the wall's centreline. Check each end separately.

- A **free end** stops at the point you wrote, square across the wall (along the radius for a curve).
- A **joined end** extends half the wall's own thickness past that point, with the edges
  shaped to fit at a corner.

Imagine all the ends with that extra piece in place. If it touches another wall on the same
storey, it stays. This closes gaps at corners and T-junctions.
[See both ends side by side](../docs-site/guide.md#where-a-wall-ends).

The extra piece can touch a wall's side, a bend, a curve, another end's extra piece or
another part of the same wall. On the same storey, a gap of up to 0.015 mm between the
extra piece and the wall counts as contact. Columns and duplicate walls don't count.
A wall written with [`face`](#a-wall-against-another-wall) has one exception: where the extra
piece touches only a wall its own side already stands against, the end is free.

Two walls that meet end to end on a straight line make no corner. Both ends stay square
and each extends half its own thickness past the meeting point.

Where exactly two straight ends form a corner, ArchLang joins the outside edges to each
other and the inside edges to each other, just like a bend in one wall. At a right angle
between equally thick walls, each extends exactly half its thickness past the point.
If the thicknesses differ at a right angle, the thicker wall stops at the thinner wall's
outside edge. Very sharp corners are bevelled. If either wall is
[too short for this join](adr/0027-net-internal-area.md#corners-of-two-walls-owner-ruling-2026-12-23),
both ends stay square.

An end also keeps the extra piece if it overlaps an exterior wall on the storey immediately
below. Just touching that wall is not enough. A demolished wall can meet a standing wall,
but a standing wall ignores demolished walls. If a demolished wall continues straight from
a standing wall's free end, its dashes start at that point.

ArchLang joins straight, angled and curved walls in one pass. Corners, T-junctions and
crossings have one outline with no seams inside. Where walls share a centreline, the thicker
wall covers the thinner one along the overlap. The geometry is closed-form and built in,
so installing other software cannot change the drawing.

**Writing a measured face.** Normally the points trace the centreline. If you measured
one face, put `face left` or `face right` last before the brace, on the same line as
the preceding value. Walk from the first point to the second. On a run going right
(→), the left face is above the axis, as for `retaining left` and `swing out`.
Furniture's `against wall … side left` is below that run. Reverse the walk and swap
the side to keep the same edge. A rotation or mirror under `place` carries the
resolved wall with it. `transform --scale` keeps wall thickness fixed, so it
refuses `face` walls until you write them by their centrelines.

Here the four outside measurements are 7520 by 8000 mm. The last two runs walk
against a clockwise circuit, so their outside is on the right.

```arch
plan "Haus" {
  units mm
  dims auto walls
  wall id=topwall exterior thickness 720 face left { (0,0) (7520,0) }
  wall id=eastwall exterior thickness 660 face left { (7520,0) (7520,8000) }
  wall id=bottomwall exterior thickness 720 face right { (0,8000) (7520,8000) }
  wall id=westwall exterior thickness 720 face right { (0,0) (0,8000) }
  window on topwall at 50% width 700
}
```

The top axis lies at y = 360. The east axis lies at x = 7190, half of 660 back
from the east face. Both go to (7190,360). Check the signed points with
`archlang describe house.arch --json --facts walls`. The top centreline starts
at (360,360), so the window centre is at x = 3775. Opening offsets and percentages
use that centreline. Plan JSON exports it too, with the measured run beside it where
centrelines cannot say how a `face` wall ends. Formatting preserves the measured face.

- Write one side and exactly two distinct points on a horizontal or vertical line.
  Extra points, `arc`, `close`, `between` and `around` are incompatible with `face`
  (`E_WALL_FACE`). If half the snapped thickness falls between grid lines, use a
  finer grid (`E_WALL_FACE_GRID`). For 210 mm, use `grid 5` instead of `grid 10`.
- In the same resolution group, two perpendicular ends at exactly the same snapped
  face point meet at the intersection of the offset lines. Both faces must be inside
  or both outside. Demolished walls pair separately. A third end, a reversal, a
  collapsed run or another wall that spoils the corner gives `E_WALL_FACE_CORNER`.
  Straight continuations must keep the material on one side. When two measured
  runs change thickness at a shared point, the opposite face steps there too.
  For example, if a 720 mm wall continues as a 450 mm wall at (5000,0), the
  thick part ends at x = 5000. The axes remain 135 mm apart. A transverse
  wall at the joint keeps the usual corner or crossing treatment.
  If a 100 mm partition crosses at x = 5000, the thick end reaches x = 5360.
  Its projection of 310 mm past the partition's far face at x = 5050 gives
  `W_WALL_FACE_OVERRUN`. The thinner continuation leaves that end exposed.
  With the grid off, move the shared endpoint of **both** measured walls to
  (4999.99,0) to stop the projection. Leave the crossing partition in place.
- A centreline endpoint or the middle of a run never requests a face corner.
  Starting the east face at (7520,1) leaves the top end unpaired. Its cap reaches
  x = 7880, 360 mm beyond the east face. `W_WALL_FACE_OVERRUN` reports the projection
  and keeps it. Its hint gives the common vertex (7520,0). Start the east face there.
  For a placed component the message uses storey coordinates. The hint identifies
  the component coordinates to edit in its definition.

#### A wall against another wall

A lining or a boxed-out front stands with its side against another wall. Written with
`face`, it stops at the points you wrote. Here the 160 mm lining stands against the east
wall. It starts exactly at y = 2000, and its other end still joins the bottom wall.

```arch
plan "Lining" {
  units mm
  dims auto walls
  wall id=east exterior thickness 400 face left { (4000,0) (4000,4000) }
  wall id=bottom exterior thickness 400 face right { (0,4000) (4000,4000) }
  wall id=lining partition thickness 160 material tile face left { (3600,2000) (3600,3600) }
}
```

Each end is checked separately. An end that runs into a third wall, or into the
other leg where the wall beside it turns, still joins it. Written by its centreline, a lining extends half its
thickness past both points, as any wall that touches another does.

A wall drawn into the one beside it by more than a few hundredths of a millimetre doesn't
stand against it: the two are joined as before. So is an end of an upstairs lining that
stands over an exterior wall of the storey below, where that wall is thick enough to reach
under it. That end extends half the lining's thickness.

#### Materials and the other clauses

**Materials** select the hatch pattern: `poche` (default), `concrete`, `brick`,
`insulation`, `tile`, `none`. An unknown material warns and uses the default.
Hatches are **data-driven**: the SVG emits a tiled `<pattern>` and the DXF a real
`HATCH` entity with its pattern's definition lines, repeating where the SVG's tile does. The PDF draws the SVG's
own patterns on every page with a hatched wall whose material, `scale` or `angle` is not the default. On any
other page it fills the walls with one colour. The wall patterns of a PDF page have a limit. A material past it
is drawn plain, and `W_PDF_PATTERN_DENSE` names it. Optionally tune the hatch with `scale <n>` (tile-size multiplier,
default 1; its drawn tile must stay inside the [modelling range](#modelling-range)) and
`angle <deg>` (extra rotation, default 0):

```
wall exterior thickness 250 material brick { … }
wall exterior thickness 250 material brick scale 1.5 angle 30 { … }
```

**Status** (for a remodel): `status existing|demolish|new`, after `height` and before the
points or the pairwise form, says what becomes of the wall; `walls from rooms … partition <mm>
status <s>` gives every wall the statement derives the same status. Absent, a wall is
`existing`, and a `new` wall is a wall like any other in every fact (it is drawn solid, below). No fact reads a `demolish` wall: it
encloses nothing, hosts nothing (a door, window or opening in it is
`E_OPENING_ON_DEMOLISHED_WALL`), backs no furniture (a piece `against wall <id>` naming it, or
`against <room>.<edge>` where it is the only wall on the edge, is
`E_FURN_AGAINST_DEMOLISHED_WALL`; `against wall <category>` names only the walls that stay) and
counts in no net area, and where it stood between two
rooms the access graph, circulation and the reachability rules join them across its run, a curved
one too, as wide as the walls that stay leave it: a standing wall on the old line, or crossing it,
closes the stretch between its faces. The wall joins two rooms only where one stands on each of its
faces: with a new partition a little beside the old line, both faces are in one room and nothing is
joined. Demolished walls end to end on one line are one passage however they were drawn, and so is
an old doorway between two of them.
`describe --json` adds `wall_status` (the count by status and each wall's status) only on a
storey that writes one; Plan JSON carries `status` on a wall and on `walls_from_rooms`.

**Drawing a remodel.** A `demolish` wall is drawn as a dashed outline with no poché, beneath
the walls that stay, so its dashes stop at the face of a standing wall it ran into; the
standing walls are drawn as the plan after the demolition has them. A `new` wall is filled solid
in the wall pen, whatever its material, so it reads at a glance against the existing walls' lighter
hatched poché, in every theme and in `mono` print. Where a new and an existing wall of the same
thickness meet, the junction goes by their geometry: at a square T the wall that runs through draws
whole and the other stops at its face, and two walls meeting end to end in line each draw their own
length. A T at another angle, or an L, is shared as any two walls' junction is.
An `open between` of a `walls from rooms … status demolish` statement goes with its
wall: the dashed outline keeps the gap it cut (the wall as it stands before the works), and no
opening is drawn there. The sheet measures the plan after the demolition: the `schedule rooms` NET AREA and
TOTAL count no demolished wall, `dims auto` dimensions none (no chain tick, radius or thickness
figure), so a chain sits against the facade that stays and may cross the dashes of a porch to be
demolished in front of it, and `--overlay circulation` walks across where one stood. On a `paper`
sheet the building to fit is the walls that stay; an auto-fitted scale also keeps the dashes on the
paper, and at a written scale dashes that run past it are `W_DRAWING_OVERFLOW`. The
`legend` adds a `demolished` row (a dashed swatch) when a wall is demolished, and a `new` row (a
solid swatch) when a wall is new, each in the walls' pen; a new wall's material gets no row of its
own, since it is not drawn. In DXF a `demolish` wall is on `A-WALL-DEMO` and a `new`
wall is on `A-WALL-NEWW`. A new wall uses a `SOLID` hatch for `material poche`, `material none`
or no material. Other materials use their own patterns (`ANSI32` for `brick`). An `existing`
wall or one with no status stays on `A-WALL-EXTR` or `A-WALL-INTR`.
`examples/remodel.arch` is a whole flat drawn this way.

```arch static
wall id=shell exterior thickness 250 { (0,0) (8000,0) (8000,5000) (0,5000) close }
wall id=x_kitchen partition thickness 100 status demolish { (3000,0) (3000,5000) }
wall id=n_study partition thickness 100 status new { (6000,0) (6000,5000) }
```

**Retaining** (an annotation) marks which face of the wall touches earth. Write `retaining left|right`
before the points, either before or after `status`. The formatter puts `status` first.
Read the side as you walk from the first
point toward the next. A door's `swing in` opens to the right. The page's y axis points down, so on
a wall drawn from left to right, `retaining right` draws a soil band below the wall and
`retaining left` draws it above. A `status demolish` wall no longer holds back earth, so it has no
band, but `describe` still lists its side.

A missing side or a word other than `left` or `right` gives `E_RETAINING_SIDE`. A marker on a
`between` or `around` wall gives the same error because the rooms determine the wall's direction.
Write the wall by its points instead. The compiler does not check the wall's structure or
retaining capacity, and no lint rule reads the marker.

The band runs along the marked face and is one wall thickness wide (from half a thickness to 1.5
thicknesses off the centreline). It has the `soil` pattern over the soil tint. Each wall edge,
straight or curved, has at most one band. On the inside of a corner (where the wall turns toward
the earth) the two bands stop where they are as far from both edges, the mitre between two straight
edges, however sharp the corner short of an exact 180° return (below), so neither reaches onto the
other edge's earth-free side. A straight edge too short for its band to reach past the corner
draws none, and an edge, straight or arc, whose two corner cuts
close its band off short of the outer offset ends the band in a point. Where an arc meets another edge at a sharp inside corner
and the bands' outer edges cannot be joined, each band is cut along its edge where the other edge
becomes the nearer, so both still end where they are as far from both edges, narrowing to a point
where the corner leaves no more room; an edge whose band such a corner leaves no room for draws
none. Where a wall's own edges touch or come close, a band cut this way can be broken along its
edge, and only its first unbroken stretch from the edge's start draws, however short: on
`(13155.697,4788.282) (14000,0) arc (-13155.697,-4788.282) radius 14000 cw major`, 200 thick,
`retaining right`, whose first point lies on its own arc, the arc's band draws a 0.004 m² sliver
beside the corner and nothing along the 44 m of arc past the point where the two edges touch. Where
two edges' bodies overlap, a band cut this way keeps to the points nearer its own edge, but those can
lie on the other edge's earth-free side: on `(0,0) (4000,0) arc (3000,20) radius 600 cw`, 200 thick,
`retaining right`, whose arc ends 20 mm off the first edge's centreline, the first edge's band reaches
221 mm off the arc's centreline on the arc's earth-free side. The input is degenerate and raises no
diagnostic. Each distance that cut tests is one step of the
evaluation budget, charged once per wall however often the band is read, in `describe` and `lint`
too, so a plan of very many such corners can stop with `E_STEP_LIMIT` at a wall. On the outside, two straight edges share the mitre when it stays within the
mitre limit; every other end is cut square to its edge (radially on an arc). A wall that doubles
back on itself, such as `(0,0) (4000,0) (1000,0)`, is degenerate input: no diagnostic is raised,
and along the shared stretch the returning edge's square-cut band falls on the first edge's
earth-free side, reaching 1.5 thicknesses off the centreline. A turn into the earth just short of
such a return draws no band instead: the mitre stands half a thickness times the cotangent of half the
angle between the edges back along each, so on `(0,0) (4000,0) (1000,10)`, 200 thick, `retaining right`
(the edges 0.19° apart) it stands 60 m back and closes off both bands. The drawing jumps within 10 mm:
`(1000,0)` draws both bands as above, and `(1000,-10)`, turning out of the earth, draws both, cut
square. A corner's cut reads only the two
edges that meet there, each as if it ran on past its far end: past an edge shorter than the band is
wide, the edge after it is not read, so the band before can reach onto that edge's earth-free side,
or stop short of where it is the nearer. A wall that crosses itself has no one earth side where it
crosses; each edge's band keeps to its own edge's side, so near the crossing one band lies on the
other edge's earth-free side. On an arc the fill follows the curve by chords short enough that none
sags more than half a thickness, so it does not pass the wall's centreline, up to 4096 chords an arc;
past that (a radius over about 1.7 million thicknesses on a full circle) the fill may sag past the
centreline. The outline follows the true arcs, so the soil pattern can differ from it by up to half
a thickness: where the band faces the arc's centre, the pattern reaches past the outline's outer arc
and leaves a strip inside its inner arc bare; facing away, it stops short of the outer arc and reaches
into the wall. At radius 100 m, 200 thick, over 60°, the difference is 95 mm. Each chord a long, flat
arc needs beyond the usual ones is 16 steps of the evaluation budget, and each point of a band's fill
counts toward the drawing budget (`E_DRAWING_LIMIT`). The band has no legend row, and nothing about it
comes from `terrain`: its place and width come only from the wall and the side. SVG, PDF and DXF
draw the same outline and the soil pattern in it (in the PDF as the SVG's own pattern, in a DXF on
`L-PLNT` with a `HATCH` of the soil pattern, as an `outdoor soil` surface is). It widens the wall's extent, so a plan with no `paper` grows its page to
hold it, and on a sheet it counts toward whether the drawing fits (`describe().sheet.drawing_fits`,
`W_DRAWING_OVERFLOW`). `describe --json` lists each marked wall of a storey under `retaining`
(`{ "id", "side" }`, in the order `describe` lists the storey's walls, as `wall_status` does: a placed component's
walls first, then the storey's own in source order); a wall of a component placed with `mirror` reports the
mirrored side, since the earth stays on the same face, and the band mirrors with the wall. Plan JSON has no field for it and lists it
under `dropped` as `wall retaining`.

```arch static
wall id=terrace garden thickness 300 retaining right { (0,0) (8000,0) }   # earth below, on the page
```

**Load-bearing** (an annotation): the bare word `load_bearing` marks a wall the author considers
load-bearing. It may stand between the head clauses (`material`, `height`, `status`, `retaining`),
before the first or after the last, once; a second one is `E_DUP_CLAUSE`, and `loadbearing` or
`load-bearing` is a parse error that names the spelling. It is an annotation, not a structural
check, and it does not say the wall really carries load: the compiler infers nothing from it,
`describe` does not list it, and no lint rule or `keep` reads it. A marked wall draws a core band
along its centreline: a clear casing 0.6 of the thickness wide with a core 0.28 wide in the wall
pen, over the wall's own hatch or a `status new` wall's solid fill. The band is the wall's own
shape, narrower: it turns the wall's corners, follows an arc as an arc, ends as the wall ends (at a
corner with any wall, annotated or not, on the wall's own end face drawn in by the band's share) and
is cut by every opening that cuts the wall, one carried by another wall on the same line included.
It never leaves its own wall's fill.
A `status demolish` wall draws the core alone, inside its dashed outline and under every wall that
stands, so a wall built on the same line does not look annotated. With a `legend`, the table gains
one row, `load-bearing (annotation only)`, when a band is drawn; `sheet text { load_bearing "…" }`
rewords it. SVG and PDF draw the band. A DXF does not, and by default files the wall on the layer it
always had; `toDxf(scene, { loadBearingLayer: true })` files each marked wall on `A-WALL-LOAD`
(`A-WALL-LOAD-NEWW` or `A-WALL-LOAD-DEMO` beside a `status`), declared only when used. That layer
records the author's annotation; it is no structural finding. `walls from rooms` takes no such
word: write the wall you mean as a `wall` (by its points, `between` or `around`). Plan JSON has no
field for it and lists it under `dropped` as `wall load_bearing`. The band is joined as the walls
are, and that work counts toward the drawing budget (`E_DRAWING_LIMIT`).

```arch static
wall id=spine partition thickness 200 load_bearing { (4500,0) (4500,6000) }   # the author's note; nothing is checked
```

### Walls from rooms

```
walls from rooms exterior <mm> partition <mm> [{
  except <room> …
  open [id=<name>] between <A> and <B> [width <mm>]
  between <A> and <B> thickness <mm>
}]
```

One statement derives every wall of the plan (or of the `component` it is written in) from
the rooms written beside it ([ADR 0028](adr/0028-rooms-primary-derived-walls.md) §3): an
**exterior ring** on the outline of their union and a **partition** on every edge two rooms
share. A shared edge with no wall, a room past the shell and walled floor that belongs to no
room cannot be written this way: the walls follow the rooms.

```arch
plan "Two rooms" {
  units mm
  room id=living at (0,0) size 4000x3000 label "Living" uses living
  room id=bed at (4000,0) size 3000x3000 label "Bedroom" uses bedroom
  walls from rooms exterior 200 partition 100
  door at (3000, 3000) width 900 wall exterior hinge left swing in
  door at (4000, 1500) width 800 wall partition hinge left swing in
}
```

**The rooms must tile one connected floor, exactly.** Every decision is made on the resolved
coordinates with no tolerance. A plan with decimal sizes that does not compile is read once more with its
lengths as exact decimals, to a millionth of a millimetre, so rooms placed `left-of` or `above` one another
meet as they do `right-of` and `below`. A length that is no such decimal, such as `10000 / 3`, takes no part
in that. In that second reading all arithmetic is decimal, so `0.1 + 0.2 == 0.3` is true there and false in the
first: an error elsewhere in such a plan can turn a branch that tests a sum. Each failure refuses, naming the rooms:

| Condition | Code |
|---|---|
| A `circle` room, or a `polygon` with an edge neither horizontal nor vertical, in the set | `E_ROOM_NOT_RECTANGLE` (leave it out with `except` if other rooms remain, and draw its walls by hand) |
| Two rooms overlap | `E_ROOMS_OVERLAP` |
| Two parts, rooms touching only at a corner, or a hole (a corridor left as the leftover) | `E_ROOMS_NOT_TILING` |
| A shared edge shorter than the partition is thick | `E_PARTITION_TOO_SHORT` |
| A second statement in the same plan or component | `E_WALLS_FROM_ROOMS_DUP` |
| `except` names no room written beside it | `E_WALL_BETWEEN_ROOM` |
| A pair clause names a room not written beside it, a `circle` room, a `polygon` with an edge neither horizontal nor vertical, or an excepted room (on the name) | `E_WALL_BETWEEN_ROOM` |
| `open between` names a pair that shares several edges (the hint quotes the `opening` for each) | `E_OPENING_HOST_AMBIGUOUS` |
| A pair clause names two rooms that share no edge | `E_WALL_BETWEEN_NOT_ADJACENT` |
| One pair named by two clauses (in either order of the rooms) | `E_WALL_BETWEEN_DUP` |
| An authored wall on an edge declared `open`, or a door, window or opening hosted by position on the voided span | `E_WALL_BETWEEN_OPEN` |
| An `open` width larger than the clear span, or no clear span at all | `E_WALL_BETWEEN_WIDTH` |
| A clause thickness or width that is not positive | `E_WALL_THICKNESS` / `E_OPENING_WIDTH` |
| No room to derive from (none written, or every one excepted) | `E_WALLS_FROM_NO_ROOMS` |
| An authored wall beside it takes the id `exterior` (the derived ring's name) | `E_WALL_ID_RESERVED` |
| What it would derive (authored walls on its lines split the runs) passes the element budget | `E_ELEMENT_LIMIT` |

To make a courtyard, cover the entire hole exactly, out to the wall centrelines, with
`outdoor` surfaces in the same plan or component. Every edge of each surface must be horizontal or vertical. A surface
with even one slanted edge does not count toward coverage, so two triangles that fill
a square still leave it uncovered. Use a rectangle or split the square into rectangles.
The courtyard gets an inner exterior ring. A `void` with horizontal and vertical edges
that covers the hole exactly leaves it open without a wall. A 1 mm jog in the outline
is a legal tiling, and the ring follows it.

**An L is one room.** A `room polygon` whose every edge is horizontal or vertical joins the set
and stays one room, with one stamp and one area. Where it wraps another room the two share
several edges: each is its own partition, listed in `derived_walls[]` as `liv|bed`, `liv|bed#2`,
…, numbered by start point, smallest `y`, then `x`. `between … thickness` sets all of them, and
a door needs a [position that picks one](#openings-by-relation).

**Hosting.** A derived wall has no id an author can type, so openings reach it by the rooms
([`between <A> and <B>`, `on <room>.<edge>`](#openings-by-relation)), by position
(`at (x,y)`, the nearest wall) or by category (`wall exterior`, `wall partition`,
`on exterior at <pos>` when the ring is the only exterior wall). Lint names a derived wall by
its relation (`the partition between "living" and "bed"`), never by an id.

**Direction**, which `hinge`, `swing in|out`, `at <pos>` and `segment <n>` read: the outer ring
starts at its vertex with the smallest `y`, then `x`, and runs clockwise on the page (first
along `+x`); a courtyard ring starts the same way and runs counter-clockwise (first along `+y`),
so `swing in` opens into the building on both; a partition runs from its end with the smaller
`y`, then `x`.

**With authored walls.** An authored straight wall lying exactly on a derived line, overlapping
it, replaces the derived wall over that span: the author's thickness and material win, and
the rest of the derived run stays. A wall 1 mm off the line is kept beside the derived set.
Every replaced span is reported in `describe --json`'s `derived_walls[]`, with the id of the
wall that took it (`dropped[].by`).

**Facts.** `describe --json` gains `derived_walls[]` (one row per derived wall: its internal
name, the rooms of a partition, the spans an authored wall took) and a `freedom.walls`
count, both only on a storey that derived a wall. Plan JSON carries the statement as
`walls_from_rooms`, never the walls it derives. A plan whose `place`d component holds the
statement carries the component too, in `components`/`instances` (see
[Placing instances](#placing-instances--place-v122), "Plan JSON"); the plans that record
cannot hold (a nested `place`, an imported component) are refused (`E_JSON_DERIVED_IN_INSTANCE`)
rather than lose those walls.
A `place`d component derives its own walls in its own frame; a root statement sees only the
root's rooms.

**Pair clauses.** Each clause names two rooms that share an edge, in either order; a pair
takes one clause, and every refusal of a clause points at it.

- `between <A> and <B> thickness <t>` gives that one partition its own thickness, judged as a
  wall's is. An authored wall on the same edge still replaces it.
- `open between <A> and <B>` makes the two rooms one open-plan space along their shared edge.
  The partition is still derived and listed in `derived_walls[]`; a leaf-less **opening**
  voids it across its **clear span**: the edge less, at each end, half the thickness of the
  thickest wall that stays meeting it there (a `status demolish` one leaves no pier, unless the
  statement is `status demolish` too), so each jamb lies on a meeting wall's face (no nib, no
  `W_OPENING_AT_JUNCTION`). An end that only a demolished wall met is on no face: the opening runs to
  the end of the edge, and no wall is drawn there. Where walls of different thickness meet one end, the jamb sits on the
  face of the thickest wall meeting that end; the thinner wall's pier beside it is not a nib. With
  `width <mm>`, the opening is that wide and centred on the clear span, and the partition stays
  either side of it. The derived position is exact and is not snapped to `grid`: its centre may
  fall on a half millimetre, so a hand-placed opening on a coarse grid cannot always reproduce it.
  `open between` takes no position. For an opening placed along a wall that stays, leave the clause
  out and write [`opening between <A> and <B> at <pos> width <mm>`](#openings-by-relation): it draws
  the same hole, keeps the nibs, and the pair can still take a door. Neither form merges the two
  rooms or moves their areas.
- Where boundaries that open across their whole clear span meet at one point, the square they would
  leave there is not drawn. Four at a crossing or three at a T leave the point empty; a `column` is
  how a plan asks for a post there. With one wall left standing at the point (a boundary that is not
  open, one with a narrower `width` that stops short of it, or one carrying another opening), that
  wall ends flush on the point, across its own width. Two walls left meet as walls do, and a wall
  written by hand, or the ring, touching the point keeps the square.
- The opening joins the two rooms in the access graph, appears in `describe --json`'s
  `openings[]` and counts toward the drawing and element budgets. It has no row in
  `schedule openings`, which lists only doors and windows. Its id is `<A>|<B>:open` (the rooms
  in source order), which no identifier can spell and no lint hint or fix quotes, unless
  the clause gives one with `id=`. Plan JSON
  carries the clauses in `walls_from_rooms.open[]`/`between[]`, never the opening as an
  `openings[]` row.
- Nothing else may stand in the opening: an authored wall lying on the open edge, or a door,
  window or opening hosted by position across the span the derived opening voids (overlapping
  it; touching its jamb is allowed), is `E_WALL_BETWEEN_OPEN`. The partition a `width` leaves
  beside the opening is ordinary wall and hosts doors as usual.

```arch
plan "Open plan" {
  units mm
  room id=living at (0,0) size 4000x3000 label "Living" uses living
  room id=kitchen at (4000,0) size 3000x3000 label "Kitchen" uses kitchen
  room id=hall at (0,3000) size 7000x1500 label "Hall" uses hall
  walls from rooms exterior 200 partition 100 {
    open between living and kitchen
    between living and hall thickness 150
  }
  door at (5500, 4500) width 900 wall exterior hinge left swing in
  door at (2000, 3000) width 800 wall partition hinge left swing in
}
```

### Walls between and around rooms

```
wall [id=<name>] <category> thickness <mm> [material …] [height <mm>] between <A> and <B>
wall [id=<name>] <category> thickness <mm> [material …] [height <mm>] around [<A> <B> …]
```

An authored wall may be written by the rooms instead of by points
([ADR 0028](adr/0028-rooms-primary-derived-walls.md) §4), for a plan that derives some walls
and types others. The clause stands where the point list would.

- `between <A> and <B>` stands on the **edge run the two rectangular rooms share**: their
  facing edges on one line, with positive overlap. Two rooms share at most one run, so
  nothing is chosen. The wall runs from the run's end with the smaller `y`, then `x`.
- `around [<A> …]` is **one closed wall on the outline of the listed rooms' union**. It runs
  clockwise on the page from its vertex with the smallest `y`, then `x`, so `swing in` opens
  into the building.

The geometry is the one `walls from rooms` derives on the same rooms. The rooms are read as
a datum is: the room's own plan or component, and a placed instance's room by its dotted name
(`west.a`). Everything else is the author's: the id, category, thickness, material and
height. The wall is an ordinary authored wall afterwards. Openings host on it by id
(`door on p at …`), by `between <A> and <B>` or `on <room>.<edge>`, or by position. Lint
names it by its id. Beside `walls from rooms`, it takes over the derived span exactly as the
same wall typed as points does, and the drop is reported. When a room moves or grows, the
wall follows it.

```arch
plan "Mixed" {
  units mm
  grid 50
  room id=living at (0,0) size 4000x3000 label "Living" uses living
  room id=bed at (4000,0) size 3000x3000 label "Bedroom" uses bedroom
  room id=hall at (0,3000) size 7000x1500 label "Hall" uses hall
  wall id=shell exterior thickness 200 around [living bed hall]
  wall id=p partition thickness 100 between living and bed
  wall id=q partition thickness 100 between hall and living
  wall id=r partition thickness 100 between bed and hall
  door id=front on hall.bottom at 1000 from start width 900 hinge left swing in
  door id=d between living and bed at 800 from end width 800 hinge left swing into bed
  door id=k on q at 50% width 800
  window id=w1 on living.top width 1500
  window id=w2 on bed.top width 1200
}
```

| Refused when | Code |
|---|---|
| The two rooms, or two listed rooms, overlap; a room listed twice overlaps itself (on the repeated name) | `E_ROOMS_OVERLAP` |
| `between`: the rooms share no edge (apart, touching only at a corner, or one room twice) | `E_WALL_BETWEEN_NOT_ADJACENT` |
| A `polygon` or `circle` room (on the name) | `E_ROOM_NOT_RECTANGLE` |
| `between`: the shared run is shorter than the wall is thick | `E_PARTITION_TOO_SHORT` |
| `around`: the rooms form two parts, touch at a single point, or enclose any hole | `E_ROOMS_NOT_TILING` |
| A room that could not be placed or has no size, or a name that is no room (on the name) | `E_DATUM_UNPLACED` / `E_UNKNOWN_REF` |
| `between` a pair that `walls from rooms` declares `open` | `E_WALL_BETWEEN_OPEN` |

`around` refuses **every** hole, even one an `outdoor` surface or a `void` covers exactly: one
wall is one ring, so a courtyard needs `walls from rooms` (or typed rings). A refused wall has
no points: it draws nothing and hosts nothing, and an opening (`on <id>`), a piece of furniture
(`against wall <id>`) or a `dim radius <id>` naming it is refused with a message saying that the
wall could not be placed (`E_ATTACH_WALL_REF`, `E_FURN_AGAINST`, `E_DIM_CURVE_REF`). An `around` wall counts 4 per listed room toward
the element budget, the most vertices its ring can have.

**Facts.** `describe --json` lists each such wall in `derived_walls[]` as written
(`{ "from": "between", "name": "p", "between": ["living", "bed"] }`, or `"from": "around"` with
`"around": [ … ]`), and counts it as `relational` in `freedom.walls`. Both keys are present only
on a storey that has one. Plan JSON exports it as a wall with its resolved points: the round
trip keeps the geometry and drops the relation, as it does for an opening placed `at axis`.

### Openings by relation

```
door|opening [id=<name>] … between <A> and <B> at <pos> width <mm> …
door|opening [id=<name>] … on <room>.<edge> at <pos> width <mm> …
window [id=<name>] … on <room>.<edge> [at <pos>] width <mm> …
window [id=<name>] … on <room>.<edge> at corner <room>.<edge> width <mm> …
<pos>  :=  center  |  <mm> from start|end  |  <mm> from <room>.<edge>  |  axis <label>
        |  <mm> from [face] (start|end|<room>.<edge>) to jamb
        |  <mm> from <opening-id>.(start|end) to jamb
```

An opening may be placed by the rooms instead of by a wall
([ADR 0028](adr/0028-rooms-primary-derived-walls.md) §5), which is how it reaches a wall that
`walls from rooms` derived (such a wall has no id to name).

- `between <A> and <B>` stands in the **one wall body on the edge run the two rooms share**,
  derived or authored. `<edge>` is `top`, `bottom`, `left` or `right` (the compass words only
  where a datum may use them).
- `on <room>.<edge>` stands in the **one exterior wall body on that edge** of the room. An edge
  can carry several walls, say exterior for part of its length and a partition for the rest. The
  position is still measured along the whole edge, and the opening stands in an exterior wall
  when its whole span lands on that wall and no other.
- `<pos>` is measured **along the run** (or the edge), never along the host wall.
  An offset goes to the **centre** unless you write `to jamb`. The run starts at its end with the smaller `x`
  (horizontal) or `y` (vertical), whichever way the host wall is drawn.
  `<mm> from <room>.<edge>` needs an edge perpendicular to the run through one of its ends; the
  offset runs from that end into the run. `axis <label>` puts the centre where that positioning axis crosses
  the run. A centre position snaps to `grid`.
- A **door** and a **cased opening** must write a position (a door is held to an end or a
  room edge, never centred by default); a **window** on an edge stands at its centre when it
  writes none. A window is never `between` two rooms (a parse error).
- Either room of a `between` may be a polygon whose every edge is horizontal or vertical. Where
  the two share one edge nothing changes. Where they share several, the position must **pick
  one**, and only `<mm> from <room>.<edge>` can: the edge has to meet that run at an end, and
  no other run. A rectangle's edges do this, and so does a polygon's side, so of two polygons
  the way in is `at (x,y)` only for an edge no side reaches. Anything else is refused, and the
  diagnostic quotes the position that picks each edge.
- **The nib is enforced, never slid.** A jamb nearer than `max(100 mm, host thickness / 2)` to
  the face of a wall meeting the host, a meeting wall standing inside the span, or a span past
  the end of the run or of its wall is refused with `E_OPENING_NIB`, whose hint names the
  nearest legal position. That position also keeps off three things the refusal itself does not
  read and `lint` reports: a wall that reaches the host by its square end only, a curved wall that
  passes it part-way along, and, where there is another place, a column before a door or a cased
  opening. Where there is none, the nearest place is named all the same, and the hint says that a
  column stands in front of it. A column on either side of the wall counts, as far out as the leaf is
  wide, whichever way the door swings. Written by you, such a position compiles. These are the default values and the measure of
  [`W_OPENING_AT_JUNCTION`](error-codes.md), including its exemption for a cased opening flush
  with a meeting wall's face; `compile()` reads no lint profile. An `open between` boundary
  voided over its whole clear span is no meeting wall, unless the host stops at it with nothing
  carrying on: a jamb there has no wall beside it. A narrower opening leaves a wall that counts.
  A wall marked `status demolish` counts only when deciding which wall the opening lands on,
  never as a wall meeting the host or continuing past its end.

```arch
plan "Rooms first" {
  units mm
  grid 50
  room id=living at (0,0) size 4000x5000 label "Living" uses living
  room id=bed at (4000,0) size 4000x5000 label "Bedroom" uses bedroom
  walls from rooms exterior 200 partition 100
  door id=front on living.bottom at 1000 from start width 900 hinge left swing in
  door id=d between living and bed at 800 from end width 800 hinge left swing into bed
  window id=w1 on bed.top width 1500
  window id=w2 on living.left at 1500 from living.top width 1200
}
```

Widen `living` and the partition, its door, the bedroom and its window all move with it, and
the door keeps its 800 mm from the end of the shared edge.

An L wrapped round a room shares two edges with it, one on `x` 3000 and one on `y` 3000. Each
edge of the bedroom picks one of them, so this door stands on the edge on `x` 3000, which
`bed.top` meets at its upper end; `from bed.left` would put it on the other. The bath shares one
edge with the L, so `at center` is enough there:

```arch
plan "An L round a room" {
  units mm
  grid 50
  room id=living polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000) label "Living" uses living
  room id=bed at (3000,3000) size 3000x3000 label "Bedroom" uses bedroom
  room id=bath at (6000,0) size 2000x3000 label "Bath" uses bath
  walls from rooms exterior 200 partition 100
  door id=d1 between living and bed at 1500 from bed.top width 800 swing into bed
  door id=d2 between living and bath at center width 800 swing into bath
  door id=entry at (0,1500) width 1000 wall exterior swing inward
  window id=w1 at (1500,0) width 1500 wall exterior
  window id=w2 on bed.bottom width 1200
}
```

| Condition | Code |
|---|---|
| No position on a door or cased opening; a plain `at <mm>` or `at <pct>%`; an edge parallel to the run, meeting it away from its ends, or a centre line (`cx`/`cy`); an axis parallel to the run, missing it, or not declared; on a pair that shares several edges, an edge that meets none of them at an end | `E_OPENING_DATUM` |
| The two rooms share no edge (or one room is named twice) | `E_WALL_BETWEEN_NOT_ADJACENT` |
| No wall on the run; on `on <room>.<edge>`, no exterior wall stands on the edge, whether it carries one wall or several | `E_OPENING_NO_SHARED_WALL` |
| On `between`, more than one wall body on the run (an authored span beside a derived remainder); on `on <room>.<edge>` with an exterior wall on the edge among several, a span that crosses two of them, stands on a partition, stands on none or lies on two at once (the hint quotes a position on each exterior wall, where one exists); on a pair that shares several edges, a position that does not pick one (`at center`, `from start\|end`, `at axis`, no position, an edge meeting two of them) | `E_OPENING_HOST_AMBIGUOUS` |
| The pair is declared `open` in `walls from rooms` | `E_WALL_BETWEEN_OPEN` |
| A jamb too near a meeting wall's face, a wall inside the span, or a span past its run | `E_OPENING_NIB` |
| `at corner` where the two edges or the walls on them do not make a true corner, or with the window on the other wall missing | `E_WINDOW_CORNER` |
| A room the plan or component cannot see; a circle, or a polygon with an edge neither horizontal nor vertical | `E_UNKNOWN_REF`, `E_ROOM_NOT_RECTANGLE` |
| A polygon and a room that overlap | `E_ROOMS_OVERLAP` |

**Facts.** `describe --json` reports such an opening's `placement` as `relational` in
`freedom` (with an `openings.relational` count, present only when there is one) and its
placement as written in a `relation` field of its `doors[]`/`windows[]`/`openings[]` row
(`"between living and bed at 800 from end"`), never the internal name of its host. A `between`
door or cased opening also reports `centreline_at`, where it landed: the centre of its span on the
host wall's centreline, in plan millimetres, the point `door at (x,y)` would name. A lint hint
that moves it quotes the same form, measured from the anchor the author wrote (`from end`, or
an edge through an end of the run; otherwise from the start). Plan JSON exports it as written
(`relation: { between | edge, at }`) beside the `x`/`y` its statement gives, except one placed
`at axis <label>`: Plan JSON carries no axes, so that one is exported by its `x`/`y` alone. (The opening an
`open between` clause derives keeps `placement: "absolute"`, so its hand-placed twin stays
byte-identical.)

**A window round a corner.** Two windows, one on each wall, each placed `at corner` and naming the
edge the other stands on, meet at the corner with no wall left between them:

```arch
plan "A corner window" {
  units mm
  grid 50
  room id=living at (0,0) size 5000x4000 label "Living" uses living
  walls from rooms exterior 200 partition 100
  door id=entry on living.left at 2000 from start width 900 swing into living
  window id=n on living.top at corner living.right width 1800
  window id=e on living.right at corner living.top width 1200
}
```

`width` runs from the window's free jamb to the **outer corner**, the other wall's outer face, so it
is the length of glass on that face. The centre follows from that face and is not snapped to `grid`.
They stay two windows: each has its own wall, `facing`, tag and row in `schedule openings`, and
`describe --json` adds `corner_with`, the other's id, to each `windows[]` row. The wall at the corner
goes with the two cuts, so the net areas do not move, and the drawing mitres their glass, faces and
sills from the inner corner to the outer one. Each counts its own `width`, so the two overlap by the
corner in a sum of widths.

It has to be a true corner of the two walls, and anything else is refused with
[`E_WINDOW_CORNER`](error-codes.md): both edges of one room, meeting at an end; on each, one exterior
wall that stays, ending exactly on the corner; no third wall and no `column` at the corner; one window
on each wall, with the same `sill` and `head`, each wider than the other wall is thick. On an L the
side words name its outermost runs, which meet only at convex corners, so a re-entrant corner has no
word and is refused. A window `kind` works on either leg. Its marks stand clear of the corner, between
the free jamb and the other wall's inner face, and the hinge mark of a `casement` or `tilt_turn` stands
on the free jamb, written or not: a `hinge` naming the corner end is refused. The free jamb
keeps its nib (`E_OPENING_NIB`, whose hint quotes the widest window that fits). The form reads
rooms' edges, so it is refused on `on <wall>`, and on a door or a cased opening. Written by `at (x,y)`,
two such windows are ordinary windows: `W_OPENING_AT_JUNCTION` reports each.

**Measure to the near jamb.** On a horizontal or vertical run, add `to jamb` to
measure to the first edge of the cut. The centre lies half the width farther along.
The hinge can be at either end. Add `face` to start at the face of the perpendicular
wall towards the opening. Without it the tape starts at the stated end, room edge or jamb.

```arch
plan "Tape" {
  room id=a at (0,0) size 4000x3600
  room id=b right-of a size 4000x3600
  walls from rooms exterior 200 partition 100
  window id=sky on a.top at 600 from face end to jamb width 1200
  window id=next on a.top at 400 from sky.start to jamb width 800
  door between a and b at 800 from face a.top to jamb width 800
}
```

The window `sky` starts 600 mm in from the partition face at x = 3950. Its centre is at
(2750, 0). The door starts 800 mm from the inside face at y = 100. Changing its
width to 1000 moves its centre from (4000, 1300) to (4000, 1400) and leaves the
first jamb at y = 900.

A named wall must be one open, straight segment. A room edge can select a straight
side of a closed wall. Only a standing wall at the mark supplies a face. Missing,
conflicting, curved or sloping faces give `E_OPENING_DATUM`, as does a grid that
would change the width or gap. The full cut must fit on one body within the run.
A cut past the end of a named wall gives `E_ATTACH_POS_RANGE`. The usual junction
warning on a named wall and nib refusal on a room relation still apply.
To use `transform --scale`, first write the equivalent centre position.

**Measure from an opening already placed.** In the example, `sky` spans
x = 2150 to 3350. Start at its first jamb, walk 400 mm towards the start
of the run and cut another 800 mm in that direction. The centre of `next`
is at (1350, 0). To work the other way, place `next` first at `1350 from start`
and place `sky` at `400 from next.end to jamb`.

Moving `sky` also moves `next`, and so can a new width for `sky`. When
`W_OPENING_AT_JUNCTION`, `W_OPENING_OVERLAP`, `W_OPENING_PAST_WALL_END` or
`W_CONNECTOR_AMBIGUOUS` quotes a position for `sky`, `next` was checked where it
lands, in the same room. So was it for a narrower width from
`W_OPENING_PAST_WALL_END` or `W_OPENING_LONGER_THAN_WALL`, and for the fix of
`W_DOORWAY_BLOCKED`. With any other warning, check where `next` lands yourself.

Read `.start` and `.end` in the direction of the **target run**. On a room
edge or shared run, `.start` is the smaller x or y. On a named wall it is
the jamb nearer the wall's first point. Measure outwards, away from the
opening. Leave out `face` and keep `to jamb`.

| Opening being placed | Available anchors |
| --- | --- |
| Door | An earlier door |
| Window | Any door or an earlier window |
| Cased opening | Any door or window or an earlier cased opening |

Within a kind, earlier means earlier after expansion. A window can measure
from a door written below it. A door cannot measure from a window. Use a
unique explicit id in the same group and storey. Each placed component
reads its own ids. Both cuts must be on the same straight segment and the
anchor must fit wholly within the target run. A jamb cannot choose between
several shared runs. Unknown names give `E_UNKNOWN_REF`. A declared but
unavailable anchor, including a corner window, a generated cut, a cycle or
a reference to the opening itself, gives `E_OPENING_DATUM`.

Plan JSON keeps a measured gap. On a room relation it is in `relation`. On a
wall with a written `id` it is in `on`, such as
`{ "wall": "p", "at": "900 from start to jamb" }`, with the gap in millimetres.
Change `width` in the document and the measured jamb stays put. When you pass
the document back, `on` sets the position and `x` and `y` are not read. To move
the opening, edit `on.at`, or remove `on` and edit `x` and `y`. On a wall with
no written `id`, or an `id` over 80 characters or one that could also name
another wall or a room edge, the export writes the resolved point alone. It
does the same on a wall with `status demolish`, as in a component whose door a
new wall outside takes over. If the anchor would come back on
another segment, the export reports the lost opening host and writes the
dependent opening at its resolved point instead.

**The same datums on a wall.** `on <wall> at <mm> from start|end`,
`on <wall> at <mm> from <room>.<edge>` and `on <wall> at axis <label>` read the run of an
authored wall you name: `from start` measures from its first point, `from end` back from its last; a datum line must cross the wall's straight run at
exactly one point (a closed ring crossed twice, a wall lying along the line or a curved wall is
`E_OPENING_DATUM`), and the offset runs from that crossing along the wall's own direction. These
are ordinary attached openings (`placement: "attached"`): out of range is
[`E_ATTACH_POS_RANGE`](error-codes.md), and a short nib warns (`W_OPENING_AT_JUNCTION`) as
it always did, so each draws, describes and lints byte for byte as its `on <wall> at <x>` twin.

### Room

```
room [id=<id>] at (x,y) size <w>x<h> [label "<text>" [at (x,y)]] [uses <kind>…] [floor <pattern>] [floor_offset <mm>]
room [id=<id>] from walls at (x,y) [label "<text>" [at (x,y)]] [uses <kind>…] [floor <pattern>] [floor_offset <mm>]
room [id=<id>] <right-of|left-of|below|above> <ref> [align <edge>] [gap <mm>] size <w>x<h> [label "<text>" [at (x,y)]] [uses <kind>…] [floor <pattern>] [floor_offset <mm>]
room [id=<id>] polygon (x,y) (x,y) (x,y) … [label "<text>" [at (x,y)]] [uses <kind>…] [floor <pattern>] [floor_offset <mm>]
room [id=<id>] circle at (cx,cy) radius <mm> [label "<text>" [at (x,y)]] [uses <kind>…] [floor <pattern>] [floor_offset <mm>]
```

A rectangle — or [any simple polygon](#polygonal-rooms-v123), or a
[circle](#circular-rooms-v124). The compiler prints the `label` and the **computed area**
(m²). Rooms describe space; walls are drawn separately.

**Find a room inside existing walls.** Draw the walls once. Put one point
on the floor of each room you want to name. Move the point anywhere on the
same floor and the outline stays put. Like the other placements, `from walls at`
may start on a new line, and so may each of its words.

```arch
plan "Two rooms" {
  units mm
  wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=divider partition thickness 200 { (3000,0) (3000,4000) }
  room id=hall from walls at (1000,1000) label "Hall"
  room id=study from walls at (5000,1000) label "Study"
  door on divider at 2000 width 800
}
```

Remove the divider and its door. The two points now share one floor.
`E_ROOM_SEED_DUPLICATE` marks the study point, points back to the hall
point and suggests checking for a missing divider. With just one point
you get one larger room, so **place one point per intended room**.
An enclosed space without a point creates no room.

- Keep the point clear of the walls, even after grid snapping. A point on
  the inside edge or in a doorway gives `E_ROOM_SEED_WALL`. Doors, windows
  and openings still separate the floors. Demolished walls do not.
  A gap to the outside gives `E_ROOM_NOT_ENCLOSED`.
- Use straight horizontal and vertical walls throughout this storey.
  Leave courtyards unmarked or draw them as `outdoor`. A point on outdoor
  ground or in a void gives `E_ROOM_SEED_OUTSIDE`. A room wrapping around
  a courtyard, a sloping or curved wall, or an outline the walls cannot
  establish gives `E_ROOM_WALL_SHAPE`. Draw such a room explicitly.
  A placed component needs its own enclosing walls.
- Write the walls with points. In the same group, leave out `walls from rooms`,
  `wall … between` and `wall … around`. A wall cannot read the room it
  helps define (`E_ROOM_WALL_DEPENDENCY`). A parent can use a room already
  measured inside a placed component, for example in `right-of west.a`
  or at a wall point `(west.a.right,0)`. A parent wall still cannot name
  that room in `between` or `around`. Once the walls are known, a
  door or window can use the room's measurements. The point can use a
  `let` or a loop variable. Give the room no second shape, size or placement.
- The outline runs along the middle of the walls. Here each room measures
  3 × 4 m and has 2.8 × 3.8 m of clear floor. `describe` reports 12 m²
  for the outline and 10.64 m² net. Change a wall to resize a room.
  `edit` has no written width to change. Plan JSON keeps the measured
  rectangle or polygon and drops the instruction to find it again.
- One calculation admits up to 2,000 edges across the walls' outlines,
  middle lines and any joins (`E_ROOM_WALL_LIMIT`). The shared step limit
  still applies.

When measuring an existing house, write each measured wall face with
`face left` or `face right` and put the `from walls at` point inside the room.

```arch
plan "Measured room" {
  units mm
  wall id=top exterior thickness 200 face left  { (0,0) (6000,0) }
  wall exterior thickness 200 face left  { (6000,0) (6000,4000) }
  wall exterior thickness 200 face right { (0,4000) (6000,4000) }
  wall exterior thickness 200 face right { (0,0) (0,4000) }
  room id=hall from walls at (1000,1000)
  door on top at 2900 width 900
}
```

**`floor` draws a finish.** `floor tile`, `floor paving`, `floor deck`, `floor concrete`, `floor timber`,
`floor carpeting` or `floor stone` lays a hatch over the room, on its own ring, under everything else in it:

```arch
plan "Finishes" {
  units mm
  paper A4
  scale 1:50
  legend
  room id=bath at (0,0) size 2400x3000 label "Bath" uses bath floor tile
  room id=living right-of bath size 4000x3000 label "Living" uses living floor deck
  walls from rooms exterior 200 partition 100
}
```

| Word | Draws |
|---|---|
| `tile` | A small square grid |
| `paving` | A large square grid, the same slabs an `outdoor paving` draws |
| `deck` | Boards with staggered joints |
| `concrete` | A fine speckle |
| `timber` | Herringbone parquet, the blocks square to each other and turned 45° |
| `carpeting` | Fitted carpet: a fine dot on a regular grid |
| `stone` | Coursed stone: three courses of unequal height, their joints staggered |

It is a pattern and not a colour: it follows the `theme`, stays legible under `mono`, reaches DXF as
a real `HATCH` and earns one [`legend`](#sheet-tables--room-schedule--legend) row per word, which
`sheet text` can rename (`deck "Parkett"`). It runs with the sheet, so boards do not turn with a
`place`, as a wall's hatch does not. `tile` and `concrete` paint no background here, so a tiled room
does not take a wall's tint, and their legend row reads `tile floor`, apart from a wall's `tile`. A PDF draws
a room's floor pattern, an `outdoor` kind's pattern and every legend swatch with the same pattern the
SVG draws, stopped short of the room's name and area as the SVG's is.

Under `theme rendered` a `timber`, `carpeting` or `stone` room is also washed in a pale tint of its
material (wood, wool, stone: a third of the way from the room colour to the tint its furniture takes),
pale enough that the pattern still reads against it at 2:1 or more; the four older words take no wash,
and no other theme draws one. The PDF, like the SVG, draws the pattern over the wash on the plan and in
the word's legend swatch. The 3D preview lays a room in the finish its `floor` word names, and
falls back to one chosen by its `uses` only when it has none. (`carpet` is the `rug` family, a piece
of furniture; the fitted floor is `carpeting`.)

A floor is a drawing fact: `describe()` and `lint()` read the plan as if it were not there, and Plan
JSON carries it as `rooms[].floor`. A word that is not one of the seven draws no pattern and raises
`W_UNKNOWN_MATERIAL`, a compile warning that `describe --json` and `validate` report and `lint()` does not.

**`floor_offset` raises or lowers the room's floor.** `floor_offset <mm>` is a signed height from the
storey's finished floor: positive is up, omitted is 0. It is not grid-snapped, and the storey's `elevation`, the
datum, `site { ground }` and `terrain` never set it. It stands on every form of `room`, the rooms of a `strip`
and `from walls at` included. A value beyond ±100,000, or one that raises the floor by the storey's `height` or
more (3000 where none is written), is `E_ROOM_FLOOR_OFFSET`. A sunken floor has no storey limit.

Two rooms that overlap must stand on one floor (`E_ROOM_FLOOR_OFFSET_OVERLAP`), so a sunken part of a large room is
a room of its own, and the rest a polygon round it:

```
room id=living polygon (0,0) (7000,0) (7000,5000) (3000,5000) (3000,2000) (0,2000) label "Living"
room id=pit at (0,2000) size 3000x3000 label "Pit" floor_offset -400
```

- **Facts.** On a storey where a room writes it, `describe().heights.rooms[]` lists every room with its `id`,
  `floor_offset`, `elevation` (the finished floor from the datum) and, only where the storey reports a
  `clear_height` of its own, that height less the offset. Like `slab` and `clear`, the clause does not count as a
  written height for lint, Plan JSON or the quantities.
- **Walls.** A wall's `height` is measured from the storey floor. Its top does not move with a room.
- **Doors, windows and openings** measure `sill` and `head` from the higher floor of the rooms on their two faces,
  with one room from that room's floor. With `floor_offset 300`, a window of `sill 900 head 2100` is glass from 1200
  to 2400 above the storey floor, which is what `describe()` gives. An `opening` with no `head` ends at the wall's top.
  A head above the wall is `E_OPENING_ABOVE_WALL`, and the roof and lining checks add the offset too. A door on a
  stair landing stands on the landing. Between two floors the sill is higher above the lower one: the warnings on
  a tall unit, a low piece, a cooking surface or a bed at a window read it from the floor the piece stands on.
- **Headroom and WoFlV** are measured from the storey floor, so a room whose offset is not 0 is left out of both, with
  the reason `floor-offset`.
- **Between two floors.** A door or an opening between rooms on different floors is a single threshold. How high it
  is, is not checked: no warning says that it needs steps.
- **Still from the storey floor.** A stair climbs the storey's height, whatever room it starts or ends in. An `outdoor`
  surface and the `drop` of its `steps` are measured from the storey floor too, not from the room beside them.
- **The drawing** is unchanged: no change-of-level line and no level tag (ADR 0021). `--view` and the 3D package
  do not raise a floor yet; the package's `assumptions` list each such room as `room-floor-offset-omitted`, and its
  sections and elevations say so in a note with the level each floor should be at. Plan JSON
  carries the written value as `rooms[].floor_offset`, and `archlang impact` and `diff` report a change of it. Writing
  `floor_offset 0` or leaving it out is no change. An opening beside the room has no row of its own: what is written
  on it, counted from that floor, is the same.
- **The value** is a number, a name or an expression that does not open with a parenthesis: `floor_offset (a + b)`
  reads as a call of a component of that name. Bind it with `let` first.

**Where the name goes.** By default at the room's own centre — the rectangle's, the
circle's, or [a polygon's area centroid](#polygonal-rooms-v123) — and a name that would
land on furniture, a door swing or a dimension number is nudged clear of it. Pin it
yourself with `label "…" at (x,y)` and **that point always wins**, on every room form,
nudge included; it is a plan coordinate, so it means the same thing under a relational
clause as under `at`. A pin off the room's own floor is advisory
[`W_ROOM_LABEL_OUTSIDE`](error-codes.md), never an error.

**A name too wide for its room wraps.** When the name does not fit between the room's walls
on one line at the drawing's label size, and it does fit broken onto several, it is drawn on
several: the fewest lines that fit, as evenly balanced as possible, broken only at spaces.
A separator word such as the `/` of `"Living / Kitchen"` stays on the line before the break
(`Living /` · `Kitchen`); a word is never split, hyphenated, abbreviated or turned.
The area figure stays directly under the last line, and a `label … at (x,y)` pin still places
the block. A name that fits on one line is drawn exactly as before. Only the drawing wraps: the
name in `describe()`, `lint()`, diagnostics, the room schedule and `annotate`'s
`data-arch-label` is the one-line string you wrote. To decide whether to wrap, every character counts alike, at 0.62 of the label size. That is generous
to most names, so `Dining Hall` can wrap in a room it would just fit.
Fit is judged at the label size, so a name
that wraps on a display drawing may fit on one line on a sheet, whose text is smaller.
A separate accent on a letter takes no extra width. For example, typing an acute accent
after an `e` gives the same line breaks and label size as typing `é`. The drawing keeps your spelling.

**A label that still does not fit shrinks.** A room's label stands clear when neither its name
nor its area figure lies over a wall, a door's swing or a furniture, fixture or stair symbol, or
runs off its floor: what [`W_ANNOTATION_OVERLAP`](error-codes.md) reads. One that does not is
drawn at the first height that clears it, 3, 2.5 or 2 mm on the sheet, wrapped at a space where
that helps, at the clear place nearest the room's centre. 2 mm is the furniture-label size, the
smallest lettering the sheet draws; the choice is this drawing's own, no standard's minimum.
Without `paper` there is no sheet height to speak of, and the steps run from that drawing's
room-name size down to its furniture-label size. The area figure stays at its size until the
name reaches it and then goes down with the name, so it never stands larger than the name. A
label that fits does not change at all.

A label that clears at no height is placed once more: at a clear place nearby on its own floor,
or on the floor of a room next to it on the same storey, never outside the building. A label in
another room is joined to its own by a **leader**, a thin line that ends in a dot on its room's
floor ([ADR 0035](adr/0035-room-label-leaders.md)). In the plan below the bathroom is 600 mm wide,
so its name stands in the hall:

```arch
plan "Leader" {
  units mm
  room id=a at (0,0) size 600x3000 label "Bathroom"
  room id=b at (600,0) size 5000x4000 label "Hall"
  walls from rooms exterior 200 partition 100
}
```

Where there is no such place the label is drawn in the form that leaves the least of it buried, and
`W_ANNOTATION_OVERLAP` reports it; one wholly on a piece keeps its size, since a smaller name is
no less on it. A `label … at (x,y)` pin keeps its size, as it keeps its
place, and is never given a leader, and an `outdoor` surface's label and the figure of a room with no name do not shrink. Text
is never mirrored, so a mirrored `place` may choose a different form or height from its twin.

Against a wall, a door's swing or the floor's edge, where a label shrinks or moves and for `W_ANNOTATION_OVERLAP`, its width is an estimate covering two faces, character by character, taking the wider of Roboto (what
the PNG and the PDF draw) and Helvetica Bold (what `Helvetica, Arial` at a name's weight reaches in a
browser; Arial Bold has the same widths). Against a symbol or a piece's own label the wider of that and the flat 0.62 a
character counts. A `dims auto` number, and a room's label under one, use the flat 0.62. The estimate is no promise for every font: a host with neither, or a
theme that names another family, can draw a name wider than this reads.

**Room purpose — `uses` (v1.3).** Tag a room with one or more space kinds so the
analysis layer knows what it *is* without guessing from the label:

```
room id=r_living at (0,0)    size 4000x6000 label "Living / Kitchen" uses living kitchen
room id=r_bath   at (4000,4400) size 3000x1600 label "Bath"         uses bath
```

The kinds are `living`, `kitchen`, `dining`, `bedroom`, `bath`, `wc`, `hall`,
`circulation`, `storage`, `utility`, `office`, `entry`, and `garage` (v1.31). This is **authored
intent**: it overrides the conservative label/id regex that `describe` and `lint`
fall back to when `uses` is absent (so a room labelled "Master Suite" can still be
tagged `uses bedroom`). The tags drive lint rules like *bedrooms need a window* and
*wet rooms need fixtures*, and appear in `describe().rooms[].uses` — see
[Analysis](analysis.md).

`garage` is the one kind whose own rule measures the room:
[`W_GARAGE_TOO_NARROW`](error-codes.md) warns when the short side, clear between
the walls' inner faces, is under 2700 mm per parked `car` (an empty garage is measured against one bay), or when the clear depth along the
line of its `door garage` is under 5000 mm, a parking bay's length (6000 mm under
`uk-residential-advisory`). A room labelled "Garage"
classifies as one from its label alone; "Carport" and "Parking" classify through an alias,
which is advisory [`W_ALIAS_MATCH`](error-codes.md) asking you to pin the tag.

Living and dining rooms classify from their label the same way: "Living", "Living Room" and
"Lounge" read as `living`, "Dining" as `dining`, and "Kitchen / Living" as `kitchen living`.
"Family Room" and "Sitting Room" classify through an alias (`W_ALIAS_MATCH` again), and that
alias yields to a bedroom, bath, WC, kitchen, entry, hall or garage the label names: "Family
Bathroom" is a bath and "Family Foyer" an entry, while "Sitting / Dining" is both living and
dining. It does not yield to the second list below: "Family Laundry" and "Family Store" are `living`.

A label none of those words classifies falls back to a second list: "Store", "Storage",
"Closet", "Wardrobe", "Pantry" and "Larder" read as `storage`, "Office" and "Study" as `office`,
"Utility" and "Laundry" as `utility`. "Dressing", "Linen", "Cellar", "Consulting", "Plant",
"Boiler" and "Nursery" (a `bedroom`; "Day Nursery", a childcare room, stays unclassified) classify
through an alias, and "Water Closet" is a `wc`. "Guest Room", "Kids Room", "Children's Room" and
"Master Suite" read as `bedroom`, and a bare "Master" too (an alias) unless the label also names
a store, office or utility room ("Master Closet" is storage). "Great Room", "Reception Room" and
"Drawing Room" read as `living`, "Snug" and "Den" through an alias, only when nothing else in
this list matched ("Den Store" is storage).
The fallback never adds to a label that already classified: "Kitchen Store" is a kitchen.
"Balcony", "Terrace", "Studio", "Gallery", "Meeting Room" and "Staff Room" classify to nothing
(a balcony is an `outdoor` surface, and the others name more than one kind of room), so tag
them with `uses`; `lint --json` lists rooms left unclassified in its `coverage` block.

Besides English, a small closed list of Spanish and Portuguese room words classifies, compared
whole-word and without accents ("Baño" and "Bano" are one word):
"Dormitorio", "Quarto", "Baño", "Banheiro", "Cocina", "Cozinha", "Comedor", "Sala de estar",
"Pasillo", "Corredor", "Garaje", "Despensa", "Lavandería" and others like them; "Habitación",
"Aseo" and "Lavabo" through an alias. A bare "Sala", "Salón", "Suíte", "Estudio", "Oficina" and
"Escritorio" classify to nothing (no Spanish or Portuguese word gives `office`), and "Quarto de
banho" is a bathroom and "Quarto de arrumos" a store, not bedrooms, unless another "Quarto" in
the label names one. The label words are a convenience: `uses` is the language-neutral channel,
so tag rooms whose labels are in any other language, or that the list does not cover.

**Relational placement (v1.0).** Instead of an absolute `at (x,y)`, a room may be
positioned **relative to another room** with `right-of` / `left-of` / `below` /
`above`. The compiler resolves the absolute corner by pure arithmetic in
dependency order (a topological pass over the references) — it is deterministic
sugar over absolute coordinates, not an optimizer. The absolute path is the
default and is unchanged.

- `<ref>` is the `id` of another room.
- `align <edge>` lines up the cross-axis edges: horizontal placement uses
  `top|middle|bottom`, vertical placement uses `left|center|right` (default: the
  leading edge — `top` for horizontal, `left` for vertical).
- `gap <mm>` is the spacing along the placement axis (default `0`).

```
room id=living  at (0,0)                        size 5000x4000 label "Living"
room id=kitchen right-of living align top gap 0 size 3000x4000 label "Kitchen"
room id=bed     below living    align left gap 0 size 5000x3500 label "Bedroom"
```

A reference cycle reports [`E_LAYOUT_CYCLE`](error-codes.md) (on the rooms of the cycle only); an unknown
reference reports `E_LAYOUT_REF`. A room that depends on a room that could not be placed, or on a cycle,
reports `E_LAYOUT_UNPLACED` naming it. See the dedicated guide page for the placement arithmetic.

**Room-edge datums.** A rectangular room `r` exposes its edge lines and centre as numbers:
`r.top`, `r.bottom`, `r.left`, `r.right` (`+y` runs down the page, so `top` is the smaller
`y`) and `r.cx`, `r.cy`. They are read wherever a coordinate or length is: wall points, door,
window and opening positions, furniture `at`, dimensions, and any arithmetic in them.
The value snaps to the plan `grid` like any other coordinate, so a `cx` on a half grid snaps
as the same literal would; a plan written with datums draws, describes and lints byte for
byte like its twin written with the numbers they stand for.

```
room id=hall at (0,0) size 4000x3000 label "Hall"
room id=bed right-of hall size 3000x3000 label "Bed"
wall exterior thickness 200 { (hall.left, hall.top) (bed.right, bed.top) (bed.right, bed.bottom) (hall.left, hall.bottom) close }
wall partition thickness 100 { (hall.right, hall.top) (hall.right, hall.bottom) }
door at (hall.right, hall.cy) width 800
```

Room datums normally become available once the group's rooms are placed
([ADR 0028](adr/0028-rooms-primary-derived-walls.md)). A `let`, a loop bound or condition, a `place`,
a component argument, a plan setting (`height`, `axes`, the site boundary) and a room's own
`at`/`size` or relational clause are evaluated earlier, and a datum there reports
`E_DATUM_BEFORE_ROOMS`. One exception lets a parent room use `at (west.a.right,0)`
when `west.a` was already measured `from walls` in the placed component. If `west.a`
has an explicit size, its edge is still unavailable there, though `right-of west.a`
can name the room in either case. A function body has no
room of its own, so `let f() = hall.top` refuses when called; pass the edge in: `f(hall.top)`.
A positioning axis reads as a datum too, `axis.3`, and is known earlier: see
[Standing on an axis](#positioning-axes-定位轴线).

- **Compass words.** `north|south|east|west` alias `top|bottom|right|left` only in the root of
  a plan whose `north` is `up` (the default). Inside a `place`d component, or with any other
  `north` (a direction or a bearing), they report `E_DATUM_COMPASS`: write the frame word.
- **Frames.** Inside a component a datum is a word of the component's own frame; a `place …
  rotate 90` or `mirror x` carries it as it carries the coordinates. From the root,
  `west.main.top` is the placed room `west.main`'s edge in page words (the last dotted segment
  is the datum). A component sees only its own rooms. A path that is also an element id
  inside the instance (an instance `west` holding an element `top`) reports `E_DATUM_NAME`.
- **A polygon's sides.** On a `polygon` whose every edge is horizontal or vertical, `liv.top`,
  `bottom`, `left` and `right` are the ring's run on that outermost line, and everything that
  reads an edge reads that run: an offset, `on liv.left`, `against liv.left`, `segment containing`.
  `at center` on `on liv.right` is the middle of the run, not of the box. A side of several runs
  (the prongs of a U) and `cx`, `cy` report `E_ROOM_NOT_RECTANGLE`; a notch edge has no word, so
  reach it by `at (x,y)`.
- **No datum.** A `circle` room or a `polygon` with a slanted edge reports `E_ROOM_NOT_RECTANGLE`;
  a room that could not be placed, or has no positive size, `E_DATUM_UNPLACED`; an unknown room
  `E_UNKNOWN_REF` with the closest room id as a hint.

#### By its clear size: `clear <W>x<D>`

```
room [id=<id>] (at (x,y) | <right-of|left-of|below|above> <ref> …) clear <w>x<d> [faces <edge> partition|exterior]… …
```

A room is a rectangle on the wall centrelines, so `size` is half a wall larger on every side than
what a tape reads between the wall faces. A rectangular room may give the tape's reading instead:
`clear <W>x<D>`, the clear width and depth, in place of `size`
([ADR 0039](adr/0039-clear-size-is-input-over-the-centreline-room.md)).

```arch
plan "Measured" {
  units mm
  room id=l at (0,0) clear 4150x3800 label "Living" uses living
  room id=r right-of l align top clear 3550x3800 label "Bedroom" uses bedroom
  walls from rooms exterior 200 partition 100
  keep fixed r.right at 8000
}
```

The compiler adds half of the wall each edge carries: `l` is 4150 + 100 + 50 = 4300 wide on the
centrelines and `r` is 3550 + 50 + 100 = 3700, both 3800 + 100 + 100 = 4000 deep. From there each
is the room `size 4300x4000` and `size 3700x4000` would have written: the same drawing, the same
`describe()` and `lint()`. `at` is still the centreline corner, `area_m2` the centreline area and
`net_area_m2` the taped one (15.77 and 13.49 m²).

- **It needs `walls from rooms`** beside the rooms, whose `exterior` and `partition` thicknesses
  it reads. A plan that writes its walls by hand, a `polygon` or `circle` room, a room that also
  writes `size` and a room the statement leaves out with `except` report `E_ROOM_CLEAR`. A `strip`'s
  rooms take `size` only.
- **Which wall an edge carries** is read off the statements, before anything is placed. An edge a
  relational placement names carries a partition: `room r right-of l` names `r`'s left edge and
  `l`'s right edge. A `between l and r thickness <mm>` clause gives that pair's own thickness
  (where two rooms are placed against one edge, the thickness both pairs agree on).
  Every other edge carries the exterior wall.
- **`faces <edge> partition|exterior`** says otherwise, once per edge (`left`, `right`, `top`,
  `bottom`). Both clauses go on the room's own line. In a 2 × 2 grid placed `b right-of a`, `c below a`, `d right-of c`,
  no placement names the edge `b` and `d` share, so `b` writes `faces bottom partition` and `d`
  writes `faces top partition`.
- **Each edge is checked** once the walls are derived. An edge that carries a wall of another
  thickness, walls of two thicknesses, or none along part of it reports `E_ROOM_CLEAR_EDGE`: it
  names the edge, the wall that was assumed and the thicknesses that stand there (the clear size
  is off by half the difference). Where the whole edge carries the other class's wall at that
  class's own thickness, the hint quotes the `faces` clause to write and the amount; otherwise it
  says to write the room's `size`. Only the thickness is compared, so a class guessed wrong where
  both walls are equally thick is no error. Nothing is moved to make it fit. Where the wrong
  class makes the rooms overlap or leave a gap first, that error gains a hint that says so.
- **A demolished wall set.** Where every wall of the statement is `status demolish`, the clear
  size is still worked from the thicknesses written, but `net_area_m2` is measured to walls that
  stand, so it is not the taped area.
- **What it depends on.** `describe --facts depends` and `impact` list, for a room written
  `clear`, the names its walls' thicknesses read: change `exterior` and the room changes size.
- **Measurements that disagree.** Write the overall measurement as a
  [`keep fixed`](#keep--declared-invariants-checked-and-never-solved). The rooms stand where their
  clear sizes put them and `W_KEEP_VIOLATED` reports the difference in millimetres. The compiler
  does not choose which reading is wrong.
- **`grid`** still snaps the centreline size; a thickness whose half is off the grid moves it, and
  `W_GRID_SNAPPED` names both numbers.

### Polygonal rooms (v1.23)

```
room [id=<id>] polygon (x,y) (x,y) (x,y) … [label "<text>" [at (x,y)]] [uses <kind>…]
```

Not every room is a rectangle. The `polygon` form gives a room its own **ring** instead
of `at` + `size`: three or more vertices, in order, **implicitly closed** (do not repeat
the first point), grid-snapped like every other coordinate. An L-shaped gallery, a
trapezoid lobby with an angled facade, a chamfered corner — all one statement.

```
room id=gallery polygon (0,0) (12000,0) (12000,8000) (6000,8000) (6000,14000) (0,14000)
  label "Gallery"
room id=lobby polygon (6000,8000) (12000,8000) (12000,9000) (6000,14000)
  label "Lobby" at (8200,10200) uses entry
```

**What is exact.** The area is the **shoelace** area of the ring — the gallery above is
132 m², not the 168 m² its bounding box would claim — and it is the same number in the
drawn label, `describe().rooms[].area_m2`, the `schedule rooms` table and Plan JSON.
`describe()` reports the ring as `floor_polygon`; `bbox` remains the **vertex extent**,
which is also what the resolved room's `at`/`size` are, so a reader written for
rectangles still sees a truthful box (just not the floor).

**Where the label goes.** At the polygon's **area centroid**, computed closed-form —
except where a concave ring puts that centroid outside its own floor (a deep C or U, or an
L with thin legs). There the label falls back to the ring's **pole of inaccessibility**:
the interior point furthest from any edge, i.e. the middle of the widest place the text can
sit. The fallback is unreachable whenever the centroid is legal, so a rectangle, a circle
and every well-behaved ring are labelled exactly as before. You can still pin the anchor
yourself with `label "…" at (x,y)`, which always wins; a point outside the room is advisory
[`W_ROOM_LABEL_OUTSIDE`](error-codes.md), never an error.

**The ring must be simple.** Edges that cross (a bow-tie, usually two swapped vertices)
report [`E_ROOM_POLY_SELF_INTERSECT`](error-codes.md). A straight-edged ring with fewer
than three *effective* vertices once duplicate and straight-through points are removed reports
[`E_ROOM_POLY_DEGENERATE`](error-codes.md). A redundant point sitting on an edge is fine.

**What reads the ring, and what refuses.** Two clauses are arithmetic on a room's edges, and a
bounding box is not a substitute: `anchor bottom-right` on an L would land a fixture in the
notch, outside the room. A polygon whose every edge is horizontal or vertical has edges of its
own, its **sides**: the ring's run on each outermost line. Anything else raises
[`E_PLACE_POLY`](error-codes.md) and names the way out:

| Clause | With a polygon room |
| --- | --- |
| `room … right-of <poly>` (and `left-of`/`below`/`above`) | **Works** on a one-run side: the run's line is where the room stands, and `align` reads the run's ends. `E_PLACE_POLY` on a side of several runs, a circle or a slanted polygon |
| `furniture … in <poly> anchor <corner>` | **Works** where that corner is a vertex of the ring. `E_PLACE_POLY` in a notch |
| `furniture … in <poly> anchor top\|bottom\|left\|right` | **Works** on a one-run side, centred on the run, not the box |
| `furniture … in <poly> centered` / `anchor center` | `E_PLACE_POLY`: the middle of the outline may not be floor |
| Any anchor whose footprint would leave the ring | `E_PLACE_POLY`: place the piece with `at (x,y)` (plus `rotate`) |
| `furniture … against wall <id>` | **Works** — a wall is a wall whatever shape the room is |
| `furniture … at (x,y) in <poly>` | **Works** — an absolute position with declared membership |
| `walls from rooms`, `door\|opening … between <poly>` | **Works** on a polygon whose every edge is horizontal or vertical — `E_ROOM_NOT_RECTANGLE` on any other |
| `strip { room … }` | Not applicable — a strip child is a sized rectangle by construction |

Everything else follows the ring, not the box: adjacency is a **shared boundary run**
between two rooms' edges at any angle, a door or window is attributed to a polygon room
by its distance to that room's own edges (so an entrance on an angled facade connects the
room behind it), and the circulation grids test whether a cell centre is **inside the
polygon**. Two rooms whose boxes overlap but whose floors do not — a room tucked into an
L's notch — do **not** raise `W_ROOM_OVERLAP`; the check is an exact ring-vs-ring test.
See [Analysis](analysis.md) for the measured facts and their limits.

One rule keeps its rectangle: the fixture-orientation warning `W_FIXTURE_BACK_TO_ROOM`
does not fire inside a polygon room, because "which edge is the back?" has no answer where
the room has no north/south/east/west sides. `archlang repair` likewise declines to push a
piece into a polygon room and says so in its `unresolved` list, and `archlang suggest` offers
no door/window candidate *on* a polygon room rather than propose one on an edge the room
does not have.

#### Curved edges in a ring — `arc`

```
room [id=<id>] polygon (x,y) … arc (x,y) radius <mm> [cw|ccw] [major] … [label "<text>"] …
```

A ring's edge may be a circular arc: the [wall's `arc` clause](#curved-walls--arc-edges-v124),
written on the vertex the curved edge **arrives at**, with the same `cw`/`ccw`/`major` words.
So a room can follow a bay, an apse or a bowed facade exactly instead of stopping at its chord.
A ring is implicitly closed and repeats no vertex, so to curve the **closing** edge, end the
ring with `arc (x0,y0) …` back on its first vertex: that arc is the closing edge. An `arc`
cannot lead the ring, and a ring with an arc needs only two vertices (a segment of a circle).

```arch
plan "Bay room" {
  units mm
  wall id=shell exterior thickness 250 {
    (0,0) (2400,0) arc (5400,0) radius 1900 cw (5800,0) (5800,6800) (0,6800) close
  }
  room id=living polygon (0,0) (2400,0) arc (5400,0) radius 1900 cw (5800,0) (5800,6800) (0,6800) label "Living" uses living
  door on shell at 12000 width 900
  window on shell at 4100 width 1600
}
```

**What is exact.** The area is the vertices' shoelace plus each arc's circular segment
`(R²/2)(θ − sin θ)`, in closed form: the living room above is 40.98 m², the 5800 × 6800
rectangle and its bay. The floor is drawn with true arcs, the room's `bbox` reaches the bulge,
and `describe()` reports the written vertices as `floor_polygon` and each curve as
`floor_arcs` (`from`, `to`, `center`, `r`, `sweep` in radians, `+` clockwise on the sheet), so
no fact is a chord. Plan JSON writes the vertices as `polygon` and the curves as `arcs`, one
entry per edge (from a vertex to the next, the last back to the first; `null` where straight),
and round-trips. `dims auto` ticks the written vertices only and adds one `R<r>` leader per
distinct centre and radius, shared with the walls' (a room drawn on a curved wall's centreline
adds none; one on another radius gets its own). The chains read the room's extent one side at a
time. A side that one of the room's straight edges runs along ends at the room's outermost
written vertex there, so an arc bulging past that facade (a bay) never ends a chain: the chain
runs to the facade's outer face, whether or not a wall stands on the arc, and the bulge is
dimensioned by its `R` leader alone. Every other side ends at the room's true extent, bulge
included (an apse's round end, a stadium's two, a half disc's curved side), as does each side of
an axis whose written vertices all lie on one line (a half disc on its diameter, a lens).

**What reads the ring as a fine polygon.** Grids, containment and overlap read the
arc as chords at the absolute angles k · 7.5° about its centre (the angles of a `room circle`'s
48-gon), between its exact ends, so two rooms either side of one curve share its vertices.
Room adjacency compares the arcs themselves. They must share a length of boundary within
tolerance. A common endpoint alone does not count. Net area, the label pin and
`W_ROOM_NOT_ENCLOSED` also read the true curve. `W_BOUNDARY_NO_WALL` checks only straight
edges for a shared run. The chords stand at most 100 mm off the curve, the slack a room's containment
allows: R ≤ 46,705 mm (100 / (1 − cos 3.75°)) for an arc of 7.5° or more. An arc past it is
[`E_ROOM_ARC_SAG`](error-codes.md): write the curve as straight edges, or with a smaller radius.

**Refusals.** A radius under half the chord is [`E_ROOM_ARC_RADIUS`](error-codes.md), with the
wall's machine-applicable fix to the minimum (none when the statement draws several arcs from
computed values). The edge stays straight. The compiler checks crossings and area on the true arcs.
A ring with an arc needs at least two vertices and nonzero area. Otherwise it reports
[`E_ROOM_POLY_DEGENERATE`](error-codes.md). Adjacent edges can share their endpoints.
Any other contact, including a tangency, reports [`E_ROOM_POLY_SELF_INTERSECT`](error-codes.md),
with one exception. An arc's rounded end can make it cross the edge beside it a second time, usually
close to the corner they share. That is accepted where the two part by no more than 0.01 mm between the
corner and the second contact. It is still refused where the far end of either edge lies within 0.01 mm
of the other.
An arc-edged room is a polygon
with a curved edge, so it refuses what a slanted polygon refuses (the table above): datums,
relational placement against it, anchors, `walls from rooms` and `between`.

### Curved walls — `arc` edges (v1.24)

```
wall [id=<id>] <category> thickness <mm> [material …] {
  (x,y) … arc (x,y) radius <mm> [cw|ccw] [major] … [close]
}
```

An `arc (x,y) radius R` clause makes the edge **from the previous vertex to this one** a
circular arc instead of a straight run. Write it where the vertex goes; everything else
about the wall is unchanged.

```arch
plan "Bowed facade" {
  units mm
  wall id=front exterior thickness 300 {
    (0,0)
    (12000,0)
    arc (24000,12000) radius 12000
    (24000,24000)
  }
  door id=d on front at 60% width 1200
}
```

**Which of the two circles.** Two endpoints and a radius describe *four* arcs: two
candidate circles, and two ways round each. Two optional words pick one, and the defaults
are the common case:

| Clause | Meaning |
| --- | --- |
| *(nothing)* | the **minor** arc turning **`ccw`** as drawn — a shallow bow to the right of travel (centre to the left) |
| `cw` | turn clockwise as drawn (the centre sits to the **right** of the direction of travel) |
| `ccw` | turn counter-clockwise (centre to the **left**) — the default |
| `major` | take the **long way round** — the arc greater than a half circle |

"Clockwise" means clockwise **on the sheet**, as the reader sees it. Reverse the two words
and you get the concave version of the same corner, which is why the aquarium's rounded
frontage says `cw`: walking the shell south-west, clockwise puts the centre inside the
building, so the facade bows outward.

**A radius has a minimum.** No circle of radius `R` passes through two points more than
`2R` apart, so a radius under half the chord is [`E_ARC_RADIUS`](error-codes.md) — with a
machine-applicable fix that substitutes the minimum, unless the statement draws several arcs
from computed values. The offending edge stays straight so
the rest of the plan still draws.

**A closed curve is written as its halves.** There is no "arc back to the start" form: a
full circle is two `arc` edges, each with its radius visible in the source.

```arch
plan "Rotunda" {
  units mm
  wall id=drum partition thickness 200 {
    (38000,14000)
    arc (22000,14000) radius 8000
    arc (38000,14000) radius 8000
  }
}
```

**Openings on a curve work.** `on <wall> at <pos>` walks the wall by **run length**, and an
arc contributes its arc length `R·θ` — not its chord — so `at 50%` lands halfway along the
wall *as walked*. An absolute `at (x,y)` is attributed to the curve by its distance to the
arc itself. A door's leaf hangs on a **jamb of the curved opening**, closing along
the chord to the other jamb (a leaf is straight), and its swing, which `lint` checks for
clearance, is measured **where it is drawn**. `hinge left|right` keeps its
usual meaning (relative to the direction of travel along the wall, which on an arc is the
direction the arc turns). A window is drawn on the curve: its wall faces, panes and sill
follow the wall about its centre, and its jambs are radial.

**What a curve looks like.** The two visible faces are emitted as **true arcs** — SVG `A`
commands, native DXF `ARC` entities — so a curve is never drawn faceted at any zoom. Only
the poché *fill* is tessellated (a fill has to be a polygon for every backend), at a fixed
7.5° step. A curved wall goes through the same joinery every other wall does, in closed
form, so an arc plan's output does not depend on anything being installed. A doorway on a
curve is a **real hole**: a hinged or double door or a cased opening has parallel jambs
square to the wall at its centre, exactly `width` apart on both faces. The width must be less
than twice the radius minus the wall thickness (`E_ARC_DOORWAY_WIDTH`).
Windows on a single arc retain their radial cut. Where an opening runs past its arc onto
another arc or a straight run of the same wall, or from a straight run onto an arc, the cut
follows the adjoining faces up to the jambs, including for a window.
The opening's own segment decides the cut at a turn greater than 45 degrees, where a jamb misses
a face or meets the wall at too sharp a slant, where a corner takes the whole inner face of a
short segment, and beyond the 32-segment search. The cut can then leave a strip of the adjoining
wall across the opening.

**What declines rather than guesses.** `furniture … against wall <id>` on an arc segment
raises [`E_FURN_AGAINST`](error-codes.md): a curve has no single back direction, so place
the piece with `at (x,y)` and an explicit `rotate`.

### Circular rooms (v1.24)

```
room [id=<id>] circle at (cx,cy) radius <mm> [label "<text>" [at (x,y)]] [uses <kind>…]
```

A round floor, given by its centre and radius instead of `at` + `size`. A non-positive
radius is [`E_ROOM_RADIUS`](error-codes.md).

```arch
plan "Tank" {
  units mm
  room id=tank circle at (30000,14000) radius 8000 label "Ocean Rotunda" uses hall
}
```

**What is exact.** The area is **πR²**, in closed form — the same number in the drawn
label, `describe().rooms[].area_m2`, the `schedule rooms` table and Plan JSON. The floor is
drawn as a real circle, not a polygon. `describe()` reports the exact centre and radius as
`floor_circle` and leaves `floor_polygon` empty (a 48-vertex ring is an implementation
detail of the grid layer, not the truth about the floor); `bbox` — and the resolved room's
`at`/`size` — is the enclosing square, so a reader written for rectangles still sees a
truthful box.

**What is chordal.** The occupancy and circulation grids, room-vs-room overlap, and door
attribution work on a 48-sided inscribed ring, exactly the machinery polygon rooms use.
That is a deliberate split, described in [Analysis](analysis.md#curves-what-is-exact-and-what-is-chordal-v124).

**Annulus is not a form.** A ring-shaped gallery around a tank is two rooms and two walls,
not one room with a hole; there is no doughnut syntax and none is planned.

### Dimensioning a curve (v1.24)

A linear dimension chain cannot describe an arc, so `dims auto` dimensions round things the
way GB/T 50104 does — and the manual forms are there when you want to place one yourself:

```
dim radius <wallId> [segment <n>] [offset <mm>] [text "<text>"]
dim diameter <roomId> [offset <mm>] [text "<text>"]
```

`dim radius` draws an `R<r>` leader from an arc's centre out to its midpoint; `dim diameter`
draws a `φ<d>` call-out across a circular room. Both **derive** their geometry and their
text from the element they name, so the number can never disagree with the drawing. Name a
wall with several arcs and you must add `segment <n>`; anything unresolvable is
[`E_DIM_CURVE_REF`](error-codes.md) rather than a guess. A segment selector (`segment north`,
`segment containing <room>.<edge>`) only ever picks a straight segment, so here it is refused
with [`E_SEGMENT_SELECT`](error-codes.md).

`dims auto` synthesizes one `R` leader per distinct arc (deduplicated by centre and radius,
so a circle written as two semicircles gets one call-out) and one `φ` per circular room.
The exception is `dims auto walls`, which adds neither radii nor diameters.
A circular room contributes no partition ticks. If every wall segment is an arc,
an overall span is omitted when an end reaches the curved wall, including either
face and the 0.5 mm tick tolerance.
A straight room edge reaching that end takes precedence. A curved partition inside
a rectangular room leaves both overall spans intact.
`dims auto overall` and `dims auto all` check each end separately.
With a straight partition in a circular building, the overall spans reach
the outside faces even with a courtyard ring inside or a drum drawn as two
matching semicircles. Radius 3000 mm and wall thickness 200 mm give 6200 mm
in both directions. If adjoining arcs leave a gap and the end cannot be
determined, that overall span is omitted and lint reports
`W_OVERALL_NOT_DIMENSIONED`. Where there is no parallel straight facade,
the overall span and `dims auto walls` reach the outside of the curved
exterior wall, including an arc between two chamfers. A semicircle of
radius 2500 mm with a straight return and 200 mm walls measures 5200 by
2700 mm. A window draws the outer face through the opening. If a door
or an `opening` removes the point that would end the span, that span
is omitted. The other spans in a wall or opening chain remain. Declared
axes can reach the curve even without rooms. A bay projecting past a
straight facade keeps the straight facade as the reference. So does a round bay
with a room of its own, when its arc springs straight from the facade and the
facade runs on beside it. A bay with straight sides, flat or bowed in front, ends
the span at its outer edge when it has a room of its own. A wall on the
chord of the arc it closes is no such facade, and the arc ends the span. Walls that meet
end to end are read as one run, whether or not the outline has a gap elsewhere.

On a house that is not quite square to the page, as a survey often is, the overall figures are still the full
width and height of the drawn outline. Beside a wall less than about 10 degrees off square, the witness lines start
on the wall faces as drawn, so they are never longer than the house and the distance the chain stands off it.

The `φ` call-out sits **on** the diameter, through the centre,
where a room name would otherwise be. Move the *name* with `label "…" at (x,y)`, since the compiler
never relocates a dimension to make room for a label. A `dim radius` or `dim diameter` you wrote
yourself that says the same as the automatic one, at the same place, is drawn once. Arc-length dimensions are not
implemented.

### Strip (v1.13)

```
strip <right|left|down|up> at (x,y) gap <mm> [height|width <mm>] {
  room [id=<id>] size <main>[x<cross>] [label "<text>"] [uses <kind>…]
  …
}
```

A **row or column of rooms** laid out end to end. `<dir>` is the fill axis: the
first room stands at the origin (a `left` or `up` strip ends there), and each later
room stands against the far edge of the room before it, `gap` away, exactly as if it
were written `right-of`/`left-of`/`below`/`above` that room. With a `grid`, that edge
is the snapped one, so rooms whose sizes snap still meet. The shared cross dimension is the strip's `height` (for a horizontal
`right`/`left` strip) or `width` (for a vertical `down`/`up` strip). A room gives
its **main-axis extent** with `size <main>`, and may override the shared cross with
`size <main>x<cross>`. Declaration order is fill order.

`strip` is pure sugar: it expands to ordinary absolute-placed rooms during resolve,
so everything downstream — walls, doors, relational references **to** the strip's
rooms — is unchanged. It is a **plan-level block only** (nesting it inside a
component, control-flow block, `level`, or another strip is `E_STRIP_NEST`). A plan with `level`
blocks takes no strip at all: write its rooms in their `level`, each with an `id` and `right-of`, `left-of`, `below` or
`above` the one before, with the same `gap`. A room that
supplies no cross dimension while the strip supplies none is `E_STRIP_SIZE`.

```
strip down at (4000,0) gap 0 width 3000 {
  room id=r_bed  size 3000 label "Bedroom" uses bedroom
  room id=r_hall size 1400 label "Hall"    uses hall
  room id=r_bath size 1600 label "Bath"    uses bath
}
```

### Door

```
door [id=<id>] [<kind>] at (x,y) width <mm> [wall <ref>] [hinge left|right|near start|end] [swing in|out|inward|outward|into <room>] [slide left|right|both] [open <0..1>]
door [id=<id>] [<kind>] on <wall> at <pos> width <mm> [hinge …] [swing …] [slide …] [open …]
```

Drawn as an opening in the host wall, the open leaf as a thin **slab** (about 40 mm,
never more than 6% of the door's width) standing at its hinge jamb, and the
quarter-circle swing as a **solid** fine arc — on a plan a dash means above the cut
plane or hidden, and the path a leaf sweeps at floor level is neither.
`wall <ref>` pins the door to a wall by `id` or `kind`; otherwise the nearest
wall hosts it. `hinge` is relative to the wall's direction. Defaults: `hinge
left`, `swing in`.

**Which way `in` and `out` open.** `swing in|out` is relative to the wall's
**drawn direction**: `in` puts the leaf on the right-hand side of travel along the
wall as seen on the page (y grows downward), `out` on the left-hand side. So a
south wall drawn west to east, `{ (0,4000) (6000,4000) }`, under a building
above it, opens a `swing out` door **into** the building. An author thinking in
building terms writes the building-relative word instead:

- `swing inward` opens the leaf towards the one face of the host wall that has
  floor (the inside of the building, on an exterior wall); `swing outward` opens
  it away. Each resolves to the `in` or `out` it means, so the drawing,
  `describe()` and `lint()` are exactly those of that twin.
- A wall with floor on both faces (between two rooms) or on neither has no
  inside: [`E_SWING_SIDE`](error-codes.md#e_swing_side). Name the room instead,
  with `swing into <room>`.

```arch static
room at (0,0) size 6000x4000
wall id=w_s exterior thickness 200 { (0,4000) (6000,4000) }
door id=fire on w_s at 50% width 900 swing outward   # away from the building, however w_s was drawn
```

**Wall attachment (v1.13).** Instead of `at (x,y)`, place the opening **on** a
named wall at a position along it: `<pos>` is a percentage of the wall's length
(`40%`), an absolute distance in millimetres from the wall's start (`1200`), or
`center`. The point is computed by walking the wall's polyline, so the door is
pinned to that wall by construction (it can never be reported "off wall"). On a
slanted or curved wall the plan's `grid` can carry the point beside the wall; the
opening then stands on the wall's line straight across from it. An
unknown/ambiguous wall is [`E_ATTACH_WALL_REF`](error-codes.md); a position past
the wall is `E_ATTACH_POS_RANGE`, whose fix moves the opening to the nearest place at
that end where it fits. The fix needs review where a column stands in front of that place, or where another wall meets
the host between its ends, since the place then chooses which room the opening is in.

**`<pos>` is an expression (v1.27.0).** It takes the same arithmetic every other
numeric slot does — literals, `let` bindings, unit suffixes, calls — so a
generated run of openings can place itself along the wall instead of falling back
to `at (x,y)` and hand-computing each coordinate:

```arch
plan "Bays" {
  units mm
  let bay = 900
  wall id=w1 exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r1 at (0,0) size 6000x4000 uses living
  for i in 0..4 {
    window on w1 at bay * i + 600 width 700
  }
}
```

One thing to know about `%` here: inside `<pos>` it is the **percent suffix**, so
it always *ends* the expression rather than meaning modulo. `on w1 at 5000 % 3000`
is a parse error; write `on w1 at (5000 % 3000)` if you want the remainder.
Anywhere else in the language `%` is still the modulo operator. A position that
evaluates to a value outside the wall run — or to something that is not a finite
number at all — is `E_ATTACH_POS_RANGE`.

**Room-directed swing & vertex hinge (v1.13).**
- `swing into <room>` picks `in`/`out` so the leaf opens toward that room's side
  of the host wall. If the room doesn't border the wall it warns
  `W_SWING_ROOM_NOT_ADJACENT` and falls back to the default.
- `hinge near start|end` hinges the leaf at the door-segment end nearer the host
  wall's start/end vertex — independent of the wall's traversal wording.

```
door on w_south at 2000 width 1000 hinge near start swing into r_living
```

#### A door on a stair landing

`on <stair>.landing [<n>]`, among the clauses after the placement, stands the door on a landing of a
[turning stair](#vertical-circulation--stair-elevator-escalator-v121) instead of the floor: the entrance of a house whose basement stair turns at the
street, say. Write it on the storey the stair climbs from (`dir up`). With several landings the number
is required, counted from 1 as a person climbs; a stair with one needs none.

```arch static
level -1 "Basement" height 2350 {
  wall id=n exterior thickness 300 { (8000,150) (11000,150) }
  stair id=st6 dir up width 1000 {
    flight at (8300,2000) size 1000x1300
    landing at (8300,300) size 2260x1700
    flight at (9560,2000) size 1000x1560
  }
  door id=front at (9430,150) width 1010 wall n on st6.landing swing in
}
```

The landing's height is never written. It is the stair's own, the `level_mm` that
[`describe --facts stairs`](analysis.md) gives: here the landing is after riser 6 of 13, so 6 × 2350 / 13 =
1084.615 above the basement floor. A change to the stair moves the door. `head` stays the height of the
doorway itself, counted from the landing.

A stair that climbs past a storey that does not draw it is one climb to the next storey that does, and
the landing stands on that whole height: with two storeys of 2800 and a landing half way up, the door's
`sill` is 2800, the height `lint` measures the landing at and the 3D preview builds it at.

- The plan draws the door as any other, on the storey it is written on, and prints no level.
- `describe --json` gives the door `on: { "stair": "st6", "landing": 1 }` and, where the plan writes a
  height, `sill` (1084.615) and `head` (3184.615) above that storey's floor, and `level`, the level of
  the threshold (−1265.385 where `datum level 0` is the storey above).
- The doorway may go up past the storey's own wall into the one above: `E_OPENING_ABOVE_WALL` is
  reported only where the host wall writes a `height` below the storey's and the doorway passes it.
- A face of the door's wall must touch the landing (within half a `grid`, at least 1 mm), with the
  whole doorway between the ends of that edge. This, a stair that is `dir down` here, a missing
  number and a `winders` landing are [`E_DOOR_LANDING`](error-codes.md#e_door_landing).
- Before `width`, `on` still names the wall the door is in (`door on n at 50% width 1010 on st6.landing`).
- The clause stands on the same line as the word before it; it cannot start a new line.
- The stair is one of the door's own storey and body: a door outside a placed component cannot name a
  stair inside it, so write the door in the component.

- The door is a way into the storey it is written on, by the stair: it opens into the room the first
  flight stands in, never into a store drawn under the landing, and the storey above is reached up the
  rest of the stair. `access.edges[]` repeats `on`. A walk through it starts at the foot of the first
  flight and leaves the steps out, as a walk from a stair on any storey does. No fact calls it step-free.
  The way in is no wider than that flight: where the flight is the limit,
  [`W_PATH_TOO_NARROW`](error-codes.md#w_path_too_narrow) names the stair.
- A door from the landing into a room behind the wall joins that room to the stair's, but no walk is
  measured through it (`unmeasured`, `no_threshold`).

`lint` reads the door on its landing:

- [`W_SWING_OVER_STAIR`](error-codes.md#w_swing_over_stair) reports a leaf that sweeps a flight that
  meets the landing, never the landing itself.
- Furniture stands on the floor below, so no check compares it with the door. The door's leaf is compared
  with the other doors on the same landing.
- A written `head` is compared with a sloped roof and ceiling at the landing's height plus the `head`,
  where the storey writes its `height`.
- How another stair on the storey, or a door at another level, stands against the landing is not worked
  out, so the door is not compared with either. Where the storey has another stair, or the two doors
  meet on the plan, the [coverage report](analysis.md#coverage-what-lint-did-not-check) gives `landing-door`.

The 3D preview hangs one leaf and frame at the landing. Where the door continues into the wall
above, one straight run must span both jambs. The two walls can share a centreline or a face.
Extra points along the same straight line are fine. If a second wall crosses the threshold, a
window occupies the same spot or the preview cannot cut the run, the door stops at the lower
wall and the ledger gives the reason
(`landing-door-stops-at-storey-top`). A section or elevation also reports doors drawn too low.
If the slab of a third storey reaches the doorway, the leaf and frame stop at its underside.
On a stair that climbs past storeys the landing can stand over the door's own storey. A wall of the
door's own storey that stands past the landing is cut as above. Otherwise the doorway is cut in the
wall of the storey its sill stands in and of the one over that, by the same rules. That wall must
stand on the door's own, with its thickness, and reach the head or the storey above, with no other
wall across the threshold. If not, the door is not built, and the same ledger row says why (`not_built`).

Leave a `void` over the whole landing. At an internal door, extend it at least 150 mm past the far
face of the doorway so the visitor can step through. Where the slab still covers part of the landing
or that step, the preview keeps the slab, reports `landing-door-slab-crosses` and blocks the walk
through the door.

#### Door kinds (v1.25)

A bare **kind** word may lead the statement, after any `id=` — the same shape as
`room polygon` / `room circle` / `dim faces`:

| kind | what is drawn in the reveal | swing arc? |
| --- | --- | --- |
| `hinged` *(default)* | leaf slab + solid quarter-circle swing arc | yes |
| `sliding` | two bypass panels on two fine tracks | no |
| `barn` | a surface-hung panel on its **dashed** top-hung track, which overruns the far jamb | no |
| `bifold` | two folding leaves, the fold hinge and the **dashed** head track | no |
| `pocket` | a panel and the **dashed** (hidden) wall cavity it slides into | no |
| `garage` *(v1.31)* | a sectional panel in the reveal, plus its **dashed** overhead projection | no |
| `double` | two leaf slabs, each half the width, hung on the two jambs and closing onto each other at the centre, each with its solid swing arc | yes, two |
| `glazed_sliding` | one fixed and one moving glass panel, drawn in the window's glazing ink, with an arrow on the moving panel; with `slide both`, two of each | no |

Every panel is a slab drawn with the same pen as a hinged leaf, and a dash is never
decoration: it marks what is above the cut plane (a track, a parked garage panel) or
hidden inside the wall (a pocket's cavity).

`hinged` is the default **and writing it is identical to omitting it** — a plan
that names no kind compiles to exactly the bytes it always did.

**Only a hinged or `double` door has a swing arc**; a `double` door has two, one per leaf,
and every rule that reads a swing (`W_SWING_OBSTRUCTED`, `W_LEAF_ACROSS_DOORWAY`, the clear
zones, `repair`, `finish`) reads each leaf as drawn. A swinging leaf wider than 1219 mm
(48 in) is [`W_LEAF_TOO_WIDE`](error-codes.md#w_leaf_too_wide): a wide doorway is a `double`
door, whose leaves are each half its width. For every other kind the leaf sweeps
nothing, so [`W_SWING_OBSTRUCTED`](error-codes.md#w_swing_obstructed) cannot apply
to it — which is why that warning's remedies now name them. The rules that measure
the *doorway* rather than the leaf are unchanged for every kind: you still walk
through it, so `W_DOORWAY_BLOCKED` and `W_DOOR_CLEARANCE` still fire, and a door of
any kind connects the same two rooms in `describe --json`.

**`swing` means something different per kind.** It is deliberately reused rather
than joined by a second handed keyword, because "which normal side of the wall" is
genuinely the same property in each case — and it is the one handed rule already
proved correct under `place … mirror`:

| kind | `swing in\|out` selects |
| --- | --- |
| `hinged`, `double` | which side of the wall the leaf (both leaves) sweeps to |
| `barn` | which **face** of the wall the panel hangs on |
| `bifold` | which **face** the panels fold toward |
| `sliding`, `pocket` | *not accepted* — the panel stays in the plane of the wall, or inside it |
| `garage` | *not accepted* — the panel parks overhead **inside**, and which side that is is derived from which face has floor |

**`slide left\|right`** is which way the panel travels to open, read along the host
wall's traversal direction exactly as `hinge` is (so a mirrored `place` carries it
correctly with no flip). Default `left`. **`open <0..1>`** is how far the panel is
**drawn** open — 0 closed, 1 fully open, default 0.5. It is a drawing fact and
nothing else: no measurement, no lint rule and no `describe --json` field reads it,
so a door cannot be made to satisfy a check by being drawn ajar. Outside `[0,1]` it
is [`E_DOOR_OPEN_RANGE`](error-codes.md#e_door_open_range) with a clamping fix.

**`slide both`** parts a `barn` or `pocket` door into **two leaves of `width/2`**, one parking
past each jamb, as a pair of sliding doors that open from the middle. Each leaf is the kind's
one-leaf drawing for a door of `width/2`: a `barn` pair hangs on its `swing` face from a dashed
track running from the centre to one leaf width past each jamb, and its closed panels meet at the
centre (`swing into <room>` puts both leaves and the track
in that room), and a `pocket` pair runs into a dashed cavity `width/2` long past each jamb. `open`
moves each leaf by that fraction of its own travel. `width` is still the one structural opening,
and both leaves park clear, so lint reads the whole `width`; `describe --json` reports
`slide: "both"` on such a door (and no `slide` on any other). A `pocket` pair needs half its width
plus end clearance past **each** jamb, or one [`W_POCKET_RUN`](error-codes.md#w_pocket_run) per
short side.

A `glazed_sliding` door with `slide both` is a patio door of **four panels**: the outer two are fixed
and the middle two slide outwards over them, each with its arrow. Each half is drawn as a
`glazed_sliding` door of `width/2`, and the two moving panels meet at the centre when closed. They
share the track on the side towards the inside of the building, the face of the wall that has floor,
so there is no clause for it; with floor on both faces or on neither it is the default `swing` face. The
panels stay in the reveal, so lint reads half the `width`, the middle half, as the way through, and
`describe --json` reports `slide: "both"` here too. `sliding` and `bifold` do not take `slide both`:
there it is [`E_DOOR_KIND_CLAUSE`](error-codes.md#e_door_kind_clause) at the word `both`.

```arch
plan "Slide both" {
  units mm
  wall id=w1 interior thickness 150 { (0,0) (7000,0) }
  room id=living at (0,-3500) size 7000x3500 label "Living"
  room id=bedroom at (0,0) size 7000x3500 label "Bedroom"
  door barn on w1 at 50% width 2000 slide both swing into bedroom open 1
}
```

```arch
plan "Patio door" {
  units mm
  wall id=w1 exterior thickness 250 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=living at (0,0) size 5000x4000 label "Living"
  door glazed_sliding on living.bottom at center width 2700 slide both
}
```

**A `garage` door takes `lift` and no other clause**, and each refusal is its own argument. `hinge`
and `slide` because the leaf travels **up**, not around a jamb and not along the wall.
`swing` because the panel parks overhead *inside the building*, and which side that is is a
fact about the plan. For walls at least 400 mm thick, the resolver looks for floor 1 mm
past each face. If both sides give the same answer, it checks again one wall thickness
from the centreline. On thinner walls it uses that second distance, and where it finds no floor there, a
rectangular room that ends before it. (When neither side is a room — a garage door in
a garden wall — the projection falls back to the wall's own `+normal` side.) And `open`
because a sectional door retracts **vertically, out of the plan's cut plane**: there is no
intermediate position a plan can draw, so a clause that changed nothing would be silent-error
design.

The overhead projection is a rectangle the width of the opening and half that deep, capped at
1200 mm so a wide double door does not throw a two-metre dashed band across the cars. A door that
writes `lift` draws the panel's own depth instead. It is
**dashed**, which is the drawing's standing convention for anything above the cut plane —
the same statement an `upper_cabinet`, a [`roof`](#roof--the-eaves-projection-line-v129) eaves line and a [`void`](#void--a-hole-in-the-floor-v129)
make.

**`lift standard|high <mm>|vertical`** says where the panel of a sectional `garage` door goes when it
opens, and the plan draws how far it reaches into the room, from the inner face of the wall. The clause stands
on the door's own line, `<mm>` included; on the next line `lift` is a name or a call:

| written | the panel | depth drawn |
| --- | --- | --- |
| no `lift` | not stated | half the width, at most 1200 mm |
| `lift standard` | turns level at the head | the door's `head` |
| `lift high <mm>` | goes `<mm>` up the wall above the head, then turns level | the `head` less `<mm>` |
| `lift vertical` | goes straight up the wall | none: the closed panel and its two ticks stay |

`<mm>` counts from the head of the opening up to where the panel turns level; a clear height above
the finished floor is the `head` plus it. The depth is the panel's alone, with no allowance for
track or springs, and no figure is printed on the plan. `standard` and `high` need a `head` written
on the door, because a depth drawn from the default head would look measured; a door without one, a
length of 0 or one that is not below the `head` is [`E_DOOR_LIFT`](error-codes.md#e_door_lift). The panel is
drawn whole even where the room is shallower, across the wall opposite and past it. `describe --json`
reports `lift` on such a door, with `overhead_depth_mm` beside the `clear_depth_mm` it has to fit in, and
`headroom_mm`, how far above the head the lowest point of the ceiling, the roof or the wall's height is over the
whole panel ([Analysis](analysis.md#the-headroom-over-a-sectional-door)); no lint rule compares them.

```arch
plan "Sectional door" {
  units mm
  height 5000
  wall id=shell exterior thickness 240 { (120,120) (5430,120) (5430,8880) (120,8880) close }
  room id=hall at (120,120) size 5310x8760 label "Hall"
  door garage id=gate at (2775,120) width 3500 wall shell lift high 1200 head 3500
}
```

A `glazed_sliding` door is a terrace or patio door. It takes the `slide` and `open` clauses of
the sliding family, and it counts as a door in the access graph, the schedule and `describe`.
`slide` says which way the moving panel goes; left out, it is `left`, as for every sliding kind.

A `sliding` or `glazed_sliding` door has two panels and only one moves, so a person passes through half
the doorway; of the four panels of `slide both` the middle two move, which leaves half too. [`W_DOOR_CLEARANCE`](error-codes.md#w_door_clearance) and the route width read **half** the
door's `width`, the nominal share of one panel of two, as they read one leaf of a `double` door. A
1500 mm `sliding` door is estimated at 690 mm clear: 750 less the 60 mm allowance. For one panel that
leaves the whole doorway free, write `pocket` or `barn`: both keep the whole `width`.

**The sizes of a swinging leaf: `leaf <mm>` and `clear opening <mm>`.** A door schedule often gives three
widths: the hole in the wall, the door that hangs in it, and what is left to walk through. `width` is the
first. A `hinged` or `double` door may write the other two, both or either, on its own line and in any order:

| written | what it says | left out |
| --- | --- | --- |
| `leaf <mm>` | the door itself. It is drawn and swings at this size, centred in the hole, so each side gives up the same | the leaf fills the hole |
| `clear opening <mm>` | what the door leaves to walk through, as its maker or designer states it. It draws nothing | the clear width is estimated, one leaf less 60 mm |

On a `double` door `leaf` is **one** leaf and `clear opening` is the width with **both** open, so `width 1800
leaf 850 clear opening 1580`. The checks read **one** leaf, half of that, since the second leaf is often bolted:
790 here. The plan itself, `describe()` and the schedule keep the figure as written. The sizes have to fit: a
leaf wider than the hole or a clear opening wider than the leaf (two leaves together, for both, on a `double`
door) is [`E_DOOR_LEAF`](error-codes.md#e_door_leaf), and so is a size of 0. Any other kind refuses them with
[`E_DOOR_KIND_CLAUSE`](error-codes.md#e_door_kind_clause). Neither is moved to the `grid`: a maker's size is not
on one.

The rules about the leaf, its swing and [`W_DOOR_CLEARANCE`](error-codes.md#w_door_clearance) among them, read
`leaf`. The ones about getting through, such as [`W_PATH_TOO_NARROW`](error-codes.md#w_path_too_narrow), read
`clear opening` where it is written and the estimate where it is not. `describe --json` gives `leaf` and
`clear_opening` on the door, and `clearOpening` beside `estimatedClearWidth` on its edge of the access graph.
`schedule openings` gains a LEAF and a CLEAR column when some door writes them.

```arch
plan "Door sizes" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (3000,0) (3000,4000) }
  room id=living at (0,0) size 3000x4000 label "Living"
  room id=bed at (3000,0) size 3000x4000 label "Bedroom"
  door id=front on shell at 1500 width 1000 leaf 926 swing inward
  door id=inner at (3000,2500) width 900 leaf 826 clear opening 765 wall p hinge left swing in
  schedule openings
}
```

**What `width` means.** On every kind, `width` is the **structural opening**: the gap cut through
the wall from jamb to jamb, along the wall's line. It is the figure `describe --json` reports. It
is not the moving leaf and not the clear glass. A `sliding` or `glazed_sliding` panel is drawn at
55% of `width`, so the two overlap by 10% when closed, and on the drawing a panel pushed fully open
leaves 45% of `width`. With `slide both` each of the four is 27.5% of it, and fully open the middle pair leaves
the same 45%. Lint does not read that 45%. It reads a nominal figure, as it does for any
door: half the `width` for both kinds. ArchLang models no frame, so it has no clear-glass figure. A window's `width` is the
same gap.

**Other clauses are refused, not ignored.** `hinge` is hinged-only (a `double` door has a
leaf on each jamb, so there is no side to choose) and `slide`/`open` are sliding-family-only; the wrong pairing is
[`E_DOOR_KIND_CLAUSE`](error-codes.md#e_door_kind_clause) with a machine-applicable
fix that deletes the clause. A sliding-family or `garage` door on a wall whose hosting
edge is an `arc` is [`E_DOOR_KIND_CURVED`](error-codes.md#e_door_kind_curved) — a straight panel
on a straight track has no meaning on a curved reveal, and drawing one anyway would
be a wrong drawing with no diagnostic. A `double` door is accepted there, as a hinged one
is: each leaf hangs on its own jamb, the pair closing along the chord between them, and both
swings are measured where they are drawn. The clauses after the placement come in any order ([Clause order](#elements)).

A `pocket` door needs its own width plus end clearance of clear wall past the
slide-side jamb, or [`W_POCKET_RUN`](error-codes.md#w_pocket_run) — measured, and
truncated at any other opening inside the run, because a panel cannot slide through
a window either.

**Every kind** — a jamb is a jamb — must leave at least the wall's own thickness of
wall between it and a **corner**, or
[`W_DOOR_NEAR_CORNER`](error-codes.md#w_door_near_corner). The drawing is correct
either way (the nib is drawn, and mitred into the neighbouring run); what the warning
says is that at page scale a sliver shorter than the wall is deep stops reading as
wall and reads as a chamfer on the corner, and has no returned face to carry a frame
and architrave. A corner means the run **ends** there and the wall goes somewhere
else, so a wall's free end, a redundant collinear vertex, a partition teeing into a
run that carries straight past it, and a **tangent** arc/straight hand-over are none
of them corners. On a curve the nib is an **arc length**, not a chord, measured at
the narrow face for parallel jambs and at the centreline for radial window jambs.

The same holds where a wall **tees into or crosses** the run, or meets it at a corner, for
doors, windows and cased openings alike: a jamb must leave at least the larger of 100 mm and
half the wall's thickness between it and the meeting wall's **face**, and no wall may stand
inside the span, or [`W_OPENING_AT_JUNCTION`](error-codes.md#w_opening_at_junction). (A door
`W_DOOR_NEAR_CORNER` reports is that warning's alone at the corner: one defect, one
warning.) Two openings on one run may not share wall or leave less than a 100 mm mullion
between them ([`W_OPENING_OVERLAP`](error-codes.md#w_opening_overlap)), and a door or cased
opening whose side spans two rooms, each by at least a jamb's nib, is
[`W_CONNECTOR_AMBIGUOUS`](error-codes.md#w_connector_ambiguous): which room it opens into
is then a guess. Each warning quotes only moves it has checked along the run.

```arch
plan "Door kinds" {
  units mm
  wall exterior thickness 200 { (0,0) (14000,0) (14000,5000) (0,5000) close }
  wall id=p1 partition thickness 100 { (4000,0) (4000,5000) }
  wall id=p2 partition thickness 100 { (9000,0) (9000,5000) }
  room id=west   at (0,0)    size 4000x5000 label "West"
  room id=middle at (4000,0) size 5000x5000 label "Middle"
  room id=east   at (9000,0) size 5000x5000 label "East"
  door id=front on exterior at 5% width 1000 swing in
  door sliding  on p1 at 25% width 1400
  door pocket   on p1 at 75% width 900  slide left open 0.4
  door barn     on p2 at 30% width 1100 swing out slide left
  door bifold   on p2 at 70% width 1500 swing in  slide right
  door garage   on exterior at 58% width 2400
}
```

### Window

```
window [id=<id>] [<kind>] at (x,y) width <mm> [wall <ref>] [hinge left|right] [reveal <face> <mm>] [frame <mm>]
window [id=<id>] [<kind>] on <wall> at <pos> width <mm> [hinge left|right] [reveal <face> <mm>] [frame <mm>]
```

An opening drawn the way a window block is: both wall faces carried across it,
**double glazing** (two panes centred in the wall, a quarter of its thickness apart),
and a **sill** standing proud of the exterior face. Which face is exterior is read off
the plan. The drawing checks each side separately, one wall thickness from the
centreline and, on walls at least 400 mm thick, also 1 mm past the face. A room
or `void` at either point makes that side inside. The near point can find a shallow
room and the farther point can find one set back from the wall. On a thick wall
the plan checks the true curved room boundary. Only a window with exactly one
inside side gets an exterior sill. An interior window or one in a free-standing
wall draws no sill. The `on <wall> at <pos>` attachment form works exactly as
for doors. Two windows can run round a corner: see [Openings by relation](#openings-by-relation).

#### Window kinds

A bare **kind** word may lead the statement, after any `id=`, as on a door. A window with no
kind word says nothing about how it opens, and draws as above.

| kind | the window | what is drawn |
| --- | --- | --- |
| `fixed` | a pane that does not open | one glass line on the wall's centreline instead of two |
| `casement` | a sash hinged on one jamb | both glass lines and a chevron with its point on the hinged jamb |
| `tilt` | a sash hinged along its foot | both glass lines and a small circle at mid-span |
| `tilt_turn` | a sash that does both, sold as tilt and turn | both glass lines, the chevron and the circle |
| `sliding` | a sash that slides along the wall | both glass lines and a two-headed arrow at mid-span |

`hinge left|right` names the hinged jamb of a `casement` or `tilt_turn` window. It reads along the
wall's direction, as a door's `hinge` does, and follows a mirrored `place` the same way. Leave it
out when the plan you are copying does not say: the chevron then stands on both jambs, so the
drawing states no hand. Nothing supplies a side for you, not a default and not `set`. On any other
window the clause is [`E_WINDOW_KIND_CLAUSE`](error-codes.md#e_window_kind_clause), with a
machine-applicable fix that deletes it.

The kind reaches `describe --json` as `windows[].kind`, the TYPE column of
`schedule openings`, a row of the `legend` and Plan JSON (`window_kind`, and `hinge` beside it). Every mark stays inside the wall's thickness and the opening's width, so a
kind moves nothing else on the sheet. A kind reads no height: a `fixed` window draws the same at
`sill 0` and `sill 900`. A `fixed` or `tilt` window is no way onto a balcony, whatever its sill
([`W_BALCONY_NO_DOOR`](error-codes.md#w_balcony_no_door)).

```arch
plan "Window kinds" {
  units mm
  schedule openings
  legend
  room id=a at (0,0) size 6000x4000 label "Living" uses living
  walls from rooms exterior 300 partition 100
  door on a.left at center width 1000 swing into a
  window tilt_turn on a.top at 1500 from start width 1500 hinge left sill 900
  window fixed on a.top at 4500 from start width 1500 sill 900
  door glazed_sliding on a.bottom at center width 2400 slide right
}
```

#### Where the frame stands in the wall

Without these clauses a window stands in the middle of its wall. In a thick wall the frame often stands near one face,
and two clauses say where:

- `reveal outside|inside|<room> <mm>` is the distance from that face of the wall to the near side of the frame.
  `inside` is the face with floor beside it (a room or a `void`), `outside` the other, as for the sill. A room's id names
  the face that room is on, which is how to write it in a wall between two rooms.
- `frame <mm>` is the depth of the frame across the wall. Where `reveal` is written without it, the frame is taken as
  60 mm deep. Written alone, it stands in the middle of the wall.

The distance before the frame, the frame and what is left behind it add up to the wall's thickness, so measure to the
frame, not to the glass. In a 480 mm wall, `reveal outside 100 frame 70` leaves 310 mm inside.

```arch
plan "Frames in a thick wall" {
  units mm
  room id=a at (0,0) size 5000x4000 label "Living" uses living
  room id=b at (5000,0) size 4000x4000 label "Study" uses office
  walls from rooms exterior 480 partition 300
  window on a.top at center width 1200 reveal outside 100 frame 70
  window on b.top at center width 1200 reveal inside 0 frame 70
  window on b.right at center width 1000 frame 90
  door on a.left at center width 1000 swing into a
  door between a and b at 1000 from start width 900
}
```

The glass and the mark of the window's kind move with the frame, and a written `frame` also draws its two jambs. The sill
stays at the exterior face. The marks are drawn smaller near a face, since nothing is drawn outside the wall. In a component, `<room>` is a
room of that component, and the faces follow a mirrored or turned `place`. Two windows that meet `at corner` must write the
same `reveal` and `frame`, and with a `reveal` their walls must be equally thick. A window that writes
either clause and whose wall is marked `status demolish` is drawn in the standing wall that takes it, whose thickness its frame must fit.

| Code | When |
|------|------|
| [`E_REVEAL_SIDE`](error-codes.md#e_reveal_side) | `outside` or `inside` in a wall with floor on both faces or on neither, or a room that is not on exactly one side of the wall |
| [`E_REVEAL_DEPTH`](error-codes.md#e_reveal_depth) | a distance below 0, a frame of 0 or less, or the two together deeper than the wall. Equal is allowed |
| [`W_LENGTH_IN_METRES`](error-codes.md#w_length_in_metres) | a distance or a frame under 2 mm, without a unit, that would fit the wall as metres: `frame 0.07` |

`describe --json` gives the three depths as [`windows[].reveal`](analysis.md), and Plan JSON carries
the clauses as `reveal: { from, mm }` and `frame`. Both clauses are read only on the window's own line, and only as far as
they are not followed by `=` or `(`, so a binding or a component may have either name. They change nothing but the drawing and
these facts: no lint rule reads them. `transform --scale` leaves them as they are, as it leaves the wall's thickness. Doors and cased openings do
not take them yet, and the 3D package still builds the frame in the middle of the wall.

### Opening (v1.3)

```
opening [id=<id>] at (x,y) width <mm> [wall <ref>]
opening [id=<id>] on <wall> at <pos> width <mm>
```

A **cased, leaf-less gap** — it voids the wall like a door does, but draws no leaf
and no swing arc and no glazing. Use it where two spaces flow into one another
without a door: a living room into a hall, an open-plan kitchen, a wide cased
passage. Like a door, an `opening` **connects two spaces** in the
[access graph](analysis.md) — but because there is no leaf to subtract, its clear
width equals its nominal width (a door loses ~60 mm to the leaf and stop). It also
takes the `on <wall> at <pos>` attachment form.

It is drawn the way an architect draws a cased opening: the wall solid is genuinely
severed, with the floor continuous through the passage and **only the capped jambs**
drawn. Nothing bridges the gap — no lintel line, no cover. It lives on the CAD layer
`A-DOOR`, not `A-GLAZ`.

```
opening id=o_living at (4000,3700) width 900 wall partition   # living ↔ hall, no door
opening on w_part at 50% width 900                            # centred on the partition
```

### Furniture

```
furniture <kind> [id=<id>] at (x,y) [size <w>x<h>] [label "<text>"] [rotate <degrees>] [in <room>]
furniture <kind> [id=<id>] against wall <ref> [segment <n>|<selector>] [offset <mm>] [side left|right] [size <along>x<depth>] [label "<text>"] [in <room>]
furniture <kind> [id=<id>] in <room> centered [size <w>x<h>] [label …] [rotate …]
furniture <kind> [id=<id>] in <room> anchor <a> [flush] [inset <mm>] [size <w>x<h>] [label …] [rotate …]
furniture <kind> [id=<id>] against <room>.<edge> [offset <mm>] [size <along>x<depth>] [label …]
… [rotate <degrees> | facing <id>] [mirror] [clear front|sides|left|right <mm> [<allow>]…]… [clear corners [<allow>]…] [in <room>]
furniture <kind> [id=<id>] polygon (x,y) (x,y) (x,y) … [label "<text>"] [in <room>]
furniture <kind> [id=<id>] back (x,y) (x,y) … depth <mm> [side left|right] [label "<text>"] [clear front <mm> [allow <kind>]…] [in <room>]
furniture island … seating top|right|bottom|left stools <n> overhang <mm> [clear behind <mm>]
furniture island polygon … seating edge from (x,y) to (x,y) stools <n> overhang <mm> [clear behind <mm>]
furniture <kind> … sections height <mm> { <section> height <mm> … }
<section> = drawer | oven | microwave | cabinet
<allow> = allow <kind> [within <mm>]
```

**`rotate` takes any multiple of 90 degrees.** Angles wrap at 360. For example, `rotate -90`
gives the same turn as `rotate 270`, and `rotate 450` gives the same turn as `rotate 90`.
Other angles raise [`E_FURN_ROTATE`](error-codes.md#e_furn_rotate).

**`side left|right` after `against wall` is not your left or right.** On a wall drawn left to right
on the page, `side left` puts the piece below the wall and `side right` above it. Facing along the
wall from its first point to its next, `side left` is on your right as the plan is drawn: the side a
door's `swing in` opens to and `retaining right` marks. On a closed wall whose points run clockwise on
the page, `side left` is inside. With `in <room>` instead of `side`, the room picks the face.

A `polygon` placement takes its footprint from at least three vertices in perimeter order.
Coordinates accept expressions, and the last edge closes back to the first vertex. A polygon
accepts `label` and `in <room>`. See [polygonal footprints](furniture.md#polygonal-footprints).

A `back` placement draws an L-shaped, U-shaped or straight `worktop` or `counter`, or a kind ArchLang has no symbol for,
from the line its back runs on. Write two to six points with right angles between them, then the `depth`. `side` means
what it means after `against wall`, and the default is `left`. Every segment has its own front, and `clear front` is
measured from each. See [drawn from the back line](furniture.md#drawn-from-the-back-line).

For rectangular placements, omit `size` only for a kind with a catalogued footprint, even at an absolute point.
For example, `furniture wc at (0,0)` uses 400 × 700 mm. A sofa needs a size.

Every **catalogued** kind draws a real
plan symbol — a WC with a cistern, a bed with a headboard, a wardrobe with its hanging
rail and hangers — and ignores any `label`. Any other kind falls back to a schematic
**labelled rectangle**, which is the escape hatch for something ArchLang has no
symbol for. Its label is set at the furniture-label size, upright when it fits the rectangle,
turned to read up a tall piece when only that fits, and left off the drawing when it fits
neither way (it stays in `describe`). The catalogue is `archlang manifest --json`'s `fixtureCategories`, and every
kind is documented with its symbol, footprint and facing in
[Furniture & Fixtures](furniture.md).

**`mirror` swaps one piece's left and right.** A `sofa_l` drawn with its chaise on the left comes
out with it on the right, and the piece's back stays where `rotate`, `facing`, `against` or an
`anchor` put it:

```arch
plan "Two sofas" {
  units mm
  room id=a at (0,0) size 6000x4000 uses living
  walls from rooms exterior 300 partition 100
  furniture sofa_l in a anchor top-left flush size 2600x1800
  furniture sofa_l in a anchor top-right flush size 2600x1800 mirror
}
```

The word takes no axis, because it works in the symbol's own frame: with `rotate 90`, a page axis
would turn the back too. It sits among `rotate` and `facing`, in either order, and reads the same
bit a reflecting `place` does, so a mirrored piece inside a `place … mirror` draws the plain
symbol. A symbol with a vertical mirror axis has no left and right to swap and keeps its exact
bytes, so a plain `table` does not change. `describe()` and `lint()` do not move, except the `hand`
in `--facts symmetry`. Plan JSON carries it as `mirror: true`.

A piece can be placed three ways: absolutely with `at (x,y)` (optionally turned with
`rotate`), snapped **`against wall <ref>`** so its back sits on the wall and its
rotation is derived for you, or **relative to a room** (v1.13). A kind with a
catalogued footprint may **omit `size`** under any placement and take it (e.g.
`furniture wc against wall w1 in bath`) — `offset` is where the piece's **centre**
lands along the wall run. `against` reads the footprint as along × depth; `at` and
room-relative placement read it at the piece's quarter-turn (back north at `rotate 0`,
turned by a written `rotate`; with no `rotate` or `facing`, an `anchor` lays a kind whose
facing means something along the one walled edge it names, so
`furniture wc in bath anchor right` is `size 700x400` at `rotate 90`, while a `sofa_l`
keeps its `rotate 0` footprint). A kind with no
catalogued footprint still needs an explicit `size`. `in <room>` records which room
owns the piece (used by the lint rules).

Under a `grid`, an omitted size snaps as a written one does, and every placement reports a
footprint the grid moved with `W_GRID_SNAPPED`, naming the "catalogued size". They differ only
when the grid takes a side to 0. Under `at` and `in` that is `E_FURN_SIZE`, as a written size that
snaps to 0 is under any placement. Under `against` with no `size` it stays a `W_GRID_SNAPPED`
that names the side, so a `mirror` (50 mm deep) `against` a wall on `grid 200` is drawn 0 deep,
with a warning and no error: `against` snapped its footprint silently before it reported the snap,
and a plan that compiled then still compiles.

**Segment selectors.** On a wall of several segments, `segment <n>` (0-based, in the wall's
direction) says which one the piece backs onto. A selector can stand in its place and resolves to
exactly that number, so the plan draws, describes and lints as if the number were written:

- `segment north|south|east|west` picks the straight segment of a **closed** wall whose outward
  face, the side away from the floor the ring encloses, looks that way (north is up the page).
  On a courtyard ring that `walls from rooms` derived, the floor is outside the ring, so its
  outward faces look into the court. An authored closed wall is read the same way as any other
  closed wall: its floor is the side it encloses, even when it was drawn round a courtyard. An
  open wall has no floor side, so a compass word on it is refused. As with datums, the words
  are legal only in the root of a plan whose `north` is `up`; inside a placed component, or
  under any other `north`, they are [`E_DATUM_COMPASS`](error-codes.md).
- `segment containing <room>.<edge>` picks the straight segment whose centreline lies on that
  room edge's line and overlaps the edge. It works on open walls and inside components (in the
  component's own words). The edge is read as a datum, so a circle, a slanted polygon or an
  unplaced room is refused as a datum is, and a polygon's side reads its one run.

A selector that matches no segment, or several, is [`E_SEGMENT_SELECT`](error-codes.md), and the
message lists the candidate numbers. A derived wall is reached only the way `segment <n>` reaches
it, through its category (`against wall exterior` when the outer ring is the only exterior
wall). After `segment`, a bare compass word is always the selector; to use a variable with that
name as the number, write it in parentheses: `segment (east)`.

**Relations (ADR 0029).** Three clauses say what a piece is *for*, and the compiler derives or
checks the rest in closed form; it never searches for a layout.

- `against <room>.<edge> [offset <mm>]` backs the piece onto a room's own edge, which is how
  furniture reaches a wall `walls from rooms` derived (that wall has no id). The back lies on the
  room-side face of the one wall standing on that edge line, or on the edge line when none does;
  `offset` runs from the edge's start corner (`top`/`bottom` from `left`, `left`/`right` from `top`)
  to the piece's centre and defaults to the midpoint. The rotation is derived; `size` is
  along × depth and may be omitted for a catalogued kind. A wall beside the line, a part-covered
  span, two thicknesses or a run declared `open between` is [`E_FURN_AGAINST`](error-codes.md).
- `facing <id>` derives the quarter-turn: of the four turns, the one whose **front ray** (from the
  middle of the front edge, outward; `rotate 0` puts the back to the north) enters the target
  nearest. The target is another piece, a rectangular room, or a door, window or opening of the
  same plan or component, and may come later in the source. No hit is
  [`E_FACING_MISS`](error-codes.md), two equally near is `E_FACING_TIE`, and `facing` beside
  `rotate` or `against` is `E_FACING_CONFLICT`. A symmetric kind (a table) cannot face anything
  (`E_FACING_SYMMETRIC`), and a turn that would put a catalogued piece's back on the wrong side of its
  footprint (the short side of a wardrobe, the long side of a WC) is `E_FACING_TRANSPOSED`. `facing` never moves the piece.
- `clear front <mm>` and `clear sides <mm>` declare a depth to keep free in front, or along both
  edges beside the back. `clear left <mm>` and `clear right <mm>` ask for one of those edges, each with a depth
  of its own; neither may stand beside `clear sides`, which is both. Left and right are the piece's own: its symbol's at
  `rotate 0`, with the back at the top. They turn with the piece, and `mirror` swaps them. (`side left` after
  `against wall` is a side of the wall instead.) The clauses draw nothing; `describe()` reports the measured free depth and lint
  warns when a solid piece, a wall body, a door swing or a column stands inside it
  (`W_FURN_CLEAR_FRONT`, `W_FURN_CLEAR_SIDES`). Nothing has a default, and a catalogued
  clearance is a floor: a `clear front` shallower than it does not silence `W_FURN_CLEARANCE`.
- `clear corners` declares the rectangle where `clear front` meets each side written, as deep as that side one way
  and as the front the other. It takes no depth, and without `clear front` and a side it is
  [`E_FURN_CLEAR`](error-codes.md). `describe()` gives each corner as `clear.corners.left|right`:
  `{ side, front, short }`. `short` is the shortest straight move, sideways or ahead, that takes the worst obstacle
  out of the rectangle, and 0 when it is clear. Lint reports the worse corner once, as `W_FURN_CLEAR_SIDES`,
  unless the front or side warning of the same piece already names what stands there. `allow <kind>` after it lets a
  kind stand in the corners, listed as each corner's `allowed`; an `allow` on `front` or a side does not reach them,
  and `within` is an error here, as on `front`.
- `allow <kind> [within <mm>]`, after a zone's depth, names a kind of piece that is no obstacle in that
  zone: `clear sides 750 allow bedside_table within 600`. Repeat it for another kind. Kinds match by
  family. `within`, on any zone but `front`, is measured from the piece's back edge towards its front: the part of
  the allowed piece beside it must end inside that distance. Walls, columns and door swings always count, and
  a `clear front` with an `allow` does not silence `W_FURN_CLEARANCE` at any depth. Both words are read only on the line of the
  word before them, and not before `=` or `(`, so write `within 600`, not `within (600)`. A clause word is no kind (`at` and
  `mirror` included). The resolver refuses `allow any`, `allow door`, `allow wall` and `allow column`
  ([`E_FURN_CLEAR`](error-codes.md)).

**Stools at an island.** `seating` puts stools along one side of a `furniture island`.

```arch static
furniture island at (1200,1500) size 2400x1000 seating bottom stools 3 overhang 300 clear behind 900
```

- The `size`, or the outline, is the finished worktop. The cabinets under it stop `overhang` short of the seated
  side, and a dashed line on the plan marks where. The other sides don't move.
- The hob or sink an island draws stands on the cabinets, never on the overhang. It keeps its size, and moves only where
  part of it would stand past them. Where the cabinets are too small for it, it isn't drawn, and lint doesn't count it
  as the kitchen's.
- The side is the island's own `top`, `right`, `bottom` or `left` at `rotate 0`. It turns with `rotate` and `facing`,
  and `mirror` swaps left and right. An island drawn with `polygon` has no such sides: write the two corners of one
  edge, in either order, `seating edge from (0,0) to (2400,0)`. Its outline must have no corner that turns inward.
- `stools` takes a whole number from 1 to 100. The stools stand outside the worktop against that side, evenly spaced,
  each on 400 by 400 mm of floor. Less than 400 mm of side for each is an error.
- The clause needs an island placed `at (x,y) size WxH` or drawn with `polygon`. Don't count the stools in `size`.
- Lint reads the worktop and each stool, by its own outline, wherever a piece of furniture is read: overlaps, walls,
  doors, stairs, voids and the width of a walk. `repair` moves the stools with their island.
- Less than 600 mm of side for each stool is [`W_SEAT_SPACING`](error-codes.md#w_seat_spacing), which says how many fit.
- `clear behind <mm>` asks for free floor behind the stools. It is measured from each stool's outer face straight out
  from that side, at any angle, to the nearest wall, piece of furniture, column or door swing.
  [`W_FURN_CLEAR_FRONT`](error-codes.md#w_furn_clear_front) says when less is left. Without it nothing is measured there.
- A `stool` or chair you write on top of one of these stools is
  [`W_SEAT_DRAWN_TWICE`](error-codes.md#w_seat_drawn_twice).
- One island takes one seated side for now. A second clause is [`E_FURN_SEATING`](error-codes.md#e_furn_seating).
- `describe()` keeps one furniture entry. Its `seating` gives the seated edge and where each stool stands, and `cabinet`
  gives the outline of the cabinets. A `clear behind` adds `seating[].clear`.

**Appliances in a tall cabinet.** `sections` lists what a `tall_cabinet`, `pantry` or `larder` holds, from the floor up.
Write it after the cabinet's place and size, here for an oven with a microwave over it:

```
sections height 2400 {
  drawer height 300
  oven height 600
  microwave height 450
  cabinet height 1050
}
```

- `sections height` is the height of the whole cabinet over the finished floor. Here the oven starts at 300 mm and the
  microwave at 900 mm.
- A section is a `drawer`, an `oven`, a `microwave` or a `cabinet` with doors. Any of them can repeat, up to 24 in all.
- The heights must add up to the cabinet's, to a thousandth of a millimetre. If they fall short or run over,
  [`E_FURN_SECTIONS`](error-codes.md#e_furn_sections) gives both totals. Nothing is stretched and no gap is filled.
  A division such as `2000/3` three times over makes up 2000. A length in feet and inches is first rounded to a whole
  millimetre by itself, so `3ft` is 914 mm and three sections of `1ft` are 915 mm. Write that cabinet as `3 * 1ft`.
- The plan, the checks and `schedule fixtures` read one cabinet, just as they do without the block. `clear front` is
  measured once for the whole cabinet.
- `describe()` keeps one furniture entry, with the cabinet's `height_mm` and its `sections`. The 3D preview builds each
  front inside one case of that height.
- Start the block on the piece's line or the next one. A cabinet drawn with `polygon` takes no `sections`.

Each clause shows in `describe()` only when written (`relation`, `facing`, `clear`, `seating`, `sections`). Undeclared,
lint still reports a chair at a table or desk in the same room drawn with its back to it
([`W_SEAT_FACING_AWAY`](error-codes.md)).

Five symbols draw their own seats inside their footprint, which is the whole zone, seats included:
`dining_table` and `meeting_table` (chairs along the sides and one at each end), `workstation`
(desk chairs along its two long sides), `reception_desk` (the staff chair inside its L) and
`bar_counter` (stools along its front). Do not add a `chair`, `office_chair`, `outdoor_chair` or
`stool` there: one that stands on a drawn seat, or within `seatTableReachMm` behind it, is drawn
twice ([`W_SEAT_DRAWN_TWICE`](error-codes.md)). To place the seats yourself, write the plain piece
(`table`, also for a bar, or `desk`) instead. A `counter` needs a wall behind it and clear floor where
the stools stand, and a long `island` draws a hob.

**Room-relative placement (v1.13).** `in <room> centered` centres the fixture in
that room's box; `in <room> anchor <a> [inset <mm>]` snaps it to a corner or edge.
The anchor `<a>` is one of `top-left`, `top`, `top-right`, `left`, `center`,
`right`, `bottom-left`, `bottom`, `bottom-right`; `inset` (default `0`) pulls it in
from the referenced edge(s). The `in <room>` here both positions **and** owns the
fixture. An unknown room, or a relational room that could not be placed, is
[`E_PLACE_REF`](error-codes.md).

**`flush` — measure from the wall face, not the centerline.** A room's rectangle is
drawn on wall **centerlines**, so `anchor bottom` with `inset 0` puts the piece's back
half a wall thickness *inside* the solid (a `W_FURNITURE_WALL_COLLISION`) — the reason
you would otherwise hand-write `inset 100` for a 200 mm wall you never named. Adding
`flush` re-bases `inset` (still defaulting to `0`) onto the **inner face** of the wall
behind each anchored edge: centerline + thickness / 2, toward the room. So
`anchor bottom flush` sits on the plaster, and `anchor bottom flush inset 50` sits
50 mm off it.

The rule is per edge and independent, so a corner anchor can be flush on one edge and
room-referenced on the other, and an anchored edge with **no** wall behind it simply
keeps the room-rectangle reference (there is no face to measure from). `flush` is a
position rule only — it composes with the derived rotation below, and it needs an
anchored edge: on `centered` (or the equivalent `anchor center`) it is
[`E_FURN_FLUSH`](error-codes.md). It comes before `inset`, which it re-bases.

An anchor also **derives the rotation** of a wall-requiring fixture you did not turn
by hand: the anchored edge names the wall its back should face. It is derived only
when that answer is unique — the edge must be walled, and the footprint's aspect must
allow it as the back — and an explicit `rotate` always wins. A fixture left facing the
room is [`W_FIXTURE_BACK_TO_ROOM`](error-codes.md), with a `rotate` fix. See
[Furniture & fixtures](furniture.md).

```
furniture bed  in r_bed    anchor top-left inset 300 size 1500x2000 label "Bed"
furniture sofa in r_living centered                  size 2000x900  label "Sofa"
furniture wc   in r_bath   anchor bottom flush       size 400x700   # back on the wall face
```

The full placement rules, the fixture symbol catalogue, and the
fixture-aware lint checks live on the dedicated **[Furniture & fixtures](furniture.md)**
page. Standard fixtures are also importable components at typical residential sizes:

```
import "lib/fixtures.arch": wc, basin, shower
wc(6200, 4600)
```

### Dimension

```
dim [faces|clear] (x1,y1)->(x2,y2) [offset <mm>] [text "<override>"]
```

A dimension line offset perpendicular from the measured segment, with tick
marks and a label. Without `text`, the measured length (mm) is shown. Endpoints
are measured verbatim (never grid-snapped) and a zero `offset` draws the line on
the measured segment itself, with no witness lines.

**Which side it lands on is the endpoint ORDER.** The offset runs to the
*right* of from→to as drawn, so `dim (0,6000)->(7000,6000) offset 500` reads below the
plan while the same pair reversed reads above it. Getting this backwards pushes
the line into the building, across labels and poché — the advisory
[`W_DIM_INSIDE`](error-codes.md), whose machine-applicable fix swaps the two
endpoints for you. The swap mirrors the line *across the segment being measured*,
so it is offered only when that actually reaches the outside: a dimension whose
run cuts through the plan reads inside either way, and keeps the warning with no
automatic edit. If the plan compiles, the drawing fits its sheet and swapping would introduce
[`W_DRAWING_OVERFLOW`](error-codes.md#w_drawing_overflow), `archlang fix` leaves the
dimension in place and can still apply other edits. In `--json`, look for the reason
in `skipped` and the remaining `W_DIM_INSIDE` in `unresolved`. Try a smaller offset
or a larger sheet, then preview with `archlang fix plan.arch --dry-run`.

The number rides just outside its line, on the side the offset points, so a negative
`offset` puts the line *and* its number on the left: `dim a->b offset -k` draws
exactly what `dim b->a offset k` draws.

**A `text` that reads as a length must agree with the line.** When the whole text is a
number with an optional `mm`, `cm` or `m` (`4000`, `4,000`, `3.5 m`), lint reads it at its
own written precision and warns when the measured span, rounded to that last digit, is a
different number ([`W_DIM_TEXT_MISMATCH`](error-codes.md)). So `4000` stands for
3999.5–4000.5 mm and `3.5 m` for 3450–3550 mm, and copying the number the drawing would print
never warns. Any other text (`VARIES`, `EQ`, `2300 clear`, `R9000`) is not checked.

#### `faces` / `clear` — let the walls place the endpoints

A room rectangle's edges are wall **centerlines**, so a hand-written overall dim
between two room corners is short by half a wall thickness at each end — the
classic "the drawing says 10000 but the building is 10300" mistake (and the
`text` override written to match it is wrong the moment the wall changes).

Both forms push each endpoint along the measurement axis, away from the other
one, onto the face of the wall that endpoint runs into:

| Form | Each endpoint lands on | Measures |
|------|------------------------|----------|
| `dim faces …` | the **outer** face | the outside-to-outside span |
| `dim clear …` | the **inner** face | the clear (free) width between the walls |

```arch
plan "Faces" {
  units mm
  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r at (0,0) size 5000x4000 label "Studio"
  dim faces (0,4000)->(5000,4000) offset 600   # prints 5200, not 5000
  dim clear (0,2000)->(5000,2000) offset 0     # prints 4800 — the clear width
}
```

Each endpoint uses the nearest perpendicular wall in reach that crosses the
measurement line. At a corner, each end of a wall counts for another half of its
thickness along the wall. If no such wall crosses the line, a nearby perpendicular
wall end can still supply the face. A point already on the requested face stays put.
A boundary fully opened by `open between` supplies no face. Across that opening,
a nearby wall end cannot substitute for a wall that crosses the measurement line.
An endpoint without a wall keeps its written coordinate and raises `W_DIM_NO_WALL`.

#### Automatic dimension chains

`dims auto …` (see [Plan-level settings](#plan-level-settings)) draws the whole
exterior dimensioning for you, in the GB/T 50104 convention: parallel **chains**
on the facades, all outside the building, all measured from the outer wall faces,
stepping outward from the wall.

| Chain | Slot | Ticks |
|-------|------|-------|
| openings | innermost | every opening edge on that facade, between the two outer corners — so the chain reads corner · pier · opening · pier · corner |
| axis | middle | the [positioning axes](#positioning-axes-定位轴线) within the building span, when the plan declares axes in that direction — the GB/T axis chain proper. Otherwise the sorted unique room-boundary coordinates on that axis (the partition axes — the classic `4000 · 3000` room chain) |
| overall | outermost | one span, outer face to outer face |

`dims auto rooms` emits just the axis chain, `dims auto overall` just the overall
span, and `dims auto all` all three (plus the wall thicknesses, below). The
bottom and left facades carry the applicable chains. The top and right are added when
`all` finds openings of their own to chain there. A chain with fewer than two
distinct ticks is skipped, and no chain is ever drawn inside the building.
Dimensioning leaves the room geometry and areas unchanged.

Add `clear` on the same line as `dims auto rooms` to keep that chain and print the
clear width × depth in millimetres below the area. For example, this bedroom
reads **3450 × 3350 mm** between the inner faces of the four walls.

```arch
plan "Bedroom" {
  dims auto rooms clear
  wall exterior thickness 200 { (0,0) (3650,0) (3650,3550) (0,3550) close }
  room at (0,0) size 3650x3550 label "Bedroom 1"
}
```

Width runs across the page and depth down it, so a quarter turn swaps the two.
Only rectangular rooms get the extra line. Draw the room on the wall
centrelines. A wall that only touches the room's outline does not count.
Each inner face must run straight between the other two faces. A lining
that thickens part of a wall changes the width along the room, so there
is no single width to print. An `open between` or one or more `opening`
statements that remove the whole clear length leave no face to measure.
A door keeps the face even when the door and an adjacent `opening` fill
the side together. For both wall runs and openings, measure each gap
between the ends or at a corner before rounding it once to 0.001 mm.
A gap that rounds to zero counts as a join.

A missing face, a dividing wall or an unreadable run leaves the area alone.
`W_DIM_ROOM_CLEAR` counts these rectangles on each storey. A plan with no
rectangular rooms anywhere gets one warning. A polygon-only storey can
share the setting with a storey of rectangles. For the chain alone, omit `clear`.
`dims auto all` also leaves these sizes out.

A chain's extent is the rooms' (the walls' when the plan has no rooms), and its
band starts at the building's outer wall face. `outdoor` ground, a `site`
boundary and fences change neither what a chain says nor where it sits, so on a
site plan the chains run across the garden right beside the house, not out at the
lot line. A freestanding `wall` is still a wall, though, and the facade outline
reads every wall: where a garden wall stands beyond a facade, that facade's
witness lines start at the garden wall's face, and with `dims auto walls` its walls
chain ticks only the walls that meet the garden wall, so one that nothing meets
leaves that facade with no walls chain.

Because the chains sit right beside the house, a chain number can land on a
section mark whose ends stop near the building, or on a ground surface's name or
area figure where the label placer found no clear ground for it. `lint()` reports such a
number as [`W_ANNOTATION_OVERLAP`](error-codes.md#w_annotation_overlap); lengthen
the section line so its ends stand beyond the chains. It reports a chain's line the
same way: where the dimension line, or the tick at either end of it, runs through a
piece of furniture, a fixture, a stair, a lift or an escalator, a section mark, or a ground
surface's name or area figure. A witness line is not reported: it starts on the
facade point it measures.

`dims auto walls` draws one **walls chain** on each of the four facades, in the
innermost slot: the two outer corners and both faces of every straight wall that
meets that facade from inside, read off the facade's own outline (so on an L-shaped
building a partition meeting the recessed leg is on that side's chain), which
gives each wall's thickness and the clear run between two walls
(`300 · 3200 · 100 · 4700 · 300`).

A **thickness call-out** (`walls` and `all`) is a short dimension across the
longest straight wall run along x or y of each distinct thickness, its number
written past the wall's face, where no number or wall stands (see the order the texts make room in,
under `schedule openings`). A sloped run or an arc never carries one, so a
thickness the plan draws only on sloped or curved walls gets no call-out. For an exterior wall whose facade carries no chain, the number stands
outside the building, read across the wall from outside; where that facade carries
a chain, the band outside is the chain's, and the number goes on the side with
floor. Under `walls`, a thickness that a walls chain already reads, because one of
its spans runs face to face across a wall of that thickness, gets no call-out: it
would only repeat the chain's number on a room floor. The rule is per thickness:
a thickness that no drawn walls chain reads keeps its call-out, on the longest
straight run along x or y of that thickness, wherever that wall stands. `all` draws no walls
chain, so every thickness keeps its call-out there.

No thickness number is left on a room's floor when there is room outside. Where a
call-out's number would stand on one, those call-outs give way to one line of words
below the bottom chains, which lists every wall thickness of the storey:

`Wall thickness: exterior 200 · interior 100, 150`

Exterior walls come first. The next group, "interior", lists both `partition` and
`interior` walls. Each group lists a thickness once, even when two values round to
the same figure. Other categories follow in source order under the names you gave
them. The line includes sloped and curved walls and omits walls marked `status demolish`.
It starts at the building's left corner or just past the first axis line there.
It breaks at a `·` to fit before the next axis line. If a group is too wide
even on its own row, the list can wrap between thicknesses. The group name
stays with the first number. In a garden that fills the place below the chains it goes under
the drawing. On a `paper` sheet with no height left for it, it stands at the left end of the
overall dimension's row instead, so it never makes the page outgrow its paper and
never changes the scale. When no place is clear, the call-outs stay beside their
walls as described above. A call-out outside the rooms always stays. `sheet text`
words the line with `wall_thickness`, `exterior` and `interior`; with `decimal ","` a `;`
stands between two thicknesses.

A boundary that `open between` opens over its whole clear span is a wall only in
the data: the drawing shows none there, so it gets no tick on a walls chain and
never carries a thickness call-out. The `rooms` and `all` chains measure the rooms,
so they still tick the line between the two, unless axes are declared in that direction
(the chain then ticks the axes). A `width` narrower than the clear span leaves wall on
the run and keeps its faces available for dimensions.

A facade is read from its **outline**, not from one wall line. On a stepped facade,
openings on every leg that is outermost at the opening's position join the same
chain, and the chains are offset from the outermost face. Some openings no chain can
measure: one on a curved or angled wall, or one on a face that is not the outline,
such as a courtyard. For `dims auto all`, `lint()` reports each such opening on the
outside of the building as
[`W_OPENING_NOT_DIMENSIONED`](error-codes.md#w_opening_not_dimensioned), so you can
dimension it by hand. A hand-written `dim` with an endpoint on the opening clears it.

### Column

```
column [id=<id>] at (x,y) size <w>x<h>
```

A solid structural column (filled square). Useful for grids of columns in
larger plans. `at` is the **top-left corner**, like a room's — the opening elements
(`door`, `window`, `opening`) take `at (x,y)` at the centre on a wall. To centre a
300x300 column on two axes, take half its size off each:
`at (axis.1 - 150, axis.A - 150)`. `keep on axis` measures to the column's centre.

### Vertical circulation — `stair`, `elevator`, `escalator` (v1.21)

```
stair     [id=<id>] at (x,y) size <w>x<h> dir up|down [width <mm>] [rail <sides>]
stair     [id=<id>] dir up|down width <mm> [rail <sides>] { flight … landing … flight … }
elevator  [id=<id>] at (x,y) size <w>x<h>
escalator [id=<id>] at (x,y) size <w>x<h> dir up|down
```

Three elements that draw the conventional plan symbols — and, in a multi-storey plan, the
only thing that joins two floors.

| | drawn as | `dir` | CAD layer |
| --- | --- | --- | --- |
| `stair` | tread lines at a 280 mm nominal going, a mid-flight **break line** (the paired-diagonal cut, with the treads it crosses omitted) and a direction arrow labelled `UP`/`DN` | required | `A-FLOR-STRS` |
| `elevator` | the car rectangle with crossed diagonals | — a lift serves every storey it appears on | `A-FLOR-EVTR` |
| `escalator` | parallel chevrons pointing the way of travel, plus the same `UP`/`DN` arrow | required | `A-FLOR-STRS` |

`at` is the footprint's **top-left corner** (as for `room` and `furniture`). They draw on
the same pass as furniture, under the wall poché.

**Which way the run reads.** Two rules compose.

1. *Geometry.* The flight lies along the footprint's **long axis**, and a **rising** flight
   starts at the end of that axis with the **larger coordinate**: the bottom end of a
   portrait footprint, the right end of a landscape one. So a `dir up` arrow points north
   (or west).
2. *`dir`.* You meet a **descending** flight at its head, not its foot, so a `dir down` run
   is entered from the **opposite** end and its arrow points the other way. That is what
   makes one shaft read correctly on both storeys — the `UP` on the floor below and the
   `DN` on the floor above point in opposite directions, as a drawing set should, with no
   cross-level inference beyond the shared id.

The geometric half is a **fixed drafting convention, not a search for the nearest door** —
it is the same answer in the renderer and in the analysis layer, on every storey, whatever
else the plan contains. For a rising flight entered from the north or the west, draw it at
`(0,0)` in a [`component`](#components) and `place` it mirrored: `mirror y` for a portrait
footprint (entered from the north; the `place`'s `at` is then its bottom-left corner),
`mirror x` for a landscape one (entered from the west; `at` is its top-right corner).
Inside a `place`d component the rule is read in the component's own frame and carried by
the `rotate`/`mirror`, so a turned or mirrored run is entered from the image of the end it
was authored with, and a mirrored stair's break line is drawn mirrored.

**`width` (stairs only)** is the FLIGHT width measured across the run. It defaults to the
footprint's cross-axis extent, and may not exceed it
([`E_STAIR_WIDTH`](error-codes.md#e_stair_width)). A straight stair draws **one flight**: a
narrower `width` centres the flight band in the footprint and leaves the remainder undrawn.

**`rail` (stairs only)** states which sides may carry a balustrade in the 3D preview: `top`,
`bottom`, `left`, `right`, `all` or `none`. They are the sides of the **page**, as on a
`void`, not left and right as you climb:

Choose one of these alternatives for the attic stair. The first omits the rail.

```arch static
stair id=attic at (2500,1500) size 700x1700 dir up width 700 rail none
```

The second allows a rail only on the left.

```arch static
stair id=attic at (2500,1500) size 700x1700 dir up width 700 rail left
```

Without the clause the preview puts a balustrade on every open side. The clause only takes one away; a
side against a wall has none either way. A straight stair can name its two long sides, because the
other two are where you step on and off ([`E_STAIR_RAIL`](error-codes.md#e_stair_rail)); a turning
stair can name any side, on every flight and landing that has it. Every side written must be a legal
one; then a `none` among the words wins, then an `all`. Write it on the statement's own line, and on
the storey the stair climbs from (`dir up`). Where the storey below draws the same stair `dir up`, a
clause on the storey above is not read, and the preview lists that among its assumptions.
**The plan does not change**: its stair symbol has no balustrade. In `describe()`, `rail` is `[]`
for `none`, a straight stair's two long sides for `all`, and absent when it is not written.
`diffPlans` does not compare stairs, and `impact` says only that the stair changed. The railing round the hole above is the `void`'s own.
Whether a stair may go without a balustrade is not something ArchLang checks.

**A turning stair** is one `stair` of authored pieces:

```arch static
stair id=s dir up width 1000 {
  flight at (2630,1100) size 1000x1530
  landing at (2630,100) size 1000x1000
  flight at (1100,100) size 1530x1000
}
```

Pieces alternate, starting with a `flight` and ending with one, or with a landing with
`winders` that says its `turn` (below), and each touches the next along the
flight's whole `width`, which the block must state. Nothing lays them out: pieces that do not
make one stair are refused ([`E_STAIR_PIECES`](error-codes.md#e_stair_pieces)), never moved.
Pieces are in **climbing order on every storey**: to draw the storey above, copy the block and
change only `dir`. `dir up` boards the first flight's foot and `dir down` the last flight's head,
or the back edge of the last winder.
A flight's direction comes from what it touches, never from its long side, so a square flight or
one running along its short side reads correctly. `flight` and `landing` mean something only
inside the block, so `room id=landing` is still a room.

**`risers` on a flight.** A flight draws one tread per 280 mm of its run, rounded, at least two. Where
you know how many steps it has, write them after its `size`:

```arch static
stair id=s dir up width 1000 {
  flight at (1000,2000) size 1000x2600 risers 11
  landing at (1000,1000) size 1000x1000
  flight at (2000,1000) size 260x1000 risers 2
  landing at (2260,1000) size 1000x1000
  flight at (2260,2000) size 1000x260 risers 2
}
```

The number counts every step up, the one onto the landing or floor at the flight's head included,
as the `risers` of outside [steps](#outdoor--ground-outside-the-building-v131) do, so the flight
has one tread fewer. It is a whole number from 2 to 1101. `risers 2` is a flight of a single
tread, which only a written count gives; two landings still need a flight between them. You can
write it on some flights and leave the others to their run. The plan, `describe --facts stairs`
and the 3D preview all take it.

The landings' heights follow from the counts and are never written: the storey height is shared
equally by all the risers, so with `height 2745` the stair above has 15 of 183 mm, and its
landings stand 2013 and 2379 mm above the floor. A [door on a landing](#a-door-on-a-stair-landing)
moves with its landing.

`lint` holds the count to the run and to the storey: a flight whose treads come out shallower than
`stairMinGoingMm` (its run over its risers less one) is
[`W_STAIR_TOO_STEEP`](error-codes.md#w_stair_too_steep), too few risers for the storey are
[`W_STAIR_RISER_TOO_HIGH`](error-codes.md#w_stair_riser_too_high), and the storey above must draw the
same number on each flight ([`W_SHAFT_FOOTPRINT_MISMATCH`](error-codes.md#w_shaft_footprint_mismatch)).
A straight stair, `stair at … size …`, takes no `risers`.

It draws one `UP` or `DN`, one walking line through every piece, one arrowhead and one break
line, and the floor it wraps round stays floor: every reader takes the pieces, never the bounding
box. A storey height moves none of this: treads stay at the nominal going, or at the count written. `describe()` adds
`flights[]`, `landings[]` and `turn`, and lint reads the run as the sum of the flights, with **one
going fewer per landing**, because a flight ends on its landing as the top flight ends on the
floor above. So at 2750 mm, under the default limits, one landing needs 11 goings of 220 mm:
2420 mm of flights, not the 2640 mm of a straight flight
([`W_STAIR_TOO_STEEP`](error-codes.md#w_stair_too_steep)). The flights must also hold those goings
whole, because every going of a stair is the same: 1210 + 1210 mm is 2420 mm and holds 5 + 5, one
short, and the warning says so.

Lint measures the foot, the head, the head a flight from below arrives at, which is the lower stop's
last flight's, and each **landing between the flights**, which must run the flight's `width` along
each flight that meets it ([`W_STAIR_NO_LANDING`](error-codes.md#w_stair_no_landing), at least
1200 mm in a building other than a dwelling). It is read along each flight in turn, never as the
length of the walking line, on the stop the climb starts from, so a shaft reports it once. At a
corner the landing cannot be shorter than `width`, because each flight meets it whole, so only a
wall across it or that 1200 mm can report there. On a storey a block rises from, the climb spreads
over the flights with the landings level (over their run, or by riser where a flight writes
`risers`), so its high end is passed under as a flight's is, and a landing with less than 2 m
beneath it stands in the way whole.

Where a block's stops do not match, the mismatch is the report
([`W_SHAFT_FOOTPRINT_MISMATCH`](error-codes.md#w_shaft_footprint_mismatch)): that head is not read,
each stop stands as what it says, a stop that comes down as a stairwell and one that rises as a
stair rising from its floor, and the coverage report says `block-stair`.

**Winders.** A quarter-turn landing whose size is exactly `width` × `width` may end in
`winders <n>`, a whole number from 2 to 8: the landing is then drawn as `n` tapered steps fanning
from its inner corner (the corner its entry and exit sides share) at equal angles, the walking line
turns across it on the quarter arc of radius `width / 2` round that corner, and lint counts each
winder as one going, up to the whole goings that fit on that arc, instead of the one going a level
landing replaces. It is not measured as a landing to stand on. A winder is geometry only: no going
at the walking line or at the narrow end is checked against any standard, and there is no true
helical (spiral) stair.

```arch static
stair id=s dir up width 1000 {
  flight at (1195, 145) size 2700x1000
  landing at (3895, 145) size 1000x1000 winders 4
  flight at (3895, 1145) size 1000x560
}
```

On a half-turn landing, or one larger than the flights, `winders` is refused (`E_STAIR_PIECES`);
draw that turn as a level landing.

A stair may end on its winders, so that the top one steps straight onto the floor above. No flight
is left there to show which way it turns, so say it after the count, as a person climbing the stair
turns: `turn left` or `turn right`, the same on `dir up` and on `dir down`. One flight is then
enough. The edge the last winder is left by is where the stair meets the floor above: the landing at
its head, the `void` over it and the stop above are read there, and the stair climbs one more riser
off it.

```arch static
stair id=s dir up width 1000 {
  flight at (1195, 140) size 2700x1000
  landing at (3895, 140) size 1000x1000 winders 4 turn right
}
```

A placed copy that is mirrored turns the other way, and `describe()` reports the turn as drawn.
This one is written `turn right` and reads `"turn": "left"`:

```arch static
component flight_up() {
  stair id=s dir up width 1000 {
    flight at (0, 0) size 2700x1000
    landing at (2700, 0) size 1000x1000 winders 4 turn right
  }
}
place flight_up() as a at (1195, 140) mirror y
```

`turn` is refused (`E_STAIR_PIECES`) on a landing that a flight follows and on one without `winders`.
A stair does not start on a landing, with winders or without, and does not end on a level one.

All of this is arithmetic on what the plan says, not a statement that a
stair complies with anything.

**What it does to circulation.** The footprint obstructs the
[navigation grid](analysis.md#circulation--how-a-person-walks-the-plan) exactly like a piece
of furniture — you cannot walk over a lift shaft — **except** that the body-radius halo is
lifted outside its entry edge(s), so the landing you cross to reach the flight stays
walkable. A stair has one entry edge (the arrow's tail, so it moves with `dir`), an
escalator has both narrow ends (you step on at one and off at the other), a lift car is
entered from its south edge, or, with no floor in front of that, from the opposite side, else from
whichever of the other two has some ([how it is read](analysis.md#vertical-circulation--the-building-graph-v121)).

**Vertical identity.** In a plan made of [`level` blocks](#levels--a-multi-storey-building-v121),
a run carrying the **same id on two storeys is one shaft**. That single rule buys three
things:

- `describe()` reports it under `vertical.connections` (see
  [analysis.md](analysis.md#vertical-circulation--the-building-graph-v121));
- the upper storey is **reachable** — a floor with no exterior door of its own no longer
  raises `W_NO_ENTRANCE`, because you arrive in the room the shaft lands in (provided the
  room the shaft starts from is itself reachable: a stair in a door-less store leads nowhere);
- `validate --graph` counts it as a connector between the rooms it lands in on each floor.

Nothing is inferred from geometry: two flights at the same coordinates with different ids
are two different shafts. A run whose id appears on exactly one storey of a multi-storey
plan is [`W_STAIR_UNMATCHED`](error-codes.md#w_stair_unmatched) — advisory, so a top-floor
flight to a roof hatch simply carries the warning. The last stop of a stair is `dir down`; written `up`,
it is [`W_STAIR_DIR_MISMATCH`](error-codes.md#w_stair_dir_mismatch).

A turning stair joins storeys the same way, by its id, and each stop draws the same block: the same
flights and landings in the same order, at the same `width`. Change one piece on one storey and
[`W_SHAFT_FOOTPRINT_MISMATCH`](error-codes.md#w_shaft_footprint_mismatch) names it. It also names a straight
flight that a `place` mirrors on one storey only, so its two stops disagree on which end is up.
On a one-way escalator, the two stops of the last leg must also agree on the high end. These are the
top two stops for `dir up` and the bottom two for `dir down`. An intermediate flight can turn back.
If you change an escalator's `dir` to reach another storey, match the two stops of the flight
in position and orientation. For the same local drawing, use the same `at`, `rotate` and `mirror`
on each `place`. Draw a `void` across the incline on the storey above
([`W_STAIR_NO_VOID`](error-codes.md#w_stair_no_void)).
A straight flight over or under a block always raises this warning. If it is two stairs, give them two ids.
Where a block climbs on from a storey you arrive at the head of its last flight and board the foot
of its first, and those two ends can stand in two rooms.

```arch
plan "Two-storey" {
  units mm
  level 1 "Ground" {
    wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
    room id=hall at (0,0) size 6000x6000 label "Hall" uses hall
    door id=front on shell at 15000 width 1000 swing into hall
    stair id=stair at (500,2000) size 900x2600 dir up
  }
  level 2 "First" {
    wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
    room id=landing at (0,0) size 6000x6000 label "Landing" uses circulation
    window id=w on shell at 3000 width 1200
    stair id=stair at (500,2000) size 900x2600 dir down
    void id=well at (500,2000) size 900x2600   # the stairwell over the flight
  }
}
```

### Roof — the eaves projection line (v1.29)

```
roof overhang <mm> [wall <id> | wall (<id>,<id>,…)] [eaves <mm>]
roof polygon (x,y) (x,y) (x,y) … [eaves <mm>]
```

One dashed outline of what oversails the plan, on the `A-ROOF` CAD layer. Two spellings of
the same element, exactly as `room` has `at`+`size` / `polygon` / `circle` — the word after
`roof` picks which, and there is no form that takes both.

**`roof overhang` derives the outline from a closed wall ring.** Each face is pushed out
`thickness / 2 + <mm>` along **its own outward normal**, and the corners are re-cut by exact
line–line intersection (a mitre). Two consequences worth stating:

- It is closed form at **any angle**. Orientation comes from the ring's shoelace sign, not
  from a bounding box or a "topmost vertex" guess, so an oblique or hexagonal plan gets a
  true parallel outline rather than a fitted approximation. A rectilinear plan's corners
  come out exact.
- It **moves when the walls move**. There is no second set of coordinates to keep in step,
  which is the whole reason the sugar exists.

Use `wall ring` or `wall (ring)` for one closed wall. Without a selector the roof follows the storey’s single closed
wall of category `exterior` that stays after demolition, excluding any courtyard ring derived
by `walls from rooms`. With none or several, [`E_ROOF_AMBIGUOUS`](error-codes.md#e_roof_ambiguous)
asks you to choose a wall or draw a `roof polygon`. If several closed walls qualify, choose
one with `wall <id>`. You can also name a closed partition this way. A single named wall
needs at least three points and `close`. For a short loop of two or more open exterior
walls the message can suggest a
clause such as `wall (wn,we,ws,ww)`. Insert it after `overhang <mm>` and any `verge <mm>`,
keeping the rest of the roof statement. If it shows placeholders, give each open wall
an `id=` and list the ids in order as below.

**Several exterior walls can carry one roof.** List whole open walls in circuit order.
Here the east wall is 415 mm thick, so the eaves on that side lie at x = 4485 + 207.5 + 400 = 5092.5 mm.

```arch
plan "Separate exterior walls" {
  units mm
  wall id=wn exterior thickness 400 { (0,0) (4485,0) }
  wall id=we exterior thickness 415 { (4485,0) (4485,7540) }
  wall id=ws exterior thickness 420 { (4485,7540) (0,7540) }
  wall id=ww exterior thickness 400 { (0,7540) (0,0) }
  roof overhang 400 wall (wn,we,ws,ww) rise up pitch 37 eaves 1250 ceiling 1340 flat 2240
}
```

- Use each wall once, on this storey, without `close`, and without `status demolish` unless the roof
  [comes out too](#status-in-a-remodel). Ends must coincide
  exactly after grid snapping. A path can be read backwards to meet the next one. If either
  direction works, the first wall keeps its written direction. Doors and windows stay on their walls.
- The walls must form one simple loop with at least three corners. A branch outside the list
  has no effect. The roof spans any courtyard inside the loop. Use separate roofs to leave it open.
- Each edge uses its own wall thickness. In this example the low side bears at y = 7750
  and the lining starts at y = 7330. The overhang moves neither face. Keep the same thickness
  along a straight run. For a step without a lining, draw a `roof polygon`.
- In `describe --facts depends`, `hostWallIds` preserves the order and `on` lists the authored
  dependencies in sorted order. The single-wall form keeps `hostWallId`. Plan JSON reports
  the whole roof in `dropped`.

**`roof polygon` takes the ring verbatim**, implicitly closed (no repeated last vertex), for
the roof whose edge is not the building's — a hip cut back over a terrace, a porch canopy, a
monopitch that oversails one facade only.

**A flat roof can state its height.** `eaves <mm>` after either outline, with no pitch, is the height
of the roof's **top** above its storey's finished floor, as `eaves` is on a pitched roof. It is for a flat
roof behind a parapet, or one that is not at the top of its storey's walls. The parapet is the wall's own `height`:

```arch
plan "Garage" {
  units mm
  wall id=garage exterior thickness 300 height 4000 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=g at (0,0) size 6000x5000 label "Garage" uses garage
  door on garage at 3000 width 2500
  roof polygon (150,150) (5850,150) (5850,4850) (150,4850) eaves 3700
}
```

- It is data. The plan draws the same outline, and `describe()` and `lint()` read the same, but for the
  [headroom](analysis.md#the-headroom-over-a-sectional-door) of a door that writes `lift`. `resolvePlan()`
  gives it as `RRoof.eaves`, `diff` and `impact` report a change of it, and the 3D preview, its sections and
  its elevations lay the roof there. For a flat roof over listed walls, `eaves` sets the slab top.
  Without it the 3D preview uses the same height and warnings as `roof polygon` with the same outline.
- `eaves` says level. For a fall, write a pitch before it: `rise up pitch 1 eaves 3700`. No other roof
  clause but `status` follows it: a level ceiling is the storey's [`clear`](#slab-and-clear-height).
- Walls and columns keep their own height, where a pitched roof takes those without a written `height`
  up or down to it. So give the walls under a roof higher than the storey a `height`, or there is a gap
  between them, which the 3D preview's `assumptions` (`roof-flat-gap`) and a note on its sections and
  elevations report. A higher wall goes through the roof. A `column` always stands to the storey height.
- 0, less, or over 100 m is [`E_HEIGHT_RANGE`](error-codes.md#e_height_range).

**It refuses rather than approximating.** An `arc` edge on the ring is
[`E_ROOF_CURVED`](error-codes.md#e_roof_curved): offsetting a curve is a different
construction, and faceting it would put a tessellation in the one place a reader is entitled
to read a true parallel. An outline that crosses itself — a bow-tie ring, or an overhang wide
enough to swallow a notch in the wall it follows — is
[`E_ROOF_SELF_INTERSECT`](error-codes.md#e_roof_self_intersect). Use `roof polygon` for
either.

| refusal | when |
| --- | --- |
| [`E_ROOF_OVERHANG`](error-codes.md#e_roof_overhang) | the projection, or a `verge`, is zero or negative |
| [`E_ROOF_AMBIGUOUS`](error-codes.md#e_roof_ambiguous) | no closed `exterior` wall to infer from, or several |
| [`E_ROOF_WALL`](error-codes.md#e_roof_wall) | an invalid host, gap, repeated wall, crossing, wrong order or change of thickness on a straight run |
| [`E_ROOF_CURVED`](error-codes.md#e_roof_curved) | the ring has an `arc` edge |
| [`E_ROOF_SELF_INTERSECT`](error-codes.md#e_roof_self_intersect) | the outline crosses itself |
| [`E_ROOF_POLY_DEGENERATE`](error-codes.md#e_roof_poly_degenerate) | fewer than 3 effective vertices after duplicates and collinear points are dropped |
| [`E_ROOF_PLACEMENT`](error-codes.md#e_roof_placement) | written inside a `component` body |

**The outline is drawing-only, by decision.** There is no `describe()` key, no lint rule, no Plan JSON
projection and no schedule row — a plan view of an overhang carries no pitch, no ridge and no
fall, so none of those could be honest about it, and a `roof` in `describe()` would invite a
reader to compute a roof area from a horizontal projection. The one thing it *does* join is
the drawing **bounds**: the page has to contain the eaves. On a `paper` plan the auto-fit
scale is still chosen on the building's outer wall faces, and eaves that then do not fit the
sheet raise [`W_DRAWING_OVERFLOW`](error-codes.md#w_drawing_overflow). In a multi-storey plan
it draws on the storey it is declared in.

**Declared planes.** A rectangular roof can state its pitched planes and the finished ceiling
under them. They are data for downstream readers (clear height, the 3D preview), exported as
`resolvePlan()`'s `RRoof.surfaces`. They draw nothing without the opt-in `headroom` overlay. `lint()`
compares each opening's written `head` with them ([`W_OPENING_ABOVE_LINING`](error-codes.md#w_opening_above_lining),
[`W_OPENING_ABOVE_ROOF`](error-codes.md#w_opening_above_roof)). `describe()` reads them for the
[headroom](analysis.md#the-headroom-over-a-sectional-door) of a door that writes `lift` and, with
[`--facts stairs`](analysis.md#stairs--the-treads-and-risers-each-stair-draws), for the head and flight of an arriving stair.
The [`headroom` fact](analysis.md#headroom--floor-by-clear-height-under-a-sloped-ceiling) gives each room's
floor by clear height under the lining, from 2 m, 1–2 m and under 1 m, and the lines between those bands.
The opt-in `headroom` overlay draws the lines on the plan ([`overlays`](#compilation-result)).
The [`woflv` fact](analysis.md#woflv--the-counted-floor-area-under-a-sloped-ceiling) gives the same bands and the area WoFlV §4 counts of them. For both room facts,
a `roof overhang` with axis-aligned rectangular patches is also the ceiling of the storeys above its own, where they write no roof over the room
and every storey between writes its `height`
([Analysis § An attic under a lower storey's roof](analysis.md#an-attic-under-a-lower-storeys-roof)), and
`lint` reports a room there that runs past the line where the roof meets its floor
([`W_ROOM_PAST_ROOF`](error-codes.md#w_room_past_roof)) and an opening whose written `head` is above that roof. A hip or other roof with a nonrectangular
patch that would reach the room instead gives `roof-not-carried` in both facts and
`W_HEADROOM_NOT_DRAWN` on the headroom overlay. There is no carried floor line for lint to check.

```
roof overhang <mm> [verge <mm>] [wall <id> | wall (<id>,<id>,…)] (ridge x|y | rise up|down|left|right) pitch <deg> [eaves <mm>] [ceiling <mm> [slope <rise/run>] [flat <mm>]]
roof polygon (x,y) … (ridge x|y | rise up|down|left|right) pitch <deg> [eaves <mm>]
     # after a `ridge`, for a side with values of its own:
     [up|down|left|right [pitch <deg>] [eaves <mm>] [ceiling <mm>]]…
     # after a `ridge` on `overhang`, for each wall dormer:
     [dormer up|down|left|right <from> <to> eaves <mm> pitch <deg> [ceiling <mm>]]…
```

- The clauses stay on the roof's line. A clause word followed by `=` or `(` starts a statement
  instead (`flat = 2`, `eaves(2000)`), so write a height as `eaves 2000 + 400`, not
  `eaves (2000 + 400)`. In a plan with a component of that name such a call places it. For
  `eaves`, `ceiling`, `slope`, `flat` and `verge`, `W_ROOF_WORD_PLACED` says so when the call has one
  value and stands on the roof's line; to place the component, call it on a line of its own.
- `ridge x|y` is a gable whose ridge runs along that axis. The two sides are alike, with the ridge
  midway between the two faces parallel to it, unless a side is given values of its own (below). `rise <side>` is a mono-pitch rising toward that side of the page.
- `pitch` is in degrees, strictly between 0 and 90. The rise over run is `tan(pitch)` with its
  float noise dropped at 15 significant digits, so 45° rises exactly 1 mm per mm.
- `eaves` is the plane's height at its support line: the bearing walls' outer face on the
  `overhang` form, the outline's own edge on `polygon`. Without it the height is the storey
  height. Every height is in mm above the storey's finished floor.
- `ceiling` is the finished lining's height at the bearing walls' inner face (the kneewall). The
  lining runs parallel to the roof, so a longer overhang leaves it where it was.
- `slope` gives the lining its own rise over run instead, used exactly as written: a section
  measured at 3 in 4 is `slope 3/4` (0.75, about 36.87°) with no round-off through degrees. The
  lining must stay under the roof plane, which is checked at the kneewall and at its highest
  point (the ridge, a mono-pitch's high inner face, or where it meets `flat`), and it must
  reach `flat` at least 1 mm in from the kneewall. `flat` adds a
  level collar ceiling where the lining reaches that height. With `flat` equal to `ceiling`
  (`ceiling 2240 flat 2240`) the ceiling is level over the whole storey, and `slope` is refused. A `ceiling` needs the walls of
  `roof overhang`; a `polygon` roof, such as an entrance canopy, is an exterior plane only and
  covers no room.

Each surface is a rectangle in plan with its height at every corner, a datum (the stated
height and the line it stands on), a source (`wall-face`, `edge`, `inner-face`, `flat`, or
`storey` when `eaves` was left out) and, on a gable, the ridge its two patches share. A
plane declared on an outline that is not an axis-aligned rectangle, or with a pitch outside
0–90°, is [`E_ROOF_PITCH`](error-codes.md#e_roof_pitch). A `ceiling` on a `polygon` roof, a
kneewall or a `slope` that lifts the lining above the roof plane, a `slope` of 0 or less, or a
`flat` outside the lining is
[`E_ROOF_CEILING`](error-codes.md#e_roof_ceiling). An `eaves`, `ceiling` or `flat` of 0 or less or
over 100 m is [`E_HEIGHT_RANGE`](error-codes.md#e_height_range) at its own clause, and so is a
derived plane height outside ±100 m (above it under a steep pitch over a wide span, below it at the
edge of a long overhang), at the `pitch`; a lining that its `slope` lifts past 100 m is refused at the `slope`. A plane may still run below the floor within that bound.

```arch
plan "Gable room" {
  units mm
  wall id=shell exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
  room id=attic at (-100,-100) size 6200x4200 label "Attic" uses bedroom
  door at (3000,4100) width 900
  window at (-100,2000) width 1200
  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500
}
```

**Two unlike sides.** A gable's two sides often differ: a dwarf wall under one eave and a full
storey under the other, or a shallower pitch on one side. Write the common values first, then a
side word and what is different there.

- The word names a side of the page, as `rise` does: `ridge x` has `up` and `down`, `ridge y` has
  `left` and `right`. At least one of `pitch`, `eaves` and `ceiling` follows, in that order. What a
  side leaves out keeps the common value. `polygon` takes the side words too, without `ceiling`.
- The ridge is where the two planes meet, which is no longer midway. It must fall between the
  bearing walls' outer faces (a `polygon`'s own edges).
- `flat` belongs to both sides. A side whose `ceiling` equals `flat` has no slope: the level
  ceiling runs on to its wall. Without `flat`, the two linings rise to a ridge of their own, which
  need not stand under the roof's.
- Each side's lining is parallel to its own plane. A common `slope` applies to both sides.
- Only the merged values are checked, so a common `ceiling` equal to `flat` is fine when the other
  side is lower. A side `ceiling` needs a common one.

```arch
plan "Attic with one dwarf wall" {
  units mm
  wall id=shell exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  room id=attic at (0,0) size 9000x7000 label "Attic" uses bedroom
  door at (3000,0) width 900
  window at (0,3500) width 1200
  roof overhang 400 ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240 up pitch 25 eaves 2500 ceiling 2240
}
```

To the south the lining rises from a 1.34 m kneewall to the collar at 2.24 m; to the north the
collar runs level to the wall. The ridge stands at y ≈ 3347 instead of 3500.

**A verge of its own.** `verge <mm>`, right after `overhang <mm>`, is how far a `ridge` roof runs
past its two gable ends; `overhang` then sets the eaves alone. It moves those two edges of the
outline and nothing else: every height, wall face and lining stays. `roof overhang 400 verge 500
ridge x pitch 37` projects 400 mm to the north and south and 500 mm to the east and west. (This is
a length on the `overhang` form. The `verge` of `edges` below is a word for one edge.)

[`E_ROOF_SIDE`](error-codes.md#e_roof_side) at the side word refuses a side the ridge does not
have, a side named twice, a side after `rise` or `edges`, and two planes that would not meet
between the walls; at the `verge` clause it refuses a roof without a `ridge`. A wrong value keeps its own code, at that side's clause.

**Wall dormers.** A wall dormer is a front that carries the outer wall up past the eaves, under a
shallower shed roof of its own that runs up into the main one. Write it after the common values and
any side of its own: `dormer`, the side its eave is on, the two coordinates along that eave its sides
stand at, then its own `eaves`, `pitch` and, for a lining, `ceiling`.

```arch
plan "Attic with a shed dormer" {
  units mm
  wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  room id=attic at (0,0) size 9000x7000 label "Attic" uses bedroom
  door at (3000,7000) width 900
  window on shell at 4000 width 2000 sill 900 head 2200
  roof overhang 500 ridge x pitch 40 eaves 1720 ceiling 1500 dormer up 2000 6000 eaves 2600 pitch 10 ceiling 2400
}
```

The dormer stands from x 2000 to x 6000 on the north wall. Its roof starts 2.60 m up at the wall's outer
face, 0.88 m above the main one there, and the two meet 1328 mm in, 2834 mm up.

- The coordinates are the plan's: x with `ridge x`, y with `ridge y`, the smaller first, within the
  wall's centreline. Put a negative second one in brackets, `dormer up -3000 (-1000)`: `-3000 -1000`
  is a subtraction.
- `eaves` is the height at the wall's outer face and `ceiling` at its inner face, as for the roof.
  The dormer's roof runs out to the same eaves edge.
- Under it the ceiling is the higher of the two linings, and never above a `flat` collar: the dormer's,
  parallel to its own roof, until the main one reaches it. Without a `flat` the two must meet before the
  main lining's ridge, so a main `slope` shallower than the dormer's `pitch` needs a `flat`. The room's clear heights, WoFlV figures and
  headroom lines follow. A dormer with no `ceiling` leaves the floor under its roof with no lining
  (`uncovered_m2`). On a roof with no `ceiling` the dormer's own lining is measured up to the main roof.
- The plan draws nothing for it, nor for the wall's two sides of it. Draw the front's windows in the
  outer wall as usual: `lint` checks their heads against the dormer.
- A roof takes any number, on either eave; two on one eave must have roof between them.
- A dormer may end under a wing's roof or run through it: on its own storey the highest of the three roofs is kept
  ([a wing's roof against the main roof](analysis.md#a-wings-roof-against-the-main-roof)).
- Where a dormer rises through the floor of the storey above, that storey reads the dormer's roof between its
  sides and the main roof beside it ([clear heights](analysis.md#an-attic-under-a-lower-storeys-roof)). Where a
  wing's roof runs into the main one there, the highest of the three is kept too. Where the wing's does not run in, the
  floor past the main roof's line is `uncovered_m2` with the reason `roof-junction`.
- `resolvePlan()` gives each one as `RRoof.dormers`: `surfaces` (its roof plane, then its lining's
  patches), `valley` (the line where its roof meets the main one), `cheeks` (its two sides, each a `line`
  with the `dormer`'s and the `main` roof's height at both ends) and, where it takes some of the main
  lining away, `lining` (that rectangle's `ring` and its `top` height). `RRoof.surfaces` stays as
  declared; `dormeredSurfaces(roof)` gives them as the dormers leave them, the main plane notched and the
  dormers' own after it. The 3D preview builds the dormer from those: its roof, its two sides, the front wall
  up to its eaves and the windows in it.

[`E_ROOF_DORMER`](error-codes.md#e_roof_dormer) refuses one on `rise`, `edges` or `polygon`, on a side
the ridge does not have, with its coordinates reversed or past the wall, overlapping or touching another,
or with a roof that does not meet the main one between the wall and the ridge. A lining that does not
fit is [`E_ROOF_CEILING`](error-codes.md#e_roof_ceiling). A dormer set back from the wall, or with a gable of
its own, has no form yet.

**Faces by edge.** Both outlines take `edges`. Use four `eave` words for a hip roof on a
rectangle, or alternate `eave` and `verge` for a gable. The gable ridge runs parallel to the eaves.

```
roof overhang <mm> [wall <id> | wall (<id>,<id>,…)] edges eave|verge|wall … pitch <deg> [eaves <mm>] [ceiling <mm> [slope <rise/run>] [flat <mm>]]
roof polygon (x,y) … edges eave|verge|wall … pitch <deg> [eaves <mm>]
```

- Give one word per wall segment for `overhang`, or per polygon point, on the roof's line.
  Start at the ring's first point and follow its traversal order, counting each nonzero segment. A turn or
  mirror carries each word with its segment. A straight wall split into two segments takes two words.
  Repeating the first point before `close` takes no extra word. Straightness is decided on the
  wall before offsetting, using the shortest decimal that reproduces each resolved coordinate
  after grid snapping. Adjacent eaves on a straight run share one plane.
- An `eave` carries a face. A `verge` (gable or open side) and a `wall` (where the roof meets a
  wall) only bound the faces.
- On `overhang`, `eaves` is measured at the outer wall face. The plane continues down to the
  projecting edge. The lining rises from `ceiling` at each inner eave wall face, parallel to
  the roof unless you give a `slope`. A `flat` collar caps the lining. On `polygon`, `eaves`
  is measured at the outline and there is no wall to carry a lining.
- Every eave carries a plane rising inward at `pitch` from `eaves` (the storey height when left
  out). With one pitch and one eaves height the faces meet on the bisectors of the outline, so a
  convex corner between two eaves gives a **hip** and two parallel eaves a **ridge**. Where two
  eaves are on one line they rise as one face. Whole-millimetre points are compared exactly. A point
  with a fractional coordinate, such as a computed `(10000/3, 5000/3)`, is on the line through its
  neighbours when it lies within 2⁻⁴⁹ of their largest coordinate (8 to 16 units in its last place)
  and both edges at it are 1 mm or longer. Eaves joined at such a point stand on the line through
  the two corners they run between.
- The faces are `RRoof.surfaces` of kind `roof`, each any simple polygon in plan, clockwise on the
  page from its least-y (then least-x) corner, with its height at every vertex and its datum on
  its eave. `RRoof.edges` keeps the words, `RRoof.hips` every segment two faces share.
- Unlike the rectangle's planes, the hips are **drawn**: dashed and thin like the outline. They
  are outline geometry, which depends on no pitch and no height; the plan draws no height. A roof
  without `edges` draws as before. The headroom and WoFlV facts read the lining. `lint()` reads the
  faces where it compares an opening's written `head` with the roof over it
  ([`W_OPENING_ABOVE_ROOF`](error-codes.md#w_opening_above_roof)).
- Only hips are built. [`E_ROOF_EDGES`](error-codes.md#e_roof_edges) at the `edges` clause
  refuses, rather than approximates: a word count that differs from the point count, no `eave`, a
  reflex corner between two eaves (a valley), an outline point outside an eave's line (an eave
  behind another's), an eave running straight on into a `verge` or `wall`, an edge of no length,
  and a face that comes apart in pieces. A `pitch` outside 0–90° is `E_ROOF_PITCH` and a
  `ceiling` on `polygon` is `E_ROOF_CEILING`, both at their clause. A face rising past 100 m is
  `E_HEIGHT_RANGE` at the `pitch`. `edges` and `ridge`/`rise` are two ways to declare planes: write one.

```arch
plan "Veranda" {
  units mm
  wall id=house exterior thickness 280 { (-140,8000) (-140,13140) (5020,13140) }
  roof polygon (5020, 13140) (5020, 17140) (-1797, 17140) (-4140, 14797) (-4140, 12740) (-140, 12740) (-140, 13140) edges verge eave eave eave verge wall wall pitch 7 eaves 2500
  column id=vp1 at (4900, 17080) size 120x120
  column id=vp3 at (-1770, 17080) size 120x120
  column id=vp5 at (-4080, 12800) size 120x120
}
```

Here the south, the chamfer and the west eave each carry a face; the three hips meet 0.35 mm off
the house corner, because the chamfer's rounded points put it 4000.1 mm from the corner and the
other two eaves 4000 mm. Along both walls the faces stand at `2500 + 4000 · tan 7°` ≈ 2991.1 mm.

`roof` is a plan-level (or `level`-level) statement. Inside a `component` it is
[`E_ROOF_PLACEMENT`](error-codes.md#e_roof_placement): a roof belongs to a building, not to a
reusable part of one, and two `place`d copies would each derive an outline and draw two roofs.

```arch
plan "Bungalow" {
  units mm
  north up

  wall id=shell exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
  room id=r1 at (0,0) size 9000x6000 label "House" uses living
  door id=front on shell at 4500 width 900

  roof overhang 600
}
```

#### Status in a remodel

A roof takes the [wall](#wall)'s `status existing|demolish|new` as its last clause, after the
outline and the planes, on the roof's line. A `status demolish` roof stays in the floor plan and
the resolved plan. It supplies no ceiling on its own storey or above. Headroom, its contour
lines and the WoFlV table use the roofs that remain. The checks for rooms, stairs, wall
openings and the exterior wall ring use those same roofs. A roof marked `existing` or `new`
counts just like one with no status. Where an existing and a new roof both have a lining over
the same floor, the room still reads `overlapping-ceilings`. A room whose only roof on its own storey comes out has no
headroom figures: it reads `omitted: "roof-demolished"`, and the overlay draws no line from the old roof.

A roof marked `demolish` may name walls that are marked `demolish` too, as `wall <id>` or in a list, so
the old walls and the old eaves can be written together. A roof with any other status, or none, still
needs walls that stay ([`E_ROOF_WALL`](error-codes.md#e_roof_wall)).

The 3D preview and the roof plan omit a roof marked for demolition along with its skylights.
The preview records the omission once per roof. If no roof remains over the top storey,
the preview assumes its usual flat roof. A roof plan needs at least one remaining roof
with declared planes.

A `status demolish` roof
hosts only a [roof window](#roof-window--a-window-in-the-roof-plane) that is `status demolish`
too. Found by its point, such a window sits in the roof that comes out, or in the roof that stays
when none over it comes out, and never in a `status new` roof; every other window keeps off the
roof that comes out. A window with no such roof over it, or that names the wrong one, is refused
with [`E_ROOF_WINDOW_HOST`](error-codes.md#e_roof_window_host).
The window that comes out keeps its sill and head on the old slope in `describe`.
The opening height check compares only doors, windows and openings in walls.

[`W_ROOF_CONFLICT`](error-codes.md#w_roof_conflict) compares roofs only when their statuses
match, a roof without `status` counting as `existing`. An `existing` roof beside a `new` one over the
same walls is not reported. When the new roof takes the old one's place, mark the old one `demolish`:
left `existing`, both still stand when the work is done.

```arch
plan "Roof in a remodel" {
  units mm
  height 2600

  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  room id=attic at (100,100) size 7800x4800 label "Attic" uses bedroom

  roof polygon (-600,-600) (8600,-600) (8600,5600) (-600,5600) ridge x pitch 26 status demolish
  roof polygon (-600,-600) (8600,-600) (8600,5600) (-600,5600) ridge x pitch 30 status new
  roof_window id=rw1 at (4200,1500) width 780 length 1180 status new
  roof_window id=rw0 at (2000,1500) width 780 length 980 status demolish
}
```

### Roof window — a window in the roof plane

```
roof_window [id=<id>] at (x,y) width <mm> length <mm> [roof <id>] [status existing|demolish|new]
```

A window set into a declared roof plane (card RM9.146). `at` is its centre on the plan, `width`
runs along the plane's level line and `length` up the slope, both as the product is sized
(a 780 × 1180 window is `width 780 length 1180`). Its roof is the one named with `roof <id>`,
or else the one roof of its storey whose planes lie over `at`. The window draws one thin
dashed rectangle on the roof's layer (`A-ROOF`): its footprint, the length foreshortened by
the slope (`length · cos(pitch)`), so on a 26° slope a 1180 mm window is 1060.58 mm deep on
the plan. Nothing else is cut or drawn. Under `grid`, `at` and `width` snap as a window's do;
`length` does not, since it is measured up the slope.

The roof has to have planes: a `ridge`, `rise` or `edges` roof does, a bare `roof overhang`
does not. With no such roof over `at`, with two, or with a `roof <id>` that names no roof
with planes, the window is refused with
[`E_ROOF_WINDOW_HOST`](error-codes.md#e_roof_window_host) (two roofs over `at`: name one). The
footprint has to fit in one exposed face of that roof. Its edge can touch a valley.
A window that crosses a ridge, hip, valley or dormer side, runs past the outline, or sits
under a joining roof is refused with
[`E_ROOF_WINDOW_FACE`](error-codes.md#e_roof_window_face), as is a `width` or `length` of
zero or less. A refused window draws nothing. The roof belongs to the same plan or placed
file as the window: a window in a `place`d file does not sit in the plan's own roof, the plan's window
does not sit in the file's, nor one placed copy's in another copy's. A file called without `place`
(`m()`) is part of the plan. The words
`roof` and `status` are read only on the line of the word before them. There, `roof` always takes the next word
as a roof's id, so a `roof overhang …` or `roof polygon …` statement starts a line of its own; a
`roof` left at the end of the line takes the first word of the next. A `roof_window` belongs to its storey; inside a
`component` it is refused as a roof is ([`E_ROOF_PLACEMENT`](error-codes.md#e_roof_placement)),
and a placed whole-file import carries it, turned and mirrored with the rest.

A roof window does not change the roof: the planes, the lining, `describe --facts headroom`
and the `--overlay headroom` lines are the same with it and without it. `describe --json` lists
it under `roof_windows`, with its roof, centre and size; when the plan states a height, as for a
door's head, it adds `sill` and `head`, the heights of its lower and upper edge on the plane
(`z(at) ∓ length/2 · sin(pitch)`). A written `status` (a wall's vocabulary, the
last clause) is listed as `status`; like a roof's, it draws nothing. The 3D preview and its roof plan
leave out a window marked `demolish` and close the roof there. The status also says which roof hosts
the window where [one roof replaces another](#status-in-a-remodel).
When the plan writes `legend`, a plan with a drawn roof window gains one row, its swatch the
dashed line; the row's words are the `sheet text` key `roof_window`.

For a room lit through a pitched roof, write a `roof_window` with its centre over the room: the
daylight checks ([`W_BEDROOM_NO_WINDOW`](error-codes.md#w_bedroom_no_window),
[`W_HABITABLE_NO_WINDOW`](error-codes.md#w_habitable_no_window)) count it as a window of the room it
lights, which is on the highest storey that has a room there under the roof, whichever storey writes the
roof. A roof light in a flat roof has no statement.

```arch
plan "Attic window" {
  units mm
  height 2600

  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  room id=attic at (100,100) size 7800x4800 label "Attic" uses bedroom

  roof overhang 600 ridge x pitch 26
  roof_window id=rw1 at (4200,1500) width 780 length 1180
}
```

### Void — a hole in the floor (v1.29)

```
void [id=<id>] at (x,y) size <w>x<h> [rail top|bottom|left|right|all|none …]
void [id=<id>] polygon (x,y) (x,y) (x,y) (x,y) … [rail all|none|<n> …]
```

A stair well, a double-height living room, an atrium: the part of this storey's floor plate
where there is no floor. Drawn as the conventional dashed rectangle crossed by both
diagonals, on the `A-FLOR-OVHD` CAD layer. `at` is the **top-left corner**, like a room's.

Three behaviours that are invisible from the syntax:

- **It obstructs circulation.** You cannot walk across a hole, so the
  [navigation grid](analysis.md#circulation--how-a-person-walks-the-plan) blocks the cells
  inside it — but the body-radius halo is lifted on **every** edge, because you can stand at
  the railing. (A `stair` lifts its halo only outside its entry edges; a void lifts all four.)
- **It does not reduce the room's area.** That number is the floor area of the *room*, and it
  is what `describe()`, `schedule rooms` and the drawn area label all report; deducting a well
  from it would leave the drawing and the table disagreeing about a figure neither measures.
  `describe --json` lists every void under `voids[]` with `id`, `at`, `size` and `room`.
  For a net figure, deduct only the area of the opening on each room's floor.
- **The room with the largest overlap wins.** For a rectangle or a polygon, `room` names
  the room sharing the most floor area with the whole opening. A rectangle can belong
  to a room even when its centre lies outside every room. Touching an edge alone does
  not count. A void that just fits the notch of a U-shaped `room polygon` has
  `"room": null` if it overlaps no other floor.

The area margin is a strip 0.000001 mm wide along the longer side of the void's bounding
box. A room's total overlap must exceed that margin to count. Among rooms within that
margin of the largest share, the room whose id sorts first wins. If measurement stops,
`room` is `null` and `room_omitted` names the work limit reached (`budget` for the storey
or `plan-budget` for the whole plan).

A non-positive extent is [`E_VOID_SIZE`](error-codes.md#e_void_size). Inside a `component` it
is allowed and transforms exactly, like a `column`.

**An L-shaped void** is a `polygon`: an implicitly closed ring whose every edge is horizontal or
vertical (an L, a U, a notch). Its corners define a grid. An L covers three cells, one at the
elbow and one in each arm. The plan draws one dashed outline and both diagonals of each cell,
so no cross runs outside the hole and the drawing turns with the void
under `place`. The checks written on rectangles (the walking grid, the stair and furniture
checks, `finish`) read those cells; `walls from rooms` and the window-sill probe read the ring;
only the deprecated axonometric view takes the bounding box for the hole.

The 3D preview cuts a polygon void out of a rectangular floor cell by cell. On a non-rectangular
floor it cuts the whole outline as one hole when the outline lies strictly inside the floor and
its bounding box stays clear of the bounding boxes of earlier cuts. Otherwise it tries each cell
separately. For each cell that overlaps the floor but cannot be cut, `archlang3d build --json`
reports `void-not-cut-non-rect` in `assumptions`.

For a polygon void, `describe --json` adds the ring as `polygon` and its exact `area_m2`.
A slanted edge, a crossing ring or fewer than four corners is
[`E_VOID_POLY`](error-codes.md#e_void_poly): split a slanted hole into rectangle voids.
`keep stacked` refuses a polygon void, as it refuses a polygon room.

**A railing** is `rail`, and only where it is written: a void with no `rail` has none. A
rectangle names its sides, as an [`outdoor balcony`](#outdoor--ground-outside-the-building-v131)
does. A polygon numbers its edges: edge `n` runs from point `n` to point `n+1`, counted from 0
like a wall's `segment <n>` (the last edge closes the ring). Numbers, not side words, because an
L has two edges facing the same way. Leave out the edge a stair arrives across and the edges
that stand on a wall. Each railed edge draws the balcony's railing symbol (two thin lines with
posts) on the hole's side of the slab edge, on the `A-FLOR-HRAL` CAD layer, and `describe --json`
reports `rail`. The inner line stands six pen widths into the hole, or less where the hole is
narrow: on a ring, never more than a quarter of the way from a railed edge to the outline facing
it; on a rectangle, a quarter of its shorter side. A small step in a ring's outline does not
thin the railing, though the ring is still crossed once per cell of its corner grid, so a ring
with a step shows more crosses than one without. A side word on a ring, a number on a rectangle, or a number that is not one of
the ring's edges is [`E_VOID_RAIL`](error-codes.md#e_void_rail). As on a balcony, a `none` among
the words wins, then an `all`. The railing draws a plan symbol
only: it has no height, makes no structural or guarding claim, and does not change the walk (a
void lifts its walking halo on every edge either way).

```arch
plan "Landing" {
  units mm
  north up

  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=landing at (0,0) size 6000x5000 label "Landing" uses circulation
  door id=d on shell at 3000 width 900

  void id=gallery at (600,600) size 1800x2400
}
```

An upper landing over an L-shaped stair well: the well's foot, edge 4, is where the stair
arrives and is left open; edges 0 and 5 stand on the walls.

```arch
plan "Railed well" {
  units mm
  north up

  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=landing at (0,0) size 6000x5000 label "Landing" uses circulation
  door id=d on shell at 14000 width 900

  void id=well polygon (100,100) (3100,100) (3100,1100) (1100,1100) (1100,4100) (100,4100) rail 1 2 3
}
```

### Outdoor — ground outside the building (v1.31)

```
outdoor [id=<id>] <kind> at (x,y) size <w>x<h> [label "…"] [rail <edges>]
        [steps down|up <side> risers <n> going <mm> [drop <mm>]]
outdoor [id=<id>] <kind> polygon (x,y) (x,y) (x,y) … [label "…"]
```

The ground a building sits on: a lawn, a planting bed, paving, a deck, gravel, water, a
driveway, a patio, a balcony, sand or bare soil. Eleven kinds, each drawn as a **scale-aware material hatch
over a flat tint** (a `balcony`: tint and railing, no hatch).

| Kind | Hatch | CAD layer |
|------|-------|-----------|
| `lawn` | sparse turf tufts — the palest ground | `L-PLNT` |
| `planting` | a mulch stipple of bark chips and crumbs | `L-PLNT` |
| `paving` | a square slab joint grid (600 mm at 1:100) | `L-SITE` |
| `patio` | the same slab grid (a patio *is* paved — one material, one legend row) | `L-SITE` |
| `deck` | boards (150 mm at 1:100) with staggered butt joints | `L-SITE` |
| `gravel` | scattered stones as small rings, with grit | `L-SITE` |
| `water` | gentle waves, alternate lines out of phase | `L-SITE` |
| `driveway` | a fine, sparse bitumen speckle | `L-SITE` |
| `sand` | a dense stipple of fine and coarse grains | `L-SITE` |
| `soil` | bare earth: short strokes in threes, laid in a basket weave | `L-PLNT` |
| `balcony` | no hatch — a plain tint and a railing | `A-FLOR-BALC` |

Three CAD layers, not one, because a CAD user freezes by trade: planting is the landscape
architect's, hard landscape is the site's, and a balcony is part of the building's floor
plate rather than of the site at all. In SVG, one layer can span several groups such
as `L-SITE` and `L-SITE-2`, all with the same `inkscape:label` (`L-SITE`). Other layers
do the same where an element stands over something in a later group, such as a `void` over a stair.

**The hatches are scale-aware.** Every pattern dimension steps off the drawing's reference
dimension, so a pattern is the same size *on the sheet* at 1:50 and at 1:200 — which is
what a drafting hatch is for. (Fixed pixel sizes, the obvious shortcut, dissolve or clot
as the scale changes.) Every ground stroke is the drawing's finest pen — the `extraThin` width
the symbols' detail uses — so the ground is the palest layer of the plan. The irregular
patterns (`lawn`, `planting`, `gravel`, `driveway`, `sand`, and a `stone` floor's courses) come from frozen tables, never a random
number: `compile()` is deterministic.

#### It is not a room, and it obstructs nothing

Both halves matter, and both are invisible from the syntax:

- **Not a room.** A ground surface never appears in `describe().rooms`, in
  `totals.floor_area_m2`, in the drawn `schedule rooms` table, in the access graph, in
  `input_graph`, in the circulation model or in the `rooms` of
  [Plan JSON](../schemas/plan.schema.json), which carries it in a key of its own, `outdoor`
  (and a `fence` in `fences`). A terrace is not floor area, and quietly adding the garden to a dwelling's floor figure
  would be wrong in the one number every consumer trusts. Its own area is reported
  separately (below), and a reader who wants plot coverage adds the two having decided
  that is what it means. It is also what makes a [`door garage`](#door-kinds-v125) come
  out right: that kind derives which side its panel parks on by probing which face has
  *floor*, and the face outside a garage door is usually an `outdoor driveway` — which is
  ground, so the answer is still the garage.
- **Not an obstacle.** It contributes nothing to the navigation grid, and to only one
  clearance measure: a stair landing that stands on no room's floor stands on walkable
  ground, as deep as that ground covers the middle half of the flight's width
  (`W_STAIR_NO_LANDING`; every kind but `water`, the surface drawn last deciding where they
  overlap).

What a door opens onto does decide whether it is a way in. A door onto `water` is not one. Nor is a
door onto ground closed off from the street, on a storey that draws a street or a path. No kind is
called either, so the material says it: `paving`, `driveway` and `gravel` are a street or a path, and
every other kind, a `patio` and a `deck` included, is not. Any one of them counts, wherever it lies: a
storey whose only `paving` is a terrace in the garden has drawn a street too. Draw that terrace as a
`patio` where no street or path is meant. Ground is closed off when walls, `fence`s
and water shut it in on every side and no street or path lies in there with it: a courtyard, or a back
garden behind an unbroken fence. The rooms with doors onto it are still joined to one another across
it. What closes nothing:

- **Ground you did not draw.** A person may cross it, so a lawn drawn apart from the drive is reached
  unless something stands between them.
- **A gap of 600 mm or more** at the loose end of a fence or a wall, to the next one's line or face. A
  narrower gap there is closed. Only loose ends are measured: a narrow passage between two lines that
  run past each other stays open, and so does one beside an end that stands on another wall or fence.
- **A `garden_gate`** standing in the fence: it opens the fence that runs along its back edge, within
  1 mm of it. Farther off it opens nothing. The `W_NO_ENTRANCE` hint can point out a
  misplaced gate when the fence is less than 600 mm from its back edge or crosses its swing.
- **A door or `opening` in a garden wall**, one with no room on either side, whatever its width.
- **A `stair`, `elevator` or `escalator`** standing on the ground, in no room: it leads out, as the
  stair of a basement's sunken yard does.

A storey that draws no street or path is read as if every lawn led to one, with one exception: a **court**,
open air that the storey's own walls close in on every side, drawn as a surface or not, is no way in either.
There a fence or water closes nothing, and any gap in the walls opens the court, however narrow. So does a door or
`opening` in a garden wall that leads outside, or a stair, elevator or escalator standing in it. What lies over a
room or a walled-in region of a storey below is a roof, not a court; what lies over nothing but its walls is no
roof. The court keeps its doors as ways in where people may come through and no door is drawn: a room runs into it
with no wall between; it has a door or `opening` into a room that lies open to the outside, such as a carport; or
its doors lead to such a room through others, and the storey's own doors to the outside do not reach every room
they lead to. So does a storey with too many walls or rooms to read its courts.
Each closed ground is its own: two gardens a dividing fence parts do not join the rooms behind them, even
where one `outdoor` is drawn under both. `describe().access.edges[]` names the ground such a door opens
onto, as [`closedGround`](analysis.md#the-access-graph).

What it *is* part of is the drawing: it joins the page bounds. On a plan with **no**
`paper`, every stroke and font is sized from the drawing's own extent, so putting a garden
round a house rescales the line weights — exactly as a far-flung `column` or a
`roof overhang` already does. **A site plan wants a `paper` declaration.**

#### Two spellings

`at (x,y) size <w>x<h>` for the rectangle most terraces are; `polygon (x,y) …` for the ring
most garden edges are, taken verbatim and implicitly closed. Never both — the parser takes
whichever word follows the kind, exactly as `room` does.

The shoelace formula gives the polygon's area. The label starts at the polygon's
centroid. If the centroid falls outside, as it can on a concave terrace, the label
starts at an interior point that maximises clearance from the edges (the approximate
pole of inaccessibility). For example,
`outdoor paving polygon (0,0) (4000,0) (0,3000) label "A"` starts its label at x = 1333.33 mm.

#### The label

`label "…"` draws the name **and the area beneath it**, the way a room's does. An
unlabelled surface draws neither — background ground is background, and stamping a figure
on every patch of it would bury a site plan in numbers nobody asked for.

#### Balconies and the railing

A `balcony` is rectangle-only, and it rails **every edge with no wall along it** — derived,
so the common case needs no clause at all. The question is asked at each edge's own
midpoint: an edge is against a wall when it lies within half that wall's thickness of the
wall's centreline, which accepts both authoring conventions (drawing the balcony to the
centreline, or to the outer face).

An edge that a straight wall runs along, parallel to it and level with the edge's midpoint, may also
stand off that wall's face by half a `grid` step (at least 1 mm), and never by more than half the
wall's thickness. The balcony's position and its size are each rounded to the nearest multiple of the
`grid` (a half goes up), so either can move the edge off the wall. A 250 mm wall centred on `y = 4000`
has its outer face at 4125: under `grid 50`, a balcony written there is drawn at 4150, 25 mm clear of
the wall, and its edge along the wall is still read as against it. An edge farther off than that is
railed: the position and the size can both round away from the wall, up to a whole `grid` step
together. Write the railed edges yourself there (`rail bottom left right`), or draw the balcony to the
wall's centreline, with the centreline, the position and the size all on the `grid`. The balcony
itself is drawn where the rounding put it.

`rail <edges>` overrides the derivation outright. The words are `top`, `bottom`, `left`,
`right` — repeatable, or comma-separated — plus `all` and `none`, the two whole-rectangle
answers. `rail none` is a real instruction (a Juliet slab drawn without its balustrade),
not the same as omitting the clause.

Each railed edge draws the slab edge, an inner rail line just inside it, and its posts. Where
two railed edges meet at a corner, each inner rail stops on the other's line, so the corner
closes cleanly instead of the two rails crossing in a small square.

On any other kind, `rail` is [`E_OUTDOOR_RAIL`](error-codes.md#e_outdoor_rail) — refused,
never silently ignored.

#### Entrance steps

`steps down|up <side> risers <n> going <mm> [drop <mm>]` leads outside steps off one side of a
rectangular surface, such as the landing at a front door:

```
outdoor id=landing paving at (-1320,990) size 1200x1500 steps down left risers 2 going 300 drop 340
```

The whole clause stands on the surface's own line. It may come before or after `label`.

- `down` or `up` says which way the steps go as you walk off the surface; `<side>` is `top`, `bottom`, `left` or
  `right` **on the page**. In a placed component the side turns and mirrors with the surface.
- `risers` is a whole number from 2 to 64. There is one tread fewer than risers, because the surface and the ground
  are the first and the last step: two risers have one tread.
- `going` is the depth of one tread. Like a wall's thickness it is not rounded to the `grid`.
- `drop` is the whole height of the steps, always positive. It is data: `describe()` and Plan JSON report it, and the
  plan prints no height. Without it, steps that go `down` take their height from the site's `ground`, where that lies
  below the storey's floor. Otherwise they have no height, and nothing is assumed.
- A surface is taken at its storey's floor, so steps that start lower, or end on a lower deck and not on the ground,
  need `drop`. For two flights with a landing between them, write `drop` on both.
- `risers`, `going` and `drop` take their value without an opening parenthesis: `going 300`, not `going (300)`.

The steps are never placed by hand. They start on that side's edge, are as wide as the whole side, and reach
`(risers - 1) × going` outward, so the example's one tread covers 300 × 1500 mm left of the landing. For steps narrower than the
surface, or off a `polygon`, put a small rectangular `paving` at the edge and write them there.

The plan shows a line at each riser and an arrow away from the surface, with `DN` or `UP` at its tail as on a stair.
The footprint is plain paving colour without a hatch. A surface written later is drawn over the steps, as it is over any surface, so write a lawn
that runs round the entrance first.

The steps are not part of the surface's area, and the navigation grid does not read them. The 3D preview builds them with the height `describe()`
reports; where that has none, it lays them flat with the surface.
A `balcony`, `water` or a `polygon`, and a value out of its range, is
[`E_OUTDOOR_STEPS`](error-codes.md#e_outdoor_steps).

Where their height is known, `describe --json` reports:

- `drop`, and `drop_from`: `authored` or `ground`. With neither there is only `drop_omitted`: `"no-height"`, or
  `"start-unknown"` where the `ground` would give the height but the foot of another flight touches or lies on this
  surface. That landing is then not at the floor, and its level is not worked out: `drop` gives `drop` and `riser`
  there, and never `foot_level` or `foot_above_ground`. "Touches" allows half a `grid`, and 1 mm at least.
- `riser`, the height of one step. Above 220 mm by default it is
  [`W_STAIR_RISER_TOO_HIGH`](error-codes.md#w_stair_riser_too_high), as on a stair.
- `foot_level`, the level where the steps end, measured from the same floor as `heights.elevation`. It is left out on
  a storey above or below that floor when the plan writes no height, because its own level is then only a default.
  A lower landing that no other flight's foot touches cannot be told from one at the floor, and its `foot_level`
  counts from the floor.
- `foot_above_ground`, with `min` and `max`: the foot's level less the ground's along the steps' outer edge. Negative
  means that the steps end below the ground. The ground is the site's `terrain` where it writes one, otherwise its
  `ground`. Where part of that edge lies off the terrain, there is `ground_omitted: "outside-terrain"` instead.

`foot_above_ground` is a fact and never a warning: real ground is uneven.

#### Facts and rules

`describe --json` gains `outdoor[]` and `totals.outdoor_area_m2`, both only when the plan
declares a surface:

```json
"outdoor": [
  { "id": "g", "kind": "lawn", "label": "Garden", "area_m2": 396,
    "bbox": { "x": -6000, "y": -6000, "w": 22000, "h": 18000 } },
  { "id": "b", "kind": "balcony", "area_m2": 4.5,
    "bbox": { "x": 2000, "y": 5000, "w": 3000, "h": 1500 },
    "rail": ["bottom", "left", "right"] },
  { "id": "landing", "kind": "paving", "area_m2": 1.8,
    "bbox": { "x": -1320, "y": 990, "w": 1200, "h": 1500 },
    "steps": { "dir": "down", "side": "left", "risers": 2, "treads": 1, "going": 300,
               "bbox": { "x": -1620, "y": 990, "w": 300, "h": 1500 },
               "drop": 340, "drop_from": "authored", "riser": 170, "foot_level": -340 } }
],
"totals": { "rooms": 2, "doors": 2, "windows": 1,
            "floor_area_m2": 84, "outdoor_area_m2": 402.3 }
```

Two advisory rules check the ground.

[`W_OUTDOOR_OVERLAPS_ROOM`](error-codes.md#w_outdoor_overlaps_room) flags a surface or
its `steps` overlapping a room's floor. A shared edge is fine. The check
follows chords along curved room edges, so it can miss a thin overlap between an arc
and its chord. Adding the floor and ground totals counts any overlap twice.

[`W_BALCONY_NO_DOOR`](error-codes.md#w_balcony_no_door) checks whether a door or usable
window reaches the balcony. Each opening can be up to one thickness of its own wall
from a balcony edge. A window with an authored `sill` above 0 cannot serve the balcony.
An omitted `sill` permits access unless the window is `fixed` or `tilt`.

Refusals: [`E_OUTDOOR_SIZE`](error-codes.md#e_outdoor_size),
[`E_OUTDOOR_POLY_DEGENERATE`](error-codes.md#e_outdoor_poly_degenerate) (which also covers
a `balcony` given a ring — a railing is derived per named edge, and a ring has none) and
[`E_OUTDOOR_POLY_SELF_INTERSECT`](error-codes.md#e_outdoor_poly_self_intersect).

With `legend`, each ground material used adds a row with a real swatch, beside the wall
materials. A [`zone … fill`](#colouring-a-zones-ground-surfaces) gives the surfaces written in it a
colour of their own in place of their kind's tint. Inside a `component` both spellings are allowed and transform exactly — a placed
wing may carry its own terrace, and under `mirror` the rail edges and the side of its `steps` move with it.

`examples/garden-house.arch` is the worked example: fifteen surfaces across nine of the eleven
kinds, on a sheet, with the fixtures and the fence below.

```arch
plan "Cottage and garden" {
  units mm
  north up
  paper A3 landscape
  scale 1:100

  site {
    street south
    boundary (-6000,-6000) (18000,-6000) (18000,14000) (-6000,14000)
  }

  outdoor lawn at (-5000,-5000) size 22000x18000 label "Garden"
  outdoor driveway at (-5000,7000) size 6000x4000 label "Drive"
  outdoor paving polygon (0,-3000) (9000,-3000) (9000,0) (0,0) label "Forecourt"
  outdoor water at (11000,8000) size 5000x3000 label "Pond"

  wall id=shell exterior thickness 250 { (0,0) (9000,0) (9000,6000) (0,6000) close }
  room id=liv at (0,0) size 5000x6000 label "Living" uses living
  room id=kit right-of liv gap 0 size 4000x6000 label "Kitchen" uses kitchen
  door id=front on shell at 15% width 1000
  door id=back on shell at 65% width 900

  outdoor balcony at (0,6000) size 3000x1500 label "Terrace"

  fence post { (-6000,-6000) (18000,-6000) }
}
```

### Fence — a boundary line on the ground (v1.31)

```
fence [id=<id>] [picket|panel|post] { (x,y) (x,y) … [close] }
```

A posted boundary line, drawn on `L-SITE` above the ground fills and below the building.
The style word **leads** — the `door pocket` / `room polygon` shape — and defaults to
`picket`; a trailing `… style picket` would be ambiguous with the `style <kind> { … }`
plan statement.

| Style | Draws |
|-------|-------|
| `picket` | one line, densely posted |
| `panel` | a double line with cross ticks |
| `post` | one line, sparsely posted |

The post pitch is derived per segment from that segment's own length and clamped, so two
identical fences draw identically wherever they sit on the sheet. Where two runs meet, the
corner gets ONE post tick along the bisector in every style, rather than two crossing ones, and a
`panel`'s double line is mitred; a turn sharper than about 139° keeps each run's own square end.

**A fence is not a thin wall.** It has no thickness and no poché, it **hosts no opening**
(`door on <fence>` finds no such wall, because a fence is not in the wall list at all), it
never appears in `describe().walls`, and it takes no part in the navigation grid or any clearance
rule. It does stop a person on the ground: a door onto a lawn that fences shut off from the street or
path the storey draws is [no way in](#it-is-not-a-room-and-it-obstructs-nothing). A gate in it is the
[`garden_gate`](furniture.md) piece, which that reading lets a person through; a door does not host
onto a fence.

What it does is draw and measure. `describe --json` gains `fences[]` when the plan
declares one:

```json
"fences": [ { "id": "f", "style": "picket", "length_mm": 42000, "closed": true } ]
```

`length_mm` sums the lengths of the straight segments, including diagonals.
With three or more points, `close` adds the segment back to the first point.
Two points have no closing segment, so `fence { (0,0) (3000,4000) close }` measures 5000 mm
and reports `closed: true`. The page bounds include the fence, even at the edge of the lot.

An `arc` edge inside a fence body is
[`E_FENCE_CURVED`](error-codes.md#e_fence_curved): the post pitch, the panel offset and the
reported length are all measured along a **straight** run, so faceting a curve would
silently measure the facets. Write short straight runs instead. (The clause is parsed and
then refused rather than failed at the keyword, so the refusal is one diagnostic and not a
cascade — the radius would otherwise be read as the next vertex.)

`examples/garden-house.arch` uses both of the styles that read at a domestic scale: a `panel`
enclosure round the pool — which is the drawing saying what the model does not, since ground
obstructs nothing, water included — and a `picket` street frontage that stops short of
the path and the drive.

### Route — a way across the site

```
route [id=<id>] ped|veh|fire|service (x,y) (x,y) … [label "…"]
show route ped|veh|fire|service
```

A polyline of two or more points that says how something crosses the site: people (`ped`),
vehicles (`veh`), fire appliances (`fire`) or buried services (`service`, a trench or a duct).
A route is **hidden by default**: it draws nothing and does not grow the page until the plan
says `show route <kind>` at plan level, once per kind it wants drawn. Shown, `ped`, `veh` and
`fire` draw as thin, medium and heavy lines with a direction arrow at the middle of each
segment, pointing the way the points are written; `service` draws dashed, with no arrows. The
label runs along the longest segment (the first, when two tie), and the page grows to hold it
when it is longer than its segment. Where it would print over a wall or a room's or `outdoor`
surface's name or area figure, or come within a quarter of its text height of one, the drawing
moves it to the first clear place in a fixed order: the same side of the line, then the other;
along the four longest segments, longest first; centred, then starting at the segment's first
point, then ending at its last. A place counts as clear when the label keeps that quarter height
off every wall and name and stays within what the page already holds; a place it moves to also
keeps it clear of every shown route's line, of the other routes' arrowheads and of the other
routes' labels. Walls and labels are
read as the turned rectangles they are, so a sloped wall blocks only its own band. Nothing else
is read: a dimension, an opening tag, a symbol or a fixture does not move a route's label. With
no clear place the label stays where it was, and nothing warns (`lint` answers the same whether
a route is shown or not): shorten it and give the rest in `notes`. A label already clear never
moves. The sheet fit judges the label at that first place, beside the middle of the longest
segment; a moved label never reaches past what the fit measured, so its page can come out
smaller than the fit expects, never larger. When the plan also writes `legend`, the legend gains one row
per kind shown, its swatch the kind's line and arrowhead; the row's words are the `sheet text`
keys `route_ped`, `route_veh`, `route_fire` and `route_service`. In DXF each kind has its own
layer: `L-SITE-PEDS`, `L-SITE-VEHS`, `L-SITE-FIRE` and `L-SITE-SERV`, the last with the `DASHED`
linetype.

`describe --json` reports every route, shown or not, and `lint` answers the same either way, so
the drawing switch changes no fact about the plan. Only the sheet-fit verdict may change: a shown
route and its label are drawn, so on a `paper` sheet they can make the drawing outgrow its drawing
area, and `describe().sheet` then says `drawing_fits: false` and the compile reports
[`W_DRAWING_OVERFLOW`](error-codes.md#w_drawing_overflow), as for anything else drawn beyond the
building. `compile -f json` lists the kinds the plan shows under `dropped` as `show route`, each
kind once. The routes as `describe --json` lists them:

```json
"routes": [ { "id": "trench", "kind": "service", "label": "Water, sewage, power, Ethernet (planned)",
  "points": [ { "x": 60900, "y": 9000 }, { "x": 60900, "y": 13500 }, { "x": 57400, "y": 13500 },
    { "x": 57400, "y": 15230 } ], "length_mm": 9730 } ]
```

`length_mm` is the sum of the segment lengths. A route records a line and nothing else: it
claims no easement or right of way, and no capacity. A route may stand inside a `level`; the
plan-level `show route <kind>` draws that kind on every storey that has one.

### Section mark — where a section cuts the plan

```
section <name|int> (x,y)->(x,y) look north|south|east|west
```

Marks where a section cuts the building and which way it looks, as GB/T 50001 and ISO 128 mark
it on a plan: at each end of the cut line a heavy cut stroke along the line, a heavy stroke at
right angles pointing the way the section looks, and the mark's name beside it, upright whatever
the plan's `north`. The two points use the `dim` notation. The core draws only the mark, never
the section itself.

```arch static
section A (3000,-1200)->(3000,7200) look east
section 1 (-1200,2500)->(8200,2500) look north
```

- **The name** is an identifier or a positive whole number. It is the mark's own: unique among
  the plan's sections ([`E_SECTION_DUP`](error-codes.md#e_section_dup)) and in no namespace an
  element id shares, so a room may be called `A` too.
- **The cut line** runs horizontally or vertically. A slanted line, or one of no length, is
  [`E_SECTION_AXIS`](error-codes.md#e_section_axis).
- **`look`** takes a compass word, which the plan's `north` turns into a page direction. That
  direction has to cross the cut line. A vertical cut under `north up` looks `east` or `west`,
  and anything else is [`E_SECTION_LOOK`](error-codes.md#e_section_look), whose message names
  the two words this plan's north allows.
- **Plan level only.** A section cuts the whole building, so the mark is written once, outside
  every block. In a multi-storey plan it stands beside the `level` blocks (no `E_LEVEL_MIX`) and
  is drawn on the lowest storey's page, `compile().svg`. Inside a `level`, `zone`, `component` or
  control-flow block it is [`E_SECTION_SCOPE`](error-codes.md#e_section_scope).
- **`section` and `look` are not reserved.** `section` starts a mark only when a name and then
  `(` follow it, and `look` is read only after the second point, so `room id=section`,
  `let look = 1` and a component named `section` keep their meaning.

`describe --json` gains a top-level `sections[]` when the plan writes one. The key belongs to
the whole plan, so it is on no `levels[]` entry and `--level N` keeps it:

```json
"sections": [
  { "id": "A", "from": { "x": 3000, "y": -1200 }, "to": { "x": 3000, "y": 7200 }, "look": "east", "toward": { "x": 1, "y": 0 } }
]
```

`toward` is the page direction as a unit vector (+x right, +y down), so a reader does not have
to turn `look` by the north itself. The two ends join the page bounds. Plan JSON has no field for
a mark, and an export lists it under `dropped` as `section`.

### Title block

```
title {
  project "<name>"
  drawn_by "<name>"
  date "<date>"
  number "<drawing number>"
  revision "<revision>"
}
```

Rendered as a title block in the lower-right corner (with `scale` if set). Every field is
optional and draws one row only when written; `number` and `revision` draw `DRAWING NO.`
and `REVISION` rows after `DATE`. They draw only — `describe()` does not report them —
and Plan JSON carries them in `title` like the other three.

#### Hiding the sheet marks

A detail often wants none of the sheet's marks, and a plan with nothing authored still draws a
north arrow and a scale bar. A trailing `hidden` takes one mark off the sheet and leaves its fact
alone:

```arch
plan "Bath detail" {
  units mm
  paper A4
  scale 1:20 hidden
  north 30 hidden
  title hidden
  room id=bath at (0,0) size 3000x2200 label "Bath" uses bath
  walls from rooms exterior 200 partition 100
}
```

| Written | What goes | What stays |
|---|---|---|
| `north hidden`, `north 30 hidden` | The north arrow | The bearing, and every compass fact read from it |
| `scale hidden`, `scale 1:20 hidden` | The scale bar | The operative scale, and the title block's `SCALE` row |
| `title hidden` | The whole title block, stamped `SCALE` and `LEVEL` rows included | A `title { … }` block, which stays in the source |

Each is free of the others. A band with nothing left in it is not reserved, so a hidden scale bar
and title block give their height back to the drawing: the fit, the auto-chosen scale and
`W_SCALE_OVERFLOW` all read the sheet as drawn, and `W_TITLE_OVERFLOW` does not judge a block that
is not drawn. `describe()` reads the same but for the sheet: where a freed band lets the auto scale fit
finer, or a plan fit at a written scale, `scale`, `sheet.scale_denominator` and `sheet.fits` say so.
Plan JSON lists the word in `dropped`, and `archlang finish` adds no title to a plan that says `title hidden`. The three are plan-level and apply to every page
of a plan with `level` blocks.

### Positioning axes (定位轴线)

```
axes {
  x at 0, 6000, 12000, 18000
  y at 0, 8000, 16000
}
```

An architectural drawing is not dimensioned from the paper edge — it is dimensioned
from a named grid of **structural datum lines**. `axes` declares that grid, in the
GB/T 50001 convention: `x` positions are vertical axes, `y` positions horizontal
ones, both in mm in the same coordinate space as everything else.

Each axis draws as a thin **dash-dot** line spanning the drawing with a short
protrusion past each end, tagged with a **circled label** at the bottom end (`x`
axes) or the left end (`y` axes) — placed outside any dimension chains, exactly where
a draughtsman puts it. The nodes go on the `axes` render pass and land on the CAD
layer **`A-GRID`**, so a DXF consumer can freeze the datum grid on its own.

**Labels are derived, never authored.** They fall out of sorted position, so
inserting an axis in the middle renumbers everything after it:

| Direction | Reading order | Labels |
|-----------|---------------|--------|
| `x` (vertical axes) | left to right (ascending `x`) | `1`, `2`, `3`, … |
| `y` (horizontal axes) | **bottom to top** — and `+y` points DOWN, so descending `y` | `A`, `B`, `C`, … |

- The letter sequence **skips `I`, `O` and `Z`** (they misread as `1`, `0` and `2` at
  drawing scale), giving 23 letters `A…Y`. Past the 23rd axis it continues `AA`, `AB`,
  … `AY`, `BA`, … — GB/T 50001 §6.2 permits either a doubled letter or a
  letter-with-subscript once the alphabet runs out; ArchLang takes the doubled form
  and continues it lexicographically, so no label ever repeats and no subscript glyph
  is needed. There is deliberately **no label syntax** in v1.20; a future release may
  add an explicit override.
- Positions are **expressions**, like every other coordinate — `let BAY = 6000` then
  `x at 0, BAY, 2 * BAY` is legal — and are **grid-snapped** by `grid <n>` (an
  off-grid datum would not line up with the rooms it dimensions).
- Positions are **sorted and deduped**: declaring the same datum twice collapses
  silently. That is declarative idempotence, not an error.
- Rows may appear in either order and repeat, and repeated `axes` blocks merge (both
  lists append), like `theme`.
- **The axes are what you declare — never what the compiler infers.** ArchLang does not
  guess your structural grid from the walls (see [ADR 0005](adr/0005-no-invisible-architect.md)).
- With `dims auto rooms` or `dims auto all`, the **middle dimension chain measures the
  axes** instead of the room boundaries — the GB/T axis chain (轴线间距). The switch is
  per direction: declaring only `x` axes leaves the vertical facades' chains on room
  boundaries. The chain stays outside the building at the same offset; only the ticks
  move.
- `describe()` reports them as facts (`axes.x` / `axes.y`, in label order — see
  [Analysis](analysis.md)). No axis becomes an element or gets an id.
- An axis beyond the building still gets its line, bubble and label. The page grows to
  hold them. The chain skips axes more than 0.5 mm beyond either end of its span.
  For a room from x = 0 to 4000 mm, `axes { x at -500, 4500 }` draws both axes
  but leaves no horizontal interval to dimension.
  On a `paper` sheet, auto-fit still measures only the
  building; when such an axis takes the drawing of a storey that draws something besides its
  axes past the paper, [`W_DRAWING_OVERFLOW`](error-codes.md#w_drawing_overflow) reports the
  overrun.

**One grid for every storey.** On a plan with `level` blocks the one `axes` block serves
every storey. There is no per-storey grid, and `axes` inside a `level` is a parse error. A
`let` written inside a `level` does reach the block, because each storey evaluates it, so
two storeys could come out on two grids:
[`W_AXES_DIFFER`](error-codes.md#w_axes_differ) says so, once, at the block.

**Standing on an axis.** `axis.3` and `axis.B` read an axis by its label, as a coordinate
in plan millimetres, the position the axis is drawn at. They are datums, like `hall.top`:

```arch
plan "Two floors on one grid" {
  units mm
  axes { x at 0, 6000, 12000 y at 0, 5000 }
  level 1 {
    wall id=g2 partition thickness 200 { (axis.2, axis.A) (axis.2, axis.B) }
    column id=c at (axis.3 - 200, axis.B - 200) size 400x400
    keep on axis 2 g2
    keep on axis 3 c
    keep on axis B c
  }
  level 2 {
    wall id=g2 partition thickness 200 { (axis.2, axis.A) (axis.2, axis.B) }
    column id=c at (axis.3 - 200, axis.B - 200) size 400x400
    keep on axis 2 g2
    keep on axis 3 c
    keep on axis B c
  }
}
```

- Any statement of the plan or a storey may read one: a room's `at` and `size`, a wall's
  points, a column, furniture, a dimension. A label the plan does not declare is
  [`E_UNKNOWN_REF`](error-codes.md#e_unknown_ref), at the datum.
- A `let`, a loop bound, a condition, a `place … at`, a `strip … at`, a component argument and a
  plan setting are read before the axes exist, because the axes read the plan's `let`s:
  [`E_DATUM_BEFORE_ROOMS`](error-codes.md#e_datum_before_rooms). Share a `let` with the `axes`
  block there, as in `let BAY = 6000` with `x at 0, BAY, 2 * BAY`.
- A statement inside a `place`d component is refused too: its coordinates are its own frame's,
  and the same component must draw the same at every placement. What crosses a frame is the
  check: `keep on axis 2 wing.c`, written on the storey, reads the placed column in plan
  coordinates under any turn or mirror.
- `at axis.2` on an opening stands on the axis, the same as `at axis 2`. `from` and `%` measure
  along the wall, so `at axis.2 from end` is refused. So is arithmetic on an axis there,
  `at axis.2 + 500` (and under `from` or `%`):
  [`E_OPENING_DATUM`](error-codes.md#e_opening_datum). An axis is a plan coordinate and a
  position along a wall is a distance along it, so the sum would land on the axis only on a
  wall that starts at 0. The hint gives `at axis 2`, and, on a wall the coordinate crosses
  once, the distance that reaches it: on a wall from `(1000,0)`, `at axis.2 + 500` with
  axis 2 at x = 3000 is `at 2500`.

### Sheet tables — room schedule & legend

```
plan "Clinic" {
  units mm
  dims auto all
  schedule rooms      # the ROOM SCHEDULE table
  schedule openings   # door/window tags + the DOOR & WINDOW SCHEDULE
  schedule outdoor    # the OUTDOOR SCHEDULE of the named ground surfaces
  schedule fixtures   # the FIXTURE SCHEDULE for this storey
  legend              # the LEGEND table, derived from the plan (`legend all`: + fixtures)
  notes "Do not scale from this drawing."   # the NOTES table
  # … walls, rooms, fixtures …
}
```

Each table is optional. The tables share a row beside one another in the sheet margin.
The page grows to hold the row when it exceeds the available space.

**`schedule rooms`** draws the room schedule (房间明细表):

| Column | Contents |
|--------|----------|
| `NO.` | 1-based **source order**, zero-padded to a uniform width (`01`…`09`, `001`…`100`). |
| `NAME` | The room's `label`, falling back to its `id` when unlabelled. A name with Chinese, Japanese or Korean characters is clipped to the column with `...`. Any other name can run into the empty half of the next column, and is clipped there. |
| `AREA (CENTRELINE, m²)` | The room's area on wall centrelines, to two decimals — the same number `describe()` reports as `rooms[].area_m2`. |
| `NET AREA (m²)` | The room's net internal area, the floor no wall stands on: its area less every wall band inside it, to two decimals — `describe()`'s `rooms[].net_area_m2`. `-` when that is omitted, and then the net TOTAL is `-` too. |

A final **`TOTAL`** row closes the table with the same numbers as
`describe().totals.floor_area_m2` and `.net_floor_area_m2`, so the drawn table and the JSON
can never disagree.
The keyword takes a subject — `rooms`, `openings`, `outdoor` or `fixtures` — and an unknown one is a parse
error with a did-you-mean, never a silently ignored word. The subjects compose: write any of
them, in any order, as often as you like, and each table you named draws once.

Room labels show the net floor area by default, even without a schedule. The label rounds the measured area half up to one decimal, with or without a wall deduction. The schedule and `describe()` round the same measurement independently to two decimals. For example, 9.4473 m² and 9.45 m² both read 9.45 in the table, but their labels read 9.4 and 9.5 respectively. An area of 8.245 m² reads 8.25 in the table and 8.2 on the label. The calculation deducts walls standing on the floor and follows the room outline along open edges. When the net figure is unavailable, the schedule shows `-` and the label prints the outline area with an asterisk. The sheet states the basis whenever a wall deduction changes a printed figure or an outline figure is marked. The note also explains the asterisk.

**`schedule rooms net`** adds the translated word `net` where the reported figures differ, for example `10.4 m² net`. Both forms of the schedule retain the centreline and net columns.

```arch
plan "Net stamp" {
  units mm
  paper A4 landscape
  scale 1:50
  schedule rooms net
  room id=living at (0,0) size 3000x4000 label "Living"
  room id=bed at (3000,0) size 3000x4000 label "Bed"
  walls from rooms exterior 300 partition 100
}
```

**`schedule openings`** tags every door `D01, D02, …` and every window `W01, W02, …`
(element order, per storey) and draws the **DOOR & WINDOW SCHEDULE**:

| Column | Contents |
|--------|----------|
| `TAG` | The tag drawn beside the opening. |
| `ROOM(S)` | The room(s) it opens onto, by name — a door's are `describe().doors[].between`, `exterior` for the outside; a window lists the room it serves (`describe().windows[].room`) and, on a wall between two rooms, the one across it, chosen the same way; centred on a gap between two rooms, with none across, it lists both. A room that ends before the glass is not listed. If that reading reaches its step limit, every window shows `-`. Clipped to the column with `...`. |
| `WIDTH` | The nominal width in mm, to two decimals. A width that would round to `0` prints `<0.01`. The column widens for a longer figure. |
| `TYPE` | A door's kind (`hinged`, `sliding`, …); a window's kind, or `window` for a window with none. |
| `HAND` | A hinged door's hand, by the EN 12519 / DIN 107 convention: stand on the side it opens into (the pull side), face it, and the hinge is on your `left` or `right`. North American (ANSI/BHMA) handing is read from the other side, so an inswing door reads the other way there. Read off the drawn leaf, so it does not depend on which way the wall's points run; `-` for anything else. |

`schedule openings sizes` adds the width in centimetres to each tag, for example `D01 90`
and `W01 151`. Both use shallow rectangular frames. The table uses the short IDs and lists
widths in mm. The tag shows the resolved width in cm to at most two decimal places,
dropping trailing zeros. It uses the hundredths digit of the width in mm to round
half up. For example, 1001.05 mm prints `100.11` and 1001.25 mm prints `100.13`.
Imperial lengths resolve to whole millimetres first, so `3ft` becomes 914 mm and prints
`91.4`, or `91,4` on a sheet with `decimal ","`. A width under 0.05 mm, which would round
to `0`, prints `<0.01`. On paper, the fit reserves the frame at its
wall-relative position. A tag can move around other ink within the same outward reach.

A tag's position comes from the opening's own wall: a window's first place is just inside,
off the face that has floor (so clear of the dimension chains outside); a door's sits beside
the doorway, past the hinge jamb (or, for a sliding kind, the jamb opposite where the
panel parks) and off a face with floor, so it is out of the passage and outside the
leaf's quarter-disc. A tag must also be clear of everything else on the storey — every
opening as far as it draws, every wall's poché, the furniture, dimension and axis lines and
every tag already placed — so when its first place is taken it tries the other jamb, then
the other face, then one tag-depth further out, and takes the first place that is clear.
If none is, it takes the first place clear of the other tags (which may be over other ink),
and only if there is none, its first place. A tag reaches
the outside face of an exterior wall only when that place is clear of the dimension chains
and everything else. A room's name
under a tag is moved by the label pass instead, once it is buried far enough.

Last, the texts still printed over one another make room, in this order, whatever order the
statements are written in:

1. A `dims auto` chain number over another number changes row, or slides while its middle stays
   over its own span, never nearer another chain's line than its own. The shortest span goes first.
   The number of a `dim` you wrote never moves.
2. A wall-thickness figure over a number or a wall moves along its wall, then to the wall's other
   side, then to the nearest other straight wall of that thickness, never onto a dimension or axis
   line. Where it has no such place, a chain number under it moves instead.
3. A tag over a number, a room's name or another tag moves to the clear place nearest its opening,
   never with a wall between the two or nearer another opening. For want of such a place, a window's tag may stand
   nearer a door and a door's nearer a window; failing that, a chain number under it moves instead.
   Tags over one another are set out afresh with every tag of the same walls.

Each goes only to a place clear of everything drawn. The drawing does not outgrow its paper for
it. A text the search finds no such place for stays where it was, and
[`W_ANNOTATION_OVERLAP`](error-codes.md#w_annotation_overlap) reports it. A drawing where no two
of them touch is left as it is.

**`schedule fixtures`** counts furniture and sanitary fittings on each storey. It draws
one row for each distinct combination of room ID, family and author label, followed by
a total. Rooms appear in order of first use by a listed piece. Within each room, rows
follow the first piece in each group.

| Column | Contents |
|--------|----------|
| `ROOM` | The room label or, if absent, its ID. If two listed rooms share a name, each shows its ID in parentheses. |
| `FAMILY` | The catalogue family (`wc` for both `wc` and `toilet`) or the custom category as written. The `floor_lamp` family is excluded. |
| `LABEL` | The piece's `label`. A missing label and `label ""` count together and print as `-`. |
| `COUNT` | The number of pieces in that group. |

Write `in <room>` on the furniture to assign it to a room. A piece without a declared
room goes under `-` even if its coordinates put it inside a room. The table shortens long
names, IDs and labels with `...` after grouping. `describe().schedule_fixtures` keeps the
full room ID from `furniture[].room` (including any instance prefix) and any non-empty
piece label. Plan JSON carries the switch as `"schedule_fixtures": true`. All cells are derived.

**`schedule outdoor`** draws the **OUTDOOR SCHEDULE**: a table of the ground surfaces you
named, such as parking bays and a driving aisle, kept out of the floor area. One row for each
[`outdoor`](#outdoor--ground-outside-the-building-v131) that has an `id=` you wrote or a `label`.
A surface with neither is left out, since its id was made by the compiler and names nothing a
reader wrote.

| Column | Contents |
|--------|----------|
| `NAME` | The surface's `label`, falling back to its written `id`. Clipped to the column with `...`. |
| `KIND` | The `outdoor` kind (`driveway`, `paving`, `lawn`, …). |
| `AREA (m²)` | The surface's own area, to two decimals: the same number as `describe().outdoor[].area_m2` (the exact shoelace of a ring, `w × h` of a rectangle). |

The rows group by zone exactly as the room schedule's do: under the **innermost** `zone` you
wrote, in the order the zones are declared, each group under a heading and closed by a
`SUBTOTAL`, with surfaces in no zone in a trailing `(no zone)` group. A `place`d instance is no
heading. A **`TOTAL`** row closes the table. A subtotal and the total add up the rows' rounded
areas, so a reader can check them from the drawn cells, and two surfaces that overlap are each
counted whole.

```arch
plan "Parking" {
  units mm
  schedule outdoor
  zone unit8 "Unit 8" {
    outdoor paving at (0,0) size 2500x5000 label "S12"
    outdoor paving id=s13 at (2500,0) size 2500x5000
  }
  outdoor driveway at (0,5000) size 5000x6000 label "Aisle"
  outdoor lawn at (0,11000) size 5000x2000
}
```

Here `S12` and `s13` sit under `Unit 8` with a subtotal of 25.00, `Aisle` sits under
`(no zone)`, the unnamed lawn has no row, and the total is 55.00. Nothing in the table reaches
`totals.floor_area_m2`, the room schedule or any room, and nothing is inferred from a kind: a
row says nothing about parking duty or a count of cars.

**`notes "…"`** draws the sheet's general notes as a numbered **NOTES** table in source
order; a statement may carry several strings and repeated statements append. The text
column is a fixed width, narrower by the room a two- or three-digit number needs: a note wraps onto further unnumbered lines at its spaces (a `\n`
always breaks; a run with no space, such as a Chinese sentence, breaks where the line is full, and a line in wide letters is full sooner), so long text makes the table taller, never wider, and the sheet fit counts
every wrapped line. Notes past 200 lines of 57 characters are refused with `E_DRAWING_LIMIT`. A line holds
about 35 Chinese characters, but that limit counts them like letters, so such notes can draw more lines.
A line break keeps a letter with its marks and a joined emoji together. The fixed set covers
common accents, Hebrew points, Arabic, Thai and Devanagari vowel marks, kana voicing marks,
Hangul syllables, flags made from two regional indicators, the flags of England, Scotland and
Wales, and common emoji joined with skin tones or a zero-width joiner.
It also keeps common Devanagari conjuncts such as क्ष together. It handles up to four trailing marks
and seven emoji joins per cluster. Other scripts and longer sequences can still break.

The same boundaries apply when a schedule or legend shortens a name, `finish` shortens a project
title or `--combine-levels` shortens a storey title. The length suggested by `W_TITLE_OVERFLOW`
counts UTF-16 units up to a complete character. This does not add glyphs to the embedded PDF fonts.

**`legend`** draws a legend derived closed-form from the drawing. It lists the conventions
a reader cannot read off the plan unaided:

- one row per distinct **hatch** in use (wall, ground or room `floor`), its swatch filled with
  the very pattern the drawing is filled with (`brick`, `poche`, …), in the Scene's stable order;
- a `demolished` row after the materials, its swatch a dashed outline, only when the storey
  draws a `status demolish` wall, then a `new` row, its swatch solid in the wall pen, only when
  it draws a `status new` wall (see [Wall](#wall), its status), then a
  `load-bearing (annotation only)` row, its swatch the core band, only when it draws a wall
  annotated `load_bearing`;
- one row per **window kind** in use and one for a `glazed_sliding` door, each swatch the real
  symbol. The other door kinds have no row;
- last, one row per **zone** whose `fill` colours a ground surface, its swatch that colour and its
  name the zone's label ([zone colours](#colouring-a-zones-ground-surfaces)). A long name widens the
  table, and one past 40 characters is cut with `...`.

If rounding would give two hatch rows the same name, the legend prints their scale and angle
values in full.

Furniture and fixtures get no row: a bed or a basin reads on a plan without a key, and listing
each one filled half the sheet of a furnished plan. **`legend all`** lists them too: one row per
**fixture category** actually placed that has a plan symbol (`wc`, `basin`, `shower`, …), its
swatch drawn with the real glyph, in catalog order, after the wall rows and before the window
kinds. A category that renders as a plain labelled rectangle gets no row even then (there is no
symbol to explain). As with `net` after `schedule rooms`, an `all` that starts the next line is
read as part of the setting (`legend` then `all` on its own line is `legend all`), unless a `(`
or a `=` follows it: `all()` is a component call and `all = …` a reassignment.

Nothing is listed that is not drawn. A `legend` with nothing to list (a plan with no wall,
ground or floor pattern, status, window kind or zone colour) draws no table; a `legend all` with nothing to
list draws its caption alone. There is nothing to configure beyond its words
([`sheet text`](#sheet-text)) — which is the point: the legend cannot drift from the drawing.

The tables sit side by side in one row — room schedule, door & window schedule, outdoor
schedule, fixture schedule, legend, notes — and the sheet fit reserves the tallest, every row of it. All of them, and the tags, are ordinary
`annotations`-pass primitives on the CAD layer **`A-ANNO`**, so
SVG, PNG, PDF and DXF all draw them from one implementation; the ASCII plan (`-f txt`)
has no sheet chrome and still has none. Every size derives from the drawing's size
system, so the tables scale with the sheet. `describe()` reports the room schedule as
`schedule[]`, the outdoor schedule as `schedule_outdoor[]` with its printed subtotals and
total in `schedule_outdoor_totals`, and the fixture schedule as
`schedule_fixtures[]` (see [Analysis](analysis.md)),
each only when the plan asks for it; `legend`, `schedule openings` and `notes` are
pure rendering and add no field — every fact they show is already in `describe()`
(`furniture`, `doors`, `windows`) or the source.

### Sheet text

```
sheet text {
  decimal ","
  <key> "<word>"
  …
}
```

Every fixed word on a sheet is English, and every number has a decimal point. `sheet text` replaces
them, so a plan can be handed to someone who reads another language. A key you do not write keeps
its English word, so a table can be as short as the words a plan draws. A plan with no `sheet text`
draws exactly what it drew before.

ArchLang ships no translations. There is no `locale` setting: the words are yours, and the compiler
never reads a language from the machine it runs on, so one source draws the same bytes everywhere.

The block below is a German starting point, written by this project and not reviewed by a German
drafter. It covers the fixed words of a plain sheet. Read it before a buyer does.

```arch
plan "Haus" {
  units mm
  paper A3
  dims auto rooms
  sheet text {
    decimal ","
    project "PROJEKT"
    drawn_by "GEZEICHNET"
    date "DATUM"
    number "ZEICHNUNGS-NR."
    revision "INDEX"
    scale "MASSSTAB"
    level "GESCHOSS"
    room_schedule "RAUMBUCH"
    no "NR."
    name "RAUM"
    area "FLÄCHE BIS WANDACHSE (m²)"
    net_area "NETTOFLÄCHE (m²)"
    area_basis "Raumflächen ohne Wände (* Raumumriss)"
    subtotal "ZWISCHENSUMME"
    total "SUMME"
    no_zone "(ohne Zone)"
    opening_schedule "TÜREN UND FENSTER"
    tag "POS."
    rooms "RAUM"
    width "BREITE"
    type "ART"
    hand "ANSCHLAG"
    left "links"
    right "rechts"
    exterior "außen"
    window "Fenster"
    legend "LEGENDE"
    demolished "Abbruch"
    notes "HINWEISE"
    net "netto"
    up "HOCH"
    down "AB"
    hinged "Drehtür"
    poche "Wand"
  }
  title { project "Haus am See" date "2026-11-02" }
  schedule rooms net
  schedule openings
  legend
  room id=wohnen at (0,0) size 4500x4000 label "Wohnen"
  room id=bad right-of wohnen size 2500x4000 label "Bad"
  walls from rooms exterior 300 partition 100
  door on wohnen.bottom at center width 1000 swing into wohnen
  door between wohnen and bad at center width 800 swing into bad
  window on wohnen.top width 1500
}
```

**The keys.** A word the language spells is its own key, in that spelling, and replaces that word
where the sheet draws it. A door kind (`hinged`, `glazed_sliding`) and a window kind (`casement`) reach
the door and window schedule, and the legend's rows for window kinds and `glazed_sliding`. An `outdoor`
kind (`driveway`, `lawn`) reaches the outdoor schedule's KIND column. A wall, floor or ground material
(`brick`, `tarmac`, `grass`) reaches the legend, whose rows name materials, not places: a driveway's row
is `tarmac`, a lawn's `grass`. A fixture category (`sofa`, `bed`) reaches its `legend all` row. Where a
kind and its material share a word (`planting`, `paving`, `deck`, `gravel`, `water`, `sand`, `soil`),
one key words both tables. The kinds that differ are `driveway` (`tarmac`), `lawn` (`grass`) and `patio`
(`paving`), and those need both keys: `driveway "Zufahrt"` and `tarmac "Asphalt"`. An
authored window kind or `glazed_sliding` stands alone in the legend, where the English reads
`casement window`: German compounds, so a word and a word would be wrong. The other keys:

| Keys | The English they replace | Where |
|---|---|---|
| `project` `drawn_by` `date` `number` `revision` | `PROJECT` `DRAWN BY` `DATE` `DRAWING NO.` `REVISION` | Title block captions |
| `scale` `level` | `SCALE` `LEVEL` | Title block captions the sheet stamps itself |
| `not_to_scale` | `NOT TO SCALE` | Scale value without `paper` or on a reduced PDF sheet |
| `room_schedule` `no` `name` `area` `net_area` | `ROOM SCHEDULE` `NO.` `NAME` `AREA (CENTRELINE, m²)` `NET AREA (m²)` | The room schedule's caption and headings |
| `subtotal` `total` `no_zone` | `SUBTOTAL` `TOTAL` `(no zone)` | Its closing rows, and the heading over rooms in no `zone` |
| `woflv_areas` `woflv_from_2` `woflv_1_to_2` `woflv_under_1` `woflv_counted` | `WoFlV AREAS (m²)` `FROM 2 m` `1–2 m` `UNDER 1 m` `COUNTED (WoFlV)` | The caption and area headings of the living-area table drawn with `--overlay woflv`. It shares `name`, `total` and `decimal` with the room schedule. |
| `opening_schedule` `tag` `rooms` `width` `leaf` `clear_opening` `type` `hand` | `DOOR & WINDOW SCHEDULE` `TAG` `ROOM(S)` `WIDTH` `LEAF` `CLEAR` `TYPE` `HAND` | The door and window schedule's caption and headings |
| `fixture_schedule` `fixture_room` `family` `label` `count` | `FIXTURE SCHEDULE` `ROOM` `FAMILY` `LABEL` `COUNT` | The fixture table uses the canonical family key for each known family and `total` for its closing row. |
| `outdoor_schedule` `kind` `outdoor_area` | `OUTDOOR SCHEDULE` `KIND` `AREA (m²)` | The outdoor schedule's caption and headings. Its `NAME` heading and its closing rows use `name`, `subtotal`, `total` and `no_zone` |
| `left` `right` `exterior` `window` | `left` `right` `exterior` `window` | Its cells: a hand, the outside, a window with no kind |
| `legend` `demolished` `new` `load_bearing` `floor` `notes` | `LEGEND` `demolished` `new` `load-bearing (annotation only)` `floor` `NOTES` | The legend's and the notes' captions, the rows of a demolished wall, a new wall and a wall annotated `load_bearing`, and the word after a `tile` or `concrete` floor's row |
| `wall_thickness` `interior` | `Wall thickness` `interior` | The line of wall thicknesses `dims auto` writes outside its chains. It shares `exterior` |
| `area_basis` | `Room areas net of walls (* room outline)` | One note per sheet, including DXF, when a wall deduction changes a printed figure or a stamp carries an asterisk. An asterisk identifies an outline measurement where exact net area is unavailable |
| `net` `up` `down` `north` | `net` `UP` `DN` `N` | In the drawing: the net stamp's word, a stair's or escalator's word, the north arrow's letter |
| `route_ped` `route_veh` `route_fire` `route_service` | `pedestrian route` `vehicle route` `fire access route` `service route` | The legend's row for each route kind the plan shows |
| `roof_window` | `roof window` | The legend's row when the plan draws a roof window |

The door and window tags (`D01`, `W01`), the axis bubbles and `m²` are handles and units, and have
no key. What you wrote yourself, such as a room's `label`, a `notes` line or a title value, is
already in your language and is never changed.

**`decimal ","`** prints every drawn number with a comma: the room and `outdoor` stamps, every cell of
the room schedule, dimension numbers and the `R` and `φ` call-outs, the door and window schedule's
widths, a scale or angle in a legend row (`Mauerwerk x1,5`), the scale bar (`0,5 m`) and the `SCALE` row
(`1:12,5`). `decimal "."` is the default. A number you wrote inside a string is yours, so
`dim … text "1.5 m"` and `notes "Stand 1.5"` keep their point.

**What it never reaches.** `describe()` does not read the block and its numbers keep their point, as
do Plan JSON and every coordinate. `lint()` messages stay English. A DXF's numeric fields keep their
point; its `TEXT` entities are drawn text, so they carry the comma as the SVG does. The sections, elevations
and roof plan that `archlang3d` draws from the same file take the decimal mark, but none of the words. The accessible
`<title>` and `<desc>`, the CLI's messages and the review sheet stay English, as do the markers and
footnotes of the `woflv` overlay's table, and the deprecated `--view`
draws no sheet. Plan JSON has no field for the block: an export reports it in `dropped`, the words
counted under `sheet text` and the mark on a `decimal mark` row of its own.

**Fit.** A table column widens for a word you wrote, so a longer word is not clipped, and the page
grows with it as it does for any table. The title block has a fixed width: a caption and value that
no longer fit their row, or a value too long for it on its own (about 25 Latin letters, or 16 Chinese,
Japanese or Korean characters), raise [`W_TITLE_OVERFLOW`](error-codes.md). So does a storey's name
whose letters draw wider than the row. A longer word in a stamp is placed and
shrunk like a longer room name, and `W_ANNOTATION_OVERLAP` reads it as it is drawn.

**Refused**, each as `E_PARSE`: an unknown key (with a did-you-mean), a key written twice, a second
block, an empty word, a block with no entry, a line break or other control character,
more than 40 UTF-16 units (6 for `north`, `up` and `down`, which sit in a fixed spot), and a `decimal`
that is not `","` or `"."`.

A module's `sheet text` is not imported, as a module's `title` is not: settings come from the root
plan. It is a plan-level statement, written once, outside any `level`, `component` or block; inside
one it is refused, and says so.

## Keep — declared invariants, checked and never solved

A `keep` states what an edit must not break. The compiler measures it against the resolved plan
and reports a signed residual in millimetres; it **never moves anything** to make it hold, and it
draws nothing (ADR 0033).

```arch static
keep align <d> <d> [<d> …]                  # one line: every residual v(dᵢ) − v(d₁) is 0
keep equal width|depth <t> <t> [<t> …]      # one extent: m(tᵢ) − m(t₁) is 0
keep offset <x> from <d> <mm>               # (v(x) − v(d)) − mm is 0
keep min clear <room> <mm>                  # clear span − mm ≥ 0
keep on axis <label> <wall|column>          # v(wall) − v(axis) is 0; a column at its centre
keep stacked <id> on levels <n> <n> [<n> …] # the footprint's four edges, storey against storey
keep fixed <d> at <mm>                      # v(d) − mm is 0
keep site setback front|side|rear <mm> …    # each side written: distance − mm ≥ 0
keep site coverage max <n>%                 # n/100 − covered ground / lot area ≥ 0
keep site far max <n>                       # n − floor area / lot area ≥ 0
```

Each form may end with a grade, `hard` (the default), `soft` or `advisory`. The three `site` forms
default to `advisory`: see [Site keeps](#site-keeps--your-own-setbacks-coverage-and-floor-area-ratio).

**Datums.** A `<d>` is a line: a rectangular room's `left`, `right`, `top`, `bottom`, `cx` or
`cy` (or a compass word where room datums take one), `axis <label>` from the plan's `axes`, or
a straight wall read as its centreline (`p`, or `p segment 1` for one segment of a longer wall).
A vertical line's value is an x, a horizontal one's a y (`+y` down). `align` and `offset` also
read a straight oblique wall, across it: its value is its distance from the origin on its normal,
`+` to the right of the line, and it compares only with walls parallel to it (the same direction
on the 0.001 mm lattice, reduced), so `keep offset b from a 1200` holds two parallel slanted walls
1200 mm apart between centrelines, as for any wall: the clear gap is smaller by half of each wall's
thickness. The sign can turn round when a level wall becomes slightly slanted: `+` is down for a
level wall, but points up for one from (0,0) to (3000,1), whose right is up. `fixed` and `on axis`
refuse an oblique wall: it has no x or y. A keep reads a datum as an
expression in the plan would, grid-snapped; the keep's own `<mm>` is never snapped. The
residual, the difference of what the keep compares, goes on the 0.001 mm lattice once
(`sign(v)·round(|v|·1000)`) and is compared exactly, at twice its value when a centre line is
one side. Targets are **authored ids** only: an auto id (`room_3`) renumbers when an
earlier element is named, and a keep is the statement that must survive edits.

**What each form measures.**
- `align` and `on axis`: the datums' positions; the reported residual is the largest, at that
  target (`+` = right of / below the first). A column has no line of its own, so `on axis` reads
  it at its centre across the axis, and two keeps hold it on a crossing; no other form reads one.
- `equal`: a rectangular room's width (x extent) or depth (y extent), or an opening's width.
- `offset`: `<x>` is a datum parallel to `<d>`, an opening read at its centre, or a piece of
  furniture read at its footprint's centre, on `<d>`'s normal axis.
- `min clear`: along each axis, the widest free interval of the room between the bodies
  (centreline ± t/2) of the straight wall segments that meet the room and span its whole other
  extent; the smaller of the two. Spanning is read on the joined outline: runs on one line (same
  centreline and thickness) count as one; parallel runs whose bodies touch or overlap, along and
  across (two thicknesses end to end, a lining on a wall), are one body, however many there are;
  and a run whose end lies inside a perpendicular wall's body reaches the far face of the body that
  wall belongs to, so a partition that stops at the shell's inner face, or anywhere inside it, spans
  the room between the walls it meets, and one that stops short of every body does not. Only
  straight horizontal and vertical walls carry a run: a run that ends in an oblique or curved wall
  is not carried. A wall's height is never read. A segment that meets the room and is not read is
  counted (`skipped_walls`), with why (`skipped`: `not_spanning`, `ends_in_curved_or_oblique`,
  `curved`, `oblique`); an arc meets the room when the box around its extreme points, ± half its
  thickness, does.
- `stacked`: the element's resolved `at` + `size` rectangle (a rectangular room, a stair, a lift,
  an escalator or a void) on each listed storey, edge by edge against the first. On a turning stair
  that is the bounding box of its pieces; `W_SHAFT_FOOTPRINT_MISMATCH` compares the pieces.
- `fixed`: the datum against the stated value.

### Site keeps — your own setbacks, coverage and floor area ratio

Three forms compare a number **you** write with the lot and the buildings on it (ADR 0038). They
read no jurisdiction, zone or code, and suggest no number: what the limits are, and whether a
plan may be built, is for whoever knows the site's rules.

```arch
plan "Lot" {
  site { street south boundary (0,0) (20000,0) (20000,30000) (0,30000) }
  wall exterior thickness 200 { (5000,8000) (15000,8000) (15000,20000) (5000,20000) close }
  keep site setback front 5m side 1.5m rear 3m
  keep site coverage max 40%
  keep site far max 1.2
}
```

They need `site { boundary … }` (without it: `E_KEEP_TARGET`) and stand at the plan's root, outside
every `level` (`E_KEEP_PLACEMENT`): each is measured once, over every storey.

- **The buildings** are, on each storey, the standing exterior walls that close into a ring, read
  at their **outer faces** as the drawing joins them, arcs as arcs, and a `status demolish` wall
  is not there. Only `exterior` walls make a building: a ring closed by a wall of another
  category (a `party` wall, a partition) is not closed here. Rooms alone are no building. A storey
  whose exterior walls do not close is left out and listed in `omitted`.
- **A ring of exterior wall standing inside a building** is read by what stands in it. With a
  room under a roof in it (the inner leaf of a cavity wall, a stair or lift shaft in exterior
  wall), it is the building's own floor and nothing is taken out. With only open-air rooms in it
  (a courtyard, a terrace, a `庭院`: [outdoor room names](analysis.md#outdoor-room-names)), it is a court: taken out, and listed in `courts_left_out[]` (`rooms`,
  `area_m2`, `level`). With no room in it, the keep is unknown (`ring-inside-building-unread`,
  listed in `unread_rings[]`) and the ring is left out of the figure, so what is measured is the
  least the buildings can be.
- **What is not counted.** Only walls are read: an eave or any roof overhang, a balcony, a porch
  or veranda without exterior walls round it, a canopy and a free-standing `column` add nothing to
  the cover, the floor area or the setback. Where your rules count them, write a number that
  already allows for them. An exterior wall that divides an enclosure leaves both parts counted,
  so an open court that shares a wall with the outside is read as covered ground and as floor;
  only a court in a ring standing free inside the building is taken out.
- **An exterior wall that ends on no exterior wall** (an open shell, a shell finished in walls of
  another category, or a garden wall written `exterior`) makes the keep unknown; a run of exterior
  walls that encloses nothing adds `exterior-walls-enclose-nothing`. `unknown` lists
  `open-exterior-wall` and `open_walls[]` names each such wall
  (`wall`, its `level`, the free end `at`). What the closed rings give is still measured, and can
  already break the keep, but a shell left open would add its ground once closed. Write a garden
  wall as a `fence`, or with another category, to keep it out of the reading.
- **A building partly outside the lot** sets `outside_lot: true` and the keep does not hold,
  whatever its numbers: a setback's residual then measures a building that is not on its lot.
- **`setback`** takes `front`, `side` and `rear`, each at most once and at least one, each a
  distance in mm from 0. A lot edge is `front` when it faces the street (its outward direction is
  within 45° of `site { street … }`, read with `north`), `rear` when it faces away, and `side`
  otherwise. `north` is read as written: a word or a whole number of quarter turns is exact, and
  any other bearing (`north 40`) is its real direction, not snapped to a quarter as a facing
  letter is; an edge within about 0.00006° of the 45° line is then on no side
  (`lot-edge-between-sides`). For each side written, the
  measure is the least distance from any storey's outer faces to any lot edge on that side, so an
  upper storey that projects counts. The distance is measured to the shapes themselves, an oblique
  edge square to it and an arc at its bulge, never to a bounding box.
- **`coverage max <n>%`** compares the ground the storeys cover together (a projecting storey is
  counted where it projects, once) with the lot's area. The percentage is a number, a name or a
  parenthesised expression, then `%`.
- **`far max <n>`** compares the sum of every storey's area inside its outer faces with the lot's
  area. Every `level` written counts, a basement included.

A ratio is put on a lattice of 0.000001 once and compared exactly; its row carries `measured`,
`limit` and `residual` (`limit − measured`, coverage as a fraction of 1) and says `unit: "ratio"`;
its `residual_mm` is 0, since the residual is no length.
A setback row carries `sides[]` (`side`, `required_mm`, `measured_mm`, `residual_mm`, and `edges`,
how many lot edges are on that side), and its `residual_mm` is the smallest. In every case `+` is
margin.

**Unknown is said.** A site keep that cannot be checked in full does not `hold` and lists why in
`unknown`: `no-street` (a setback with no `street`: the lot has no front or rear),
`lot-edge-between-sides` (an edge exactly 45° off, or within the tolerance under a bearing),
`no-lot-edge-on-side`, `storey-omitted`, `exterior-walls-enclose-nothing`,
`ring-inside-building-unread`,
`zero-lot-area` (the lot has no area on the 0.000001 mm grid used for coverage and floor area ratios),
`open-exterior-wall`, `no-building`, `too-much-work` (a storey of more than 500 exterior wall segments, or outlines past
the count this check reads). It is reported broken only when what was measured already breaks it:
a storey left out can only add cover and floor, and can only stand nearer. A row with `unknown`
and no figure (`measured`, or a side's `measured_mm`) measured nothing: its `residual_mm` of 0 is
no residual.

One more reason, `not-loaded`, is never given by `compile()`, `describe()`, the CLI or the MCP
server: it is what a build that carries no reader of the lot says of every site keep (the
playground's compiler, until it has loaded the reader with the first source that writes
`keep site`, or when that load fails). Such a row is `holds: false` with no figure, and a keep
written `hard` is reported by `W_KEEP_VIOLATED` as "was not checked". It never reads as held.

A setback on a later line stops before a statement that begins with one of its words: after
`keep site setback front 5m`, a next line `side = 2` or `rear(…)` is that assignment or that
component call. On the keep's own line `side (a + b)` is still the side's distance.

**Their grade.** The default is `advisory`: the result is in `describe`, `validate --json` and `impact`
and nowhere else. Written `soft` or `hard` it behaves as any keep of that grade; a `hard` one that
is broken, or could not be checked, is the same `W_KEEP_VIOLATED`.

**Grades.** A broken `hard` keep is `W_KEEP_VIOLATED`, a compile-channel warning: it fails
`validate --strict` (plain `validate` still exits 0), `validate --json`'s `next` names it with the
other compile warnings, and `finish`, `furnish`, `repair` and `fix` refuse a rewrite that
breaks one. By default, `fix` rolls back the pass even if it also heals another hard keep.
`fix --force` overrides this rollback. It still skips edits that would put a fitting
drawing off the sheet with `W_DRAWING_OVERFLOW`. A plan with errors has no reliable
fit measurement. Its corrections can reveal an overflow when it first compiles.

`archlang transform --scale` refuses a new hard failure with `keep-broken` (exit 2),
including a failing keep in a newly selected branch. A keep that already failed
can change its residual without blocking the write. With `transform - --scale 2 --json`
and no output file, the candidate is in `source`, and `wrote` is false.

A broken `soft` keep is named by `next` in its `intent` tier and never gates. An
`advisory` keep is only reported. No grade caps the taste score, and `lint()` never reads a keep.

**Where results appear.** `describe --json` appends `keeps[]` (one row per keep, every storey's
by level then the plan's: the statement, form, grade, targets, `holds`, `residual_mm`, and `at`,
`measured_mm`, `residuals`, `skipped_walls` and `skipped` where they apply; a site keep's `sides`,
`unit`, `measured`, `limit`, `residual`, `unknown`, `omitted`, `open_walls`, `courts_left_out`, `unread_rings` and `outside_lot`), and `validate --json` appends
`keeps` before `next`. Both keys are present only when the plan declares a keep.

`archlang impact` (`--set NAME=value` or `--against old.arch`) adds a `keeps` section after
`diagnostics` when both versions resolve and either declares a keep. It matches each keep by
storey, placed instance and formatted text. For repeats such as a `for` loop, equal evaluated
limits pair first, then the remaining occurrences pair in source order. Changing a number
written directly in the `keep` changes its text, so the old keep is `removed` and the new
one is `added`.

A newly failing keep goes under `broke`. One that still fails appears there when its
residual or limit changes or its grade changes to or from `hard`. A keep goes under `healed`
only if it failed before and holds now. One that holds on both sides goes under `held` when
its grade, a target it names, its residual or its limit changes. A limit change appears even
when the measurement moves by the same amount and the residual stays the same. A keep present
on one side only is `added` or `removed`. The rest count in `unchanged_count`.

Each row gives the residual on each side where it was measured, the targets whose position
or size changed on the keep's storey, its `occurrence` and its span. A `site coverage` or
`site far` keep marks its residual with `unit: "ratio"`. A site keep also carries `unknown`,
`omitted` and `outside_lot` for each side they apply to, and a setback lists each side's
residual under `sides`. A side that measured nothing has no residual and prints
`not measured` with the reason.

A grade change appears as `grade: { before, after }`. A still-failing keep that went from
`hard` to `soft` therefore appears under `broke` even when its residual stayed the same.
This accounts for the disappearing `W_KEEP_VIOLATED` once, outside `diagnostics`.
When the same keep text evaluates to a different requirement, its row adds
`limit_mm: { before, after }` and the summary prints both values. The units match the residual
(coverage as a fraction of 1). A setback with several sides gives each changed limit under
the corresponding entry in `sides`.

**Locks, without syntax.** `archlang impact new.arch --against old.arch --lock shell,entry,w1`
names elements that must not change between the two versions; it adds nothing to the language.
Each locked element that moved (an opening also when it slid along an unchanged wall), resized,
was re-hosted, re-thickened, changed its placement rule, door swing or another resolved field, vanished or
appeared is an `E_LOCKED_ELEMENT_CHANGED` under `lock.violations` (`--json`), with its span on
each side it exists on, and the command exits 2. A new `label` on a room, a furniture piece, an
`outdoor` surface or a `route` is not a change, and does not hide one: a locked room that gets a new
label and a new `floor`, `uses` or label position is reported. A plugin's element is compared by
every field, its label included. A lock names an
element by the `id=` its author wrote: an assigned id such as `window_2` shifts when a statement
is inserted ahead of it, so a lock on one, on a name neither version carries, or on an id found
only above the lowest storey is refused with `E_LOCK_UNNAMED` and also exits 2. A lock also
works with `--set`.

**The placement rule is locked too.** An element that stays where it is counts as changed when another rule places it (`at center` → `at 2000 from start`, `at (4000,0)` → `right-of a`), or when a name its placement reads is defined another way.
Two rules that agree today can part at the next edit: on a wall that grows, a door `at center` moves and
one `at 2000 from start` does not. Spaces and comments are no change. Nor are arithmetic on written numbers
(`1000+1000`), `50%` for `center`, `a.north` for `a.top`, the rooms of `between` in the other order, a
default written out (`align top`, `gap 0`), or a room or top-level `let` that was only renamed. A component's parameter, a `for`
variable or a `let` inside a body that was renamed is reported, and so is a rule written in some other
equivalent way. The violation quotes both clauses. Put the old clause back, or drop the id from
`--lock`.

Locks check only the lowest storey. If a checked id also occurs on a higher storey in either
version, `lock.lowest_only` lists it. For example, if both storeys have a room with `id=a`
and only the upper room changes, `lock.lowest_only` contains `a` and `lock.ok` can still be true.
The report omits `lock.lowest_only` when no checked id repeats above the lowest storey.

`describe --facts depends` adds `depends.keeps[]` (every keep on the top-level `depends`, a
storey's own on its `levels[]` entry): the targets, `constrains` (the `let`s and parameters that can move or remove it; for a component's own keep, the
plan's names and the `let`s of its body, never a parameter, which stands for what its argument reads: what the
targets' positions read through their dependencies, the keep's own value, the `if`/`for`/`while`
conditions around the keep and its targets, and the `let`s those read in turn), `locked: true`
when there are none (a `--set` then cannot move it through anything `--facts depends` records; a
position found by a search, such as `flush`, is not recorded), `constrains_omitted: "budget"` instead
when a dependency list it follows was [left out](analysis.md#dependencies--what-each-element-derives-from),
or when `constrains` itself did not fit (it is then empty), so `constrains` may be incomplete,
`constrains_unknown: true` instead when it follows an element listed under `depends.unknown` (a plugin's,
whose reads nothing declares, or for a site keep, which reads every exterior wall and the lot line), `equations` or `bounds`, and three
facts decided from the declarations alone: `implied` (an equality the statements before it
already make hold, such as `keep align a.right b.left` beside `room b right-of a`, with the
statements that imply it under `by`), `redundant` (every equality implied; a `min clear`
another on the same room outdoes), reported as `redundant_by_weaker` when what implies it
includes a keep of a weaker grade, and `conflicts` (an equality that cannot hold together with
what came before, with the gap in mm; a gap of one lattice unit, 0.001 mm, is claimed neither
way). The targets and the statements quoted are paid for from the storeys' one budget too: a keep they do
not fit says `omitted: "budget"`, its `targets` are empty and those three facts are not given. A relation is implied by a room or wall written with `id=` only, and only when it survives
grid snapping: an edge, never a centre, and every literal it reads a multiple of the plan's
`grid` on the 0.001 mm lattice. A wall written with `face` implies no centreline
equality from its endpoints. The keep itself still checks the resolved centreline.

**Plan JSON carries a storey's own keeps.** Each `align`, `equal`, `offset`, `min clear` and `fixed`
keep is a row of `keeps`: its `form`, its `targets` as written, `measure` for `equal`, `mm` (the
length, evaluated) and the `grade` when one is written. `compile --from-json` writes each back as a
`keep` and checks it again. A plan with no keep has no `keeps` key. Left out are the keeps that read
what the document does not hold: an axis (`on axis`, or `axis <label>` as a target), another storey
(`stacked`), the lot (`site`), and an instance the document flattens. `compile -f json` says how many
in a note on stderr, and `planToJson()` returns the count as `droppedKeeps`.

**What else Plan JSON leaves out.** The same report covers every clause the format has no field
for, and the four kinds it lists to be read and cannot write back (a stair, a lift, an escalator, a
`void`). `compile -f json` prints one `note:` on stderr per clause, exits as it would have, and adds
`dropped[]` to the `--json` envelope; `planToJson()` returns the same rows as `dropped`. A plan that
drops nothing has no note and no key. A row is `clause`, `count`, and where they apply `ids` (who
carries it), `text` (the clause in words) and `level` (the storey that holds it; with `--level`
only that storey's rows and the plan-wide ones are reported; keeps are plan-wide, so every
storey's keeps are reported on each `--level` export).

An `expect` prefix is omitted from Plan JSON v1. Its `dropped[]` row has
`clause: "extension"`, `annotation: "expect"` and `text: "expect"`. The `count` is the
number of prefixes on that storey's expanded elements, and `ids` names each of those elements once. For example, a prefix on room `a`
in a plan without `level` blocks produces this row.

```json
{"clause":"extension","annotation":"expect","text":"expect","count":1,"ids":["a"]}
```

A wall's `arc`, the `paper`, the ground (`outdoor[]`), the fences (`fences[]`) and a room's
`floor` are carried, and a document still says `version: 1`: the format only grows. A core older
than the one that added them reads such a document without a word, as the chord, with no sheet and
no ground, because it ignores keys it does not know.

Where two measured walls change thickness on one face, or the end of one
[stands against another wall](#a-wall-against-another-wall), every `face` wall of that plan, storey or
component body also has a `face`: its `side` and the two `points` as written. Centrelines cannot
say where such a step or end stops. An instance the document only flattens (a nested `place`, a component
from an `import`) has no `face`, and `dropped` lists it under `place`. On input `face` sets the wall
and `points` is not read. To move the wall or change its thickness, edit `face.points` or
`thickness`, then make `points` agree: `W_JSON_IGNORED_FIELD` names a row where they differ. To work
with centrelines alone, remove `face` from every wall. Removing it from one wall at a step loses the
step, and the same warning names that wall.

**Some numbers only report a position.** An opening with a `relation`, or with an `on` measured
`to jamb`, also has the `x` and `y` it came to. So has a fixture with `centered`, `anchor`,
`against_wall` or `against_edge`. On input the clause places the element and those two numbers are
not read, so that `grid` cannot move a position the plan derived. To move the element, edit the
clause, or remove the clause to place it at `x`, `y`. The same holds for the `rotate` of a piece
that a wall, an edge or `facing` turns (at a wall or an edge it is read only to tell which of `width`
and `height` runs along it), for the
`segment` beside a `segment_select`, and for the four box numbers of a room with a curved edge.
`W_JSON_IGNORED_FIELD` names each row whose numbers differ from what is drawn, in one warning for each
cause. It cannot tell an edited number from one left behind when a room or a width changed, so it can
appear after either, and it gives the way out of both: the field to edit, and the values to set. Output-only
values are never compared: a room's `area` and `floor_polygon`, and every row marked `instance`, which
its component draws again.

**Dimensions keep their warnings.** Where a `for` loop draws a chain and a dimension warning depends
on the rows being one statement, those rows share a number in `statement`. They are written back as
one `dim` in a loop. A `dim faces` or `dim clear` with an end that has no wall (`W_DIM_NO_WALL`) also
has a `measure`: its `kind` and the two points as written. On input `measure` sets the dimension,
and the row's `from` and `to` are not read.

**Stairs, shafts and floor voids are listed, to be read.** Each storey's document lists the
`stair`, `elevator` and `escalator` runs drawn on it under `verticals` (`kind`, `id`, `dir` as
that storey declares it) and its `void`s under `voids` (`id`), under the ids `describe --json`
gives them. A run with the same id in two storeys' documents is one shaft. A void's id says no
such thing: each storey numbers its unnamed voids from `void_1`, so two storeys' `void_1` are two
holes. Each row has a `footprint`: the
floor it takes, as rings of points in millimetres, each ring closed without repeating its first
point. A straight run, a lift and a rectangular void are one ring of four corners. A turning stair
is one ring per flight and landing, in climbing order, never the box around them, which holds floor
that is no stair. A `polygon` void is its ring as written. An element inside a `place`d component
is listed under its dotted id with its footprint already in plan coordinates. Both keys are
output-only and absent on a storey with nothing to list; `compile --from-json` ignores them, so
the four kinds stay in the report below.

| `clause` | What leaves |
|---|---|
| `keep` | a `keep` that reads an axis, another storey, the lot or a flattened instance; every other one is a row of `keeps` |
| `poche hatch` | `scale` or `angle` on a wall of the default `poche` material |
| `door landing` | a door's `on <stair>.landing`: the document lists the stair's landings (`verticals`) and has no field for which door stands on one, so the door comes back on the floor, at its own height |
| `opening host` | which wall a door, window or opening stands in. For a hosted opening written by neither `relation` nor `on`, the document writes the point and wall category, so another wall of that category at the same point can take the opening on import. If no wall matched the requested category, the document omits that restriction. The report includes an opening that had no host and gains one on import. It also covers a demolished host replaced by a wall of another category, or an exported category that names the demolished wall by id, which makes the compiler reject the opening. The outer ring derived by `walls from rooms` always has the id `exterior`. An opening in a carried instance (`components`/`instances`) is named by its plan id (`u.o`). A flattened instance's openings are covered by `place` |
| `dim radius` | under `dims auto overall`, `rooms` or `all`, that a `dim radius` measures an arc: the document writes it as two points and its text, so `dims auto` draws the same radius a second time. `ids` names the walls |
| `circle` | a circular room on a plan with no `grid`, or whose every vertex is on it: the document keeps its 48-sided polygon, which comes back as it is. Where the `grid` would move a vertex the room carries its `circle` (centre and radius) and is not reported, and a `dim diameter` of it names the room (`diameter`), so it comes back the same call-out |
| `label at` | a room's `label … at` position |
| `column order` | a `column` written before a `furniture`: the document lists them after, so the same shapes draw in another order |
| `opening order` | on a plan that `place`s a component at its root, a door, window or opening written before a root `walls from rooms` whose `open` clause derives an opening: the way back writes the statement first, so the derived opening comes back before it. `ids` names the openings. Everywhere else `walls_from_rooms.after_openings` says how many openings the statement comes after |
| `outdoor order` | an `outdoor` written before a `room`: the document lists the ground after the rooms |
| `fence order` | a `fence` written before a `furniture` or a `column`: the document lists the fences after them |
| `snap warnings` | `W_GRID_SNAPPED` warnings lost on import. The document normally stores sizes and positions after snapping. If `grid` snaps a default furniture dimension to zero against a wall or room edge, the document keeps the placement clause and omits the size. Recompiling repeats the warning, so the report excludes it. One warning may cover both dimensions or a default size. Snapping a room's position gives no warning |
| `unknown materials` | the compile's `W_UNKNOWN_MATERIAL` warnings: a wall `material` or a room `floor` the language does not know draws as none, and the document has none. A compile lists at most 500 diagnostics, and a warning past them is not counted here either |
| `auto id` | that an id was made by the resolver, not written, for an element of an instance exported flattened (see `place`): its row writes the id, so it comes back as a written id. Any other row names `id` in its `defaults` and comes back with no id |
| `opening on` | a door, window or opening `on <wall> at <pos>` whose position the document cannot say again: one read off an axis, one measured to a jamb on a wall with no written id, one below 0, or one on a wall whose name is over 80 characters. It is written as its point. Any other carries `on` and follows its wall |
| `place` | a `place`d instance the record cannot hold (a nested `place`, a component from an `import`), exported flattened, and one that drew nothing. One carried as `components`/`instances` is not reported |
| `place order` | where a carried `place` stood among the root statements, when the arrays cannot hold it: the way back prints it elsewhere, so the same shapes draw in another order. Also a component's `dim` written after a root `dim`, which `lint` reads. `ids` names the instances |
| `component arguments` | that two instances of one component were the same body with different arguments: the document carries a body each (`variants`), which a `lint` rule comparing statements reads as two |
| `stair`, `elevator`, `escalator`, `void` | the statement: the document lists the element and the floor it takes, output-only (`verticals`, `voids`), and cannot write it back |
| `roof`, `section` | the whole element |
| `zone` | a `zone` block (its contents are exported) |
| `level` | a storey's number and name: each storey is its own document |
| `axes`, `site boundary`, `schedule rooms`, `schedule openings`, `schedule outdoor`, `legend`, `notes` | the statement |
| `theme`, `style` | paint |
| `accTitle`, `accDescr` | the accessible title and description |
| `extension` | an element of a plugin's own kind (`planToJson(src, { plugins })`): one row per kind and storey, `text` its keyword, `ids` its elements; the document has no row for it. A plugin that replaces a built-in kind is treated as that kind: reported under its row when the kind is not projected, otherwise projected from the built-in's resolved shape, which only a replacement that keeps the built-in's `resolve` is sure to have |

**Where a keep may stand.** In the plan or a `level` block, inside `for`, `if` and `zone`, or in
a `component`. A keep in a component is checked once in each `place`d instance, against that
instance alone: its names are the component's own (`r.left`, not `west.r.left`), and so are its
directions and lengths, whichever way the instance is turned or mirrored. `min clear` counts every
wall of the storey that cuts the room. The warning and the `keeps` row name the `instance`; where an
instance is turned or mirrored the hint says which way the difference runs on the page. Each instance
counts toward the limit of 1,000. In a component called without `place` the keep is checked in the
plan that calls it. A component's keep cannot read an `axis` when placed, nor be `stacked` or `site`:
`E_KEEP_PLACEMENT`.
`stacked` compares storeys, so it sits at the root of a multi-storey plan; every other form sits
in the storey it measures. Refusals are compile errors: `E_KEEP_TARGET` (unknown, auto-id'd or
unplaced target, undeclared axis, missing level), `E_KEEP_MEASURE` (no such measure: a polygon or
circle room, mixed orientations, a curved or multi-segment wall, an opening's depth),
`E_KEEP_SELF` (a target compared with itself), `E_KEEP_VALUE` (a length outside the modelling
range, a `min clear` ≤ 0, a fractional level) and `E_KEEP_LIMIT` (more than 1,000 keeps, or more
than 64 targets in one). Two keeps that contradict each other are both legal: both are measured,
at least one reports, nothing moves.

**Parsing.** Only `keep` is reserved; its form and grade words mean what they mean only after it.
A grade word at the end of a form that is otherwise complete is the grade, never a target, so
`keep align a.left b.left soft` is soft; where the form still needs its value, the word is read as
the value, so `keep fixed a.left at hard` reads `hard` as a name. A value (`<mm>`, a level) is the
longest complete expression, so write `on levels -1 1` or `on levels 1 (-1)`: `on levels 1 -1` reads as one level,
`1 - 1`.

```arch
plan "Widen" {
  units mm
  let AW = 4500
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=p partition thickness 100 { (4000,0) (4000,5000) }
  room id=a at (0,0) size AW x 5000 label "Living"
  room id=b right-of a align top gap 0 size 4000x5000 label "Bed"
  keep align a.right b.left p
}
```

Widened to 4500, the living room's right edge and the bedroom placed `right-of` it move, and the
partition written at fixed coordinates does not: `W_KEEP_VIOLATED`, residual −500 mm at `p`.

## Levels — a multi-storey building (v1.21)

```
plan "Two-storey house" {
  units mm
  paper A3 landscape        # settings are SHARED: one building, one sheet, one scale
  dims auto all
  let W = 8000

  level 1 "Ground floor" {
    wall id=shell exterior thickness 200 { (0,0) (W,0) (W,7000) (0,7000) close }
    room id=hall at (0,0) size 2200x7000 label "Hall" uses hall
    stair id=stair at (100,1500) size 900x2600 dir up
  }

  level 2 "First floor" {
    wall id=shell exterior thickness 200 { (0,0) (W,0) (W,7000) (0,7000) close }
    room id=landing at (0,0) size 2200x4600 label "Landing" uses circulation
    stair id=stair at (100,1500) size 900x2600 dir down
    void id=well at (100,1500) size 900x2600   # the stairwell: this floor stops over the flight
  }
}
```

A `level` block is **one storey**, and a storey is **one complete drawing**: its own
walls, rooms, dimension chains, axes, schedule and title block. `examples/two-storey.arch`
is the worked version of the sketch above.

**A plan is either single-storey or entirely levels.** Anything that draws belongs to
exactly one storey, so a `room`/`wall`/`door`/`for`/`strip`/component call sitting *beside*
a `level` block has no floor to belong to — that is
[`E_LEVEL_MIX`](error-codes.md#e_level_mix), reported on the offending statement. What
stays outside (and applies to **every** level):

- every plan **setting** — `units`, `grid`, `paper`, `scale`, `height`, `datum level`, `north`, `site`,
  `dims`, `title`, `axes`, `schedule`, `legend`, `notes`, `accTitle`/`accDescr`,
  `theme`/`style`, `show route` and `sheet text`;
- **declarations** — `component` and `import`;
- the **plan-global scope** — `let` bindings and `set` defaults;
- a `keep stacked` or a `keep site …` (both are the plan's, measured after the last storey), and a
  plan-level `section` mark (drawn on the lowest storey).

So `let W = 8000` written once is the same `W` on every floor, and one `component` can be
called from each level.

**Numbering.** Level numbers are integers and must be unique
([`E_LEVEL_DUP`](error-codes.md#e_level_dup)). `0` and negatives are legal — `level -1
"Basement"` — and storeys are drawn in **ascending** order, so the lowest level is page 1.
The optional name (`level 1 "Ground floor"`) is stamped into the title block as a `LEVEL`
row and reported by `describe()`. A `level` inside a block, a component, or another level
is [`E_LEVEL_NEST`](error-codes.md#e_level_nest) — to repeat content on several storeys,
put it in a `component` and call it from each.

**Ids are unique WITHIN a level**, not across the building. The same id on two storeys is
legal and means **vertical identity** — the `stair` above is the same shaft on both floors,
and a riser, a duct or a column keeps its name as it goes up. Since v1.21 that identity is
**operative** for the three [vertical-circulation
elements](#vertical-circulation--stair-elevator-escalator-v121): a `stair`/`elevator`/
`escalator` with one id on two storeys is a shaft, so the upper floor is reachable through
it and needs no exterior door of its own — provided the room the shaft stands in on the
storey it comes from is itself reachable (a stair in a door-less store leads nowhere). (For
every other element the shared id is still just a name.)

**One building, one sheet.** `paper`/`scale` are resolved **once for the whole building**,
from the largest storey: auto-fit cannot hand the small top floor a finer scale than the
ground floor, and `W_SCALE_OVERFLOW` is raised once for the building rather than once per
page. Every page is therefore the same paper at the same scale — a drawing set.

**What comes out.** `compile()` returns `pages[]` — `{ level, name?, svg, scene }` per
storey, ascending — and `svg`/`scene`/`ast` keep meaning **page 1** (the lowest storey), so
a level-unaware consumer still gets a complete drawing. On the CLI:

```bash
archlang compile house.arch                          # writes house.L1.svg, house.L2.svg …
archlang compile house.arch -o house.svg --json      # …and reports outputs[] + pages[]
archlang compile house.arch --json                   # check only: WRITES NOTHING (no -o), reports written:false
archlang compile house.arch -o "storey-{level}.svg"  # {level} names each file: storey-1.svg, storey-2.svg … (a plan with no `level` blocks refuses it)
archlang compile house.arch --level 2 -o upper.svg   # just that storey, to the plain target
archlang compile house.arch --level 1 -o -           # `-o -` streams ONE drawing, so it needs --level
archlang describe house.arch --json                  # top-level facts = lowest storey, plus levels[]
archlang describe house.arch --level 2 --json        # read one storey (a display filter)
archlang preview house.arch --level 2 -o upper.png   # look at one storey
archlang preview house.arch --combine-levels         # look at every storey in one PNG
archlang compile house.arch --combine-levels -o house.svg  # the same picture as one SVG
```

`--combine-levels` puts the storeys' own drawings in one grid, lowest first, each under its title, at
one scale: a millimetre of the plan is the same length in every storey. Where the storeys lie over one
another, which is nearly always, each cell shows the same rectangle of the plan, so a stair stands at the
same place in all of them. It holds at most 24 storeys. It is a picture to look at, not a sheet: the
scale in a title block belongs to that storey's own sheet, and the joined file declares no paper size.
With `--json`, `combined` gives each storey's box in the picture, in plan millimetres. It is refused
beside `--level`, `--view`, `--review`, `--ascii`, a `{level}` file name and any format but SVG and PNG.

Every format works per level (`-f svg|dxf|txt|json|pdf|png` each write `<stem>.L<level>.<ext>`);
a multi-page PDF is deliberately not built — one file per storey is one drawing per sheet.
`batch` renders the lowest storey. `md` does the same unless a fence names a storey
with `level=`, as in `arch level=2`. Diagnostics aggregate across storeys and each
carries a `level`, so `lint`/`validate` gate on the whole building while still saying which
floor a warning is about; `archlang repair` walks into every level and tags its changes the same
way.

## Heights (the datum layer)

A floor plan is a horizontal cut through a building, so until v1.35 ArchLang had no third
dimension at all: a wall had a thickness and no height, a window a width and no sill. It has
one now, and it is deliberately a **datum rather than a feature**.

**Nothing here changes the drawing.** A plan that puts a height on every wall renders
byte-for-byte identically to the same plan without them. Heights are *facts* — for
`describe --json`, for Plan JSON, and for the views that will read them later.

```arch
plan "Heights" {
  units mm
  height 2700
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=parapet exterior thickness 100 height 1100 { (0,5000) (6000,5000) }
  room id=r1 at (0,0) size 6000x4000 label "Living" uses living
  door id=d on shell at 20% width 900 head 2100
  window id=w on shell at 60% width 1500 sill 600 head 2400
  opening id=o on shell at 85% width 1000
}
```

### The six defaults

| Thing | Default | Where it comes from |
|-------|---------|---------------------|
| storey floor-to-floor | `3000` | The common drawn residential figure. GB 50352-2019 §5.2 puts floor-to-floor at 2800 mm and clear height at not less than 2400; 3000 is what a plan is read at once a slab and a finish are allowed for. |
| door `head` | `2100` | A 2000 mm leaf on a 100 mm frame — the ordinary door. |
| window `sill` | `900` | GB 50352-2019 requires a residential external window sill to be **at least** 900 mm above the floor, so 900 is the floor of the convention. |
| window `head` | `2100` | Heads align with doors on an ordinary elevation. Equal to the door head on purpose. |
| cased-opening `head` | the host wall's own height | A leaf-less opening is drawn full height unless you say otherwise. This one is a **rule, not a constant**: in a 2200 mm parapet the default is 2200. |
| maximum | `100000` | A cap so a typo is refused rather than accepted. Anything taller is `E_HEIGHT_RANGE`. |

Read them from the compiler rather than copying them: `archlang manifest --json` publishes them
under `datum`. A reported height can be a default. For example, `site { ground -100 }` alone
makes `describe` report a storey height of 3000 mm.

### The three places `height` may be written

The chain is **wall → level → plan → 3000**, innermost wins.

- `height <expr>` as a **plan setting**, beside `units`/`grid`/`paper`/`scale`.
- `level <n> ["Name"] height <expr> { … }` — in the level's **header**, after the optional
  name. A standalone `height` inside the braces raises `E_PARSE`. Move it to the `level` line,
  as in `level 1 height 2700 { … }`.
- `wall … thickness <mm> [material …] height <expr> { … }` — before the wall body. Other clauses
  can follow it, as in `height 2700 status new`.

All three take a full **expression**, exactly as `thickness` does, so `let h = 3200` once and
`height h` everywhere. None of them is grid-snapped: `grid` snaps plan coordinates so rooms
line up with each other, and a height shares no axis with them.

### `sill` and `head` on an opening

After placement, these clauses can appear among the other opening clauses. On a window,
`head 2000 sill 800` and `sill 800 head 2000` mean the same thing.

- `window … [sill <expr>] [head <expr>]`
- `door … [head <expr>]`
- `opening … [head <expr>]`

Only a window takes a `sill`. A cased opening starts at the floor, and so does a door, unless it
stands [on a stair landing](#a-door-on-a-stair-landing), whose height the stair gives. On a window, `sill 0` *is* legal
and means a floor-length window — it is the one height that may be zero. Heights draw nothing, but
the sill matters to [`W_BALCONY_NO_DOOR`](error-codes.md#w_balcony_no_door),
[`W_FURNITURE_OVER_WINDOW`](error-codes.md#w_furniture_over_window),
[`W_BED_HEAD_AT_WINDOW`](error-codes.md#w_bed_head_at_window),
[`W_HOB_UNDER_WINDOW`](error-codes.md#w_hob_under_window) and the checks for an opening
[above a lining](error-codes.md#w_opening_above_lining) or [above a roof](error-codes.md#w_opening_above_roof).

### Elevation, and why it accumulates

`describe --json` reports a storey's `elevation`: its floor above the datum storey's floor,
which is the building's **lowest** floor unless a `datum level <n>` names another (next
section). Going up from the datum, add the height of each storey you leave. Going
down, subtract the height of each storey you enter. For equal heights, multiply the
common height by the number of storeys you travel from the datum floor to this floor.
Count upwards as positive and downwards as negative. Gaps in level numbers add no height.
For example, if the only storeys are levels 1 and 2, each 3000 mm high, their default
elevations are 0 and 3000 mm.
A single-storey plan, and the lowest storey of a plan
with no `datum`, is `0`.

### The datum storey and the ground level

By default the lowest storey's finished floor is ±0, so a basement `level -1` puts the ground
floor at the basement's height. `datum level <n>`, a plan setting written beside the `level`
blocks, names the storey that is ±0 instead; the storeys below it report a negative `elevation`.
A `terrain` or a `datum <mm>` on a plan with a storey below level 0, one at or above it, and no
`datum level` is measured from the basement's floor, and the compile warns
[`W_DATUM_LOWEST_STOREY`](error-codes.md#w_datum_lowest_storey).
A constant outdoor ground level goes in the `site` block as `ground <mm>`: a signed number in
millimetres relative to that floor, up positive, so `ground -450` is 450 mm below ±0.
On a plan with outside [`steps`](#entrance-steps), a basement and no `datum level`, it gets the same warning.

```arch
plan "Datum" {
  units mm
  datum level 0
  site { street south ground -450 }
  level -1 "Basement" height 2510 { room id=k at (0,0) size 6000x4000 label "Store" uses storage }
  level 0 "Ground" height 2660 { room id=g at (0,0) size 6000x4000 label "Living" uses living }
  level 1 "Upper" height 2660 { room id=u at (0,0) size 6000x4000 label "Bed" uses bedroom }
}
```

`describe --json` reports `elevation` `-2510`, `0` and `2660` on the three storeys, and
`ground` `-450` on each. Each form opens the `heights` block on its own, and only the forms you
write appear: a plan with neither describes exactly as it did. Neither draws anything or moves
`--view`, and in the core only `describe()` reads them, and `lint()` for one rule: the riser of an `outdoor` surface's
[`steps`](#entrance-steps). The levels written on `archlang3d`'s
sections, elevations and roof plans are measured from the `datum level` storey too. The 3D
preview, `archlang3d`'s per-storey `elevation_mm` included, stays measured from the lowest floor. `site { ground -450 }` needs no `street`; a `street` or a `hemisphere` brings that
block's own lint rule ([`W_ROOM_NOT_EQUATOR_FACING`](error-codes.md#w_room_not_equator_facing)),
and a `street` its derived facts.

- `datum level <n>` must name a declared storey
  ([`E_DATUM_LEVEL`](error-codes.md#e_datum_level)); a single-storey plan has no `level` blocks,
  and its one storey is already the datum. The last `datum` written wins, as for `height`, and
  a second one is [`W_SETTING_REPEATED`](error-codes.md#w_setting_repeated).
  It is plan-level only: inside a `level` it is a parse error.
- `ground` is within ±100 m of the datum ([`E_GROUND_RANGE`](error-codes.md#e_ground_range)).
  A `site` with only a `ground` has no orientation and no `site` key in `describe --json`.
- `archlang fmt` prints `datum level <n>` after the plan's `height`, and `ground` last in the
  `site` block. Plan JSON has no field for either: `compile -f json` lists them under `dropped`.

#### The absolute elevation of the datum

±0 stays the datum storey's finished floor, and every other height stays relative to it. To
say where ±0 is in a survey's terms, the `site` block takes `datum <mm> "<system>"`: the
absolute elevation of ±0 in millimetres, then the name of the vertical datum it is measured in
(free text, such as `"DHHN2016"` or an EPSG code). The name is required: an absolute elevation
without its system is the classic survey mistake.

```arch
plan "Garage" {
  units mm
  site { ground -130 datum 680960 "DHHN2016" }
  room id=g at (0,0) size 6000x3000 label "Garage" uses garage
}
```

`describe --json` reports `datum_absolute` `680960` and `datum_system` `"DHHN2016"` in every
storey's `heights`, right after `elevation`. It is a label: the compiler adds it to no other
number, so a storey's absolute floor level is `datum_absolute + elevation`, for you to add. It
draws nothing, `lint()` never reads it, and it opens the `heights` block on its own, like
`ground`.

- The value is one literal number (no expression, no name) within ±10 000 000 mm (10 km), with
  at most three decimals of a millimetre; the name is 1–64 code points. Anything else is
  [`E_SITE_DATUM`](error-codes.md#e_site_datum), and the clause then sets nothing.
- A second `datum` in one `site` is [`W_SETTING_REPEATED`](error-codes.md#w_setting_repeated); the
  later one wins.
- `archlang fmt` prints it after `ground`. Plan JSON has no field for it: `compile -f json` lists
  it under `dropped` as `site datum`.

#### The terrain

The `site` block takes the ground itself as a surveyor delivers it: a triangulated surface, one
`tri` per face, each corner `(x,y,z)` in whole millimetres, with `x` and `y` in the plan's own
coordinates and `z` relative to ±0 (up is positive).

±0 is the lowest storey's floor unless `datum level` names another. On a plan with a basement,
heights taken from the ground floor need `datum level 0`; without it, a plan with a `terrain` or a
`site { datum … }`, a storey below level 0 and one at or above it gets
[`W_DATUM_LOWEST_STOREY`](error-codes.md#w_datum_lowest_storey), on the `terrain` (or `datum`)
keyword. So does a `ground` on a plan with outside [`steps`](#entrance-steps). (When every storey is below level 0 there is no ground floor to name, and no warning.)

```arch
plan "Garage in the slope" {
  units mm
  site {
    ground -130
    terrain {
      tri (0, 0, 0) (6000, 0, 1200) (0, 6000, 400)
      tri (6000, 0, 1200) (6000, 6000, 1500) (0, 6000, 400)
    }
  }
  room id=g at (500,500) size 5000x5000 label "Garage" uses garage
}
```

The triangles are taken as written: never re-triangulated, snapped or rounded, so the
surveyor's break lines stay where they were measured. They draw nothing, `lint()` never reads
them, and they are checked once, exactly:

- A corner is three whole-millimetre number literals (no expression, unit or decimal), `x` and
  `y` within ±33 554 432 mm and `z` within ±100 000 mm; anything else is
  [`E_TERRAIN_POINT`](error-codes.md#e_terrain_point), and its `tri` is dropped.
- Three corners on one line are no face: [`E_TERRAIN_DEGENERATE`](error-codes.md#e_terrain_degenerate).
- One `(x,y)` with two different `z` is [`E_TERRAIN_VERTEX_CONFLICT`](error-codes.md#e_terrain_vertex_conflict):
  neighbouring faces repeat a shared corner's height.
- Two faces whose interiors overlap, or a corner of one inside another's edge (a T-junction), is
  [`E_TERRAIN_OVERLAP`](error-codes.md#e_terrain_overlap): faces share whole edges.

For a valid terrain, the order of the `tri` lines, and of the corners within one, changes
nothing. With defects, what is found does not depend on it either: each overlapping pair is
reported once, on the later `tri`, naming the other by its line and column; a height conflict
names the `tri` of the earlier point the same way. Which point a height conflict is reported on
can depend on the order. The check is
charged to the step budget by the triangles and the pairs it compares, so even a very large
survey stays bounded. A second `terrain` in one `site` is
[`W_SETTING_REPEATED`](error-codes.md#w_setting_repeated) and replaces the first whole.
`archlang fmt` prints it last in the `site` block, one `tri` per line. Plan JSON has no field for
it: `compile -f json` counts its triangles under `dropped` as `site terrain`.

A terrain opens the `heights` block of `describe --json`, and every wall's row in
`heights.walls[]` gains the ground under it, read on its centreline (the points as written, or
as derived), in mm relative to ±0:

- `ground_at`: the ground at each of the wall's points, in order. A closed wall's first point, written again at its start or end, is listed once, so index `i` is the `i`-th point listed, not the `i`-th written; a zero-length edge between two other points is still listed twice.
- `ground_max`: the highest ground along the whole wall, at a point or where the wall crosses
  a triangle's edge. A wall on a slope can be in the ground in the middle and at grade at both
  ends, so this is not the larger of `ground_at`.
- `embedment`: `max(0, ground_max − elevation)`, the most earth above the storey's floor along
  the wall. Each storey measures it from its own `elevation`; the depth at one point is
  `ground_at[i] − elevation`, for you to subtract.
- `ground_omitted`: why a row says less. `outside-terrain`: part of the wall lies off the
  triangles, and the row has no ground key (nothing is guessed). `arc`: the wall has a curved
  edge, so it has `ground_at` but no `ground_max` or `embedment`. `interior`: the wall stands
  inside the building, with rooms on both faces, and the row has no ground key: the terrain is
  the ground outside, and a partition has no earth against it. A wall marked
  [`retaining`](#wall) always keeps its figures.

A wall is `interior` when, on each of its faces, the line one wall thickness off that face lies,
along every edge, on rooms' floors or inside the body of a wall edge of the storey that is not
`status demolish`, is not that edge itself and does not run alongside it: a wall that meets or
crosses it (a room drawn to a wall's inner face stops there, so the line of a partition crosses
the wall it meets). The wall's own other edges count too, so a wall bent round a corner reads as
the same route drawn as two walls. A body alongside never counts: a lining in front of the shell,
a new wall on a demolished wall's line, or a wall drawn along the outline keeps its figures, since
beyond it is the building's edge, not a room. A room drawn to the shell's centreline covers the shell's
body too, so where only a room's floor covers the line inside a body alongside, the line one wall
thickness past that body decides: a lining on the shell keeps its figures, one on a partition is
`interior`, also where the partition is two walls that touch. It moves on like this at most three times.
Where an open cavity stands behind the wall a lining is on, the lining keeps its figures, as the two
leaves do. Two straight edges run alongside when they turn by
less than 5° and, over the longer of them, one's line moves less than the probed wall's thickness
(at least 1 mm) sideways from the other's, so a lining drawn on whole millimetres a hair off the
shell's line still runs alongside it, while a short nib square to a short wall still crosses it.
Two curved edges do when their centres lie less than half the probed wall's thickness apart, and
less than about a twelfth of the smaller radius (a curved lining on a curved shell); a straight
edge and a curved one never do. An edge on the building's outline, or one that runs out past
the rooms and walls, leaves its wall with its figures, and so does every wall of a storey with no
room. The test reads the walls' and rooms' shapes, never a bounding box, and is charged to the
step budget.

Every height is computed exactly from the triangles and the wall's coordinates, then rounded
to 0.001 mm (half to even), so the figures are the same on every platform and in any order of
the `tri` lines. They are facts, not a structural check: no rule decides from them whether a
wall retains earth (that is the author's [`retaining`](#wall) mark). When the plan has walls
but no point of any of them lies on the terrain, the compile warns
[`W_TERRAIN_MISSES_PLAN`](error-codes.md#w_terrain_misses_plan): a survey still in metres, or
with y pointing up the page. It is not reported when the plan already has a parse, import or resolve
error, as that error may have dropped or moved the walls it would judge; an error only `compile()` adds, such as a pen from its options, leaves it. Reading the
ground is charged to the step budget like the checks.

### When heights appear

`describe --json` can report a `heights` block even when every wall uses the default height.
A `slab`, `clear`, `datum level` or a site's `ground`, `datum` or `terrain` is enough.
These alone leave out the opening heights and the vertical height fields in Plan JSON.

Write a plan, storey or wall `height`, or an opening's `sill` or `head`, anywhere in the plan
(including an imported module) and `describe --json` reports both on every storey:

- a top-level `heights` block — `storey_height`, `elevation`, and `walls[]` with each wall's
  resolved height (walls have no summary array of their own, so the datum lives here);
- `head` on each entry of `doors[]` and `openings[]`, and `sill`/`head` on each of `windows[]`, with
  `sill_default: true` on a window that writes no `sill`. A door
  [on a stair landing](#a-door-on-a-stair-landing) has `sill` and `level` too.

Plan JSON gains `storey_height` at the top, `height` on each wall (a **vertical** height, not
a plan extent like a room's `height`), and `sill`/`head` on the openings. All of it round-trips
through `compile --from-json`.

A height the plan did not write is still in the document, for a reader, and is named as not
written: `defaults` beside it lists the field (`storey_height` on the document, `height` on a wall,
`head` on an opening). `compile --from-json` does not write a field named there, so a wall that wrote
no `height` comes back writing none. The document's `storey_height` is the one exception: it is
written where nothing else in the document writes a height, so the plan still states heights. To set such a value in the JSON, change it and remove its name
from `defaults`; a changed value that is still named there is reported by `W_JSON_IGNORED_FIELD`.

### Slab and clear height

Two more header clauses give a section its floor build-up and its ceilings. Like every height,
they draw nothing.

- `level <n> ["Name"] [height <expr>] [slab <expr>] [clear <expr>] { … }`, in that order.
  `slab` is the total depth of the floor construction **under** this storey's floor, finish
  included. `clear` is this storey's clear height, floor to ceiling.
- `height <expr> clear <expr>` on a single-storey plan's `height` line. In a plan of `level`
  blocks that line is only every storey's default, so a `clear` there is
  [`E_CLEAR_SCOPE`](error-codes.md#e_clear_scope).

```arch static
level 0 "Basement" height 2510 { … }
level 1 "Ground" height 2750 slab 320 { … }
level 2 "Upper" height 2750 slab 320 clear 2340 { … }
```

Once any storey writes a `slab` or a `clear`, each storey's `heights` block gains `slab` (when
it writes one) and either `clear_height` with `clear_height_source` or a
`clear_height_omitted` reason. The value is the storey's own `clear` (`authored`), as written;
else its `height` less the `slab` the storey above wrote (`derived`), the two taken to 0.001 mm,
the precision the language prints a number in. Nothing is guessed: the top storey without a
`clear` reports `top-storey`, a storey whose upper neighbour writes no `slab`, or whose `height` is
the 3000 default, reports `no-slab-above` or `default-storey-height`, and a `slab` above as deep as
the storey reports `slab-above-too-thick`. In the example the basement derives 2190 and the
ground floor 2430. A `clear` that disagrees with the derived value to 0.001 mm is
[`W_CLEAR_HEIGHT_MISMATCH`](error-codes.md#w_clear_height_mismatch), which quotes the three numbers
it compared, and the written value is reported. Where the storey writes its `height`,
[`W_STOREY_TOO_LOW`](error-codes.md#w_storey_too_low) reports a `slab` above as deep as that height or
deeper, and a `clear` of more than that height with no value derived to compare. A single-storey plan can write no `slab`, so it reports a clear height only when it
writes `clear`, and otherwise nothing.

Under another storey, the room and stair headroom facts use `clear_height` as their upper limit.
If it is missing because the upper storey writes no `slab`, the `height` written on this level or
inherited from the plan sets the limit. The default 3000 mm sets none. If the slab leaves no clear
height and there is no written `clear`, the room or stair measurement gives `slab-above-too-thick`.
The headroom overlay and WoFlV areas use the room measurement. On the top storey a written `clear`
still limits a carried roof and a stair. The stair warning judges the roof before applying the cap.

### The three refusals

Each **refuses rather than clamping** — the `E_ROOF_*` precedent. A refused clause still falls
back to its inherited default, so a consumer downstream of a failed compile never meets a
nonsense number.

| Code | When |
|------|------|
| `E_HEIGHT_RANGE` | A `height`, `slab`, `clear`, `sill` or `head` at zero or below, or above 100 m. A window `sill` of exactly 0 is legal and excluded. |
| `E_SILL_ABOVE_HEAD` | A window whose `sill` is at or above its `head` — there is no opening between them. |
| `E_OPENING_ABOVE_WALL` | An opening whose `head` exceeds its **host wall's** height. Measured against the wall, not the storey: 2400 is fine in a 3000 storey and wrong in a 2200 parapet. |

One thing the range check deliberately does **not** catch is a unit slip. `height 3` is three
millimetres, which is inside the range; the plausible intent is three metres, and a compiler
that guessed would be inventing a number nobody wrote. The range guards the ends; the units
are yours.

## Zones — wings and departments (v1.22)

```
plan "Museum" {
  units mm
  schedule rooms

  zone west "West wing" {
    room id=lobby at (0,0) size 4000x8000 label "Lobby" uses hall

    zone galleries "West galleries" {
      room id=gal_a at (4000,0) size 4000x4000 label "Gallery A"
      room id=gal_b at (4000,4000) size 4000x4000 label "Gallery B"
    }
  }

  zone east "East wing" {
    room id=office at (8000,0) size 4000x4000 label "Office" uses office
    room id=store  at (8000,4000) size 4000x4000 label "Store" uses storage
  }
}
```

A `zone` block groups statements into a **wing, a department, a phase** — whatever
organisational unit the brief talks about. It is the answer to "how big is the west wing?"
on a building too large to hold in your head.

Removing a `zone … { }` wrapper preserves the geometry, ids and auto-id numbering.
It can change the row order in `schedule rooms` and `schedule outdoor`. Each room's
`no` follows its position in the table, so it can change too. A schedule that loses
its grouping also loses its group headings and subtotals. The museum above loses
three subtotals. Without a grouped schedule or a `fill` (below), the drawing stays byte-identical.

Two rules apply to every zone.

- **Scope.** A `let` or `set` inside a zone stays visible after the closing brace.
- **Drawing.** A zone adds no outline, tint or label to the plan unless its header writes a
  `fill`. Its membership appears in `describe()` and in the room and outdoor schedules.

**Membership is declared, never inferred.** A room is in the west wing because you wrote it
inside `zone west`, not because the compiler noticed it sits on the west side. ArchLang
reports facts and never plays architect ([ADR 0005](adr/0005-no-invisible-architect.md)) — a
zone is you telling it something it could not know.

**Zones nest, and the path is the identity.** `gal_a` above is in `west.galleries`; its
*innermost* zone is the one it belongs to directly. Membership then **rolls up**: the
`west` zone reports `lobby`, `gal_a` and `gal_b`. So zone areas deliberately overlap when
zones nest — summing them is not the plan total, and `totals.floor_area_m2` remains the one
whole-plan figure.

**Where a zone is legal.** Anywhere a statement is: at plan level, inside a `level` block,
inside a `for`/`if`/`while` body, inside a `component`. A zone is scoped to the storey it is
written on, so the same zone id on two levels is two separate groups. (A `level` inside a
zone is still [`E_LEVEL_NEST`](error-codes.md#e_level_nest), and a `zone` sitting beside the
level blocks of a multi-storey plan is [`E_LEVEL_MIX`](error-codes.md#e_level_mix) like any
other drawable statement — it belongs to a floor.) Re-declaring the same path merges into
the zone already declared; the first declaration's label wins.

### Colouring a zone's ground surfaces

`fill "#rrggbb"` in the header, after the label, tints the `outdoor` surfaces written in the zone.
With `legend`, each zone that colours a surface gets a row of its own:

```arch
plan "Two units" {
  units mm
  legend
  schedule outdoor
  zone u8 "Unit 8" fill "#b9d9fa" {
    outdoor paving id=s12 at (0,0) size 2500x5000 label "S12"
    outdoor patio id=t8 at (0,5600) size 2500x2000 label "Patio 8"
  }
  zone u9 "Unit 9" fill "#ffd5a3" {
    outdoor paving id=s13 at (3100,0) size 2500x5000 label "S13"
    outdoor patio id=t9 at (3100,5600) size 2500x2000 label "Patio 9"
  }
}
```

- **The value** is one string: `#` and six hex digits, upper or lower case. Keep the quotes, because
  an unquoted `#` starts a comment. Anything else is an `E_PARSE`, and a second `fill` in one header is
  [`E_DUP_CLAUSE`](error-codes.md#e_dup_clause).
- **The id comes first.** In `zone fill "#b9d9fa"`, `fill` is the id and the colour is the label.
  The drawing still compiles with [`W_ZONE_FILL_LABEL`](error-codes.md#w_zone_fill_label).
  To colour the ground, choose a different unused id for each colour, for example
  `zone west fill "#b9d9fa"` if `west` is free. The editor offers `fill` after the id or label.
- **What it colours.** Every `outdoor` surface in the zone, named or not, whatever its kind. The
  material's pattern, the edge, the rails and the labels are drawn over it as before. Rooms, floors,
  areas and schedules do not change, and the colour says nothing about use or ownership.
- **Nested zones.** Only the innermost zone you wrote counts. If it has no `fill`, its surfaces keep
  their usual tint, even inside a filled zone. A `place`d instance is not a written zone, so its
  surfaces take the colour of the zone round the `place`. If a `place` has already used the name, a
  later `zone` block of that name adds to the instance, and its `fill` colours nothing
  ([`W_ZONE_FILL_INSTANCE`](error-codes.md#w_zone_fill_instance)). Put the `place` and any extra
  surfaces inside a filled zone with a fresh id.
- **Reopened zones.** The first `fill` written for a path colours the whole group, earlier blocks
  included. The same colour again is fine; a different one is
  [`E_ZONE_FILL_CONFLICT`](error-codes.md#e_zone_fill_conflict). Each storey has its own zones, so the
  same id can have another colour there.
- **Themes.** The colour is not a theme key, so it wins over `theme`, `style outdoor` and `--theme`,
  `mono` included. For a black-and-white copy, leave the fills out. Check that the pattern and the
  labels still read against it.
- **The legend row** pairs a plain swatch with the zone's label, or its path when it has none. The
  materials keep their own rows. A long name is cut to the column and ends in `...`. Two zones never
  share a row, even with the same colour.

SVG, PNG and PDF draw the colour. DXF lists the zone in the legend but leaves its colour out. The 3D
view and Plan JSON do not carry it.

**Reading the grouping back.** `describe()` gains a `zones[]` block — see
[Analysis](analysis.md#zones--the-declared-grouping) — and the CLI can read one wing at a
time:

```bash
archlang describe museum.arch --json                        # rooms + zones[]: every wing, its rooms, its area
archlang describe museum.arch --zone west --json            # just the west wing (nested zones roll up)
archlang describe museum.arch --zone west.galleries --json  # just the nested one, by its dotted path
archlang describe museum.arch --select zones --json         # the grouping alone
```

`--zone` is a **display filter** like `--room`/`--level`: `ok`, the diagnostics and the exit
code always come from the whole plan, so reading one wing can never make a broken building
look sound.

**With `schedule rooms`,** the drawn table groups its rows by zone — a heading row per
zone, a `SUBTOTAL` closing each group, and the usual `TOTAL` closing the table. The schedule
groups on the **innermost** zone, so every room appears exactly once. Each subtotal counts
the group's floor once. The total also counts floor shared by different groups once. Rooms outside every zone get a
trailing `(no zone)` group. A plan with no zones draws the flat table, byte for byte as
before. **`schedule outdoor`** groups its named ground surfaces by the same rule.

## Theming

A `theme { … }` directive overrides colours, line weight, and font. Resolution
order (later wins): built-in defaults → the `theme` directive →
`CompileOptions.theme` (programmatic).

```
theme {
  background: "#1e2127"
  wall:       "#e8e8e8"   # wall outline
  wallFill:   "#3a3f4b"   # poché base
  wallHatch:  "#5a6172"   # poché lines
  room:       "#272b33"
  roomLabel:  "#f0f0f0"
  dim:        "#6cb6ff"
  annotation: "#cfd3da"
  font:       "Georgia, serif"
  lineWeight: 1.3          # multiplier on all stroke widths
}
```

Friendly keys (`wall`, `room`, `furniture`, `wallFill`, `wallHatch`, `door`,
`window`, `background`) alias the canonical theme fields; you can also use the
canonical names (`wallStroke`, `roomFill`, …). Unknown keys warn and are
ignored. Colours are strings, `lineWeight` is a number, `font` is a CSS
`font-family`. SVG keeps a colour as you wrote it. A PDF draws hex digits, `rgb()`, `hsl()` and the
basic CSS names. It draws any other form, such as `oklch()`, in grey and reports
`W_PDF_COLOR_UNSUPPORTED`. Programmatic overrides use the canonical field names:

```ts
compile(src, { theme: { wallStroke: "#0000ff", lineWeight: 0.5 } });
```

See [`examples/themed.arch`](../examples/themed.arch).

### Per-element styles — `style`

A `style <kind> { … }` block recolours one element kind instead of the whole drawing:

```
style wall { stroke: "#1f2a24" }
style room { fill: "#f6f4ef" }
```

`<kind>` is any element kind except `opening` (a hole, with no ink), `walls` (walls derived by
`walls from rooms` take `style wall`) and `route` (drawn by its kind's convention). `style` is a plan-level statement; a `level` or `component`
body does not take it. The keys are friendly attributes, and each kind takes its own: `room` takes
`fill`, `label` and `area`; `wall` takes `stroke`, `fill` and `hatch`; `door` takes `leaf` and `opening`; `window`
takes `pane` and `opening`; every other kind takes a subset of `fill`, `stroke` and `label`. A
wall's `fill` and `hatch` are its poché base and hatch line: they recolour the walls' poché (and
its legend swatch) in the SVG and PNG, and leave every floor and ground pattern in the plan's `theme`
ink. The PDF does the same on a page with a hatched wall whose material, `scale` or `angle` is not the default. On any other
page it fills the walls with the plan's own `wallFill`, and only the legend swatch takes the two keys. Each attribute
names a theme colour, so a `style` block overrides the plan's `theme` for that kind only, and a
programmatic `CompileOptions.theme` still wins. A key the kind does not take warns
(`W_UNKNOWN_STYLE_KEY`) and is dropped; two blocks for the same kind merge, the later key winning.

See [`examples/materials.arch`](../examples/materials.arch).

### Named themes

`theme <name>` starts from a built-in palette, and a block after the name overrides single keys
of it (`theme blueprint { wall: "#ffffff" }`):

| Name | Look |
|---|---|
| `blueprint` | white linework on cyanotype blue |
| `mono` | pure black on white, for line prints |
| `dark` | a dark screen palette |
| `presentation` | warm paper and a serif face, for slides and client decks |
| `rendered` | a presentation board: warm paper, a clean sans face, and every fixture symbol filled with a soft tint of what it is made of |

Under `rendered` a symbol's body takes the tint of its family's material, and a second part (a
sofa's cushions, a sink's bowl, a hot tub's water, a car's glass, a bicycle's tyres) the tint of
a second material where the family has one. The materials are `wood`, `wood_dark`, `fabric`,
`cushion`, `linen`, `wool`, `ceramic`, `stone`, `metal`, `glass`, `appliance`, `screen`, `paint`,
`rubber`, `foliage`, `bark`, `soil` and `water`. The material is a fact about the family (`sofa`
is fabric whatever its label), so the same table can drive a 3D model; it is exported as
`FIXTURE_FAMILY_MATERIALS`. The tints are pale on purpose: the outlines still lead, at 3:1 or more
on every tint. A rug and the pieces drawn dashed overhead (an upper cabinet, a range hood, a
pergola) stay unfilled, so nothing beneath them is hidden. Planting takes the `foliage` tint, so
under `rendered` the `lawn` key colours the lawn surfaces but not a tree, shrub, hedge or plant.
Overriding the furniture fill (`theme rendered { furniture: "#eeeeee" }` or
`style furniture { fill: … }`) replaces the tints with that one colour, and drops the pale wash a `timber`, `carpeting` or `stone` floor takes under `rendered` ([Room](#room)). A theme draws only:
`describe()` and `lint()` are the same under every theme.

```arch static
plan "Flat" {
  theme rendered
  paper A3 landscape
  scale 1:50
  # … rooms, walls, furniture …
}
```

To draw a plan in one of these themes without editing it, pass the name on the command line:
`archlang compile plan.arch --theme rendered -o plan.svg`. `compile`, `watch`, `batch`, `md` and
`preview` take `--theme`, and the names are the ones in the table above. It is the same as
`compile(source, { theme })` in the library, so it wins over everything the source says about a key the
named theme sets: its `theme` statement, `theme from`, any `style` block, and a single `furniture`
colour, which `--theme rendered` replaces with the material tints. A key the named theme leaves
unset (the `lineWeight` or `font` of a source's own `theme`) keeps the source's value, so
`theme presentation` with `--theme rendered` draws rendered colours in the presentation serif. An unknown name exits 3 with the list. It is
refused with `-f json`, `-f txt` and `-f dxf`, which carry no theme colours, and `describe` and
`lint` do not take it.

## Analysis: `describe` & `lint`

ArchLang doesn't just draw a plan — it can **read it back as facts**. Two pure
functions (also surfaced as `archlang describe` / `archlang lint`) turn source into
machine-readable, image-free output:

- **`describe(source)`** → a semantic summary: every room with its `uses`, area,
  bounding box and `adjacent` rooms; what each door, window, and opening connects;
  the furniture; a modelled **access graph** (entrances, per-room reachability,
  door-hop depth from the entrance, and the clear-width bottleneck on the way in);
  and a **circulation** model — see [Circulation](#circulation) below.
- **`lint(source)`** → advisory `W_*` warnings about habitability (a room with no
  way in, a windowless bedroom, a too-small room, a door leaf sweeping onto a
  fixture, a wet room reached only through a bedroom, a walk that squeezes too
  narrow — `W_PATH_TOO_NARROW` — or wanders far from a straight line —
  `W_CIRCUITOUS_PATH`…). Pick a ruleset with `--profile`:

  ```
  archlang lint plan.arch --profile residential-basic        # the default's ≥700 mm doors, ≥4 m² rooms (WC 1.1, bath 2.0; store/hall none), every plan judged as a dwelling
  archlang lint plan.arch --profile accessibility-advisory   # stricter: ≥850 mm doors, ≥5 m² every room, swing clearance
  archlang lint plan.arch --profile uk-residential-advisory  # also cn-, us-: room areas and widths by use, read from each source as advice
  ```

  Profiles are **advisory soundness checks, never a building-code guarantee.** The
  programmatic form is `lint(src, { profile })`; the names come from
  `LINT_PROFILES` (see `src/lint.ts`), and any other name returns `E_UNKNOWN_PROFILE` with no rule run.

These are deliberately **facts and advice, not an auto-arranger** — ArchLang never
moves your geometry behind your back (see
[ADR 0005](adr/0005-no-invisible-architect.md)). The full output shapes, the access
graph, and the complete rule list are documented on the
**[Analysis: describe & lint](analysis.md)** page; every code is in the
[error catalog](error-codes.md).

### Circulation

`describe(source).circulation` models how a person actually **walks** the plan.
Distances are measured on a nav grid whose free cells are eroded by a body radius,
so a walk only passes where a person really fits (through doors and cased openings,
not through a pinch between furniture or columns). It is `null` when the plan has no modelled exterior
entrance — there is nothing to measure a walk from — otherwise a `CirculationModel`. A
storey with no exterior door that a `stair`/`elevator`/`escalator` reaches from a reachable
storey is walked from that run instead: its walks start at the landing at the head of the
flight a person arrived by, and `entranceId` is the run's id (see [Analysis](analysis.md)).
The top-level `circulation` repeats `levels[0]`'s, so a plan whose lowest storey is reached
only by a shaft (a basement) has a shaft-walked top-level model too.

```ts
interface CirculationModel {
  entranceId: string;   // the first entrance in source order
  cellSizeMm: number;   // nav-grid quantum every distance is rounded to (coarse)
  bodyRadiusMm: number; // obstacles were inflated by this
  rooms: {              // one entry per room reachable from any entrance
    roomId: string;
    walkDistanceMm: number;        // NEAREST entrance → room, over the eroded grid
    bottleneckClearWidthMm: number;// narrowest unavoidable clear width, widest way in from any entrance
    detourRatio: number;           // walkDistance ÷ straight-line from its own entrance (≥ ~1)
    entranceId?: string;           // that nearest entrance — only when the plan has several
  }[];
  routes: {             // key functional routes (kitchen→living, bedroom→bath)
    fromRoomId: string; toRoomId: string;
    walkDistanceMm: number; bottleneckClearWidthMm: number; detourRatio: number;
  }[];
  columns_omitted?: "budget" | "plan-budget"; // too many columns to read: a walk may cross one
  ways_around_omitted?: "budget"; // too many cells to look for a way around the passages demolished walls leave
}
```

Two advisory lint rules read this model (see [ADR 0008](adr/0008-circulation-as-facts.md)):

- **`W_PATH_TOO_NARROW`** — a walk pinches below `minPathClearWidthMm` (default
  **700 mm**; the `accessibility-advisory` profile raises it to **900 mm**).
- **`W_CIRCUITOUS_PATH`** — a room's `detourRatio` exceeds `maxDetourRatio`
  (**3.0×**), i.e. it's reached the long way round.

The same model backs an **opt-in render overlay** (see
[`overlays`](#compilation-result) below) — the entrance→room walks (each from the room's
nearest entrance), their pinch markers, and key routes drawn on top of the plan.

### Authoring order — the stages

A plan is checked, and best written, in six stages, lowest-frequency decisions first:
`brief → rooms → walls → openings → fixtures → drafting`. `validate --stage <name>` judges the plan
as far as that stage and no further; advance when `at_stage.clean`. The stage of each element kind
is fixed by the compiler:

| Stage | What it holds | Element kinds |
|---|---|---|
| `brief` | the frame: plan name and units, `site`, `level`s, `let`s, `keep`s on the brief's numbers, and the plan-level `axes`, `grid` and `north` | (plan-level, no element kind) |
| `rooms` | the room graph on a grid, with the footprints that hold their place above every partition | `room`, `stair`, `elevator`, `escalator`, `void`, `outdoor` |
| `walls` | the enclosure, derived (`walls from rooms`) or written | `wall`, `walls`, `column`, `roof`, `roof_window`, `fence` |
| `openings` | everything cut into a wall | `door`, `window`, `opening` |
| `fixtures` | fixtures and furniture | `furniture` |
| `drafting` | the sheet: dimensions, labels, schedule, legend, title; every finding counts and taste is reported | `dim`, `section`, `route` |

Inside a stage the order that reads best is: in `walls`, columns, then the exterior walls
(`category exterior`), then the interior ones, then fences (a `roof` is in this stage too); in
`openings`, doors, then windows, then plain openings; in `fixtures`, the catalogued fixtures of wet rooms and kitchens,
then loose furniture. Source order decides within a group. These sub-orders are guidance only: the
compiler checks the six stages and does not rank anything inside one.

Why this order:

- **Rooms first** ([ADR 0028](adr/0028-rooms-primary-derived-walls.md)). A room is declared with its
  place and size, and the walls can be derived from the rooms (`walls from rooms`), so rooms come
  before any wall. Writing walls first stays legal.
- **Exterior before interior.** The envelope fixes the building's extent; partitions subdivide what it
  encloses.
- **Openings after walls.** A door or window is cut into a wall that already exists, and the door
  graph (entrances, adjacency, reachability) cannot be judged earlier.
- **Fixtures before loose furniture.** Fixtures are tied to particular walls and to their room's use;
  loose furniture is then placed in the space they leave.
- **Drafting last.** Dimensions, labels and the sheet describe a plan that is otherwise settled.

This is the order the language checks in, and it matches common teaching practice for drawing a
plan; no standard prescribes it. It is a different thing from paint order, which is how the drawing
layers stack in the SVG; paint order is set by the renderer and is unchanged.

### Correcting a plan — `archlang repair`

Because lint reports rather than rearranges, ArchLang ships an **explicit,
opt-in** source-to-source corrector: `archlang repair plan.arch -o fixed.arch` emits new
`.arch` with furniture pushed out of walls, off doorway approaches and door swings,
overlaps separated, and stray fixtures relocated into their room and snapped to a
wall — plus a change log (see [ADR 0006](adr/0006-solver-as-explicit-transform.md)).
On plans with more than one storey, the log names the level beside the piece id for moves,
turns and unresolved problems, so two pieces called `f` on different floors are distinguishable.
It is deterministic and never guesses topology: it will **not** add a door or window
(that is a design choice), and a **circulation guard** declines any furniture move
that would newly pinch a walk below the lint threshold (reporting it in `unresolved`
instead). Use [`SKILL.md`](https://github.com/chanmeng666/archlang/blob/main/skills/archlang/SKILL.md) for the full repair-then-gate loop.

**It reads every furniture statement, and never goes quiet.** The scan walks *into*
`for` / `while` / `if` bodies and component definitions, so scripted pieces are no
longer invisible to it, and it rewrites a placement **in the form you wrote it**:

| How the piece is written | What repair rewrites |
|---|---|
| `at (x,y)` with literal coordinates | the `at` point |
| `in <room> anchor <a> [flush] [inset N]` | the `inset`, minimally — in the wall-face frame when the placement is `flush` |
| the same, when the move runs across the anchored axis | the whole placement becomes an absolute `at`, carrying the `rotate` the anchor had *derived* |
| a statement with **more than one** resolved instance on one storey (a `for` body, a component used twice) | nothing — reported |
| one that several storeys each draw once | the clause, when every one of those storeys needs the same edit; else nothing — reported with what each storey needs |
| expression coordinates / an expression `inset` | nothing — reported (rewriting would discard your arithmetic) |
| `against wall <id> …` | nothing — the wall is authoritative; reported |

Anything repair leaves as written is still *accounted for*: if a mover or orientation
pass flags it, the piece appears in `unresolved` with the fault **and** the reason it
was left alone (naming the `for`/component and the resolved piece ids for a scripted
statement) — so a scripted collision can never read as a clean run. Every entry, change
or note, carries the statement's `span`. A wall-anchored fixture is also an
*obstacle*: a movable piece placed after it is separated off it.

Inside a component placed with `place … at (x,y) [rotate …] [mirror …]`, the `at`, `inset` and
`rotate` it writes are the component's own coordinates, as you wrote them. The change log's
positions and turns are the drawn plan's, where `describe` reports the piece under the same full id
(`west.bed`), and the `reason` says so when the two differ.

**Where two walls are equally good, it chooses by one stated order** and says which key
decided in the change's `reason` ([ADR 0006](adr/0006-solver-as-explicit-transform.md), addendum).
A wall fixture floating equally far from two walls is snapped onto one: among the walls whose face
is nearest (the length of the move), a wall the piece's size lets it back onto, then the one whose
side of the room is free (no other piece there, still inside the piece's room), then the smallest
wall id (an unnamed wall's `<category>_<n>` id sorts by `n`), then the run of that wall written
first, then edge order (top, bottom, left, right); the order is total. A fixture in a corner with
its back to the room is turned onto one: only the walls its size lets it back onto count, and among
them the nearest face, then the smallest wall id, then the run written first, then edge order.
`lint` still attaches no fix in those cases: a choice is not a proof.

**Two pieces that overlap are parted by the shortest way**, and the later one in the file moves. Where
that way ends in a wall, off the floor, in the next room, on the floor either piece is used from or
on the 914 mm a way out of the building needs, repair takes the shortest other way that is clear of
everything, among the places it tries. A fixture that needs a wall and has one is first slid along that wall,
and taken off it only where none of the places tried along it is clear. A piece it moves out of an exterior doorway goes past those 914 mm in the
same way. Of two equally short ways at right angles it takes one with floor to stand on, then one that
leaves the piece against a wall, then the piece's own side before its back or front, and `reason` says
which. Longer ways that are equally short are told apart in the same order. Where that order cannot tell them
apart, as with two opposite ways, the piece is not moved and `unresolved` says so.

**A move never seals a room off at its own door, and never makes a walk that is too narrow already
narrower**, except that a piece drawn in a wall has to come out of it. Only the piece that would do it stays
behind, and `unresolved` names the room. A piece that only goes back and forth between equally bad places stays
where you drew it. Where a move is held back, repair tries it once more with the other pieces held. It does that
for eight pieces at most, and the notes of the others say so.

Repair never moves a piece
onto floor no room covers, nor through a wall, nor onto a stair; a move that would is left out and
reported (moving into the next room where no wall stands between them is allowed, unless the piece is
written `in` its room). A piece
standing side-on to a wall, or in a polygon room, is left alone, as `W_FIXTURE_BACK_TO_ROOM` leaves
it; a piece whose `size` runs the wrong way for its wall is reported with "swap W and H", and with the
`at`, `size` and `rotate` to write where one of the places tried along that wall is clear; and a
piece whose turn is stated by `facing` is reported, never given a `rotate`. A piece on a stair's
flight or landing (`W_FURNITURE_ON_STAIR`) is moved off it by the shortest move that clears the
whole stair without running into a wall, so the stair joins its storeys again; two equally short
moves, no such move, or a move a later fix undoes is reported instead. No piece is moved off a
`column`: one drawn into the part of it that stands clear of the walls is named in `unresolved` with
the column. Rooms a missing door cuts
off are `archlang suggest`'s.

**A seat repair moves is not left facing a wall.** When any of repair's moves (a push out of a
wall, the most common, but also a move back into its room, off another piece, out of a doorway or
off a stair) leaves a sofa, loveseat or armchair with its drawn front on a wall face, the
`W_SEAT_FACING_WALL` fault, the seat is also turned half a turn, its footprint unchanged, so its
back is on that wall: a `rotated` change with the reason "turned so its back is on wall …".
A seat it moves but cannot turn that way is reported in `unresolved` with the fault and why: an
L-sofa (its fronts are inside its box, and half a turn moves its open quadrant), a piece repair
left standing in a wall, a `rotate` written as an expression, a turn stated by `facing`, or a
seat between two walls (half a turn would put its front on the other). A seat repair does not
move is never turned: a sofa already facing a wall is `lint`'s report, not repair's.

### Completing the drawing — `archlang finish`

A sound plan is not yet a complete drawing. Rooms may hold no furniture, and `paper`, `scale`,
`dims auto`, `title`, `schedule rooms` and `legend` are all optional. `archlang finish plan.arch`
adds what the plan lacks, as a second **explicit, opt-in** source-to-source transform.
`compile` never does this on its own. It runs two stages, and `--only furnish` or
`--only sheet` runs one:

1. **`furnish`** puts furniture in each rectangular room that holds none, by the room's use
   ([ADR 0025](adr/0025-furnish-as-explicit-transform.md)), storey by storey on a plan with `level`
   blocks, each storey's statements inside its own block. A kitchen can use
   `against <room>.<edge> offset <mm>` when its wall has no writable id, including under
   `walls from rooms`. See [Furniture & Fixtures](furniture.md) for the pieces and limits.
2. **`sheet`** adds the sheet statements ([ADR 0024](adr/0024-finish-as-explicit-transform.md)).
   It runs second, so the sheet is fitted to the furnished plan.

The sheet stage fills only what is missing and deletes nothing:

| Statement | Added when | What is written |
|---|---|---|
| `paper` + `scale` | the plan has neither | the finest of 1:50, 1:100, 1:200, 1:500 that fits a sheet from A4 to A1, on the smallest such sheet, landscape first; A0 only when A4 to A1 hold nothing |
| `paper` | the plan has only a `scale` | the smallest sheet that holds the drawing at that scale |
| `scale` | the plan has only a `paper` | the finest standard scale at which the drawing fits that paper |
| `dims auto` | the plan has no `dims auto` and no `dim` line | `all`, or `overall` when the short facade is under 60 mm on paper |
| `schedule rooms` | the plan has no `schedule rooms` and has rooms | `schedule rooms` |
| `legend` | the plan has no `legend` and has a material, a wall status or a window kind to list | `legend` |
| `title` | the plan has no `title` and has a name | `title { project "<the plan's name>" }`, with no date and no author; a name wider than the title block's row (`W_TITLE_OVERFLOW`) is cut at a word, with `…` after it |

`finish` adds plain `schedule rooms` because room stamps already show net area and the sheet
states the basis whenever a deduction changes a printed figure or a stamp carries an `*` (an outline
figure, where no net area is available); the note also explains the `*`. With `drawingOnly` the
sheet furniture is left out, so the stamps keep their figures and `*` and the basis note is not drawn.

An authored `dim`, `axes`, `north` or title block is never rewritten. The fit is the compiler's
own rule (the one behind `describe().sheet.fits`), measured on the largest storey of a
multi-storey plan. Comments and formatting survive, because the statements are inserted into
the source rather than the plan being re-printed. When `scale` starts a line, `finish` inserts
the missing `paper` above the consecutive comment lines immediately before `scale`. A blank line
or a comment after code ends that block.

In `--json`, each added sheet statement has a zero-width `changes[].span` at its insertion
point in the original source, measured in UTF-16 code units. The `text` gives the statement
without surrounding indentation or line breaks. A title goes before the closing brace's
leading spaces or tabs. In an empty one-line body it shares the settings' insertion point
right after the opening brace.

An authored sheet is kept. If the drawing would not fit it with every statement added,
`finish` leaves out the tables first, then `dims auto`, then the title, and names each one in
`unresolved`. `--reissue` lets it replace `paper` and `scale` instead (and nothing else).

Run it after lint is clean. `finish` rejects changes that add compile errors. It
compares diagnostic counts by code across the plan and on each storey. It checks
the default rules and `accessibility-advisory`. The comparison excludes drafting
warnings and the residential-advisory profiles. For example, `finish` can add
`dims auto all` and leave `unresolved` empty even if no chain reaches a courtyard
window. Running `lint` then reports `W_OPENING_NOT_DIMENSIONED`.

An increase in a checked count normally rules out a change. The furnishing stage
handles three warnings separately.

- `W_ROOM_MISSING_DEFINING` is checked by use on the finished set of pieces. If a
  dining table cannot fit in a kitchen-diner, `finish` can keep the kitchen and
  omit the dining furniture. The room's `unresolved` note names the omitted use
  and missing piece, sometimes without a code. Running `lint` can then report
  the warning. In a room that already holds furniture, `finish` adds nothing and names the
  pieces its own table requires. It then names the ones only `lint` warns of, such as a bathtub or shower,
  with this code ([how the two lists differ](furniture.md#furnishing-empty-rooms--archlang-finish)).
- `W_HOB_NO_LANDING` can occur if `finish` finds no layout with a worktop on
  each side of the hob. `finish` keeps the kitchen and names the code in the room's
  `unresolved` note.
- `W_BED_HEAD_AT_WINDOW` can be new when `finish` keeps a bed with its head
  against a window. This is allowed only if the `unresolved` note for the same
  room on the same storey names that code.

`finish` lists rejected sheet statements in `unresolved` with the `codes` they would
have raised. It writes the rest. If `dims auto all` fails the check, `finish` tries
`dims auto overall` before omitting automatic dimensions. On a plan
with `schedule openings sizes`, placing the tags at the scales `finish` tries counts toward the
step budget. If that crosses it, no sheet is chosen: one `paper` note in
`unresolved` with `E_STEP_LIMIT` says what was not added (it points at the `paper`, else the `scale`, you wrote), and the rest are still written. Nothing is
changed only when no statement passes on its own. Running it twice changes nothing the second
time. Like `archlang fix` it
rewrites the file in place, prints the diff on stderr, and takes `--dry-run`, `--backup` and
`-o`. From the library: `finish(source, { reissue?, only?, world? })` returns
`{ source, changes, unresolved, changed }`. A `furnish` change carries the `room` it was written
for, and every room left empty, one the furnish table has no row for included, is an `unresolved`
note with that `room` (and the blocking `codes`, when a diagnostic blocked it). The first kind also
carries `scope: "outside-table"`: it asks nothing of the author unless the room should hold
furniture, and `scope`, never `reason`, is what tells it from a note to act on. On a storey where the
stair check passes its work limit (`stair-budget` in `archlang lint --json`), the floor its stairs need is not
known, so the furnish stage leaves every room it would fill empty and says so. A room that holds
some furniture but lacks a piece its use requires is an `unresolved` note with that `room` too,
naming the missing pieces; it is never topped up. On a plan with `level` blocks a furnish change or
room note also carries the `level`, because the same id on two levels is two rooms.

### Comparing two plans — `diffPlans`

Where `describe(source)` turns **one** plan into facts, `diffPlans(sourceA, sourceB, opts?)`
turns **two** into the *delta* between them. It reads each side's `describe()` summary plus the
walls and opening hosts of that same resolve (which `describe()` does not report), and does a
little geometry of its own: a vertex-by-vertex translation test to tell a move from a resize,
and wall centreline lengths. It is equally pure, deterministic, and never throws: if either
side fails to resolve it returns `{ ok: false, … }` with the collected error diagnostics.

```ts
import { diffPlans, type PlanDiff } from "@chanmeng666/archlang";
const d = diffPlans(before, after);
if (d.ok) for (const s of d.summary) console.log(s);
```

The returned `PlanDiff` reports:

- **`rooms`** — each room `added` / `removed` (with its area) / `resized` (area before and
  after, and the signed mm delta of each bbox edge, `top`/`bottom`/`left`/`right`, after −
  before, in plan coordinates) / `relabeled` / `moved` / `reshaped`. A `reshaped` room has the
  same area inside the same bounding box and another outline (an L turned inside its box), read off
  its floor ring's own vertices; the same ring written from another vertex, in the other direction,
  with a point on a straight edge or with a vertex written twice is no change, in `impact` and under
  a lock too, curved edges included (there exactly; here a curved edge is the same within 10 mm at
  each end), and such a room that also moved is `moved`. A `moved` room has the same shape at
  another position and carries only its `offset` (`dx`, `dy` in mm, +y down the page), no
  area fields. A room that stands where it stood by another rule (`at (4000,0)` → `right-of a`) is
  `changed`, with `placementBefore` and `placementAfter`; a `relabeled` room carries those two as well.
  The offset is the translation that carries the room's floor vertices onto the
  new ones within 10 mm each, also when the ring is written from another vertex or in the
  other direction (a circle: its centre); it is never read off the bbox.
- **`openings`** — doors, windows, and openings `added` / `removed` / `resized` (before/after
  clear width in mm, and what they sit `between`), or `rehosted` when the width held but the
  wall or the spaces it joins changed. A different placement rule on the same wall between
  the same spaces gives `changed`, even if the centre stays put. A move that changes only the rule's numbers
  has no row: [`impact`](analysis.md) lists it as `moved`, and a lock reports it. Such a `changed` row carries
  `placementChanged: true`. A window whose `reveal` or `frame` changed is `changed` too, with `revealBefore` and
  `revealAfter` (`reveal outside 100 frame 70`, or `none`), and a door whose `leaf` or `clear opening` changed, with
  `sizesBefore` and `sizesAfter` (`leaf 826 clear opening 765`, or `none`). A `resized` row whose rule also changed carries it too.
  `hostBefore`/`hostAfter` name the wall as a
  person would (`wall "p"`, `the partition between "a" and "b"`,
  `the exterior wall derived from the rooms`, `no wall`), `relationBefore`/`relationAfter`
  quote a relational placement as written (when only the position changed, the whole clause, up to 80 characters), and `betweenBefore` gives the spaces before. They pair by
  a written `id=`, and with none by the place they stand, as in
  [`impact`](analysis.md#following-an-automatic-id-across-drafts): put a door in ahead of two others and it is the one row. A row with
  `by_number: true` compares two that only the order written pairs,
  and the summary says so once. Two rows can carry one `kind` and `id`: a `removed` one gives the old number, which another opening
  can have now, so tell rows apart by `change` as well. An `id=` taken off a door makes it another door. An `open between` with no `id=` has its rooms' ids in its own, so when one is renamed it pairs with
  the one joining the same two rooms, else with the one in the same place and of the same width.

  To read `"exterior"` in a door or opening row, use the [access graph](analysis.md#the-access-graph)
  from `describe()` on the same side as the list. For `betweenBefore` and a removed row's `between`,
  use the **before** plan. For every other `between`, use the **after** plan. Find the connector
  by its id on that side (`doorId` or either id in `leaves`). Only the first end can mean outside,
  and only when the edge has `exterior: true`, `onto` or `closedGround`. Otherwise `"exterior"`
  names a room. For a window it always names a room.
- **`walls`** — every wall, authored or derived by `walls from rooms`, `added` / `removed` /
  `moved` (with its `offset`) / `resized` (centreline length before and after) /
  `rethickened` (thickness before and after; a moved or resized wall carries these too when
  its thickness also changed). An authored wall carries its `id`; a derived one has no id an
  author can type, so it is named by its rooms (`name`, `derived: true`). Walls pair by
  that name first. A derived wall no name pairs, because its rooms were renamed, pairs with the one on
  the same centreline, so it has no row if it did not move; one renamed and moved is `removed` and
  `added`. An authored wall with no `id=` is numbered in source order, so one written ahead of it shifts
  its number. When walls were only added or only taken away, those that stand where they stood pair by
  their line; when others moved in the same edit, they pair by number. When the same numbers are
  written in another order (two declarations exchanged), the walls that stand where one stood pair by
  their line and the others keep their numbers, so neither exchanged wall is `moved` and a third that
  moved still is. That holds only when each exchanged wall stands exactly where the other stood: if one
  of the two also moved, no wall stands in its old place, and both pair by number (each reads `moved`
  by the distance between the two). On a storey with several courtyards each derived ring is named apart
  (`the courtyard wall derived from the rooms (courtyard 2)`), counted over the whole storey, whatever
  instance a ring is in. The rings are numbered in the order derived, so when a courtyard appears or
  goes, a ring that stands where one alone stood is that ring: it has no row, and a door in it keeps
  its wall. That is read inside one instance, and only where its rings have other numbers on the two
  sides: an instance placed where another stood has rings that moved. When two rooms swap names and both
  border the same third room, the names pair, so those walls are reported. A wall placed by
  relation (derived, or `wall … between`/`around`) that moved or resized while its rooms did
  lists those rooms in `follows`; a derived exterior ring follows every room that changed.
- **`furniture`** — fixtures `added` / `removed`, by category.
- **`roofs`** — roofs on **every storey** (each entry carries its `level`), `added` / `removed` /
  `resized` (another outline: plan area before and after, and the signed mm delta of its outermost
  line on each side) / `moved` (with its `offset`) / `changed` (the same outline under other
  planes). Whichever of these differ come as before/after pairs: `fallsBeforeDeg`/`fallsAfterDeg`
  (the directions the planes fall in, clockwise from up the page), `pitch…Deg`, `eaves…Mm` (the stated
  eaves height, or the top of a flat roof that writes one) and `ridge…Mm` (the highest point), both above that storey's finished floor. When a
  gable's sides are [unlike](#roof--the-eaves-projection-line-v129) in either plan, `sidesBefore`/`sidesAfter` stand in for the
  pitch and eaves pairs, with each side's `fallDeg`, `pitchDeg` and `eavesMm`. `dormersBefore`/`dormersAfter` list the wall
  dormers, all of them, when any differs, each with `fallDeg`, `pitchDeg`, `eavesMm`, `widthMm` and `atMm`, its distance
  from the outer face of the wall's end at the lesser coordinate (from where that end was before, on both sides, when it alone moved). A dormer that kept its place does not differ, though its
  `atMm` may: it moved with the building, or stood still on the plan while its wall grew longer, shorter or thicker. A roof or roof
  window marked `status demolish` counts as gone, as a demolished wall does, so marking one is a
  `removed`, unless a new roof stands in its place: when the two outlines share at least half of the
  area they cover together, the new roof is compared with the old one. `existing` and `new` are not told apart. A roof's ceiling lining is not compared, nor is any structure under it.
- **`roofWindows`** — roof windows on every storey, `added` / `removed` / `resized` (`width…Mm`,
  `length…Mm`) / `rehosted` (`roofBefore` → `roof`) / `moved` (`offset` of the centre in plan).
  `roofBefore` can equal `roof` when a different roof takes the old host's number, for example
  when one roof splits into two and the window ends up on the first.
- **`roofsOmitted`** — present (`"budget"`) only when the roof comparison ran out of its step
  budget: the two lists are then empty because nothing was compared.
- **`circulation`** — per-room walk-distance and bottleneck (pinch) deltas, from the
  [circulation](#circulation) model.
- **`totals`** — floor area and room count before and after.
- **`summary`** — human-readable one-line sentences describing each change above: rooms,
  then openings. A room that another rule puts in the same place gives `… placement rule changed: …`.
  A new placement rule on the same wall between the same spaces gives
  `… placement rule changed: …`. A change of wall or joined spaces gives
  `… re-hosted: …` or `… joins … → …`. These lines follow any width change.
  Next come furniture, then walls (`Moved the partition between "a" and "b" 500 mm
  right, following Bed`), then roofs and roof windows (`Roof roof_1 on level 2: resized (98.4 m² →
  85.0 m²; top edge +1340 mm)`), then the trailing `Walk to …` block.

**Matching** is by **id**, with two label rules for rooms. An `id` here is the element's
**resolved id** — the explicit `id=` if you wrote one, otherwise the deterministic auto id
(e.g. `room_1`), which is positional and shifts when a room is inserted, deleted or reordered
ahead of it. Rooms pair in this order: an `id=` you wrote on **both** sides pairs first,
whatever the labels say; then a room whose non-empty `label` names exactly one room on
**each** side is paired **by that label** — whether its id is auto or written on one side
only, since neither says which room it was before; then every other room or fixture is
paired by its resolved id (openings as said above); and a room still unmatched is rescued only when its label is
unique among the unmatched rooms on both sides. A room paired across two different ids is
reported under its **after** id (an id change alone is not a change). Circulation deltas follow the same room
pairing, and so does the test of which spaces an opening joins. Walls pair by resolved id too:
an authored wall by its `id=`, a derived wall by its rooms, and a wall with no `id=`, where its place does not tell, by its
positional auto id (e.g. `partition_3`), which shifts when a wall is inserted ahead of it. On a multi-storey plan `diffPlans` compares the **lowest storey only**, exactly as
`describe()`'s top-level `rooms[]` does, except for `roofs` and `roofWindows`: they cover every
storey, level *n* against level *n* (a plan without `level` blocks against the other's lowest).

**Roofs pair by geometry**, since a `roof` takes no `id=`. Within a storey, in this order: the same outline and planes; the same outline within 10 mm; outlines that
share at least half of the area they cover together, so a roof whose edge moved by a metre is
still that roof; and the same outline and planes elsewhere on the storey. An automatic id is never
read, so a roof inserted ahead of the others is the only one reported (`idBefore` gives a paired roof's
old id when it changed). Except for exact copies, a roof pairs only when it is the one candidate of its one
candidate: otherwise it is reported as `removed` and `added`, not guessed at. A roof cut into two halves is
one `removed` and two `added`. Roof windows pair by an `id=` written on both sides, then the same way by centre, size, host and footprint.

**Noise thresholds** keep sub-perceptual jitter out of the diff: a room counts as *resized* only
past **0.05 m²** of area drift or **10 mm** on any bbox edge (the drift is between the areas
`describe()` reports, rounded to 0.01 m², so a true drift between 0.04 and 0.06 m² can fall on
either side); a circulation change is reported only
past **250 mm** of walk distance or **50 mm** of pinch width; a roof's outline, eaves or ridge only past
**10 mm**, and its pitch or fall direction only past **0.05°**. Differences below these are ignored.
A room that is measured on one side and blocked by furniture (`circulation.blocked`) or
unmeasured (`circulation.unmeasured`) on the other — or unmeasured for a different reason — has
no `circulation` entry, since it has no walk to compare, and is reported as a trailing
`Walk to …` sentence in `summary` instead, e.g.
`Walk to bed: 8000 mm (pinch 740 mm) → blocked (widest way in 0 mm)` or
`Walk to bed: 8000 mm (pinch 740 mm) → unmeasured (no_door_route)`, with the reason code exactly
as the API spells it. The same sentence reports a room blocked on both sides whose widest way in
moved past the 50 mm pinch threshold (`… blocked (widest way in 0 mm) → blocked (widest way in
200 mm)`), and every matched room when one side has no circulation model at all (an entrance
added or removed): `Walk to bed: 8000 mm (pinch 740 mm) → no circulation model`.

The **`summary` sentences are stable, rendered strings** — their exact wording is a frozen part of
the API (downstream UIs display them verbatim), so treat them as presentation, not as a parse
target; read the structured `rooms` / `openings` / `furniture` / `circulation` fields when you need
to branch on a change.

## Compilation result

`compile(source, opts?)` returns:

```ts
{
  svg: string;
  errors: CompileError[];          // derived from diagnostics (severity "error")
  warnings: CompileWarning[];      // derived from diagnostics (severity "warning")
  diagnostics: Diagnostic[];       // every problem, with spans in UTF-16 units
  ast?: PlanNode;
  scene?: Scene;                   // backend-neutral drawing (for DXF/PDF/PNG)
}
```

- `errors` are **fatal**; when present, `svg` is `""`. Each carries `message`
  and (when known) `line`/`col`.
- `warnings` are advisory (e.g. *door does not lie on any wall*, *rooms overlap*)
  and do not block rendering.
- `errors` and `warnings` are projections of `diagnostics`. For an imported module, the optional
  `file` names the module and `line` and `col` count from its start. Without `file`, positions
  refer to the entry source. A report with no known position omits both numbers.
- `scene` is the backend-neutral {@link Scene} IR — the geometry computed once and
  shared by every backend.

### Output formats

The default `compile()` path is zero-dependency and emits **SVG**. Other backends
are pure serializers of the same `scene`:

| Format | API | CLI | Dependency |
|--------|-----|-----|------------|
| SVG | `compile().svg` | `archlang compile p.arch` | none (default) |
| DXF | `toDxf(scene, { roomAreas: true })` | `archlang compile p.arch -f dxf` | none (zero-dep) |
| TXT | `renderAscii(scene)` | `archlang compile p.arch -f txt` | none (zero-dep ASCII plan) |
| JSON | `planToJson(source)` | `archlang compile p.arch -f json` | none (the Plan JSON `--from-json` reads; the plan's model, not a drawing of the scene) |
| PDF | `toPdf(scene)` | `archlang compile p.arch -f pdf` | optional `pdfkit` (vector, text selectable) |
| PNG | `renderPng(scene)` | `archlang compile p.arch -f png` | optional `@resvg/resvg-js` (deterministic raster) |

The optional dependencies are lazily `import()`ed, so the core never requires
them and a default install emits SVG, DXF and TXT with nothing extra. The PNG backend
rasterizes the SVG with a bundled font (no system fonts), so output is
byte-identical across machines.

**Non-Latin text in PDF and PNG.** Both backends draw text with embedded fonts, never
the host's. The bundled Roboto covers Latin (including Polish, Czech, Turkish and the
rest of Latin Extended), Greek and Cyrillic. **Chinese, Japanese and Korean** labels
use the optional `@chanmeng666/archlang-font-cjk` package, a renamed subset of Noto
Sans CJK covering GB 2312, Big5, JIS X 0208, KS X 1001 and every Hangul syllable. npm
installs it by default alongside `pdfkit` and `@resvg/resvg-js`, and it is loaded only
when a label needs it. Kanji and Traditional characters use the Simplified Chinese glyph
forms of that face. A missing glyph appears as an empty box. The CLI reports
`W_CJK_FONT_MISSING` if installing the optional package would supply the glyph
(including symbols such as →), or `W_GLYPH_UNSUPPORTED` if neither font covers it
(for example, 𠮷).
SVG output is unaffected either way: it uses the viewer's own fonts.

**PNG size.** A plan with no `paper` is drawn at one pixel per millimetre unless `--width` or
`--scale` says otherwise. Drawing it takes about 8 bytes of memory a pixel. A PNG may hold
1,000,000,000 pixels. The renderer scales the viewport before rounding to whole pixels.
If either side rounds to zero, increase `--width` or `--scale`. If the result exceeds the
pixel limit, reduce the width or scale. Both cases give exit 3 before the pixel buffer is allocated.
A large one under that limit can still run out of memory: a square plan 23 m across with no `paper`
is about 950,000,000 pixels, some 8 GB. Set `--width` for a plan that size. The size is never changed
for you.

**Room outlines in DXF.** CLI and Playground plan exports put one closed `LWPOLYLINE` per
room on the non-plotting layer `A-AREA`. Measure this layer alone for centreline areas. The
drawing keeps its separate `A-FLOR` lines. Curves use DXF bulges. Join the group 1000 strings
in each entity's `ARCHLANG` XDATA in order and parse the JSON pair `[id, label]`. An unnamed
room has an empty label. The 16 KiB limit includes the application and string records.
Long values are shortened at a character boundary, keeping the id first. The CLI and
Playground report how many ids and labels were shortened. Pass `onDiagnostic` to
`toDxf` to receive the same warning (`W_DXF_XDATA_TRUNCATED`). Use `describe` for full values.
Library callers can opt in on the original scene from `compile` or
`toScene`. The one-argument call keeps the original drawing, and copied or deserialized scenes
lack the room geometry. A measurement that exceeds the work limit omits the area layer.

**DXF units and layers.** The DXF is ASCII, headed AutoCAD 2000 (`AC1015`), and declares
its unit: `$INSUNITS` 4 (millimetres) and `$MEASUREMENT` 1 (metric), so a CAD program
inserts the plan at true size. `$EXTMIN` and `$EXTMAX` state the drawing's extents and the
opening view holds them. An overlay (`headroom`, `woflv`) is not counted. The WoFlV table still
moves the room-area note, which normally stands at the foot of the page, and the extents follow the note. Entities sit on NCS-style layers by discipline:
architectural `A-` (`A-DOOR`, `A-GLAZ`, `A-FLOR`, `A-ANNO-DIMS`, …), landscape `L-` and
civil `C-` for the ground, and `V-` for an axonometric view. Walls go on two layers: a
wall of category `exterior` on `A-WALL-EXTR`, every other wall on `A-WALL-INTR`, so you
can freeze the partitions and keep the envelope (a remodel's `status demolish` and
`status new` walls go on `A-WALL-DEMO` and `A-WALL-NEWW`; with `toDxf`'s `loadBearingLayer`, a wall
annotated `load_bearing` goes on `A-WALL-LOAD`). That is the rule the rest of ArchLang
uses for an outside wall (an `exterior` host's door opens to the outside, a roof follows
the closed `exterior` ring), so name the envelope `exterior`. Where walls join, the
thicker wall owns the junction. Between two walls of equal thickness and the same
hatch (the same material, `scale` and `angle`), the `exterior` wall owns it. Between
equal-thickness walls with different hatches (a different material, or the same material
at another `scale` or `angle`), the wall stated first owns it, because that is whose hatch
the drawing shows there. Each layer holds its walls' share of the joined outline and poché the drawing
shows. No line is moved or added, but a face line is cut in two where it passes from one
layer's wall to the other's.

Each layer carries a lineweight (group code `370`), the width on paper of the pen its lines are
drawn with in the SVG and PDF: walls 0.50 mm, doors 0.25 mm, an axonometric view's walls
(`V-3D-WALL`) 0.30 mm, the finest layers (planting, site surfaces, balconies, railings) 0.13 mm,
and the rest 0.18 mm. Every entity takes its lineweight and colour from its layer (`ByLayer`), so
a plot by lineweight needs no colour-to-pen table, and the file turns `LWDISPLAY` on so the
weights also show on screen. The values are the pens at a theme `lineWeight` of 1.

**DXF sheet marks.** The north arrow is on the layer `A-ANNO-NRTH` and the title block on `A-ANNO-TTLB`,
each where the SVG and PDF draw it, so either can be frozen alone. Each layer is declared only when its
mark is drawn: `north hidden` and `title hidden` leave it out, as do an axonometric view and a plan that
draws nothing. The extents hold the marks. They are plain lines and text, so no dimension, block or
`A-AREA` loop changes. **The scale bar is not written.** A DXF holds the plan at true size, so a length
is measured in the file, and the scale is chosen when the file is plotted. A bar in the model would add
lines that belong to no part of the building and could be measured as if they did. Draw one on the
paper-space sheet, where the plot scale is known.

**DXF text.** A name or a dimension text is read back as you wrote it, even where a CAD program
has a code for it (`%%d`, `^J`, `\P`, `{}`, `<>`): the file escapes the code. Two things have no
safe escape: a character past the Basic Multilingual Plane (an emoji) is written `?`, and the old
double-byte code `\M+` followed by five hexadecimal digits may be decoded. ezdxf also drops a `^`
that ends a one-line text.

**DXF blocks and dimensions.** Each door, window, cased opening and catalogued fixture is a `BLOCK` with one
`INSERT`, on its AIA layer, and the entities inside keep theirs. Elements that draw the same shape
share one definition, named by what they are: `DOOR-HINGED-900`, `WINDOW-FIXED-1500`,
`FURN-SOFA-2000X900`, with `-2` for a second shape under a name (the same door hinged the other way, a
sill on the other face). A door or a window stands in the frame of its wall and a turned fixture about
the middle of its footprint, so one door on four walls is one block with four `INSERT`s. On a wall at
another angle or a curved one the block is drawn as the plan has it. A `dim` or `dims auto` figure
with nonzero length is a rotated `DIMENSION` that measures along its own line.
Its anonymous `*D` block holds the drawn figure. Its `R`, `φ` or `text` is an override,
as is a fractional millimetre value. Otherwise the reader measures the length.
A zero-length dimension uses plain `LINE` and `TEXT` entities. A cased `opening` is an `INSERT` of
`OPENING-<width>` at the middle of its passage, so a CAD program counts and finds it. Its block is empty: the walls end at
its jambs and no line crosses the doorway. An uncatalogued `furniture` word stays plain entities. Apart from the room loops on `A-AREA`, exploding
the file gives the same entities as a flat export, and the check is [ezdxf](https://ezdxf.mozman.at/), an independent reader, run in CI. The file is a
complete AutoCAD 2000 one: every object has a handle and an owner, and the file holds the tables, the
two reserved blocks and the OBJECTS section the format requires. A hatch that is not solid names its
standard pattern (`ANSI31`, `AR-B816`, …) and carries that pattern's definition lines, so a reader
that does not know the name draws it too. Its scale makes the pattern repeat where the SVG's does
(from the same hatch module), and it carries its own lineweight, the pen the SVG draws the pattern
with. The pattern is the standard one of its name, so it can differ from the SVG's drawing: the
`concrete` speckle is `ANSI37`'s cross-hatch, and a ground scatter is the CAD pattern's own marks.

The **TXT** backend draws the plan as an ASCII/Unicode grid — no image, no binary, no
dependency. It exists so a text-only agent (or a terminal) can *see* the layout at a
glance. Tune it with `--cols <n>` and `--charset unicode|ascii`. A nonspacing mark on a letter
takes no extra cell. A spacing vowel in Devanagari or Thai still takes a cell.
A joined emoji such as 👩‍💻 takes two cells in terminals that draw it as one.
TXT removes direction controls from the name before measuring it. If the printed name
contains right-to-left text such as Hebrew or Arabic, including Arabic-Indic digits, TXT puts
U+2068 FIRST STRONG ISOLATE before the name and U+2069 POP DIRECTIONAL ISOLATE after it.
These invisible characters occupy no grid cells. They keep neighbouring names on their own
sides of the wall in a left-to-right web `<pre>`. Latin and CJK names alone add no isolates.
Very old terminals may show the isolates as squares.

For a quick **viewable** raster, `archlang preview p.arch -o p.png` renders PNG at a
sensible on-screen width (~1600 px) instead of the high-resolution native size — and
where the optional renderer is absent it reports the catalogued `E_PNG_DEPENDENCY`
(with a `fix`), or fetches it with `--install`. Render many files at once with
`archlang batch …`, and embed plans in Markdown with `archlang md doc.md` (renders each
fenced `arch` block to an image link; `--keep-source` keeps each block's source after its
image, folded; `--in-place` updates the file itself, each block kept folded under its image, and a
rerun changes only the images whose plan changed).

To draw a particular storey, write `level=` after `arch` on the opening fence. The number
names a declared `level`, so `level=-1` can select a basement. This fence draws the study
on level 2 in both `archlang md` and the live example below. Omit `level=` to draw the hall.

```arch level=2
plan "Two floors" {
  level 1 { room at (0,0) size 3000x3000 label "Entry hall" }
  level 2 { room at (0,0) size 5000x4000 label "Loft study" }
}
```

If that level is missing, `md` reports the block and exits with status 3. A single-storey
plan without `level` blocks has no numbered storey, so even `level=1` fails. Remove the
flag to draw it. The live example also reports the missing storey.

`archlang manifest --json` prints the CLI commands, flags, formats, lint profiles and
error codes as structured data.

To read that surface rather than parse it: `archlang help` lists every command,
`archlang <cmd> --help` prints one command's flags and worked examples, and
`archlang --version` prints the version. Help and the
[CLI reference](https://archlang.uk/cli) are both rendered from the
manifest, so none of the three can disagree.

### Convert Plan JSON to another format (experimental)

Plan JSON is the way out for a format ArchLang does not write. There is no plugin interface and
the core takes on no dependency: a converter is a short script of your own that reads the document
and writes the file. `tools/plan-to-geojson/` in the repository is one complete example, a recipe
outside the npm package, with its worked example beside it.

```sh
archlang compile plan.arch -f json -o plan.json
node tools/plan-to-geojson/plan_to_geojson.mjs plan.json plan.geojson
```

What a converter has to know, in the order it comes up:

- **What is not in the document.** `compile -f json` prints a `note:` per clause it left out and
  `--json` lists them in `dropped`, and a converter inherits that list. A plan with `level` blocks
  writes one document per storey.
- **The shape.** `schemas/plan.schema.json` describes it (`version: 1`). It is additive, so ignore a
  key you do not know. Coordinates are millimetres, origin top-left, `y` down. Keys marked
  output-only (`area`, `floor_polygon`, `verticals`, `voids`, `edges`, …) are there to be read.
- **A curved edge.** A wall point with an `arc` member says the edge arriving at it is an arc:
  `radius`, `dir` (`cw` or `ccw` as the sheet reads, default `ccw`) and `major`, the same words as
  the `.arch` clause. `x`/`y` stay its end, so ignoring `arc` leaves the chord. The script shows how to
  find the centre and flatten it.
- **Derived walls.** Under `walls from rooms` the document holds the statement, `walls_from_rooms`,
  and not the walls. `describe --json`'s `derived_walls` lists them by name, with the two rooms of
  each partition, but gives no coordinates: work those out from the rooms, as
  [below](#find-the-walls-openings-and-corners).

The example writes **GeoJSON** ([RFC 7946](https://www.rfc-editor.org/rfc/rfc7946)) because it is a
real format with a short specification and wide support in GIS and web-map tools, and it is itself
JSON, so the script is about the mapping and not a file format. Rooms, furniture and columns become
polygons, walls lines, openings points. Its two awkward rules are ones any target can bring: the
plan's `y` runs down, and GeoJSON has no curve, so an arc is flattened to one chord per 7.5°.

Its limits are stated rather than hidden. Coordinates are local metres, because a plan has no place
on Earth, and RFC 7946 §4 allows that only by agreement between the parties: a tool that assumes
longitude and latitude will read them as degrees. A wall is its centreline, not its band, because
the joined wall outline is not in the document. An opening is its centre.

#### Find the walls, openings and corners

A 3D or CAD script also needs each wall's line, the wall an opening is in, and how walls meet. In
JavaScript, `resolvePlan()` and `doorLeaves()` give them ready made
([ADR 0031](adr/0031-core-exports-for-downstream-consumers.md)). Otherwise work them out from two
files. The rules below are for straight walls.

```sh
archlang compile plan.arch -f json -o plan.json
archlang describe plan.arch --facts depends --json > facts.json
```

With `level` blocks there is one `plan.L<n>.json` per storey, and `facts.json` has each storey in
`levels[]` (the keys at its top are the lowest storey's).

| To find | Read |
|---|---|
| Metres, Z up | X = `x` / 1000, Y = -`y` / 1000, Z = (`heights.elevation` + height above that floor) / 1000 |
| Heights | `heights` in `facts.json`, with every wall's height in `heights.walls[]`. A `height`, `sill` or `head` anywhere in the plan adds this block and opening heights. A storey's `slab` or `clear`, `datum level` or a site's `ground`, `datum` or `terrain` can also add the block alone. Some values can be defaults |
| The wall an opening is in | `hostWallId` of the opening's `id` in [`depends.elements[]`](analysis.md#dependencies--what-each-element-derives-from): an `id` in `walls[]` or a derived wall's name. `openings[].wall` is only a category. On a very large plan a row can lack it and say `omitted: "budget"` |
| The hole | half of `width` each way from `x`, `y`, along that wall |
| A hinged door's leaf (no `door_kind`) | walk along the wall: `hinge: "left"` is the side of the hole you reach first, `right` the second. `swing: "in"` opens to your right as the page shows it, `out` to your left |
| Other doors' leaves | `door_kind: "double"`: two leaves, each half of `width`, one hung on each side. Any other `door_kind` has no swinging leaf |
| A wall coming down | `status: "demolish"`: leave it out of the finished building |

Seen from above, a clockwise outline is still clockwise in metres: only the sign of the area formula
changes. A `floor_polygon` can run either way, so check each one before you make a face from it.

**Which way a wall runs.** A wall in `walls[]` runs through its `points`. It then goes back
to the first only if `closed` is true and it has at least three points.
A derived `exterior` wall runs with its rooms on the right, as the page shows it.
A partition runs from its end with the smaller `y`, then the smaller `x`.

**Derived walls** (`walls_from_rooms`). Do this once for the plan, without the rooms whose id has a
dot (`west.bed`: a placed component's) and without those in `except`. With `status: "demolish"` on
the statement, all of its walls are coming down and `derived_walls` is absent.

1. Cut each room's `floor_polygon` edges wherever another of these rooms has a corner on them. A
   piece one room has is `exterior`; a piece two rooms share is their partition. The thickness is
   the statement's, or the pair's own in `between[]`.
2. Drop the pieces round a hole that a `void` fills (`voids` in `facts.json`): it has no wall.
3. Drop the stretches in `derived_walls[].dropped`: the wall named in `by` stands there instead.
4. Join the pieces that touch in one line and have the same name. Names are in `derived_walls[]`,
   in the rows with `from: "rooms"`: match a partition by the two rooms in `between`, in either
   order. When a name also comes with `#2` or `~2`, the wall of an opening is the one its `x`, `y`
   lies on.

**In a placed component**, the statement and its rooms are in `components[]`, one entry of
`instances[]` per placing. Do step 1 there and turn each piece the way it runs. Then move it, in
this order: `mirror` (`x`: x → -x, `y`: y → -y), `rotate` (90: (x, y) → (-y, x), and again for 180
and 270), `at`. An absent key means none. Steps 2 to 4 come after the move: `walls[]`, `voids`,
`dropped` and `openings` are in plan coordinates already, and an opening's `mirror: true` is already
in its `hinge` and `swing`. Names there start with the instance, once: `west.living|bed`. A
component that derives walls inside another placed component is refused
([`E_JSON_DERIVED_IN_INSTANCE`](error-codes.md#e_json_derived_in_instance)).

**`open between`** is in `walls_from_rooms.open[]`, not in `openings`. Take the edge the two rooms
share and cut each end back by half the thickness of the thickest wall that meets it there at a right
angle, one coming down included: that is the hole. With a `width`, the hole is that wide, in the
middle of it. `openings[]` in `facts.json` has its width, under an id like `living|kitchen:open`.

**How walls meet** has no field. At each wall end or corner, count the directions in which wall
leaves the point: one is a free end, two a corner (in one line, an end-to-end joint), three with two
in one line a T, four a crossing. A wall that stops on or inside another's face counts as reaching
its centreline. An edge that is open all the way is not a wall here.

**Ids to keep.** Store only ids the plan writes with `id=`. An automatic one is a count: add a door
and `door_2` can become `door_3`. `compile -f json` names `id` in the `defaults` of such a row. A
derived wall's name is as steady as its rooms' ids, and its `#2` or `~2` can change.

### Diagnostics

The compiler never throws on bad source: it recovers from syntax errors and
reports **all** problems in a single pass. Each is a `Diagnostic`:

```ts
interface Span { start: number; end: number; }          // UTF-16 code units into source
type Severity = "error" | "warning";
interface Diagnostic {
  severity: Severity;
  message: string;
  span?: Span;       // source location, when known
  code?: string;     // stable machine code, e.g. "E_ROOM_SIZE"
  hints?: string[];  // optional "did you mean …?" suggestions
}
```

A `Span` counts UTF-16 code units, as JavaScript indexes a string, so
`source.slice(span.start, span.end)` is the text it covers. It is not a UTF-8 byte range: `客` is one
unit and three bytes, `🏠` two units and four bytes. Outside JavaScript, count the same units. In
Python, read the file with its line ends as they are, and let a span cover half an emoji:

```python
source = open(path, encoding="utf-8", newline="").read()
units = source.encode("utf-16-le", "surrogatepass")
text = units[2 * start : 2 * end].decode("utf-16-le", "surrogatepass")
```

`formatDiagnostic(source, d)` (also exported) renders a caret-framed snippet:

```text
error[E_ROOM_SIZE]: Room "a" must have a positive size
  --> 2:1
  |
2 | room id=a at (0,0) size 0x4000
  | ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
```

`offsetToLineCol(source, offset)` converts an offset in the same units to a 1-based
`{ line, col }`; `col` counts UTF-16 code units too. A byte-order mark the source opens with is no
column, so an offset on line 1 reads the same `col` as without it, while its span is one more. The `archlang` CLI prints these frames for every diagnostic.

`compile(source, opts?)` options:

- `width` — px for the `<svg>`; height derived from aspect ratio.
- `noCache` — bypass the memoization cache.
- `theme` — theme overrides layered on top of the plan's `theme { … }` directive.
- `annotate` — stamp each drawn primitive that has a source span with a
  `data-span="start:end"` attribute (the same UTF-16 units) so tooling can map a clicked element back to its
  source. **Default output is byte-identical** without it (see
  [ADR 0007](adr/0007-opt-in-source-annotation.md)). Also via `archlang compile --annotate`
  (and `batch`, `md`, `watch`); `-f txt` already compiles with it, so the flag changes nothing there.
- `overlays` — opt-in overlays drawn on top of the plan. `["circulation"]` draws the
  entrance→room walks, bottleneck markers, and key routes from
  the [circulation](#circulation) model ([ADR 0008](adr/0008-circulation-as-facts.md));
  also via `archlang compile --overlay circulation`. `["headroom"]` draws the clear-height lines
  under a declared roof lining on each storey's page: where the clear height crosses 1.00 m and
  2.00 m, the lines the opt-in `headroom` fact of `describe` reports (above, under **Declared
  planes**), and on a storey under the roof of a storey below, the 0.00 m line where that roof meets the
  floor. Each is a thin line: a 0.00 m line solid, a 1.00 m line chain-dashed (long and short dashes), a
  2.00 m line in short dashes, so an unlabelled line still says its height, and both apart from the
  eaves line's longer dashes. The ridge of a `ridge x|y` roof is drawn with them, with or without a
  lining, on `A-ROOF` in the eaves line's own dashes, as the ridge of an `edges` roof always is; on a
  storey above that the roof covers, over the rooms read under it. A [wing's ridge](./analysis.md#a-wings-roof-against-the-main-roof)
  can also run over floor outside the rooms where the attic's exterior walls show how far it goes.
  A shared wall between adjoining roofed parts leaves the ridge continuous. Where closed exterior
  outlines establish the end of the wing and the line meets no further standing wall, a single
  room run crossing both faces can be trimmed to the inner face. The usual cuts at the ridge ends still apply
  where they meet a wall face. The line leaves a gap for each text and stair. An interior wall running
  along it takes nothing from it. An end where a wing's roof runs into another roof stays there.
  A `polygon` roof names no wall ring, so an end in the open stays too, unless an exterior wall crosses the ridge within
  1500 mm of it and a second one before the ridge's far end, and no room or other roof reaches that end. Each
  clear-height line is labelled with its height beside it ("1.00 m", with the plan's
  decimal mark), a 0.00 m line on the side with headroom, clear of the walls, the
  text on the page, furniture and fixture symbols, door leaves and their swings, the ridge and the other
  headroom lines, and is broken where it would run through a text. Beside a broken line, a label stands where the line is
  drawn along its whole length if it can, else along at least half of it. Where nothing beside the line is free, the label
  stands off it on a short leader with a dot on the line, straight or with one bend, in the next room if its own has no
  floor left. A rug is no obstacle. A line too short for a
  label needs none where another of its height that has one goes on from its end. Any other
  line drawn without a label is named, with the reason, by
  [`W_HEADROOM_NOT_DRAWN`](error-codes.md#w_headroom_not_drawn). In DXF the lines and labels sit on the layer `A-CLNG-HGHT`, a 1.00 m line in the
  `CENTER` linetype, a 2.00 m line in `HIDDEN` and a 0.00 m line in `CONTINUOUS`. A room the measurement
  leaves out (`omitted` in `describe`), or draws with its 0.00 m lines only
  (its `unlined`), is named by [`W_HEADROOM_NOT_DRAWN`](error-codes.md#w_headroom_not_drawn).
  For `no-lining` and `roof-demolished`, the overlay skips rooms that read as open to the sky. It names indoor rooms if
  another room on the storey was measured under a finished roof lining, even without a contour.
  A hint quotes the storey's clear height when known. For `slab-above-too-thick`, the overlay also
  names open-air rooms such as a covered terrace where a lining's bounding box overlaps the room's
  box or a lower roof is carried up to it. A slab that prevents measurement takes precedence over
  `curved-room`.
  If no room was measured under a lining, the overlay names indoor rooms with any of these three
  reasons when a standing roof has planes on the storey or a roof is carried up to a room from below.
  Bands under the outer surface alone give only upper limits. A level height or eaves outline alone
  does not count. On a storey with a measured lining, a curved room is named only where a lining's
  box or a lower roof reaches it.
  For `roof-outline` and `roof-not-carried`, a note points to the roof even if the slab above also
  prevents measurement. The drawn content is otherwise
  unchanged (only a DXF's handle seed and layer count, and a PDF's font subset and offsets, follow
  the new content), and `describe()` and `lint()` never learn the option. The lines and labels join
  the drawing budget; more than 10,000 lines in one plan is
  [`E_DRAWING_LIMIT`](error-codes.md#e_drawing_limit). Also via
  `archlang compile --overlay headroom`. `["woflv"]` prints a separate **WoFlV AREAS** table at the
  end of each storey's table row: per room the floor from 2 m, from 1 m to under 2 m and under 1 m and
  the area WoFlV §4 counts, with the totals, as the opt-in `woflv` fact of `describe` reports them (a
  withheld figure prints as a marker with a footnote; see
  [analysis](analysis.md#the-printed-table)); besides the table only the page's size, its background
  and the area-basis footer at its foot change.
  In DXF it sits on the layer `A-AREA-WOFL`. Also via `archlang compile --overlay woflv`. Default
  output is **byte-identical** without any of them, so shipped SVGs stay clean.
- `accessible` — emit a self-describing SVG for assistive tech and machine consumers: the
  `<svg>` gains `role="img"` + `aria-labelledby` and a `<title>`/`<desc>` pair. The title is
  the plan name (or [`accTitle`](#accessible-metadata-acctitle-accdescr) when declared) and
  the description is the caption `describe(source, { captionAreaBasis: true }).caption` gives,
  figure for figure, in a form to be read aloud: where that caption names an element by its id,
  the description says `the door to Hall` (or `the opening to …`) for a way in and `Room 1` for a
  room the plan never named, the number its control's `aria-label` carries. Rooms are told apart
  by id: two doors into one room are `two doors to Hall`, and one door into each of two rooms of
  one name is `a door to each of two rooms called Studio`. A door onto an `outdoor balcony` is not
  said as a way in. `describe()`'s own caption keeps the ids. An authored
  [`accDescr`](#accessible-metadata-acctitle-accdescr) overrides it on the plan. The deprecated
  `--view` options always describe the illustration. Also via
  `archlang compile --accessible`. **Default output is byte-identical** without it (see
  [ADR 0009](adr/0009-ai-first-context-and-distribution.md)). Pass an object,
  `{ idPrefix: "plan-7" }`, to name the `<title>`/`<desc>` ids `plan-7-title`/`plan-7-desc`
  instead of the fixed `arch-title`/`arch-desc` — which is what several plans inlined in one
  HTML page need, or every `aria-labelledby` on the page resolves to the FIRST drawing's
  title. `true` is exactly `{ idPrefix: "arch" }`. The prefix is reduced to
  `[A-Za-z0-9_-]` (an id with a space would split the `aria-labelledby` token list), then to
  its first 64 characters, and an empty result falls back to `arch`; it never fails a compile.
  Two prefixes that differ only in dropped characters are therefore one prefix (`平面图-1` and
  `立面图-1` are both `-1`): write prefixes in that set. The prefix also names the hatch
  knock-out mask ids; layer and hatch pattern ids take none, so drawings on one page share those. Every storey of
  a multi-storey plan carries the same ids, so two of its separate pages on one HTML page share them.
  With `--combine-levels`, the CLI scopes each storey's ids and references to both the drawing
  prefix and the level. Give each combined drawing its own prefix too, for example with
  `archlang compile house.arch --accessible --combine-levels --acc-id-prefix plan-7`.
  The default pattern ID changed from `L1-poche` to `L1.arch.poche`. Because dots start
  class selectors in CSS, use `document.getElementById(id)` or build the selector with
  `"#" + CSS.escape(id)`. **Together with `annotate` it also
  makes each element a control** — see [Keyboard and screen-reader operability](#keyboard-and-screen-reader-operability-annotate--accessible).
- `drawingOnly` — draw the plan without its sheet furniture: no `paper` sheet, title block,
  room, opening, outdoor or fixture schedule, legend or notes. What is left is the drawing (walls, rooms,
  openings, fixtures, labels, dimensions, opening tags, the scale bar and the north arrow) on
  the page a plan without `paper` gets; a plan on `paper` keeps its sheet's text and pen sizes.
  For a picture of the plan shown beside something else, such as the 3D preview's plan image.
  **Default output is byte-identical** without it; `describe()` and `lint()` never take it.
- `plainFurniture` — draw each piece of furniture as its plain box instead of its symbol, for a
  program that draws its own symbols over the plan. See
  [Plain boxes for your own symbols](furniture.md#plain-boxes-for-your-own-symbols).
  **Default output is byte-identical** without it; `describe()` and `lint()` never take it.
- `onError` — set to `"svg"` to render a **broken** plan as a deterministic, self-describing
  error-card SVG (severity, code, `line:col`, message, catalogued fix) instead of returning
  an empty `svg`. Errors, diagnostics, and exit codes are unchanged; **without this opt-in a
  failing plan still produces no image** (`svg: ""`). Also via `--error-svg` on `archlang compile`,
  `archlang preview`, and `archlang md`. The card renderer is exported as `renderErrorSvg`
  (see [ADR 0009](adr/0009-ai-first-context-and-distribution.md)).

Every option that changes the SVG is opt-in: `width`, `theme`, `annotate`, `overlays`, `accessible`,
`drawingOnly`, `plainFurniture`, `onError: "svg"` and the deprecated `view`, and the ones that supply what a plan
names or imports (`plugins`, `hatches`, `themes`, `world`). `noCache` changes no output. The default
`compile(source)` is byte-stable and snapshot-tested.

An option `compile()` does not know, or a value of the wrong kind (`theme: "blueprint"` for
`theme: THEMES.blueprint`), is the warning `W_COMPILE_OPTION` at source offset 0, and the plan is still
drawn. `null` and `undefined` count as left out for an option it knows. Input validation also covers `source`, which is a string.

### Source anchors (annotate mode)

Alongside `data-span`, `annotate` also stamps element-identity attributes on every
element primitive — **`data-arch-id`**, **`data-arch-kind`** and **`data-arch-label`**, plus
**`data-arch-primary`** on one node per element — so a hit-testing or selection UI can map a
clicked SVG shape back to the element (and thence its source) it came from, and can name and
focus it without a second model of the drawing:

- **`data-arch-id`** is the element's **resolved id** — the explicit `id=` if you wrote one,
  otherwise the deterministic auto id (e.g. `room_1`).
- **`data-arch-kind`** is the element's kind. Anchors are stamped on **every element kind
  except walls (`wall` and `walls`)**, so the value is currently one of `room`, `door`, `window`, `opening`,
  `furniture`, `dim`, `column`, `stair`, `elevator`, `escalator`, `void`, `outdoor`, `fence`, `roof`,
  `roof_window`, `section`, or `route` (once `show route` draws it). Treat this as **open-ended, not
  a closed enum** — the set grows when a new element kind is added, so a consumer should switch on the kinds it knows and tolerate
  unrecognized ones rather than assume a fixed list.
- **`data-arch-label`** is what the plan *calls* this element: the authored `label`, which is
  the very string the drawing's own `<text>` prints. An unlabelled fixture or ground surface
  falls back to its catalogue `category` / `surface` word — a catalogued symbol draws no text
  at all, so that word is the only name there is, and it is emitted **verbatim**, snake_case
  included; casing and word-splitting are a consumer's presentation choice. **The attribute is
  absent when the plan names the element nothing**, which is every `door`, `window` and
  `opening`: the language gives them no label and the compiler will not invent one.
- **`data-arch-primary`** (an empty attribute, so match it as `[data-arch-primary]`) marks
  **exactly one node per `data-arch-id`** — the shape that stands for the element. It is the
  element's first non-`text` primitive: a room's floor polygon, a fixture's symbol outline. A
  drawn name is never the primary, because a label *describes* a control rather than being
  one. Use it instead of guessing "the polygon, else the first non-`text` node" from outside:
  that guess is a second model of a drawing the compiler already knows, and it drifts.

**Walls carry no anchors.** A single wall in the SVG is unioned geometry stitched across
many source statements, so there is no one element to point back to; anchors are stamped on
the discrete element primitives only. Like `data-span`, these attributes appear **only** under
`annotate` — default output stays byte-identical (see
[ADR 0007](adr/0007-opt-in-source-annotation.md)).

### Keyboard and screen-reader operability (`annotate` + `accessible`)

With **both** options on, the compiler also stamps the attributes that turn each element's
primary node into a control, so an embedder does not have to derive a name or choose a
focusable node for itself:

From the CLI that is `archlang compile --accessible --annotate` (also on `batch`, `md` and
`watch`); from the library, `compile(source, { annotate: true, accessible: true })`. `--accessible`
alone stops at the `<title>`/`<desc>` pair and emits no control.

| Attribute | Where | Value |
|---|---|---|
| `role="button"` | each `[data-arch-primary]` | — |
| `tabindex="-1"` | each `[data-arch-primary]` | always `-1` |
| `aria-label` | each `[data-arch-primary]` | `<Kind> <label>` or `Room <n>` for an unnamed room, followed by the room name for a fixture or the clear size for a room that shows one |
| `aria-hidden="true"` | every non-primary `<text>` with a `data-arch-id` | — |
| `role="img"` + `aria-label` | each automatic dimension figure outside a room stamp | `Dimension <figure> millimetres`, `Radius …` or `Diameter …` |

**The name leads with the KIND**: `Room Kitchen`, `Furniture Bed, Kitchen`, `Door`. It is read
by someone who cannot see the drawing, where a bare "Bed" among thirty controls says nothing
about what sort of thing it is — and the room trails a fixture because a family plan has four
beds and the room is the half that tells them apart (from the element's declared
`in <room>`, when that room is itself labelled). An element the language names nothing is
announced by its kind alone, so two doors on one plan legitimately share the name `Door`,
which is exactly what the drawing says about them.

**A catalogue word is capitalised here and nowhere else.** This string is a sentence somebody
hears, so a fixture the plan did not label opens like one — `Furniture Bed`, from the catalogue
`bed`. An **authored** label is repeated exactly as the author cased it: those are their words,
and `grandma's sofa` is not ours to retitle. Only the first letter changes, so `dining_table`
becomes `Dining_table` — splitting a catalogue token into words is a guess the compiler does
not make, and `data-arch-label` still carries the raw token for a consumer that wants it.

**An unnamed room answers to its position**: `Room 1`, `Room 2`, `Room 3` — dense over the
rooms the plan never labelled, in document order — so three anonymous rooms present three
distinguishable controls rather than three called `Room`. Renaming one of them therefore
renumbers the unnamed rooms after it, which is the price of a dense sequence and is why the
ordinal is **not** written to `data-arch-label`: that attribute reports what the plan CALLS a
thing, and the plan calls these nothing. No other element kind is numbered — the drawing says
nothing that would distinguish two doors, and this is not the place to invent it.

**`tabindex` is always `-1`, never `0`.** A plan is one roving tab stop: the embedder promotes
whichever element currently holds it to `0`. Emitting `0` here would put a hundred tab stops
in a single page.

**The drawn labels are hidden** because the primary node's `aria-label` already announces the
name; left visible they would be read a second and third time (a room draws its name *and* its
area). The primary node itself is never `aria-hidden` — that on a focusable element is a
keyboard trap.

**A room's clear size is read with its name.** When `dims auto rooms clear` prints
`3800 × 1800 mm` under Hall's area, its button says `Room Hall, clear size 3800 millimetres by
1800 millimetres`. A room without a printed size keeps its usual name.

**A figure on a `dims auto` chain is read as a length.** Such a figure belongs to no element, so it
has no `data-arch-id` and no control to be named by; left alone a reader announces a bare `3400`.
It carries `role="img"` and `aria-label="Dimension 3400 millimetres"`, so it is announced once, as
a measurement, with its unit (the model's unit is the millimetre). The figure itself is repeated as
drawn, but with a decimal point whatever mark the sheet prints (`4199,75` is said `4199.75`: a
comma between digits is read as a thousands mark in English); a curved wall's call-out says `Radius 6000 millimetres` and a round
room's `Diameter 12000 millimetres`. It does not say which span, wall or room the figure
measures: the automatic chains carry no such name. An **authored** `dim` is an element and keeps its own
treatment: its number is hidden under its control. The sheet's other text (title block, schedules,
legend, axis bubbles) is left as printed matter.

**The `<svg>` root keeps `role="img"`.** A drawing is one image until a consumer makes it
something else; a consumer that wires up selection should override the root to `role="group"`
so the controls beneath it are not hidden, and only where they really are controls — a
read-only embed keeps `img`.

**`accessible` never moves the `data-arch-id` set.** It only adds attributes to elements
`annotate` already stamped, so a consumer's id-stability regression test holds across the
two combinations.

### What the embedder still owns

The compiler names each element and marks which node is the control. What it cannot
know is everything about the page the drawing is on, so it emits none of it:

- **The roving tab stop.** Every primary is `tabindex="-1"`; exactly one element per
  drawing is promoted to `0`, and which one is page state. A page showing three plans
  has three rovers, not one.
- **Selection state.** `aria-pressed` (or `aria-selected`) is the consumer's — the
  compiler has no idea what is selected, or that anything can be.
- **Focus.** Where focus goes when an element is activated, where Escape returns it,
  and where it lands when the drawing is replaced are all page behaviour.
- **A read-only render has to take the controls back OFF.** `role="button"` and
  `tabindex` are stamped whenever `annotate` and `accessible` are both on, whether or
  not anything is listening: a viewer that only *displays* a plan therefore ships a
  screenful of buttons whose Enter does nothing. Strip `role` and `tabindex` from every
  `[data-arch-primary]` and leave the `<svg>` root at `role="img"`. **Keep the
  `aria-label`.** Once the SVG is injected into a page that attribute is the only place
  the compiler's name survives, so dropping it forces the consumer back onto a name it
  derives itself — the very derivation these attributes exist to retire. (ArchCanvas
  shipped the un-stripped version to a public share page — 61 inert buttons over a root
  demoted from `img` — and corrected it the same day.)
- **One `idPrefix` per drawing.** Several plans inlined in one document must each pass
  their own `accessible: { idPrefix }`, or every `aria-labelledby` on the page resolves
  to the first drawing's `<title>`.
- **Browse mode may need a scope.** A screen reader in its own browsing mode takes the
  arrow keys for itself, so a consumer that binds arrows to move the roving stop may
  need the drawing's wrapper (not the `<svg>`) to be `role="application"` with an
  `aria-roledescription` and an instruction for the reader. That is a page decision
  about a keyboard contract the compiler does not define, which is why the compiler
  never emits `application` itself.

### Known limitations (screen readers)

Measured against the shipped examples with `{ annotate: true, accessible: true }`.
These are real gaps, not subtleties, and every one of them is a consumer's problem
today; the backlog entries that would close them upstream are in
`docs/backlog.md`
§ "A11y of the compiled drawing".

- **An authored `dim` becomes a control called `Dim`.** A `dim` statement *is* an
  element, so its first non-`text` primitive — a witness line — gets
  `role="button"` and the kind-only name `Dim`. Its drawn number is correctly hidden,
  which leaves a focusable control with no useful name. `studio.arch` has four.
- **The sheet's own text is unowned.** The title block, the room schedule, the legend,
  the north arrow and the scale bar are `<text>` with no `data-arch-id`, so they are
  neither named nor hidden. In ordinary browse mode that is fine — they read as the
  drawing's printed matter, which is what they are — but inside a consumer's
  `role="application"` scope they become unreachable.
- **NVDA's browse mode drops the accessible name of an SVG `role="button"`.** It
  announces the first character of `aria-label` and stops. The markup is correct and
  other readers announce it in full; a consumer that needs it read in browse mode has
  to leave browse mode (the `application` scope above). Reported as a reader
  limitation, not a compiler one.

## Worked example

See [`examples/studio.arch`](../examples/studio.arch) and
[`examples/two-bed.arch`](../examples/two-bed.arch), or try the
[playground](../playground/index.html).

## Architecture (for contributors)

The compiler is a pipeline: **lex → parse → resolve(AST → IR) → render**.
Every element type (wall, room, door, …) is a single self-contained module in
`src/elements/` implementing a common `ElementDef` (`parse` / `resolve` /
`render`); parse, resolve, and render all iterate the registry rather than a
hard-coded switch. `resolve()` (in `src/ir.ts`) is the single place semantics
live — grid-snap, id assignment, opening-hosting, and checks — and it produces
a new immutable IR (the AST is never mutated). `render()` consumes the IR only,
which keeps it backend-ready.

**Two ways to add an element type.** They take the same `ElementDef` and differ in who
owns it:

- **A built-in element** is part of ArchLang and needs a pull request to this
  repository: write one `src/elements/<name>.ts` exporting an `ElementDef` and
  add it to `BUILTIN_DEFS` in `src/elements/defs.ts`
  (`.claude/commands/new-element.md` lists every other place a built-in kind
  is registered). No edits to the parser, resolver, or renderer cores are
  needed; `column` is the worked example.
- **A third-party element** needs no fork: pass its `ElementDef` to one call,
  `compile(src, { plugins: [def] })` (and `describe()` and `lint()` the same
  way; `lint()` without it returns nothing for a plan it cannot resolve),
  importing only from `@chanmeng666/archlang`. It lasts that call:
  `registerElement` only checks a definition, and a call without `plugins`
  does not know its keyword. The CLI, MCP servers and playground load no
  plugin. `tools/extend-without-fork/` in the repository is a complete example,
  and [Packages built on ArchLang](../docs-site/extend.md) walks through it.

**What `plugins` takes.** An array, each entry one definition: a `kind` and a
`keyword` (strings that are not empty) and the functions `parse`, `idPrefix`,
`resolve`, `bounds` and `render`. What is missing is the error `E_PLUGIN_SHAPE` at
source offset 0, in `compile()`, `resolvePlan()`, `describe()` and `lint()` alike,
once the plan needs it. The message names the entry by its index and lists what it
lacks or holds of the wrong type:

- An entry that is no definition, or has no `keyword`, is reported when the source
  writes a word that nobody defines.
- A definition without `kind`, `parse`, `idPrefix` or `resolve` is reported when
  its word is written.
- One without `bounds` or `render` is reported when an element of its own kind
  asks for it. A plugin whose `resolve` returns a built-in kind never does.
- An optional function (`settle`, `contextual`) that is something else is reported
  when the compiler calls it, and an empty value such as `false` counts as none.
  `toDxf()` gives no diagnostics, so for a wrong `cadPart` it throws an error that
  says the same. For a wrong `reads`, the `depends` fact of `describe()` lists the
  element under `unknown` as `reads-invalid`.
- `null`, `undefined` and an entry that cannot be read are reported at once, and so
  is a `plugins` that is no array by `compile()`. The other functions pass over a
  value with no length until the source writes a word that nobody defines.

A plan that needs none of it is drawn as if the entry were not there. The `kind`, the
`keyword` and the functions of an entry are read once, getters included. At most ten
entries are reported, and a list of more than 100,000 is refused.

<!-- plugin-entry:start -->

```js
import { BUILTIN_REGISTRY, compile } from "@chanmeng666/archlang";

const column = BUILTIN_REGISTRY.byKind.get("column");
const post = {
  ...column,
  kind: "post",
  keyword: "post",
  idPrefix: () => "post",
  parse(ctx) {
    ctx.eatKeyword("post");
    return { kind: "post", id: "", line: 0, at: ctx.parsePoint() };
  },
  resolve(node, ctx) {
    return { kind: "column", id: ctx.id, at: ctx.evalPt(node.at), size: { w: 300, h: 300 } };
  },
};
const kit = { name: "kit", elements: [post] };
const plan = `plan "P" { room id=a at (0,0) size 4000x3000 post (1000,1000) }`;

for (const plugins of [[kit], [kit.elements], kit.elements]) {
  const [first] = compile(plan, { plugins }).diagnostics;
  console.log(first ? `${first.code} ${first.message}` : "drawn");
}
```

It prints:

```text
E_PLUGIN_SHAPE `plugins[0]` is not an element definition: it has no `kind`, `keyword`, `parse`, `idPrefix`, `resolve`, `bounds`, `render`. It holds `name`, `elements`.
E_PLUGIN_SHAPE `plugins[0]` is not an element definition: it is an array.
drawn
```

<!-- plugin-entry:end -->

**`resolve` — reading a value.** `resolve(node, ctx)` is handed a `ResolveCtx`.
`ctx.evaluate(e)` evaluates an expression against the bindings in scope (a
`let`, a `for` variable, a component parameter), `ctx.evalPt(p)` a point and
`ctx.evalStr(e)` a string template; `ctx.snap` and `ctx.snapPt` put the result
on the plan's grid. The member `ctx.eval` is the same function under its old
name, deprecated and kept for plugins written against it: the public surface is
append-only, so it goes only in a major version. New code calls `evaluate`. A
plugin that builds a `ResolveCtx` itself must provide `evaluate` too, or spread
the context it was handed. A context built from the declared members can place an
opening `from … to jamb`, as long as it hands on at least one of the compiler's own
functions unwrapped (`now` does not count). A plugin that wraps a built-in and hands it a
context of its own should replace both members with the same function. A
built-in honours one replaced alone only while the other is still the
compiler's own: it then evaluates with the replaced one. When both differ from
the compiler's (two wrappers, each replacing a different member), or both are
the compiler's (one taken from another resolve), it evaluates with `evaluate`.

**`transform` — carrying an element through `place`.** A component instance
resolves in its own frame, and each element then maps itself into plan
coordinates with `transform(el, t)`, where `t` is a `TransformCtx`: `t.point`,
`t.rect` (top-left + size, re-cornered), `t.arc`, `t.segment`, `t.side`,
`t.quarterTurn`, `t.nsId`, plus `t.id` (the namespaced id), `t.reflected` and
`t.swapsAxes`. Return a new element and flip any handed fact yourself when
`t.reflected` is true. Every built-in has one. A plugin passed through
`compile(src, { plugins })` may omit it: one that replaces a built-in kind
inherits the built-in's, and a new kind without one is refused inside a `place`
with `E_INSTANCE_NO_TRANSFORM` (the instance's copy is dropped, never drawn
untransformed). The inherited action assumes the built-in's resolved shape, so a
replacement whose `resolve` returns a different shape must provide its own
`transform`.

**`reads` — what the element depends on.** The core cannot read a plugin's
node when the plugin adds a new kind, or replaces a built-in with its own
`resolve`. A wrapper that keeps the built-in's `resolve` (`{ ...builtin, render }`)
resolves the built-in's node, so the core reads it as it reads the built-in, and
never calls its `reads`; which it is follows from the identity of `resolve`. For
the others, `describe(src, { plugins, facts: ["depends"] })`, `impact()`, the
editor's rename and the resolver's sweep of what an error value takes learn what
a statement reads from `reads(node)`. `node` is the shared parse node: read it,
never change it. It returns `{ exprs, ids? }`: every expression the statement
evaluates, in source order, and the element ids it names outside an expression,
as written. An `undefined` entry in `exprs` (an optional clause not written) is
skipped, and a repeated one read once. The expressions are read as a built-in's
are: the names they read become the element's `params`, a datum's room (`a.cx`)
its `on`, an axis its `axes`; the `ids` go to `on`. Given, `reads` is the whole
truth for the statement.

Without a usable `reads`, nothing proves what the element depends on. It gets no
row in `depends.elements` (no empty lists that would read as "depends on
nothing"), the sweep takes nothing from it, and a rename of a name written
anywhere in its statement, a string's `{…}` included, is refused. It is listed in
`depends.unknown`, and in `impact()`'s `unknown` with the `side` it was read on
(one unknown on both sides is listed once, as the after side reads it), under one
of three reasons:

- `reads-undeclared`: the plugin needs a `reads` declaration and has none.
- `reads-invalid`: input validation failed. This also applies when a built-in
  reader checks a plugin statement without using a `reads` declaration.
  For a declaration, an entry of `exprs` is not an
  expression tree as the parser builds one (a node missing a field, a node reached
  twice, as in a cycle), an id is not a string or names no element of the storey,
  or `reads` threw. Checking it never throws. The sweep takes nothing from such an
  element. The editor, which does not resolve, treats an id that no statement of
  the plan writes as naming nothing, and also treats as malformed an expression
  whose span lies outside its statement, so it never edits there. Nor does it
  read a name such a statement binds (a `let` or a loop variable its `parse`
  returned) that is not written where the statement puts it.
  A `parse` that throws, reads no token, or returns something that is not a
  statement, is not listed here: it is the error `E_PARSE` ("Invalid plugin
  statement") at that statement, in `compile()` and in the editor alike. So is a
  statement of a built-in kind without the fields of that kind, or of a kind no
  element is registered for, when the plan cannot be resolved with it. The hint
  names a missing field of the statement, or quotes what the plugin threw. For a
  value inside a field that is missing or cannot be read it may name the
  statement alone.
- `no-statement`: the resolved element carries no span that finds its statement
  (its `resolve` dropped `span`), so the entry has no `span` either.

The other two carry the statement's `span`. The `impact()` summary lists
these elements under `Unknown dependencies (n)`. Their own statement gives them
no dependency, and one unknown after the edit is not given what it read before
it either, so outside a `place` they are never `held`, and a change of one ends
with an empty `why`. Inside a `place`, the names the instance's `at (x, y)`
reads still reach them. A lock on such an element is still checked. For any
element of a plugin's def (unknown or not), `impact()` compares every resolved
field the plugin wrote: only the core's own bookkeeping is left out (a `span`
key, or one ending in `Span`, that holds a span; the `_zone`, `_file`,
`_instance`, `_component`, `_placement`, `_idAuthored`, `_unplaced` and
`_errorValue` stamps). A `clearSpan` of 400 or a `_w` is a value, and a `Map` or
`Set` is compared by its entries, so a change to any of them is a change, and a
violation of a lock on the element.

The dependency facts do not read a plugin's element as a built-in's either: a
replaced `furniture` or `wall` gets no `hostWallId` and no `contacts` from the
core, and a replaced `room` is no room the contacts are measured against.

**`lint()` with plugins.** `lint(src, { plugins })` draws the plan with the
plugins' elements, as `compile()` does. The drafting rules that read the drawn
sheet (`W_ANNOTATION_OVERLAP`, `W_DIM_THICKNESS_UNPLACED`, and the drawing budget
they check first) measure and draw a plugin's element with its own def. Before,
they drew with the built-in elements, so a replaced kind was drawn from the
built-in's shape and could throw.

### Community packages

The [package list](../docs-site/extend.md#community-packages) names the packages and tools built on
ArchLang that we know of, also as [`community.json`](https://archlang.uk/community.json). Community entries are
independent projects by other people. ArchLang's maintainers have not reviewed them, listing is not an
endorsement, and none of them is a compliance check.

Both community tiers require an OSI-approved licence or `CC0-1.0`.

- **package**: published on npm. Any ArchLang imports use the package root or a documented subpath
  export. Its README says that the package is independent of ArchLang and that ArchLang's maintainers
  have not reviewed it. For rules or standards, it also says that the package does not check compliance.
- **tool**: reads or writes ArchLang plans or their exports and has a public source repository,
  whether or not it is also on npm. The list itself carries the independence and no-compliance marking.

A new entry comes with one picture of what it produces, or names an example we can run to make one; an
entry without a picture is listed as having none.

We remove entries that stop meeting these conditions.
