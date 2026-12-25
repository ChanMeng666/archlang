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

import type { EdgeWall } from "./wall-band.js";
import type { ElementKind, Point } from "./ast.js";
import type { RElevator, REscalator, ResolvedElement, ResolvedPlan, RStair, RStairFlight, RStairPiece } from "./ir.js";
import type { BBox } from "./geometry/rect.js";
import type { RectEdge } from "./fixture-orientation.js";
import { oppositeSide, SIDE_NORMAL, type Side } from "./algebra/d4.js";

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

/** The footprint rectangle of a vertical run or of one piece of a block stair: on a block stair, the bounding box of its pieces,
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
export function endRun(v: RBlockStair): RStair | null {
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
  return v.flights.flatMap((f, i) =>
    i < v.landings.length ? [verticalRect(f), verticalRect(v.landings[i]!)] : [verticalRect(f)],
  );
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

/** Which way a stair turns between two flights, as a person climbing it turns. */
export type StairTurn = "left" | "right" | "half" | "none";

/**
 * How far beyond a flight's edge the room a person steps off into is read (mm): the depth the nav
 * grid probes an arrival edge for a landing at (`LANDING_PROBE_MM`, `src/analyze/nav-grid.ts`), so
 * the room named is the room that probe must find floor in.
 */
export const EDGE_ROOM_PROBE_MM = 1;

/** The end of a flight a wall may not stand across for a person to step over its edge (mm): one tread at
 *  the going a flight is drawn with (`TREAD_GOING_MM`, `src/elements/vertical-glyphs.ts`). */
export const END_STEP_MM = 280;

/**
 * Where the room at `edge` of flight `f` is looked for: `beyond`, the point just past the middle of
 * the edge ({@link EDGE_ROOM_PROBE_MM}), where a person stands before stepping on or after stepping
 * off; `inside`, the same distance in from the edge, on the flight's own side of whatever stands
 * there; and `centre`, the flight's. `step` is the far end of the last step at that edge
 * ({@link END_STEP_MM}, at most half the flight), for asking what stands across it. Carried by a turn or a
 * mirror onto the points of the image.
 */
export function edgeRoomProbes(
  f: Pick<RVertical, "at" | "size">,
  edge: RectEdge,
): { beyond: Point; inside: Point; step: Point; centre: Point } {
  const { x, y, w, h } = verticalRect(f);
  const mid: Point =
    edge === "top" || edge === "bottom"
      ? { x: x + w / 2, y: edge === "top" ? y : y + h }
      : { x: edge === "left" ? x : x + w, y: y + h / 2 };
  const n = SIDE_NORMAL[edge];
  const deep = Math.min(END_STEP_MM, (edge === "top" || edge === "bottom" ? h : w) / 2);
  return {
    step: { x: mid.x - n.x * deep, y: mid.y - n.y * deep },
    beyond: { x: mid.x + n.x * EDGE_ROOM_PROBE_MM, y: mid.y + n.y * EDGE_ROOM_PROBE_MM },
    inside: { x: mid.x - n.x * EDGE_ROOM_PROBE_MM, y: mid.y - n.y * EDGE_ROOM_PROBE_MM },
    centre: { x: x + w / 2, y: y + h / 2 },
  };
}

/** Those points in the order the room is looked for at, given the solid wall that stops the edge, if any
 *  (`wallAtEdge`, `src/wall-band.ts`): never past the wall, nor under it, but first on the flight's own side
 *  of it, hard by its face, and only then at the centre, which can lie over another room. A wall whose near
 *  face is past the centre leaves the centre alone. */
export function edgeRoomPoints(
  { beyond, inside, centre }: ReturnType<typeof edgeRoomProbes>,
  wall: EdgeWall | null | undefined,
): Point[] {
  if (wall === null || wall === undefined) return [beyond, inside, centre];
  // `beyond` and `inside` are one probe either side of the edge, on the line to the centre.
  const edge = { x: (beyond.x + inside.x) / 2, y: (beyond.y + inside.y) / 2 };
  const n = { x: (inside.x - beyond.x) / 2, y: (inside.y - beyond.y) / 2 };
  const own = { x: edge.x + n.x * wall, y: edge.y + n.y * wall };
  const half = Math.abs(centre.x - edge.x) + Math.abs(centre.y - edge.y);
  return wall * EDGE_ROOM_PROBE_MM < half ? [own, centre] : [centre];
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
