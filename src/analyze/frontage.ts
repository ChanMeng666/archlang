/**
 * Which floors a window looks onto, and the one room it names, for `describe()`, `lint()` and the opening schedule.
 * Apart from `./connector-facts.ts`, which the schedule's renderer does not need: it loads with a first use.
 */
import { pointAt, translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { normal, segmentDirAt } from "../geometry.js";
import { ARC_STEP_DEG } from "../geometry/arc.js";
import { dot2 } from "../geometry/intersect.js";
import { polygonSignedArea2, VERTEX_EPS } from "../geometry/polygon.js";
import { type AccessConnector, isOnHost, JAMB_PROBE_INSET_MM, openingFloors, openingReach } from "./connectors.js";
import { charge } from "./ring-charge.js";
import type { RoomBox } from "./rooms.js";
import { pointOnRoomEdge, roomRing } from "./rooms.js";

export type HostedPoint = Pick<AccessConnector, "at" | "host">;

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

/** A stretch of the clear span, mm along the host from the opening's centre, and the room first beyond it. */
export interface FrontSpan {
  id: string;
  lo: number;
  hi: number;
}
interface Read {
  rooms: ReadonlyMap<string, RoomBox>;
  tol: number;
  read: Frontage;
  spans: [FrontSpan[], FrontSpan[]];
}

const frontages = new WeakMap<HostedPoint, Read>();

/**
 * Which floors a window really looks onto, read along its clear span rather than at its centre. The
 * centre's edge test alone reaches one tolerance past the end of a room, so it hands a window to the room on
 * the other side of a partition. A floor behind another, as seen from the wall, has no frontage either.
 *
 * Between two consecutive ends of the {@link stretches} no room's outline starts or stops, so one line out of
 * the wall ({@link firstDepths}) speaks for the whole of it.
 */
export const frontage = (c: Pane, rooms: ReadonlyMap<string, RoomBox>, tol: number): Frontage =>
  readFrontage(c, rooms, tol).read;

/** The same reading as the stretches themselves, `[minus, plus]`, for a caller that has more to lay over them. */
export const frontSpans = (c: Pane, rooms: ReadonlyMap<string, RoomBox>, tol: number): Read["spans"] =>
  readFrontage(c, rooms, tol).spans;

function readFrontage(c: Pane, rooms: ReadonlyMap<string, RoomBox>, tol: number): Read {
  const kept = frontages.get(c);
  if (kept && kept.rooms === rooms && kept.tol === tol) return kept;
  const read: Frontage = [new Map(), new Map()];
  const made: Read = { rooms, tol, read, spans: [[], []] };
  if (!c.host || !isOnHost(c)) return made;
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
        made.spans[side].push({ id, lo: a, hi: b });
      }
    live = live.filter((x) => x.open.length > 0 || x.next < x.own.length);
  }
  frontages.set(c, made);
  return made;
}

/** Does the pane serve this room: does its centre reach the room's edge, and the room front its clear span? A
 *  pane that is on no wall has no span to read and keeps the edge alone. */
export const fronts = (c: Pane, id: string, rooms: Map<string, RoomBox>, tol: number): boolean =>
  openingContact(c, rooms.get(id)!, rooms, tol) !== undefined &&
  (!isOnHost(c) || frontage(c, rooms, tol).some((side) => side.has(id)));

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
