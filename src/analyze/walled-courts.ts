/**
 * The open air a storey's own walls close in (card RM9.613): a door onto it is no way into the building.
 *
 * The regions are the holes {@link wallFaces} reads, the ones `describe({ facts: ["egress"] })` calls a
 * courtyard (`egress-walk.ts`). A region is shut unless
 *
 * - a door or cased opening with no room on either face (a gate in a garden wall) joins it to the outside,
 *   or to a region that is not shut. A gate with water before it on either face joins nothing (RM9.777). Only the
 *   ground before the gate's middle is read, as `egress` reads it: water before one jamb alone closes nothing. Two shut regions with a gate between them are one, under one key;
 * - a stair, lift or escalator stands in it, in no room: it leads out, as on any closed ground (RM1.3e);
 * - it lies over a room's floor or a region walled in on a storey below: that is a roof or a well, which the
 *   building's walks read (`buildingGround`, `storey-walk.ts`). What lies on the body of a wall below is neither: a
 *   wall thicker than the one that stands on it shows a strip of itself (RM9.620);
 * - a room's floor runs into it with no wall between;
 * - it has a door or cased opening into a room that lies open: to the outside, or to another region a door opens
 *   into. A carport is a way in, though it is drawn as a room;
 * - its doors lead, through any rooms, to such a room, or to a stair or lift where another storey has one, and one
 *   of those rooms is not reached from this storey's own doors to the outside. People may come in where nobody drew
 *   a door, and the access graph has no edge for that. Where each room is reached by a door, nothing needs it
 *   (RM9.620).
 *
 * Each of those keeps the answer it had before: an entrance. So `access` and `egress` differ on a door onto such a
 * region, and on two more: a region drawn as a street or path (`paving`, `gravel`, `driveway`), and an undrawn
 * region on a storey that draws one elsewhere (`ground-walk.ts` reads that storey). `egress` calls all of them a
 * courtyard. Neither holds where the region's only gates open onto water: it is shut on every storey (RM9.777).
 *
 * A gap in the walls leaves no hole. Fences and water close nothing here. A storey past `wallFaces`' caps, or past
 * its building's {@link MAX_FLOOR_WORK}, has no shut region: each of its doors is read as it always was.
 * Reading its gates against the surfaces charges the step meter.
 */

import type { Point } from "../ast.js";
import { groundRoute, groundWalkable, outdoorRing, unwalkableAt } from "../elements/outdoor.js";
import { chargeSteps } from "../expr.js";
import { type Edge, type EdgeLoop, loopBBox } from "../geometry/band.js";
import type { GridBox } from "../geometry/grid-index.js";
import { crossPoints } from "../geometry/joinery.js";
import { pointInPolygon, polygonInsideTest, RING_READS_PER_STEP } from "../geometry/polygon.js";
import { roomExtent, roomRing } from "../geometry/room-ring.js";
import type { RDoor, ResolvedPlan, ROpening, ROutdoor, RRoom } from "../ir.js";
import { storeysOfIr } from "../ir/side-tables.js";
import { boardedFlight, verticalsOf } from "../vertical.js";
import { connectorConnection, EXTERIOR_NODE, onFace } from "./connectors.js";
import { doorwaySides, outwardProbe, outsideOf } from "./outward-probe.js";
import {
  boxesMeet,
  type Curve,
  curvesOfLoop,
  MAX_NET_CURVES,
  type NetAreaRoom,
  roomRegion,
  type RoomRegion,
} from "./net-area.js";
import { floorBoundary } from "./region-boundary.js";
import { DEFAULT_TOL, pointInRoomBox, roomBox, roomRing as boxRing } from "./rooms.js";
import { type WallFaces, wallFaces } from "./wall-faces.js";

/** A storey's shut courts. */
export interface WalledCourts {
  /** Is there one at all? */
  any: boolean;
  /** Is one of the storey's gates left shut because it opens onto water? */
  wetGate?: boolean;
  /** The keys of the shut courts such a gate stands at: no other gate opens them (RM9.777). */
  wetKeys?: ReadonlySet<string>;
  /** Only probes that could still be in an unread court qualify the entrance list. Where that reads every wall,
   *  `pay` is asked for the reads before any is made. */
  uncertainAt?(p: Point, pay?: (n: number) => void): boolean;
  /**
   * The key of the shut court `p` stands in. As `egress` names a courtyard: the `outdoor` surface the first
   * connector into it opens onto, when no other court is named so, else `@<that connector>`. A court no
   * connector opens into has a key that names nothing (`@`, before the `#`).
   */
  at(p: Point): string | undefined;
  /** The stretches of the line `a`–`b` in a shut court, as `StoreyGround.closedAlong` gives them; none where the
   *  line would cost more than its share of {@link MAX_ALONG_WORK}, and then `onUnread` is called. */
  along(
    a: Point,
    b: Point,
    pay?: (n: number) => void,
    onUnread?: () => void,
  ): Array<{ from: number; to: number; key: string }>;
}

const NONE: WalledCourts = { any: false, at: () => undefined, along: () => [] };

/** With no face reading, a clear ray still proves a probe is outside. For square corners
 * expand each run's box by the largest half thickness, so even a mitre cannot cross the
 * ray unseen. Keep the uncertainty on oblique or curved walls and beyond the allowance.
 * Each connector has one probe and at most its equal share of the storey allowance. */
