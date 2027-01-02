/**
 * `roof overhang <mm> [verge <mm>] [wall <id>]` — or `roof polygon (x,y) (x,y) (x,y) …` — the eaves
 * projection line.
 *
 * ## What it is, and what it deliberately is not
 *
 * A roof here is ONE dashed outline on the annotation layer: the line a plan draws to say
 * "this much oversails the walls". The outline is drawing-only, by decision and not by
 * omission — there is no `describe()` key, no lint rule, no Plan JSON projection and no
 * schedule row, because a plan view of an overhang carries no pitch, no ridge, no fall and
 * no gutter line, so a `roof` that appeared in `describe()` would invite a reader to compute
 * a roof area from a horizontal projection. The one thing it DOES join is {@link ElementDef.bounds}, which is
 * correct and load-bearing: an overhang is part of the drawing's extent, so the page has to
 * contain it. On a `paper` plan the auto-fit scale is still chosen on the building's outer
 * wall faces (`chooseScaleDenominator`, `src/sheet.ts`), and `W_DRAWING_OVERFLOW` reports
 * eaves that then do not fit the sheet.
 *
 * ## The two spellings
 *
 * The `polygon` form takes its ring verbatim, implicitly closed — the roof whose edge is
 * not the building's (a hip cut back over a terrace, a porch canopy, a monopitch that
 * oversails one facade only).
 *
 * The `overhang` sugar derives that same ring from a CLOSED wall ring, which is the
 * common case and the one nobody should be re-typing: it pushes each face out
 * `thickness/2 + overhang` along that face's own **outward normal** and re-corners by
 * exact line–line intersection (a mitre). Closed form at any angle — no tolerance loop, no
 * trig beyond the two hypotenuses that normalise a direction — so an oblique or a hexagonal
 * plan gets a true parallel outline rather than a fitted approximation. Collinear
 * neighbours merge (`effectiveVertices`), because two offset faces that were straight
 * through are still straight through and a vertex between them is not a corner.
 *
 * ## Refuse, never approximate
 *
 * An `arc` edge is `E_ROOF_CURVED`: offsetting a curve is a different construction
 * (concentric radii, and a whole second set of corner cases where the offset radius goes
 * through zero), and faceting it would put a 48-gon in the one place a reader is entitled
 * to read a true parallel. A ring whose offset crosses itself is `E_ROOF_SELF_INTERSECT`:
 * a 900 mm overhang on a 600 mm-wide light well eats the well, and the honest answer is
 * that the shape is not a simple polygon rather than a self-overlapping outline drawn
 * anyway. Both follow the `room polygon` precedent.
 *
 * ## Declared planes (data only)
 *
 * A trailing `ridge x|y` (gable) or `rise up|down|left|right` (mono-pitch), then
 * `pitch <deg> [eaves <mm>] [ceiling <mm> [slope <rise/run>] [flat <mm>]]`, records `RRoof.surfaces`: each plane's
 * rectangle, its corner heights, its datum (height and the line it is measured on) and that
 * datum's source. It draws nothing, joins no `describe()` height, and moves no byte of the outline;
 * two lint rules read it: against each opening's written head (`src/lint/rules/opening-head.ts`), and against
 * another roof on the same ring (`src/lint/rules/roof-conflict.ts`). Only an axis-aligned rectangle takes planes (`E_ROOF_PITCH`
 * otherwise, and for a pitch outside (0, 90)); `ceiling` needs the wall of the `overhang`
 * form (`E_ROOF_CEILING`). The clauses are read only on the roof's line and never before `=` or `(`.
 * Step meter: one step per roof that declares planes, charged before its work (a pass over the
 * outline's vertices, then at most five four-corner patches). A derived height over 100 m or under −100 m (terrain's
 * lower bound) is `E_HEIGHT_RANGE` at the `pitch` (a lining's own rise, at its `slope`); a clause's own refusal points at that clause; a ring stays in its corner order under a `place` frame.
 *
 * ## A flat roof's height
 *
 * `eaves <mm>` straight after either outline, with no pitch (card RM9.464, RM-D416), is the height of the level roof's
 * top: `RRoof.eaves`, and no `surfaces`, so a reader that asks for planes finds none. It draws nothing and joins no
 * measurement; `diffPlans` and the 3D preview read it.
 *
 * ## Wall dormers
 *
 * `dormer <side> <from> <to> eaves <mm> pitch <deg> [ceiling <mm>]` after a `ridge`'s values, any number of them:
 * `RRoof.dormers` (`src/elements/roof-dormers.ts`, `E_ROOF_DORMER`). They draw nothing, and `surfaces` stays as declared.
 *
 * ## Faces by edge
 *
 * `roof … edges eave|verge|wall… pitch <deg> [eaves <mm>]` names each outline edge, one word
 * per polygon point or wall segment: an `eave` carries a face rising inward at `pitch` from `eaves`, a `verge` (gable or
 * open side) and a `wall` (where the roof meets a wall) carry none. The faces are `RRoof.surfaces` of kind
 * `roof` (`src/elements/roof-edges.ts`: hips only; a valley, an eave behind another's line or a face in
 * pieces is `E_ROOF_EDGES`). Unlike the rectangle's planes these draw: every segment two faces share
 * (`RRoof.hips`) is dashed and thin like the outline (design H1), outline geometry that depends on no
 * pitch and no height. A roof without `edges` draws byte for byte as before.
 *
 * What reads and works all of this out is `src/elements/roof-body.ts`.
 */

