/**
 * Does a stair redrawn longer still have room where it stands (RM9.553)? The hints of `W_STAIR_RISER_TOO_HIGH`
 * and `W_STAIR_TOO_STEEP` lengthen a flight, and the added floor could take a landing, run into a wall, or leave
 * the void of the storey above short of the flight's new head. So a redrawing is quoted only when, on every
 * storey the stair is drawn on, the stair rules themselves say nothing of it that they do not say today.
 *
 * Each storey is read with that stair alone on it: the other stairs are passed over, except as something a grown
 * end may come too near. {@link MAX_REDRAW_READS} bounds the readings of a whole `lint()` run, and each reading
 * is one of the stair rules' own, held to their `MAX_STAIR_WORK`.
 */

import type { Point } from "../ast.js";
import { hasColumnBox } from "../plugin-shape.js";
import { isUnderlay } from "../fixtures-catalog.js";
import type { Side } from "../algebra/d4.js";
import { type BBox, rectsOverlap } from "../geometry/rect.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import { wallIntrusionDepth } from "../geometry/wall-intrusion.js";
import type { ResolvedPlan, RStair, RVoid } from "../ir.js";
import { isBlockStair, piecesOf } from "../vertical.js";
import { type BuildingContext, buildLintContext, type LintContext, type ShaftStop } from "./context.js";
import { beyond, rectOf } from "./stair-facts.js";
import { newLintWork } from "./work.js";

/** One piece of a stair as written: where it stands and its size. */
export interface PieceAt {
  at: Point;
  size: { w: number; h: number };
}

/** A flight before and after. */
export interface PieceMove {
  from: PieceAt;
  to: PieceAt;
}

/** The void over a flight, lengthened with it on the storey the flight arrives on. */
export interface VoidMove extends PieceMove {
  level: number;
  instance?: string;
}

/** The storeys one `lint()` run reads a redrawn stair on, over the whole plan. A count, never a time. */
export const MAX_REDRAW_READS = 200;

/** What is left of {@link MAX_REDRAW_READS}, by the object a run's storeys share. */
const LEFT = new WeakMap<object, { reads: number }>();
/** The neighbouring storeys' contexts, built once each. */
const OTHER = new WeakMap<ResolvedPlan, LintContext>();

/** The stair rules a longer run can set off; not the two that ask for it, nor the shaft-wide one. */
const REDRAWN: ReadonlySet<string> = new Set([
  "W_SWING_OVER_STAIR",
  "W_STAIR_NO_LANDING",
  "W_STAIR_SIDE_ENTRY",
  "W_STAIR_HEAD_VOID",
  "W_STAIR_NO_VOID",
  "W_FURNITURE_ON_STAIR",
]);

/** One storey the stair is drawn on. */
interface Stop {
  ctx: LintContext;
  v: RStair;
  level?: number;
}

/** Every storey `v` is drawn on, this one first. */
function stopsOf(ctx: LintContext, v: RStair): Stop[] {
  const out: Stop[] = [{ ctx, v }];
  for (const way of ["below", "above"] as const) {
    let next: ShaftStop | undefined = ctx.building.shaftNeighbours?.get(v.id)?.[way];
    while (next?.run.kind === "stair") {
      const at = ctx.building.storeyAt?.(next.level);
      if (!at) break;
      let c = OTHER.get(at.ir);
      if (!c || c.rules !== ctx.rules) {
        c = buildLintContext(at.ir, ctx.rules, ctx.lintRules, at.building);
        OTHER.set(at.ir, c);
      }
      out.push({ ctx: c, v: next.run, level: next.level });
      next = at.building.shaftNeighbours?.get(v.id)?.[way];
    }
  }
  return out;
}

const samePiece = (a: PieceAt, b: PieceAt): boolean =>
  a.at.x === b.at.x && a.at.y === b.at.y && a.size.w === b.size.w && a.size.h === b.size.h;

/** `v` with each flight that stands at a move's `from` drawn at its `to`. */
function moved(v: RStair, moves: readonly PieceMove[]): RStair {
  const to = <P extends PieceAt>(p: P): P => {
    const m = moves.find((x) => samePiece(x.from, p));
    return m ? { ...p, at: m.to.at, size: m.to.size } : p;
  };
  return isBlockStair(v) ? { ...v, flights: v.flights.map(to) } : to(v);
}

/** The floor a move adds, and the edge it adds it at. */
function added({ from, to }: PieceMove): { strip: BBox; edge: Side } | null {
  const [a, b] = [rectOf(from), rectOf(to)];
  if (b.y < a.y) return { strip: { ...b, h: a.y - b.y }, edge: "top" };
  if (b.x < a.x) return { strip: { ...b, w: a.x - b.x }, edge: "left" };
  if (b.h > a.h) return { strip: { ...b, y: a.y + a.h, h: b.h - a.h }, edge: "bottom" };
  if (b.w > a.w) return { strip: { ...b, x: a.x + a.w, w: b.w - a.w }, edge: "right" };
  return null;
}

/** The middle half of `r` across the run of a flight that grows at `edge`: a flank wall drawn a little into the
 *  flight is not in its way, as the landings are read. */
const middle = (r: BBox, edge: Side): BBox =>
  edge === "top" || edge === "bottom" ? { ...r, x: r.x + r.w / 4, w: r.w / 2 } : { ...r, y: r.y + r.h / 4, h: r.h / 2 };