function mayBeEnclosed(ir: ResolvedPlan, { x, y }: Point, allowance: number): boolean {
  let left = allowance / ir.elements.length;
  let h = 0;
  for (const w of ir.walls) {
    if (--left < 0 || w.arcs) return true;
    h = Math.max(h, w.thickness / 2);
  }
  let east = false;
  let west = false;
  let north = false;
  let south = false;
  for (const w of ir.walls) {
    const pts = w.points;
    const end = w.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < end; i++) {
      if (--left < 0) return true;
      const a = pts[i]!;
      const b = pts[i + 1] ?? pts[0]!;
      if (a.x !== b.x && a.y !== b.y) return true;
      const l = Math.min(a.x, b.x) - h;
      const r = Math.max(a.x, b.x) + h;
      const t = Math.min(a.y, b.y) - h;
      const u = Math.max(a.y, b.y) + h;
      if (t <= y && y <= u) {
        west ||= l <= x;
        east ||= r >= x;
      }
      if (l <= x && x <= r) {
        north ||= t <= y;
        south ||= u >= y;
      }
      if (east && west && north && south) return true;
    }
  }
  return false;
}

/** {@link mayBeEnclosed} of one storey: its walls and their edges, as far as the allowance reads, are paid for first. */
function enclosedRead(ir: ResolvedPlan, allowance: number): NonNullable<WalledCourts["uncertainAt"]> {
  let reads: number | undefined;
  return (p, pay) => {
    reads ??= Math.ceil(
      Math.min(
        allowance / ir.elements.length,
        ir.walls.reduce((n, w) => n + 1 + w.points.length, 0),
      ),
    );
    pay?.(reads);
    return mayBeEnclosed(ir, p, allowance);
  };
}

/** The most work (curves looked at, and pairs of curves, times what one look at each side of a piece reads) spent on one
 *  building's reading of which region holds which room's floor, and of what lies under it, counted before any of it is
 *  done. Its storeys spend it from the lowest up, so no answer depends on which storey was asked first. */
export const MAX_FLOOR_WORK = 50_000_000;

/**
 * The most wall edges {@link WalledCourts.along} reads over all the lines the hints ask of one building. Each line has an
 * equal share, from the counts of its storeys, so its answer never depends on which were asked before it.
 */
export const MAX_ALONG_WORK = 20_000_000;

/** The lines reserved for each edge of a room (`SITE_LINES`, `ground-walk.ts`). */
const LINES_PER_EDGE = 2;

/** The most times one door reads a room's ring: which rooms its point touches, which hold its faces and its way out. */
const READS_PER_DOOR = 8;

const uses = { floor: 0, along: 0, curves: 0 };

/** The work done since the last call, against the two caps, and the curves copied for it (for the bound's test). */
export function takeCourtWork(): { floor: number; along: number; curves: number } {
  const n = { ...uses };
  uses.floor = 0;
  uses.along = 0;
  uses.curves = 0;
  return n;
}

const roomsOf = (ir: ResolvedPlan): RRoom[] => ir.elements.filter((e): e is RRoom => e.kind === "room");
const connectorsOf = (ir: ResolvedPlan): Array<RDoor | ROpening> => [
  ...ir.elements.filter((e): e is RDoor => e.kind === "door"),
  ...ir.elements.filter((e): e is ROpening => e.kind === "opening"),
];

/** How a storey's rooms lie on the regions its walls close in. */
interface Floors {
  wf: WallFaces;
  /** Per region, the rooms (by index) with floor in it. */
  roomsIn: Array<Set<number>>;
  /** The rooms that lie open: some floor is off every region and wall, or in a region a door opens into. */
  open: Set<number>;
  /** Those of them with floor off every region and wall: out of doors. */
  outdoor: Set<number>;
  /** Per connector: the regions of its faces that are on no floor ({@link WallFaces.faceAt}; -1 the outside,
   *  undefined a wall's body), and the rooms its faces stand in. */
  links: Array<{ id: string; bare: Array<number | undefined>; rooms: number[] }>;
}

/** One measurement of a region of the plane, as {@link charged} admits it: counts alone, and how to build it. */
interface Overlap {
  /** How many curves there are, with those {@link build} leaves out. */
  all: number;
  /** How many of them it takes a look at the box of each to tell. The rest are kept. */
  looks: number;
  /** Look: how many of {@link looks} are kept. */
  kept(): number;
  /** What one `inside` reads of the rooms and the loops, at most. */
  cost: number;
  /** The wall edges one `inside` reads, at most. */
  reads: number;
  /** The curves the region's boundary lies on, less those whose box shows that they do not bound it, what a side of a
   *  piece asks, and the area under which it is no overlap (mm²): rounding, on a boundary two regions share. */
  build(): { curves: Curve[]; inside(p: Point): boolean; least: number };
}

/** What a building has left of {@link MAX_FLOOR_WORK}. */
interface Budget {
  left: number;
}

/**
 * All of `asks`, charged one by one, or `null` at the first that is past what is `left` of the cap: none after it is
 * made, and no curve is built for any. A measurement costs its pairs of curves, times what a look at a side reads, and
 * never more than it would with no curve left out. What was only counted is given back, the looks are not.
 */
