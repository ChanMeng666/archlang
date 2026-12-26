/**
 * The open air a storey's own walls close in (card RM9.613): a door onto it is no way into the building.
 *
 * The regions are the holes {@link wallFaces} reads, the ones `describe({ facts: ["egress"] })` calls a
 * courtyard (`egress-walk.ts`). A region is shut unless
 *
 * - a door or cased opening with no room on either face (a gate in a garden wall) joins it to the outside,
 *   or to a region that is not shut. Two shut regions with a gate between them are one, under one key;
 * - a stair, lift or escalator stands in it, in no room: it leads out, as on any closed ground (RM1.3e);
 * - it lies over a room or the walls of a storey below: that is a roof or a well, which the building's walks
 *   read (`buildingGround`, `storey-walk.ts`);
 * - a room's floor runs into it with no wall between, or its doors lead, through any rooms, to a room that lies
 *   open: to the outside, or to another region a door opens into. People may come in where nobody drew a door, and
 *   the access graph has no edge for that. The same where a stair or lift stands in those rooms and another storey
 *   has a room that lies open.
 *
 * Each of those keeps the answer it had before: an entrance. So `access` and `egress` differ on a door onto such a
 * region, and on two more: a region drawn as a street or path (`paving`, `gravel`, `driveway`), and an undrawn
 * region on a storey that draws one elsewhere (`ground-walk.ts` reads that storey). `egress` calls all of them a
 * courtyard.
 *
 * A gap in the walls leaves no hole. Fences and water close nothing here. A storey past `wallFaces`' caps, or past
 * {@link MAX_FLOOR_WORK}, has no shut region: each of its doors is read as it always was.
 */

import type { Point } from "../ast.js";
import { outdoorRing } from "../elements/outdoor.js";
import { wallFaceProbes } from "../geometry.js";
import type { Edge } from "../geometry/band.js";
import type { GridBox } from "../geometry/grid-index.js";
import { crossPoints } from "../geometry/joinery.js";
import { pointInPolygon } from "../geometry/polygon.js";
import type { RDoor, ResolvedPlan, ROpening, ROutdoor, RRoom } from "../ir.js";
import { storeysOfIr } from "../ir/side-tables.js";
import { boardedFlight, verticalsOf } from "../vertical.js";
import { outwardProbe } from "./connectors.js";
import { boxesMeet, type Curve, curvesOfLoop, MAX_NET_CURVES, regionBoundary, roomRegion } from "./net-area.js";
import { pointInRoomBox, roomBox } from "./rooms.js";
import { type WallFaces, wallFaces } from "./wall-faces.js";

/** A storey's shut courts. */
export interface WalledCourts {
  /** Is there one at all? */
  any: boolean;
  /**
   * The key of the shut court `p` stands in. As `egress` names a courtyard: the `outdoor` surface the first
   * connector into it opens onto, when no other court is named so, else `@<that connector>`. A court no
   * connector opens into has a key that names nothing (`@`, before the `#`).
   */
  at(p: Point): string | undefined;
  /** The stretches of the line `a`–`b` in a shut court, as `StoreyGround.closedAlong` gives them; none where the
   *  line would cost more than its share of {@link MAX_ALONG_WORK}. */
  along(a: Point, b: Point): Array<{ from: number; to: number; key: string }>;
}

const NONE: WalledCourts = { any: false, at: () => undefined, along: () => [] };

/** The most work (pairs of curves, times what one look at each side of a piece reads) spent on one storey's reading of
 *  which region holds which room's floor, and of what lies under it, counted before any of it is done. */
export const MAX_FLOOR_WORK = 50_000_000;

/**
 * The most wall edges {@link WalledCourts.along} reads over all the lines the hints ask of one storey. Each line has an
 * equal share, from the storey's own counts, so its answer never depends on which were asked before it.
 */
export const MAX_ALONG_WORK = 20_000_000;

/** The most lines asked of each edge of a room (`SITE_LINES`, `ground-walk.ts`). */
const LINES_PER_EDGE = 2;

const uses = { floor: 0, along: 0 };

/** The work done since the last call, against the two caps (for the bound's test). */
export function takeCourtWork(): { floor: number; along: number } {
  const n = { ...uses };
  uses.floor = 0;
  uses.along = 0;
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
  /** Per connector: the regions of its faces that are on no floor ({@link WallFaces.faceAt}; -1 the outside,
   *  undefined a wall's body), and the rooms its faces stand in. */
  links: Array<{ id: string; bare: Array<number | undefined>; rooms: number[] }>;
}

/** One measurement of a region of the plane: the curves its boundary lies on, and what a side of a piece asks. */
interface Overlap {
  curves: Curve[];
  inside(p: Point): boolean;
  /** The edges one `inside` reads, at most. */
  cost: number;
  /** The area under which it is no overlap (mm²): rounding, on a boundary the two share. */
  least: number;
}

