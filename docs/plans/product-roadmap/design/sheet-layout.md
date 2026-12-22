# Sheet layout: two storeys on one sheet, free leaders, break lines, louvred screens

Card RM9.34. A design note only: it changes no source byte and adds no language form. The
evidence is the HABS probe (`archlang-lab/plans/product-roadmap/evidence/2026-11-habs-probe.md`
§3 items 4, 9, 29 and 30, triaged in §9.2). What a default sheet draws and what `finish` adds is
RM9.23's audit (`drawing-presentation-audit.md` in this folder), and a sheet frame is DS18
(`docs/plans/drawing-set/cards.md`); neither is repeated here.

Behaviour below was read from `main` at `b0c765e` with the CLI from `npm run build`.

## The drawing laws every answer is held to

From `AGENTS.md` and `docs/agents/iron-laws.md`:

- A drawing change never moves `describe()` or `lint()` over the corpus. The exceptions are
  drafting-layer lint rules and sheet-fit verdicts, which read the sheet (ADR 0032).
- A glyph never gains handedness (`test/glyph-chirality.test.ts`).
- A new language form ships a byte-identity law: SHA-256 of SVG, `describe()` and `lint()` over
  the examples stays put while no example writes the form.
- A new element is one `src/elements/` module with a `drawCost` and `bounds()`/`measures()`
  covering everything it draws.
- A derived position comes from the shape, never from its bounding box or centroid.
- Nothing is drawn without a source.

All four proposals are opt-in statements. None of the 62 corpus files would write them, so the
corpus bytes (SVG, `describe()`, `lint()`) stay identical. Each still costs spec bytes, and
`spec.llm.md` sits near its 30,000-unit cap, so any one of them waits for headroom from RM9.17.

## 1. Two storeys on one sheet (probe item 29)

**Today.** A plan with `level` blocks renders one page per storey. Checked on a two-level plan:
`compile -o two.svg` writes `two.L0.svg` and `two.L1.svg`, and `-o two.pdf` writes `two.L0.pdf`
and `two.L1.pdf` (`pages[]` in the JSON result). Each page carries its own title block and
tables. The HABS sheet, like most small-house survey sheets, prints both floors side by side.

**Proposed.** A plan-level sheet setting, for example `sheet levels row`, that draws every storey
on one page:

- Storeys in ascending order, left to right, at one scale, with a fixed on-sheet gap.
- Each storey keeps its own coordinate origin, so a wall that stacks on the storey below sits
  at the same height on the sheet. The row offset is a whole multiple of the gap plus the widths
  before it, computed from each storey's drawing bounds (the sheet arranges pages, which is
  what bounds are for; no model position is derived from them).
- One caption per storey (its `level` name) under its drawing; one title block, one room
  schedule and one legend for the sheet. The schedule already groups by zone; it gains one group
  per storey.
- `paper` and auto-scale fit the whole row, so `W_SCALE_OVERFLOW` reads the row. That is a
  sheet-fit verdict, which the drawing law allows to move.
- `--level <n>` still renders one storey alone, and with no `sheet levels` the output stays one
  file per storey.

**Laws.** `describe()` keeps one entry per storey and learns nothing about the arrangement.
The drawing budget is the sum of the storeys' `drawCost` plus one caption each. No glyph is
added.

**Not this:** a set of sheets with a contents page is DS19 (`pack()`, `toPdfSet`). DS19 makes
many sheets from one source; this makes many storeys on one sheet. They compose: a packed set
can hold a `sheet levels row` sheet.

## 2. Free leaders (probe item 9)

**Today.** ADR 0035 draws a leader only for a room label that cannot fit on its own floor, and
the placer chooses where. `notes "…"` adds a numbered NOTES table, which points at nothing on
the drawing. There is no statement that writes text on the drawing with a line to an element.
The probe could not write "original window frame" against the window it describes. The other
half of item 9, reading the window type off the plan, is not proposed: one sample, and
`legend` already names the window kinds a sheet draws (triage §9.2 row 9).

**Proposed.** A drawing-only callout that names its target by id:

```text
callout "<text>" on <id> [at (x,y)]
```

- The leader's end comes from the target's shape: an opening's midpoint on its host wall's
  axis, a wall's point at `at <pos>` along its run (the same position grammar doors use), a
  piece of furniture's anchor point, a room's label point. Never the bounding box or the
  centroid.
