/**
 * What a stair, lift or escalator joins: the rooms at its ends, the storeys it links, and what is
 * reached through it. `describe()` and lint read it and no drawing does, so it stays out of
 * `vertical.ts`, which every compile loads whole (`test/compile-path-off.test.ts`).
 * The step meter counts levels, stops and seed reads when retrying an arrival with one room excluded.
 */
import { type BBox, pointInRect } from "./geometry/rect.js";
import type { RectEdge } from "./fixture-orientation.js";
import { type LiftSurroundings, liftSides } from "./lift-sides.js";
import type { ResolvedPlan, ResolvedElement, RRoom, RStair, REscalator } from "./ir.js";
import type { Point, VerticalDir } from "./ast.js";
import { pointInPolygon } from "./geometry/polygon.js";
import { type WallBarriers, barriersOf, wallAtEdge } from "./wall-band.js";
import { oppositeSide } from "./algebra/d4.js";
import {
  type RVertical,
  isBlockStair,
  verticalRect,
  piecesOf,
  tailEdge,
  verticalsOf,
  edgeRoomPoints,
  edgeRoomProbes,
  boardedFlight,
  type VerticalKind,
  isVertical,
  flightEnd,
  runAxis,
} from "./vertical.js";
import { chargeSteps, withStepMeter } from "./expr.js";
import { entryEdges } from "./vertical-entry.js";

/**
 * One obstacle the nav grid must respect: the footprint, plus the edges outside which
 * the body-radius halo is **not** applied (so the approach in front of the entry stays
 * walkable). Cells inside the rectangle are always blocked.
 */