/** Does a wall, a piece of furniture, a column or another stair stand in `r` on this storey? */
function stands(r: BBox, { ctx, v }: Stop): boolean {
  const meets = (b: BBox): boolean => rectsOverlap(r, b);
  return (
    ctx.wallSegs.some((s) => wallIntrusionDepth(r, s, []) > VERTEX_EPS) ||
    ctx.furniture.some((f) => !isUnderlay(f.category) && meets(rectOf(f))) ||
    ctx.columns.some((c) => hasColumnBox(c) && meets(rectOf(c as PieceAt))) ||
    ctx.verticals.some((x) => x.id !== v.id && (x.kind === "stair" ? piecesOf(x) : [rectOf(x)]).some(meets))
  );
}

/** Is the added floor free on this storey, and does the way past the grown end stay as open as it was? */
function clears(moves: readonly PieceMove[], stop: Stop): boolean {
  const pass = stop.ctx.rules.minPathClearWidthMm;
  return moves.every((m) => {
    const add = added(m);
    if (!add) return true;
    const { strip, edge } = add;
    if (stands(middle(strip, edge), stop)) return false;
    const past = (p: PieceAt): BBox => {
      const r = rectOf(p);
      return beyond(r, edge, pass, (edge === "top" || edge === "bottom" ? r.w : r.h) / 2);
    };
    return !stands(past(m.to), stop) || stands(past(m.from), stop);
  });
}

/** The storey with `v` alone on it, `v` and its neighbouring stops redrawn, and its voids as given. */
function storeyWith({ ctx, v }: Stop, moves: readonly PieceMove[], voids: RVoid[]): LintContext {
  const near = ctx.building.shaftNeighbours?.get(v.id);
  const stop = (s: ShaftStop): ShaftStop => (s.run.kind === "stair" ? { ...s, run: moved(s.run, moves) } : s);
  const building: BuildingContext = near
    ? {
        ...ctx.building,
        shaftNeighbours: new Map([
          [
            v.id,
            { ...(near.below ? { below: stop(near.below) } : {}), ...(near.above ? { above: stop(near.above) } : {}) },
          ],
        ]),
      }
    : ctx.building;
  // A copy of the segments, since the stair facts are kept by that array.
  return {
    ...ctx,
    building,
    verticals: [moved(v, moves)],
    voids,
    wallSegs: [...ctx.wallSegs],
    skip: () => {},
    work: newLintWork(),
  };
}

/** What the stair rules say of a storey, counted by code and place. */
function findings(ctx: LintContext): Map<string, number> {
  const out = new Map<string, number>();
  for (const rule of ctx.lintRules) {
    if (!rule.codes.some((c) => REDRAWN.has(c))) continue;
    for (const d of rule.check(ctx)) {
      const key = `${d.code} ${d.span?.start ?? ""}`;
      out.set(key, (out.get(key) ?? 0) + 1);
    }
  }
  return out;
}

/** The void over the flight that arrives at `stop`, grown to take in the flight as redrawn. */
function voidOver(stop: Stop, moves: readonly PieceMove[]): { move: VoidMove; hole: RVoid } | null {
  const below = stop.ctx.building.shaftNeighbours?.get(stop.v.id)?.below?.run;
  if (stop.level === undefined || below?.kind !== "stair" || below.dir !== "up") return null;
  for (const m of moves) {
    const add = added(m);
    if (!add) continue;
    const old = rectOf(m.from);
    const hole = stop.ctx.voids.find(
      (h) => h.poly === undefined && h.parts === undefined && rectsOverlap(rectOf(h), old),
    );
    if (!hole) continue;
    const [a, b] = [rectOf(hole), rectOf(m.to)];
    const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
    const to: PieceAt = {
      at: { x, y },
      size: { w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y },
    };
    if (samePiece(to, hole)) continue;
    const from = { at: hole.at, size: hole.size };
    return {
      hole,
      move: { level: stop.level, from, to, ...(hole._instance === undefined ? {} : { instance: hole._instance }) },
    };
  }
  return null;
}

/**
 * A reader of redrawings of `v`: the voids to lengthen with it (none, when it fits as it is) where a redrawing
 * raises nothing new, `null` where it does, and `"unread"` past {@link MAX_REDRAW_READS}. `withVoid` lets the
 * voids of the storeys above grow with the stair.
 */
export function redrawReader(
  ctx: LintContext,
  v: RStair,
): (moves: readonly PieceMove[], withVoid: boolean) => VoidMove[] | null | "unread" {
  const key = ctx.building.planSteps ?? ctx.ir;
  const left = LEFT.get(key) ?? { reads: MAX_REDRAW_READS };
  LEFT.set(key, left);
  let stops: Stop[] | undefined;
  const today = new Map<Stop, Map<string, number>>();
  return (moves, withVoid) => {
    if (left.reads <= 0) return "unread";
    stops ??= stopsOf(ctx, v);
    const grown: VoidMove[] = [];
    for (const stop of stops) {
      if (left.reads <= 0) return "unread";
      left.reads--;
      const hole = withVoid ? voidOver(stop, moves) : null;
      if (hole) grown.push(hole.move);
      if (!clears(hole ? [...moves, hole.move] : moves, stop)) return null;
      const voids = hole
        ? stop.ctx.voids.map((h) => (h === hole.hole ? { ...h, ...hole.move.to } : h))
        : stop.ctx.voids;
      const then = findings(storeyWith(stop, moves, voids));
      if (then.size === 0) continue;
      const now = today.get(stop) ?? findings(storeyWith(stop, [], stop.ctx.voids));
      today.set(stop, now);
      for (const [k, n] of then) if (n > (now.get(k) ?? 0)) return null;
    }
    return grown;
  };
}