/** Does each region have area? `null`, before any is measured, past what is `left` of the cap. */
function overlaps(all: readonly Overlap[], budget: { left: number }): boolean[] | null {
  for (const o of all) {
    if (o.curves.length > MAX_NET_CURVES) return null;
    budget.left -= o.curves.length * o.curves.length * (o.cost + 1);
    if (budget.left < 0) return null;
  }
  return all.map((o) => {
    uses.floor += o.curves.length * o.curves.length * (o.cost + 1);
    const c = o.curves[0];
    if (!c) return false;
    // A figure that is no number is no proof that they lie apart.
    return !(regionBoundary(o.curves, o.inside, { x: c.box.minX, y: c.box.minY }) <= o.least);
  });
}

const floorsMemo = new WeakMap<ResolvedPlan, Floors | null>();

/** A storey's {@link Floors}; `null` where its walls close nothing in, or it is not read (past a cap). */
function floorsOf(ir: ResolvedPlan): Floors | null {
  const had = floorsMemo.get(ir);
  if (had !== undefined) return had;
  const read = readFloors(ir);
  floorsMemo.set(ir, read);
  return read;
}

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

function readFloors(ir: ResolvedPlan): Floors | null {
  const wf = regionsOf(ir);
  if (!wf) return null;
  const rooms = roomsOf(ir);
  const regions = rooms.map(roomRegion);
  const least = regions.map((r) => 1 + 1e-6 * r.gross);
  const near = regions.map((r) => wf.loopsNear(r.box));
  const pairs: Array<{ k: number; q: number }> = [];
  const asks: Overlap[] = [];
  wf.faces.forEach((f, k) => {
    regions.forEach((r, q) => {
      if (!boxesMeet(r.box, f.box, 0)) return;
      pairs.push({ k, q });
      asks.push({
        curves: [...f.curves, ...r.curves],
        inside: (p) => r.inside(p) && wf.faceAt(p) === k,
        cost: r.insideCost + wf.budget.loopsPerCell,
        least: least[q]!,
      });
    });
  });
  regions.forEach((r, q) => {
    asks.push({
      curves: [...r.curves, ...near[q]!.flatMap(curvesOfLoop)],
      inside: (p) => r.inside(p) && wf.faceAt(p) < 0 && !wf.solid(p),
      cost: r.insideCost + 2 * wf.budget.loopsPerCell,
      least: least[q]!,
    });
  });
  const got = overlaps(asks, { left: MAX_FLOOR_WORK });
  if (!got) return null;
  const roomsIn = wf.faces.map(() => new Set<number>());
  pairs.forEach(({ k, q }, i) => {
    if (got[i]) roomsIn[k]!.add(q);
  });
  const open = new Set(rooms.flatMap((_, q) => (got[pairs.length + q] ? [q] : [])));

  const boxes = rooms.map(roomBox);
  const links = connectorsOf(ir).flatMap((c) => {
    if (!c.host) return [];
    const { plus, minus } = wallFaceProbes(c.host, c.at, Math.max(c.host.thickness, 1));
    const on = [plus, minus].map((p) => boxes.flatMap((b, q) => (pointInRoomBox(p, b) ? [q] : [])));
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
  return { wf, roomsIn, open, links };
}

/** Does storey `ir` have a room people may walk into where no door is drawn, or is that not known? */
const liesOpen = (ir: ResolvedPlan): boolean => roomsOf(ir).length > 0 && (floorsOf(ir)?.open.size ?? 1) > 0;

/** The regions of `wf`, of those `asked`, that lie over a room or the walls of a storey below; all, past the cap. */
function overStoreyBelow(wf: WallFaces, asked: readonly number[], below: readonly ResolvedPlan[]): readonly number[] {
  if (below.length === 0 || asked.length === 0) return [];
  const budget = { left: MAX_FLOOR_WORK };
  const over = new Set<number>();
  for (const ir of below) {
    const walls = facesOf(ir);
    if (walls && "refused" in walls) return asked;
    const rooms = roomsOf(ir).map(roomRegion);
    const asks = asked.map((k): Overlap => {
      const f = wf.faces[k]!;
      const under = rooms.filter((r) => boxesMeet(r.box, f.box, 0));
      const loops = walls?.loopsNear(f.box) ?? [];
      return {
        curves: [...f.curves, ...under.flatMap((r) => r.curves), ...loops.flatMap(curvesOfLoop)],
        inside: (p) =>
          wf.faceAt(p) === k &&
          (under.some((r) => r.inside(p)) || (walls !== null && (walls.faceAt(p) >= 0 || walls.solid(p)))),
        cost:
          under.reduce((n, r) => n + r.insideCost, 0) + wf.budget.loopsPerCell + 2 * (walls?.budget.loopsPerCell ?? 0),
        least: 1 + 1e-6 * (Number.isFinite(f.area) ? f.area : 0),
      };
    });
    const got = overlaps(asks, budget);
    if (!got) return asked;
    got.forEach((yes, i) => {
      if (yes) over.add(asked[i]!);
    });
  }
  return [...over];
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
  onFloor: (p: Point) => boolean,
): WalledCourts {
  const regions = regionsOf(ir);
  const floors = regions && !allFloored(ir, regions) ? floorsOf(ir) : null;
  if (!floors) return NONE;
  const { wf, roomsIn, open, links } = floors;
  const bare = roomsIn.flatMap((q, k) => (q.size === 0 ? [k] : []));
  if (bare.length === 0) return NONE;
  // The regions, and one more for the outside.
  const OUTSIDE = wf.faces.length;
  const { find, join } = groups(OUTSIDE + 1);
  /** The region of `p`; undefined on a wall's body. */
  const regionAt = (p: Point): number | undefined => {
    const k = wf.faceAt(p);
    return k >= 0 ? k : wf.solid(p) ? undefined : OUTSIDE;
  };
  roomsIn.forEach((q, k) => {
    if (q.size > 0) join(k, OUTSIDE);
  });
  const into: Array<{ id: string; p: Point; region: number }> = [];
  for (const c of connectorsOf(ir)) {
    if (!c.host) continue;
    const { plus, minus } = wallFaceProbes(c.host, c.at, Math.max(c.host.thickness, 1));
    if (onFloor(plus) || onFloor(minus)) {
      const p = outwardProbe(c, onFloor)?.p;
      const region = p && regionAt(p);
      if (p && region !== undefined) into.push({ id: c.id, p, region });
      continue;
    }
    const [a, b] = [regionAt(plus), regionAt(minus)];
    if (a !== undefined && b !== undefined) join(a, b);
  }
  const rooms = roomsOf(ir);
  const boxes = rooms.map(roomBox);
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
  const building = storeysOfIr.get(ir) ?? [];
  const below = building.slice(0, Math.max(0, building.indexOf(ir)));
  for (const k of overStoreyBelow(wf, bare, below)) join(k, OUTSIDE);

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
  if (climbs.size > 0 && building.some((s) => s !== ir && liesOpen(s)))
    for (const q of climbs) loose.add(linked.find(OUTSIDE + q));
  for (const k of bare) if (loose.has(linked.find(k))) join(k, OUTSIDE);

  const shut = (region: number): boolean => find(region) !== find(OUTSIDE);
  if (!wf.faces.some((_, k) => shut(k))) return NONE;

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

  let edges: Array<{ e: Edge; box: GridBox }> | undefined;
  /** What one line may cost: every line the hints may ask, at this much, is {@link MAX_ALONG_WORK}. */
  const share = MAX_ALONG_WORK / (LINES_PER_EDGE * boxes.reduce((n, b) => n + (b.poly?.length ?? 4), 1));
  const known = new Map<string, ReturnType<WalledCourts["along"]>>();
  return {
    any: true,
    at: (p) => keyOf(regionAt(p)),
    along: (a, b) => {
      const name = `${a.x},${a.y},${b.x},${b.y}`;
      const had = known.get(name);
      if (had) return had;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const l2 = dx * dx + dy * dy;
      const out: ReturnType<WalledCourts["along"]> = [];
      if (!(l2 > 0)) return out;
      known.set(name, out);
      // Cut the line wherever a wall's face may cross it: between two cuts it stands in one region.
      edges ??= wf.outline.flatMap((loop) => loop.map((e) => ({ e, box: edgeBox(e) })));
      let left = share - edges.length;
      if (left < 0) return out;
      uses.along += edges.length;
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
      for (let i = 0; i + 1 < cuts.length; i++) {
        const [from, to] = [cuts[i]!, cuts[i + 1]!];
        if (to - from < 1e-9) continue;
        const m = (from + to) / 2;
        const p = { x: a.x + dx * m, y: a.y + dy * m };
        // Two looks at the most ({@link regionAt}), each over the loops round the point.
        const look = 2 * wf.loopsNear({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }).reduce((n, l) => n + l.length, 1);
        left -= look;
        if (left < 0) {
          out.length = 0;
          return out;
        }
        uses.along += look;
        const key = keyOf(regionAt(p));
        if (key === undefined) continue;
        const last = out.at(-1);
        if (last && last.key === key && from - last.to < 1e-9) last.to = to;
        else out.push({ from, to, key });
      }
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
