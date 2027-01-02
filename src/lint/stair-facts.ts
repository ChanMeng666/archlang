/**
 * The stair facts `describe()` and the stair rules share: each stair's landings and what cuts them
 * short ({@link storeyStairs}) and the run a climb needs ({@link minimumRun}, {@link leastRun}). The
 * treads and risers a stair draws are `../stair-rise.ts`, re-exported here.
 *
 * Kept apart from the rules (`./rules/stairs.ts`): `describe()` reaches these through
 * `./clearance-facts.ts` and `./stair-step-facts.ts`, so they are on the compile path, and a bundle
 * that takes this file takes none of the stair rules' messages and hints (the playground's compiler
 * chunk is built from whole modules). Its `sameBlock` is the shaft rule's own test
 * (`./block-stair-match.ts`), so the two cannot disagree.
 * What each fact measures, and the standards it reads, is stated at the rules' file head.
 */

import { headAboveStorey } from "../opening-floor.js";
import type { Point } from "../ast.js";
import { outdoorsOf } from "../analyze/access-graph.js";
import { pointInRoomBox, roomBox } from "../analyze/rooms.js";
import { oppositeSide, type Side } from "../algebra/d4.js";
import { groundWalkable, outdoorRing } from "../elements/outdoor.js";
import { normal, rectCorners, sub, unit, type WallSegment } from "../geometry.js";
import { type Arc, arcContainsRay } from "../geometry/arc.js";
import { circleCircle, lineCircleParams } from "../geometry/intersect.js";
import { pointInPolygon, pointOnPolygonEdge, polygonEdges, rectRing, VERTEX_EPS } from "../geometry/polygon.js";
import type { BBox } from "../geometry/rect.js";
import { roomCurveCount, roomEdges } from "../geometry/room-ring.js";
import type { ROutdoor, RRoom, RStair, RStairPiece, RVoid } from "../ir.js";
import {
  boardedFlight,
  flightEnd,
  flightsOf,
  isBlockStair,
  piecesOf,
  type RBlockStair,
  runAxis,
  tailEdge,
  verticalRect as rectOf,
} from "../vertical.js";
import { flightRun } from "../vertical-reach.js";
import { writesRisers } from "./run-standing.js";
import { rectToArc } from "./clearance-measure.js";
import { type BuildingContext, judgesAsDwelling, type LintContext } from "./context.js";
import type { LawnDrop } from "./lawn-ground.js";
import { MODEL_RANGE_MM } from "../num-format.js";
import { drawnRisers, drawnTreads, landingRise, landingRisers, risersBelow, winderRisers } from "../stair-rise.js";
import { sameBlock } from "./block-stair-match.js";
import { climbRise } from "./shaft-neighbours.js";
import { maxOf, minOf } from "../many.js";

export { drawnRisers, drawnTreads, landingRisers, rectOf, winderRisers };

/** The least landing length in a building other than a dwelling: Approved Document K (2013)
 *  1.23a, "an unobstructed length a minimum of 1200mm on each landing" [V]. */
export const NON_DWELLING_LANDING_MM = 1200;

/**
 * The most counted work the stair rules spend on one storey before they decline it (`stair-budget`
 * coverage skip), charged BEFORE the work: one unit per (landing, wall piece / opening / void / room /
 * outdoor surface) the landing measure reads, another for each threshold, one per nearby floor edge and
 * {@link groundWork} for measuring the ground it stands on, and one per (door, stair) and per (door or opening, stair) pair the swing and
 * side-entry rules compare. A count, never a time. The busiest shipped plan spends a few hundred;
 * three hundred stairs, doors and walls on one storey about two hundred thousand.
 */
export const MAX_STAIR_WORK = 2_000_000;

/** How one flight meets a landing between a block stair's flights. */
export interface TurnLeg {
  /** Climbing, the flight that reaches the landing, or the one that leaves it. */
  flight: "arrives" | "leaves";
  /** How far the landing runs along that flight, from the flight's step to its far edge. */
  runs: number;
  /** How high the landing stands over this stop's floor, the rise shared by the drawn risers. On a stop
   *  that comes down it stands below that floor and every wall above it, so past any wall's height. */
  level: number;
}

/** One end of a flight this storey owes a landing, read on the footprint of the flight it ends. A
 *  `turn` is a landing between a block stair's flights, read along one of the two that meet it. */
export interface Landing {
  end: "foot" | "head" | "turn";
  edge: Side;
  /** The footprint of the flight this end belongs to: this storey's run, or, for the head a flight
   *  from the storey below arrives at, that lower flight's footprint. */
  rect: BBox;
  /** That flight's width. */
  width: number;
  /** Width to check for a void at a head that shares this foot. Keep the foot as the clearance row. */
  arrivalWidth?: number;
  /** On a `turn`, the leg read ({@link turnLegs}). */
  turn?: TurnLeg;
}

/** The run's length along its flight axis; on a block stair, the sum of its flights. */
export const runLength = (v: RStair): number => flightsOf(v).reduce((n, f) => n + flightRun(f), 0);

/** The stretch a climb of `v` spreads its rise over: its flights, and the walking line over the winders
 *  it ends on ({@link walkingLineArc}), which climb on past the last flight. */
export const climbLength = (v: RStair): number =>
  runLength(v) + (isBlockStair(v) && v.landings.at(-1)?.exit !== undefined ? walkingLineArc(v.width) : 0);

/**
 * The rectangle beyond edge `e` of `r`, `depth` deep and `width` wide, centred on the edge (the
 * flight band is centred in the footprint).
 */
export function beyond(r: BBox, e: Side, depth: number, width: number): BBox {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  switch (e) {
    case "bottom":
      return { x: cx - width / 2, y: r.y + r.h, w: width, h: depth };
    case "top":
      return { x: cx - width / 2, y: r.y - depth, w: width, h: depth };
    case "right":
      return { x: r.x + r.w, y: cy - width / 2, w: depth, h: width };
    case "left":
      return { x: r.x - depth, y: cy - width / 2, w: depth, h: width };
  }
}

/** How far `p` stands beyond edge `e` of `r`, outward (negative inside the footprint). */
export function pastEdge(r: BBox, e: Side, p: Point): number {
  switch (e) {
    case "bottom":
      return p.y - (r.y + r.h);
    case "top":
      return r.y - p.y;
    case "right":
      return p.x - (r.x + r.w);
    case "left":
      return r.x - p.x;
  }
}

