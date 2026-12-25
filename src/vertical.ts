/**
 * **Vertical circulation** as facts: the one place the shared semantics of `stair`,
 * `elevator` and `escalator` live, so the three element modules, the nav grid, `lint`
 * and `describe()` can never disagree about them.
 *
 * Two questions are answered here, both **closed-form and pure** (ADR 0005 — the
 * compiler states facts, it never invents architecture):
 *
 *  1. **Which way does the run read?** A stair/escalator's flight lies along its
 *     footprint's LONG axis, and it is entered from the end of that axis with the
 *     LARGER coordinate — the bottom end of a portrait footprint, the right end of a
 *     landscape one. So the arrow's tail sits at that end and the arrow points north
 *     (or west), which is how a plan symbol is normally drawn. A lift car is entered
 *     from its south edge, or, with no floor in front of that, from a side that has
 *     some ({@link liftSidesAmong}). The arrow and the tail are a **fixed drafting convention, not a derivation from
 *     the surrounding doors**: it is the same answer in the renderer and in the analysis
 *     layer, on every storey, whatever else the plan contains. See
 *     {@link entryEdges} for the v1 limitation and how to work around it.
 *  2. **What does the footprint do to circulation?** It obstructs like a piece of
 *     furniture — you cannot walk over a lift shaft — EXCEPT that the body-radius halo
 *     is suppressed outside its entry edge(s), so the landing you approach the flight
 *     across stays walkable and the nav grid can still reach the threshold.
 *
 * The third question — **which storeys does a run join?** — is pure identity: the same
 * id on two `level` blocks is the same shaft ({@link verticalConnections}). Nothing is
 * inferred from geometry, so two unrelated stairs never fuse and a mis-typed id shows up
 * as `W_STAIR_UNMATCHED` instead of silently doing nothing.
 *
 * `arrivalRuns` says a run's neighbouring stop is an arrival side when it is reachable with that
 * storey removed.
 */

import type { ElementKind, Point, VerticalDir } from "./ast.js";
import type {
  RDoor,
  RElevator,
  REscalator,
  ResolvedElement,
  ResolvedPlan,
  RRoom,
  RStair,
  RStairFlight,
  RStairPiece,
} from "./ir.js";
import type { BBox } from "./geometry/rect.js";
import type { RectEdge } from "./fixture-orientation.js";
import { oppositeSide, SIDE_NORMAL, type Side } from "./algebra/d4.js";
import { pointInPolygon } from "./geometry/polygon.js";
import { pointInRect } from "./geometry/rect.js";
import { liftSides, type LiftSurroundings } from "./lift-sides.js";
import { barriersOf, inSolidWall, type WallBarriers } from "./wall-band.js";

/** The element kinds that model vertical circulation, in registration order (`KIND_FACETS.vertical`,
 *  which `test/element-facets.test.ts` holds this list to). */
export const VERTICAL_KINDS = ["stair", "elevator", "escalator"] as const satisfies readonly ElementKind[];
export type VerticalKind = (typeof VERTICAL_KINDS)[number];

/** Any resolved vertical-circulation element. */
export type RVertical = RStair | RElevator | REscalator;

const KIND_SET: ReadonlySet<string> = new Set<string>(VERTICAL_KINDS);

/** Is this resolved element a vertical-circulation run? */
export function isVertical(e: ResolvedElement): e is RVertical {
  return KIND_SET.has(e.kind);
}

/** The vertical-circulation elements of a resolved storey, in source order. */
export function verticalsOf(ir: ResolvedPlan): RVertical[] {
  return ir.elements.filter(isVertical);
}

/** The footprint rectangle of a vertical run: on a block stair, the bounding box of its pieces,
 *  which holds floor that is no stair ({@link piecesOf}, {@link boardedFlight}). */
export function verticalRect(v: Pick<RVertical, "at" | "size">): BBox {
  return { x: v.at.x, y: v.at.y, w: v.size.w, h: v.size.h };
}

/** A stair written as flights and landings. */
export type RBlockStair = RStair & { flights: RStairFlight[]; landings: RStairPiece[] };

/** Is this run a block stair (issue #362)? False for every plan that does not use the form. */
export function isBlockStair(v: RVertical): v is RBlockStair {
  return v.kind === "stair" && v.flights !== undefined;
}

/** One flight of block stair `v` as a straight stair of its own, which every reader of a straight
 *  run takes as it stands: its tail is carried, so its axis is read from that, a short-axis run
 *  and a square one included. */
function asFlight(v: RBlockStair, f: RStairFlight): RStair {
  const { flights: _flights, landings: _landings, ...base } = v;
  return { ...base, at: f.at, size: f.size, _tail: f.tail, ...(f.risers === undefined ? {} : { _risers: f.risers }) };
}

/**
 * The winder landing block stair `v` ends on, or null when it ends on a flight (every block written
 * without `turn`, card ST.4).
 */
function endLanding(v: RBlockStair): (RStairPiece & { exit: Side }) | null {
  const l = v.landings[v.landings.length - 1];
  return l?.exit === undefined ? null : { ...l, exit: l.exit };
}

/**
 * The winder landing `v` ends on as a run of its own, or null: the landing's rectangle, climbed toward
 * its `exit`, the last winder's back edge. It is what the stair is stepped off at the top, or boarded
 * on a stop that comes down, exactly where a last flight would be. It is no flight: {@link flightsOf}
 * leaves it out, because its steps are winders, not treads on a run.
 */
function endRun(v: RBlockStair): RStair | null {
  const l = endLanding(v);
  return l && asFlight(v, { ...l, tail: v.dir === "up" ? oppositeSide(l.exit) : l.exit });
}

/**
 * What stands beyond landing `i` of `v`, climbing: the flight that follows, or past the winder landing
 * a stair ends on, the line of its `exit`, a rectangle with no depth. The `after` that
 * {@link winderTreads} and {@link winderCorner} take.
 */
export function pastLanding(v: RBlockStair, i: number): BBox {
  const f = v.flights[i + 1];
  if (f) return verticalRect(asFlight(v, f));
  const { at, size, exit } = endLanding(v)!;
  if (exit === "top" || exit === "bottom")
    return { x: at.x, y: exit === "top" ? at.y : at.y + size.h, w: size.w, h: 0 };
  return { x: exit === "left" ? at.x : at.x + size.w, y: at.y, w: 0, h: size.h };
}

/**
 * The straight flights of a run, in climbing order: the run itself unless it is a block stair, so
 * a reader has one path and a plan with no block stair takes it unchanged.
 */
export function flightsOf<V extends RVertical>(v: V): V[];
export function flightsOf(v: RVertical): RVertical[] {
  if (!isBlockStair(v)) return [v];
  return v.flights.map((f) => asFlight(v, f));
}

/** Does a flight of `v` write its `risers`? False on every stair that leaves them to its run. */
export const writesRisers = (v: RVertical): boolean => isBlockStair(v) && v.flights.some((f) => f.risers !== undefined);

/**
 * The flight a person boards on this storey: the first of a `dir up` block, the last of a `dir
 * down` one (order is climbing order on every storey; the winder landing it ends on, where it does,
 * {@link endRun}), and the run itself otherwise. The room a
 * stair is boarded in and the floor at its entry are read at this flight's tail edge, so a stair
 * spanning two rooms belongs to where you step on.
 */
