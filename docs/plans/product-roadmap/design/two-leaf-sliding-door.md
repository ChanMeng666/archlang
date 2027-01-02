# Two-leaf sliding doors (RM9.144)

This note is in English for the contributor who asked in [issue #1605](https://github.com/ChanMeng666/archlang/issues/1605). Card RM9.144 (`../cards.md`), ruling RM-D243. A design note only: it changes no source byte. Baseline `main` `b8c5c6ff2`.

## Today

- `sliding` draws two **bypass** panels on two tracks inside the wall, each 55 % of `width`; the moving one parks over the fixed one (`src/elements/door-panels.ts`; language reference § Door kinds). Lint reads its whole `width` as passable. Only the 3D preview builds it as one closed leaf.
- `barn` is one panel hung on the `swing` face from a dashed top track that overruns the far jamb by `width`. `pocket` is one panel sliding into a dashed cavity inside the wall, and `W_POCKET_RUN` measures the wall past the slide-side jamb.
- The issue's door (two 1000 mm leaves parked on the wall face either side of a 2000 mm opening) is a surface-hung pair: a `barn` door with two leaves. Its in-wall twin is a pocket pair.
- Two 1000 mm `barn` doors side by side do not model it: `archlang lint` reports `W_OPENING_OVERLAP` (a 0 mm pier) and `describe()` lists two 1000 mm doorways, not one of 2000 mm (checked on the baseline).

**Since RM9.949.** Lint and `describe()` read half the `width` of a `sliding` door, as they do for
`glazed_sliding`: one of the two panels always stands in the doorway. A `barn` or `pocket` door, with one
leaf or `slide both`, still keeps its whole `width`.

## Options

| Label | Form | Spec units |
|---|---|---|
| **A. `slide both`** (recommended) | a third `slide` value on `barn` and `pocket`: two leaves of `width/2`, one parking past each jamb | +24 |
| B. New kind | `door biparting …`: a surface pair, `swing` picks the face | +90 |
| C. No syntax | two doors side by side | 0, but the facts above are wrong |

A reuses each kind's own leaf, face (`swing`) and pocket rule at half width. No kind joins the `DoorKind` union, so no new arm in every exhaustive switch, the Scene3D schema, the schedule's TYPE or the OpenPlan3D import map. B covers only the face pair; the pocket pair would need a second kind.

## Grammar (A)

`door [id=…] barn|pocket <placement> width <mm> slide both [swing …] [open <0..1>]`

- `DOOR_ENUMS.slide` becomes `["left", "right", "both"]`; `both` joins `KEYWORDS.enum` (`test/door-enums.test.ts`).
- Legal on `barn` and `pocket`. On `sliding` and `glazed_sliding` (bypass panels never leave the reveal) and `bifold` it is `E_DOOR_KIND_CLAUSE` at `both`, the hint naming `barn` (on a face) and `pocket` (in the wall); no machine fix, since the kind is the author's choice.
- `open` moves each leaf by that fraction of its own travel, `width/2`.

## Drawing

Each leaf is the kind's one-leaf drawing for a door of `width/2` centred `width/4` off the door's centre, sliding away from it:

- `barn … slide both`: one dashed top track on the `swing` face from `at − width` to `at + width` (each jamb plus one leaf), then two panels of `0.55 · width`.
- `pocket … slide both`: a dashed cavity pair `width/2` long past each jamb, and two panels.

Nodes: cover + track + 2 panels = 4 for a barn pair; cover + 4 cavity lines + 2 panels = 7 for a pocket pair. `drawCost` becomes `(d) => (d.slide === "both" ? 7 : 5)`. Every point is `at ± k · width` with `k ≤ 1`, inside a one-leaf barn's reach (`1.5 · width`), so `measures()` needs nothing new.

**As built (#1783).** The barn track is drawn as two lines that meet at the centre, so its dashes mirror: 5 nodes, not 4. Each `0.55 · width` panel keeps its extra length at the jamb: with the panels centred on their leaves, the closed pair overlapped at the centre and the panel painted last gave the drawing a hand.
So a barn panel's outer end reaches `1.05 · width` from the door's centre at `open 1`, not `k ≤ 1`: `0.05 · width`
past its track. A one-leaf barn reaches `1.55 · width`, not the `1.5` above. The schedule's tag placing keeps clear
of both (card RM9.276).

**No handedness.** Both pairs are symmetric about the door's centre line. A pocket pair is also symmetric across the wall line, so its symmetry record (`doorRec`, `src/analyze/symmetry.ts`) is the unordered jambs. A barn pair is handed only by its face, the `head` record `double` uses. The record's label gains ` slide=both`, so neither pair matches a one-way door. Test with the pairing trick of `test/glyph-chirality.test.ts`: a symmetric box placed plain and `mirror x` draws byte-identical SVG for both pairs, and `mirror y` changes only a barn pair's face.

**As built.** The mirrored pair draws the same marks, not the same bytes: the two leaves come in the wall's order,
which the mirror reverses, and so do a panel's corners. The test compares the marks as a set. The order shows nothing, because
no leaf crosses the centre line.

## Facts and checks

- `describe()`: a door gains `slide: "both"` only when written; otherwise the key is absent. `width` stays the structural opening, one doorway, the same access graph.
- Passable width: both leaves park clear, so lint keeps reading the whole `width` for `barn` and `pocket` (`activeLeafWidth`, `src/analyze/connectors.ts`). Nothing changes there.
- `W_POCKET_RUN`, on each side, for a leaf of `width/2`: it needs `width/2 + max(pocketRunClearanceMm, 5 % of width/2)` past each jamb, truncated at other openings as today. There is one warning per short side, naming the side. There is no `slide` reversal fix, because both sides are needed. The hints are to move the door, lengthen the wall, or use one leaf.
- Unchanged: `W_DOOR_NEAR_CORNER`, `E_OPENING_NIB`, the schedule and the legend (TYPE stays `barn`/`pocket`). Plan JSON's `slide` enum widens by `both` (additive; run `node scripts/compat-check.mjs`).

## 3D and RM9.145

RM9.145 (the contributor's 3D PR) parks a barn pair's leaves on the `swing` face beside each jamb, and a pocket pair's inside the wall (hidden). The Scene3D opening carries two `leaves`, as for `double`. **Finding for RM9.145:** in the plan a `sliding` door is a bypass pair that stays in the reveal. A `sliding` leaf parked on the wall face would show something the plan does not. The face-parked leaf is `barn`, as the issue's own door is. So RM9.145 should park `barn` on its face and `pocket` in its wall, and keep a `sliding` door's moving panel over its fixed one.

## Spec bytes

The cap is `renderLlmSpec().length < 30_000` UTF-16 units (`test/llm-spec-drift.test.ts`). On the baseline the render is 29,995, so 4 units are free. No open PR touches `spec.llm.md`, `scripts/gen-llm-spec.ts`, `src/grammar/tokens.ts` or `examples/`. Each figure below is the rendered spec with the edit applied.

New text (+24):

1. `[slide left|right]` → `[slide left|right|both]` (+5, interpolated from `DOOR_ENUMS`).
2. "`double` = two leaves of width/2, one per jamb." → "`double`, or barn/pocket `slide both` = two leaves of width/2, one per jamb." (+29)
3. "A `pocket` needs its own width + clearance of wall past the slide-side jamb, or W_POCKET_RUN." → "A `pocket` leaf needs its width + clearance of wall past its jamb, or W_POCKET_RUN." (−10: one sentence for one leaf or two). Without it, A costs +34.

Cuts, each derivable from the syntax line it sits on:

- **C1**, door line, ". No `sill`" (−11). The door syntax lists every clause a door takes, and `sill` is not one; the parser refuses it (`door … sill 100` is `E_PARSE` "Unknown statement").
- **C2**, opening line, "; no `sill`" (−11): the same proof.

Result: 29,995 + 24 − 22 = 29,997, so 2 units stay free and no raise is needed. With RM9.140 and RM9.146 applied too, the render ends at 29,986 ([roof window](roof-window.md#spec-bytes)). B would cost +90: the kind (+10), a clause group "biparting: swing open" (+23) and its meaning (+57). After C1 and C2 that leaves a gap of 64.

## Byte identity

`test/slide-both-byte-identity.test.ts` pins `allStoreysDigestWithDiagnostics` over every plan in `examples/`, `test/fixtures/` and the digest tables' inline plans that writes no `slide both`. Its baseline is `main`'s `src/` run with the test's own digest body (the pattern of `test/double-door-byte-identity.test.ts`). The new arms are reachable only from the word `both`. C1 and C2 move `spec.llm.md` alone.

**As built.** The test pins fewer plans than that: those directly in `examples/` and `test/fixtures/`, and those in
their subfolders that write `slide`. It pins none of the digest tables' inline plans.

## Who does what

**The contributor's PR:** the token, the resolver's legality check, the `door-panels.ts` arms, `drawCost`, `W_POCKET_RUN` on both sides, the symmetry record, the `describe()` field, Plan JSON, the error-catalog text, the language reference's door kinds, the generated files (`npm run gen:all`) and the tests below.

**We keep:** the spec text and cuts, in one maintainer PR before theirs (the cloud lane holds `spec.llm.md`), the owner's sign-off, review and the baseline check.

Acceptance tests:

1. `barn … width 2000 slide both swing in` and `pocket … slide both` draw the nodes above at `open 0`, `0.5` and `1`, asserted by coordinate.
2. `slide both` on `sliding`, `glazed_sliding` or `bifold` is `E_DOOR_KIND_CLAUSE` with its span on `both`.
3. A pocket pair with one short side warns once and names that side; with both short, it warns twice. The issue's 2000 mm door in a long wall gives no warning.
4. `describe()` has `slide: "both"` and one 2000 mm doorway, and `W_DOOR_CLEARANCE` reads 2000.
5. The mirror pairing test above. The symmetry fact's `hand` does not move.
6. The byte-identity law. `test/spec-forms.test.ts` exercises `slide both` and its refusal. The formatter and Plan JSON round-trip it.

## Owner decisions (RM-D246, RM-D249)

1. Option A, `slide both` on `barn` and `pocket`.
2. Cuts C1 and C2 and the reworded pocket sentence are approved.
3. `bifold` does not take `slide both` now.
4. RM9.145 parks `barn` leaves on their face and `pocket` leaves inside the wall; `sliding` stays as the plan draws it.