export interface VerticalObstacle {
  rect: BBox;
  /** The footprint ring for a furniture obstacle. */
  poly?: readonly Point[];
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

/** The id of the room whose FLOOR holds the point, or null: its ring for a `polygon`/`circle`
 *  room, its rectangle otherwise, closed bounds. `pointInRoomBox(p, roomBox(r))` from `analyze.ts`,
 *  spelled with its two leaf predicates ({@link roomOfVertical} says why). Where two hold it, as on the line they
 *  share, it is the one whose id sorts first, wherever they are written, as for a void (`roomHoldingMost`). */
function roomAtPoint(p: Point, rooms: readonly RRoom[]): string | null {
  let first: string | null = null;
  for (const r of rooms) {
    if (first !== null && r.id >= first) continue;
    const inside = r.poly
      ? pointInPolygon(p.x, p.y, r.poly)
      : pointInRect(p.x, p.y, { x: r.at.x, y: r.at.y, w: r.size.w, h: r.size.h });
    if (inside) first = r.id;
  }
  return first;
}

/**
 * The room a person stands in at `edge` of stair flight `f`, about to step on or having stepped off,
 * or null. It is the room beyond the edge ({@link edgeRoomProbes}), never the flight's centre while
 * there is one: a flight may run under or over another room for most of its length (a bedroom built
 * over the low end of a stair, a cupboard under one), and a person is in neither while they stand at
 * its end (RM9.567).
 *
 * Not through a wall. Where a wall with no door or opening cut there stands at the edge
 * ({@link wallAtEdge}), nobody stands on the far side: the room is the one on the flight's own
 * side of the edge, as it is where there is no room beyond at all, and then the one over the centre.
 * Where the wall stands across the last step, the edge has run into it or out through it, onto less than a
 * tread of the next room's floor: the room is the one hard by the wall's near face ({@link edgeRoomPoints}).
 */
export function roomAtEdge(
  f: Pick<RVertical, "at" | "size">,
  edge: RectEdge,
  rooms: readonly RRoom[],
  around: WallBarriers,
): string | null {
  const probes = edgeRoomProbes(f, edge);
  return edgeRoomPoints(probes, wallAtEdge(probes, around)).reduce<string | null>(
    (room, p) => room ?? roomAtPoint(p, rooms),
    null,
  );
}

/**
 * The room a run is boarded in on this storey, or null. A stair is read at the edge it is stepped
 * onto ({@link tailEdge} of the flight boarded here, {@link boardedFlight}; {@link roomAtEdge}): the
 * foot of a `dir up` flight, the head of a `dir down` one, which on a top storey is where a person
 * arrives. A lift is read at its footprint's centre, whatever `around` holds, and so is an escalator: which of its
 * ends is boarded is said by both its stops, not by one storey ({@link verticalConnections} reads those). The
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
 * The room an arriving run is stepped off into: for a stair or an escalator, the room at the one of the `edges`
 * of `flight` ({@link ArrivingRun}) it is stepped off across; for a lift, and an escalator either end of which may be
 * meant, {@link roomOfVertical}. What the walk
 * of a storey reached by a shaft starts in ({@link ArrivingRun.room}), and the room
 * {@link VerticalStop.steps_off} names.
 */
function roomSteppedInto(
  { flight, edges }: Pick<ArrivingRun, "flight" | "edges">,
  rooms: readonly RRoom[],
  around: WallBarriers,
): string | null {
  const edge = edges[0];
  return edge !== undefined && (flight.kind === "stair" || (flight.kind === "escalator" && edges.length === 1))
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
  /** The room the run is boarded in on that storey: for a stair or an escalator the room beyond the edge
   *  stepped onto, not through a solid wall ({@link roomAtEdge}); for a lift the room over its centre. On a stop
   *  nobody boards an escalator at (the top of one that only climbs), the room it is stepped off in. `null` when
   *  that is none. */
  room: string | null;
  /**
   * Where a person steps off here, from the stop below and from the stop above, each as a room or
   * `null`, a side with no stop, or that an escalator only carries people away to, being absent. Present only on a stair or an escalator, and only where that is
   * not {@link room}: the two ends can stand in two rooms (a block's first and last flights, or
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

/** The rooms a person can step off a shaft in on stop `s`, from either side: one, unless a stair's or an escalator's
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
      if (run.kind === "elevator") continue;
      const boarded = boardedFlight(run);
      const tail = tailEdge(boarded);
      if (run.kind === "escalator") stop.room = roomAtEdge(run, tail, rooms, around);
      // The end stepped off from that side is the end `arrivalRuns` walks the storey from. Where it
      // is the end boarded here (every two-storey stair drawn alike on both), the room is `stop.room`,
      // and the rooms are not read again.
      const side = (top: boolean, n: RVertical | undefined): string | null | undefined => {
        if (n === undefined) return undefined;
        // Nobody steps off an escalator that only carries people away on that side (M.4): they board it, in `room`.
        if (carries(run, n, top) === (top ? "down" : "up")) return undefined;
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
      const only = arrivesOnly(run, runs[i - 1]?.run, runs[i + 1]?.run);
      if (only !== null) {
        stop.room = (only === "below" ? below : above) ?? null;
        continue;
      }
      if ((below === undefined || below === stop.room) && (above === undefined || above === stop.room)) continue;
      stop.steps_off = { ...(below !== undefined ? { below } : {}), ...(above !== undefined ? { above } : {}) };
    }
  }
  return connections;
}

/** {@link escalatorTravel} between `run` and its neighbouring stop `n`, which is the lower of the two when `below`. */
const carries = (run: RVertical, n: RVertical, below: boolean): "up" | "down" | "both" =>
  below ? escalatorTravel(run, n, run) : escalatorTravel(run, run, n);

/** The side an escalator's stop is only ever stepped off from, nobody boarding it there: the last stop of one that
 *  carries one way. `null` for any other stop, and for a stair. */
function arrivesOnly(
  run: RVertical,
  below: RVertical | undefined,
  above: RVertical | undefined,
): "below" | "above" | null {
  if (run.kind !== "escalator") return null;
  if (below && !above) return carries(run, below, true) === "up" ? "below" : null;
  if (above && !below) return carries(run, above, false) === "down" ? "above" : null;
  return null;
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
  /**
   * With a room reach, per GROUNDED level: the rooms live shafts land in that its own doors do not
   * reach, which {@link arrivalRooms} leaves out (a cellar store reached by the stair down from the
   * hall alone, beside a garage with its own door). A shaft lands on the storey it leaves from too, so
   * a stair hall reached through a bedroom is no way in here. No entry for none. Source order of first
   * arrival.
   */
  landedRooms?: Map<number, string[]>;
}

/**
 * What one storey's rooms can be walked to from, for {@link verticalReach}'s room-aware
 * fixpoint: the exterior (when the storey is grounded) and the rooms that live shafts land
 * in on it. Room ids, source order of first arrival.
 */
export interface StoreySeeds {
  exterior: boolean;
  rooms: string[];
  /** A transfer cannot use the destination's door-connected rooms to reach its boarding stop. */
  avoid?: ReadonlySet<string> | null;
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
  const { reachable, arrivalRooms, landed, landedRooms } = reachOver(
    levels,
    verticalConnections(levels),
    grounded,
    roomReach,
  );
  return { reachable, arrivalRooms, ...(landed ? { landed } : {}), ...(landedRooms ? { landedRooms } : {}) };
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
  travelByShaft = new Map<VerticalConnection, ReturnType<typeof escalatorTravels>>(),
  cut?: { level: number; rooms: ReadonlySet<string> },
): ReachState {
  if (cut) chargeSteps(levels.length);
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
      const rooms = seedRooms.get(level) ?? [];
      if (cut) chargeSteps(rooms.length);
      s = roomReach(level, {
        exterior: grounded(level),
        rooms: [...rooms],
        ...(cut ? { avoid: cut.level === level ? cut.rooms : null } : {}),
      });
      live.set(level, s);
    }
    return s;
  };
  // A person gets on a shaft in the room the flight toward that side leaves from: `stop.room`,
  // whichever way it goes, unless a stair's two ends part on this storey (`steps_off`).
  const active = (stop: VerticalStop, toward: "below" | "above"): boolean => {
    if (!reachable.has(stop.level)) return false;
    const room = roomToward(stop, toward);
    if (cut?.level === stop.level && room !== null && cut.rooms.has(room)) return false;
    return room === null || liveOn(stop.level).has(room);
  };
  /** A person arrives on `stop` by shaft `id`, in `room` if it stands in one; whether that grew anything. */
  const land = (id: string, stop: VerticalStop, room: string | null): boolean => {
    if (cut?.level === stop.level && room !== null && cut.rooms.has(room)) return false;
    noteLanded(landed, stop.level, id);
    let grew = false;
    if (!reachable.has(stop.level)) {
      reachable.add(stop.level);
      grew = true;
    }
    if (room === null) return grew;
    const seeds = seedRooms.get(stop.level) ?? [];
    if (cut) chargeSteps(seeds.length);
    if (!seeds.includes(room)) {
      seeds.push(room);
      seedRooms.set(stop.level, seeds);
      live.delete(stop.level);
      grew = true;
    }
    if (cut || grounded(stop.level)) return grew;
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
      if (cut) chargeSteps(c.stops.length);
      if (!travelByShaft.has(c)) travelByShaft.set(c, escalatorTravels(levels, c));
      const travel = travelByShaft.get(c);
      // Ride even a through car one stop at a time when testing a transfer.
      if (cut || travel || c.stops.some((s) => s.steps_off)) {
        // Two ends in two rooms: each flight goes from the room it leaves to the room it reaches. And an escalator
        // that carries one way (M.4): each pair of stops, only in its direction.
        for (const [i, stop] of c.stops.entries()) {
          const next = c.stops[i + 1];
          if (!next) break;
          const way = travel?.[i];
          if (way !== "down" && active(stop, "above") && land(c.id, next, roomToward(next, "below"))) grew = true;
          if (way !== "up" && active(next, "below") && land(c.id, stop, roomToward(stop, "above"))) grew = true;
        }
        continue;
      }
      if (!c.stops.some((s) => active(s, "above"))) continue;
      for (const stop of c.stops) if (land(c.id, stop, stop.room)) grew = true;
    }
    if (!grew) break;
  }
  const landedRooms = new Map<number, string[]>();
  if (cut) return { reachable, arrivalRooms, landed, landedRooms, active };
  for (const [level, rooms] of seedRooms) {
    if (!grounded(level)) continue;
    const own = roomReach(level, { exterior: true, rooms: [] });
    const beyond = rooms.filter((r) => !own.has(r));
    if (beyond.length > 0) landedRooms.set(level, beyond);
  }
  return { reachable, arrivalRooms, landed, landedRooms, active };
}