export function boardedFlight<V extends RVertical>(v: V): V;
export function boardedFlight(v: RVertical): RVertical {
  if (!isBlockStair(v)) return v;
  if (v.dir === "up") return asFlight(v, v.flights[0]!);
  return endRun(v) ?? asFlight(v, v.flights[v.flights.length - 1]!);
}

/**
 * Where a climb of stair `v` ends: at the top, the last flight and its head, or the winder landing the
 * stair ends on and the last winder's back edge; at the bottom, the first flight and its foot. In climbing order whatever `dir` this stop draws, so it answers the
 * same on every stop. On a stop drawn `dir down` a flight's tail is its head, not its foot.
 */
export function flightEnd(v: RStair, top: boolean): { flight: RStair; edge: RectEdge } {
  const flights = flightsOf(v);
  const flight = (top && isBlockStair(v) ? endRun(v) : null) ?? flights[top ? flights.length - 1 : 0]!;
  const tail = tailEdge(flight);
  return { flight, edge: top === (v.dir === "up") ? oppositeSide(tail) : tail };
}

/** Every rectangle of a run's footprint, in climbing order: one, unless it is a block stair, whose
 *  flights are then every other one from the first. */
export function piecesOf(v: RVertical): BBox[] {
  if (!isBlockStair(v)) return [verticalRect(v)];
  const rect = (p: RStairPiece): BBox => ({ x: p.at.x, y: p.at.y, w: p.size.w, h: p.size.h });
  return v.flights.flatMap((f, i) => (i < v.landings.length ? [rect(f), rect(v.landings[i]!)] : [rect(f)]));
}

/**
 * The axis a flight runs along: `"y"` for a portrait footprint (the flight climbs up
 * and down the page), `"x"` for a landscape one. A square footprint is treated as
 * portrait, so the answer is total and stable.
 */
export function flightAxis(size: { w: number; h: number }): "x" | "y" {
  return size.w > size.h ? "x" : "y";
}

/**
 * The axis a run's flight lies along, as DRAWN: read off its tail edge once a `place`
 * frame has carried one ({@link RStair._tail} — a top/bottom tail runs along `"y"`), else
 * {@link flightAxis} of its footprint. The two agree except on a SQUARE footprint, whose
 * `flightAxis` tie reads `"y"` whichever way the frame turned it.
 */
export function runAxis(v: RVertical): "x" | "y" {
  if (v._tail !== undefined) return v._tail === "left" || v._tail === "right" ? "x" : "y";
  return flightAxis(v.size);
}

/**
 * The end of a run's long axis that a RISING flight starts from: the bottom of a portrait
 * footprint, the right of a landscape one. The fixed half of the convention — see
 * {@link tailEdge} for the half that depends on `dir`.
 */
function footEdge(size: { w: number; h: number }): RectEdge {
  return flightAxis(size) === "y" ? "bottom" : "right";
}

/**
 * The footprint edge the direction arrow's TAIL sits on — the end of the run you are
 * standing at, on this storey. A run inside a `place` carries its own ({@link RStair._tail}:
 * the rule below applied in the component's LOCAL frame, then acted on by the frame), so a
 * turned or mirrored flight is entered from the image of its authored end.
 *
 * Two rules compose. First, geometry: the flight lies along the footprint's LONG axis and
 * a RISING flight starts at that axis's larger-coordinate end (bottom / right), so an `up`
 * arrow points north or west. Second, `dir`: you meet a descending flight at its HEAD, not
 * its foot, so a `down` run is entered from the OPPOSITE end and its arrow points the other
 * way. That is what makes one shaft read correctly on both storeys — the `UP` on the floor
 * below and the `DN` on the floor above point in opposite directions, as a drawing set
 * should, with no cross-level inference beyond the shared id.
 *
 * **v1 limitation (deliberate).** The geometric half is a fixed drafting convention, not a
 * search for the nearest door. That keeps the renderer and the analysis layer in exact
 * agreement with no extra resolve-order coupling, and keeps the answer independent of
 * unrelated edits elsewhere in the storey. A flight genuinely approached from the north or
 * the west therefore draws its arrow the wrong way round; draw it in a `component` and
 * `place` it `mirror y` (portrait, entered from the north) or `mirror x` (landscape, from
 * the west).
 */
export function tailEdge(v: RVertical): RectEdge {
  if (v._tail !== undefined) return v._tail;
  const foot = footEdge(v.size);
  if (v.kind === "elevator") return "bottom";
  return v.dir === "down" ? oppositeSide(foot) : foot;
}

/**
 * The footprint edge(s) a run is entered across — the arrow's tail for a stair, BOTH
 * narrow ends for an escalator (you step on at one end and off at the other), the south
 * edge for a lift car (its conventional side: {@link liftSidesAmong} reads the one with floor in front). These are the sides on which the nav grid's body-radius halo is
 * suppressed, so the landing you cross to reach the run stays walkable.
 */
export function entryEdges(v: RVertical): RectEdge[] {
  const tail = tailEdge(v);
  if (v.kind === "escalator") return [tail, oppositeSide(tail)];
  return [tail];
}

/**
 * The direction of travel in the PLAN, as a unit vector pointing from the entry edge
 * toward the far end of the run — the way the UP/DN arrow points. +y is down, so a
 * portrait flight's arrow points north (`{x: 0, y: -1}`) — the outward normal of the side
 * OPPOSITE the tail. A fresh object, so a caller may keep it.
 */
export function travelVector(v: RVertical): Point {
  const n = SIDE_NORMAL[oppositeSide(tailEdge(v))];
  return { x: n.x, y: n.y };
}

/** A flight's length along its run. */
export function flightRun(f: RVertical): number {
  return runAxis(f) === "y" ? f.size.h : f.size.w;
}

/** Which way a stair turns between two flights, as a person climbing it turns. */
export type StairTurn = "left" | "right" | "half" | "none";

/** The turn from climbing flight `a` to climbing flight `b`: read from carried geometry, so a
 *  reflection swaps left and right, and from two travels that a stop coming down reverses together,
 *  so it is the same fact on every storey. */
function turnBetween(a: RVertical, b: RVertical): StairTurn {
  const u = travelVector(a);
  const v = travelVector(b);
  const cross = u.x * v.y - u.y * v.x;
  if (cross !== 0) return cross > 0 ? "right" : "left";
  return u.x * v.x + u.y * v.y > 0 ? "none" : "half";
}

/** Block stair `v`'s turn at each landing, climbing, and from its first flight to its last, or to the
 *  way it is stepped off where it ends on winders. */
export function stairTurns(v: RBlockStair): { landings: StairTurn[]; whole: StairTurn } {
  const end = endRun(v);
  const fs = end ? [...flightsOf(v), end] : flightsOf(v);
  return {
    landings: v.landings.map((_, i) => turnBetween(fs[i]!, fs[i + 1]!)),
    whole: turnBetween(fs[0]!, fs[fs.length - 1]!),
  };
}

/**
 * One obstacle the nav grid must respect: the footprint, plus the edges outside which
 * the body-radius halo is **not** applied (so the approach in front of the entry stays
 * walkable). Cells inside the rectangle are always blocked.
 */
export interface VerticalObstacle {
  rect: BBox;
  open: RectEdge[];
  /** The id of the run it is part of; absent on an obstacle that is no run. */
  run?: string;
}

