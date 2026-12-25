/**
 * Does a stair redrawn longer still have room where it stands (RM9.553)? The hints of `W_STAIR_RISER_TOO_HIGH`
 * and `W_STAIR_TOO_STEEP` lengthen a flight, and the added floor could take a landing, run into a wall, or leave
 * the void of the storey above short of the flight's new head. So a redrawing is quoted only when, on every
 * storey the stair is drawn on, the stair rules themselves say nothing of it that they do not say today.
 *
 * Each storey is read with that stair alone on it: the other stairs are passed over, except as something a grown
 * end may come too near, and under the roof of a storey below as redrawn. {@link MAX_REDRAW_READS} bounds the readings of a whole `lint()` run, and each reading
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
import { MAX_LINT_PLAN_STEPS, type PlanSteps } from "./plan-steps.js";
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

/** What one `lint()` run holds of its redrawings. */
interface RedrawRun {
  /** What is left of {@link MAX_REDRAW_READS}. */
  reads: number;
  /** The steps the readings may take: as many as the plan's own total, and apart from it, so no rule goes short. */
  steps: PlanSteps;
  /** The neighbouring storeys' contexts, built once each. */
  others: Map<ResolvedPlan, LintContext>;
}
/** Keyed by the run's own work counters, which every storey's context and every copy of one share. Never by the
 *  resolved plan, which outlives the run: the same source would then read differently the second time. */
const RUNS = new WeakMap<object, RedrawRun>();
function runOf(ctx: LintContext): RedrawRun {
  const run = RUNS.get(ctx.work) ?? {
    reads: MAX_REDRAW_READS,
    steps: { left: MAX_LINT_PLAN_STEPS },
    others: new Map<ResolvedPlan, LintContext>(),
  };
  RUNS.set(ctx.work, run);
  return run;
}

/** The rules a longer run can set off; not the two that ask for it, nor the shaft-wide one. */
const REDRAWN: ReadonlySet<string> = new Set([
  "W_SWING_OVER_STAIR",
  "W_STAIR_NO_LANDING",
  "W_STAIR_SIDE_ENTRY",
  "W_STAIR_HEAD_VOID",
  "W_STAIR_NO_VOID",
  "W_FURNITURE_ON_STAIR",
  "W_STAIR_PAST_ROOF",
  "W_STAIR_HEADROOM_LOW",
]);

/** One storey the stair is drawn on. */
interface Stop {
  ctx: LintContext;
  v: RStair;
  level?: number;
}