- `at (x,y)` places the text. Without it, the text goes through ADR 0035's order-free placer,
  which already places room labels without an author's coordinates. The compiler does not
  choose what to say, only where the words go, so ADR 0005 holds.
- Drawing-only, like `notes` and `legend`: `describe()` and validity-layer `lint()` never see
  it. The drafting-layer rule `W_ANNOTATION_OVERLAP` reads it like any other text, which ADR
  0032 allows.
- `bounds()` covers the text box and the whole leader; `drawCost` is one text, one polyline and
  one dot.
- An unknown target is an `E_*` diagnostic with a byte span, as for `facing`.

**Open question for the implementer:** a callout's leader dot has the same weakness backlog
E.20 records for room-label leaders (the dot is chosen before the line is known to be clear).
Fix E.20 first, or reuse its fix.

## 3. Break lines (probe item 30)

**Today.** Only a stair flight draws a break line (`src/elements/stair.ts`, `breakLineEnds` in
`src/elements/vertical-glyphs.ts`), and backlog E.3 records keeping its hand under a mirror.
There is no sheet-level break line.

**Proposed, step 1:** a drawing-only symbol `break (x,y)->(x,y)`: a straight line with one notch
at its middle, drawn over whatever it crosses.

- It hides nothing and truncates nothing. Cutting a long wall short on the sheet would change
  what the drawing shows of the model, and a reader could not tell a cut from a short wall. That
  is step 2, kept out until a real sheet needs it.
- The notch is built from the two authored endpoints, so a `place … mirror` reflects the whole
  symbol as it reflects a door swing. The glyph itself takes no hand: run it through
  `test/glyph-chirality.test.ts` like the stair's.
- `bounds()` covers both ends and the notch; `drawCost` is one polyline.
- `describe()`, `lint()` and Plan JSON do not see it.

## 4. Louvred screen walls (probe item 4)

**Today.** The probe drew the standing louvred screen as `fence panel`. A fence has no
thickness, no poché, hosts no opening, is absent from `describe().walls` and the access graph,
and measures only `fences[]` length (`src/elements/fence.ts`). There is no louvre style. The two
original louvred walls that the survey shows dashed as missing had no clean form and were not
drawn.

**Proposed:** a fence style word, `fence louvre { … }`, drawn as a band of short slats across
the run.

- It stays a fence. A louvred screen lets air and sight through and nobody walks through it, so
  it should not enclose a room or carry a door; a wall would do both. `describe().fences[]` gains
  `style: "louvre"` beside the existing styles and nothing else.
- The slat count follows the posts: a nominal pitch per style, with the real pitch derived per
  segment from the run length (`POST_PITCH` in `src/elements/fence.ts`). The band depth is a
  sheet size like the fence's thin pen. No new number enters the language.
- The legend does not list fence styles today (`src/sheet-tables.ts` has no fence row), and this
  proposal does not add one.
- The glyph is symmetric across the run, so it takes no hand.

**Not proposed here:** the dashed "missing original" walls. Drawing what is no longer there is
a record question, and RM9.30 (`as-built-reading.md` in this folder) is where that reading is
designed. Walls have `status existing|demolish|new` for a renovation's phases, but "missing
since 19xx" is not "to be demolished", so reusing `status demolish` would misstate it.

## 5. Byte impact and decisions

| Item | Form | Corpus SVG / `describe` / `lint` | Spec cost | Needs |
|---|---|---|---|---|
| Storeys in a row | `sheet levels row` | 0 / 0 / 0 | about 120 UTF-16 units | byte-identity law; DS19 order agreed |
| Callout | `callout "…" on <id> [at (x,y)]` | 0 / 0 / 0 | about 150 | byte-identity law; backlog E.20 first |
| Break line | `break (x,y)->(x,y)` | 0 / 0 / 0 | about 80 | byte-identity law; chirality test |
| Louvred screen | `fence louvre` | 0 / 0 / 0 | about 10 (one style word) | byte-identity law |

Recommended order: the louvre style (smallest, one word), then storeys in a row (the gap every
multi-storey survey sheet shows), then callouts after E.20, then break lines. Each is its own
card and its own PR, after RM9.17 frees spec room.