/**
 * The nav-grid obstacles a storey's vertical runs contribute, in source order: one per piece, so
 * the floor a turning stair wraps round stays walkable, and open only on the flight boarded here.
 * There are more obstacles than runs, so nothing may pair the two lists by position: an
 * obstacle says which run it is part of ({@link VerticalObstacle.run}).
 */
export function verticalObstacles(
  verticals: readonly RVertical[],
  /** The sides each lift is entered on ({@link liftSidesAmong}); its conventional one where not given. */
  lifts?: ReadonlyMap<string, RectEdge[]>,
): VerticalObstacle[] {
  return verticals.flatMap((v) => {
    if (!isBlockStair(v)) {
      const open = (v.kind === "elevator" ? lifts?.get(v.id) : undefined) ?? entryEdges(v);
      return [{ rect: verticalRect(v), open, run: v.id }];
    }
    const pieces = piecesOf(v);
    const boarded = v.dir === "up" ? 0 : pieces.length - 1;
    return pieces.map((rect, i) => ({ rect, open: i === boarded ? entryEdges(v) : [], run: v.id }));
  });
}

/** The side or sides each lift among `verticals` is entered on, by id: the one with floor in front
 *  ({@link liftSides}). */
export function liftSidesAmong(
  verticals: readonly RVertical[],
  around: Omit<LiftSurroundings, "runs">,
): Map<string, RectEdge[]> {
  const lifts = verticals.filter((v) => v.kind === "elevator");
  if (lifts.length === 0) return new Map();
  return liftSides(
    lifts.map((v) => ({
      id: v.id,
      rect: verticalRect(v),
      tail: tailEdge(v),
      room: roomOfVertical(v, around.rooms, around),
    })),
    { ...around, runs: verticals.flatMap((v) => piecesOf(v).map((rect) => ({ rect, run: v.id }))) },
  );
}

/** {@link liftSidesAmong} for one resolved storey. */
function liftSidesOn(ir: ResolvedPlan): Map<string, RectEdge[]> {
  const of = <K extends ResolvedElement["kind"]>(kind: K) =>
    ir.elements.filter((e): e is Extract<ResolvedElement, { kind: K }> => e.kind === kind);
  return liftSidesAmong(verticalsOf(ir), {
    rooms: of("room"),
    walls: ir.walls,
    connectors: [...of("door"), ...of("opening")],
    voids: of("void").flatMap((v) => v.parts ?? [v]),
  });
}

/**
 * Is the point `(px, py)` outside `rect` on one of its `open` sides? Such a point keeps
 * its walkability even when it falls inside the obstacle's inflated halo — it is the
 * landing you stand on before stepping onto the run.
 */
export function outsideOpenEdge(px: number, py: number, rect: BBox, open: readonly RectEdge[]): boolean {
  for (const e of open) {
    if (e === "bottom" && py > rect.y + rect.h) return true;
    if (e === "top" && py < rect.y) return true;
    if (e === "right" && px > rect.x + rect.w) return true;
    if (e === "left" && px < rect.x) return true;
  }
  return false;
}

/**
 * How far beyond a flight's edge the room a person steps off into is read (mm): the depth the nav
 * grid probes an arrival edge for a landing at (`LANDING_PROBE_MM`, `src/analyze/nav-grid.ts`), so
 * the room named is the room that probe must find floor in.
 */
export const EDGE_ROOM_PROBE_MM = 1;

/**
 * Where the room at `edge` of flight `f` is looked for: `beyond`, the point just past the middle of
 * the edge ({@link EDGE_ROOM_PROBE_MM}), where a person stands before stepping on or after stepping
 * off; `inside`, the same distance in from the edge, on the flight's own side of whatever stands
 * there; and `centre`, the flight's. Carried by a turn or a mirror onto the points of the image.
 */
export function edgeRoomProbes(
  f: Pick<RVertical, "at" | "size">,
  edge: RectEdge,
): { beyond: Point; inside: Point; centre: Point } {
  const { x, y, w, h } = verticalRect(f);
  const mid: Point =
    edge === "top" || edge === "bottom"
      ? { x: x + w / 2, y: edge === "top" ? y : y + h }
      : { x: edge === "left" ? x : x + w, y: y + h / 2 };
  const n = SIDE_NORMAL[edge];
  return {
    beyond: { x: mid.x + n.x * EDGE_ROOM_PROBE_MM, y: mid.y + n.y * EDGE_ROOM_PROBE_MM },
    inside: { x: mid.x - n.x * EDGE_ROOM_PROBE_MM, y: mid.y - n.y * EDGE_ROOM_PROBE_MM },
    centre: { x: x + w / 2, y: y + h / 2 },
  };
}

/** The id of the first room whose FLOOR holds the point, or null: its ring for a `polygon`/`circle`
 *  room, its rectangle otherwise, closed bounds. `pointInRoomBox(p, roomBox(r))` from `analyze.ts`,
 *  spelled with its two leaf predicates ({@link roomOfVertical} says why). */
function roomAtPoint(p: Point, rooms: readonly RRoom[]): string | null {
  for (const r of rooms) {
    const inside = r.poly
      ? pointInPolygon(p.x, p.y, r.poly)
      : pointInRect(p.x, p.y, { x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h });
    if (inside) return r.id;
  }
  return null;
}

/**
 * The room a person stands in at `edge` of stair flight `f`, about to step on or having stepped off,
 * or null. It is the room beyond the edge ({@link edgeRoomProbes}), never the flight's centre while
 * there is one: a flight may run under or over another room for most of its length (a bedroom built
 * over the low end of a stair, a cupboard under one), and a person is in neither while they stand at
 * its end (RM9.567).
 *
 * Not through a wall. Where the point beyond the edge lies in a wall with no door or opening cut
 * there ({@link inSolidWall}), nobody stands on the far side: the room is the one on the flight's own
 * side of the edge, as it is where there is no room beyond at all, and then the one over the centre.
 */
export function roomAtEdge(
  f: Pick<RVertical, "at" | "size">,
  edge: RectEdge,
  rooms: readonly RRoom[],
  around: WallBarriers,
): string | null {
  const { beyond, inside, centre } = edgeRoomProbes(f, edge);
  const far = inSolidWall(beyond, around) ? null : roomAtPoint(beyond, rooms);
  return far ?? roomAtPoint(inside, rooms) ?? roomAtPoint(centre, rooms);
}

/**
 * The room a run is boarded in on this storey, or null. A stair is read at the edge it is stepped
 * onto ({@link tailEdge} of the flight boarded here, {@link boardedFlight}; {@link roomAtEdge}): the
 * foot of a `dir up` flight, the head of a `dir down` one, which on a top storey is where a person
 * arrives. A lift or an escalator is read at its footprint's centre, whatever `around` holds. The
 * floor is the room's shape, its ring for a `polygon`/`circle` room, so a stair in the notch of an L
 * is not claimed by the L. `around` is the storey's walls and what is cut in them ({@link barriersOf}).
 *
 * `vertical.ts` is loaded by `elements/stair.ts` while the element registry is still initialising,
 * and importing `analyze.ts` from here would close that cycle.
 */
export function roomOfVertical(v: RVertical, rooms: readonly RRoom[], around: WallBarriers): string | null {
  const f = boardedFlight(v);
  if (f.kind === "stair") return roomAtEdge(f, tailEdge(f), rooms, around);
  return roomAtPoint({ x: f.at.x + f.size.w / 2, y: f.at.y + f.size.h / 2 }, rooms);
}