/**
 * Per pair of adjacent stops of escalator shaft `c`, which way it carries ({@link escalatorTravel}),
 * or `null` when every pair carries both ways (the stair-style drawing), so the shaft is read as
 * every other one is, byte for byte.
 */
export function escalatorTravels(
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
  /** The room stepped off into: for a stair or an escalator the room at that edge, not through a solid wall
   *  ({@link roomAtEdge}); else the room the run stands in ({@link roomOfVertical}); `null` for none. */
  room: string | null;
  /** A second landing in a different room at the other end of this same run. */
  otherLanding?: { edges: RectEdge[]; flight: RVertical; room: string };
  /** The sides a person arrives from without crossing the group of rooms joined to that landing.
   *  A stair they only come BACK down (or up) by, from a floor reached through that group,
   *  has that side false. */
  from: { below: boolean; above: boolean };
}

/**
 * Per UNGROUNDED, reachable storey, the runs (that storey's own elements, source order) a
 * person ARRIVES by, each with the edge they step off across: what `computeCirculation`
 * walks a storey with no front door from. `describe`, `lint` and `repair` all build theirs
 * here, so they read one answer. Completed searches depend on connectivity. The work to
 * reach a fixpoint, and thus which storeys exhaust the shared allowance, can vary with source order.
 *
 * **Arrival sides.** For a run r standing in a room on storey L, a neighbouring stop of r's
 * shaft (the stop on the storey below L, or above it) is an arrival side when it is ACTIVE
 * without passing through any room joined by doors to the landing. A path avoiding L
 * altogether proves this immediately. For each remaining group of connected rooms, retry
 * with the whole group removed. Even after an earlier transfer, riding up and back down
 * from a neighbouring room cannot bypass a narrow door or a private room.
 * A flight leaving L for a floor reachable only through that group is boarded there, not
 * stepped off. `arrivalRooms` is untouched by this; it keeps its own definition.
 *
 * **The arrival edge is the HEAD of the flight from that side.** Arriving from the stop
 * below, a person climbed the flight boarded at that stop's tail ({@link tailEdge}) and
 * steps off at the opposite end: `oppositeSide(tailEdge(run on the storey below))`, read on
 * L's footprint; from above, likewise. It is never L's OWN tail, where a flight continuing
 * onward is boarded (`townhouse`'s middle storey). An escalator is stepped off at that one
 * end only; a lift car on the side with floor in front, {@link liftSidesAmong}.
 *
 * Two arriving ends in distinct rooms each start a walk. Where the end cannot be told —
 * arrival sides both below AND above in the same room (a storey reachable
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
  /** Levels where the transfer search stopped, leaving only the direct arrivals. */
  incomplete?: Set<number>,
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
  const travel = new Map<VerticalConnection, ReturnType<typeof escalatorTravels>>();
  const full = roomReach
    ? roomAwareReach(levels, connections, grounded, roomReach, travel)
    : reachOver(levels, connections, grounded);
  const runOn = (level: number, id: string): RVertical | undefined =>
    levels.find((l) => l.level === level)?.ir.elements.find((e): e is RVertical => isVertical(e) && e.id === id);
  const out = new Map<number, ArrivingRun[]>();
  // Reserve the level list and output slots before collecting them.
  let spent = 2 * levels.length;
  // Do the smaller storeys first. One large transfer floor must not discard proofs
  // already found elsewhere. Keep the returned map in the original level order.
  const work = levels.filter((l) => !grounded(l.level) && full.reachable.has(l.level));
  for (const l of work) out.set(l.level, []);
  work.sort((a, b) => a.ir.elements.length - b.ir.elements.length || a.level - b.level);
  for (const l of work) {
    let without: ReachState | undefined;
    const seen = new Set<string>();
    const runs = out.get(l.level)!;
    const verticals = verticalsOf(l.ir);
    // One approach, two direct room ids and a final scan per stop. A split stair can add a landing.
    spent += 5 * verticals.length;
    const directRooms = new Set<string>();
    type Approach = {
      run: RVertical;
      c: VerticalConnection;
      at: number;
      lowerRun: RVertical | undefined;
      upperRun: RVertical | undefined;
      direct: ArrivingRun["from"];
      possible: ArrivingRun["from"];
    };
    const approaches: Approach[] = [];
    for (const run of verticals) {
      if (seen.has(run.id)) continue; // one stop per storey, as verticalConnections reads it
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
      const lower = c.stops[at - 1];
      const upper = c.stops[at + 1];
      const lowerRun = lower && runOn(lower.level, run.id);
      const upperRun = upper && runOn(upper.level, run.id);
      const up = lower !== undefined && escalatorTravel(run, lowerRun, run) !== "down";
      const down = upper !== undefined && escalatorTravel(run, run, upperRun) !== "up";
      const direct = {
        below: up && without.active(lower, "above"),
        above: down && without.active(upper, "below"),
      };
      const possible = {
        below: !direct.below && up && full.active(lower, "above"),
        above: !direct.above && down && full.active(upper, "below"),
      };
      if (!direct.below && !direct.above && !possible.below && !possible.above) continue;
      approaches.push({ run, c, at, lowerRun, upperRun, direct, possible });
      for (const side of ["below", "above"] as const) {
        const room = roomToward(c.stops[at]!, side);
        if (direct[side] && room !== null) directRooms.add(room);
      }
    }

    // Never replace a walk through a door by going up a shaft and back down.
    // Finish collecting both ends of every direct arrival before looking for
    // transfers, even when the connecting shaft was written first.
    const target = (a: Approach, side: "below" | "above") => {
      if (!a.possible[side]) return null;
      const room = roomToward(a.c.stops[a.at]!, side);
      return room !== null && !directRooms.has(room) ? room : null;
    };
    let transfers: Map<Approach, ArrivingRun["from"]> | undefined;
    if (roomReach && approaches.some((a) => target(a, "below") !== null || target(a, "above") !== null)) {
      const result = withStepMeter(spent, () => {
        chargeSteps(directRooms.size + 2 * approaches.length);
        // null charges the storey walk without excluding any room.
        const walked = roomReach(l.level, { exterior: false, rooms: [...directRooms], avoid: null });
        type Try = { a: Approach; side: "below" | "above" };
        const byRoom = new Map<string, Try[]>();
        for (const a of approaches) {
          for (const side of ["below", "above"] as const) {
            const room = target(a, side);
            if (room === null || walked.has(room)) continue;
            const tries = byRoom.get(room) ?? [];
            tries.push({ a, side });
            byRoom.set(room, tries);
          }
        }
        const extra = new Map<Approach, ArrivingRun["from"]>();
        // The door walk is bidirectional. Cut one connected group at a time, so a second
        // change upstairs cannot count as a first arrival in its neighbour across a door.
        for (const room of byRoom.keys()) {
          chargeSteps(1);
          const rooms = roomReach(l.level, { exterior: false, rooms: [room], avoid: null });
          chargeSteps(rooms.size);
          const state = roomAwareReach(levels, connections, grounded, roomReach, travel, { level: l.level, rooms });
          for (const id of rooms) {
            const tries = byRoom.get(id);
            if (!tries) continue;
            byRoom.delete(id);
            chargeSteps(tries.length);
            for (const { a, side } of tries) {
              const below = side === "below";
              if (state.active(a.c.stops[a.at + (below ? -1 : 1)]!, below ? "above" : "below")) {
                const from = extra.get(a) ?? { ...a.direct };
                from[side] = true;
                extra.set(a, from);
              }
            }
          }
        }
        return extra;
      });
      spent = result.used;
      // Publish only complete storeys. The order of the stops can affect the work spent.
      if ("signal" in result) incomplete?.add(l.level);
      else transfers = result.value;
    }

    let lifts: ReadonlyMap<string, RectEdge[]> | undefined;
    let rooms: RRoom[] | undefined;
    let around: WallBarriers | undefined;
    for (const a of approaches) {
      const { run, c, at, direct } = a;
      const from = transfers?.get(a) ?? direct;
      if (!from.below && !from.above) continue;
      // Keep the direct landing first and seed a walk at the other one too. Read the
      // same end flights as verticalConnections, which already located their rooms.
      const endOn = (below: boolean, above: boolean) =>
        arrivalOn(run, below, above, below ? a.lowerRun : a.upperRun, c.levels[below ? at - 2 : at + 2] !== undefined);
      const stop = c.stops[at]!;
      if (from.below && from.above && stop.steps_off) {
        const lowerRoom = roomToward(stop, "below");
        const upperRoom = roomToward(stop, "above");
        if (lowerRoom !== null && upperRoom !== null && lowerRoom !== upperRoom) {
          const lower = { ...endOn(true, false), room: lowerRoom };
          const upper = { ...endOn(false, true), room: upperRoom };
          const upperFirst = direct.above && !direct.below;
          runs.push({ run, ...(upperFirst ? upper : lower), otherLanding: upperFirst ? lower : upper, from });
          continue;
        }
      }
      const { below, above } = direct.below || direct.above ? direct : from;
      if (run.kind === "elevator") lifts ??= liftSidesOn(l.ir);
      const sides = run.kind === "elevator" ? lifts!.get(run.id) : undefined;
      const end = sides ? { edges: sides, flight: run } : endOn(below, above);
      rooms ??= l.ir.elements.filter((e): e is RRoom => e.kind === "room");
      around ??= barriersOf(l.ir);
      runs.push({ run, ...end, room: roomSteppedInto(end, rooms, around), from });
    }
    if (runs.length === 0) out.delete(l.level);
  }
  return out;
}