/** The point `d` beyond the centre of edge `e` of `r`. */
function outFrom(r: BBox, e: Side, d: number): Point {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  if (e === "bottom") return { x: cx, y: r.y + r.h + d };
  if (e === "top") return { x: cx, y: r.y - d };
  if (e === "right") return { x: r.x + r.w + d, y: cy };
  return { x: r.x - d, y: cy };
}

/**
 * The ends of `v` this storey owes a landing: the end it is entered from here (its foot when it
 * goes up, its head when it comes down), plus the head of the flight arriving from the storey
 * below when that flight goes up along the same axis and ends somewhere else: a run that continues
 * upward from where the flight below arrives. That head is read on the LOWER flight's footprint,
 * where it actually ends. The other end of a `dir up` flight is on the storey above, not here.
 *
 * Beside a block stair the head is the lower stop's last flight's, and no axis is asked of it: the
 * two ends of a turning stair run different ways. A stop of the same block that comes down boards
 * that same head, so it owes one landing. A stop that does not match is not owed it: the head is left
 * unread (`headUnread`), and the mismatch is the report.
 */
function landingsOf(v: RStair, ctx: LintContext): { landings: Landing[]; headUnread: boolean } {
  const tail = tailEdge(v);
  const own = rectOf(boardedFlight(v));
  const landings: Landing[] = [{ end: v.dir === "up" ? "foot" : "head", edge: tail, rect: own, width: v.width }];
  const below = ctx.building.shaftNeighbours?.get(v.id)?.below?.run;
  if (below?.kind !== "stair" || below.dir !== "up") return { landings, headUnread: false };
  const block = isBlockStair(v) || isBlockStair(below);
  if (!block && runAxis(below) !== runAxis(v)) return { landings, headUnread: false };
  const { flight, edge: head } = flightEnd(below, true);
  const rect = rectOf(flight);
  const same = head === tail && rect.x === own.x && rect.y === own.y && rect.w === own.w && rect.h === own.h;
  if (same) {
    // A shared head belongs to the arriving flight. A continuing foot keeps
    // its own clearance row, with the arriving width for its head-void check.
    if (v.dir === "up") landings[0]!.arrivalWidth = below.width;
    else landings[0]!.width = below.width;
    return { landings, headUnread: false };
  }
  if (block && !sameBlock(v, below)) return { landings, headUnread: true };
  landings.push({ end: "head", edge: head, rect, width: below.width });
  return { landings, headUnread: false };
}

/**
 * Is this stop where block stair `v`'s landings are read? They are read once for each climb, on the
 * stop it climbs from: that storey's walls are the ones standing where a landing stands, and a stop
 * above would report the same landing again. A stop coming down with no matching block rising to it
 * is all the plan says of that climb, so it is read there.
 */
function readsTurns(v: RBlockStair, ctx: LintContext): boolean {
  if (v.dir === "up") return true;
  const below = ctx.building.shaftNeighbours?.get(v.id)?.below?.run;
  return !(below?.kind === "stair" && below.dir === "up" && sameBlock(v, below));
}

/**
 * Each landing between `v`'s flights on this stop, as the leg of the flight that reaches it and the
 * leg of the flight that leaves it, in climbing order. Each leg starts at that flight's step and runs
 * into the landing along that flight's own travel. None on a straight stair.
 */
function turnLegs(v: RStair, ctx: LintContext): Array<[Landing, Landing]> {
  if (!isBlockStair(v) || !readsTurns(v, ctx)) return [];
  const flights = flightsOf(v);
  const up = v.dir === "up";
  const below = up ? risersBelow(v) : undefined;
  const total = up ? drawnRisers(v) : 0;
  const along = (f: RStair, l: RStairPiece): number => (runAxis(f) === "y" ? l.size.h : l.size.w);
  return v.landings.flatMap((piece, i): Array<[Landing, Landing]> => {
    const [a, b] = [flights[i]!, flights[i + 1]!];
    // Winders are steps, not floor to stand on: there is no landing to measure.
    if (piece.winders !== undefined) return [];
    // Compare the wall and the landing above the same floor, before rounding for display.
    const level = below
      ? landingRise(below[i]!, climbRise(v, ctx.ir, ctx.building.shaftNeighbours?.get(v.id)), total)
      : Number.POSITIVE_INFINITY;
    const leg = (f: RStair, edge: Side, flight: TurnLeg["flight"]): Landing => ({
      end: "turn",
      edge,
      rect: rectOf(f),
      width: v.width,
      turn: { flight, runs: along(f, piece), level },
    });
    // A stop drawn `dir down` carries each flight's head as its tail.
    return [
      [
        leg(a, up ? oppositeSide(tailEdge(a)) : tailEdge(a), "arrives"),
        leg(b, up ? tailEdge(b) : oppositeSide(tailEdge(b)), "leaves"),
      ],
    ];
  });
}

/** The landing length this building asks of a flight `width` wide: the width, and in a building
 *  other than a dwelling at least {@link NON_DWELLING_LANDING_MM} (D6, `judgesAsDwelling`). */
export const landingDepth = (width: number, ctx: LintContext): number =>
  judgesAsDwelling(ctx) ? width : Math.max(width, NON_DWELLING_LANDING_MM);

// ── The shared measure, once per storey ─────────────────────────────────────

/** A straight wall span, either solid or the floor through a cased opening. */
interface WallBody {
  seg: WallSegment;
  quad: Point[];
  part: "wall" | "jamb" | "threshold";
}

type IndoorFloor = RRoom | { kind: "threshold"; poly: Point[] };

/** What first stands in a landing, and how far past the step. `ownPiece`: another piece of the
 *  same block stair, which the walking grid keeps off as it keeps off any other run. `landingEnds`:
 *  a landing between the flights simply stops there. `noFloor` with `ground`: outdoor ground stands near
 *  but covers the landing only `depth` deep (RM9.31); `"soft"` when a surface there supports no landing
 *  (RM9.36), so drawing more of it would not help; then `drop`, when what is wrong is a lawn over roofs written lower. */
export interface LandingBlock {
  depth: number;
  what:
    | { wall: WallSegment }
    | { void: RVoid }
    | { noFloor: true; ground?: true | "soft"; drop?: LawnDrop }
    | { ownPiece: true }
    | { landingEnds: true };
}