/**
 * The room an arriving run is stepped off into: for a stair, the room at the first of the `edges`
 * of `flight` ({@link ArrivingRun}; a stair has one), else {@link roomOfVertical}. What the walk
 * of a storey reached by a shaft starts in ({@link ArrivingRun.room}), and the room
 * {@link VerticalStop.steps_off} names.
 */
function roomSteppedInto(
  { flight, edges }: Pick<ArrivingRun, "flight" | "edges">,
  rooms: readonly RRoom[],
  around: WallBarriers,
): string | null {
  const edge = edges[0];
  return flight.kind === "stair" && edge !== undefined
    ? roomAtEdge(flight, edge, rooms, around)
    : roomOfVertical(flight, rooms, around);
}

/** One storey's contribution to the building's vertical graph. */
export interface VerticalLevelInput {
  level: number;
  ir: ResolvedPlan;
}

/** Where a run lands on one storey. */
export interface VerticalStop {
  level: number;
  /** The run's own direction on that storey (`up`/`down`); absent for a lift. */
  dir?: VerticalDir;
  /** The room the run is boarded in on that storey ({@link roomOfVertical}): for a stair the room
   *  beyond the edge stepped onto, not through a solid wall; for a lift or an escalator the room over
   *  its centre. `null` when that is none. */
  room: string | null;
  /**
   * Where a person steps off here, from the stop below and from the stop above, each as a room or
   * `null`, a side with no stop being absent. Present only on a stair, and only where that is not
   * {@link room}: the two ends of a stair can stand in two rooms (a block's first and last flights, or
   * the foot and the head of one straight flight on a middle storey), and {@link room} is where it is
   * boarded.
   */
  steps_off?: { below?: string | null; above?: string | null };
}

/** The room a shaft meets stop `s` in, on its way to the stop below or above. */
export function roomToward(s: VerticalStop, side: "below" | "above"): string | null {
  const room = s.steps_off?.[side];
  return room === undefined ? s.room : room;
}

/** The rooms a person can step off a shaft in on stop `s`, from either side: one, unless a stair's
 *  ends part ({@link VerticalStop.steps_off}). For the storey-level loop, which has no rooms to tell which side a person came from. */
function landsIn(s: VerticalStop): string[] {
  const rooms = s.steps_off ? [s.steps_off.below, s.steps_off.above] : [s.room];
  return [...new Set(rooms)].filter((r): r is string => typeof r === "string");
}

/**
 * A shaft joining two or more storeys: one id, present on each of `levels`. `levels` is
 * ascending; `stops` carries the per-storey facts in the same order.
 */
export interface VerticalConnection {
  id: string;
  kind: VerticalKind;
  /** The storeys the run appears on, ascending. Always ≥ 2 for a connection. */
  levels: number[];
  stops: VerticalStop[];
}

/**
 * The building's vertical connections: every id that appears as a `stair`/`elevator`/
 * `escalator` on **two or more** storeys. Identity only — nothing is inferred from
 * geometry, and a run appearing on exactly one storey is not a connection (it is what
 * `W_STAIR_UNMATCHED` reports).
 *
 * Deterministic: ids are emitted in the order they are first seen, scanning storeys in
 * ascending level order and elements in source order. A run whose id appears with two
 * different kinds on two storeys keeps the FIRST kind seen and still connects — the ids
 * are what declare identity.
 */
export function verticalConnections(levels: readonly VerticalLevelInput[]): VerticalConnection[] {
  const byId = new Map<string, VerticalConnection>();
  const runsOf = new Map<string, { run: RVertical; rooms: RRoom[]; around: WallBarriers }[]>();
  for (const l of levels) {
    const rooms = l.ir.elements.filter((e): e is RRoom => e.kind === "room");
    const around = barriersOf(l.ir);
    for (const v of verticalsOf(l.ir)) {
      let c = byId.get(v.id);
      if (!c) {
        c = { id: v.id, kind: v.kind as VerticalKind, levels: [], stops: [] };
        byId.set(v.id, c);
        runsOf.set(v.id, []);
      }
      if (c.levels.includes(l.level)) continue; // one stop per storey
      c.levels.push(l.level);
      c.stops.push({
        level: l.level,
        ...(v.kind === "elevator" ? {} : { dir: (v as RStair | REscalator).dir }),
        room: roomOfVertical(v, rooms, around),
      });
      runsOf.get(v.id)!.push({ run: v, rooms, around });
    }
  }
  const connections = [...byId.values()].filter((c) => c.levels.length >= 2);
  for (const c of connections) {
    const runs = runsOf.get(c.id)!;
    for (const [i, stop] of c.stops.entries()) {
      const { run, rooms, around } = runs[i]!;
      if (run.kind !== "stair") continue;
      const boarded = boardedFlight(run);
      const tail = tailEdge(boarded);
      // The end stepped off from that side is the end `arrivalRuns` walks the storey from. Where it
      // is the end boarded here (every two-storey stair drawn alike on both), the room is `stop.room`,
      // and the rooms are not read again.
      const side = (top: boolean, n: RVertical | undefined): string | null | undefined => {
        if (n === undefined) return undefined;
        const end = arrivalOn(run, top, !top, n, runs[top ? i - 2 : i + 2] !== undefined);
        const f = end.flight;
        const same =
          end.edges.length === 1 &&
          end.edges[0] === tail &&
          f.at.x === boarded.at.x &&
          f.at.y === boarded.at.y &&
          f.size.w === boarded.size.w &&
          f.size.h === boarded.size.h;
        return same ? stop.room : roomSteppedInto(end, rooms, around);
      };
      const below = side(true, runs[i - 1]?.run);
      const above = side(false, runs[i + 1]?.run);
      if ((below === undefined || below === stop.room) && (above === undefined || above === stop.room)) continue;
      stop.steps_off = { ...(below !== undefined ? { below } : {}), ...(above !== undefined ? { above } : {}) };
    }
  }
  return connections;
}

/**
 * The storeys a shaft arrives on from a storey below that has a door from the ground of its own
 * (`hasWayIn`: a main-entrance candidate, `src/analyze/entrance.ts`). A basement with no
 * such door does not make the floor above it an upper storey; a walk-out basement does. A shaft
 * arrives only the way it carries: a storey joined to the one below by an escalator that runs down
 * (`dir down` at both its stops) is not entered by it ({@link escalatorTravels}, RM1.3e).
 * Otherwise identity only, like {@link verticalConnections}. Such a storey names no main
 * entrance (`src/analyze/entrance.ts`, basis `upper-storey`): an exterior door up there opens
 * onto a deck, a terrace or a balcony, not the ground. This is the identity fact; where a person
 * arrives on a storey with no door from the ground at all is its arrival rooms (PS0.3).
 */
export function levelsEnteredFromBelow(
  levels: readonly VerticalLevelInput[],
  connections: readonly VerticalConnection[],
  hasWayIn: (level: number) => boolean,
): ReadonlySet<number> {
  const out = new Set<number>();
  // Asked once per storey: the answer builds that storey's access graph.
  const known = new Map<number, boolean>();
  const wayIn = (level: number): boolean => {
    const seen = known.get(level);
    if (seen !== undefined) return seen;
    const v = hasWayIn(level);
    known.set(level, v);
    return v;
  };
  for (const c of connections) {
    const travel = escalatorTravels(levels, c);
    // Climbing the stops in level order: is anyone who came in at a lower one still aboard here?
    let aboard = false;
    c.levels.forEach((l, i) => {
      if (i > 0 && travel?.[i - 1] === "down") aboard = false;
      if (aboard) out.add(l);
      aboard ||= wayIn(l);
    });
  }
  return out;
}

