/**
 * Stair safety (plan-soundness PS2.11e, the stair bullets, and PS2.34): a door swinging over a
 * flight or its landing, a flight with no landing at its foot or head, a doorway onto a flight's
 * side, a void where a flight arrives, a flight too short to climb its storey, and (issue #364)
 * furniture standing on a flight or its landing.
 *
 * Every rule reads facts the plan states: the stair's footprint (`at`, `size`), its flight width
 * (`width`, else the footprint's cross extent) and its `dir`, which fix the flight's axis and the
 * end it is entered from (`tailEdge`, `src/vertical.ts`); the same id on the storey below
 * ({@link import("../context.js").BuildingContext.shaftNeighbours}); door swings (`doorLeaves`, the
 * quarter-disc of each leaf the renderer draws); wall bodies; `void` footprints; and the storey height,
 * read only where the plan authors one (`describe().heights`).
 *
 * **Which end is which.** On a storey where a flight is `dir up` it is entered at its FOOT; where
 * it is `dir down`, at its HEAD (the floor you step off onto from the flight below). A storey
 * whose run continues upward from a flight arriving from below (`townhouse`'s middle storey) owes
 * both: the foot it is boarded at and the head the flight below arrives at, read off that run's
 * own tail as `arrivalRuns` reads it.
 *
 * **The landing** is the square beyond an end as wide as the flight and as deep as it is wide:
 * Approved Document K (2013) 1.20, "At the top and bottom of every flight, provide landings the
 * width and length at least as great as the smallest width of the flight" [V]; 1.21b, kept clear
 * of permanent obstructions [V]. In a building other than a dwelling it is at least 1200 mm long
 * (1.23a) [V]. The flight band is centred in the footprint (`stairGlyph`).
 *
 * **A block stair** (flights and landings, issue #362) is read piece by piece, never as its
 * bounding box, whose notch is floor. Its foot is the first flight's and its head the last's, and
 * its other pieces stand in those landings as they stand in the walking grid. The run is the sum of
 * the flights against a {@link minimumRun} that takes one going off per landing, so a stair too
 * short is reported once, for the whole stair, and so is a sum that passes on flights that cannot
 * hold the goings whole ({@link flightsShort}). The head a flight from below arrives at is the head
 * of the lower stop's last flight, read on that flight's footprint.
 *
 * **A landing between its flights** is read leg by leg ({@link turnLegs}): along the flight that
 * reaches it and along the flight that leaves it, each as far as the landing runs. The length of the
 * walking line is no measure: it passes a half-turn landing 2200 × 500 at 1700 mm, with 500 mm to
 * step off onto. `E_STAIR_PIECES` asks each flight to meet its landing whole, so at a corner, where
 * the legs lie on two axes, each is at least `width` already; what can cut one short there is a wall,
 * or the longer landing of a building other than a dwelling. In line and at a half-turn both legs lie
 * on one axis, and nothing else holds the length.
 *
 * The rise of a block spreads over its flights, its landings level ({@link lowParts}).
 *
 * That head is read only between stops of one stair. Where a block stair's stops do not match, the
 * mismatch is the report (`W_SHAFT_FOOTPRINT_MISMATCH`), and a head measured against pieces it does
 * not end in would only say what is not so. Each stop is then read as what it says: one that comes
 * down is a stairwell by its own `dir`; one that rises stands as any stair rising from its floor,
 * a block whole and a straight flight by its low end, because nothing arriving was read to make it
 * a stairwell.
 *
 * Each rule files the `block-stair` coverage skip where its own reading is only part of the answer:
 * a head from below was not read ({@link StairFacts.headUnread}), or a caller's ruleset leaves more
 * riser counts to try than are tried ({@link MAX_RISER_TRIES}). A rule with nothing to compare files
 * nothing.
 */

import type { Point } from "../../ast.js";
import { onFootprint, outdoorsOf, pointInRoomBox } from "../../analyze.js";
import { det, oppositeSide, type Side } from "../../algebra/d4.js";
import type { Diagnostic } from "../../diagnostics.js";
import { groundWalkable, outdoorRing } from "../../elements/outdoor.js";
import { TREAD_GOING_MM, treadCount } from "../../elements/vertical-glyphs.js";
import { cutPlaneLayer } from "../../fixtures-catalog.js";
import {
  doorLeaves,
  type DoorSwing,
  normal,
  rectCorners,
  sectorIntersectsRect,
  sub,
  unit,
  type WallSegment,
} from "../../geometry.js";
import { VERTEX_EPS, rectRing } from "../../geometry/polygon.js";
import { type BBox, rectOverlapAmounts, rectsOverlap } from "../../geometry/rect.js";
import type { RDoor, ROpening, ROutdoor, RStair, RStairPiece, RVoid } from "../../ir.js";
import {
  boardedFlight,
  flightEnd,
  flightRun,
  flightsOf,
  isBlockStair,
  piecesOf,
  type RBlockStair,
  roomOfVertical,
  runAxis,
  tailEdge,
  winderTreads,
} from "../../vertical.js";
import { openingClauseOf, wallRef } from "../../wall-ref.js";
import { rectToArc } from "../clearance-measure.js";
import { judgesAsDwelling, type LintContext, type LintRule } from "../context.js";
import { openingName, wallPhrase, withStorey } from "../element-phrases.js";
import { deficitMm, mm } from "../measure.js";
import { cite } from "../rule-ref.js";
import { MODEL_RANGE_MM } from "../../num-format.js";
import { sameBlock } from "./vertical.js";

/** The clear depth a door's swing must leave at the foot of a flight in a dwelling: Approved
 *  Document K (2013) 1.24 and Diagram 1.8, "at least 400mm" across the flight's width [V]. */
export const FOOT_DOOR_CLEAR_MM = 400;

/** The least landing length in a building other than a dwelling: Approved Document K (2013)
 *  1.23a, "an unobstructed length a minimum of 1200mm on each landing" [V]. */
export const NON_DWELLING_LANDING_MM = 1200;

/**
 * The most counted work the stair rules spend on one storey before they decline it (`stair-budget`
 * coverage skip), charged BEFORE the work: one unit per (landing, wall piece / opening / void / room /
 * outdoor surface) the landing measure reads, one per ring edge near a landing off every room and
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
  /** How high the landing stands over this stop's floor, the rise spread over the flights. On a stop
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
  /** On a `turn`, the leg read ({@link turnLegs}). */
  turn?: TurnLeg;
}

/** A stair's footprint rectangle. */
const rectOf = (v: { at: Point; size: { w: number; h: number } }): BBox => ({
  x: v.at.x,
  y: v.at.y,
  w: v.size.w,
  h: v.size.h,
});

/** The run's length along its flight axis; on a block stair, the sum of its flights. */
export const runLength = (v: RStair): number => flightsOf(v).reduce((n, f) => n + flightRun(f), 0);

/**
 * The rectangle beyond edge `e` of `r`, `depth` deep and `width` wide, centred on the edge (the
 * flight band is centred in the footprint).
 */
