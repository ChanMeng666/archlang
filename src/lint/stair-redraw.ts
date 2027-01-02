/**
 * Does a stair redrawn longer still have room where it stands (RM9.553)? The hints of `W_STAIR_RISER_TOO_HIGH`
 * and `W_STAIR_TOO_STEEP` lengthen a flight, and the added floor could take a landing, run into a wall, or leave
 * the void of the storey above short of the flight's new head. So a redrawing is quoted only when, on every
 * storey the stair is drawn on, the stair rules themselves say nothing of it that they do not say today. On a storey
 * the climb passes, which does not draw it, that is `W_STAIR_NO_VOID` alone: where the longer climb goes through its
 * floor (card RM9.623). A void grows by the floor the flight adds, and by the whole flight only on a storey passed whose floor would
 * still be over it. It is held on its storey to the rules that read a void, over all the floor it opens; the way past
 * an end is asked for only where the flight itself grows.
 *
 * Each storey is read with that stair alone on it: the other stairs are passed over, except as something a grown
 * end may come too near, and under the roof of a storey below as redrawn. A stair that an earlier hint of the run
 * lengthens is read as that hint leaves it, so two stairs are never grown toward each other over the same floor; and
 * where one statement draws several, all of them are read, each beside the others as redrawn.
 *
 * {@link MAX_REDRAW_READS} bounds the readings of a whole `lint()` run. Each is one of the stair rules' own, held to
 * their `MAX_STAIR_WORK`, and what stands on the storey is paid for from the run's own steps before it is read. The
 * walls' bodies are not made again: they are kept by the storey's segments (`stair-facts.ts`). The storeys passed are
 * read for as much more as the rule itself may spend on them (`MAX_PASSING_WORK`).
 */

import type { Point } from "../ast.js";
import type { Diagnostic } from "../diagnostics.js";
import { atMicron, DOOR_HEAD } from "../datum.js";
import { standingRoof } from "../elements/standing-roof.js";
import { landingAboveWall } from "../elements/door-landing.js";
import { drawnRisers, landingRise, risersBelow } from "../stair-rise.js";
import { maxOf, pushAll } from "../many.js";
import { hasColumnBox } from "../plugin-shape.js";
import { isUnderlay } from "../fixtures-catalog.js";
import type { Side } from "../algebra/d4.js";
import { type BBox, rectsOverlap } from "../geometry/rect.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import { wallIntrusionDepth } from "../geometry/wall-intrusion.js";
import type { RDoor, ResolvedPlan, RStair, RVoid } from "../ir.js";
import { isBlockStair, isVertical, piecesOf, type RVertical } from "../vertical.js";
import { type BuildingContext, buildLintContext, type LintContext } from "./context.js";
import { footprintOutline } from "../drawn-runs.js";
import { outlinesUnread, partIn } from "./outline-steps.js";
import type { PassingClimb } from "./passing-climbs.js";
import { climbRise, climbsTo, type ShaftStop } from "./shaft-neighbours.js";
import { doorStatement } from "./door-statements.js";
import { beyond, landingDepth, rectOf } from "./stair-facts.js";
import { pairReads } from "./pair-steps.js";
import { MAX_LINT_PLAN_STEPS, type PlanSteps } from "./plan-steps.js";
import { MAX_PASSING_WORK, newLintWork } from "./work.js";

/** One piece of a stair as written: where it stands and its size. */
export interface PieceAt {
  at: Point;
  size: { w: number; h: number };
}

/** A flight before and after. */
export interface PieceMove {
  from: PieceAt;
  to: PieceAt;
  /** Count implied by the new run, for an upper copy with an explicit count. */
  impliedRisers?: number;
  /** The `risers` the flight writes, before and after; absent where it writes none. */
  risers?: { from: number; to: number };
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
  /** What is left of {@link MAX_PASSING_WORK}, a count of the redrawings' own, for the storeys they pass. */
  passing: number;
  /** The neighbouring storeys' contexts, built once each. */
  others: Map<ResolvedPlan, LintContext>;
  /** What the run's hints have lengthened so far, by stair id. */
  quoted: Map<string, readonly PieceMove[]>;
  /** By statement: the stairs it draws, one per id, on the first storey each is on. Made once. */
  drawn?: Map<string, Array<{ v: RStair; ir: ResolvedPlan }>>;
  /** Stair ids with a landing door on any of their stops, indexed with the statements. */
  landingDoors: Set<string>;
  /** What was answered for a statement that draws several, by its first stair. */
  answers: Map<string, Map<string, unknown>>;
}
/** Keyed by the run's own work counters, which every storey's context and every copy of one share. Never by the
 *  resolved plan, which outlives the run: the same source would then read differently the second time. */