/** Every storey `v` is drawn on, this one first. */
function stopsOf(ctx: LintContext, v: RStair): Stop[] {
  const { others } = runOf(ctx);
  const out: Stop[] = [{ ctx, v, ...(ctx.ir.level === undefined ? {} : { level: ctx.ir.level }) }];
  for (const way of ["below", "above"] as const) {
    let next: ShaftStop | undefined = ctx.building.shaftNeighbours?.get(v.id)?.[way];
    while (next?.run.kind === "stair") {
      const at = ctx.building.storeyAt?.(next.level);
      if (!at) break;
      const c = others.get(at.ir) ?? buildLintContext(at.ir, ctx.rules, ctx.lintRules, at.building);
      others.set(at.ir, c);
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

/** The storey with `v` alone on it, `v` and its neighbouring stops redrawn, and its voids as given. The roofs
 *  carried onto it are read over that stair and those voids too. */
function storeyWith(
  { ctx, v }: Stop,
  moves: readonly PieceMove[],
  voids: RVoid[],
  steps: PlanSteps,
  skip: LintContext["skip"],
): LintContext {
  const near = ctx.building.shaftNeighbours?.get(v.id);
  const stop = (s: ShaftStop): ShaftStop => (s.run.kind === "stair" ? { ...s, run: moved(s.run, moves) } : s);
  const { roofs } = ctx.building;
  const under = (): ReturnType<NonNullable<typeof roofs>> => {
    const r = roofs?.();
    return typeof r === "object" ? { ...r, stairs: (arriving) => r.stairs(arriving, { voids, steps }) } : r;
  };
  const own: BuildingContext = { ...ctx.building, planSteps: steps, ...(roofs ? { roofs: under } : {}) };
  const building: BuildingContext = near
    ? {
        ...own,
        shaftNeighbours: new Map([
          [
            v.id,
            { ...(near.below ? { below: stop(near.below) } : {}), ...(near.above ? { above: stop(near.above) } : {}) },
          ],
        ]),
      }
    : own;
  // A copy of the segments, since the stair facts are kept by that array.
  return {
    ...ctx,
    building,
    verticals: [moved(v, moves)],
    voids,
    wallSegs: [...ctx.wallSegs],
    skip,
    work: newLintWork(),
  };
}

/** What the stair rules say of a storey redrawn so, counted by code and place, with what they could not judge;
 *  `null` when one of them ran short of its budget. */
function findings(
  stop: Stop,
  moves: readonly PieceMove[],
  voids: RVoid[],
  steps: PlanSteps,
): Map<string, number> | null {
  const out = new Map<string, number>();
  let short = false;
  const ctx = storeyWith(stop, moves, voids, steps, (reason) => {
    if (reason.endsWith("budget")) short = true;
    out.set(`skip ${reason}`, 1);
  });
  for (const rule of ctx.lintRules) {
    if (!rule.codes.some((c) => REDRAWN.has(c))) continue;
    for (const d of rule.check(ctx)) {
      const key = `${d.code} ${d.span?.start ?? ""}`;
      out.set(key, (out.get(key) ?? 0) + 1);
    }
  }
  return short ? null : out;
}

/** Is `h` a rectangle cut from a `polygon` void? No statement writes it, so no hint can lengthen it. */
const ringPiece = (ctx: LintContext, h: RVoid): boolean =>
  ctx.ir.elements.some((e) => e.kind === "void" && e.id === h.id && (e as RVoid).parts !== undefined);

/** Does the flight that arrives at `stop` pass a void this does not lengthen: one drawn round an outline, or a
 *  second one? */
function otherVoid(stop: Stop, moves: readonly PieceMove[]): boolean {
  const below = stop.ctx.building.shaftNeighbours?.get(stop.v.id)?.below?.run;
  if (below?.kind !== "stair" || below.dir !== "up") return false;
  return moves.some((m) => {
    const over = stop.ctx.voids.filter((h) => rectsOverlap(rectOf(h), rectOf(m.from)));
    return over.length > 1 || over.some((h) => ringPiece(stop.ctx, h));
  });
}

/** The void over the flight that arrives at `stop`, grown to take in the flight as redrawn. */
function voidOver(stop: Stop, moves: readonly PieceMove[]): { move: VoidMove; hole: RVoid } | null {
  const below = stop.ctx.building.shaftNeighbours?.get(stop.v.id)?.below?.run;
  if (stop.level === undefined || below?.kind !== "stair" || below.dir !== "up") return null;
  for (const m of moves) {
    const add = added(m);
    if (!add) continue;
    const old = rectOf(m.from);
    const hole = stop.ctx.voids.find((h) => rectsOverlap(rectOf(h), old) && !ringPiece(stop.ctx, h));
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

/** What reads the redrawings of one stair. */
export interface RedrawReader {
  /** The voids to lengthen with a redrawing (none, when it fits as it is) that raises nothing new, `null` where
   *  it does, and `"unread"` past {@link MAX_REDRAW_READS}. `withVoid` lets the voids above grow with the stair. */
  read(moves: readonly PieceMove[], withVoid: boolean): VoidMove[] | null | "unread";
  /** Is a void over it one the reader never lengthens ({@link otherVoid})? */
  leavesVoid(moves: readonly PieceMove[]): boolean;
}

export function redrawReader(ctx: LintContext, v: RStair): RedrawReader {
  const run = runOf(ctx);
  let stops: Stop[] | undefined;
  const today = new Map<Stop, Map<string, number> | null>();
  return {
    leavesVoid: (moves) => (stops ?? []).some((s) => otherVoid(s, moves)),
    read(moves, withVoid) {
      if (run.reads <= 0) return "unread";
      stops ??= stopsOf(ctx, v);
      const grown: VoidMove[] = [];
      for (const stop of stops) {
        if (run.reads-- <= 0) return "unread";
        const hole = withVoid ? voidOver(stop, moves) : null;
        if (hole) grown.push(hole.move);
        if (!clears(hole ? [...moves, hole.move] : moves, stop)) return null;
        const voids = hole
          ? stop.ctx.voids.map((h) => (h === hole.hole ? { ...h, ...hole.move.to } : h))
          : stop.ctx.voids;
        const then = findings(stop, moves, voids, run.steps);
        if (then === null) return "unread";
        if (then.size === 0) continue;
        if (!today.has(stop)) {
          if (run.reads-- <= 0) return "unread";
          today.set(stop, findings(stop, [], stop.ctx.voids, run.steps));
        }
        const now = today.get(stop);
        if (!now) return "unread";
        for (const [k, n] of then) if (n > (now.get(k) ?? 0)) return null;
      }
      return grown;
    },
  };
}
