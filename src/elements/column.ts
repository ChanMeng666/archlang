/**
 * `column [id=] at (x,y) size WxH` — a solid structural column.
 *
 * This module is the extensibility proof for the registry: a brand-new
 * element type added as ONE file + one entry in `BUILTIN_DEFS` (`defs.ts`), with
 * no edits to the parser, resolver, or renderer cores.
 */

import type { ColumnNode, Point } from "../ast.js";
import { evaluateIn } from "../evaluator.js";
import type { ElementDef, ParseCtx, RenderCtx, ResolveCtx, TransformCtx } from "../registry.js";
import type { SceneNode } from "../scene.js";
import type { RColumn } from "../ir.js";
import { rectCorners } from "../geometry.js";

export const column: ElementDef = {
  kind: "column",
  keyword: "column",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},
  doc: "A structural column: a small filled rectangle.",
  params: [
    // TOP-LEFT, not centre: `resolve`/`bounds`/`render` all lay the column out with
    // `rectCorners(at.x, at.y, w, h)`, whose first corner IS `at`. This matches a room's
    // `at` and every other rectangle in the language; the opening elements (`door`,
    // `window`, `opening`) are the ones that centre on `at`, because they sit on a wall.
    { name: "at", type: "point", doc: "Top-left corner (x, y) in mm." },
    { name: "size", type: "WxH", doc: "Width × height in mm." },
  ],

  parse(ctx: ParseCtx): ColumnNode {
    const kw = ctx.eatKeyword("column");
    const id = ctx.parseIdOpt();
    ctx.eatKeyword("at");
    const at = ctx.parsePoint();
    ctx.eatKeyword("size");
    const size = ctx.parseDimensions();
    return { kind: "column", id, at, size, line: kw.line };
  },

  idPrefix: () => "column",

  resolve(node, ctx: ResolveCtx): RColumn {
    const n = node as ColumnNode;
    const id = ctx.id;
    const at = ctx.snapPt(ctx.evalPt(n.at));
    const size = { w: ctx.snap(evaluateIn(ctx, n.size.w)), h: ctx.snap(evaluateIn(ctx, n.size.h)) };
    if (size.w <= 0 || size.h <= 0) {
      ctx.diag({
        severity: "error",
        message: `Column "${id}" must have a positive size`,
        code: "E_COLUMN_SIZE",
        span: n.span,
      });
    }
    return { kind: "column", id, at, size, span: n.span };
  },

  bounds(resolved): Point[] {
    const c = resolved as RColumn;
    return rectCorners(c.at.x, c.at.y, c.size.w, c.size.h);
  },

  /** At most 1 primitive (the drawing budget, `MAX_DRAW_UNITS`): its filled section. */
  drawCost: () => 1,

  render(resolved, ctx: RenderCtx): SceneNode[] {
    const c = resolved as RColumn;
    const { theme, sizes } = ctx;
    const pts = rectCorners(c.at.x, c.at.y, c.size.w, c.size.h);
    return [
      {
        layer: "furniture",
        // Columns share the furniture draw pass but belong on their own CAD layer.
        layerName: "A-COLS",
        prim: { t: "polygon", pts },
        paint: { fill: theme.column, stroke: theme.wallStroke, width: sizes.thin },
      },
    ];
  },
  /**
   * The frame's action on a column (`frame.ts`'s `transformElement` calls this). `at` is the
   * TOP-LEFT (see `params`), so the rectangle is re-cornered like every other top-left box.
   */
  transform(resolved, t: TransformCtx): RColumn {
    const el = resolved as RColumn;
    const { id } = t;
    const r = t.rect(el.at, el.size);
    return { ...el, id, at: r.at, size: r.size };
  },
};