const RUNS = new WeakMap<object, RedrawRun>();
function runOf(ctx: LintContext): RedrawRun {
  const run = RUNS.get(ctx.work) ?? {
    reads: MAX_REDRAW_READS,
    steps: { left: MAX_LINT_PLAN_STEPS },
    passing: MAX_PASSING_WORK,
    others: new Map<ResolvedPlan, LintContext>(),
    quoted: new Map(),
    landingDoors: new Set<string>(),
    answers: new Map(),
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

/** One storey the stair is drawn on, or passes. */
interface Stop {
  ctx: LintContext;
  v: RStair;
  level?: number;
  /** The storeys the climb from this one passes, which do not draw the stair. */
  passes?: Passed[];
  /** Only these stops share the edited climb's written counts. All stops share its geometry. */
  counted?: readonly RStair[];
}

/** A storey the climb of `v` passes: `v` is drawn on the storey it starts from. */
interface Passed extends Stop {
  level: number;
  climb: PassingClimb & { run: RStair };
}

/** The context of storey `level` in this run, or `null` for none. Another storey's is made once a run; what it
 *  skips is not filed, since that storey's own rules say it. */
export function storeyOf(ctx: LintContext, level: number): LintContext | null {
  const { others } = runOf(ctx);
  const at = ctx.building.storeyAt?.(level);
  if (!at) return null;
  if (at.ir === ctx.ir) return ctx;
  const c = others.get(at.ir) ?? buildLintContext(at.ir, ctx.rules, ctx.lintRules, at.building);
  others.set(at.ir, c);
  return c;
}

/** A stair and the storey it is read on. */
export interface DrawnStair {
  v: RStair;
  ctx: LintContext;
}

/** Index the stairs and landing doors together. The stops of one shaft are one stair. */
function drawnBy(ctx: LintContext, v: RStair): readonly { v: RStair; ir: ResolvedPlan }[] {
  const run = runOf(ctx);
  if (!run.drawn) {
    run.drawn = new Map();
    const { connections, reachableLevels, storeyAt } = ctx.building;
    const levels = new Set([...(connections ?? []).flatMap((c) => c.levels), ...(reachableLevels ?? [])]);
    const irs = [...levels].sort((a, b) => a - b).map((level) => storeyAt?.(level)?.ir);
    const seen = new Set<string>();
    for (const ir of [ctx.ir, ...irs])
      for (const x of ir?.elements ?? []) {
        if (x.kind === "door") {
          const on = (x as RDoor).on;
          if (on && run.steps.left > 0) {
            run.steps.left--;
            run.landingDoors.add(on.stair);
          }
        }
        if (!isVertical(x)) continue;
        const key = x.kind === "stair" ? doorStatement(x) : undefined;
        if (x.kind !== "stair" || key === undefined || seen.has(x.id)) continue;
        seen.add(x.id);
        const l = run.drawn.get(key) ?? [];
        run.drawn.set(key, l);
        l.push({ v: x, ir: ir! });
      }
  }
  return run.drawn.get(doorStatement(v) ?? "") ?? [];
}

/** The stairs `v`'s statement draws, `v` first: a loop's, or a component's placed more than once. */
export function stairsOf(ctx: LintContext, v: RStair): DrawnStair[] {
  const out: DrawnStair[] = [{ v, ctx }];
  for (const o of drawnBy(ctx, v)) {
    if (o.v.id === v.id) continue;
    const on = o.ir === ctx.ir || o.ir.level === undefined ? ctx : storeyOf(ctx, o.ir.level);
    if (on) out.push({ v: o.v, ctx: on });
  }
  return out;
}

/** Can editing this statement move a landing door? No need to build contexts for the other storeys. */
export function hasLandingDoor(ctx: LintContext, v: RStair): boolean {
  const drawn = drawnBy(ctx, v);
  const { landingDoors } = runOf(ctx);
  return landingDoors.has(v.id) || (landingDoors.size > 0 && drawn.some((o) => landingDoors.has(o.v.id)));
}

/** What this run has answered for the statement of `all`, where it draws several: the answer is one for them all. */
export function answersOf(ctx: LintContext, all: readonly DrawnStair[]): Map<string, unknown> | undefined {
  const key = all.length > 1 ? doorStatement(all[0]!.v) : undefined;
  if (key === undefined) return undefined;
  const { answers } = runOf(ctx);
  const kept = answers.get(key) ?? new Map<string, unknown>();
  answers.set(key, kept);
  return kept;
}

/** The storeys the climb of `v` from `ctx`'s storey passes, lowest first. */
function passedBy(ctx: LintContext, v: RStair, counted: readonly RStair[]): Passed[] {
  const to = climbsTo(v, ctx.building.shaftNeighbours?.get(v.id));
  const from = ctx.ir.level;
  const { skips } = to ?? {};
  if (!to || !skips || from === undefined) return [];
  const climb = { run: v, from, elevation: ctx.ir.elevation, to: { ...to, skips } };
  return (ctx.building.passing?.levels ?? []).flatMap((level): Passed[] => {
    const c = level >= skips.first && level <= skips.last ? storeyOf(ctx, level) : null;
    return c ? [{ ctx: c, v, level, climb, counted }] : [];
  });
}

/** Every storey `v` is drawn on, this one first, each with the storeys its climb passes. */
function stopsOf({ ctx, v }: DrawnStair): Stop[] {
  const out: Stop[] = [{ ctx, v, ...(ctx.ir.level === undefined ? {} : { level: ctx.ir.level }) }];
  for (const way of ["below", "above"] as const) {
    let next: ShaftStop | undefined = ctx.building.shaftNeighbours?.get(v.id)?.[way];
    while (next?.run.kind === "stair") {
      const c = storeyOf(ctx, next.level);
      if (!c) break;
      out.push({ ctx: c, v: next.run, level: next.level });
      next = c.building.shaftNeighbours?.get(v.id)?.[way];
    }
  }
  const above = climbsTo(v, ctx.building.shaftNeighbours?.get(v.id))?.run;
  const counted = above?.kind === "stair" && above.dir === "down" ? [v, above] : [v];
  return out.map((s) => ({ ...s, counted, passes: passedBy(s.ctx, s.v, counted) }));
}

const samePiece = (a: PieceAt, b: PieceAt): boolean =>
  a.at.x === b.at.x && a.at.y === b.at.y && a.size.w === b.size.w && a.size.h === b.size.h;

/** `v` with each flight that stands at a move's `from` drawn at its `to`. */
function moved(v: RStair, moves: readonly PieceMove[], counted?: readonly RStair[]): RStair {
  const recount = counted?.includes(v);
  const to = <P extends PieceAt>(p: P): P => {
    const m = moves.find((x) => samePiece(x.from, p));
    if (!m) return p;
    const piece = { ...p, at: m.to.at, size: m.to.size };
    if (!recount) return piece;
    const count = m.risers?.to ?? ("risers" in p && p.risers !== undefined ? m.impliedRisers : undefined);
    if (count === undefined) return piece;
    return isBlockStair(v) ? { ...piece, risers: count } : { ...piece, _risers: count };
  };
  return isBlockStair(v) ? { ...v, flights: v.flights.map(to) } : to(v);
}

/** Floor a move adds, and the edge it adds it at. */
interface Strip {
  strip: BBox;
  edge: Side;
}

/** All the floor a move adds, a strip for each edge that moves out: a flight grows at one end, a void that takes in a
 *  flight at up to four. Together they are `to` less `from`, no part of it twice. */
function added({ from, to }: PieceMove): Strip[] {
  const [a, b] = [rectOf(from), rectOf(to)];
  const [right, bottom] = [b.x + b.w - (a.x + a.w), b.y + b.h - (a.y + a.h)];
  const out: Strip[] = [];
  if (b.y < a.y) out.push({ strip: { ...b, h: a.y - b.y }, edge: "top" });
  if (bottom > 0) out.push({ strip: { ...b, y: a.y + a.h, h: bottom }, edge: "bottom" });
  if (b.x < a.x) out.push({ strip: { ...a, x: b.x, w: a.x - b.x }, edge: "left" });
  if (right > 0) out.push({ strip: { ...a, x: a.x + a.w, w: right }, edge: "right" });
  return out;
}

const upright = (edge: Side): boolean => edge === "top" || edge === "bottom";

/** A void grown to take in a flight: that flight's width, how it runs, and the edges the flight itself grows at. */
interface GrownVoid extends PieceMove {
  takesIn: { width: number; along: "x" | "y"; edges: readonly Side[] };
}

/** The part of `strip` nothing may stand in. A flank wall drawn a little into a flight is not in its way, as the landings
 *  are read: of a flight that is the middle half across its run, and of a void all but the quarter of the flight's
 *  width along each flank, where only a column still counts. */
function kept({ strip, edge }: Strip, m: PieceMove | GrownVoid): BBox | null {
  if (!("takesIn" in m))
    return upright(edge)
      ? { ...strip, x: strip.x + strip.w / 4, w: strip.w / 2 }
      : { ...strip, y: strip.y + strip.h / 4, h: strip.h / 2 };
  const [at, size] = m.takesIn.along === "y" ? (["x", "w"] as const) : (["y", "h"] as const);
  const whole = rectOf(m.to);
  const flank = m.takesIn.width / 4;
  const lo = Math.max(strip[at], whole[at] + flank);
  const hi = Math.min(strip[at] + strip[size], whole[at] + whole[size] - flank);
  return hi > lo ? { ...strip, [at]: lo, [size]: hi - lo } : null;
}

/** What is lengthened beside the stair that is read, by stair id. */
type Beside = ReadonlyMap<string, readonly PieceMove[]>;

const besideNow = (x: RVertical, beside: Beside): BBox[] => {
  if (x.kind !== "stair") return [rectOf(x)];
  return piecesOf(moved(x, beside.get(x.id) ?? []));
};

/** The floor `pass` deep past the edge `p` grows at, over the middle half of the flight. */
const past = (p: PieceAt, edge: Side, pass: number): BBox => {
  const r = rectOf(p);
  return beyond(r, edge, pass, (upright(edge) ? r.w : r.h) / 2);
};

const meetsColumn = (r: BBox, c: LintContext["columns"][number]): boolean => rectsOverlap(r, rectOf(c as PieceAt));

/** Does a wall, a piece of furniture, a column or another stair stand in `r` on this storey? */
function stands(r: BBox, { ctx, v }: Stop, beside: Beside): boolean {
  const meets = (b: BBox): boolean => rectsOverlap(r, b);
  return (
    ctx.wallSegs.some((s) => wallIntrusionDepth(r, s, []) > VERTEX_EPS) ||
    // An outline by what of it is in `r`, never its box: the empty corner of an L stands nowhere.
    // One that went unread for want of steps is taken by its box, as before.
    ctx.furniture.some(
      (f) =>
        !isUnderlay(f.category) &&
        (partIn(ctx, f, r) !== null || (outlinesUnread(ctx) && footprintOutline(f) !== undefined && meets(rectOf(f)))),
    ) ||
    ctx.columns.some((c) => hasColumnBox(c) && meetsColumn(r, c)) ||
    ctx.verticals.some((x) => x.id !== v.id && besideNow(x, beside).some(meets))
  );
}

/** The reads {@link clears} makes of a storey for each strip a move adds: that floor, the way past the end before and
 *  after, and up to four strips beside it, each against all that stands there. A flight adds one, a void up to four. */
const READS_PER_STRIP = 7;
const STRIPS_OF_VOID = 4;
const readsOf = ({ ctx }: Stop, strips: number): number =>
  READS_PER_STRIP * strips * (ctx.wallSegs.length + ctx.furniture.length + ctx.columns.length + ctx.verticals.length);

/** Is the way beside the floor a move adds left narrower than `pass`, on a side where the flight as it is leaves
 *  that much? */
function besideTight({ strip, edge }: Strip, from: PieceAt, stop: Stop, beside: Beside): boolean {
  const pass = stop.ctx.rules.minPathClearWidthMm;
  const old = rectOf(from);
  const sides: readonly Side[] = upright(edge) ? ["left", "right"] : ["top", "bottom"];
  return sides.some((side) => {
    const along = (r: BBox): BBox => beyond(r, side, pass, side === "left" || side === "right" ? r.h : r.w);
    return stands(along(strip), stop, beside) && !stands(along(old), stop, beside);
  });
}

/** Does the stair itself grow at `edge`? A void may be drawn short of it where the flight stays as it is: nobody comes
 *  to walk there who did not before. */
const grows = (m: PieceMove | GrownVoid, edge: Side): boolean => !("takesIn" in m) || m.takesIn.edges.includes(edge);

/** Is the added floor free on this storey, and does the way past the grown end stay as open as it was? `"tight"` when
 *  it does and a way beside the stair is left narrower than the walking minimum ({@link besideTight}). */
function clears(moves: readonly PieceMove[], stop: Stop, beside: Beside): boolean | "tight" {
  const pass = stop.ctx.rules.minPathClearWidthMm;
  let tight = false;
  for (const m of moves)
    for (const add of added(m)) {
      const { edge } = add;
      const floor = kept(add, m);
      if (floor && stands(floor, stop, beside)) return false;
      if ("takesIn" in m && stop.ctx.columns.some((c) => hasColumnBox(c) && meetsColumn(add.strip, c))) return false;
      // Nor may it take the way past the grown end of a stair lengthened beside it.
      const taken =
        floor !== null &&
        stop.ctx.verticals.some(
          (x) =>
            x.id !== stop.v.id &&
            (beside.get(x.id) ?? []).some((o) =>
              added(o).some((theirs) => rectsOverlap(floor, past(o.to, theirs.edge, pass))),
            ),
        );
      if (taken) return false;
      if (!grows(m, edge)) continue;
      if (stands(past(m.to, edge, pass), stop, beside) && !stands(past(m.from, edge, pass), stop, beside)) return false;
      tight ||= besideTight(add, m.from, stop, beside);
    }
  return tight ? "tight" : true;
}

/** The storey with `v` alone on it, `v` and its neighbouring stops redrawn, and its voids as given. The roofs
 *  carried onto it are read over that stair and those voids too. */
function storeyWith(
  { ctx, v, counted }: Stop,
  drawn: RStair,
  moves: readonly PieceMove[],
  voids: RVoid[],
  steps: PlanSteps,
  skip: LintContext["skip"],
): LintContext {
  const near = ctx.building.shaftNeighbours?.get(v.id);
  const stop = <N extends ShaftStop>(s: N): N =>
    s.run.kind === "stair" ? { ...s, run: moved(s.run, moves, counted) } : s;
  // The climbs past the storey are not this stair's to change, and their count is the run's own.
  const { stairRoofs, passing: _, ...rest } = ctx.building;
  const under = (): ReturnType<NonNullable<typeof stairRoofs>> => {
    const r = stairRoofs?.();
    return typeof r === "object" ? { ...r, stairs: (arriving) => r.stairs(arriving, { voids, steps }) } : r;
  };
  const own: BuildingContext = { ...rest, planSteps: steps, ...(stairRoofs ? { stairRoofs: under } : {}) };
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
  // The furniture that can stand on the stair, or on a landing of it or of the flight that arrives beside it.
  const runs = [drawn, near?.below && stop(near.below).run].filter((x): x is RStair => x?.kind === "stair");
  const reach = maxOf(runs.map((x) => landingDepth(x.width, ctx))) + 1;
  const floor = runs.flatMap(piecesOf);
  const zones = floor.map((p) => ({ x: p.x - reach, y: p.y - reach, w: p.w + 2 * reach, h: p.h + 2 * reach }));
  // The stair facts are kept by the list of runs, a new one here, and the walls' bodies by the segments, which stay.
  return {
    ...ctx,
    building,
    verticals: [drawn],
    furniture: ctx.furniture.filter((f) => zones.some((z) => rectsOverlap(z, rectOf(f)))),
    voids,
    skip,
    work: newLintWork(),
  };
}

/** A longer flight or a new count moves every landing door. Share the resolver's wall
 *  test and, for a climb past a storey, its micron reading of the doorway height.
 *  Index walls and compute the risers once per trial, never once per door. */
function doorsFit(ctx: LintContext, v: RStair, steps: PlanSteps): boolean | null {
  if (!isBlockStair(v) || v.dir !== "up" || !ctx.doors.length) return true;
  const { walls, storeyHeight } = ctx.ir;
  const cost = ctx.doors.length + walls.length + 2 * (v.flights.length + v.landings.length);
  if (cost > steps.left) return null;
  steps.left -= cost;
  const rise = climbRise(v, ctx.ir, ctx.building.shaftNeighbours?.get(v.id));
  const below = risersBelow(v);
  const total = drawnRisers(v);
  const raised: RDoor[] = [];
  const tops = new Map<string, number>();
  for (const wall of walls) if (wall._heightAuthored) tops.set(wall.id, wall.height!);
  for (const d of ctx.doors) {
    if (d.on?.stair !== v.id || !d.host) continue;
    const sill = landingRise(below[d.on.landing - 1]!, rise, total);
    const height = d._head ?? DOOR_HEAD;
    const own = landingRise(below[d.on.landing - 1]!, storeyHeight, total);
    const head = sill + (rise === storeyHeight ? height : atMicron(own + height - own));
    if (landingAboveWall(head, tops.get(d.host.wallId) ?? storeyHeight, storeyHeight)) return false;
    if (d._head !== undefined && sill > (d.sill ?? 0)) raised.push({ ...d, sill, head });
  }
  if (!raised.length) return true;
  // Only doors that would rise can newly cross a plane. Use the openings rule's
  // own width, lining and carried-roof tests, on the redraw's meter.
  const rule = ctx.lintRules.find((r) => r.codes.includes("W_OPENING_ABOVE_ROOF"));
  if (!rule) return true;
  const read = 2 * ctx.ir.elements.length + raised.length;
  if (read > steps.left) return null;
  steps.left -= read;
  const elements = [...ctx.ir.elements.filter(standingRoof), ...raised];
  let short = false;
  const hits = rule.check({
    ...ctx,
    ir: { ...ctx.ir, elements },
    doors: raised,
    building: { ...ctx.building, planSteps: steps },
    skip: (reason) => {
      if (reason.endsWith("budget")) short = true;
    },
  });
  return short ? null : hits.length === 0;
}

// A move can clear one opening and obstruct another at the same offset in a different file.
const findingKey = (d: Diagnostic): string => `${d.code} ${d.span?.start ?? ""} ${d.file ?? ""}`;

/** What the stair rules say of a storey redrawn so, counted by code and place, with what they could not judge;
 *  `null` when one of them ran short of its budget. */
function findings(
  stop: Stop,
  drawn: RStair,
  moves: readonly PieceMove[],
  voids: RVoid[],
  steps: PlanSteps,
): Map<string, number> | null {
  const out = new Map<string, number>();
  let short = false;
  const ctx = storeyWith(stop, drawn, moves, voids, steps, (reason) => {
    if (reason.endsWith("budget")) short = true;
    out.set(`skip ${reason}`, 1);
  });
  for (const rule of ctx.lintRules) {
    if (!rule.codes.some((c) => REDRAWN.has(c))) continue;
    for (const d of rule.check(ctx)) {
      const key = findingKey(d);
      out.set(key, (out.get(key) ?? 0) + 1);
    }
  }
  return short ? null : out;
}

/** Does the floor of a storey the climb passes cover the stair redrawn so, where the climb goes through it? What
 *  `W_STAIR_NO_VOID` says there, out of the redrawings' own count; `null` past it. */
function covers(
  { ctx, climb, counted }: Passed,
  moves: readonly PieceMove[],
  voids: RVoid[],
  run: RedrawRun,
): boolean | null {
  const rule = ctx.lintRules.find((r) => r.codes.includes("W_STAIR_NO_VOID"));
  if (!rule) return false;
  const passing = { levels: [], climbs: [{ ...climb, run: moved(climb.run, moves, counted) }], left: run.passing };
  let short = false;
  const said = rule.check({
    ...ctx,
    building: { ...ctx.building, passing },
    verticals: [],
    voids,
    skip: () => {
      short = true;
    },
    work: newLintWork(),
  });
  run.passing = passing.left;
  return short ? null : said.length > 0;
}

/** Is `h` a rectangle cut from a `polygon` void? No statement writes it, so no hint can lengthen it. */
const ringPiece = (ctx: LintContext, h: RVoid): boolean =>
  ctx.ir.elements.some((e) => e.kind === "void" && e.id === h.id && (e as RVoid).parts !== undefined);

/** Does a flight from a storey below arrive at `stop`? */
function arrives({ ctx, v }: Stop): boolean {
  const below = ctx.building.shaftNeighbours?.get(v.id)?.below?.run;
  return below?.kind === "stair" && below.dir === "up";
}

/** Does the flight that arrives at `stop`, or passes it, pass a void this does not lengthen: one drawn round an outline, or a
 *  second one? */
function otherVoid(stop: Stop, moves: readonly PieceMove[]): boolean {
  if (stop.passes?.some((p) => otherVoid(p, moves))) return true;
  if (!("climb" in stop) && !arrives(stop)) return false;
  return moves.some((m) => {
    const over = stop.ctx.voids.filter((h) => rectsOverlap(rectOf(h), rectOf(m.from)));
    return over.length > 1 || over.some((h) => ringPiece(stop.ctx, h));
  });
}

/** A void to lengthen: as the hint gives it, as {@link clears} reads it, and the void itself. */
interface Grown {
  move: VoidMove;
  read: GrownVoid;
  hole: RVoid;
}

/** The void over the flight that arrives at `stop`, or passes it, grown to take in the floor the flight adds, or the
 *  `whole` flight as redrawn. */
function voidOver(stop: Stop, moves: readonly PieceMove[], whole = false): Grown | null {
  if (stop.level === undefined || !("climb" in stop || arrives(stop))) return null;
  for (const m of moves) {
    // More risers on the same run move no head, and still move where the climb goes through a floor it passes.
    const grown = added(m);
    const over = whole ? rectOf(m.to) : grown[0]?.strip;
    if (!over) continue;
    const old = rectOf(m.from);
    const hole = stop.ctx.voids.find((h) => rectsOverlap(rectOf(h), old) && !ringPiece(stop.ctx, h));
    if (!hole) continue;
    const a = rectOf(hole);
    const [x, y] = [Math.min(a.x, over.x), Math.min(a.y, over.y)];
    const to: PieceAt = {
      at: { x, y },
      size: { w: Math.max(a.x + a.w, over.x + over.w) - x, h: Math.max(a.y + a.h, over.y + over.h) - y },
    };
    if (samePiece(to, hole)) continue;
    const from = { at: hole.at, size: hole.size };
    const edges = grown.map(({ edge }) => edge);
    const along = (edges[0] ? upright(edges[0]) : old.h >= old.w) ? "y" : "x";
    return {
      hole,
      read: { from, to, takesIn: { width: along === "y" ? old.w : old.h, along, edges } },
      move: { level: stop.level, from, to, ...(hole._instance === undefined ? {} : { instance: hole._instance }) },
    };
  }
  return null;
}

/** The storey's voids with that one grown. */
const grownVoids = ({ ctx }: Stop, { hole, move }: Grown): RVoid[] =>
  ctx.voids.map((h) => (h === hole ? { ...h, ...move.to } : h));

/** The rules that read a void for what stands on it or opens on it, and those that read one for another stair's landing. */
const ON_VOID: ReadonlySet<string> = new Set(["W_FURNITURE_ON_VOID", "W_DOOR_ONTO_VOID"]);
const AT_LANDING: ReadonlySet<string> = new Set(["W_STAIR_HEAD_VOID", "W_STAIR_NO_LANDING"]);

/** What {@link ON_VOID} says of a storey's voids, and {@link AT_LANDING} of the stairs `near`, with `hole` as it is or
 *  grown, and the stair redrawn by `moves`; `null` where a rule ran short, or past the run's steps. What the stair's own
 *  landings say is in {@link findings}. */
function onVoids(
  { ctx, v, counted }: Stop,
  grown: Grown | null,
  moves: readonly PieceMove[],
  near: readonly RVertical[],
  steps: PlanSteps,
): Map<string, number> | null {
  const count = (xs: readonly RVertical[]): number => xs.reduce((n, x) => n + piecesOf(x).length, 0);
  const pieces = count(ctx.verticals);
  // Each piece of a stair near has at most two landings, one leg or two, and each reads the whole storey.
  const landings =
    4 * count(near) * (ctx.wallSegs.length + ctx.openings.length + ctx.voids.length + ctx.ir.elements.length);
  const cost = pairReads(
    ctx.ir.elements.length +
      (ctx.furniture.length + 2 * ctx.connectors.length + pieces) * (ctx.voids.length + pieces) +
      landings,
  );
  if (cost > steps.left) return null;
  steps.left -= cost;
  let short = false;
  const { hole, move } = grown ?? {};
  const elements = hole
    ? ctx.ir.elements.map((e) => (e.kind === "void" && e.id === hole.id ? { ...(e as RVoid), ...move!.to } : e))
    : ctx.ir.elements;
  const on: LintContext = {
    ...ctx,
    ir: { ...ctx.ir, elements },
    voids: grown ? grownVoids({ ctx, v }, grown) : ctx.voids,
    // A doorway beside the flight opens onto the flight.
    verticals: ctx.verticals.map((x) => (x.id === v.id && x.kind === "stair" ? moved(x, moves, counted) : x)),
    skip: (reason) => {
      if (reason.endsWith("budget")) short = true;
    },
    work: newLintWork(),
  };
  // The facts of the landings are kept by the list of runs: a new one, for the void as it is here.
  const at: LintContext = { ...on, verticals: [...near] };
  const out = new Map<string, number>();
  for (const rule of ctx.lintRules) {
    const read = rule.codes.some((c) => ON_VOID.has(c)) ? on : rule.codes.some((c) => AT_LANDING.has(c)) ? at : null;
    if (!read || (read === at && near.length === 0)) continue;
    for (const d of rule.check(read)) {
      const key = findingKey(d);
      out.set(key, (out.get(key) ?? 0) + 1);
    }
  }
  return short ? null : out;
}

/** Does the storey say more of its voids with `hole` grown than it says today ({@link onVoids})? */
function spoils(stop: Stop, grown: Grown, moves: readonly PieceMove[], steps: PlanSteps): boolean | null {
  const { ctx, v } = stop;
  const hole = rectOf(grown.move.to);
  const near = ctx.verticals.filter((x) => {
    if (x.kind !== "stair" || x.id === v.id) return false;
    const reach = landingDepth(x.width, ctx) + 1;
    return piecesOf(x).some((p) =>
      rectsOverlap(hole, { x: p.x - reach, y: p.y - reach, w: p.w + 2 * reach, h: p.h + 2 * reach }),
    );
  });
  const now = onVoids(stop, null, [], near, steps);
  const then = now && onVoids(stop, grown, moves, near, steps);
  return now && then && [...then].some(([k, n]) => n > (now.get(k) ?? 0));
}

/** Room for a redrawing: the voids to lengthen with it (none, when it fits as it is), and whether it leaves a way
 *  beside a stair {@link besideTight}. */
export interface Room {
  voids: VoidMove[];
  tight: boolean;
}

/** What reads the redrawings of the stairs one statement draws. */
export interface RedrawReader {
  /** The {@link Room} for a redrawing that raises nothing new, `"door"` for a door above its wall, roof or lining,
   *  `null` for another obstruction, and `"unread"` past
   *  {@link MAX_REDRAW_READS}. `each` holds the moves of every stair, in {@link stairsOf}'s order; `withVoid` lets
   *  the voids above grow with them. */
  read(each: ReadonlyArray<readonly PieceMove[]>, withVoid: boolean): Room | null | "door" | "unread";
  /** Is a void over the first stair one the reader never lengthens ({@link otherVoid})? */
  leavesVoid(moves: readonly PieceMove[]): boolean;
  /** The hint gives this redrawing: every later one is read beside it. */
  quote(each: ReadonlyArray<readonly PieceMove[]>): void;
}

export function redrawReader(ctx: LintContext, all: readonly DrawnStair[]): RedrawReader {
  const run = runOf(ctx);
  const stops: Array<Stop[] | undefined> = [];
  const today = new Map<Stop, Map<string, number> | null>();
  const coveredToday = new Map<Passed, boolean | null>();
  /** The storeys the climb from `stop` passes: a floor newly over it there, or the voids to lengthen so there is none. */
  const readPassed = ({ passes = [] }: Stop, moves: readonly PieceMove[], withVoid: boolean, beside: Beside) => {
    const out: Room = { voids: [], tight: false };
    for (const p of passes) {
      const now = coveredToday.get(p) ?? covers(p, [], p.ctx.voids, run);
      coveredToday.set(p, now);
      // A floor over it as it is drawn is that storey's own warning.
      if (now) continue;
      const then = now === null ? null : covers(p, moves, p.ctx.voids, run);
      if (then === null) return "unread";
      if (!then) continue;
      let hole: Grown | null = null;
      for (const whole of withVoid ? [false, true] : []) {
        const grown = voidOver(p, moves, whole);
        const still = grown && covers(p, moves, grownVoids(p, grown), run);
        if (still === null && grown) return "unread";
        if (still !== false) continue;
        hole = grown;
        break;
      }
      if (!hole) return null;
      const steps = pairReads(readsOf(p, STRIPS_OF_VOID));
      if (steps > run.steps.left) return "unread";
      run.steps.left -= steps;
      const clear = clears([hole.read], p, beside);
      if (!clear) return null;
      const spoilt = spoils(p, hole, moves, run.steps);
      if (spoilt !== false) return spoilt === null ? "unread" : null;
      out.tight ||= clear === "tight";
      out.voids.push(hole.move);
    }
    return out;
  };
  /** One stair, on every storey it is drawn on. */
  const readOne = (i: number, moves: readonly PieceMove[], withVoid: boolean, beside: Beside) => {
    const room: Room = { voids: [], tight: false };
    stops[i] ??= stopsOf(all[i]!);
    for (const stop of stops[i]!) {
      const steps = pairReads(readsOf(stop, moves.length + STRIPS_OF_VOID));
      if (run.reads-- <= 0 || steps > run.steps.left) return "unread";
      run.steps.left -= steps;
      const drawn = moved(stop.v, moves, stop.counted);
      const fits = doorsFit(stop.ctx, drawn, run.steps);
      if (!fits) return fits === null ? "unread" : "door";
      const hole = withVoid ? voidOver(stop, moves) : null;
      if (hole) room.voids.push(hole.move);
      const clear = clears(hole ? [...moves, hole.read] : moves, stop, beside);
      if (!clear) return null;
      const spoilt = hole !== null && spoils(stop, hole, moves, run.steps);
      if (spoilt !== false) return spoilt === null ? "unread" : null;
      room.tight ||= clear === "tight";
      const passed = readPassed(stop, moves, withVoid, beside);
      if (passed === null || passed === "unread") return passed;
      pushAll(room.voids, passed.voids);
      room.tight ||= passed.tight;
      const voids = hole ? grownVoids(stop, hole) : stop.ctx.voids;
      const then = findings(stop, drawn, moves, voids, run.steps);
      if (then === null) return "unread";
      if (then.size === 0) continue;
      if (!today.has(stop)) {
        if (run.reads-- <= 0) return "unread";
        today.set(stop, findings(stop, stop.v, [], stop.ctx.voids, run.steps));
      }
      const now = today.get(stop);
      if (!now) return "unread";
      for (const [k, n] of then) if (n > (now.get(k) ?? 0)) return null;
    }
    return room;
  };
  return {
    leavesVoid: (moves) => (stops[0] ?? []).some((s) => otherVoid(s, moves)),
    read(each, withVoid) {
      if (run.reads <= 0) return "unread";
      const beside = new Map(run.quoted);
      for (const [i, { v }] of all.entries()) beside.set(v.id, each[i]!);
      const out: Room = { voids: [], tight: false };
      for (const [i, moves] of each.entries()) {
        const room = readOne(i, moves, withVoid, beside);
        if (room === null || typeof room === "string") return room;
        pushAll(out.voids, room.voids);
        out.tight ||= room.tight;
      }
      return out;
    },
    quote: (each) => {
      for (const [i, { v }] of all.entries()) run.quoted.set(v.id, each[i]!);
    },
  };
}
