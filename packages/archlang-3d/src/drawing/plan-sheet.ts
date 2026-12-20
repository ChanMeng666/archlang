/**
 * The layout of a drawing seen from above (card DS23): the plan at a scale, a band round it for what is written
 * beside its lines, a column for the north point where there is one, and the title block under it. No ground line,
 * storey heights, level column or axis heads: those belong to a drawing with heights (`annotate.ts`).
 */
import type { Um } from "../scene3d/types.js";
import { placeRows, type TitleBlock, titleRows } from "./annotate.js";
import { widthOf } from "./style.js";
import type { Mark } from "./svg.js";

/** The band (mm on the sheet) kept round the plan for the words written beside its lines. */
export const PLAN_PAD = 10;
/** The column the north point stands in, right of that band, and the point's radius (mm). */
export const NORTH_COLUMN = 14;
export const NORTH_R = 4;
/** The least height (mm) the drawing takes beside a north point: the point, its letter on either side. */
const NORTH_ROOM = 18;
const GAP = 3;

/** What the drawing covers in plan (µm), the plan's own axes, y down the sheet. */
export interface PlanExtent {
  x0: Um;
  y0: Um;
  x1: Um;
  y1: Um;
}

export interface PlanLaid {
  /** The whole block (mm). */
  w: number;
  h: number;
  /** Where the drawing and the words beside it keep to, `[x0, y0, x1, y1]` on the sheet: the title block is under it. */
  frame: [number, number, number, number];
  /** The north point's centre, where it has a column. */
  north?: { x: number; y: number };
  /** The title block. */
  marks: Mark[];
  /** A plan point's place on the sheet (mm). */
  x: (u: Um) => number;
  y: (v: Um) => number;
  /** The plan point (µm) at a place on the sheet. */
  back: (x: number, y: number) => [Um, Um];
}

/** The plan `e` at `1:denom`, its block's top left corner at `(left, top)`, the title block under it in rows of `width`. */
export function layOutPlan(
  e: PlanExtent,
  block: TitleBlock,
  north: boolean,
  denom: number,
  width: number,
  left = 0,
  top = 0,
): PlanLaid {
  const per = 1000 * denom;
  const wide = (e.x1 - e.x0) / per;
  const high = (e.y1 - e.y0) / per;
  const body = PLAN_PAD + wide + PLAN_PAD + (north ? NORTH_COLUMN : 0);
  const tall = PLAN_PAD + (north ? Math.max(high, NORTH_ROOM) : high) + PLAN_PAD;
  const rows = titleRows(block, denom, width);
  const w = Math.max(body, ...rows.map((t) => widthOf(t.text, t.size)));
  const fx = left + (w - body) / 2;
  const [x0, y0] = [fx + PLAN_PAD, top + PLAN_PAD];
  const marks: Mark[] = [];
  const down = placeRows(rows, left, w, top + tall + GAP, marks);
  return {
    w,
    h: down - top,
    frame: [fx, top, fx + body, top + tall],
    ...(north ? { north: { x: fx + body - NORTH_COLUMN / 2, y: y0 + NORTH_R } } : {}),
    marks,
    x: (u) => x0 + (u - e.x0) / per,
    y: (v) => y0 + (v - e.y0) / per,
    back: (x, y) => [e.x0 + (x - x0) * per, e.y0 + (y - y0) * per],
  };
}
