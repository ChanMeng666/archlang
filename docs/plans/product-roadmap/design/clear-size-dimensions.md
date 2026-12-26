# Drawing a room's clear size, and two gaps in the GBNF

Card RM9.585 (backlog U.9). A design note only: it changes no language form and no drawing.
Behaviour below was read from `main` at `995090aa` with the built CLI and the GBNF recogniser of
`test/gbnf-drift.test.ts`.

## 1. What a sheet says today

Two rooms, exterior walls 200 mm and a 100 mm partition, room outlines 4300 × 4000 and 3700 × 4000:

| Source | Living | Bedroom | Measured |
|---|---|---|---|
| `dims auto rooms` | 4300 | 3700 | centreline to centreline |
| `dims auto walls` | **4150** × **3800** | **3550** × 3800 | face to face, in the chain `200 · 4150 · 100 · 3550 · 200` |
| `net_area_m2` | 15.77 | 13.49 | floor no wall stands on (ADR 0027) |

So the clear size is already drawn wherever a facade's walls chain passes the room. What no form
draws is the clear size of a room that no facade reads (an inner bathroom), or a size written in the
room itself, where someone standing in it with a tape looks.

## 2. Which face, and how it relates to the area

- **To the faces of the walls as drawn**: half of each wall's own thickness in from its centreline, the
  faces `clearSpan` (`src/keep.ts`) reads for `keep min clear` and the intent's `clearSpanMm`. One reader,
  so the drawing, the keep and the brief cannot disagree. Plaster, tiles and skirting are not modelled,
  so the figure is to the structure as drawn, and the reference must say so.
- **Not a second area.** Width × depth equals the net area only in a rectangle with a wall along each
  whole side and nothing else standing on the floor: 4.150 × 3.800 = 15.77. A nib, a column's wall or a
  thicker return makes them differ, and the net area is right. No total is ever formed from the two sizes.
- **Omitted, never guessed**, wherever `storeyClearSpans` (`src/clear-spans.ts`) already refuses: a circle
  or polygon room, a side with no wall, a wall that stops part way, a curved or sloped wall that meets the
  room. An L-shaped room has no one width; its box is not one.
- `room … clear <W>x<D>` (ADR 0039) is input. A drawn figure would read the walls and not echo that
  clause, so a wrong `faces` word shows as a different number.

## 3. The forms

| Form | For | Against |
|---|---|---|
| A. `dims auto <mode> clear`, dimension lines in each room | the card's wording; needs no new statement | the reference promises that no chain is drawn inside the building; two lines and two figures in every room compete with furniture, labels and `W_ANNOTATION_OVERLAP`; `clear` would mean input on a room, a measurement on `dim` and a mode here |
| B. One more line in the room's stamp, `4150 × 3800`, under the area | one text per room; the label placer already moves and shrinks the stamp as a block | needs a switch, and every room's stamp gets taller, so labels move in plans that turn it on |
| C. Two columns in `schedule rooms` | no ink on the plan, reads well for an inner room | not where the reader stands; the table grows wider |

Cost of A or B: the parser, `arch fmt`, Plan JSON (an optional field), the GBNF, the language server, the
spec (its cap has little headroom, so the words are paid for by cuts), a byte-identity law over every plan
that does not opt in, and `drawCost` and `bounds()` for the new text. The work grows with rooms × walls of a
storey and is already charged by `clearSpan`. `dims auto rooms clear` is a parse error today, so the
clause would take no program's meaning away if it is read on the line of `dims auto` only and never before `=` or `(`.

**Recommendation: do not build A. Keep U.9 open for B, and build it when someone asks for it.** The chain
of `dims auto walls` gives the figure for most rooms now, and a hand `dim clear` gives it for the rest.
Meanwhile a sentence in the reference under U.9 could point at both.

## 4. The GBNF

Checked by running each snippet through the grammar and through the parser:

| Snippet | Grammar | Parser |
|---|---|---|
| `route ped (0,0) (100,100)`, with or without `id=` and `label` | refuses | accepts |
| `show route ped` | refuses | accepts |
| `roof_window at (2000,1200) width 780 length 1180 roof overhang 400 ridge x pitch 37` on one line | accepts | `E_PARSE` |
| the same, with `roof overhang …` on the next line | accepts | accepts |

**`route`.** This breaks the grammar's own promise never to refuse a valid plan. No file of `examples/`
draws a route, which is why the drift test is green. The fix changes only `scripts/gen-gbnf.ts`: one rule for the
statement built from `ROUTE_KINDS`, one for `show route`, and rows in the agreement corpus. The language
does not change. **Recommended, as a card of its own**, separate from section 3.

**`roof` after a roof window.** On the window's line, `roof` is the clause that names the host, so `overhang`
is read as an id and the rest of the line is an error. The grammar reads the same text as two statements,
since it lets any two share a line. Three ways to close it:

1. Require a line break before a `roof` statement in the grammar. The grammar has no "statement ends here"
   token, and `… pitch 37 roof_window …` on one line is valid, so this refuses plans that parse.
2. Drop the bare `roof <id>` clause, or respell it (`on roof_1`). It is a break for every plan that writes it, for
   a case only one-line sources meet.
3. Refuse `overhang` and `polygon` as the clause's id and read them as a new statement. It takes no working plan
   away, since no roof can have either id and resolve refuses them, but it is a parser rule for one pair of words.

**Recommendation: leave it.** The grammar is documented as wider than the parser in spacing, the error names
the place, and a model that writes one statement a line never meets it. If it is ever reopened, take the third.