/** One stair's facts, measured once per storey for every rule. */
export interface StairFacts {
  v: RStair;
  landings: Landing[];
  /** The footprint is a stairwell here (a flight comes down from, or arrives at, this storey). */
  well: boolean;
  /** A flight from below ends somewhere this storey's stop does not stand, on a shaft with a block
   *  stair whose stops do not match, so its head is not among {@link landings}. */
  headUnread: boolean;
  /** Per landing: what cuts it short (`null` when the full depth is clear), or `"curved"` when a
   *  curved wall stands near it and it is not judged. */
  blocks: Array<LandingBlock | null | "curved">;
  /** The landing depth the building asks of each landing. */
  needs: number[];
}

/** Everything the stair rules read on one storey, or `null` past {@link MAX_STAIR_WORK}. */
export interface StoreyStairs {
  stairs: StairFacts[];
  /** Work left for the pairwise rules, a count. */
  left: number;
}

/** The stair work left while the landings are measured: {@link groundDepth} takes its share from it
 *  before it runs, and `over` records that a landing found too little left. */
interface GroundMeter {
  left: number;
  over: boolean;
}

/** Take `n` units from `m` before the work they pay for, or record that the budget is spent. */
function spend(m: GroundMeter, n: number): boolean {
  if (m.over || n > m.left) {
    m.over = true;
    return false;
  }
  m.left -= n;
  return true;
}

const FACTS = new WeakMap<LintContext["verticals"], StoreyStairs | null>();

/**
 * The stair facts of `ctx`'s storey, measured once and shared by the five rules (memoised on the
 * context's runs, which a context spread for a hint keeps, unless it redraws one). `null` when there is no stair, or when measuring the landings would pass
 * {@link MAX_STAIR_WORK} (the caller files `stair-budget`).
 */
export function storeyStairs(ctx: LintContext): StoreyStairs | null {
  if (FACTS.has(ctx.verticals)) return FACTS.get(ctx.verticals)!;
  const stairs = ctx.verticals.filter((v): v is RStair => v.kind === "stair");
  let result: StoreyStairs | null = null;
  if (stairs.length > 0) {
    const owed = stairs.map((v) => landingsOf(v, ctx));
    const landings = owed.map((o) => o.landings);
    const turns = stairs.map((v) => turnLegs(v, ctx));
    const nLandings = landings.reduce((a, l) => a + l.length, 0) + turns.reduce((a, t) => a + 2 * t.length, 0);
    // The storey's outdoor surfaces, which a landing's floor may stand on (RM9.31).
    const ground = outdoorsOf(ctx.ir);
    // Charged before any of it runs: every landing reads every wall piece, void, room and outdoor
    // surface once, each leg of a landing between the flights the same. Each opening adds at
    // most one more wall piece and one threshold. A block stair also reads its other pieces.
    const base =
      nLandings *
        (ctx.wallSegs.length + 2 * ctx.openings.length + ctx.voids.length + ctx.rooms.length + ground.length + 1) +
      stairs.reduce((a, v, i) => a + landings[i]!.reduce((n, l) => n + ownPieces(v, l).length, 0), 0);
    if (base <= MAX_STAIR_WORK) {
      // What is left after it. Measuring the ground ({@link groundDepth}) is charged here, landing by
      // landing, before it runs. A single rectangular room containing the band needs only the
      // room read above. Past the budget, the storey is declined as a whole.
      const meter: GroundMeter = { left: MAX_STAIR_WORK - base, over: false };
      const wallsAt = wallBodies(ctx);
      const bodies = wallsAt(0);
      const arcs = ctx.wallSegs.filter((s) => s.arc !== undefined);
      const curved = (zone: BBox): boolean => arcs.some((s) => rectToArc(zone, s.arc!) < s.thickness / 2);
      const heights = new Map(ctx.ir.walls.map((w) => [w.id, w.height]));
      /** One leg of a landing between the flights: read as far as the landing runs, on the walls that
       *  reach it, and past that, if the leg is short, the landing itself ends. */
      const legBlock = (l: Landing, need: number): StairFacts["blocks"][number] => {
        const { runs, level } = l.turn!;
        const clear = Math.min(need, runs);
        if (curved(beyond(l.rect, l.edge, clear, l.width))) return "curved";
        const reaching = wallsAt(level).filter((b) => (heights.get(b.seg.wallId) ?? Number.POSITIVE_INFINITY) > level);
        const wall = landingBlock(l, clear, ctx, reaching, [], ground, meter);
        if (wall !== null) return wall;
        return clear + VERTEX_EPS < need ? { depth: clear, what: { landingEnds: true } } : null;
      };
      const measured: StoreyStairs = {
        left: 0,
        stairs: stairs.map((v, i) => {
          const ls = [...landings[i]!];
          const needs = ls.map((l) => landingDepth(l.width, ctx));
          const blocks = ls.map((l, j): StairFacts["blocks"][number] => {
            if (curved(beyond(l.rect, l.edge, needs[j]!, l.width))) return "curved";
            return landingBlock(l, needs[j]!, ctx, bodies, ownPieces(v, l), ground, meter);
          });
          const well = ls.some((l) => l.end === "head");
          // One row per landing, for its shorter leg: a landing short both ways is one defect.
          for (const legs of turns[i]!) {
            const need = landingDepth(legs[0].width, ctx);
            const [a, b] = [legBlock(legs[0], need), legBlock(legs[1], need)];
            const second = a !== "curved" && (b === "curved" || (b !== null && (a === null || b.depth < a.depth)));
            ls.push(legs[second ? 1 : 0]);
            needs.push(need);
            blocks.push(second ? b : a);
          }
          return { v, landings: ls, well, headUnread: owed[i]!.headUnread, needs, blocks };
        }),
      };
      measured.left = meter.left;
      if (!meter.over) result = measured;
    }
  }
  FACTS.set(ctx.verticals, result);
  return result;
}

/** The pieces of block stair `v` that can stand in landing `l`: all but the flight `l` ends, floor
 *  no one can stand on, as `verticalObstacles` says to the walking grid. None on a straight stair. */
const ownPieces = (v: RStair, l: Landing): BBox[] => {
  if (!isBlockStair(v)) return [];
  const r = l.rect;
  return piecesOf(v).filter((p) => p.x !== r.x || p.y !== r.y || p.w !== r.w || p.h !== r.h);
};

/** A convex polygon clipped to an axis-aligned rectangle (Sutherland–Hodgman); empty when they
 *  do not meet. Exact for the axis-aligned rectangles and wall quads it is given. */