/**
 * Which storeys are reachable from the outside once vertical connections are counted,
 * and — for a storey with no exterior door of its own — the rooms a person arrives in.
 *
 * A storey is **grounded** when it has its own exterior entrance. Reachability then
 * spreads along vertical connections: a storey joined by a shaft to a reachable storey is
 * itself reachable, and the room holding that shaft's footprint becomes an arrival point.
 * This is exactly what makes an upper floor with a stair but no front door legitimate.
 * Iterated to a fixpoint over ascending levels, so the result is order-independent.
 */
export interface VerticalReach {
  /** Level numbers reachable from the exterior (directly or via a shaft). */
  reachable: Set<number>;
  /** Per level: room ids you can arrive in by coming up/down a shaft. Source order. */
  arrivalRooms: Map<number, string[]>;
  /**
   * Per level: the ids of the shafts that carried someone to a stop on it, in the order they did.
   * The first is the one that reached the storey; a later one may be riding on it (a stop in no
   * room is active once its storey is reachable, so a shaft that stands in a sealed room below
   * joins in after another has reached the storey).
   */
  landed?: Map<number, ReadonlySet<string>>;
}

/**
 * What one storey's rooms can be walked to from, for {@link verticalReach}'s room-aware
 * fixpoint: the exterior (when the storey is grounded) and the rooms that live shafts land
 * in on it. Room ids, source order of first arrival.
 */
export interface StoreySeeds {
  exterior: boolean;
  rooms: string[];
}

/**
 * The rooms of storey `level` a person can walk into from `seeds` — injected by the
 * caller (`storeyRoomReach` in `analyze.ts`, the probe access graph), because this module
 * cannot import `analyze.ts` (see {@link roomOfVertical}). Must be monotone in `seeds`
 * (more seeds never reach fewer rooms), which any graph search is; the fixpoint relies on it.
 */
export type StoreyRoomReach = (level: number, seeds: StoreySeeds) => ReadonlySet<string>;

/**
 * Which storeys are reachable, and where you arrive on them — see {@link VerticalReach}.
 *
 * Without `roomReach` a shaft joins its storeys as soon as ANY of them is reachable,
 * wherever on that storey it stands (the original storey-level fixpoint, unchanged). With
 * it, the fixpoint runs over `(storey, room)`: a shaft is live only when one of its stops is
 * ACTIVE — its storey is reachable and the room it is boarded in is walkable from that storey's
 * seeds (the exterior if grounded, plus the rooms live shafts land in; a grounded storey
 * relays too, so a hillside ground floor can carry a shaft on upward). A stair in a
 * door-less store therefore joins nothing. A stop boarded in no room
 * (`room === null`) keeps the storey-level answer: active once its storey is reachable.
 * Where a stair's ends part ({@link VerticalStop.steps_off}: a block's first and last flights, or the
 * foot and head of a straight flight on a middle storey) each flight is ridden on its
 * own, from the room it leaves to the room it reaches, so a person who steps off in one room
 * must still walk to the other to climb on.
 *
 * `arrivalRooms` keeps its historical meaning in both modes: rooms on UNGROUNDED storeys
 * only, so a grounded storey's lint sources never change.
 */
export function verticalReach(
  levels: readonly VerticalLevelInput[],
  grounded: (level: number) => boolean,
  roomReach?: StoreyRoomReach,
): VerticalReach {
  const { reachable, arrivalRooms, landed } = reachOver(levels, verticalConnections(levels), grounded, roomReach);
  return { reachable, arrivalRooms, ...(landed ? { landed } : {}) };
}

/** Note that shaft `id` carried someone to a stop on `level`. */
function noteLanded(landed: Map<number, Set<string>>, level: number, id: string): void {
  const ids = landed.get(level);
  if (ids) ids.add(id);
  else landed.set(level, new Set([id]));
}

/** {@link VerticalReach}, plus whether a stop is ACTIVE at the fixpoint for the stop on side
 *  `toward` — the predicate {@link arrivalRuns} asks of a neighbouring stop on a building with one
 *  storey taken out. */
interface ReachState extends VerticalReach {
  active(stop: VerticalStop, toward: "below" | "above"): boolean;
}

/**
 * The fixpoint behind {@link verticalReach}, over a GIVEN set of connections (the shafts
 * `verticalConnections` finds, or {@link arrivalRuns}' shafts cut at a removed storey).
 * Without `roomReach` it is the original storey-level loop and a stop is active once its
 * storey is reachable; with it, the room-aware `(storey, room)` fixpoint.
 */
function reachOver(
  levels: readonly VerticalLevelInput[],
  connections: readonly VerticalConnection[],
  grounded: (level: number) => boolean,
  roomReach?: StoreyRoomReach,
): ReachState {
  if (roomReach) return roomAwareReach(levels, connections, grounded, roomReach);
  const reachable = new Set<number>();
  for (const l of levels) if (grounded(l.level)) reachable.add(l.level);
  const arrivalRooms = new Map<number, string[]>();
  const landed = new Map<number, Set<string>>();

  for (let pass = 0; pass < levels.length + 1; pass++) {
    let grew = false;
    for (const c of connections) {
      const travel = escalatorTravels(levels, c);
      if (travel) {
        // An escalator that carries one way (M.4): each pair of stops, only in its direction.
        for (const [i, stop] of c.stops.entries()) {
          const next = c.stops[i + 1];
          if (!next) break;
          for (const [from, to, way] of [
            [stop, next, "down"],
            [next, stop, "up"],
          ] as const) {
            if (travel[i] === way || !reachable.has(from.level)) continue;
            noteLanded(landed, to.level, c.id);
            if (!reachable.has(to.level)) {
              reachable.add(to.level);
              grew = true;
            }
            if (grounded(to.level)) continue;
            for (const room of landsIn(to)) {
              const list = arrivalRooms.get(to.level) ?? [];
              if (!list.includes(room)) {
                list.push(room);
                arrivalRooms.set(to.level, list);
              }
            }
          }
        }
        continue;
      }
      const anyReachable = c.levels.some((n) => reachable.has(n));
      if (!anyReachable) continue;
      for (const stop of c.stops) {
        noteLanded(landed, stop.level, c.id);
        if (!reachable.has(stop.level)) {
          reachable.add(stop.level);
          grew = true;
        }
        if (grounded(stop.level)) continue;
        for (const room of landsIn(stop)) {
          const list = arrivalRooms.get(stop.level) ?? [];
          if (!list.includes(room)) {
            list.push(room);
            arrivalRooms.set(stop.level, list);
          }
        }
      }
    }
    if (!grew) break;
  }
  return { reachable, arrivalRooms, landed, active: (stop) => reachable.has(stop.level) };
}

/**
 * The `(storey, room)` Kleene fixpoint behind {@link verticalReach} when a `roomReach` is
 * given. Same pass structure as the storey-level loop (connections in first-seen order,
 * stops ascending), so when every stop is active the two produce the same `reachable` and
 * the same `arrivalRooms`, element for element. Every set only grows — reachable storeys,
 * per-storey seed rooms, and (by `roomReach`'s monotonicity) the rooms walkable from them —
 * so the loop terminates at the least fixpoint.
 */
