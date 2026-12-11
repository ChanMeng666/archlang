# Drawing presentation audit: `finish` and the default sheet

Card RM9.23. A design note only: it changes no source byte. It answers a third-party review
(MeltFlex, 2026-11; the evidence and its reading are in
`archlang-lab/plans/product-roadmap/evidence/2026-11-meltflex-review.md`). The review found
that an image model's plan for the same brief "looked more professional" (furniture symbols,
fills, a north arrow) although none of its numbers closed. This note lists what an ArchLang
sheet already draws, what `finish` adds, what is missing, and which gaps could become defaults.
Sheet layout (two storeys on one sheet, free leaders, sheet break lines, louvred walls) belongs
to RM9.34 and is not repeated here.

## How the audit was run

All readings come from the CLI built from `main` at `b0c765e` (`npm run build`).

- `bare.arch`: the five rooms, `walls from rooms`, doors and windows of
  `examples/two-bed.arch`, with `uses` on every room and no other statement. This is the
  shape a model writes at step 4 of the `archlang-brief-to-plan` skill, before `finish`. It
  compiles with no diagnostic. Its SVG is 7,536 bytes.
- `fin.arch`: `archlang finish bare.arch -o fin.arch --json`. It compiles with no diagnostic.
  Its SVG is 41,424 bytes.
- The corpus counts are `grep -lE` over the 62 files `examples/*.arch` and
  `examples/showcase/*.arch`.

## 1. Does the skill always run `finish`?

Yes. `skills/archlang-brief-to-plan/SKILL.md` step 8 runs `archlang finish plan.arch --dry-run --json`
and then `archlang finish plan.arch --backup`. The skill writes a new file (its Scope section),
so the consent clause in step 8 ("if `plan.arch` was the user's own file before you started")
does not stop it. The description's "finishes it as a sheet" therefore matches the steps. The
same description is copied into `plugins/archlang/`, `plugins/archlang-cursor/` and
`integrations/copilot/`, and the MCP server's instructions name `finish` as step 5 of the loop.

What `finish` added to `bare.arch` (from `changes[]`):

| Stage | Added | Reason it printed |
|---|---|---|
| sheet | `paper A3 landscape`, `scale 1:50` | the finest standard scale that fits the smallest sheet: the drawing measures 10300×8300 mm |
| sheet | `dims auto all` | the plan has no dimensions |
| sheet | `schedule rooms` | the sheet has no room schedule |
| sheet | `legend` | the sheet has no legend for the hatches, wall status or window kinds it draws |
| sheet | `title { project "Two-Bedroom Flat" }` | the sheet has no title block |
| furnish | sofa, coffee table; two beds, two wardrobes; WC, basin, bathtub | each room held no furniture |

What it left out (from `unresolved[]`):

- **The kitchen.** "No position for the required `kitchen_sink` in `r_living` clears its
  walls … and no wall behind it has a name for `against wall` to write … `walls from rooms`
  names none of the walls it derives." So on the authoring path the spec recommends first
  (rooms, then `walls from rooms`), a kitchen comes out of `finish` with no worktop, sink, hob
  or fridge. 26 of the 62 corpus files use `walls from rooms`.
- **The hall.** `hall` has no row in the furnish table (`src/furnish-table.ts`), by design.

## 2. Presentation elements, default and finished

"Default" is `bare.arch` with no sheet statement. "Finished" is `fin.arch`. "Corpus" is how many
of the 62 files write the statement themselves.

| Element | Default | After `finish` | Corpus | Notes |
|---|---|---|---|---|
| North arrow | drawn (`N`), even with no `north` statement | same | 62 write `north` | `north … hidden` removes it |
| Scale bar | drawn (`0`, `2 m`) | drawn (`0`, `1 m`) | 49 write `scale` | without `paper` the bar grows with the building |
| Wall poché | drawn: `<pattern id="poche">`, 45° | same | — | other materials per wall: `material concrete\|brick\|…` |
| Room name and area | drawn: label and centreline m² | same | — | `schedule rooms net` stamps the net area too |
| Door swings, window glazing | drawn (`A-DOOR`, `A-GLAZ` layers) | same | — | |
| Dimension chains | none | `dims auto all` | 52 | |
| Furniture symbols | none | one set per room in the table | 57 | 119 fixture families in `src/fixtures-catalog.ts` |
| Floor hatch | none | none | 22 write `floor …` | `floor tile\|paving\|deck\|…` is authored per room |
| Room schedule | none | `schedule rooms` (name, area, net area, total) | 40 | |
| Legend | none | `legend` | 21 | lists what the sheet draws |
| Title block | none | project name and scale | 53 | `drawn_by`, `date`, `number`, `revision` stay the author's |
| Sheet size | grows with the building | `paper A3 landscape` | 45 | |
| Sheet frame (border line) | none | none | — | with `paper`, only a white background rectangle is drawn, no stroke |
| Colour fills | none | none | 11 write `theme` | `theme rendered` adds light floor colours only where a `floor` is written (visual-language.md §3.3) |

So of the three things the review named, a north arrow and wall fills are already on every
default sheet, and furniture symbols are on every finished one except the kitchen case above.
What an image model draws that ArchLang does not is a sheet frame, floor fills on rooms the
author gave no finish, and furniture in rooms whose use has no table row.

