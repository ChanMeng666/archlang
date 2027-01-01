/**
 * What a connector or window does for the rooms beside it, for `lint()` and `describe()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import { pointAt, translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { distPointToWallSegment, normal, segmentDirAt, type WallSegment } from "../geometry.js";
import { ARC_STEP_DEG } from "../geometry/arc.js";
import { dot2 } from "../geometry/intersect.js";
import { polygonSignedArea2, VERTEX_EPS } from "../geometry/polygon.js";
import { charge } from "./ring-charge.js";
import type { RoomBox } from "./rooms.js";
import { pointInRoomBox, pointOnRoomEdge, roomRing } from "./rooms.js";
import {
  connectorFaces,
  type FaceReading,
  isOnHost,
  JAMB_PROBE_INSET_MM,
  openingFloors,
  openingReach,
  roomOfFace,
  thickHost,
  type AccessConnector,
} from "./connectors.js";
import { around, boundsOfRoom, nearby, roomCandidates } from "./room-index.js";

/** Do the open segments p1–p2 and q1–q2 cross (a proper crossing, not a touch)? */
function segmentsCross(p1: Point, p2: Point, q1: Point, q2: Point): boolean {
  const d1 = (q2.x - q1.x) * (p1.y - q1.y) - (q2.y - q1.y) * (p1.x - q1.x);
  const d2 = (q2.x - q1.x) * (p2.y - q1.y) - (q2.y - q1.y) * (p2.x - q1.x);
  const d3 = (p2.x - p1.x) * (q1.y - p1.y) - (p2.y - p1.y) * (q1.x - p1.x);
  const d4 = (p2.x - p1.x) * (q2.y - p1.y) - (p2.y - p1.y) * (q2.x - p1.x);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * The room a window on an ARC wall edge serves, from the shape — or `null` (plan-soundness
 * PS0.12). Asked only for a window whose point no room's edge touches: one that a room edge
 * touches keeps the first such room, as every window always has.
 *
 * 1. **The faces.** At the window centre and just inside its jambs, follow the arc's
 *    normal on both sides ({@link connectorFaces}). On a thick host read 1 mm past the
 *    faces first. Only when both centre probes miss, try one full wall thickness from
 *    the centreline, the ordinary distance on thinner walls. A floor tracing the arc
 *    may leave a small gap behind the face. Only a window can use this second reading.
 *    A shared boundary goes to the room covering more of the span. Break ties, and a choice
 *    between the two faces, by id, never by the order the rooms are written in.
 * 2. **The bay.** A room drawn to the arc's CHORD leaves the bay between chord and curve on
 *    no room's floor, so neither probe lands anywhere. Then the probe is carried on along the
 *    concave normal (towards the arc's centre) to where it crosses the chord, and one wall
 *    thickness past it. The first room by id whose floor holds that point and whose edge holds the crossing serves the window (the bay opens into it there), provided
 *    no other wall runs between the window and the probe: a wall standing on the chord at the
 *    crossing, or crossing the way in, closes the bay off, and the window then serves no
 *    room. The window's CENTRE decides, as it does on a straight wall: a bay whose chord two
 *    rooms share goes to the room in front of the window's centre.
 *
 * `null` when neither step names a room. A room's bounding box only filters candidates in the
 * face probes. The floor shape decides which room the window serves.
 * Charge the active ring meter before each pass, including a second face reading.
 */
export function arcWindowRoom(
  w: { at: Point; width: number; host: WallSegment },
  roomRects: Map<string, RoomBox>,
  tol: number,
  segs: readonly WallSegment[],
  pay: (reads: number) => void = charge,
): string | null {
  const host = w.host;
  const arc = host.arc;
  if (!arc) return null;
  let [minus, plus] = connectorFaces(w, roomRects, pay, tol)!;
  if (!minus.holders.length && !plus.holders.length && thickHost(w, tol)) {
    [minus, plus] = connectorFaces(w, roomRects, pay, "beyond")!;
  }
  // On a shared centre each comparison can look up two spans in the cover list.
  for (const face of [minus, plus]) {
    const n = face.holders.length;
    if (n) pay(n + 2 * (n - 1) * face.cover.length);
  }
  const [a, b] = [minus, plus].map((f: FaceReading) => roomOfFace({ ...f, holders: [...f.holders].sort() }));
  if (a !== undefined || b !== undefined) return firstId(a, b)!;
  // The bay: along the concave normal from the window centre to the chord a–b.
  const ux0 = arc.center.x - w.at.x;
  const uy0 = arc.center.y - w.at.y;
  const ul = Math.hypot(ux0, uy0);
  if (ul === 0) return null;
  const u = pointAt(ux0 / ul, uy0 / ul);
  const cx = arc.b.x - arc.a.x;
  const cy = arc.b.y - arc.a.y;
  const den = u.x * cy - u.y * cx;
  if (den === 0) return null; // the normal runs along the chord
  const t = ((arc.a.x - w.at.x) * cy - (arc.a.y - w.at.y) * cx) / den;
  const s = ((arc.a.x - w.at.x) * u.y - (arc.a.y - w.at.y) * u.x) / den;
  if (!(t > 0) || s < 0 || s > 1) return null; // the chord is not ahead of the window
  const crossing = translated(w.at, u, t);
  const reach = t + Math.max(host.thickness, 1);
  const probe = translated(w.at, u, reach);
  // No other wall between the window and the probe: crossing it, or standing on the chord.
  pay(segs.length);
  for (const g of segs) {
    if (g.wallId === host.wallId && g.index === host.index) continue;
    if (distPointToWallSegment(crossing, g) <= g.thickness / 2) return null;
    if (!g.arc && segmentsCross(w.at, probe, g.a, g.b)) return null;
  }
  pay(roomRects.size);
  let found: string | undefined;
  for (const [id, box] of roomRects) {
    pay(2 * (box.poly?.length ?? 4));
    if (pointInRoomBox(probe, box) && pointOnRoomEdge(crossing, box, tol)) found = firstId(found, id);
  }
  return found ?? null;
}

const firstId = (a: string | undefined, b: string | undefined) =>
  a === undefined || (b !== undefined && b < a) ? b : a;

type HostedPoint = Pick<AccessConnector, "at" | "host">;

// These per-room readers use the same two hits for the whole storey.
// The schedule asks about an opening once and needs no cache.
const floors = new WeakMap<
  HostedPoint,
  { rooms: Map<string, RoomBox>; tol: number; hits: ReturnType<typeof openingFloors> }
>();

/** Retain the ordinary edge tolerance. Any extra reach is strictly along
 *  the normal, never along the host into a neighbouring room. */
export function openingContact(
  c: HostedPoint,
  box: RoomBox,
  rooms: Map<string, RoomBox>,
  tol: number,
  candidates?: () => Map<string, RoomBox>,
): Point | undefined {
  if (pointOnRoomEdge(c.at, box, tol)) return c.at;
  return openingFacePoint(c, box, rooms, tol, candidates);
}

/** The actual contact along the host normal, for both reach and aspect. */
export function openingFacePoint(
  c: HostedPoint,
  box: RoomBox,
  rooms: Map<string, RoomBox>,
  tol: number,
  candidates?: () => Map<string, RoomBox>,
) {
  if (!c.host || c.host.thickness < 2 * tol) return undefined;
  let cached = floors.get(c);
  if (cached?.rooms !== rooms || cached.tol !== tol) {
    // Only the first probe needs the nearby rooms. Key the two hits by the full
    // storey so the cache neither retains a submap per opening nor repeats a scan.
    cached = { rooms, tol, hits: openingFloors(c, candidates?.() ?? rooms, tol) };
    floors.set(c, cached);
  }
  return cached.hits.find((h) => h.box === box)?.point;
}

/**
 * A centre can reach a wall face beyond the ordinary edge tolerance. Use the
 * same envelope for the opening search and for both first-floor probes, with
 * one millimetre of slack at closed boundaries. Only openingContact decides.
 */
export function onPerimeter<T extends { el: HostedPoint }>(links: T[], rooms: Map<string, RoomBox>, tol: number) {
  const ranges = links.map(({ el }) => around(el.at, Math.max(0, openingReach(el, tol)) + 1));
  const near = nearby(ranges);
  let floors: ReturnType<typeof roomCandidates> | undefined;
  return (box: RoomBox) => {
    const hits: { link: T; at: Point }[] = [];
    for (const i of near(boundsOfRoom(box))) {
      const link = links[i]!;
      const at = openingContact(link.el, box, rooms, tol, () => {
        floors ??= roomCandidates(rooms);
        return floors(ranges[i]!);
      });
      if (at) hits.push({ link, at });
    }
    return hits;
  };
}

/** The original edge contacts and the rooms reached at a wall face, both in source order. */
export function roomsAtOpening(c: HostedPoint, rooms: Map<string, RoomBox>, tol: number) {
  const touching: string[] = [];
  const reached: string[] = [];
  for (const [id, box] of rooms) {
    const p = openingContact(c, box, rooms, tol);
    if (p === c.at) touching.push(id);
    if (p) reached.push(id);
  }
  return { touching, reached };
}

/** A window, or a glazed door read as one. */
export type Pane = HostedPoint & { width: number };

/** A stretch of a room's outline beside the wall: over `[lo, hi]` along the host from the opening's centre it
 *  runs at `v + m * u` across it, along the left normal. `plus` when the floor lies on its `+v` side. */
interface Stretch {
  lo: number;
  hi: number;
  v: number;
  m: number;
  plus: boolean;
}

const ARC_STEP = (ARC_STEP_DEG * Math.PI) / 180;

/** The stretches of every room's outline within reach of the pane's clear span, across or along the host.
 *  An edge square to the host has no length along it and gives none. On an arc `u` and `v` follow the
 *  curve, so a long straight edge is cut at the ring's own step. One list for each room that has any, by `lo`. */
function stretches(c: Pane, host: NonNullable<Pane["host"]>, rooms: ReadonlyMap<string, RoomBox>, tol: number) {
  const half = c.width / 2 - Math.min(JAMB_PROBE_INSET_MM, c.width / 4);
  const { arc } = host;
  const t = segmentDirAt(host, c.at);
  const n = normal(t);
  const from = (p: Point, o: Point): Point => pointAt(p.x - o.x, p.y - o.y);
  const r = arc ? Math.hypot(c.at.x - arc.center.x, c.at.y - arc.center.y) : 0;
  const s = arc && arc.sweep < 0 ? -1 : 1;
  const local = (p: Point): Point => {
    if (!arc) {
      const d = from(p, c.at);
      return pointAt(dot2(d, t), dot2(d, n));
    }
    const d = from(p, arc.center);
    return pointAt(r * Math.atan2(dot2(d, t), -s * dot2(d, n)), s * (r - Math.hypot(d.x, d.y)));
  };
  const band = openingReach(c, tol) + 1 + r * (1 - Math.cos(ARC_STEP / 2));
  const reach = half + band;
  const out = new Map<string, Stretch[]>();
  charge(rooms.size);
  for (const [id, box] of rooms) {
    if (
      box.x > c.at.x + reach ||
      box.x + box.w < c.at.x - reach ||
      box.y > c.at.y + reach ||
      box.y + box.h < c.at.y - reach
    )
      continue;
    const ring = roomRing(box);
    charge(2 * ring.length);
    const turn = polygonSignedArea2(ring);
    const own: Stretch[] = [];
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      const e = from(q, p);
      const len2 = dot2(e, e);
      if (len2 === 0) return;
      const near = dot2(from(c.at, p), e) / len2;
      const foot = translated(p, e, near);
      const off2 = (foot.x - c.at.x) ** 2 + (foot.y - c.at.y) ** 2;
      if (off2 > reach * reach) return;
      const d = Math.sqrt((reach * reach - off2) / len2);
      const lo = Math.max(0, near - d);
      const hi = Math.min(1, near + d);
      if (hi <= lo) return;
      const cuts = arc ? Math.min(64, Math.ceil(((hi - lo) * Math.sqrt(len2)) / (r * ARC_STEP))) : 1;
      charge(cuts);
      for (let k = 0; k < cuts; k++) {
        const a = local(translated(p, e, lo + ((hi - lo) * k) / cuts));
        const b = local(translated(p, e, lo + ((hi - lo) * (k + 1)) / cuts));
        const du = b.x - a.x;
        const dv = b.y - a.y;
        // A curved run that passes the far side of the centre wraps round.
        if (arc && Math.abs(du) > Math.PI * r) continue;
        let k0 = 0;
        let k1 = 1;
        const clip = (at: number, by: number, max: number) => {
          if (by === 0) {
            if (Math.abs(at) > max) k1 = -1;
            return;
          }
          const [x, y] = [(-max - at) / by, (max - at) / by];
          k0 = Math.max(k0, Math.min(x, y));
          k1 = Math.min(k1, Math.max(x, y));
        };
        clip(a.x, du, half);
        clip(a.y, dv, band);
        if ((k1 - k0) * Math.abs(du) <= VERTEX_EPS) continue;
        const m = dv / du;
        const [x, y] = [a.x + du * k0, a.x + du * k1];
        own.push({ lo: Math.min(x, y), hi: Math.max(x, y), v: a.y - m * a.x, m, plus: du * turn > 0 });
      }
    });
    if (own.length > 0)
      out.set(
        id,
        own.sort((a, b) => a.lo - b.lo),
      );
  }
  return out;
}