function charged(asks: Iterable<Overlap>, budget: Budget): boolean[] | null {
  const out: Overlap[] = [];
  let [looked, work] = [0, 0];
  const refused = (): null => {
    budget.left -= looked;
    uses.floor += looked;
    return null;
  };
  for (const o of asks) {
    const sure = o.all - o.looks;
    if (sure > MAX_NET_CURVES || looked + work + o.looks > budget.left) return refused();
    looked += o.looks;
    const n = sure + (o.looks > 0 ? o.kept() : 0);
    if (n > MAX_NET_CURVES) return refused();
    work += Math.min(o.all * o.all * (o.cost + 1) - o.looks, n * n * (o.cost + 1 + o.reads));
    if (looked + work > budget.left) return refused();
    out.push(o);
  }
  budget.left -= looked + work;
  uses.floor += looked + work;
  const results: boolean[] = [];
  for (const o of out) {
    const overlap = hasArea(o, budget);
    if (overlap === null) return null;
    results.push(overlap);
  }
  return results;
}

/** Does the region have area? Its curves are built here and let go. */
function hasArea(o: Overlap, budget: Budget): boolean | null {
  const { curves, inside, least } = o.build();
  uses.curves += curves.length;
  const c = curves[0];
  if (!c) return false;
  let refused = false;
  const admit = (visits: number) => {
    if (visits > budget.left) {
      refused = true;
      return false;
    }
    budget.left -= visits;
    uses.floor += visits;
    return true;
  };
  const area = floorBoundary(curves, inside, { x: c.box.minX, y: c.box.minY }, undefined, undefined, admit, {
    refuse() {
      refused = true;
    },
  });
  // Only a numerical failure counts as possible overlap. A refused
  // reservation must reach the caller as an unread court.
  return refused ? null : !(area <= least);
}

/** How far (mm) outside a box a curve is still kept: past the sides a piece is probed on, so that leaving a curve out
 *  never changes an answer. */
const KEEP_MM = 0.01;

const isIn = (a: GridBox, b: GridBox): boolean =>
  a.minX >= b.minX && a.maxX <= b.maxX && a.minY >= b.minY && a.maxY <= b.maxY;

const loopBoxes = new WeakMap<EdgeLoop, GridBox>();
const boxOfLoop = (l: EdgeLoop): GridBox => {
  let b = loopBoxes.get(l);
  if (!b) {
    b = loopBBox(l);
    loopBoxes.set(l, b);
  }
  return b;
};

/** Loops, and which of their edges may bound a region that lies in `box`. */
function edgesNear(
  loops: readonly EdgeLoop[],
  box: GridBox,
): Pick<Overlap, "all" | "looks" | "kept"> & { curves(): Curve[] } {
  const near = (e: Edge): boolean => boxesMeet(edgeBox(e), box, KEEP_MM);
  const cut = loops.filter((l) => !isIn(boxOfLoop(l), box));
  return {
    all: edgesOf(loops),
    looks: edgesOf(cut),
    kept: () => cut.reduce((n, l) => n + l.filter(near).length, 0),
    curves: () => loops.flatMap((l) => curvesOfLoop(l.filter(near))),
  };
}

/** What a room's {@link RoomRegion} will hold, counted without building a curve: how many `curves`, its
 *  `insideCost` and its `box`, each exactly the region's own. */
export function roomRegionSize(r: NetAreaRoom): { curves: number; insideCost: number; box: GridBox } {
  const box = roomExtent(r);
  if (r.circle) return { curves: 1, insideCost: 1, box };
  if (r.edges) {
    const curves = r.edges.reduce((n, e) => n + (e.t === "arc" || e.a.x !== e.b.x || e.a.y !== e.b.y ? 1 : 0), 0);
    return { curves, insideCost: r.edges.length, box };
  }
  const ring = roomRing(r);
  const curves = ring.reduce((n, p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    return n + (p.x !== q.x || p.y !== q.y ? 1 : 0);
  }, 0);
  return { curves, insideCost: polygonInsideTest(ring, 0).maxEdgesPerQuery, box };
}

/** Each room's size, and its region, each made on the first question that needs it. */
function lazyRegions(rooms: readonly RRoom[]): {
  size(q: number): ReturnType<typeof roomRegionSize>;
  region(q: number): RoomRegion;
} {
  const sizes: Array<ReturnType<typeof roomRegionSize>> = [];
  const regions: RoomRegion[] = [];
  return {
    size: (q) => {
      sizes[q] ??= roomRegionSize(rooms[q]!);
      return sizes[q];
    },
    region: (q) => {
      if (!regions[q]) {
        regions[q] = roomRegion(rooms[q]!);
        uses.curves += regions[q].curves.length;
      }
      return regions[q];
    },
  };
}

const edgesOf = (loops: readonly EdgeLoop[]): number => loops.reduce((n, l) => n + l.length, 0);

const facesMemo = new WeakMap<ResolvedPlan, ReturnType<typeof wallFaces>>();

/** {@link wallFaces} of a storey's walls, read once: every storey above it asks too. */
function facesOf(ir: ResolvedPlan): ReturnType<typeof wallFaces> {
  let wf = facesMemo.get(ir);
  if (wf === undefined) {
    wf = wallFaces(ir.walls);
    facesMemo.set(ir, wf);
  }
  return wf;
}

/** The regions a storey's walls close in; `null` where there is none, or they are not read. */
function regionsOf(ir: ResolvedPlan): WallFaces | null {
  const wf = facesOf(ir);
  return wf === null || "refused" in wf || wf.faces.length === 0 ? null : wf;
}

/** Has every region a room's floor for certain, by the middle of a rectangle room alone? Then none is a court. */
function allFloored(ir: ResolvedPlan, wf: WallFaces): boolean {
  const held = new Set<number>();
  for (const r of roomsOf(ir))
    if (!r.poly && !r.circle && !r.edges) held.add(wf.faceAt({ x: r.at.x + r.size.w / 2, y: r.at.y + r.size.h / 2 }));
  held.delete(-1);
  return held.size === wf.faces.length;
}