function clipToRect(poly: readonly Point[], r: BBox): Point[] {
  let pts: Point[] = [...poly];
  const planes: Array<(p: Point) => number> = [
    (p) => p.x - r.x,
    (p) => r.x + r.w - p.x,
    (p) => p.y - r.y,
    (p) => r.y + r.h - p.y,
  ];
  for (const f of planes) {
    if (pts.length === 0) break;
    const next: Point[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      const fa = f(a);
      const fb = f(b);
      if (fa >= 0) next.push(a);
      if (fa >= 0 !== fb >= 0) {
        const t = fa / (fa - fb);
        next.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    pts = next;
  }
  return pts;
}

/** Does this clipped convex polygon cover any floor, or is it a line along a rectangle's edge? */
function hasArea(ps: readonly Point[]): boolean {
  const xs = ps.map((p) => p.x);
  const ys = ps.map((p) => p.y);
  return maxOf(xs) - minOf(xs) > VERTEX_EPS && maxOf(ys) - minOf(ys) > VERTEX_EPS;
}

/** {@link wallBodies} by the storey's segments: a stair read again as redrawn finds them made. */
type WallSlice = (level: number) => WallBody[];
const BODIES = new WeakMap<LintContext["wallSegs"], WallSlice>();

/** Cut a straight wall into quads. Keep each cased opening's cut as floor through the wall,
 *  using the very same jambs and faces. A door's closed leaf stays solid. A curved wall
 *  is not here: a landing it stands near is not judged (`curved-landing-wall`). */
function wallBodies(ctx: LintContext): WallSlice {
  const made = BODIES.get(ctx.wallSegs);
  if (made) return made;
  const slices: Array<(out: WallBody[], level: number) => void> = [];
  for (const seg of ctx.wallSegs) {
    if (seg.arc) continue;
    const len = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y);
    if (len <= 0) continue;
    const dir = unit(sub(seg.b, seg.a));
    const n = normal(dir);
    const h = seg.thickness / 2;
    // The spans of this segment's cased openings, as [from, to, head].
    const cuts: Array<[number, number, number]> = [];
    for (const o of ctx.openings) {
      const host = o.host;
      if (!host || host.wallId !== seg.wallId || host.index !== seg.index) continue;
      const t = (o.at.x - seg.a.x) * dir.x + (o.at.y - seg.a.y) * dir.y;
      cuts.push([t - o.width / 2, t + o.width / 2, headAboveStorey(o)]);
    }
    cuts.sort((p, q) => p[0] - q[0]);
    slices.push((out, level) => {
      const span = (t0: number, t1: number, open: boolean): void => {
        if (t1 - t0 <= VERTEX_EPS) return;
        const p0 = { x: seg.a.x + dir.x * t0, y: seg.a.y + dir.y * t0 };
        const p1 = { x: seg.a.x + dir.x * t1, y: seg.a.y + dir.y * t1 };
        out.push({
          seg,
          part: open ? "threshold" : cuts.length ? "jamb" : "wall",
          quad: [
            { x: p0.x + n.x * h, y: p0.y + n.y * h },
            { x: p1.x + n.x * h, y: p1.y + n.y * h },
            { x: p1.x - n.x * h, y: p1.y - n.y * h },
            { x: p0.x - n.x * h, y: p0.y - n.y * h },
          ],
        });
      };
      let from = 0;
      for (const [c0, c1, head] of cuts) {
        // Filter before merging: where cuts overlap, either opening can clear this level.
        if (head <= level) continue;
        span(from, Math.min(c0, len), false);
        span(Math.max(from, c0), Math.min(c1, len), true);
        from = Math.max(from, c1);
      }
      span(from, len, false);
    });
  }
  // Keep the ground slice shared with redraws. Each turn leg has already paid for
  // one slice (at most one body per segment plus two per opening).
  let base: WallBody[] | undefined;
  const slice = (level: number): WallBody[] => {
    if (base && (level === 0 || ctx.openings.length === 0)) return base;
    const out: WallBody[] = [];
    for (const add of slices) add(out, level);
    if (level === 0) base = out;
    return out;
  };
  BODIES.set(ctx.wallSegs, slice);
  return slice;
}

/** How far past landing `l`'s step `poly` first stands in `probe`, the middle half of the landing's band:
 *  `null` when it misses it, or only touches it and `solid` is asked. */
function standsAt(
  poly: readonly Point[],
  l: Pick<Landing, "rect" | "edge">,
  probe: BBox,
  solid: boolean,
): number | null {
  const clipped = clipToRect(poly, probe);
  if (clipped.length < 3 || (solid && !hasArea(clipped))) return null;
  let d = Infinity;
  for (const p of clipped) d = Math.min(d, pastEdge(l.rect, l.edge, p));
  return Math.max(0, d);
}

/**
 * How deep the floor beyond the foot and beyond the head of `v` stands clear of the stair's own other
 * pieces, each up to `need`: what {@link landingBlock} reads as `ownPiece`, for a stair a hint is about to
 * quote, so a redrawing never takes the landing its own stair is stepped off onto.
 */
export function ownLandingClear(v: RStair, need: number): [foot: number, head: number] {
  const clear = (top: boolean): number => {
    const { flight, edge } = flightEnd(v, top);
    const l: Landing = { end: top ? "head" : "foot", edge, rect: rectOf(flight), width: v.width };
    const probe = beyond(l.rect, edge, need, l.width / 2);
    return ownPieces(v, l).reduce(
      (n, p) => Math.min(n, standsAt(rectCorners(p.x, p.y, p.w, p.h), l, probe, false) ?? need),
      need,
    );
  };
  return [clear(false), clear(true)];
}

/**
 * How deep the floor stands clear beyond landing `l`'s step, up to `need`: the nearest wall body
 * (cased openings cut out), another of the stair's own `pieces` or, at a foot, `void`, met across
 * the MIDDLE HALF of the flight's width (so a flank wall drawn to the flight's edge, or 50 mm into
 * it, is not read as standing across it), and the floor itself: rooms, thresholds and walkable ground
 * must cover that band continuously from the step ({@link groundDepth}, charged to `meter` first).
 * `null` when the full depth is clear. A `turn` stands at height, on nothing of this storey, so
 * only walls are read of it: a void under it is no matter, and it needs no room.
 */
function landingBlock(
  l: Landing,
  need: number,
  ctx: LintContext,
  bodies: readonly WallBody[],
  pieces: readonly BBox[],
  ground: readonly ROutdoor[],
  meter: GroundMeter,
): LandingBlock | null {
  const r = l.rect;
  const probe = beyond(r, l.edge, need, l.width / 2);
  let best: LandingBlock | null = null;
  const consider = (poly: readonly Point[], what: LandingBlock["what"], jamb = false): void => {
    // A touch is not an overlap: a wall whose face is the landing's edge stands beside it, not in it,
    // and so does a void that ends at the step (the stairwell of a flight below, under this one).
    const d = standsAt(poly, l, probe, jamb || l.end === "turn" || "void" in what);
    if (d === null) return;
    if (d + VERTEX_EPS < need && (best === null || d < best.depth)) best = { depth: d, what };
  };
  const indoors: IndoorFloor[] = [];
  for (const b of bodies) {
    // A jamb exactly on the side of the band leaves the full clear width.
    if (b.part !== "threshold") consider(b.quad, { wall: b.seg }, b.part === "jamb");
    else if (l.end !== "turn" && standsAt(b.quad, l, probe, true) !== null)
      indoors.push({ kind: "threshold", poly: b.quad });
  }
  for (const p of pieces) consider(rectCorners(p.x, p.y, p.w, p.h), { ownPiece: true });
  if (l.end === "foot")
    for (const vd of ctx.voids)
      consider(rectRing({ x: vd.at.x, y: vd.at.y, w: vd.size.w, h: vd.size.h }), { void: vd });
  const blocked = best as LandingBlock | null;
  const clear = blocked === null ? need : blocked.depth;
  if (l.end !== "turn" && clear > 0 && ctx.rooms.length > 0) {
    const band = beyond(r, l.edge, clear, l.width / 2);
    for (const room of ctx.rooms) {
      if (!nearBand(room, band)) continue;
      // A rectangle can prove the whole landing indoors without reading any outdoor rings.
      const { at, size } = room;
      if (
        !room.poly &&
        at.x <= band.x &&
        at.y <= band.y &&
        at.x + size.w >= band.x + band.w &&
        at.y + size.h >= band.y + band.h
      )
        return blocked;
      indoors.push(room);
    }
    const near = ground.filter((o) => nearBand(o, band));
    // A paved site may have a complex outline. Do not charge it to an indoor landing.
    if (indoors.length && near.length) {
      const inside = groundDepth(l, clear, indoors, meter, () => false);
      if (inside === null || inside + VERTEX_EPS >= clear) return blocked;
    }
    const { soft, drop } = softGround(near, indoors, outFrom(r, l.edge, clear / 2), ctx.building, meter);
    // Rooms and thresholds supply floor even over a soft outdoor surface. Paint them last.
    const g = groundDepth(l, clear, [...near, ...indoors], meter, soft);
    if (g !== null && g + VERTEX_EPS < clear)
      return {
        depth: g,
        what: {
          noFloor: true,
          ...(near.length ? { ground: near.some(soft) ? "soft" : true } : {}),
          ...(drop ? { drop } : {}),
        },
      };
  }
  return blocked;
}

/** A point in a landing's own frame: `u` past the step (outward), `v` across the flight. */
interface BandPt {
  p: Point;
  u: number;
  v: number;
}

interface BandEdge {
  a: BandPt;
  b: BandPt;
  band: boolean;
  arc?: Arc;
}

/** The middle half of landing `l`'s band, `depth` deep, as `v` bounds across the flight. */
function bandAcross(l: Landing, depth: number): { lo: number; hi: number } {
  const b = beyond(l.rect, l.edge, depth, l.width / 2);
  return l.edge === "top" || l.edge === "bottom" ? { lo: b.x, hi: b.x + b.w } : { lo: b.y, hi: b.y + b.h };
}

/** A box only rejects distant floors. The measure reads each remaining ring. */
function nearBand({ at, size }: RRoom | ROutdoor, b: BBox): boolean {
  return at.x <= b.x + b.w && at.x + size.w >= b.x && at.y <= b.y + b.h && at.y + size.h >= b.y;
}

/**
 * Which of the surfaces `near` a landing support none (RM9.36): `water`, a `planting` bed, and a `lawn` that hangs
 * in the air, one drawn on a storey above the ground whose landing (its middle, `p`) lies over no lower storey
 * ({@link BuildingContext.lawnInAir}). Doors read the wider {@link groundWalkable}.
 */
function softGround(
  near: readonly ROutdoor[],
  indoors: readonly IndoorFloor[],
  p: Point,
  building: BuildingContext,
  meter: GroundMeter,
): { soft: (o: ROutdoor) => boolean; drop?: LawnDrop } {
  let drop: LawnDrop | undefined;
  const inAir =
    near.some((o) => o.surface === "lawn") &&
    (building.lawnInAir?.(p, (n) => spend(meter, n), {
      here: () => lawnAt(near, indoors, p, meter),
      drop: (d) => {
        drop = d;
      },
    }) ??
      false);
  return {
    soft: (o) => !groundWalkable(o.surface) || o.surface === "planting" || (o.surface === "lawn" && inAir),
    ...(drop ? { drop } : {}),
  };
}

/**
 * Is a lawn what is on top at `p`: the ground drawn last there, with no indoor floor over it? Where `p` is only on a
 * lawn's edge and other ground holds it too, no lawn is, whichever of the two is written first.
 */
function lawnAt(near: readonly ROutdoor[], indoors: readonly IndoorFloor[], p: Point, meter: GroundMeter): boolean {
  let lawn = false;
  let other = false;
  for (const o of near) {
    // A lawn's ring is read once more, for its edge.
    if (!spend(meter, (o.surface === "lawn" ? 2 : 1) * ringEdges(o))) return false;
    const ring = outdoorRing(o);
    if (!pointInPolygon(p.x, p.y, ring)) continue;
    if (o.surface !== "lawn") other = true;
    else {
      lawn = true;
      if (!pointOnPolygonEdge(p, ring, VERTEX_EPS)) other = false;
    }
  }
  return (
    lawn &&
    !other &&
    indoors.every(
      (f) =>
        spend(meter, ringEdges(f)) &&
        !(f.kind === "room" ? pointInRoomBox(p, roomBox(f)) : pointInPolygon(p.x, p.y, f.poly)),
    )
  );
}

/** Charge for the actual boundary read, including a circle's single arc. */
const ringEdges = (o: IndoorFloor | ROutdoor): number =>
  o.kind === "room" ? roomCurveCount(o) : (o.poly?.length ?? 4);

/**
 * The counted work {@link groundDepth} may spend measuring a landing, an upper bound, given `band`
 * edges that reach into the band, `lines` edges that cross some line across it (`band` among them)
 * and `rings` surfaces with such an edge: at most `band² + 4·band + 2` depths where the cover can
 * change (the band's two ends, both ends and both side crossings of each band edge, a crossing per
 * pair of them, which also bounds the pairs intersected), and on the line between each two, every
 * crossing edge read once and its crossings sorted (one unit per crossing per binary digit of their
 * count), and each of at most `band + rings` spans painted over at most `2·(band + rings) + 1` runs.
 */
export const groundWork = (band: number, lines: number, rings: number): number => {
  const spans = band + rings;
  let digits = 0;
  for (let n = lines; n > 0; n = Math.floor(n / 2)) digits++;
  return (band * band + 4 * band + 2) * (lines * (1 + digits) + spans * (2 * spans + 1));
};

/**
 * How deep the floor covers landing `l`'s band past its step, up to `depth`: the
 * band is the middle half of the flight's width, the one the walls are read across. A point is on
 * walkable ground when the TOPMOST surface holding it (the last, in element order, which is draw
 * order) is not `soft` ({@link softGround}), or a room or cased opening covers it. Measured on the surfaces' shapes,
 * never their boxes. The cover of a line across the band can only change at an edge end,
 * a depth extreme of an arc, a crossing of the band's side or a crossing of two edges,
 * so one line between each two such depths decides its slab. Only an edge whose depths meet the
 * band's is read on a line (the others cross none of them), and only one that also reaches across
 * into it moves the cover. Returns the depth of the first slab not covered (a gap no wider than
 * {@link VERTEX_EPS} is a seam, not a gap), `depth` when every one is, or `null` when `meter` has too
 * little left: first for reading the nearby rings, then for {@link groundWork}, each taken before
 * that work runs.
 */
function groundDepth(
  l: Landing,
  depth: number,
  near: readonly (IndoorFloor | ROutdoor)[],
  meter: GroundMeter,
  soft: (o: ROutdoor) => boolean,
): number | null {
  if (near.length === 0) return 0;
  if (
    !spend(
      meter,
      near.reduce((n, o) => n + ringEdges(o), 0),
    )
  )
    return null;
  const { lo, hi } = bandAcross(l, depth);
  const across = l.edge === "top" || l.edge === "bottom";
  const at = (p: Point): BandPt => ({ p, u: pastEdge(l.rect, l.edge, p), v: across ? p.x : p.y });
  const rings: Array<{ walk: boolean; lines: BandEdge[] }> = [];
  let arcs = 0;
  for (const o of near) {
    const lines: BandEdge[] = [];
    const line = (a: BandPt, b: BandPt): void => {
      if (Math.min(a.u, b.u) >= depth || Math.max(a.u, b.u) <= 0) return;
      lines.push({ a, b, band: Math.min(a.v, b.v) < hi && Math.max(a.v, b.v) > lo });
    };
    if (o.kind === "room") {
      for (const e of roomEdges(o)) {
        if (e.t === "line") line(at(e.a), at(e.b));
        else {
          const { arc } = e;
          const { u } = at(arc.center);
          if (u - arc.r >= depth || u + arc.r <= 0) continue;
          lines.push({ a: at(arc.a), b: at(arc.b), band: true, arc });
          arcs++;
        }
      }
    } else {
      for (const [a, b] of polygonEdges(o.kind === "threshold" ? o.poly : outdoorRing(o))) line(at(a), at(b));
    }
    // Keep the unwalkable rings in draw order: a bed can cover paving.
    if (lines.length) rings.push({ walk: o.kind !== "outdoor" || !soft(o), lines });
  }
  const bandEdges = rings.flatMap((ring, k) => ring.lines.filter((e) => e.band).map((e) => ({ ring: k, ...e })));
  const lineCount = rings.reduce((n, ring) => n + ring.lines.length, 0);
  // Charge each arc as two edges: up to two hits per line or pair, and eight cuts
  // (two ends, two depth extremes and two crossings of each side).
  if (!spend(meter, groundWork(bandEdges.length + arcs, lineCount + arcs, rings.length))) return null;
  const cuts: number[] = [0, depth];
  const cut = (u: number): void => {
    if (u > 0 && u < depth) cuts.push(u);
  };
  for (const { a, b, arc } of bandEdges) {
    cut(a.u);
    cut(b.u);
    if (arc) {
      const c = at(arc.center);
      cut(c.u - arc.r);
      cut(c.u + arc.r);
      for (const side of [lo, hi]) {
        if (Math.abs(side - c.v) > arc.r) continue;
        const offset = Math.sqrt(arc.r ** 2 - (side - c.v) ** 2);
        cut(c.u - offset);
        cut(c.u + offset);
      }
    } else {
      for (const side of [lo, hi])
        if ((a.v - side) * (b.v - side) < 0) cut(a.u + ((side - a.v) * (b.u - a.u)) / (b.v - a.v));
    }
  }
  for (let i = 0; i < bandEdges.length; i++)
    for (let j = i + 1; j < bandEdges.length; j++) {
      const e = bandEdges[i]!;
      const f = bandEdges[j]!;
      if (e.ring === f.ring) continue;
      // The supporting circles may add harmless cuts outside the arcs. Only the
      // swept part of each arc contributes floor on the line between two cuts.
      if (e.arc && f.arc) {
        for (const p of circleCircle(e.arc.center, e.arc.r, f.arc.center, f.arc.r)) cut(at(p).u);
        continue;
      }
      const arc = e.arc ?? f.arc;
      if (arc) {
        const { a, b } = e.arc ? f : e;
        for (const t of lineCircleParams(a.p, sub(b.p, a.p), arc.center, arc.r))
          if (t >= 0 && t <= 1) cut(a.u + t * (b.u - a.u));
        continue;
      }
      const den = (e.b.u - e.a.u) * (f.b.v - f.a.v) - (e.b.v - e.a.v) * (f.b.u - f.a.u);
      if (den === 0) continue;
      const t = ((f.a.u - e.a.u) * (f.b.v - f.a.v) - (f.a.v - e.a.v) * (f.b.u - f.a.u)) / den;
      const s = ((f.a.u - e.a.u) * (e.b.v - e.a.v) - (f.a.v - e.a.v) * (e.b.u - e.a.u)) / den;
      if (t < 0 || t > 1 || s < 0 || s > 1) continue;
      cut(e.a.u + t * (e.b.u - e.a.u));
    }
  cuts.sort((a, b) => a - b);
  /** Is the line `u` past the step covered by walkable ground, side to side? */
  const covered = (u: number): boolean => {
    // Painted in draw order: each surface sets what lies under it, so the last one holding a point decides.
    let runs: Array<{ from: number; to: number; walk: boolean }> = [{ from: lo, to: hi, walk: false }];
    for (const ring of rings) {
      const xs: number[] = [];
      for (const { a, b, arc } of ring.lines) {
        if (arc) {
          const c = at(arc.center);
          const d = arc.r ** 2 - (u - c.u) ** 2;
          if (d <= 0) continue;
          const p = outFrom(l.rect, l.edge, u);
          const offset = Math.sqrt(d);
          for (const v of [c.v - offset, c.v + offset])
            if (arcContainsRay(arc, across ? { x: v, y: p.y } : { x: p.x, y: v })) xs.push(v);
        } else if (a.u <= u !== b.u <= u) xs.push(a.v + ((u - a.u) * (b.v - a.v)) / (b.u - a.u));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const from = Math.max(lo, xs[i]!);
        const to = Math.min(hi, xs[i + 1]!);
        if (to <= from) continue;
        const next: typeof runs = [];
        for (const r of runs) {
          if (r.to <= from || r.from >= to) {
            next.push(r);
            continue;
          }
          if (r.from < from) next.push({ from: r.from, to: from, walk: r.walk });
          next.push({ from: Math.max(r.from, from), to: Math.min(r.to, to), walk: ring.walk });
          if (r.to > to) next.push({ from: to, to: r.to, walk: r.walk });
        }
        runs = next;
      }
    }
    return runs.every((r) => r.walk || r.to - r.from <= VERTEX_EPS);
  };
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [a, b] = [cuts[i]!, cuts[i + 1]!];
    if (b - a <= VERTEX_EPS) continue;
    if (!covered((a + b) / 2)) return a;
  }
  return depth;
}