function roomAwareReach(
  levels: readonly VerticalLevelInput[],
  connections: readonly VerticalConnection[],
  isGrounded: (level: number) => boolean,
  roomReach: StoreyRoomReach,
): ReachState {
  // `grounded` is pure but not cheap (the callers build an access graph per call), and the
  // loop below asks it once per stop per pass — ask each storey once.
  const groundedMemo = new Map<number, boolean>();
  const grounded = (level: number): boolean => {
    let g = groundedMemo.get(level);
    if (g === undefined) {
      g = isGrounded(level);
      groundedMemo.set(level, g);
    }
    return g;
  };
  const reachable = new Set<number>();
  for (const l of levels) if (grounded(l.level)) reachable.add(l.level);
  const arrivalRooms = new Map<number, string[]>();
  const landed = new Map<number, Set<string>>();
  // Rooms live shafts land in, on EVERY storey (grounded ones relay too).
  const seedRooms = new Map<number, string[]>();
  // `roomReach` answers, invalidated whenever a storey's seeds grow.
  const live = new Map<number, ReadonlySet<string>>();
  const liveOn = (level: number): ReadonlySet<string> => {
    let s = live.get(level);
    if (!s) {
      s = roomReach(level, { exterior: grounded(level), rooms: [...(seedRooms.get(level) ?? [])] });
      live.set(level, s);
    }
    return s;
  };
  // A person gets on a shaft in the room the flight toward that side leaves from: `stop.room`,
  // whichever way it goes, unless a stair's two ends part on this storey (`steps_off`).
  const active = (stop: VerticalStop, toward: "below" | "above"): boolean => {
    if (!reachable.has(stop.level)) return false;
    const room = roomToward(stop, toward);
    return room === null || liveOn(stop.level).has(room);
  };
  /** A person arrives on `stop` by shaft `id`, in `room` if it stands in one; whether that grew anything. */
  const land = (id: string, stop: VerticalStop, room: string | null): boolean => {
    noteLanded(landed, stop.level, id);
    let grew = false;
    if (!reachable.has(stop.level)) {
      reachable.add(stop.level);
      grew = true;
    }
    if (room === null) return grew;
    const seeds = seedRooms.get(stop.level) ?? [];
    if (!seeds.includes(room)) {
      seeds.push(room);
      seedRooms.set(stop.level, seeds);
      live.delete(stop.level);
      grew = true;
    }
    if (grounded(stop.level)) return grew;
    const list = arrivalRooms.get(stop.level) ?? [];
    if (!list.includes(room)) {
      list.push(room);
      arrivalRooms.set(stop.level, list);
    }
    return grew;
  };

  for (;;) {
    let grew = false;
    for (const c of connections) {
      if (c.stops.some((s) => s.steps_off)) {
        // Two ends in two rooms: each flight goes from the room it leaves to the room it reaches.
        for (const [i, stop] of c.stops.entries()) {
          const next = c.stops[i + 1];
          if (!next) break;
          if (active(stop, "above") && land(c.id, next, roomToward(next, "below"))) grew = true;
          if (active(next, "below") && land(c.id, stop, roomToward(stop, "above"))) grew = true;
        }
        continue;
      }
      const travel = escalatorTravels(levels, c);
      if (travel) {
        // An escalator that carries one way (M.4): each pair of stops, only in its direction.
        for (const [i, stop] of c.stops.entries()) {
          const next = c.stops[i + 1];
          if (!next) break;
          if (travel[i] !== "down" && active(stop, "above") && land(c.id, next, next.room)) grew = true;
          if (travel[i] !== "up" && active(next, "below") && land(c.id, stop, stop.room)) grew = true;
        }
        continue;
      }
      if (!c.stops.some((s) => active(s, "above"))) continue;
      for (const stop of c.stops) if (land(c.id, stop, stop.room)) grew = true;
    }
    if (!grew) break;
  }
  return { reachable, arrivalRooms, landed, active };
}

/**
 * Per pair of adjacent stops of escalator shaft `c`, which way it carries ({@link escalatorTravel}),
 * or `null` when every pair carries both ways (the stair-style drawing), so the shaft is read as
 * every other one is, byte for byte.
 */
function escalatorTravels(
  levels: readonly VerticalLevelInput[],
  c: VerticalConnection,
): Array<"up" | "down" | "both"> | null {
  const runOn = (level: number): RVertical | undefined =>
    levels.find((l) => l.level === level)?.ir.elements.find((e): e is RVertical => isVertical(e) && e.id === c.id);
  const out = c.stops.slice(0, -1).map((s, i) => {
    const lower = runOn(s.level);
    return lower ? escalatorTravel(lower, lower, runOn(c.stops[i + 1]!.level)) : "both";
  });
  return out.every((t) => t === "both") ? null : out;
}

/**
 * One run a person arrives by on a storey, and the edge(s) of its footprint they step off
 * across — where the circulation model starts that storey's walks.
 */
export interface ArrivingRun {
  /** The run as drawn on THIS storey. */
  run: RVertical;
  /** The footprint edge(s) a person arriving by it steps off across — see {@link arrivalRuns}. */
  edges: RectEdge[];
  /** The flight those edges are edges of: {@link run} itself, unless a block stair stands on either
   *  stop, when it is one straight flight, which need not be the one boarded here. */
  flight: RVertical;
  /** The room stepped off into: for a stair the room at that edge, not through a solid wall
   *  ({@link roomAtEdge}); else the room the run stands in ({@link roomOfVertical}); `null` for none. */
  room: string | null;
  /** The sides a person arrives from: a neighbouring stop they can be at without having crossed this
   *  storey. A stair they only come BACK down (or up) by, from a floor reached through this one,
   *  has that side false. */
  from: { below: boolean; above: boolean };
}

/**
 * Per UNGROUNDED, reachable storey, the runs (that storey's own elements, source order) a
 * person ARRIVES by, each with the edge they step off across: what `computeCirculation`
 * walks a storey with no front door from. `describe`, `lint` and `repair` all build theirs
 * here, so they read one answer. Pure and order-independent: a property of the building's
 * connectivity, never of declaration order or of the fixpoint's iteration.
 *
 * **Arrival sides.** For a run r standing in a room on storey L, a neighbouring stop of r's
 * shaft (the stop on the storey below L, or above it) is an arrival side when it is ACTIVE
 * in the building with L REMOVED — the same room-aware `(storey, room)` reachability
 * {@link verticalReach} computes, with every shaft cut at L so no shaft relays through it.
 * So the side is where a person can come FROM without having been on L first. A run with
 * no arrival side is not an arrival on L — nobody arrives by it: a flight leaving L for a
 * floor reachable only through L (`s1` up to L, `s2` on up from L) is boarded on L, not
 * stepped off. `arrivalRooms` is untouched by this; it keeps its own definition.
 *
 * **The arrival edge is the HEAD of the flight from that side.** Arriving from the stop
 * below, a person climbed the flight boarded at that stop's tail ({@link tailEdge}) and
 * steps off at the opposite end: `oppositeSide(tailEdge(run on the storey below))`, read on
 * L's footprint; from above, likewise. It is never L's OWN tail, where a flight continuing
 * onward is boarded (`townhouse`'s middle storey). An escalator is stepped off at that one
 * end only; a lift car on the side with floor in front, {@link liftSidesAmong}.
 *
 * Where the end cannot be told — arrival sides both below AND above (a storey reachable
 * independently from either), or the neighbouring stop not drawn as the same kind of run, or
 * drawn with its flight along the other axis ({@link runAxis}: a portrait stair below, a
 * landscape one above) — the edges fall back to the run's own {@link entryEdges} on L.
 *
 * **A block stair on either stop** is read on the flight that arrives ({@link steppedOffFrom}):
 * from below the head of the lower stop's last flight, from above the foot of the upper stop's
 * first, each on that flight's own footprint, which no axis needs to match, because the two ends
 * of a turning stair run different ways. A run climbing on from L is boarded at its first flight
 * and stepped off at the last.
 */