function floorsIn(ir: ResolvedPlan, wf: WallFaces, budget: Budget): Floors | null {
  const rooms = roomsOf(ir);
  const { size, region } = lazyRegions(rooms);
  const least = (r: RoomRegion): number => 1 + 1e-6 * r.gross;
  const pairs: Array<{ k: number; q: number }> = [];
  const walls: Array<ReturnType<typeof edgesNear>> = [];
  const wallsAt = (q: number): ReturnType<typeof edgesNear> =>
    (walls[q] ??= edgesNear(wf.loopsNear(size(q).box), size(q).box));
  function* asks(): Generator<Overlap> {
    for (const [k, f] of wf.faces.entries())
      for (const q of rooms.keys()) {
        const { curves, insideCost, box } = size(q);
        if (!boxesMeet(box, f.box, 0)) continue;
        pairs.push({ k, q });
        const near = (c: Curve): boolean => boxesMeet(c.box, box, KEEP_MM);
        yield {
          all: f.curves.length + curves,
          looks: isIn(f.box, box) ? 0 : f.curves.length,
          kept: () => f.curves.filter(near).length,
          cost: insideCost + wf.budget.loopsPerCell,
          reads: wallsAt(q).all,
          build: () => {
            const r = region(q);
            return {
              curves: [...r.curves, ...f.curves.filter(near)],
              inside: (p) => r.inside(p) && wf.faceAt(p) === k,
              least: least(r),
            };
          },
        };
      }
    for (const q of rooms.keys()) {
      const { curves, insideCost } = size(q);
      const near = wallsAt(q);
      yield {
        all: curves + near.all,
        looks: near.looks,
        kept: near.kept,
        cost: insideCost + 2 * wf.budget.loopsPerCell,
        reads: 2 * near.all,
        build: () => {
          const r = region(q);
          return {
            curves: [...r.curves, ...near.curves()],
            inside: (p) => r.inside(p) && wf.faceAt(p) < 0 && !wf.solid(p),
            least: least(r),
          };
        },
      };
    }
  }
  const got = charged(asks(), budget);
  if (!got) return null;
  const roomsIn = wf.faces.map(() => new Set<number>());
  pairs.forEach(({ k, q }, i) => {
    if (got[i]) roomsIn[k]!.add(q);
  });
  const outdoor = new Set(rooms.flatMap((_, q) => (got[pairs.length + q] ? [q] : [])));
  const open = new Set(outdoor);

  const boxes = rooms.map(roomBox);
  const links = connectorsOf(ir).flatMap((c) => {
    if (!c.host) return [];
    const { plus, minus, onPlus, onMinus } = doorwaySides(c, (p, exact) => {
      const ids = boxes.flatMap((b, q) => (onFace(p, b, exact) ? [q] : []));
      return ids.length ? ids : undefined;
    });
    const on = [onPlus ?? [], onMinus ?? []];
    const bare = [plus, minus].flatMap((p, i) => {
      if (on[i]!.length > 0) return [];
      const k = wf.faceAt(p);
      return [k < 0 && wf.solid(p) ? undefined : k];
    });
    return [{ id: c.id, bare, rooms: on.flat() }];
  });
  // A region a door opens into beside the floor in it: whoever crosses it walks onto that floor.
  for (const l of links)
    for (const k of l.bare) if (k !== undefined && k >= 0) for (const q of roomsIn[k]!) open.add(q);
  return { wf, roomsIn, open, outdoor, links };
}

/** The regions of `wf`, of those `asked`, that lie over a room's floor or a walled-in region of a storey below, off the
 *  bodies of its walls; null past a cap, when the caller must assume all. */
function overStoreyBelow(
  wf: WallFaces,
  asked: readonly number[],
  below: readonly ResolvedPlan[],
  budget: Budget,
): readonly number[] | null {
  if (below.length === 0 || asked.length === 0) return [];
  const over = new Set<number>();
  for (const ir of below) {
    const read = facesOf(ir);
    if (read && "refused" in read) return null;
    const walls: WallFaces | null = read;
    const rooms = roomsOf(ir);
    const { size, region } = lazyRegions(rooms);
    function* asks(): Generator<Overlap> {
      for (const k of asked) {
        const f = wf.faces[k]!;
        const near = edgesNear(walls?.loopsNear(f.box) ?? [], f.box);
        let all = f.curves.length + near.all;
        let cost = wf.budget.loopsPerCell + 2 * (walls?.budget.loopsPerCell ?? 0);
        for (const q of rooms.keys()) {
          const { curves, insideCost, box } = size(q);
          if (!boxesMeet(box, f.box, 0)) continue;
          all += curves;
          cost += insideCost;
        }
        yield {
          all,
          looks: near.looks,
          kept: near.kept,
          cost,
          reads: 2 * near.all + edgesOf(wf.loopsNear(f.box)),
          build: () => {
            const under = [...rooms.keys()].filter((q) => boxesMeet(size(q).box, f.box, 0)).map(region);
            return {
              curves: [...f.curves, ...under.flatMap((r) => r.curves), ...near.curves()],
              inside: (p) =>
                wf.faceAt(p) === k &&
                (walls === null
                  ? under.some((r) => r.inside(p))
                  : !walls.solid(p) && (walls.faceAt(p) >= 0 || under.some((r) => r.inside(p)))),
              least: 1 + 1e-6 * (Number.isFinite(f.area) ? f.area : 0),
            };
          },
        };
      }
    }
    const got = charged(asks(), budget);
    if (!got) return null;
    got.forEach((yes, i) => {
      if (yes) over.add(asked[i]!);
    });
  }
  return [...over];
}