/** The figures {@link minimumRun} reads, from the ruleset. */
export interface StairLimits {
  stairMaxRiseMm: number;
  stairMinGoingMm: number;
  stairMaxPitchRatio: number | null;
}

/** Can {@link minimumRun} judge with these limits? A riser limit finite and above zero, a going
 *  finite and not negative, a pitch cap absent or finite and above zero. Anything else (a caller's
 *  `ruleset` override) is declined: no loop, no `Infinity` or `NaN` in a message. */
export function stairLimitsValid(rules: StairLimits): boolean {
  const { stairMaxRiseMm: r, stairMinGoingMm: g, stairMaxPitchRatio: p } = rules;
  return Number.isFinite(r) && r > 0 && Number.isFinite(g) && g >= 0 && (p === null || (Number.isFinite(p) && p > 0));
}

/** The going a riser asks for: at least `stairMinGoingMm` and, with a pitch cap, the riser over it. */
const goingFor = (riser: number, rules: StairLimits): number =>
  Math.max(rules.stairMinGoingMm, rules.stairMaxPitchRatio === null ? 0 : riser / rules.stairMaxPitchRatio);

/**
 * The shortest run (mm) a stair of `landings` landings climbing `rise` needs under the ruleset: the
 * fewest risers no higher than `stairMaxRiseMm` (fewer risers mean fewer goings, so the shortest
 * run), each going at least `stairMinGoingMm` and, with a pitch cap, at least the riser over it. One
 * going fewer than risers, because the top step is the floor above, and one fewer again per landing,
 * because a flight ends on its landing the same way. Closed form: one `ceil` and one correction for
 * floating-point dust, no loop and no trigonometry. `null` when the limits or the rise cannot be
 * judged ({@link stairLimitsValid}; a rise finite and above zero) or the run is not finite or longer
 * than the modelling range (`MODEL_RANGE_MM`).
 */
