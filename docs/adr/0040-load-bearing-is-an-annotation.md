# 40. `load_bearing` on a wall is an annotation, drawn as a core band

- **Status:** Accepted 2026-12-25. It records the owner's approval of a plain annotation for
  load-bearing walls and the design answers that approval left open, which the owner delegated.
- **Date:** 2026-12
- **Relates to:** [ADR 0005](0005-no-invisible-architect.md) (the compiler does not decide the plan
  for the author), [ADR 0022](0022-exact-decisions-and-bounded-input.md) (counted budgets),
  [ADR 0028](0028-rooms-primary-derived-walls.md) (derived walls). No earlier ADR is changed.
- **Scope:** the `wall` statement's head (`src/elements/wall.ts`), the core band
  (`src/elements/wall-core-band.ts`), the legend (`src/sheet-tables.ts`) and the DXF export's option
  (`src/export/dxf.ts`). `describe()`, `lint()`, `keep` and Plan JSON's fields are unchanged.

## Context

Walls in ArchLang have no structural attribute, and nothing checks what a wall carries (an iron law
of the project). Authors still want to show which walls they consider load-bearing, as other plan tools do. The
owner approved one exception: a marker that only changes how the wall is drawn, the legend, and
optionally the wall's DXF layer.

## Decision

1. **One bare word, `load_bearing`, on a `wall`.** It may stand between the head clauses
   (`material`, `height`, `status`, `retaining`), before the first or after the last, once. A second one is `E_DUP_CLAUSE`. A slip from
   the word gets a did-you-mean with a fix; `load-bearing` and `load bearing` are refused with the
   spelling to write. No other tag (`shear`, `fire-rated`) is accepted or suggested.
2. **Not on `walls from rooms`.** That statement derives one ring and one partition per shared edge,
   and its walls have no handle an author can name a face by. A flag on the statement would mark
   every derived wall, partitions included, which is rarely what the author means. Until a way to
   name one derived face exists, an author who wants the annotation writes that wall as a `wall`
   (by points, `between` or `around`).
3. **Drawn as a core band.** Along the wall's centreline the drawing lays a casing 0.6 of the
   thickness wide in the paper colour and a core 0.28 wide in the wall pen. Three variants were
   drawn and compared at full size and reduced to 420 px:
   - a core alone vanishes on a `status new` wall, which is already solid in the wall pen;
   - a row of dashes reads as demolition, which the drawing already shows dashed, and turns to noise
     when reduced;
   - the cased core reads on a hatched wall (a dark core in a clear channel) and on a new wall (a
     light channel with a dark core).
   The band is the walls' own geometry, narrower: the same walls the faces are drawn from (new and
   existing ones jointed as the faces are), laid by the same band and arc code and cut by the same
   cuts, every wall's openings included. Where a wall's end has a face of its own, at a corner with
   any wall, annotated or not, the band's end is that face drawn in toward the end's point by the
   band's share of the thickness; an end the wall caps square, the band caps square. So it turns
   corners, follows arcs as arcs and stops at jambs exactly where the wall does, and every point of
   it lies inside that wall's fill. It is an overlay: the walls' own fill, joints and faces are
   what they were, so the annotation cannot move a junction or a measured face.
   A `status demolish` wall draws the core alone (a casing would cut a white strip through a floor
   finish), and it is painted before every wall: a wall that stands on the same line covers it, so
   the drawing never shows a mark on a wall the author did not annotate.
4. **The legend row says what it is.** With a `legend` and a marked wall, one row follows
   `demolished` and `new`: `load-bearing (annotation only)`, reworded by `sheet text
   { load_bearing "…" }`.
5. **DXF: off by default, on by an export option.** `toDxf(scene)` writes a marked plan as it writes
   the unmarked one, on the same layers; the band is not written, since a file shows the annotation
   by layer. `toDxf(scene, { loadBearingLayer: true })` files each marked wall on `A-WALL-LOAD`, or
   `A-WALL-LOAD-NEWW` / `A-WALL-LOAD-DEMO` beside a `status`, each declared only when used. The
   layer names say `LOAD` and no more: the name does not carry the word "annotation", so the DXF
   documentation states that the layer records the author's annotation and is no structural
   finding. The option is the library's; the CLI and the playground do not pass it.
6. **Nothing reads it.** `describe()` does not list it, no lint rule or `keep` reads it, and nothing
   is reported for demolishing a marked wall or for a marked wall with no wall under it. `impact`
   names `wall.load_bearing` in `not_read`; a lock on the wall reports the word added or removed.
   Plan JSON has no field for it and reports `wall load_bearing` under `dropped`.

## Consequences

- A plan that does not write the word is unchanged to the byte: SVG, PDF, DXF, `describe()`,
  `lint()` and `compile().diagnostics` (`test/load-bearing-byte-identity.test.ts`). A parse error at a
  wall's head now lists `load_bearing` among the words the position takes.
- The word is an author's note. Documentation and the legend row say "annotation" and make no
  statement about structure, compliance or whether a wall may be removed.
- The band is two more joins of the annotated walls (one for a demolished set), counted by the
  drawing meter with the walls' own join. A plan close to that limit can pass it by adding the
  word, and is then refused with `E_DRAWING_LIMIT`.
- A marked wall that ends on another wall's centreline carries its band to that point, half the
  other wall's thickness into it, and its end is capped square as a wall's is. Where a new and an
  existing wall are jointed (a square T, or in line), each band stops short of the joint by the
  part of the wall's cap it does not have, so two annotated walls of different status show a gap
  in the band there.