/** What is read of one storey that may have a court: its floors (`null` past the cap), its regions with no floor in
 *  them, and which of those lie over a storey below. */
interface StoreyRead {
  floors: Floors | null;
  bare: readonly number[];
  over: readonly number[] | null;
  /** Did the cap pay for reading which rooms the storey's doors lead to, should a court ask? */
  reach: boolean;
}

/** A building, lowest storey first, and what was read of it on the one {@link Budget}. */
interface Building {
  storeys: readonly ResolvedPlan[];
  budget: Budget;
  /** Per storey, in order; `undefined` where no court can be. */
  reads: Array<StoreyRead | undefined>;
  /** The floors of the storeys {@link reads} has none for, in order, for {@link liesOpen}: after all of those. */
  late: Array<Floors | null>;
  /** Lines reserved for all storeys. Suggestions also pay per probe from their own meter. */
  lines: number;
}

const buildings = new WeakMap<ResolvedPlan, Building>();

function buildingOf(ir: ResolvedPlan): Building {
  let b = buildings.get(ir);
  if (!b) {
    const all = storeysOfIr.get(ir);
    const storeys = all?.includes(ir) ? all : [ir];
    const corners = storeys.flatMap(roomsOf).reduce((n, r) => n + (roomBox(r).poly?.length ?? 4), 1);
    b = { storeys, budget: { left: MAX_FLOOR_WORK }, reads: [], late: [], lines: LINES_PER_EDGE * corners };
    for (const s of storeys) buildings.set(s, b);
  }
  return b;
}

/** What reading the two faces of one gate against every surface takes, in steps. */
const gateSteps = (outdoors: readonly ROutdoor[]): number =>
  Math.ceil((2 * outdoors.reduce((n, o) => n + (o.poly?.length ?? 4), 0)) / RING_READS_PER_STEP);

/** A storey's regions, and one more for the outside, as its gates and the stairs out of doors join them. */
function gatesOf(
  ir: ResolvedPlan,
  outdoors: readonly ROutdoor[],
  onFloor: (p: Point, exact?: boolean) => boolean,
  wf: WallFaces,
  join: (a: number, b: number) => void,
) {
  const OUTSIDE = wf.faces.length;
  /** The region of `p`; undefined on a wall's body. */
  const regionAt = (p: Point): number | undefined => {
    const k = wf.faceAt(p);
    return k >= 0 ? k : wf.solid(p) ? undefined : OUTSIDE;
  };
  const into: Array<{ id: string; p: Point; region: number }> = [];
  const wetGates: Array<number | undefined> = [];
  const wet = outdoors.some((o) => !groundWalkable(o.surface));
  const steps = gateSteps(outdoors);
  for (const c of connectorsOf(ir)) {
    if (!c.host) continue;
    const sides = doorwaySides(c, onFloor);
    const { plus, minus } = sides;
    if (sides.onPlus || sides.onMinus) {
      const p = outsideOf(c, sides)?.p;
      const region = p && regionAt(p);
      if (p && region !== undefined) into.push({ id: c.id, p, region });
      continue;
    }
    // A gate onto water leads nowhere, as in `egress` ({@link unwalkableAt}).
    if (wet) {
      chargeSteps(steps);
      if (unwalkableAt(plus, outdoors) || unwalkableAt(minus, outdoors)) {
        wetGates.push(regionAt(plus), regionAt(minus));
        continue;
      }
    }
    const [a, b] = [regionAt(plus), regionAt(minus)];
    if (a !== undefined && b !== undefined) join(a, b);
  }
  const boxes = roomsOf(ir).map(roomBox);
  /** The rooms a stair, lift or escalator stands in. */
  const climbs = new Set<number>();
  for (const v of verticalsOf(ir)) {
    const f = boardedFlight(v);
    const c = { x: f.at.x + f.size.w / 2, y: f.at.y + f.size.h / 2 };
    boxes.forEach((b, q) => {
      if (pointInRoomBox(c, b)) climbs.add(q);
    });
    const region = onFloor(c) ? undefined : regionAt(c);
    if (region !== undefined) join(region, OUTSIDE);
  }
  return { regionAt, into, wetGates, climbs };
}

/** With a street or path drawn only a gate onto water shuts a court (RM9.777), so a region is in doubt only where such a
 *  gate stands at it, or at one that others join to it, and nothing read so far joins it to the outside. */
function wetRegions(
  { find }: ReturnType<typeof groups>,
  wetGates: ReadonlyArray<number | undefined>,
  outside: number,
): (k: number) => boolean {
  const at = new Set(wetGates.flatMap((k) => (k === undefined ? [] : [find(k)])));
  return (k) => at.has(find(k)) && find(k) !== find(outside);
}

/** Is there a door or opening between no rooms with water before it? */
function hasWetGate(ir: ResolvedPlan, outdoors: readonly ROutdoor[]): boolean {
  if (outdoors.every((o) => groundWalkable(o.surface))) return false;
  const boxes = roomsOf(ir).map(roomBox);
  const onFloor = (p: Point, exact = false): boolean => boxes.some((b) => onFace(p, b, exact));
  const steps = gateSteps(outdoors);
  return connectorsOf(ir).some((c) => {
    if (!c.host) return false;
    const { onPlus, onMinus, plus, minus } = doorwaySides(c, onFloor);
    if (onPlus || onMinus) return false;
    chargeSteps(steps);
    return unwalkableAt(plus, outdoors) || unwalkableAt(minus, outdoors);
  });
}