/**
 * Where the line `u` out of the wall first meets the room's floor on each side, `[minus, plus]`, as a depth;
 * below 0 for a floor drawn over the wall's line, `Infinity` for none. `open` holds the stretches over `u`.
 * The two nearest outline crossings each way settle it: a floor over the line lies on the side it reaches
 * farther into, and the next floor beyond it is that room's first on the other side.
 */
function firstDepths(open: readonly Stretch[], u: number): [number, number] {
  const below = [-Infinity, -Infinity];
  const above = [Infinity, Infinity];
  // Is the wall's line on the floor here, as its nearest crossing below says, or else the one above?
  let over: boolean | undefined;
  let under = false;
  for (const x of open) {
    const v = x.v + x.m * u;
    if (v <= 0) {
      if (v > below[0]!) {
        below[1] = below[0]!;
        below[0] = v;
        over = x.plus;
      } else if (v > below[1]!) below[1] = v;
    } else if (v < above[0]!) {
      above[1] = above[0]!;
      above[0] = v;
      under = !x.plus;
    } else if (v < above[1]!) above[1] = v;
  }
  if (!(over ?? under)) return [-below[0]!, above[0]!];
  return below[0]! + above[0]! >= 0 ? [-below[1]!, below[0]!] : [-above[0]!, above[1]!];
}