export function arrivalRuns(
  levels: readonly VerticalLevelInput[],
  isGrounded: (level: number) => boolean,
  roomReach?: StoreyRoomReach,
): Map<number, ArrivingRun[]> {
  const groundedMemo = new Map<number, boolean>();
  const grounded = (level: number): boolean => {
    let g = groundedMemo.get(level);
    if (g === undefined) {
      g = isGrounded(level);
      groundedMemo.set(level, g);
    }
    return g;
  };
  const connections = verticalConnections(levels);
  const byId = new Map(connections.map((c) => [c.id, c]));
  const full = reachOver(levels, connections, grounded, roomReach);
  const runOn = (level: number, id: string): RVertical | undefined =>
    levels.find((l) => l.level === level)?.ir.elements.find((e): e is RVertical => isVertical(e) && e.id === id);
  const out = new Map<number, ArrivingRun[]>();
  for (const l of levels) {
    if (grounded(l.level) || !full.reachable.has(l.level)) continue;
    let without: ReachState | undefined;
    let lifts: ReadonlyMap<string, RectEdge[]> | undefined;
    let rooms: RRoom[] | undefined;
    let around: WallBarriers | undefined;
    const runs: ArrivingRun[] = [];
    const seen = new Set<string>();
    for (const run of verticalsOf(l.ir)) {
      if (seen.has(run.id)) continue; // one stop per storey, as `verticalConnections` reads it
      seen.add(run.id);
      const c = byId.get(run.id);
      const at = c ? c.levels.indexOf(l.level) : -1;
      if (!c || at < 0 || (c.stops[at]!.room === null && c.stops[at]!.steps_off === undefined)) continue;
      without ??= reachOver(
        levels.filter((x) => x.level !== l.level),
        cutAt(connections, l.level),
        grounded,
        roomReach,
      );
      // An escalator carries one way when both its stops say so (M.4, {@link escalatorTravel}).
      const below =
        at > 0 &&
        escalatorTravel(run, runOn(c.levels[at - 1]!, run.id), run) !== "down" &&
        without.active(c.stops[at - 1]!, "above");
      const above =
        at < c.stops.length - 1 &&
        escalatorTravel(run, run, runOn(c.levels[at + 1]!, run.id)) !== "up" &&
        without.active(c.stops[at + 1]!, "below");
      if (!below && !above) continue; // nobody arrives by it: it is boarded here
      if (run.kind === "elevator") lifts ??= liftSidesOn(l.ir);
      const sides = run.kind === "elevator" ? lifts!.get(run.id) : undefined;
      const end = sides
        ? { edges: sides, flight: run }
        : arrivalOn(
            run,
            below,
            above,
            runOn(c.levels[below ? at - 1 : at + 1]!, run.id),
            c.levels[below ? at - 2 : at + 2] !== undefined,
          );
      rooms ??= l.ir.elements.filter((e): e is RRoom => e.kind === "room");
      around ??= barriersOf(l.ir);
      runs.push({ run, ...end, room: roomSteppedInto(end, rooms, around), from: { below, above } });
    }
    if (runs.length > 0) out.set(l.level, runs);
  }
  return out;
}

/**
 * The rooms a person ARRIVES in on each storey with no door from the ground: `arrivalRooms`
 * ({@link VerticalReach.arrivalRooms}) less the rooms they only come BACK to. A stair ridden one
 * flight at a time ({@link VerticalStop.steps_off}) lands a person in the room at the end of each
 * flight, in both directions, so the fixpoint also seeds the room at the foot of the flight up with
 * the trip back down it, from a floor that is reached only through this storey. That room is no
 * arrival: nobody is in it before they have walked to it from where they did arrive, and counting it
 * as one hid the bedroom they crossed on the way (`W_ROOM_VIA_PRIVATE`). A side counts when its stop
 * can be reached without this storey, which {@link arrivalRuns} has already worked out
 * ({@link ArrivingRun.from}). A shaft with no `steps_off` carries from every stop at once and names
 * one room a stop; its rooms stay, as they always did. A storey left with none is absent.
 */
export function roomsArrivedIn(
  connections: readonly VerticalConnection[],
  arrivalRooms: ReadonlyMap<number, readonly string[]>,
  arrivals: ReadonlyMap<number, readonly ArrivingRun[]>,
): Map<number, string[]> {
  const out = new Map<number, string[]>();
  const pairwise = connections.filter((c) => c.stops.some((s) => s.steps_off));
  for (const [level, list] of arrivalRooms) {
    const from = new Map((arrivals.get(level) ?? []).map((a) => [a.run.id, a.from]));
    const arrived = new Set<string>();
    const back = new Set<string>();
    for (const c of connections) {
      const at = c.levels.indexOf(level);
      const stop = c.stops[at];
      if (!stop) continue;
      if (!pairwise.includes(c)) {
        if (stop.room !== null) arrived.add(stop.room);
        continue;
      }
      const sides = from.get(c.id);
      for (const side of ["below", "above"] as const) {
        if (side === "below" ? at === 0 : at === c.stops.length - 1) continue;
        const room = roomToward(stop, side);
        if (room !== null) (sides?.[side] ? arrived : back).add(room);
      }
    }
    const kept = back.size === 0 ? [...list] : list.filter((id) => arrived.has(id) || !back.has(id));
    if (kept.length > 0) out.set(level, kept);
  }
  return out;
}

/**
 * Which way an escalator carries people between two adjacent stops, `lower` and `upper` (the
 * same id on the storeys below and above), read off the `dir` each stop writes: "which way this
 * run travels from THIS storey" (the element's own definition). `up` when both stops write
 * `dir up` (an up escalator, UP at both ends), `down` when both write `dir down`, and `both`
 * otherwise: the stair convention (`up` below, `down` above) does not say which way the cars
 * move, so such a pair is still read as a stair is, either way, as before (M.4). `both` too for
 * a run that is no escalator, or a stop not drawn as one.
 */
export function escalatorTravel(
  run: RVertical,
  lower: RVertical | undefined,
  upper: RVertical | undefined,
): "up" | "down" | "both" {
  if (run.kind !== "escalator" || lower?.kind !== "escalator" || upper?.kind !== "escalator") return "both";
  if (lower.dir === upper.dir) return lower.dir === "down" ? "down" : "up";
  return "both";
}

/** Every shaft that stops on `level`, cut there: its stops below and its stops above become
 *  two shafts (each kept only when it still joins two storeys), so none relays through
 *  `level`. A shaft with no stop on `level` is kept whole. */