/** Storey `i` of a building, read after every storey under it. */
function readTo(b: Building, i: number): StoreyRead | undefined {
  for (let j = b.reads.length; j <= i; j++) b.reads.push(readStorey(b, j));
  return b.reads[i];
}

function readStorey({ storeys, budget }: Building, i: number): StoreyRead | undefined {
  const ir = storeys[i]!;
  // A storey with a street or path drawn has another reading (`ground-walk.ts`), but for a gate onto water.
  const outdoors = ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor");
  if (outdoors.some((o) => groundRoute(o.surface)) && !hasWetGate(ir, outdoors)) return undefined;
  const wf = regionsOf(ir);
  if (!wf || allFloored(ir, wf)) return undefined;
  const floors = floorsIn(ir, wf, budget);
  const bare = floors ? floors.roomsIn.flatMap((q, k) => (q.size === 0 ? [k] : [])) : [];
  const over = overStoreyBelow(wf, bare, storeys.slice(0, i), budget);
  // Charged here, in the storeys' order, wherever a court may ask, so that no answer depends on who asked first.
  const may =
    floors !== null && over !== null && over.length < bare.length && (floors.open.size > 0 || storeys.length > 1);
  return { floors, bare, over, reach: may && payReach(ir, wf, storeys.slice(0, i), budget) };
}

/** Pay for reading which rooms a storey's doors lead to (`doorReach`, {@link walledCourts}), as a count of the corners
 *  and wall edges it may read; `false`, and nothing is spent, past the cap. */
function payReach(ir: ResolvedPlan, wf: WallFaces, below: readonly ResolvedPlan[], budget: Budget): boolean {
  const doors = connectorsOf(ir);
  const boxes = roomsOf(ir).map(roomBox);
  const corners = (b: ReturnType<typeof roomBox>): number => boxRing(b).length;
  const floor = boxes.reduce((n, b) => n + corners(b), 0);
  const surfaces = ir.elements.reduce((n, e) => n + (e.kind === "outdoor" ? outdoorRing(e as ROutdoor).length : 0), 0);
  const under = below.reduce((n, s) => {
    const walls = facesOf(s);
    const edges = walls && !("refused" in walls) ? edgesOf(walls.outline) : 0;
    return n + edges + roomsOf(s).reduce((m, r) => m + corners(roomBox(r)), 0);
  }, 0);
  // Each door reads every room's ring for its point, its two faces and its way out; then the ground there.
  let work = doors.length * (READS_PER_DOOR * floor + surfaces + 2 * edgesOf(wf.outline) + under);
  if (work > budget.left) return false;
  // Beside a door, the path along each face is cut at every edge of a room, and each piece looked up in its ring.
  for (const c of doors) {
    const pad = c.width / 2 + 2 * Math.max(c.host?.thickness ?? 0, 1);
    for (const b of boxes)
      if (c.at.x + pad >= b.x && c.at.x - pad <= b.x + b.w && c.at.y + pad >= b.y && c.at.y - pad <= b.y + b.h)
        work += 4 * corners(b) ** 2;
    if (work > budget.left) return false;
  }
  budget.left -= work;
  uses.floor += work;
  return true;
}

/** Does storey `i` have a room people may walk into where no door is drawn, or is that not known? */
function liesOpen(b: Building, i: number): boolean | "unread" {
  if (roomsOf(b.storeys[i]!).length === 0) return false;
  readTo(b, b.storeys.length - 1);
  const read = b.reads[i];
  if (read) return read.floors ? read.floors.open.size > 0 : "unread";
  for (let j = b.late.length; j <= i; j++) {
    const wf = b.reads[j] ? null : regionsOf(b.storeys[j]!);
    b.late.push(wf && floorsIn(b.storeys[j]!, wf, b.budget));
  }
  const floors = b.late[i];
  if (floors) return floors.open.size > 0;
  // With no enclosed faces a room is open. With faces but no floor reading we only assume it is.
  const wf = facesOf(b.storeys[i]!);
  return wf && ("refused" in wf || wf.faces.length > 0) ? "unread" : true;
}

/** Union-find over `n` items. */
function groups(n: number): { find(i: number): number; join(a: number, b: number): void } {
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  return {
    find,
    join: (a, b) => {
      parent[find(a)] = find(b);
    },
  };
}