export function minimumRun(
  rise: number,
  rules: StairLimits,
  landings = 0,
): { risers: number; riser: number; going: number; goings: number; run: number } | null {
  if (!stairLimitsValid(rules) || !Number.isFinite(rise) || rise <= 0) return null;
  const max = rules.stairMaxRiseMm;
  let n = Math.max(1, Math.ceil(rise / max));
  if (n > 1 && (n - 1) * max >= rise) n -= 1;
  else if (n * max < rise) n += 1;
  const riser = rise / n;
  const going = goingFor(riser, rules);
  // More landings than the climb has goings to give up leave none, never fewer.
  const goings = Math.max(0, n - 1 - landings);
  const run = goings * going;
  // A run longer than anything the plan can draw is no measurement to quote.
  if (!Number.isFinite(run) || !Number.isFinite(going) || run > MODEL_RANGE_MM) return null;
  return { risers: n, riser, going, goings, run };
}

/** What {@link minimumRun} answers when it can judge. */
export type RunNeed = NonNullable<ReturnType<typeof minimumRun>>;

/**
 * How many riser counts {@link flightsShort} tries, from the fewest up. Under a pitch cap the going
 * shrinks as risers are added only until it reaches `stairMinGoingMm`, a riser or two on under every
 * shipped profile; only a caller's ruleset with next to no least going gets this far. A count, so
 * the rule stays linear in the flights.
 */