## 3. What the drawing laws allow

From `AGENTS.md` and `docs/agents/iron-laws.md`:

- A drawing change never moves `describe()` or `lint()` over the corpus, except drafting-layer
  lint rules and sheet-fit verdicts (ADR 0032).
- A glyph never gains handedness (`test/glyph-chirality.test.ts`).
- A new language form ships a byte-identity law: the examples' SVG, `describe()` and `lint()`
  hashes stay put unless the plan writes the new form.
- Nothing is drawn without a source (the card's "no invented furniture, no invented doors").

That splits the gaps three ways. A change to `finish` (what it writes into the source) moves no
compiled byte of the corpus, because the corpus files are compiled as written; it moves only
`finish()` results, which `test/finish-corpus-laws.test.ts` checks as laws (fixpoint, never
worse), not as goldens. A change to what `compile()` draws by default moves the SVG of every plan
it touches and needs the owner's decision on the goldens. A new statement is opt-in and moves
nothing until a plan writes it.

## 4. Candidate changes

Each row says what moves. "Corpus SVG" means the compiled examples. None of these is done in
this card.

| # | Change | Kind | Corpus SVG | `describe`/`lint` | `finish()` results | Verdict |
|---|---|---|---|---|---|---|
| C1 | Furnish a kitchen under `walls from rooms` by writing `against <room>.<edge> offset <mm>` when the wall behind has no id | `finish` | 0 | 0 | moves for plans with an unfurnished kitchen beside derived walls | **Default.** Checked by hand: four kitchen pieces written as `against r_living.left offset …` compile with no diagnostic on `bare.arch`, and `describe --select furniture` reports `relation: "against r_living.left offset 7400"`. The form landed in #1301, after ADR 0025 chose `against wall … offset`; the ADR's rule 5 needs an amendment. |
| C2 | Add an `entry` row to the furnish table (`coat_rack`, `shoe_cabinet`) | `finish` | 0 | 0 | moves for plans with an empty `entry` room | **Default, after the owner reads it.** It answers the review's "no place for coats". ADR 0025 rule 4 keeps the table to dwelling rooms; an entry is one. `docs/furniture.md` prints the table and a test holds the two together. |
| C3 | Add a `utility` row (washer) | `finish` | 0 | 0 | — | **No.** ADR 0025 rule 4: "`utility` has no row: the tag does not say laundry, and a plant room carries it too." The skill's step 3 already asks the model to place laundry or report it. |
| C4 | A sheet frame line when `paper` is written | drawing | moves every file with `paper` (45 of 62) if default | 0 (no fit verdict changes: the frame is the sheet edge) | 0 | **Option only; already carded as DS18** (`docs/plans/drawing-set/cards.md`: `frame`, opt-in, because a default moves every `paper` golden; GB/T 50001 figures read before they are written). As a default it re-baselines 45 goldens. As an opt-in it is a new form with its own byte-identity law and costs spec bytes (`spec.llm.md` is near its 30,000-unit cap; RM9.17). |
| C5 | Default floor hatch by use (tile in `bath`/`wc`, for example) | drawing | moves every file with a wet room and no `floor` | 0 | 0 | **No.** A use does not say the finish; drawing one invents a material. `floor` stays authored, and `legend` lists it. |
| C6 | `finish` writes `floor` by use | `finish` | 0 | 0 | moves | **No**, for the same reason as C5. |
| C7 | `legend all` (with fixtures) instead of `legend` from `finish` | `finish` | 0 | 0 | moves every plan `finish` gives a legend | **Not now.** It lengthens the legend on every sheet; nothing in the review asks for fixture names. |
| C8 | Skill description names `finish` ("…and runs `archlang finish` to add furniture, dimensions, a room schedule and a title block") | skill prose | 0 | 0 | 0 | **Optional.** The steps already run it; the description is copied into three integration files and a plugin listing, so a change there is a release item. |

The north arrow, scale bar, poché and room labels need no change. Furniture in a `hall`, and
any symbol in a room whose use the table does not cover, stays the author's: `finish` reports
the room as `outside-table` and leaves it empty.

## 5. Recommendation

1. Card C1 as a `finish` fix with an ADR 0025 amendment. It closes the one gap where the
   recommended authoring path produces an unfurnished kitchen. Proof: a red-then-green
   `finish` test on a `walls from rooms` kitchen, the finish laws over the corpus, and corpus
   SVG, `describe()` and `lint()` hashes unchanged.
2. C2: decided by owner-delegated ruling RM-D199 (`../rulings.md` §6.83): no `entry` row: the corpus
   tags clinic, office and school entrances `entry`, so the tag does not say dwelling (ADR 0025
   rule 4, as for `utility`).
3. Leave C4 to DS18, and record C3, C5 and C6 as "not drawn without a source".

## Cross-references

- RM9.34 (`sheet-layout.md` in this folder, when it lands): two storeys per sheet, free
  leaders, sheet break lines, louvred walls.
- `docs/furniture.md` § Furnishing empty rooms: the furnish table this note reads.
- ADR 0024 (finish as an explicit transform) and ADR 0025 (furnish as an explicit transform).