/** Read one storey's shut courts. `onFloor` says whether a point is on a room's floor. */
export function walledCourts(
  ir: ResolvedPlan,
  outdoors: readonly ROutdoor[],
  onFloor: (p: Point, exact?: boolean) => boolean,
  groundWork: number,
): WalledCourts {
  const building = buildingOf(ir);
  const storey = building.storeys.indexOf(ir);
  const read = readTo(building, storey);
  const street = outdoors.some((o) => groundRoute(o.surface));
  if (!read) {
    // With a street drawn only a gate onto water shuts a court ({@link readStorey}), so without one none is in doubt.
    if (street && !hasWetGate(ir, outdoors)) return NONE;
    const faces = facesOf(ir);
    return faces && "refused" in faces ? { ...NONE, uncertainAt: enclosedRead(ir, groundWork) } : NONE;
  }
  if (!read.floors || read.over === null) {
    const wf = regionsOf(ir)!; // readStorey only returns a record for known faces.
    const OUTSIDE = wf.faces.length;
    let inDoubt: ReturnType<typeof wetRegions> | undefined;
    if (street) {
      const joined = groups(OUTSIDE + 1);
      const { wetGates } = gatesOf(ir, outdoors, onFloor, wf, joined.join);
      read.floors?.roomsIn.forEach((q, k) => {
        if (q.size > 0) joined.join(k, OUTSIDE);
      });
      inDoubt = wetRegions(joined, wetGates, OUTSIDE);
    }
    return {
      ...NONE,
      uncertainAt: (p) => {
        const k = wf.faceAt(p);
        return k >= 0 && (!read.floors || read.floors.roomsIn[k]!.size === 0) && (!inDoubt || inDoubt(k));
      },
    };
  }
  if (read.bare.length === 0) return NONE;
  const { bare, over } = read;
  const { wf, roomsIn, open, outdoor, links } = read.floors;
  // The regions, and one more for the outside.
  const OUTSIDE = wf.faces.length;
  const { find, join } = groups(OUTSIDE + 1);
  /** The regions a gate or a stair out of doors joins, and nothing else: which are outside for certain. */
  const outer = groups(OUTSIDE + 1);
  roomsIn.forEach((q, k) => {
    if (q.size > 0) join(k, OUTSIDE);
  });
  const { regionAt, into, wetGates, climbs } = gatesOf(ir, outdoors, onFloor, wf, (a, b) => {
    join(a, b);
    outer.join(a, b);
  });
  const rooms = roomsOf(ir);
  const boxes = rooms.map(roomBox);
  for (const k of over) join(k, OUTSIDE);

  // What the doors, and the floor itself, join: regions first, then the rooms. The outside joins nothing here.
  const linked = groups(OUTSIDE + rooms.length);
  const chain = (nodes: readonly number[]): void => {
    for (const n of nodes.slice(1)) linked.join(nodes[0]!, n);
  };
  roomsIn.forEach((q, k) => {
    chain([k, ...[...q].map((i) => OUTSIDE + i)]);
  });
  for (const l of links)
    chain([...l.bare.filter((k): k is number => k !== undefined && k >= 0), ...l.rooms.map((q) => OUTSIDE + q)]);
  const loose = new Set([...open].map((q) => linked.find(OUTSIDE + q)));
  let climbUnread = false;
  if (
    climbs.size > 0 &&
    building.storeys.some((_, i) => {
      if (i === storey) return false;
      const open = liesOpen(building, i);
      climbUnread = open === "unread";
      return open;
    })
  )
    for (const q of climbs) loose.add(linked.find(OUTSIDE + q));
  const shut = (region: number): boolean => find(region) !== find(OUTSIDE);
  /**
   * Per room: do the storey's own doors lead to it from the outside, as the access graph joins them, over any court
   * that is shut so far? A door counts as one from the outside only where that is certain: off every balcony and
   * water, and over no storey below.
   */
  function doorReach(): boolean[] {
    const byId = new Map(rooms.map((r, q) => [r.id, boxes[q]!]));
    const index = new Map(rooms.map((r, q) => [r.id, q]));
    const awkward = outdoors.filter((o) => !groundWalkable(o.surface) || o.surface === "balcony").map(outdoorRing);
    const under = building.storeys.slice(0, storey).map((s) => ({ boxes: roomsOf(s).map(roomBox), wf: facesOf(s) }));
    const offGround = (p: Point): boolean =>
      under.some(
        (s) =>
          s.boxes.some((b) => pointInRoomBox(p, b)) || (s.wf !== null && ("refused" in s.wf || s.wf.faceAt(p) >= 0)),
      );
    // The rooms, then the regions, then the outside.
    const region = (k: number): number => rooms.length + find(k);
    const outside = rooms.length + OUTSIDE + 1;
    const reach = groups(outside + 1);
    for (const c of connectorsOf(ir)) {
      const { between, ambiguous } = connectorConnection(c, byId, DEFAULT_TOL);
      if (ambiguous || between.length !== 2) continue;
      const [a, b] = between.map((id) => index.get(id));
      if (a !== undefined && b !== undefined) reach.join(a, b);
      const room = a ?? b;
      if (room === undefined || !between.includes(EXTERIOR_NODE)) continue;
      const p = outwardProbe(c, onFloor)?.p;
      const k = p && regionAt(p);
      if (!p || k === undefined || awkward.some((ring) => pointInPolygon(p.x, p.y, ring))) continue;
      if (outer.find(k) !== outer.find(OUTSIDE)) {
        if (shut(k)) reach.join(room, region(k));
      } else if (!offGround(p)) reach.join(room, outside);
    }
    return rooms.map((_, q) => reach.find(q) === reach.find(outside));
  }
  const doubtful = bare.filter((k) => shut(k) && loose.has(linked.find(k)));
  if (doubtful.length > 0) {
    // The regions, the outside and the open rooms alone: a court with a gate into a carport is open, by that gate. One
    // with a door into a room that lies open to nothing but undrawn floor indoors is not.
    const direct = groups(OUTSIDE + 1 + rooms.length);
    const chainOpen = (regions: readonly number[], qs: Iterable<number>): void => {
      const n = [...regions, ...[...qs].filter((q) => open.has(q)).map((q) => OUTSIDE + 1 + q)];
      for (const m of n.slice(1)) direct.join(n[0]!, m);
    };
    chainOpen([OUTSIDE], outdoor);
    wf.faces.forEach((_, k) => {
      chainOpen(outer.find(k) === outer.find(OUTSIDE) ? [OUTSIDE, k] : [k], roomsIn[k]!);
    });
    for (const l of links)
      chainOpen(
        l.bare.filter((k): k is number => k !== undefined && k >= 0),
        l.rooms,
      );
    const byGate = (k: number): boolean => direct.find(k) === direct.find(OUTSIDE);
    const missed = new Set<number>();
    // Not read past the cap: then any room may be missed.
    const reached = read.reach ? doorReach() : rooms.map(() => false);
    reached.forEach((yes, q) => {
      if (!yes) missed.add(linked.find(OUTSIDE + q));
    });
    for (const k of doubtful) if (byGate(k) || missed.has(linked.find(k))) join(k, OUTSIDE);
  }
  const unread = street ? doubtful.filter(wetRegions(outer, wetGates, OUTSIDE)) : doubtful;
  const uncertainAt =
    unread.length > 0 && (!read.reach || climbUnread) ? (p: Point) => unread.includes(wf.faceAt(p)) : undefined;
  if (!wf.faces.some((_, k) => shut(k))) return uncertainAt ? { ...NONE, uncertainAt } : NONE;

  /** Per shut court a connector opens into, in connector order: the surface there, and that connector. */
  const first = new Map<number, { surface: string | undefined; via: string }>();
  const times = new Map<string, number>();
  for (const { id, p, region } of into) {
    if (!shut(region) || first.has(find(region))) continue;
    const surface = outdoors.find((o) => pointInPolygon(p.x, p.y, outdoorRing(o)))?.id;
    first.set(find(region), { surface, via: id });
    if (surface !== undefined) times.set(surface, (times.get(surface) ?? 0) + 1);
  }
  const keyOf = (region: number | undefined): string | undefined => {
    if (region === undefined || !shut(region)) return undefined;
    const c = first.get(find(region));
    if (!c) return `@#${find(region)}`;
    return c.surface !== undefined && times.get(c.surface) === 1 ? c.surface : `@${c.via}`;
  };

  const wetKeys = new Set(wetGates.flatMap((region) => keyOf(region) ?? []));

  let edges: Array<{ e: Edge; box: GridBox }> | undefined;
  /** What one line may cost: every line the hints may ask, at this much, is {@link MAX_ALONG_WORK}. */
  const share = MAX_ALONG_WORK / building.lines;
  const edgeCount = wf.outline.reduce((n, loop) => n + loop.length, 0);
  const known = new Map<string, { spans: ReturnType<WalledCourts["along"]>; work: number; unread: boolean }>();
  return {
    any: true,
    wetGate: wetGates.length > 0,
    wetKeys,
    uncertainAt,
    at: (p) => keyOf(regionAt(p)),
    along: (a, b, pay, onUnread) => {
      const name = `${a.x},${a.y},${b.x},${b.y}`;
      const had = known.get(name);
      if (had) {
        // A warm cache must stop a metered search at the same place as a cold one.
        pay?.(had.work);
        if (had.unread) onUnread?.();
        return had.spans;
      }
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const l2 = dx * dx + dy * dy;
      const out: ReturnType<WalledCourts["along"]> = [];
      if (!(l2 > 0)) return out;
      // Cut the line wherever a wall's face may cross it: between two cuts it stands in one region.
      let work = edgeCount;
      if (work > share) {
        onUnread?.();
        return out;
      }
      pay?.(work);
      edges ??= wf.outline.flatMap((loop) => loop.map((e) => ({ e, box: edgeBox(e) })));
      uses.along += work;
      const line: Edge = { t: "line", a, b };
      const own = edgeBox(line);
      const cuts = [0, 1];
      for (const { e, box } of edges) {
        if (box.minX > own.maxX || own.minX > box.maxX || box.minY > own.maxY || own.minY > box.maxY) continue;
        for (const q of crossPoints(line, e)) {
          const t = ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2;
          if (t > 0 && t < 1) cuts.push(t);
        }
      }
      cuts.sort((p, q) => p - q);
      let unread = false;
      for (let i = 0; i + 1 < cuts.length; i++) {
        const [from, to] = [cuts[i]!, cuts[i + 1]!];
        if (to - from < 1e-9) continue;
        const m = (from + to) / 2;
        const p = { x: a.x + dx * m, y: a.y + dy * m };
        // Two looks at the most ({@link regionAt}), each over the loops round the point.
        const look = 2 * wf.loopsNear({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }).reduce((n, l) => n + l.length, 1);
        if (work + look > share) {
          out.length = 0;
          unread = true;
          onUnread?.();
          break;
        }
        pay?.(look);
        work += look;
        uses.along += look;
        const key = keyOf(regionAt(p));
        if (key === undefined) continue;
        const last = out.at(-1);
        if (last && last.key === key && from - last.to < 1e-9) last.to = to;
        else out.push({ from, to, key });
      }
      // A step stop while filling a line must never publish part of its answer.
      known.set(name, { spans: out, work, unread });
      return out;
    },
  };
}

/** A box round an edge: a filter only, so an arc's is its whole circle's. */
function edgeBox(e: Edge): GridBox {
  if (e.t === "arc") {
    const { center: c, r } = e.arc;
    return { minX: c.x - r, minY: c.y - r, maxX: c.x + r, maxY: c.y + r };
  }
  return {
    minX: Math.min(e.a.x, e.b.x),
    minY: Math.min(e.a.y, e.b.y),
    maxX: Math.max(e.a.x, e.b.x),
    maxY: Math.max(e.a.y, e.b.y),
  };
}