function beyond(r: BBox, e: Side, depth: number, width: number): BBox {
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
function pastEdge(r: BBox, e: Side, p: Point): number {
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

/** A rectangle shrunk by `by` on every side: a touch is not an overlap. */
const inset = (r: BBox, by: number): BBox => ({ x: r.x + by, y: r.y + by, w: r.w - 2 * by, h: r.h - 2 * by });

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
  if (same) return { landings, headUnread: false };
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
  const total = runLength(v);
  const up = v.dir === "up";
  const along = (f: RStair, l: RStairPiece): number => (runAxis(f) === "y" ? l.size.h : l.size.w);
  let walked = 0;
  return v.landings.flatMap((piece, i): Array<[Landing, Landing]> => {
    const [a, b] = [flights[i]!, flights[i + 1]!];
    walked += flightRun(a);
    // Winders are steps, not floor to stand on: there is no landing to measure.
    if (piece.winders !== undefined) return [];
    const level = up ? (ctx.ir.storeyHeight * walked) / total : Number.POSITIVE_INFINITY;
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

/** The clear headroom over a flight and its landings: Approved Document K (2013) 1.11 and
 *  Diagram 1.3, "at least 2m" [V]. What a person walking beside a rising flight passes under. */
export const STAIR_HEADROOM_MM = 2000;

/** The landing length this building asks of a flight `width` wide: the width, and in a building
 *  other than a dwelling at least {@link NON_DWELLING_LANDING_MM} (D6, `judgesAsDwelling`). */
const landingDepth = (width: number, ctx: LintContext): number =>
  judgesAsDwelling(ctx) ? width : Math.max(width, NON_DWELLING_LANDING_MM);

/** How a message names a stair: by the room it stands in, else where it stands; the storey on a
 *  plan of several. Never its id (the id is in the hint). */
function stairName(v: RStair, ctx: LintContext): string {
  const roomId = roomOfVertical(v, ctx.rooms);
  const room = roomId === null ? undefined : ctx.rooms.find((r) => r.id === roomId);
  const f = boardedFlight(v);
  const where = room ? `in ${ctx.nameOf(room)}` : ctx.placeAt({ x: f.at.x + f.size.w / 2, y: f.at.y + f.size.h / 2 });
  return `the stair ${withStorey(where, ctx)}`;
}

/** How a HINT names a door or opening an author can edit: its id when written (`` `d1` ``), the
 *  `open between` clause that derived it, else the phrase its message uses. */
function connectorRef(ctx: LintContext, c: RDoor | ROpening): string {
  const clause = openingClauseOf(c);
  if (clause !== undefined) return clause;
  if (c.kind === "door" && c._idAuthored !== true) return openingName(ctx, c);
  return `\`${c.id}\``;
}

/** Where a measure beyond landing `l` starts, as a message says it. */
function stepPhrase(l: Landing): string {
  if (l.turn !== undefined) {
    return l.turn.flight === "arrives"
      ? "past the top step of the flight that reaches it"
      : "behind the bottom step of the flight that leaves it";
  }
  return `past the ${l.end === "foot" ? "bottom step" : "top step"}`;
}

// ── The shared measure, once per storey ─────────────────────────────────────

/** A wall's straight body as a quad, a cased opening's span cut out. */
interface WallBody {
  seg: WallSegment;
  quad: Point[];
}

/** What first stands in a landing, and how far past the step. `ownPiece`: another piece of the
 *  same block stair, which the walking grid keeps off as it keeps off any other run. `landingEnds`:
 *  a landing between the flights simply stops there. `noFloor` with `ground`: outdoor ground stands near
 *  but covers the landing only `depth` deep (RM9.31). */
export interface LandingBlock {
  depth: number;
  what:
    | { wall: WallSegment }
    | { void: RVoid }
    | { noFloor: true; ground?: true }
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

const FACTS = new WeakMap<LintContext, StoreyStairs | null>();

/**
 * The stair facts of `ctx`'s storey, measured once and shared by the five rules (memoised on the
 * context). `null` when there is no stair, or when measuring the landings would pass
 * {@link MAX_STAIR_WORK} (the caller files `stair-budget`).
 */
export function storeyStairs(ctx: LintContext): StoreyStairs | null {
  if (FACTS.has(ctx)) return FACTS.get(ctx)!;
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
    // surface once, each leg of a landing between the flights the same, and a block stair's every
    // landing its own other pieces, so a straight stair's sum does not move.
    const base =
      nLandings *
        (ctx.wallSegs.length + ctx.openings.length + ctx.voids.length + ctx.rooms.length + ground.length + 1) +
      stairs.reduce((a, v, i) => a + landings[i]!.reduce((n, l) => n + ownPieces(v, l).length, 0), 0);
    if (base <= MAX_STAIR_WORK) {
      // What is left after it. Measuring the ground ({@link groundDepth}) is charged here, landing by
      // landing, before it runs, and only by a landing that reads it (off every room): past the
      // budget, the storey is declined as a whole.
      const meter: GroundMeter = { left: MAX_STAIR_WORK - base, over: false };
      const bodies = wallBodies(ctx);
      const arcs = ctx.wallSegs.filter((s) => s.arc !== undefined);
      const curved = (zone: BBox): boolean => arcs.some((s) => rectToArc(zone, s.arc!) < s.thickness / 2);
      const heights = new Map(ctx.ir.walls.map((w) => [w.id, w.height]));
      /** One leg of a landing between the flights: read as far as the landing runs, on the walls that
       *  reach it, and past that, if the leg is short, the landing itself ends. */
      const legBlock = (l: Landing, need: number): StairFacts["blocks"][number] => {
        const { runs, level } = l.turn!;
        const clear = Math.min(need, runs);
        if (curved(beyond(l.rect, l.edge, clear, l.width))) return "curved";
        const reaching = bodies.filter((b) => (heights.get(b.seg.wallId) ?? Number.POSITIVE_INFINITY) > level);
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
  FACTS.set(ctx, result);
  return result;
}

/** The rectangles the storey's stairs stand on: one per stair, unless one is a block stair. */
const pieceCount = (f: StoreyStairs): number => f.stairs.reduce((n, sf) => n + piecesOf(sf.v).length, 0);

/** The pieces of block stair `v` that can stand in landing `l`: all but the flight `l` ends, floor
 *  no one can stand on, as `verticalObstacles` says to the walking grid. None on a straight stair. */
const ownPieces = (v: RStair, l: Landing): BBox[] => {
  if (!isBlockStair(v)) return [];
  const r = l.rect;
  return piecesOf(v).filter((p) => p.x !== r.x || p.y !== r.y || p.w !== r.w || p.h !== r.h);
};

/**
 * Take `n` units of the storey's pairwise work, or report that it is spent. Charged before the
 * pairs are compared, so a rule either judges every pair or none.
 */
function charge(f: StoreyStairs, n: number): boolean {
  if (n > f.left) return false;
  f.left -= n;
  return true;
}

/** Shared entry of the rules: the storey's stair facts, filing the skip that explains a `null`. */
function factsFor(ctx: LintContext): StoreyStairs | null {
  if (!ctx.verticals.some((v) => v.kind === "stair")) return null;
  const f = storeyStairs(ctx);
  if (f === null) ctx.skip("stair-budget");
  return f;
}

/**
 * The parts of a stair's footprint that stand in the way at floor level of something `height` tall,
 * one entry per piece in climbing order ({@link piecesOf}), `null` for a piece that stands wholly
 * above it. A stairwell (`well`) is a hole: all of it. Where the flight rises from this floor, only
 * its low end: the treads climb the storey height over the run, so a door leaf `height` tall swings,
 * and a person walks, under the part of the flight higher than that (the pitch line, Diagram 1.3).
 * The storey height is `ir.storeyHeight`: the authored `height`, else 3000 mm (`STOREY_HEIGHT`), a
 * default that can only narrow what is judged.
 *
 * A block rises over its flights alone, its landings level, so the same reach is walked along the
 * flights in climbing order: a flight is cut where the reach runs out, and a landing the reach gets
 * to stands in the way whole. That is how a landing at half a storey, with under 2 m beneath it, is
 * all in the way, and the last flight's high end is passed under.
 */
function lowParts(f: StairFacts, height: number, ctx: LintContext): Array<BBox | null> {
  const v = f.v;
  if (f.well) return piecesOf(v);
  const len = runLength(v);
  const reach = Math.min(len, (len * height) / ctx.ir.storeyHeight);
  if (!isBlockStair(v)) return [lowEnd(rectOf(v), tailEdge(v), reach)];
  const pieces = piecesOf(v);
  let walked = 0;
  return flightsOf(v).flatMap((flight, i) => {
    const run = flightRun(flight);
    const left = reach - walked;
    const low = left > VERTEX_EPS ? lowEnd(rectOf(flight), tailEdge(flight), Math.min(run, left)) : null;
    walked += run;
    if (i === v.landings.length) return [low];
    return [low, reach - walked > VERTEX_EPS ? pieces[i * 2 + 1]! : null];
  });
}

/** The `reach` of `r` nearest edge `tail`, the end a flight rises from. */
function lowEnd(r: BBox, tail: Side, reach: number): BBox {
  switch (tail) {
    case "bottom":
      return { x: r.x, y: r.y + r.h - reach, w: r.w, h: reach };
    case "top":
      return { x: r.x, y: r.y, w: r.w, h: reach };
    case "right":
      return { x: r.x + r.w - reach, y: r.y, w: reach, h: r.h };
    case "left":
      return { x: r.x, y: r.y, w: reach, h: r.h };
  }
}

// ── W_SWING_OVER_STAIR ──────────────────────────────────────────────────────

/** Where a swing meets a stair, worst first. `mid`: a landing between a block stair's flights. */
type SwingHit = "flight" | "mid" | "head" | "foot";

/**
 * The first place swing `s` sweeps over a stair or the floor it owes, or null. A touch is not an
 * overlap: the rectangles are taken in by 1 mm. A landing is read only as deep as its floor stands
 * clear (the shared {@link landingBlock}): a door on the far side of the wall that cuts a landing
 * short is behind that wall, and the short landing is `W_STAIR_NO_LANDING`'s report. A landing a
 * curved wall stands near is not judged.
 */
function swingHit(s: DoorSwing, head: number, f: StairFacts, ctx: LintContext): SwingHit | null {
  const low = lowParts(f, head, ctx);
  // In climbing order, so a flight is every other piece from the first.
  const swept = (landing: boolean): boolean =>
    low.some((r, i) => r !== null && (i % 2 === 1) === landing && sectorIntersectsRect(s, inset(r, 1), 0));
  if (swept(false)) return "flight";
  if (swept(true)) return "mid";
  const dwelling = judgesAsDwelling(ctx);
  const sweeps = (i: number, depth: number): boolean => {
    const l = f.landings[i]!;
    const b = f.blocks[i]!;
    if (b === "curved") return false;
    const clear = Math.min(depth, b?.depth ?? f.needs[i]!);
    return clear > 1 && sectorIntersectsRect(s, inset(beyond(l.rect, l.edge, clear, l.width), 1), 0);
  };
  for (let i = 0; i < f.landings.length; i++)
    if (f.landings[i]!.end === "head" && sweeps(i, f.needs[i]!)) return "head";
  // A dwelling's door may swing across the foot landing if it leaves 400 mm clear (AD K 1.24);
  // elsewhere no door swings across a landing (1.23b).
  for (let i = 0; i < f.landings.length; i++)
    if (f.landings[i]!.end === "foot" && sweeps(i, dwelling ? FOOT_DOOR_CLEAR_MM : f.needs[i]!)) return "foot";
  return null;
}

/**
 * `W_SWING_OVER_STAIR`: a hinged leaf's quarter-disc over the flight, the head landing, or the foot's
 * 400 mm strip (a dwelling) or whole foot landing (elsewhere). On a storey the flight RISES from, only
 * the part of it lower than the door's `head` counts ({@link lowParts}), read against `ir.storeyHeight`,
 * which is 3000 mm (`STOREY_HEIGHT`) when the plan authors no height: a default used only to decide
 * which treads a leaf passes under, so it can only make this rule quieter, never louder.
 */
export const swingOverStair: LintRule = {
  name: "swing-over-stair",
  family: "stairs",
  layer: "validity",
  stage: "openings",
  codes: ["W_SWING_OVER_STAIR"],
  check(ctx: LintContext): Diagnostic[] {
    const f = factsFor(ctx);
    if (f === null) return [];
    // One entry per door, with every leaf it swings (`doorLeaves`: a hinged door's one, a `double`
    // door's two), so a pair over a flight is read leaf by leaf and reported once.
    const swings = ctx.doors.flatMap((d) => {
      const leaves = doorLeaves(d);
      return leaves.length > 0 ? [{ d, leaves }] : [];
    });
    const leafCount = swings.reduce((n, x) => n + x.leaves.length, 0);
    // Each leaf is compared up to three times (the swing and its two alternatives).
    if (!charge(f, leafCount * pieceCount(f) * 3)) {
      ctx.skip("stair-budget");
      return [];
    }
    if (swings.length > 0 && f.stairs.some((sf) => sf.headUnread)) ctx.skip("block-stair");
    const out: Diagnostic[] = [];
    const dwelling = judgesAsDwelling(ctx);
    for (const { d, leaves } of swings) {
      const double = d.doorKind === "double";
      for (const sf of f.stairs) {
        const v = sf.v;
        // The first leaf that sweeps the stair names where: one warning per door.
        let hit: ReturnType<typeof swingHit> = null;
        for (const s of leaves) {
          hit = swingHit(s, d.head, sf, ctx);
          if (hit !== null) break;
        }
        if (hit === null) continue;
        const headNeed = sf.needs[sf.landings.findIndex((l) => l.end === "head")] ?? sf.needs[0]!;
        const where =
          hit === "flight"
            ? "its open leaf sweeps the flight itself"
            : hit === "mid"
              ? `its open leaf sweeps ${sf.well ? "the stairwell" : "a landing between the flights"}`
              : hit === "head"
                ? `its open leaf sweeps the landing at the head of the flight, the ${mm(headNeed)} mm a person steps off onto`
                : dwelling
                  ? `its open leaf comes within ${mm(FOOT_DOOR_CLEAR_MM)} mm of the bottom step, the clear space a door at the foot of a flight must leave across its width`
                  : "its open leaf sweeps the landing at the foot of the flight, which no door of a building other than a dwelling may swing across";
        const clears = (alt: RDoor): boolean => {
          const sws = doorLeaves(alt);
          return sws.length > 0 && sws.every((sw) => swingHit(sw, d.head, sf, ctx) === null);
        };
        // A `double` door has a leaf on each jamb, so it has no other jamb to hang one on.
        const hingeClears = !double && clears({ ...d, hinge: d.hinge === "left" ? "right" : "left" });
        const sideClears = clears({ ...d, swing: d.swing === "in" ? "out" : "in" });
        // The swing as WRITTEN: `door.transform` flips `swing` under a reflecting frame.
        const g = ctx.frameOf(d);
        const written = g !== null && det(g) < 0 ? (d.swing === "in" ? "out" : "in") : d.swing;
        const ref = connectorRef(ctx, d);
        out.push({
          severity: "warning",
          code: "W_SWING_OVER_STAIR",
          ...ctx.at(d),
          message: `${capitalise(openingName(ctx, d))} swings over ${stairName(v, ctx)}: ${where}.`,
          hints: [
            double
              ? `Open ${ref} to the other side of its wall — \`swing ${written === "in" ? "out" : "in"}\`${sideClears ? " (this clears the stair)" : ""}.`
              : `Open ${ref} to the other side of its wall — \`swing ${written === "in" ? "out" : "in"}\`${sideClears ? " (this clears the stair)" : ""} — or hang it on the other jamb (the other \`hinge\`)${hingeClears ? " (this clears the stair)" : ""}.`,
            `Or move ${ref} along its wall, or the stair \`${v.id}\`, so the swing stays off the flight and its landings; a \`sliding\` or \`pocket\` door sweeps nothing.`,
          ],
        });
      }
    }
    return out;
  },
};

// ── W_STAIR_NO_LANDING ──────────────────────────────────────────────────────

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
  return Math.max(...xs) - Math.min(...xs) > VERTEX_EPS && Math.max(...ys) - Math.min(...ys) > VERTEX_EPS;
}

/** A wall's straight body as quads, with each leaf-less cased opening's span cut out (a doorway
 *  with no leaf is passable; a door's closed leaf stands in the wall, so it stays). A curved wall
 *  is not here: a landing it stands near is not judged (`curved-landing-wall`). */
function wallBodies(ctx: LintContext): WallBody[] {
  const out: WallBody[] = [];
  for (const seg of ctx.wallSegs) {
    if (seg.arc) continue;
    const len = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y);
    if (len <= 0) continue;
    const dir = unit(sub(seg.b, seg.a));
    const n = normal(dir);
    const h = seg.thickness / 2;
    // The spans of this segment's cased openings, as [from, to] along it.
    const cuts: Array<[number, number]> = [];
    for (const o of ctx.openings as ROpening[]) {
      const host = o.host;
      if (!host || host.wallId !== seg.wallId || host.index !== seg.index) continue;
      const t = (o.at.x - seg.a.x) * dir.x + (o.at.y - seg.a.y) * dir.y;
      cuts.push([t - o.width / 2, t + o.width / 2]);
    }
    cuts.sort((p, q) => p[0] - q[0]);
    let from = 0;
    const pieces: Array<[number, number]> = [];
    for (const [c0, c1] of cuts) {
      if (c0 > from) pieces.push([from, Math.min(c0, len)]);
      from = Math.max(from, c1);
    }
    if (from < len) pieces.push([from, len]);
    for (const [t0, t1] of pieces) {
      if (t1 - t0 <= VERTEX_EPS) continue;
      const p0 = { x: seg.a.x + dir.x * t0, y: seg.a.y + dir.y * t0 };
      const p1 = { x: seg.a.x + dir.x * t1, y: seg.a.y + dir.y * t1 };
      out.push({
        seg,
        quad: [
          { x: p0.x + n.x * h, y: p0.y + n.y * h },
          { x: p1.x + n.x * h, y: p1.y + n.y * h },
          { x: p1.x - n.x * h, y: p1.y - n.y * h },
          { x: p0.x - n.x * h, y: p0.y - n.y * h },
        ],
      });
    }
  }
  return out;
}

/**
 * How deep the floor stands clear beyond landing `l`'s step, up to `need`: the nearest wall body
 * (cased openings cut out), another of the stair's own `pieces` or, at a foot, `void`, met across
 * the MIDDLE HALF of the flight's width (so a flank wall drawn to the flight's edge, or 50 mm into
 * it, is not read as standing across it), and the floor itself: the point halfway to that depth
 * must lie in a room, or, off every room, walkable `ground` must cover the landing that deep
 * ({@link groundDepth}: an exterior stair steps off onto paving or a balcony, RM9.31; its work is
 * taken from `meter` first). `null` when the full depth is clear. A `turn` stands at height, on
 * nothing of this storey, so only walls are read of it: a void under it is no matter, and it needs no
 * room.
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
  const consider = (poly: readonly Point[], what: LandingBlock["what"]): void => {
    const clipped = clipToRect(poly, probe);
    if (clipped.length < 3) return;
    // A touch is not an overlap: a wall whose face is the landing's edge stands beside it, not in it,
    // and so does a void that ends at the step (the stairwell of a flight below, under this one).
    if ((l.end === "turn" || "void" in what) && !hasArea(clipped)) return;
    let d = Infinity;
    for (const p of clipped) d = Math.min(d, pastEdge(r, l.edge, p));
    d = Math.max(0, d);
    if (d + VERTEX_EPS < need && (best === null || d < best.depth)) best = { depth: d, what };
  };
  for (const b of bodies) consider(b.quad, { wall: b.seg });
  for (const p of pieces) consider(rectCorners(p.x, p.y, p.w, p.h), { ownPiece: true });
  if (l.end === "foot")
    for (const vd of ctx.voids)
      consider(rectRing({ x: vd.at.x, y: vd.at.y, w: vd.size.w, h: vd.size.h }), { void: vd });
  // The floor: halfway to the measured depth, on the flight's centreline, must be in a room. Off
  // every room, walkable outdoor ground is floor only as deep as it covers the band the walls are
  // read across ({@link groundDepth}): ground has no walls, so its own extent is the measure.
  const blocked = best as LandingBlock | null;
  const clear = blocked === null ? need : blocked.depth;
  if (l.end !== "turn" && clear > 0 && ctx.rooms.length > 0) {
    const p = outFrom(r, l.edge, clear / 2);
    const inRoom = ctx.rooms.some((room) => {
      const box = ctx.roomRects.get(room.id);
      return box !== undefined && pointInRoomBox(p, box);
    });
    if (!inRoom) {
      const g = groundDepth(l, clear, ground, meter);
      // Past the budget the storey is declined as a whole (`storeyStairs`), so what is returned is not read.
      if (g === "none") return { depth: 0, what: { noFloor: true } };
      if (g !== null && g + VERTEX_EPS < clear) return { depth: g, what: { noFloor: true, ground: true } };
    }
  }
  return blocked;
}

/** A point in a landing's own frame: `u` past the step (outward), `v` across the flight. */
interface BandPt {
  u: number;
  v: number;
}

/** The middle half of landing `l`'s band, `depth` deep, as `v` bounds across the flight. */
function bandAcross(l: Landing, depth: number): { lo: number; hi: number } {
  const b = beyond(l.rect, l.edge, depth, l.width / 2);
  return l.edge === "top" || l.edge === "bottom" ? { lo: b.x, hi: b.x + b.w } : { lo: b.y, hi: b.y + b.h };
}

/** The outdoor surfaces whose box meets landing `l`'s band `depth` deep (an index only: the
 *  measure reads their shapes), in element order. */
function groundNear(l: Landing, depth: number, ground: readonly ROutdoor[]): ROutdoor[] {
  const b = beyond(l.rect, l.edge, depth, l.width / 2);
  return ground.filter(
    (o) => o.at.x <= b.x + b.w && o.at.x + o.size.w >= b.x && o.at.y <= b.y + b.h && o.at.y + o.size.h >= b.y,
  );
}

/** The edges one surface's ring brings to {@link groundDepth}: a rectangle's four, a polygon's own. */
const ringEdges = (o: ROutdoor): number => o.poly?.length ?? 4;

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
 * How deep walkable outdoor ground covers landing `l`'s band past its step, up to `depth`: the
 * band is the middle half of the flight's width, the one the walls are read across. A point is on
 * walkable ground when the TOPMOST surface holding it (the last, in element order, which is draw
 * order) is walkable ({@link groundWalkable}: every kind but `water`), as `unwalkableGroundAt`
 * (`analyze.ts`) reads what a door opens onto. Measured on the surfaces' shapes (`outdoorRing`),
 * never their boxes, and exactly: the cover of a line across the band can only change at a depth
 * where an edge reaching into the band ends, crosses the band's side, or crosses another such edge,
 * so one line between each two such depths decides its slab. Only an edge whose depths meet the
 * band's is read on a line (the others cross none of them), and only one that also reaches across
 * into it moves the cover. Returns the depth of the first slab not covered (a gap no wider than
 * {@link VERTEX_EPS} is a seam, not a gap), `depth` when every one is, `"none"` when no surface is
 * near the band, or `null` when `meter` has too
 * little left: first for reading the nearby rings, then for {@link groundWork}, each taken before
 * that work runs.
 */
function groundDepth(
  l: Landing,
  depth: number,
  ground: readonly ROutdoor[],
  meter: GroundMeter,
): number | "none" | null {
  const near = groundNear(l, depth, ground);
  if (near.length === 0) return "none";
  if (
    !spend(
      meter,
      near.reduce((n, o) => n + ringEdges(o), 0),
    )
  )
    return null;
  const { lo, hi } = bandAcross(l, depth);
  const across = l.edge === "top" || l.edge === "bottom";
  const at = (p: Point): BandPt => ({ u: pastEdge(l.rect, l.edge, p), v: across ? p.x : p.y });
  /** A ring's edges that cross some line across the band, and which of them reach into it. */
  const rings: Array<{ walk: boolean; lines: Array<{ a: BandPt; b: BandPt; band: boolean }> }> = [];
  near.forEach((o) => {
    const pts = outdoorRing(o).map(at);
    const lines: Array<{ a: BandPt; b: BandPt; band: boolean }> = [];
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length]!;
      if (Math.min(a.u, b.u) >= depth || Math.max(a.u, b.u) <= 0) return;
      lines.push({ a, b, band: Math.min(a.v, b.v) < hi && Math.max(a.v, b.v) > lo });
    });
    if (lines.length > 0) rings.push({ walk: groundWalkable(o.surface), lines });
  });
  const bandEdges = rings.flatMap((ring, k) => ring.lines.filter((e) => e.band).map((e) => ({ ring: k, ...e })));
  const lineCount = rings.reduce((n, ring) => n + ring.lines.length, 0);
  if (!spend(meter, groundWork(bandEdges.length, lineCount, rings.length))) return null;
  const cuts: number[] = [0, depth];
  const inside = (u: number): boolean => u > 0 && u < depth;
  for (const { a, b } of bandEdges) {
    if (inside(a.u)) cuts.push(a.u);
    if (inside(b.u)) cuts.push(b.u);
    for (const side of [lo, hi])
      if ((a.v - side) * (b.v - side) < 0) {
        const u = a.u + ((side - a.v) * (b.u - a.u)) / (b.v - a.v);
        if (inside(u)) cuts.push(u);
      }
  }
  for (let i = 0; i < bandEdges.length; i++)
    for (let j = i + 1; j < bandEdges.length; j++) {
      const e = bandEdges[i]!;
      const f = bandEdges[j]!;
      if (e.ring === f.ring) continue;
      const den = (e.b.u - e.a.u) * (f.b.v - f.a.v) - (e.b.v - e.a.v) * (f.b.u - f.a.u);
      if (den === 0) continue;
      const t = ((f.a.u - e.a.u) * (f.b.v - f.a.v) - (f.a.v - e.a.v) * (f.b.u - f.a.u)) / den;
      const s = ((f.a.u - e.a.u) * (e.b.v - e.a.v) - (f.a.v - e.a.v) * (e.b.u - e.a.u)) / den;
      if (t < 0 || t > 1 || s < 0 || s > 1) continue;
      const u = e.a.u + t * (e.b.u - e.a.u);
      if (inside(u)) cuts.push(u);
    }
  cuts.sort((a, b) => a - b);
  /** Is the line `u` past the step covered by walkable ground, side to side? */
  const covered = (u: number): boolean => {
    // Painted in draw order: each surface sets what lies under it, so the last one holding a point decides.
    let runs: Array<{ from: number; to: number; walk: boolean }> = [{ from: lo, to: hi, walk: false }];
    for (const ring of rings) {
      const xs: number[] = [];
      for (const { a, b } of ring.lines)
        if (a.u <= u !== b.u <= u) xs.push(a.v + ((u - a.u) * (b.v - a.v)) / (b.u - a.u));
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

export const stairNoLanding: LintRule = {
  name: "stair-no-landing",
  family: "stairs",
  layer: "validity",
  stage: "walls",
  codes: ["W_STAIR_NO_LANDING"],
  check(ctx: LintContext): Diagnostic[] {
    const f = factsFor(ctx);
    if (f === null) return [];
    const out: Diagnostic[] = [];
    for (const sf of f.stairs) {
      const v = sf.v;
      // Not a head from below, where the stops do not match.
      if (sf.headUnread) ctx.skip("block-stair");
      sf.landings.forEach((l, i) => {
        const b = sf.blocks[i]!;
        if (b === "curved") {
          ctx.skip("curved-landing-wall");
          return;
        }
        if (b === null) return;
        const need = sf.needs[i]!;
        const m = deficitMm(need, b.depth);
        const step = stepPhrase(l);
        const what =
          "noFloor" in b.what
            ? m.available === "0"
              ? "there is no floor"
              : `the floor ends ${m.available} mm ${step}`
            : "void" in b.what
              ? `a void opens ${m.available} mm ${step}`
              : "ownPiece" in b.what
                ? `another part of the stair stands ${m.available} mm ${step}`
                : "landingEnds" in b.what
                  ? `it runs ${m.available} mm ${step}`
                  : `${wallPhrase(b.what.wall)} stands ${m.available} mm ${step}`;
        const blocker =
          "wall" in b.what
            ? ` or ${wallRef(ctx.ir.walls, b.what.wall)}`
            : "void" in b.what
              ? ` or the void \`${b.what.void.id}\``
              : "";
        if (l.end === "turn") {
          const asks =
            need > l.width
              ? "a landing in a building other than a dwelling"
              : "a landing as long as the flight is wide";
          const wall = "wall" in b.what ? wallRef(ctx.ir.walls, b.what.wall) : null;
          out.push({
            severity: "warning",
            code: "W_STAIR_NO_LANDING",
            ...ctx.at(v),
            message: `${capitalise(stairName(v, ctx))} has too short a landing between its flights: ${what}, where ${asks} needs ${m.required} mm (${m.short} mm short).`,
            hints: [
              wall === null
                ? `Lengthen the landing between the flights of \`${v.id}\` so it runs at least ${m.required} mm along each flight it joins (its \`size\`, with the flights moved so they still touch it), on every storey it is drawn on.`
                : `Move ${wall} clear of the landing between the flights of \`${v.id}\`, or move the stair, so ${m.required} mm, ${mm(l.width)} mm wide, stands clear along each flight the landing joins.`,
            ],
          });
          return;
        }
        out.push({
          severity: "warning",
          code: "W_STAIR_NO_LANDING",
          ...ctx.at(v),
          message: `${capitalise(stairName(v, ctx))} has no landing at its ${l.end}: ${what}, where a landing as long as the flight is wide needs ${m.required} mm (${m.short} mm short).`,
          hints: [
            "noFloor" in b.what && b.what.ground
              ? `Extend the ground beyond the ${l.end} of \`${v.id}\`, or move the stair, so ${m.required} mm of it, ${mm(l.width)} mm wide, stands clear beyond its ${l.end}; a flight is stepped off straight ahead, not into a wall or a turn.`
              : `Move or shorten \`${v.id}\`${blocker} so ${m.required} mm of floor, ${mm(l.width)} mm wide, stands clear beyond its ${l.end}; a flight is stepped off straight ahead, not into a wall or a turn.`,
          ],
        });
      });
    }
    return out;
  },
};

// ── W_STAIR_SIDE_ENTRY ──────────────────────────────────────────────────────

/**
 * `W_STAIR_SIDE_ENTRY`: a doorway beside the part of a flight a person cannot pass under, with less
 * than a doorway's width of it past either end, nearer than `minPathClearWidthMm`. On a storey the
 * flight rises from, that part is the run up to 2 m of rise ({@link STAIR_HEADROOM_MM}), read
 * against `ir.storeyHeight`, 3000 mm (`STOREY_HEIGHT`) when the plan authors no height: a default
 * that only narrows what is judged, never widens it.
 */
export const stairSideEntry: LintRule = {
  name: "stair-side-entry",
  family: "stairs",
  layer: "validity",
  stage: "openings",
  codes: ["W_STAIR_SIDE_ENTRY"],
  check(ctx: LintContext): Diagnostic[] {
    const f = factsFor(ctx);
    if (f === null) return [];
    if (!charge(f, ctx.connectors.length * pieceCount(f))) {
      ctx.skip("stair-budget");
      return [];
    }
    if (ctx.connectors.length > 0 && f.stairs.some((sf) => sf.headUnread)) ctx.skip("block-stair");
    const out: Diagnostic[] = [];
    const min = ctx.rules.minPathClearWidthMm;
    for (const c of ctx.connectors) {
      const host = c.host;
      if (!host || host.arc) continue;
      const vertical = host.a.x === host.b.x && host.a.y !== host.b.y;
      const horizontal = host.a.y === host.b.y && host.a.x !== host.b.x;
      if (!vertical && !horizontal) continue;
      for (const sf of f.stairs) {
        const v = sf.v;
        // The parts a person stepping through cannot pass under, a flight every other piece.
        const low = lowParts(sf, STAIR_HEADROOM_MM, ctx);
        // One warning per doorway and stair, at the first flight it opens beside; a landing has
        // no side to enter by, so a block stair's are not read.
        for (const [i, flight] of flightsOf(v).entries()) {
          const axis = runAxis(flight);
          // A wall along the flight: vertical for a flight up the page, horizontal across it.
          if ((axis === "y") !== vertical) continue;
          const r = low[i * 2];
          if (!r) continue;
          const [lo, hi, mid] = axis === "y" ? [r.y, r.y + r.h, c.at.y] : [r.x, r.x + r.w, c.at.x];
          const c0 = mid - c.width / 2;
          const c1 = mid + c.width / 2;
          // Beside the flight at all, and is a usable doorway left past either end of it?
          if (Math.min(c1, hi) - Math.max(c0, lo) <= VERTEX_EPS) continue;
          const past = Math.max(0, Math.min(c1, lo) - c0, c1 - Math.max(c0, hi));
          // Read once: the width limb here, and which key the warning names below.
          const minDoor = ctx.rules.minDoorWidthMm;
          if (past + VERTEX_EPS >= Math.min(minDoor, c.width)) continue;
          const [flo, fhi, line] = axis === "y" ? [r.x, r.x + r.w, host.a.x] : [r.y, r.y + r.h, host.a.y];
          const half = host.thickness / 2;
          let gap: number;
          if (line >= fhi) gap = line - half - fhi;
          else if (line <= flo) gap = flo - (line + half);
          else continue; // a wall through the footprint is another defect
          gap = Math.max(0, gap);
          if (gap + VERTEX_EPS >= min) continue;
          const m = deficitMm(min, gap);
          const kind = c.kind === "door" ? "door" : "opening";
          const ref = connectorRef(ctx, c);
          const diag: Diagnostic = {
            severity: "warning",
            code: "W_STAIR_SIDE_ENTRY",
            ...ctx.at(c),
            message: `${capitalise(openingName(ctx, c))} opens onto the side of ${stairName(v, ctx)}, ${m.available} mm from the flight: less than the ${m.required} mm a person needs to step through and turn, and a flight is entered at its foot or head, from a landing.`,
            hints: [
              `Move ${ref.startsWith("`") ? `the ${kind} ${ref}` : ref} along its wall past the end of \`${v.id}\`, or move the stair so at least ${m.required} mm stand between the doorway and the flight.`,
            ],
          };
          // RM1.6b: the warning needs BOTH too little doorway past the flight's ends (under the
          // smaller of `minDoorWidthMm` and the doorway's own width) and a gap to the flight under
          // `minPathClearWidthMm`. A doorway narrower than `minDoorWidthMm` is held only to its own
          // width there, so the gap's number is the one that decided it, and is cited; otherwise
          // two ruleset numbers held it at once, and none is cited.
          out.push(c.width < minDoor ? cite(ctx.rules, "minPathClearWidthMm", diag) : diag);
          break;
        }
      }
    }
    return out;
  },
};

// ── W_STAIR_HEAD_VOID ───────────────────────────────────────────────────────

export const stairHeadVoid: LintRule = {
  name: "stair-head-void",
  family: "stairs",
  layer: "validity",
  stage: "rooms",
  codes: ["W_STAIR_HEAD_VOID"],
  check(ctx: LintContext): Diagnostic[] {
    if (ctx.voids.length === 0) return [];
    const f = factsFor(ctx);
    if (f === null) return [];
    if (f.stairs.some((sf) => sf.headUnread)) ctx.skip("block-stair");
    const out: Diagnostic[] = [];
    for (const sf of f.stairs) {
      const v = sf.v;
      sf.landings.forEach((l, i) => {
        if (l.end !== "head") return;
        const need = sf.needs[i]!;
        const zone = beyond(l.rect, l.edge, need, l.width);
        const hole = ctx.voids.find((vd) => rectsOverlap(rectOf(vd), zone));
        if (!hole) return;
        // Every piece of that void the zone reaches (a `polygon` void is several rectangles with
        // one id; a rectangle void is just `hole`), and the nearest of their corners.
        const pieces = ctx.voids.filter((vd) => vd === hole || (vd.id === hole.id && rectsOverlap(rectOf(vd), zone)));
        const corners: Point[] = pieces.flatMap((p) => [
          { x: p.at.x, y: p.at.y },
          { x: p.at.x + p.size.w, y: p.at.y },
          { x: p.at.x, y: p.at.y + p.size.h },
          { x: p.at.x + p.size.w, y: p.at.y + p.size.h },
        ]);
        const gap = Math.max(0, Math.min(...corners.map((p) => pastEdge(l.rect, l.edge, p))));
        const m = deficitMm(need, gap);
        out.push({
          severity: "warning",
          code: "W_STAIR_HEAD_VOID",
          ...ctx.at(v),
          message: `A void opens on the landing at the head of ${stairName(v, ctx)}: the floor ends ${m.available} mm past the top step, where a person stepping off the flight needs ${m.required} mm (${m.short} mm short).`,
          hints: [
            `Move the void \`${hole.id}\` clear of the ${m.required} × ${mm(l.width)} mm landing beyond the head of \`${v.id}\` (beside the stairwell, or drawn as the stairwell itself), or shrink it.`,
          ],
        });
      });
    }
    return out;
  },
};

// ── W_STAIR_NO_VOID ─────────────────────────────────────────────────────────

/** The points of an open stretch of a flight's head band read for floor: its ends, 1 mm in (a
 *  quarter of a stretch under 4 mm), and its middle. A sample, as `landingBlock` reads the floor. */
const HEAD_SAMPLES = 3;

/**
 * `W_STAIR_NO_VOID` (product roadmap RM9.6, coverage class CV14): a flight climbs from the storey
 * below to this one, and this storey's floor covers it at its head, so a person climbing it meets the
 * floor. The flight is the one the climb ends on (`flightEnd`, the same head `W_STAIR_HEAD_VOID`
 * reads), on its own footprint, never a block stair's box. Its head band is the line 1 mm inside its
 * head edge, across the flight's whole width (centred, as the flight is drawn): the void pieces that
 * cross that line must cover all of it, so a sliver at a corner or a strip down one side does not
 * clear it (coordinator ruling on #1004; no figure is read). Where they leave some of it open, it is
 * reported only if the floor stands there: the storey's drawn footprint (`onFootprint`: a room's
 * shape, or inside a closed exterior ring: the footprint W_EXTERIOR_DOOR_ONTO_ROOF reads), read at
 * {@link HEAD_SAMPLES} points of each open stretch. Its work, one test per (stair, void piece) and
 * one footprint read per sample (each reading every element and wall), is charged to the stair work
 * before it runs and counted (`stairVoidTests`).
 */
export const stairNoVoid: LintRule = {
  name: "stair-no-void",
  family: "stairs",
  layer: "validity",
  stage: "rooms",
  codes: ["W_STAIR_NO_VOID"],
  check(ctx: LintContext): Diagnostic[] {
    const f = factsFor(ctx);
    if (f === null) return [];
    const arrivals = f.stairs.flatMap(({ v }) => {
      const below = ctx.building.shaftNeighbours?.get(v.id)?.below;
      return below?.run.kind === "stair" && below.run.dir === "up" ? [{ v, below: below.run, level: below.level }] : [];
    });
    const m = ctx.voids.length;
    const read = ctx.ir.elements.length + ctx.ir.walls.length;
    if (!charge(f, arrivals.length * (m + HEAD_SAMPLES * (m + 1) * read))) {
      ctx.skip("stair-budget");
      return [];
    }
    const out: Diagnostic[] = [];
    for (const { v, below, level } of arrivals) {
      const { flight: fl, edge } = flightEnd(below, true);
      const r = rectOf(fl);
      // The head band: the line 1 mm inside the head edge, from `a` to `b` along it.
      const across = edge === "top" || edge === "bottom";
      const mid = across ? r.x + r.w / 2 : r.y + r.h / 2;
      const [a, b] = [mid - below.width / 2, mid + below.width / 2];
      const line =
        edge === "top" ? r.y + 1 : edge === "bottom" ? r.y + r.h - 1 : edge === "left" ? r.x + 1 : r.x + r.w - 1;
      const spans: Array<[number, number]> = [];
      for (const vd of ctx.voids) {
        ctx.work.stairVoidTests++;
        const [lo, hi, s0, s1] = across
          ? [vd.at.y, vd.at.y + vd.size.h, vd.at.x, vd.at.x + vd.size.w]
          : [vd.at.x, vd.at.x + vd.size.w, vd.at.y, vd.at.y + vd.size.h];
        if (lo < line && line < hi && Math.min(s1, b) > Math.max(s0, a)) spans.push([Math.max(s0, a), Math.min(s1, b)]);
      }
      // The stretches of the band no void piece covers, each longer than 1 mm.
      spans.sort((p, q) => p[0] - q[0]);
      const open: Array<[number, number]> = [];
      let at = a;
      for (const [s0, s1] of spans) {
        if (s0 - at > 1 + VERTEX_EPS) open.push([at, s0]);
        at = Math.max(at, s1);
      }
      if (b - at > 1 + VERTEX_EPS) open.push([at, b]);
      const onFloor = open.some(([s0, s1]) => {
        const d = Math.min(1, (s1 - s0) / 4);
        return [s0 + d, (s0 + s1) / 2, s1 - d].some((s) => {
          ctx.work.stairVoidTests += read;
          return onFootprint(across ? { x: s, y: line } : { x: line, y: s }, ctx.ir);
        });
      });
      if (!onFloor) continue;
      out.push({
        severity: "warning",
        code: "W_STAIR_NO_VOID",
        ...ctx.at(v),
        message: `No void opens across the head of the flight that climbs from level ${level} to ${stairName(v, ctx)}: this storey's floor covers it there, so a person climbing it meets the floor.`,
        hints: [
          `Draw a \`void\` on this storey over the flight of \`${v.id}\` that climbs from level ${level}, across its whole width at its head (over its pieces, never the box round a turning stair), clear of the landing beyond its head.`,
        ],
      });
    }
    return out;
  },
};

// ── W_STAIR_TOO_STEEP ───────────────────────────────────────────────────────

/** The figures {@link minimumRun} reads, from the ruleset. */
interface StairLimits {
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

/**
 * The run `clearances` quotes against `v`: {@link minimumRun}'s, or, where {@link flightsShort}
 * reports, what the flights come to once lengthened, so a run under it is the warning's reading.
 */
export function leastRun(v: RStair, rise: number, rules: StairLimits, need: RunNeed): number {
  const short = flightsShort(v, rise, rules, need);
  if (short === null || short === "undecided") return need.run;
  return short.lengthen.reduce((n, l) => n + (l.to - l.from), runLength(v));
}

/** A length limit as prose: whole mm as is; a quarter inch exactly (an IRC figure) as
 *  `197 mm (7¾ in)`; anything else as `about 197 mm`. */
function limitMm(x: number): string {
  if (Number.isInteger(x)) return `${mm(x)} mm`;
  const quarters = (x / 25.4) * 4;
  if (x >= 25.4 && Math.abs(quarters - Math.round(quarters)) < 1e-9) {
    const q = Math.round(quarters);
    const whole = Math.floor(q / 4);
    const frac = ["", "¼", "½", "¾"][q % 4]!;
    return `${mm(x)} mm (${whole > 0 ? whole : ""}${frac} in)`;
  }
  return `about ${mm(x)} mm`;
}

export const stairTooSteep: LintRule = {
  name: "stair-too-steep",
  family: "stairs",
  layer: "validity",
  stage: "rooms",
  codes: ["W_STAIR_TOO_STEEP"],
  check(ctx: LintContext): Diagnostic[] {
    // Judged on the storey a flight climbs FROM (`dir up`), against that storey's height: the
    // `dir down` stop above is the same flight.
    const ups = ctx.verticals.filter((v): v is RStair => v.kind === "stair" && v.dir === "up");
    if (ups.length === 0) return [];
    if (!ctx.ir._heightsAuthored) {
      ctx.skip("no-storey-height");
      return [];
    }
    const rise = ctx.ir.storeyHeight;
    const out: Diagnostic[] = [];
    for (const v of ups) {
      const need = minimumRun(rise, ctx.rules, landingGoings(v, ctx.rules.stairMinGoingMm));
      if (need === null) continue;
      const run = runLength(v);
      const short = flightsShort(v, rise, ctx.rules, need);
      if (short === "undecided") ctx.skip("block-stair");
      if (short === "undecided" || (short === null && run + VERTEX_EPS >= need.run)) continue;
      const limits =
        ctx.rules.stairMaxPitchRatio === null ? "riser and going limits come" : "riser, going and pitch limits come";
      const going = mm(Math.ceil(need.going - VERTEX_EPS));
      const joint = steepRedraw(v, ctx, rise);
      const atMost = `at ${limitMm(ctx.rules.stairMaxRiseMm)} a riser at most that is`;
      if (short !== null) {
        const risers = short.held.reduce((n, x) => n + x + 1, 0);
        const owed = short.lengthen.length;
        const each = short.lengthen.map((l) => {
          const d = deficitMm(l.to, l.from);
          return `from ${d.available} mm to at least ${d.required} mm`;
        });
        out.push({
          severity: "warning",
          code: "W_STAIR_TOO_STEEP",
          ...ctx.at(v),
          message: `${capitalise(stairName(v, ctx))} is too steep: its flights' ${mm(run)} mm run must climb the ${mm(rise)} mm storey, and ${atMost} ${need.risers} risers, ${need.goings} goings and ${landingWords(v, ctx.rules.stairMinGoingMm)}, each ${winding(v)}going at least ${going} mm, but the flights hold only ${short.held.join(" + ")} whole goings, which makes ${risers} risers of ${limitMm(rise / risers)} (${owed === 1 ? "1 going" : `${owed} goings`} short).`,
          hints: [
            joint !== null
              ? `${joint}, or correct the storey \`height\` if it is wrong; the ${limits} from the lint profile (\`--profile\`).`
              : `Lengthen ${owed === 1 ? `one flight of \`${v.id}\` ${each[0]}` : `${owed} flights of \`${v.id}\`, ${each.join(" and ")}`} on every storey it is drawn on (each flight's \`size\`), or correct the storey \`height\` if it is wrong; the ${limits} from the lint profile (\`--profile\`).`,
          ],
        });
        continue;
      }
      const m = deficitMm(need.run, run);
      out.push({
        severity: "warning",
        code: "W_STAIR_TOO_STEEP",
        ...ctx.at(v),
        message: isBlockStair(v)
          ? `${capitalise(stairName(v, ctx))} is too steep: its flights' ${mm(run)} mm run must climb the ${mm(rise)} mm storey, and ${atMost} ${need.risers} risers, ${need.goings} goings and ${landingWords(v, ctx.rules.stairMinGoingMm)}, each ${winding(v)}going at least ${going} mm, so ${m.required} mm of flights (${m.short} mm short).`
          : `${capitalise(stairName(v, ctx))} is too steep: its ${mm(run)} mm run must climb the ${mm(rise)} mm storey, and ${atMost} ${need.risers} risers and ${need.goings} goings of at least ${going} mm, a ${m.required} mm run (${m.short} mm short).`,
        hints: [
          isBlockStair(v)
            ? `${joint ?? `Lengthen the flights of \`${v.id}\` to at least ${m.required} mm between them on every storey it is drawn on (each flight's \`size\`)`}, or correct the storey \`height\` if it is wrong; the ${limits} from the lint profile (\`--profile\`).`
            : `${joint ?? `Lengthen \`${v.id}\` along its flight to at least ${m.required} mm on every storey it is drawn on (its \`size\`)`}, or correct the storey \`height\` if it is wrong, or draw it as one block stair, \`stair dir up width … { flight … landing … flight … }\`, where a landing replaces one going; flights drawn as separate stairs are still each judged against the whole storey; the ${limits} from the lint profile (\`--profile\`).`,
        ],
      });
    }
    return out;
  },
};

// ── W_STAIR_RISER_TOO_HIGH ──────────────────────────────────────────────────

/** The tread divisions each flight of `v` draws, in climbing order: the glyph's own count
 *  ({@link treadCount} of the flight's run), which the 3D preview builds its treads on. */
export const drawnTreads = (v: RStair): number[] => flightsOf(v).map((f) => treadCount(flightRun(f)));

const rectOfPiece = (p: { at: Point; size: { w: number; h: number } }): BBox => ({
  x: p.at.x,
  y: p.at.y,
  w: p.size.w,
  h: p.size.h,
});

/** Per landing of `v` in climbing order, the risers drawn across it beyond the one step a level
 *  landing is: one per line {@link winderTreads} draws across it, as the plan's glyph draws them (a
 *  landing of `winders n` beside both its flights draws n − 1, splitting it into n steps; a level
 *  landing, 0). None on a straight stair. `describe --facts stairs` reports these counts. */
export function landingRisers(v: RStair): number[] {
  if (!isBlockStair(v)) return [];
  const flights = flightsOf(v);
  return v.landings.map((l, i) => winderTreads(l, rectOfPiece(flights[i]!), rectOfPiece(flights[i + 1]!)).length);
}

/** The tapered steps a block stair's winder landings draw beyond the one step a level landing is:
 *  the sum of {@link landingRisers}. */
export function winderRisers(v: RStair): number {
  return landingRisers(v).reduce((n, r) => n + r, 0);
}

/** The risers `v`'s drawing climbs on: one per tread, one at each flight's head, where the last
 *  riser lands on the landing or the floor above, and one per winder line ({@link winderRisers}).
 *  This is the 3D preview's `stairRisers`, which builds a winder landing as its tapered steps, one
 *  riser each, cut on these same lines. */
export const drawnRisers = (v: RStair): number => drawnTreads(v).reduce((n, t) => n + t + 1, 0) + winderRisers(v);

/** Where {@link DEFAULT_RULESET}'s `stairDrawnMaxRiseMm` comes from, as the hint names it. The
 *  provenance table (`src/lint/provenance.ts`) is not on the compile path, so the words are held
 *  here and `test/lint-stair-riser-too-high.test.ts` holds them to that table's row. */
export const DRAWN_RISE_SOURCE = "Approved Document K (2013) Table 1.1, a private stair's rise";

/** Does `W_STAIR_TOO_STEEP` report `v` under `rules`? Its own reporting test, with no skip
 *  recorded: a stair it reports is not reported a second time here. */
function reportedTooSteep(v: RStair, rise: number, rules: StairLimits): boolean {
  const need = minimumRun(rise, rules, landingGoings(v, rules.stairMinGoingMm));
  if (need === null) return false;
  const short = flightsShort(v, rise, rules, need);
  if (short === "undecided") return false;
  return short !== null || runLength(v) + VERTEX_EPS < need.run;
}

/**
 * The fewest risers no higher than `max` that climb `rise`: one `ceil` and the float-dust
 * correction {@link minimumRun} makes. The rule's one predicate: a stair is reported when it draws
 * fewer risers than this, and the hint lengthens it to this many, so the two can never disagree.
 */
export function fewestRisers(rise: number, max: number): number {
  let n = Math.max(1, Math.ceil(rise / max));
  if (n > 1 && (n - 1) * max >= rise) n -= 1;
  else if (n * max < rise) n += 1;
  return n;
}

/** Does `v` draw too few risers for `rise` at `max` a riser? ({@link fewestRisers}) */
export const drawsTooFewRisers = (v: RStair, rise: number, max: number): boolean =>
  drawnRisers(v) < fewestRisers(rise, max);

/** The shortest run (mm) on which a flight draws `t` treads, as the plan resolves it: (t − ½)
 *  goings (where {@link treadCount} rounds up to `t`), rounded up to the plan's `grid`, so the
 *  resolver's snap to the grid keeps it. */
function runForTreads(t: number, grid: number): number {
  const run = (t - 0.5) * TREAD_GOING_MM;
  return grid > 0 ? Math.ceil(run / grid) * grid : run;
}

/** One piece of a stair as written: where it stands and its size. */
interface PieceAt {
  at: Point;
  size: { w: number; h: number };
}

/** One flight to redraw: `flight` counts from 1 in climbing order (always 1 on a straight stair). */
export interface Redrawn {
  flight: number;
  from: PieceAt;
  to: PieceAt;
  /** The flight's run before and after (mm). */
  run: { from: number; to: number };
}

/**
 * The end of flight `i` of `v` that is free to grow: a flight is lengthened away from the landing
 * it meets, so it keeps meeting it. On a block stair's last flight that is
 * its head; on a first flight, its foot. A flight with a landing at each end cannot grow without
 * moving the stair's other pieces, so it is not offered (`null`). A straight stair grows at its
 * bottom or right edge, so only its `size` changes, as the earlier hint asked.
 */
function freeEdge(v: RStair, flights: readonly RStair[], i: number): Side | null {
  if (!isBlockStair(v)) return runAxis(v) === "y" ? "bottom" : "right";
  const foot = tailEdge(flights[i]!);
  if (i === flights.length - 1) return oppositeSide(foot);
  return i === 0 ? foot : null;
}

/** `p` lengthened by `d` mm along its run, at edge `e`: the far edge stays where it is. */
function grown(p: PieceAt, axis: "x" | "y", e: Side, d: number): PieceAt {
  const size = axis === "y" ? { w: p.size.w, h: p.size.h + d } : { w: p.size.w + d, h: p.size.h };
  const at = e === "top" ? { x: p.at.x, y: p.at.y - d } : e === "left" ? { x: p.at.x - d, y: p.at.y } : p.at;
  return { at, size };
}

/** `v` with its flights drawn at `pieces`, in climbing order: what the stair would be once redrawn. */
function withFlights(v: RStair, pieces: readonly PieceAt[]): RStair {
  if (!isBlockStair(v)) return { ...v, at: pieces[0]!.at, size: pieces[0]!.size };
  return { ...v, flights: v.flights.map((f, i) => ({ ...f, at: pieces[i]!.at, size: pieces[i]!.size })) };
}

/**
 * How to redraw `v` so it draws at least `risers` risers and, when `steep` is given, so
 * `W_STAIR_TOO_STEEP` passes it too: one tread at a time, each to the free flight
 * ({@link freeEdge}) whose next tread costs the least run, the first on a tie, every flight
 * lengthened away from its landing. `null` when no flight can grow, when more passes are asked than
 * {@link MAX_RISER_TRIES} allows (a caller's ruleset with next to no riser), or when a length would
 * leave the modelling range: the hint then names no length.
 */
export function redrawFor(
  v: RStair,
  risers: number,
  grid: number,
  steep?: { rise: number; rules: StairLimits },
): { redrawn: Redrawn[]; treads: number; risers: number } | null {
  const flights = flightsOf(v);
  const from: PieceAt[] = flights.map((f) => ({ at: f.at, size: f.size }));
  const pieces = [...from];
  const runs = flights.map(flightRun);
  const treads = runs.map(treadCount);
  const edges = flights.map((_, i) => freeEdge(v, flights, i));
  const now = (): RStair => withFlights(v, pieces);
  const done = (): boolean =>
    drawnRisers(now()) >= risers && (steep === undefined || !reportedTooSteep(now(), steep.rise, steep.rules));
  for (let k = 0; !done(); k++) {
    if (k >= MAX_RISER_TRIES) return null;
    let best = -1;
    const cost = (i: number): number => runForTreads(treads[i]! + 1, grid) - runs[i]!;
    for (let i = 0; i < runs.length; i++) if (edges[i] !== null && (best < 0 || cost(i) < cost(best))) best = i;
    if (best < 0) return null;
    const to = runForTreads(treads[best]! + 1, grid);
    if (!(to <= MODEL_RANGE_MM)) return null;
    pieces[best] = grown(from[best]!, runAxis(flights[best]!), edges[best]!, to - flightRun(flights[best]!));
    runs[best] = to;
    treads[best] = treadCount(to);
  }
  const redrawn = pieces.flatMap((to, i) =>
    runs[i] === flightRun(flights[i]!)
      ? []
      : [{ flight: i + 1, from: from[i]!, to, run: { from: flightRun(flights[i]!), to: runs[i]! } }],
  );
  return { redrawn, treads: treads.reduce((n, t) => n + t, 0), risers: drawnRisers(now()) };
}

const pieceText = (p: PieceAt): string => `at (${mm(p.at.x)},${mm(p.at.y)}) size ${mm(p.size.w)}x${mm(p.size.h)}`;

/** The redrawing as the hint quotes it: every statement to change, as it is and as it becomes, so
 *  pasting it is the whole fix (a flight lengthened toward the floor it stands on moves its `at`).
 *  A stair inside a `place` is written in its component's frame, not the plan's, so its statements
 *  cannot be quoted from the resolved plan: the hint names each flight's run instead. */
function redrawText(v: RStair, redrawn: readonly Redrawn[]): string {
  if (v._instance !== undefined) {
    const runs = redrawn.map((r) => `from ${mm(r.run.from)} mm to ${mm(r.run.to)} mm`);
    return isBlockStair(v)
      ? `Lengthen ${redrawn.map((r, i) => `flight ${r.flight} of \`${v.id}\` ${runs[i]}`).join(" and ")} (each away from its landing, in the component placed as \`${v._instance}\`)`
      : `Lengthen \`${v.id}\` along its flight ${runs[0]} (its \`size\`, in the component placed as \`${v._instance}\`)`;
  }
  if (!isBlockStair(v)) {
    const r = redrawn[0]!;
    const moved = r.to.at.x !== r.from.at.x || r.to.at.y !== r.from.at.y;
    return `Redraw \`${v.id}\` from \`${moved ? pieceText(r.from) : `size ${mm(r.from.size.w)}x${mm(r.from.size.h)}`}\` to \`${moved ? pieceText(r.to) : `size ${mm(r.to.size.w)}x${mm(r.to.size.h)}`}\``;
  }
  return `Redraw ${redrawn.map((r) => `flight ${r.flight} of \`${v.id}\` from \`flight ${pieceText(r.from)}\` to \`flight ${pieceText(r.to)}\``).join(", and ")}`;
}

/** Where the riser limit's run comes from, in the words both rules' hints use. */
const NOMINAL_GOING = `the drawing draws one tread for every ${TREAD_GOING_MM} mm of a flight's run (its nominal going, whatever the storey)`;

/**
 * How `W_STAIR_TOO_STEEP`'s hint opens on a stair whose drawing also draws too few risers
 * ({@link drawsTooFewRisers}): one redrawing long enough for both rules, so pasting it never raises
 * the other with a longer ask (ruled on PR #736); the hint's own alternatives follow it. `null`
 * when the riser rule is off or does not bind, or no redrawing is found: the hint is then its own.
 */
export function steepRedraw(v: RStair, ctx: LintContext, rise: number): string | null {
  const max = ctx.rules.stairDrawnMaxRiseMm;
  if (max === null || !(max > 0) || !drawsTooFewRisers(v, rise, max)) return null;
  const plan = redrawFor(v, fewestRisers(rise, max), ctx.ir.grid, { rise, rules: ctx.rules });
  if (plan === null || plan.redrawn.length === 0) return null;
  return `${redrawText(v, plan.redrawn)} on every storey it is drawn on, so it draws ${plan.treads} treads and climbs on ${plan.risers} risers of ${limitMm(rise / plan.risers)}: long enough for the going limit and for the riser the drawing implies (${NOMINAL_GOING}; the ruleset's \`stairDrawnMaxRiseMm\` is ${limitMm(max)})`;
}

/**
 * The riser a stair's drawing implies, against its storey (product roadmap RM1.2a, backlog ST.1).
 * The plan draws each flight with {@link treadCount} treads, a nominal {@link TREAD_GOING_MM} mm
 * going whatever the storey, and the 3D preview climbs the storey on those treads, so the drawing
 * itself states a riser: the storey height over {@link drawnRisers}, winder lines counted. Fewer
 * risers than {@link fewestRisers} at `stairDrawnMaxRiseMm` is reported. `W_STAIR_TOO_STEEP` judges
 * the run against the shortest run that climbs the storey, never the treads drawn, so a run it
 * passes can still draw too few treads (`examples/two-storey` drew 10 on its 2900 mm flight: 11
 * risers of 245 mm). A stair `W_STAIR_TOO_STEEP` reports is left to it, and its hint then quotes
 * the redrawing that answers both ({@link steepRedraw}): one stair gets one warning.
 *
 * Judged as `W_STAIR_TOO_STEEP` is judged: a `dir up` flight, on the storey it climbs from, where
 * the plan authors a height (otherwise the coverage report says the stair checks skipped it). The
 * tread count is the stair's model, not a sheet mark: the drawing and the 3D both read it, so a
 * change to {@link treadCount} changes every stair and moves this rule.
 */
export const stairRiserTooHigh: LintRule = {
  name: "stair-riser-too-high",
  family: "stairs",
  layer: "validity",
  stage: "rooms",
  codes: ["W_STAIR_RISER_TOO_HIGH"],
  check(ctx: LintContext): Diagnostic[] {
    const max = ctx.rules.stairDrawnMaxRiseMm;
    if (max === null || !(max > 0)) return [];
    const ups = ctx.verticals.filter((v): v is RStair => v.kind === "stair" && v.dir === "up");
    if (ups.length === 0) return [];
    if (!ctx.ir._heightsAuthored) {
      ctx.skip("no-storey-height");
      return [];
    }
    const rise = ctx.ir.storeyHeight;
    if (!(rise > 0)) return [];
    const out: Diagnostic[] = [];
    for (const v of ups) {
      if (!drawsTooFewRisers(v, rise, max)) continue;
      if (stairLimitsValid(ctx.rules) && reportedTooSteep(v, rise, ctx.rules)) continue;
      const treads = drawnTreads(v);
      const risers = drawnRisers(v);
      const winders = winderRisers(v);
      const drawn = treads.reduce((n, t) => n + t, 0);
      const need = fewestRisers(rise, max);
      const run = runLength(v);
      const block = isBlockStair(v);
      const counted = block
        ? winders > 0
          ? `one per tread, one at each flight's head and ${winders} across its winders`
          : "one per tread and one at each flight's head"
        : "one per tread and one at the flight's head";
      const what = block
        ? `draws ${treads.join(" + ")} treads on its flights' ${mm(run)} mm run, so it climbs the ${mm(rise)} mm storey on ${risers} risers (${counted})`
        : `draws ${drawn} treads on its ${mm(run)} mm run, so it climbs the ${mm(rise)} mm storey on ${risers} risers (${counted})`;
      const why = `${NOMINAL_GOING}, and at ${limitMm(max)} a riser the storey takes ${need} risers`;
      const limit = `the ruleset's \`stairDrawnMaxRiseMm\` (by default 220 mm: ${DRAWN_RISE_SOURCE})`;
      const plan = redrawFor(v, need, ctx.ir.grid);
      const fix =
        plan === null || plan.redrawn.length === 0
          ? `Lengthen ${block ? `the flights of \`${v.id}\`` : `\`${v.id}\` along its flight`} on every storey it is drawn on (every ${TREAD_GOING_MM} mm of a flight's run draws one more tread), or correct the storey \`height\` if it is wrong`
          : `${redrawText(v, plan.redrawn)} on every storey it is drawn on, so it draws ${plan.treads} treads and climbs on ${plan.risers} risers of ${limitMm(rise / plan.risers)}, or correct the storey \`height\` if it is wrong`;
      out.push(
        cite(ctx.rules, "stairDrawnMaxRiseMm", {
          severity: "warning",
          code: "W_STAIR_RISER_TOO_HIGH",
          ...ctx.at(v),
          message: `${capitalise(stairName(v, ctx))} ${what} of ${limitMm(rise / risers)}, above ${limitMm(max)}: ${why}.`,
          hints: [`${fix}; the limit is ${limit}.`],
        }),
      );
    }
    return out;
  },
};

/** The landings between a stair's flights: none on a straight stair. */
export const landingCount = (v: RStair): number => (isBlockStair(v) ? v.landings.length : 0);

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
 *  equal angles ({@link winderTreads}), so each of its `n` winders takes `arc / n` of it. */
export function walkingLineArc(width: number): number {
  return (Math.PI / 2) * (width / 2);
}

/** The goings a block stair's landings take off its flights: one per level landing, which is one
 *  going, and {@link winderGoings} per winder landing, judged at `going`, the profile's least. */
export const landingGoings = (v: RStair, going: number): number =>
  isBlockStair(v)
    ? v.landings.reduce((n, l) => n + (l.winders === undefined ? 1 : winderGoings(l.winders, v.width, going)), 0)
    : 0;

/** A stair's landings as the message counts them: the winders with the goings they stand in for on
 *  the walking line, since a winder's own tread is never held to the going minimum. */
const landingWords = (v: RStair, going: number): string => {
  if (!isBlockStair(v)) return "0 landings";
  const level = v.landings.filter((l) => l.winders === undefined).length;
  const winders = v.landings.reduce((n, l) => n + (l.winders ?? 0), 0);
  const credit = landingGoings(v, going) - level;
  const levelWords = level === 1 ? "a landing" : `${level} landings`;
  if (winders === 0) return levelWords;
  const winderWords = `${winders} winders, which stand in for ${credit === 1 ? "1 going" : `${credit} goings`} on the walking line`;
  return level === 0 ? winderWords : `${levelWords} and ${winderWords}`;
};

/** `"flight "` on a stair with winders, so the going minimum the message states reads as the
 *  flights' own and never as a winder's: a winder tapers to nothing at its inner corner. */
const winding = (v: RStair): string =>
  isBlockStair(v) && v.landings.some((l) => l.winders !== undefined) ? "flight " : "";

// ── W_FURNITURE_ON_STAIR ────────────────────────────────────────────────────

/** Floor a flight claims: its whole footprint, a landing between a block stair's flights (`mid`),
 *  or one of the landings it owes. */
export interface StairZone {
  sf: StairFacts;
  where: "flight" | "mid" | "foot" | "head";
  rect: BBox;
  /** The landing's index in `sf.landings`; absent for a piece of the stair itself. */
  landing?: number;
  /** The piece's index in climbing order; absent for a landing the stair owes. */
  piece?: number;
}

/**
 * The floor `f`'s stairs claim, one stair after another, each flight before its head landing and
 * that before its foot. A landing is read only as deep as its floor stands clear
 * ({@link landingBlock}, as {@link swingHit} reads it): what stands behind the wall that cuts a
 * landing short is not on it. A landing a curved wall stands near is not judged.
 *
 * `finish`'s furnish stage keeps off all of it. {@link furnitureOnStair} reads the same zones with
 * the flight bounded by headroom, so the stage never proposes a position the rule would report.
 */
export function stairZones(f: StoreyStairs): StairZone[] {
  return f.stairs.flatMap((sf) => {
    // In climbing order, so a flight is every other piece from the first.
    const flights = piecesOf(sf.v).map(
      (rect, i): StairZone => ({ sf, where: i % 2 === 0 ? "flight" : "mid", rect, piece: i }),
    );
    const landing = (end: "foot" | "head"): StairZone[] =>
      sf.landings.flatMap((l, i): StairZone[] => {
        const b = sf.blocks[i]!;
        if (l.end !== end || b === "curved") return [];
        const clear = Math.min(sf.needs[i]!, b?.depth ?? sf.needs[i]!);
        return clear > 1 ? [{ sf, where: end, landing: i, rect: beyond(l.rect, l.edge, clear, l.width) }] : [];
      });
    return [...flights, ...landing("head"), ...landing("foot")];
  });
}

/**
 * The floor {@link furnitureOnStair} reads on `ctx`'s storey: {@link stairZones}, each flight cut to
 * the part with less than {@link STAIR_HEADROOM_MM} over the floor ({@link lowParts}). `null` when the
 * storey has no stair or its stair facts are over budget (`factsFor` files the skip). Shared with
 * `repair`, which moves a piece off exactly the floor the rule reports it on (RM9.11).
 */
export function onStairZones(ctx: LintContext): { f: StoreyStairs; zones: StairZone[] } | null {
  const f = factsFor(ctx);
  if (f === null) return null;
  const low = new Map(f.stairs.map((sf) => [sf, lowParts(sf, STAIR_HEADROOM_MM, ctx)]));
  const zones = stairZones(f).flatMap((z): StairZone[] => {
    if (z.piece === undefined) return [z];
    const rect = low.get(z.sf)![z.piece];
    return rect ? [{ ...z, rect }] : [];
  });
  return { f, zones };
}

/** Does zone `z` read a piece of `category`? A flight or a hole is read whatever stands on it; a
 *  landing, only a piece at the cut plane's body layer (a rug on it is walked on). */
export function zoneReads(z: StairZone, category: string): boolean {
  return z.where === "flight" || (z.where === "mid" && z.sf.well) || cutPlaneLayer(category) === "body";
}

/**
 * `W_FURNITURE_ON_STAIR` (issue #364): a piece standing on a flight's footprint or on a landing the
 * flight owes (Approved Document K 1.21b: landings are kept clear of permanent obstructions [V]).
 *
 * On a storey the flight rises from, only the part with less than {@link STAIR_HEADROOM_MM} over
 * the floor is read ({@link lowParts}, as `W_STAIR_SIDE_ENTRY` reads it): a wardrobe under the high
 * end of a flight is a normal drawing, and lint has no way to clear a warning on one statement. The
 * height is `ir.storeyHeight`, 3000 mm (`STOREY_HEIGHT`) when the plan authors none, a default that
 * can only narrow what is judged. A stairwell (a flight coming down, or arriving from below) is a
 * hole, so all of its footprint is read. Any landing, between the flights or at either end, reads
 * only a piece at the cut plane's body layer: a rug on it is walked on, a wall cabinet beside it
 * hangs above it. A stairwell has no landing to walk on. One warning per piece and
 * stair, at the first zone it stands on. Past the storey's {@link MAX_STAIR_WORK} it declines, as
 * the stair rules do.
 */
export const furnitureOnStair: LintRule = {
  name: "furniture-on-stair",
  // The furniture family, not `stairs`: `validate`'s `next` yields a fixtures-stage finding to a
  // stair-safety code (`STAIR_SAFETY_CODES`, PS7.10), and this is one: a stair with no landing is
  // fixed before the sofa on it. The rule lives here for the facts it shares.
  family: "furniture",
  layer: "validity",
  stage: "fixtures",
  codes: ["W_FURNITURE_ON_STAIR"],
  check(ctx: LintContext): Diagnostic[] {
    if (ctx.furniture.length === 0) return [];
    const read = onStairZones(ctx);
    if (read === null) return [];
    const { f, zones } = read;
    if (!charge(f, ctx.furniture.length * zones.length)) {
      ctx.skip("stair-budget");
      return [];
    }
    if (f.stairs.some((sf) => sf.headUnread)) ctx.skip("block-stair");
    const out: Diagnostic[] = [];
    for (const piece of ctx.furniture) {
      const foot = rectOf(piece);
      for (const sf of f.stairs) {
        const hit = zones.find((z) => z.sf === sf && zoneReads(z, piece.category) && rectsOverlap(foot, z.rect));
        if (hit === undefined) continue;
        const name = piece.label ?? piece.category;
        const r = hit.rect;
        const span = `x ${mm(r.x)}–${mm(r.x + r.w)}, y ${mm(r.y)}–${mm(r.y + r.h)}`;
        const stair = stairName(sf.v, ctx);
        const { ox, oy } = rectOverlapAmounts(foot, r);
        const covered = `Furniture "${name}" stands on ${stair}: it covers ${mm(ox)} × ${mm(oy)} mm of`;
        out.push({
          severity: "warning",
          code: "W_FURNITURE_ON_STAIR",
          ...ctx.at(piece),
          message:
            hit.where === "flight"
              ? `${covered} ${sf.well ? "the stairwell" : `the flight, where less than ${mm(STAIR_HEADROOM_MM)} mm of headroom is left`}.`
              : hit.where === "mid"
                ? `${covered} ${sf.well ? "the stairwell" : "a landing between the flights"}.`
                : `Furniture "${name}" stands on the landing at the ${hit.where} of ${stair}: a landing as long as the flight is wide, ${mm(sf.needs[hit.landing!]!)} mm, stays clear of furniture.`,
          hints: [
            hit.where === "flight"
              ? `Move or resize it so it clears ${sf.well ? `the stairwell of \`${sf.v.id}\`` : `the part of \`${sf.v.id}\` with too little headroom to stand under`} (${span}), or move the stair.`
              : hit.where === "mid"
                ? `Move or resize it so it clears ${sf.well ? "the stairwell" : "the landing"} of \`${sf.v.id}\` (${span}), or move the stair.`
                : `Move or resize it so it clears the floor beyond the ${hit.where} of \`${sf.v.id}\` (${span}), or move the stair.`,
          ],
        });
      }
    }
    return out;
  },
};

const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