/** The floors along each side of a pane's wall, `[minus, plus]` ({@link wallFaceProbes}): each room's length
 *  (mm) of the clear span over which its floor is the first one beyond the wall. */
export type Frontage = [Map<string, number>, Map<string, number>];

const frontages = new WeakMap<HostedPoint, { rooms: ReadonlyMap<string, RoomBox>; tol: number; read: Frontage }>();

/**
 * Which floors a window really looks onto, read along its clear span rather than at its centre. The
 * centre's edge test alone reaches one tolerance past the end of a room, so it hands a window to the room on
 * the other side of a partition. A floor behind another, as seen from the wall, has no frontage either.
 *
 * Between two consecutive ends of the {@link stretches} no room's outline starts or stops, so one line out of
 * the wall ({@link firstDepths}) speaks for the whole of it.
 */
export function frontage(c: Pane, rooms: ReadonlyMap<string, RoomBox>, tol: number): Frontage {
  const kept = frontages.get(c);
  if (kept && kept.rooms === rooms && kept.tol === tol) return kept.read;
  const read: Frontage = [new Map(), new Map()];
  if (!c.host || !isOnHost(c)) return read;
  const all = stretches(c, c.host, rooms, tol);
  const ends = [...new Set([...all.values()].flatMap((own) => own.flatMap((x) => [x.lo, x.hi])))].sort((a, b) => a - b);
  const queue = [...all].map(([id, own]) => ({ id, own, next: 0, open: [] as Stretch[], at: [0, 0] as number[] }));
  queue.sort((a, b) => a.own[0]!.lo - b.own[0]!.lo);
  let live: typeof queue = [];
  let entering = 0;
  for (let i = 1; i < ends.length; i++) {
    const a = ends[i - 1]!;
    const b = ends[i]!;
    if (b - a <= VERTEX_EPS) continue;
    const mid = (a + b) / 2;
    while (entering < queue.length && queue[entering]!.own[0]!.lo < mid) live.push(queue[entering++]!);
    const first = [Infinity, Infinity];
    let reads = live.length;
    for (const x of live) {
      while (x.next < x.own.length && x.own[x.next]!.lo < mid) x.open.push(x.own[x.next++]!);
      x.open = x.open.filter((y) => y.hi > mid);
      reads += x.open.length;
      x.at = firstDepths(x.open, mid);
      first[0] = Math.min(first[0]!, x.at[0]!);
      first[1] = Math.min(first[1]!, x.at[1]!);
    }
    charge(reads);
    for (const { id, at } of live)
      for (const side of [0, 1] as const) {
        // Floors drawn to the two faces of one thin partition differ by rounding at most.
        if (at[side]! === Infinity || at[side]! > Math.max(0, first[side]!) + 1) continue;
        read[side].set(id, (read[side].get(id) ?? 0) + b - a);
      }
    live = live.filter((x) => x.open.length > 0 || x.next < x.own.length);
  }
  frontages.set(c, { rooms, tol, read });
  return read;
}