import type { Point, RoofNode } from "../ast.js";
import type { RRoof } from "../ir.js";
import type { ElementDef, RenderCtx } from "../registry.js";
import type { RenderSizes, SceneNode } from "../scene.js";
import { weightWidth } from "../scene.js";
import type { Theme } from "../theme.js";
import { dashedPattern } from "./glyph-lib.js";
import { parseRoof, resolveRoof, settleRoof, transformRoof } from "./roof-body.js";

/**
 * The CAD layer a roof projection lands on.
 *
 * Exported because `src/label-placement.ts` must skip it. Every other node on a drawn pass
 * is an obstacle a room name may not sit under, and that rule is right for furniture, door
 * leaves and dimension numbers — but a roof outline ENCLOSES the whole building, so its
 * bounding box buries every label in the plan and the relocation pass would shove all of
 * them at once. One name, read in both places, rather than a string typed twice.
 */
export const ROOF_LAYER = "A-ROOF";

/**
 * One dashed line of a roof: its outline, a hip, or the ridge `src/overlays/headroom.ts` draws. The fields
 * keep the order the outline's always had (the Scene is hashed as JSON).
 */
export const roofLine = (prim: SceneNode["prim"], theme: Theme, sizes: RenderSizes): SceneNode => ({
  layer: "annotations",
  layerName: ROOF_LAYER,
  prim,
  // The long-dash convention `glyph-lib.ts` documents: name the line type, which the
  // backends follow, AND hand the same pattern as a raw `dash`.
  lineType: "dashed",
  lineWeight: "thin",
  paint: {
    fill: "none",
    stroke: theme.annotationMuted,
    width: weightWidth("thin", sizes),
    dash: dashedPattern(sizes),
  },
});

export const roof: ElementDef = {
  kind: "roof",
  keyword: "roof",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},

  parse: parseRoof,

  idPrefix: () => "roof",

  resolve: (node, ctx) => resolveRoof(node as RoofNode, ctx),

  settle: (resolved) => settleRoof(resolved as RRoof),

  bounds(resolved): Point[] {
    return (resolved as RRoof).ring.map((p) => ({ ...p }));
  },

  /** The declared planes' heights: their coordinates lie inside the outline {@link bounds} lists. */
  measures: (r) =>
    [...((r as RRoof).surfaces ?? []), ...((r as RRoof).dormers ?? []).flatMap((d) => d.surfaces)].flatMap((s) => s.z),

  /** At most 1 primitive (the drawing budget, `MAX_DRAW_UNITS`) for its dashed outline, plus one per hip (`edges`). */
  drawCost: (r) => 1 + ((r as RRoof).hips?.length ?? 0),

  render(resolved, ctx: RenderCtx): SceneNode[] {
    const r = resolved as RRoof;
    if (r.ring.length < 3) return [];
    const { theme, sizes } = ctx;
    const dashed = (prim: SceneNode["prim"]) => roofLine(prim, theme, sizes);
    return [
      dashed({ t: "polygon", pts: r.ring.map((p) => ({ ...p })) }),
      // The hips of `edges` (RM9.140, H1): outline geometry, the bisectors the author chose by writing
      // `edges`, which depend on no pitch and no height, so drawing them draws no height (RM-D188).
      ...(r.hips ?? []).map(([a, b]) => dashed({ t: "line", a: { ...a }, b: { ...b } })),
    ];
  },

  /** The frame's action on a roof (`frame.ts`'s `transformElement` calls this). */
  transform: (resolved, t) => transformRoof(resolved as RRoof, t),
};