export const MAX_RISER_TRIES = 64;

/** What a block stair's flights lack when their sum passes and they cannot hold the goings whole. */
export interface FlightsShort {
  /** The whole goings each flight holds, in climbing order, at the fewest risers. */
  held: number[];
  /** The flights to lengthen, each to its next whole going, the nearest first. */
  lengthen: Array<{ from: number; to: number }>;
}

/** The whole goings of `going` mm a flight of `run` mm holds. */
const goingsIn = (run: number, going: number): number => Math.floor((run + VERTEX_EPS) / going);

/**
 * Do block stair `v`'s flights fail to hold their goings whole, although their sum passes? The sum
 * can pass with each flight ending short of a whole going: 1210 + 1210 mm is the 2420 mm that 11
 * goings of 220 mm need, and each holds 5, so that stair climbs 2750 mm on 12 risers of 229 mm.
 *
 * Every riser count from the fewest is tried while the going still shrinks, because one more riser
 * can shorten the going under a pitch cap by more than it costs: 1320 + 1320 mm fails at the 13
 * risers and 235 mm of `uk-residential-advisory`, and holds 6 + 6 at 14 risers and 220 mm. Once the
 * going stands at `stairMinGoingMm` another riser only owes another going, so the answer is final.
 * `null` when the flights hold them, or the sum is the answer ({@link minimumRun}), as on a straight
 * stair, whose one flight is never cut short; `"undecided"` past {@link MAX_RISER_TRIES}.
 */