/**
 * The rooms a person ARRIVES in on each storey with no door from the ground: `arrivalRooms`
 * ({@link VerticalReach.arrivalRooms}) less the rooms they only come BACK to. The fixpoint lands a
 * person in a shaft's room from every live neighbouring stop, so it also seeds the room at the foot
 * of a flight up with the trip back down it, from a floor that is reached only through this storey.
 * That room is no arrival: nobody is in it before they have walked to it from where they did arrive,
 * and counting it as one hid the bedroom they crossed on the way (`W_ROOM_VIA_PRIVATE`).
 *
 * A side counts if direct, or if it is a first arrival in a room no direct arrival reaches through doors.
 * {@link arrivalRuns} has already worked that out ({@link ArrivingRun.from}; a run nobody arrives by is
 * not listed, and neither of its sides counts). The room is the room toward that side
 * ({@link roomToward}): the two ends of one stair where they part (`steps_off`), and the two stairs
 * of one stairwell written under two ids, the flight down and the flight up, alike. A room that some
 * counted side names stays. So does a room no shaft's stop names here. A storey left with none is
 * absent.
 */
export function roomsArrivedIn(
  connections: readonly VerticalConnection[],
  arrivalRooms: ReadonlyMap<number, readonly string[]>,
  arrivals: ReadonlyMap<number, readonly ArrivingRun[]>,
): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const [level, list] of arrivalRooms) {
    const from = new Map((arrivals.get(level) ?? []).map((a) => [a.run.id, a.from]));
    const arrived = new Set<string>();
    const back = new Set<string>();
    for (const c of connections) {
      const at = c.levels.indexOf(level);
      const stop = c.stops[at];
      if (!stop) continue;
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