/** Does the pane serve this room: does its centre reach the room's edge, and the room front its clear span? A
 *  pane that is on no wall has no span to read and keeps the edge alone. */
export const fronts = (c: Pane, id: string, rooms: Map<string, RoomBox>, tol: number): boolean =>
  openingContact(c, rooms.get(id)!, rooms, tol) !== undefined &&
  (!isOnHost(c) || frontage(c, rooms, tol).some((side) => side.has(id)));

/** Every room a window serves, in room order: the rooms it {@link fronts}, or else the one the shape of an
 *  arc gives it ({@link arcWindowRoom}). `segs` is read only for the latter. */
export function roomsOfWindow(
  w: Pane & { host: WallSegment | null },
  rooms: Map<string, RoomBox>,
  tol: number,
  segs: () => readonly WallSegment[],
  pay?: (reads: number) => void,
): { ids: string[]; edge: boolean } {
  const ids = [...rooms.keys()].filter((id) => fronts(w, id, rooms, tol));
  if (ids.length > 0 || !w.host?.arc) return { ids, edge: true };
  const id = arcWindowRoom({ at: w.at, width: w.width, host: w.host }, rooms, tol, segs(), pay);
  return { ids: id === null ? [] : [id], edge: false };
}

/** The one room `describe().windows[].room` names: of the rooms the window serves, an indoor one before one
 *  `outdoors`, then those within a millimetre of the longest frontage, then one that reaches the wall's
 *  centreline, then the first id. Each step narrows the whole set, so the order the rooms are written in
 *  never decides: compared two at a time, "within a millimetre" is no order. */
export function mainRoom(
  w: Pane,
  ids: readonly string[],
  rooms: Map<string, RoomBox>,
  tol: number,
  outdoors: (id: string) => boolean = () => false,
): string | undefined {
  if (ids.length < 2) return ids[0];
  const some = (from: readonly string[], keep: (id: string) => boolean) => {
    const kept = from.filter(keep);
    return kept.length > 0 ? kept : from;
  };
  const indoor = some(ids, (id) => !outdoors(id));
  const read = frontage(w, rooms, tol);
  const mm = new Map(indoor.map((id) => [id, Math.max(read[0].get(id) ?? 0, read[1].get(id) ?? 0)]));
  const longest = indoor.reduce((n, id) => Math.max(n, mm.get(id)!), 0);
  const level = indoor.filter((id) => longest - mm.get(id)! <= 1);
  return some(level, (id) => pointOnRoomEdge(w.at, rooms.get(id)!, tol)).reduce((a, b) => (b < a ? b : a));
}