export function flightsShort(
  v: RStair,
  rise: number,
  rules: StairLimits,
  need: RunNeed,
): FlightsShort | "undecided" | null {
  if (!isBlockStair(v) || runLength(v) + VERTEX_EPS < need.run) return null;
  const runs = flightsOf(v).map(flightRun);
  const held = (going: number): number[] => runs.map((r) => goingsIn(r, going));
  const total = (xs: readonly number[]): number => xs.reduce((n, x) => n + x, 0);
  for (let tries = 0; tries < MAX_RISER_TRIES; tries++) {
    const risers = need.risers + tries;
    const going = goingFor(rise / risers, rules);
    if (going <= 0 || total(held(going)) >= risers - 1 - landingGoings(v, rules.stairMinGoingMm)) return null;
    if (going === rules.stairMinGoingMm) {
      const at = held(need.going);
      const lengthen = runs
        .map((from, i) => ({ from, to: (at[i]! + 1) * need.going }))
        .sort((a, b) => a.to - a.from - (b.to - b.from));
      return { held: at, lengthen: lengthen.slice(0, need.goings - total(at)) };
    }
  }
  return "undecided";
}

/** A flight whose treads are shallower than the ruleset asks. */
export interface TightFlight {
  /** Its number, from 1 in climbing order. */
  flight: number;
  risers: number;
  run: number;
  /** The going each of its treads needs. */
  going: number;
  /** The run its treads need at that going. */
  need: number;
  /** It writes no `risers`: the two treads any flight draws at least do not fit it. */
  unwritten?: true;
}

/**
 * The flights of `v` that write more `risers` than their run holds treads of `stairMinGoingMm`
 * (card RM9.501): a count written past that would otherwise clear `W_STAIR_RISER_TOO_HIGH` on treads
 * no foot fits. Judged under valid limits only ({@link stairLimitsValid}).
 */
export function tightFlights(v: RStair, rules: StairLimits): TightFlight[] {
  if (!writesRisers(v) || !stairLimitsValid(rules)) return [];
  return flightsOf(v).flatMap((f, i) => {
    if (f._risers === undefined) return [];
    const run = flightRun(f);
    const going = rules.stairMinGoingMm;
    const need = (f._risers - 1) * going;
    return run + VERTEX_EPS < need ? [{ flight: i + 1, risers: f._risers, run, going, need }] : [];
  });
}

/**
 * The flights of a turning stair too steep on their own, although the whole climb passes and
 * {@link tightFlights} finds none (card RM9.503). Two kinds. One writes `risers` whose treads hold the least going,
 * but under a pitch cap the riser the storey is climbed on asks a longer one ({@link goingFor}): 2 risers on 220 mm
 * climb 211 mm at 43.8 degrees. The other writes none and is so short that the two treads any flight draws at
 * least do not fit it; a longer one draws a tread per nominal going, a count nobody wrote, and is judged only as
 * part of the climb.
 */
export function steepFlights(v: RStair, rise: number, rules: StairLimits): TightFlight[] {
  if (!isBlockStair(v) || !stairLimitsValid(rules) || !(rise > 0)) return [];
  const capped = goingFor(rise / drawnRisers(v), rules);
  return flightsOf(v).flatMap((f, i): TightFlight[] => {
    const run = flightRun(f);
    const unwritten = f._risers === undefined;
    if (unwritten && run + VERTEX_EPS >= 2 * rules.stairMinGoingMm) return [];
    const treads = unwritten ? drawnTreads(v)[i]! : f._risers! - 1;
    const going = unwritten ? rules.stairMinGoingMm : capped;
    const need = treads * going;
    if (run + VERTEX_EPS >= need) return [];
    return [{ flight: i + 1, risers: treads + 1, run, going, need, ...(unwritten ? { unwritten } : {}) }];
  });
}

/**
 * The run `clearances` quotes against `v`: {@link minimumRun}'s, or, where {@link flightsShort}
 * reports, what the flights come to once lengthened, so a run under it is the warning's reading. Where
 * a flight's written `risers` do not fit it ({@link tightFlights}), no less than the flights come to
 * with room for them.
 */
export function leastRun(v: RStair, rise: number, rules: StairLimits, need: RunNeed): number {
  const own = tightFlights(v, rules);
  const tight = own.length > 0 ? own : steepFlights(v, rise, rules);
  const roomy = tight.length > 0 ? tight.reduce((n, t) => n + (t.need - t.run), runLength(v)) : 0;
  return Math.max(roomy, runNeeded(v, rise, rules, need));
}

function runNeeded(v: RStair, rise: number, rules: StairLimits, need: RunNeed): number {
  const short = flightsShort(v, rise, rules, need);
  if (short === null || short === "undecided") return need.run;
  return short.lengthen.reduce((n, l) => n + (l.to - l.from), runLength(v));
}

/**
 * The goings a winder landing of `winders` tapered steps earns on a stair `width` wide, against a
 * least going of `going` mm: no more than it has winders, and no more than whole goings fit on the
 * walking line where it crosses the landing, the quarter arc of radius `width / 2` round the inner
 * corner. Geometry only: no figure of any standard. Four or eight winders on a 1000 mm stair at a
 * 220 mm going earn three, since the arc is 785 mm.
 */
export function winderGoings(winders: number, width: number, going: number): number {
  if (!(going > 0)) return winders;
  const arc = walkingLineArc(width);
  return Math.min(winders, Math.floor((arc + VERTEX_EPS) / going));
}

/** The walking line across a winder landing of a stair `width` wide: the quarter arc of radius
 *  `width / 2` round its inner corner (mm). The landing's tread lines fan from that corner at
 *  equal angles (`winderTreads`), so each of its `n` winders takes `arc / n` of it. */
export function walkingLineArc(width: number): number {
  return (Math.PI / 2) * (width / 2);
}

/** The goings a block stair's landings take off its flights: one per level landing, which is one
 *  going, and {@link winderGoings} per winder landing, judged at `going`, the profile's least. */
export const landingGoings = (v: RStair, going: number): number =>
  isBlockStair(v)
    ? v.landings.reduce((n, l) => n + (l.winders === undefined ? 1 : winderGoings(l.winders, v.width, going)), 0)
    : 0;