function cutAt(connections: readonly VerticalConnection[], level: number): VerticalConnection[] {
  const out: VerticalConnection[] = [];
  for (const c of connections) {
    // A shaft with no stop on `level` (a lift serving 1 and 3 only) does not pass through it.
    if (!c.levels.includes(level)) {
      out.push(c);
      continue;
    }
    for (const part of [c.stops.filter((s) => s.level < level), c.stops.filter((s) => s.level > level)]) {
      if (part.length >= 2) out.push({ id: c.id, kind: c.kind, levels: part.map((s) => s.level), stops: part });
    }
  }
  return out;
}

/**
 * The end of the flights between `run` and its neighbouring stop `src` where a person steps off
 * onto `run`'s storey, when a block stair stands on either: `top` for a `src` below, whose climb
 * ends here, and otherwise the bottom of a `src` above. Read on `src`, so a stop that draws
 * something else still arrives where the flight that reaches it ends. `null` when neither is a
 * block, or `src` is no stair.
 */
function steppedOffFrom(run: RVertical, src: RVertical, top: boolean): { flight: RStair; edge: RectEdge } | null {
  if (run.kind !== "stair" || src.kind !== "stair" || !(isBlockStair(run) || isBlockStair(src))) return null;
  return flightEnd(src, top);
}

/** {@link arrivalRuns}' edge rule for one arriving run; `src` is the run on the arriving side. */
function arrivalOn(
  run: RVertical,
  below: boolean,
  above: boolean,
  src: RVertical | undefined,
  beyond: boolean,
): Pick<ArrivingRun, "edges" | "flight"> {
  const own = { edges: entryEdges(run), flight: boardedFlight(run) };
  if (below === above) return own;
  if (!src || src.kind !== run.kind) return own;
  const end = steppedOffFrom(run, src, below);
  if (end) return { edges: [end.edge], flight: end.flight };
  // The head is read on THIS storey's footprint, so the two stops must draw the flight along
  // the same axis; otherwise the opposite of the other stop's tail is a long side of this
  // footprint (a flight's length read as a doorway).
  if (runAxis(src) !== runAxis(run)) return own;
  // A stair draws ONE flight a storey, the one its `dir` points along. Where `src` has a stop on its
  // far side and points that way too (from above, a stop that climbs on again; from below, a middle
  // stop drawn `dir down`), its arrow is the flight beyond it and says nothing of the flight between
  // the two. That flight is this storey's own drawing, where it points at `src`, and a person
  // steps off where this storey boards it: at its foot coming down, at its head coming up.
  // From above the same holds with no stop beyond `src` (a top stop drawn `dir up`). From below it
  // does not: a ground stop drawn `dir down` is boarded at its tail and left at the other end, as
  // it always was (`test/shaft-circulation.test.ts`).
  if (run.kind === "stair" && src.kind === "stair") {
    if (above && run.dir === "up" && src.dir === "up") return own;
    if (below && beyond && run.dir === "down" && src.dir === "down") return own;
  }
  return { edges: [oppositeSide(tailEdge(src))], flight: run };
}

/** The side of `landing` that the rectangle `r` stands against, or null. */
function sideAgainst(landing: BBox, r: BBox): Side | null {
  const eps = 0.5;
  if (Math.abs(r.x + r.w - landing.x) <= eps) return "left";
  if (Math.abs(landing.x + landing.w - r.x) <= eps) return "right";
  if (Math.abs(r.y + r.h - landing.y) <= eps) return "top";
  if (Math.abs(landing.y + landing.h - r.y) <= eps) return "bottom";
  return null;
}

/** The most tapered steps one quarter turn takes: more would leave treads with no going at all. */
export const MAX_WINDERS = 8;

/** A landing's rectangle, the sides the flights `before` and `after` it stand against, and the
 *  corner those sides share where they are adjacent; null when either flight stands against none. */
function winderTurn(
  landing: RStairPiece,
  before: BBox,
  after: BBox,
): { r: BBox; a: Side; b: Side; corner: Point } | null {
  const r: BBox = { x: landing.at.x, y: landing.at.y, w: landing.size.w, h: landing.size.h };
  const a = sideAgainst(r, before);
  const b = sideAgainst(r, after);
  if (a === null || b === null) return null;
  const cx = a === "left" || b === "left" ? r.x : r.x + r.w;
  const cy = a === "top" || b === "top" ? r.y : r.y + r.h;
  return { r, a, b, corner: { x: cx, y: cy } };
}

/**
 * The inner corner of a winder landing between the flights `before` and `after` it: the corner its
 * entry and exit sides share, which its tread lines fan from ({@link winderTreads}) and its walking
 * line turns round. Read off the landing's own rectangle, and the same point whichever flight is
 * named first. Null when a flight stands against no side of it.
 */
export function winderCorner(landing: RStairPiece, before: BBox, after: BBox): Point | null {
  return winderTurn(landing, before, after)?.corner ?? null;
}

/**
 * The tread lines of a winder landing (`landing … winders <n>`), between the flight `before` it in
 * climbing order and the flight `after`: `n - 1` lines fanning from the inner corner, the corner the
 * entry and exit sides share, at equal angles over the quarter turn, each to the far edge of the
 * landing. Equal angles give equal goings on any walking line that turns round that corner. `[]`
 * for a level landing. Geometry only: no tread is checked against any going here.
 *
 * Public from the package root (ADR 0031, amendment 2026-11-14; card RM1.2g): the 3D preview cuts
 * a winder landing's tapered treads on these lines, the ones the plan's glyph draws, per stair and
 * without drawing the storey. `(landing: RStairPiece, before: BBox, after: BBox) => [Point,
 * Point][]`, pure and bounded: `[]` unless `winders` is a whole number from 2 to
 * {@link MAX_WINDERS} (the resolver admits no other), so at most `MAX_WINDERS - 1` lines whatever a
 * caller passes; a change to the lines is a change to every winder stair's drawing.
 */
export function winderTreads(landing: RStairPiece, before: BBox, after: BBox): Array<[Point, Point]> {
  const n = landing.winders;
  if (n === undefined || !Number.isInteger(n) || n < 2 || n > MAX_WINDERS) return [];
  const turn = winderTurn(landing, before, after);
  if (turn === null) return [];
  const { r, a, b } = turn;
  const { x: cx, y: cy } = turn.corner;
  // Unit vectors from the corner along the entry side and along the exit side.
  const along = (s: Side): Point =>
    s === "left" || s === "right" ? { x: 0, y: cy === r.y ? 1 : -1 } : { x: cx === r.x ? 1 : -1, y: 0 };
  const e = along(a);
  const x = along(b);
  const se = e.x !== 0 ? r.w : r.h;
  const sx = x.x !== 0 ? r.w : r.h;
  const out: Array<[Point, Point]> = [];
  for (let k = 1; k < n; k++) {
    const t = ((Math.PI / 2) * k) / n;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const len = Math.min(c > 1e-12 ? se / c : Number.POSITIVE_INFINITY, s > 1e-12 ? sx / s : Number.POSITIVE_INFINITY);
    out.push([
      { x: cx, y: cy },
      { x: cx + len * (c * e.x + s * x.x), y: cy + len * (c * e.y + s * x.y) },
    ]);
  }
  return out;
}

/** Do two doors stand on one level: both on the storey's floor, or both on one landing of one stair
 *  (`door … on <stair>.landing`)? Leaves on different levels are not compared, nor is what stands on
 *  the floor with a door that has an `on`. */
export const sameStanding = (a: Pick<RDoor, "on">, b: Pick<RDoor, "on">): boolean =>
  a.on?.stair === b.on?.stair && a.on?.landing === b.on?.landing;
