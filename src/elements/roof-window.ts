/**
 * `roof_window [id=…] at (x,y) width <mm> length <mm> [roof <id>] [status existing|demolish|new]` — a
 * window in a declared roof plane (card RM9.146, `docs/plans/product-roadmap/design/roof-window.md`, option A).
 *
 * ## Where it sits
 *
 * `at` is the window's centre in plan. Its host is a `roof` of the same storey with declared planes
 * (`ridge`, `rise` or `edges`, `RRoof.surfaces`): the one named by `roof <id>`, or, when none is
 * named, the one roof whose declared exterior face contains `at`. No such roof, two of them, or a
 * named roof without planes is `E_ROOF_WINDOW_HOST`. A `status demolish` window sits in the `status
 * demolish` roof over it, else in a roof that stays, never in a `new` one; any other window keeps off a
 * `demolish` roof. The face is the exterior plane under `at`;
 * `width` runs along the plane's level line and `length` up the slope, as true length in the plane
 * (a maker's 780 × 1180 is `width 780 length 1180`), so the plan footprint is the rectangle
 * `width × length · cos(pitch)` centred on `at`. A footprint not inside that one face (it crosses
 * a ridge, hip or joined valley, or leaves the outline), or a `width` or `length` that is not positive, is
 * `E_ROOF_WINDOW_FACE`, and so is one where a wall dormer (`RRoof.dormers`) has taken the face away: a dormer's own
 * roof takes no window yet.
 *
 * ## What it draws and reports
 *
 * The footprint as one thin dashed rectangle on the roof's layer (`A-ROOF`), like the eaves line:
 * above the cut plane, skipped by the label placer. It has no hand. Its sill and head are the
 * plane's height at its lower and upper edge, `z(at) ∓ (length / 2) · sin(pitch)`, reported by
 * `describe().roof_windows[]` behind the heights gate a door's `head` uses. It moves no clear
 * height: the window lies in the exterior plane and the lining is read as before. The daylight rules
 * count it as a window of the room under it (`src/analyze/daylight.ts`); it has no
 * `schedule openings` row.
 *
 * `at` and `width` snap to the plan's `grid`, as a window's do; `length` is measured up the slope, not in
 * plan, so it stays as written.
 *
 * Step meter (`chargeSteps`): one step per window, plus {@link PASSES} reads of every roof outline and
 * face of the storey at `RING_READS_PER_STEP`, charged before the search. After placement the storey checks
 * the remaining exposed faces once under the same meter (checkRoofWindows in roof-valleys.ts).
 */

import type { Point, RoofWindowNode } from "../ast.js";
import type { RRoofWindow } from "../ir.js";
import type { ElementDef, ParseCtx, RenderCtx } from "../registry.js";
import type { SceneNode } from "../scene.js";
import { weightWidth } from "../scene.js";
import { dashedPattern } from "./glyph-lib.js";
import { ROOF_LAYER } from "./roof.js";
import { parseRoofWindow, resolveRoofWindow, transformRoofWindow } from "./roof-window-body.js";

export const roofWindow: ElementDef = {
  kind: "roof_window",
  keyword: "roof_window",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},

  /**
   * `roof_window` starts a statement only before `at` or `id=`: `let roof_window = 1`, `room
   * id=roof_window` and a component of that name keep parsing as they did.
   */
  contextual(ctx: ParseCtx): boolean {
    const next = ctx.peek(1);
    if (next.type !== "ident") return false;
    if (next.value === "at") return true;
    return next.value === "id" && ctx.peek(2).type === "equals";
  },

  parse: parseRoofWindow,

  idPrefix: () => "roof_window",

  resolve: (node, ctx) => resolveRoofWindow(node as RoofWindowNode, ctx),

  /** Its footprint's four corners, inside the roof's outline. */
  bounds(resolved): Point[] {
    return (resolved as RRoofWindow).footprint.map((p) => ({ ...p }));
  },

  /** At most 1 primitive (the drawing budget, `MAX_DRAW_UNITS`): its dashed footprint. */
  drawCost: (resolved) => ((resolved as RRoofWindow).footprint.length > 0 ? 1 : 0),

  render(resolved, ctx: RenderCtx): SceneNode[] {
    const r = resolved as RRoofWindow;
    if (r.footprint.length === 0) return [];
    const { theme, sizes } = ctx;
    return [
      {
        layer: "annotations",
        layerName: ROOF_LAYER,
        prim: { t: "polygon", pts: r.footprint.map((p) => ({ ...p })) },
        // The roof's own convention: a thin dashed line that names its type AND carries its dash.
        lineType: "dashed",
        lineWeight: "thin",
        paint: {
          fill: "none",
          stroke: theme.annotationMuted,
          width: weightWidth("thin", sizes),
          dash: dashedPattern(sizes),
        },
      },
    ];
  },

  /** The frame's action: the centre and the footprint ride through; the host's id is namespaced. */
  transform: (resolved, t) => transformRoofWindow(resolved as RRoofWindow, t),
};
