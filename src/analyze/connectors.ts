/**
 * Connector (door / opening / window) helpers of the analysis layer: which rooms a
 * connector joins, the wall faces it opens onto, and which room a window serves.
 *
 * Invariant: imports no value from `ir.ts`, `parser.ts` or `analyze.ts` (types only), so
 * the opening schedule can read these without a runtime import cycle
 * (`test/no-value-cycles.test.ts`). Pure and deterministic; charges the step meter: none.
 * `analyze.ts` re-exports everything here, so existing importers are untouched.
 */

import type { Point } from "../ast.js";
import type { RDoor } from "../ir.js";
import { distPointToWallSegment, onWallReach, wallFaceProbes, type WallSegment } from "../geometry.js";
import { polygonEdges, VERTEX_EPS } from "../geometry/polygon.js";
import { arcLength, arcParamAt, arcPointAt, distPointToArc } from "../geometry/arc.js";
import type { RoomBox } from "./rooms.js";
import { edgeRoomPoints, edgeRoomProbes } from "../vertical.js";
import { doorConnections, EXTERIOR_NODE, pointInRoomBox, pointOnRoomEdge, roomRing, roomsAtPoint } from "./rooms.js";

export { EXTERIOR_NODE };

/**
 * Default mm subtracted from a door's *nominal* width to estimate its *clear*
 * opening (leaf thickness, stop, frame projection). A coarse advisory assumption —
 * a real clear width depends on door type and hardware, which ArchLang doesn't model
 * yet — so the access graph exposes BOTH the nominal and the estimate.
 */
export const DEFAULT_CLEAR_ALLOWANCE_MM = 60;

/**
 * What a connector with three or more rooms at its point joins. The point is on
 * several room edges, so the edge-touch test alone does not say which two rooms it
 * connects.
 *
 *  - `"probe"` asks the connector's HOST WALL: one wall thickness either side of its
 *    centreline ({@link wallFaceProbes}), which room's floor holds the probe point
 *    ({@link pointInRoomBox}, shape-aware)? A probe on no floor gives {@link EXTERIOR_NODE}
 *    when the host is an exterior wall. When both faces resolve, to two different
 *    spaces, the connector joins exactly those. When either face cannot be decided —
 *    the probe lies on a room boundary (in two floors at once), or in no floor behind a
 *    non-exterior host — the edge is `ambiguous` and joins nothing. Every surface uses
 *    it: `describe().access`, Plan JSON, circulation, lint reachability,
 *    `suggestTopology` and the intent channel's `reachable`
 *    (`test/access-policy.test.ts` is the agreement law).
 *  - `"drop"` joins nothing: every such connector is `ambiguous`. The reference the
 *    probe degrades to when it cannot decide.
 *
 * A connector touching two rooms or fewer is never `ambiguous` and is answered the same
 * under either policy: by its host wall's two faces when it has a host
 * ({@link connectorConnection}), else by {@link doorConnections}.
 */
export type AmbiguityPolicy = "probe" | "drop";

/** What {@link connectorEdges} reads off a door or cased opening. `RDoor` and
 *  `ROpening` satisfy it as they are. */
export interface AccessConnector {
  id: string;
  at: Point;
  width: number;
  host: (Pick<WallSegment, "a" | "b" | "arc" | "thickness"> & { category: string; wallId: string }) | null;
  kind: "door" | "opening";
  /** A door's kind when it is not hinged ({@link RDoor.doorKind}); a `double` or
   *  `glazed_sliding` door passes through one leaf (`activeLeafWidth`). */
  doorKind?: string;
  /** The stair landing a door stands on, and the foot of that stair: the door opens into the room the
   *  stair climbs from, not the one drawn beside it ({@link landingConnection}). */
  on?: { stair: string; landing: number };
  _foot?: RDoor["_foot"];
  /** A run a demolished wall leaves open (`openRunsOf`), and the two rooms it was found to join, which
   *  {@link connectorConnection} answers with. On a curve it can be the whole arc, so its faces are
   *  probed along the curve rather than from jamb to centre to jamb ({@link connectorFaces}). */
  openRun?: { between: [string, string] };
}

/**
 * How far (mm) a connector's jamb probes stand inside each end of its opening, along the
 * host run: `min(JAMB_PROBE_INSET_MM, width / 4)`. 50 mm is half the thinnest partition
 * the examples draw, so a partition whose FACE meets a jamb (the honest way to hang a door
 * beside a T) is not read as running into the opening, while one whose centreline is any
 * further inside is. The quarter-width cap keeps a very narrow connector's probes apart.
 */
export const JAMB_PROBE_INSET_MM = 50;

/** The angle (radians) between two probes along a curved open run: half a room ring's 7.5° chord. */
const OPEN_RUN_PROBE_RAD = Math.PI / 48;

/** What one side of a connector's host wall holds, probed one wall thickness from the
 *  host's CENTRELINE ({@link wallFaceProbes}) — half a thickness past that face. Exported
 *  for `W_CONNECTOR_AMBIGUOUS`, which names the rooms on each side from this reading. */
export interface FaceReading {
  /** Rooms whose floor holds the CENTRE probe (closed bounds), in `roomRects` order. */
  holders: string[];
  /** Every room covering a positive length (mm) of the face's clear span — the path
   *  jamb probe → centre probe → jamb probe — in `roomRects` order. */
  cover: Array<{ id: string; mm: number }>;
}

/**
 * Length (mm) of the polyline `path` lying on the room's floor, from the shape: each leg
 * is cut at every crossing with the room's ring (and at the ring's vertices where an edge
 * runs along it), and each piece counts when its midpoint is on the floor
 * ({@link pointInRoomBox}, closed bounds). Exact for any simple ring; never a bounding box.
 */
export function pathLengthInRoom(path: readonly Point[], box: RoomBox, pay?: (reads: number) => void): number {
  const ring = roomRing(box);
  let total = 0;
  for (let k = 0; k + 1 < path.length; k++) {
    const p = path[k]!;
    const q = path[k + 1]!;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) continue;
    pay?.(2 * ring.length);
    const cuts = [0, 1];
    for (const [u, v] of polygonEdges(ring)) {
      const ex = v.x - u.x;
      const ey = v.y - u.y;
      const wx = u.x - p.x;
      const wy = u.y - p.y;
      const den = dx * ey - dy * ex;
      if (den !== 0) {
        const t = (wx * ey - wy * ex) / den;
        const s = (wx * dy - wy * dx) / den;
        if (t > 0 && t < 1 && s >= 0 && s <= 1) cuts.push(t);
      } else if (wx * dy - wy * dx === 0) {
        // Collinear with the leg: its two ends are where the floor may start or stop.
        for (const e of [u, v]) {
          const t = ((e.x - p.x) * dx + (e.y - p.y) * dy) / len2;
          if (t > 0 && t < 1) cuts.push(t);
        }
      }
    }
    cuts.sort((a, b) => a - b);
    pay?.(cuts.length * ring.length);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const t0 = cuts[i]!;
      const t1 = cuts[i + 1]!;
      if (t1 <= t0) continue;
      const tm = (t0 + t1) / 2;
      if (pointInRoomBox({ x: p.x + dx * tm, y: p.y + dy * tm }, box)) total += (t1 - t0) * Math.sqrt(len2);
    }
  }
  return total;
}

/** The point `along` mm from `at` along the host run: on the arc itself for a curved host
 *  (clamped to its ends), along the chord direction for a straight one. */
export function alongHost(host: NonNullable<AccessConnector["host"]>, at: Point, along: number): Point {
  if (host.arc) {
    const total = arcLength(host.arc);
    const t = total === 0 ? 0 : Math.min(1, Math.max(0, arcParamAt(host.arc, at) + along / total));
    return arcPointAt(host.arc, t);
  }
  const ux = host.b.x - host.a.x;
  const uy = host.b.y - host.a.y;
  const l = Math.hypot(ux, uy) || 1;
  return { x: at.x + (ux / l) * along, y: at.y + (uy / l) * along };
}

/**
 * The two sides of a connector's host wall, `[minus, plus]` ({@link wallFaceProbes}),
 * each probed one wall thickness from the host's centreline (half a thickness past the
 * face) at the centre and a little inside both jambs ({@link JAMB_PROBE_INSET_MM}). `null`
 * for a connector with no host.
 *
 * A room whose bounding box, grown by the host's thickness, misses the probe path's box is
 * skipped before its shape is asked: a room's box holds its whole floor, so this only
 * FILTERS candidates — every answer still comes from the shape. `pay` is told of the reads of each
 * room, and of each ring, before they are made.
 */
export function connectorFaces(
  c: Pick<AccessConnector, "at" | "host"> & { width?: number; openRun?: unknown },
  roomRects: Map<string, RoomBox>,
  pay?: (reads: number) => void,
): [FaceReading, FaceReading] | null {
  const host = c.host;
  if (!host) return null;
  const dist = Math.max(host.thickness, 1);
  const width = c.width ?? 0;
  const half = Math.max(0, width / 2 - Math.min(JAMB_PROBE_INSET_MM, width / 4));
  const centre = wallFaceProbes(host, c.at, dist);
  // How many probes stand between the centre and each jamb, the jamb included: one, or on a curved
  // open run as many as keep a leg between two of them on its own side of the curve.
  const legs = c.openRun && host.arc ? Math.max(1, Math.ceil(half / host.arc.r / OPEN_RUN_PROBE_RAD)) : 1;
  const probes: Array<{ minus: Point; plus: Point }> = [];
  for (let i = -legs; i <= legs; i++)
    probes.push(i === 0 ? centre : wallFaceProbes(host, alongHost(host, c.at, (half * i) / legs), dist));
  const read = (side: "minus" | "plus"): FaceReading => {
    const mid = centre[side];
    const path = probes.map((p) => p[side]);
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of path) {
      x0 = Math.min(x0, p.x - dist);
      x1 = Math.max(x1, p.x + dist);
      y0 = Math.min(y0, p.y - dist);
      y1 = Math.max(y1, p.y + dist);
    }
    const holders: string[] = [];
    const cover: FaceReading["cover"] = [];
    pay?.(2 * roomRects.size + path.length);
    for (const [id, box] of roomRects) {
      if (box.x > x1 || box.x + box.w < x0 || box.y > y1 || box.y + box.h < y0) continue;
      pay?.(roomRing(box).length);
      if (pointInRoomBox(mid, box)) holders.push(id);
      const mm = pathLengthInRoom(path, box, pay);
      if (mm > 0) cover.push({ id, mm });
    }
    return { holders, cover };
  };
  return [read("minus"), read("plus")];
}

/** The pair `a`/`b` in `roomRects` order with {@link EXTERIOR_NODE} first — the order
 *  {@link doorConnections} uses — so it depends on no page direction. */
export function orderedPair(a: string, b: string, roomRects: Map<string, RoomBox>): [string, string] {
  const order = [EXTERIOR_NODE, ...roomRects.keys()];
  return order.indexOf(a) <= order.indexOf(b) ? [a, b] : [b, a];
}

/**
 * The two spaces a connector touching 3+ rooms joins under the `"probe"`
 * {@link AmbiguityPolicy}, or `null` when the probe cannot decide: a centre probe on a
 * room boundary, or on no floor behind a non-exterior host, decides nothing. Off the
 * floor behind an exterior host the result is {@link EXTERIOR_NODE}, distinct from every room.
 */
function probeConnection(
  faces: [FaceReading, FaceReading],
  hostCategory: string,
  roomRects: Map<string, RoomBox>,
): [string, string] | null {
  const face = (f: FaceReading): string | null => {
    if (f.holders.length === 1) return f.holders[0]!;
    if (f.holders.length === 0 && hostCategory === "exterior") return EXTERIOR_NODE;
    return null; // on a room boundary, or in no floor behind an interior wall
  };
  const a = face(faces[0]);
  const b = face(faces[1]);
  if (a === null || b === null || a === b) return null;
  return orderedPair(a, b, roomRects);
}

/**
 * The two spaces a hosted connector touching ≤2 rooms joins, read off its host wall's
 * faces, or `null` when they do not name two different spaces. A face whose centre probe
 * is on one floor names that room. Off the floor it gives {@link EXTERIOR_NODE} behind an
 * exterior host, otherwise no answer. On a shared boundary it gives the room covering
 * more of that face's clear span — a measured length, ties to `roomRects` order.
 *
 * A face's room counts only when the connector's point `touches` it
 * ({@link EXTERIOR_NODE} always counts). The probe stands half a thickness past the face, so behind a
 * thick wall and a room shallower than that it lands in the room beyond, which the
 * connector does not open into; such a face decides nothing. A run a demolished wall leaves open is read here too
 * (`src/analyze/demolished-runs.ts`), which asks more of it first: one room alone on each face.
 */
export function faceConnection(
  faces: [FaceReading, FaceReading],
  hostCategory: string,
  touches: (id: string) => boolean,
  roomRects: Map<string, RoomBox>,
): [string, string] | null {
  const off = hostCategory === "exterior" ? EXTERIOR_NODE : undefined;
  const rooms = faces.map(roomOfFace);
  const [a, b] = [rooms[0] ?? off, rooms[1] ?? off];
  if (a === undefined || b === undefined || a === b) return null;
  if (rooms.some((id) => id !== undefined && !touches(id))) return null;
  return orderedPair(a, b, roomRects);
}

/**
 * What a door on a stair landing joins: the room the stair climbs from ({@link footRoom}) and the
 * space on the wall's far side. The room drawn under the landing lies below the threshold and is not
 * entered by it, so neither that face's rooms nor a partition under it count. A stair that climbs from
 * no room leaves the far side alone.
 */
function landingConnection(
  c: Pick<AccessConnector, "at" | "host"> & { width?: number },
  foot: StairFoot,
  roomRects: Map<string, RoomBox>,
  touching: readonly string[],
): { between: string[]; ambiguous: boolean; straddles?: string[] } {
  const room = footRoom(foot, roomRects);
  const faces = connectorFaces(c, roomRects);
  let far: string | undefined;
  let straddles: string[] | undefined;
  if (c.host && faces) {
    const face = faces[landingOnPlus(c.at, c.host, foot) ? 0 : 1];
    const best = roomOfFace(face);
    if (best !== undefined && touching.includes(best)) far = best;
    else if (c.host.category === "exterior") far = EXTERIOR_NODE;
    straddles = straddledRooms([face], roomRects);
  }
  const ends = [...new Set([far, room])].filter((x): x is string => x !== undefined);
  return {
    between: ends.length === 2 ? orderedPair(ends[0]!, ends[1]!, roomRects) : ends,
    ambiguous: false,
    ...(straddles ? { straddles } : {}),
  };
}

type StairFoot = NonNullable<AccessConnector["_foot"]>;

/** Is the landing a door stands on at the `plus` face of its wall ({@link wallFaceProbes})? */
function landingOnPlus(at: Point, host: NonNullable<AccessConnector["host"]>, { landing }: StairFoot): boolean {
  const { n } = wallFaceProbes(host, at, 1);
  return (landing.x - at.x) * n.x + (landing.y - at.y) * n.y > 0;
}

/**
 * The point just outside connector `c` and the unit direction outward: one host-wall thickness off
 * the wall's centreline at the connector's centre, on the face with no floor (`onFloor`). A door on a
 * stair landing leaves by the face away from the landing, whether or not a room is drawn under it.
 * `null` when the outward side cannot be told (floor on both faces, or on neither; floor behind a
 * landing door's wall) or `c` has no host. The one answer behind the water, balcony, roof and street
 * probes.
 */
export function outwardProbe(
  c: Pick<AccessConnector, "host" | "at" | "_foot">,
  onFloor: (p: Point) => boolean,
): { p: Point; n: Point } | null {
  if (!c.host) return null;
  const { n, plus, minus } = wallFaceProbes(c.host, c.at, Math.max(c.host.thickness, 1));
  const onPlus = onFloor(plus);
  const onMinus = onFloor(minus);
  const inPlus = c._foot ? landingOnPlus(c.at, c.host, c._foot) : onPlus;
  if (c._foot ? (inPlus ? onMinus : onPlus) : onPlus === onMinus) return null;
  return inPlus ? { p: minus, n: { x: -n.x, y: -n.y } } : { p: plus, n };
}

/** The room a stair's first flight is climbed from: the room at its foot edge, read where
 *  `roomOfVertical` reads the room a stair is boarded in (`roomAtEdge`, `src/vertical-links.ts`): beyond
 *  the edge, or on the flight's own side of it where a solid wall stands across it (`_foot.walled`,
 *  which the resolver sets with the storey's walls in hand), then over the flight's centre. */
export function footRoom(
  { at, size, edge, walled }: StairFoot,
  roomRects: ReadonlyMap<string, RoomBox>,
): string | undefined {
  for (const p of edgeRoomPoints(edgeRoomProbes({ at, size }, edge), walled)) {
    const hit = [...roomRects].find(([, box]) => pointInRoomBox(p, box));
    if (hit) return hit[0];
  }
  return undefined;
}

/** The room a face's centre probe is on, the one covering most of the clear span where a boundary two
 *  floors share is there (ties to `roomRects` order), or `undefined` on no floor. */
export function roomOfFace(f: FaceReading): string | undefined {
  const mm = (id: string): number => f.cover.find((x) => x.id === id)?.mm ?? 0;
  return f.holders.reduce<string | undefined>((a, b) => (a === undefined || mm(b) > mm(a) ? b : a), undefined);
}

/**
 * Every room a face's clear span covers, over each face that covers more than one, in
 * `roomRects` order — or `undefined` when no face does. Never suppressed for equalling
 * `between`: a wall running into the opening is the fact, whichever rooms it divides.
 */
function straddledRooms(faces: readonly FaceReading[], roomRects: Map<string, RoomBox>): string[] | undefined {
  const covered = new Set<string>();
  for (const f of faces) if (f.cover.length > 1) for (const x of f.cover) covered.add(x.id);
  if (covered.size === 0) return undefined;
  return [...roomRects.keys()].filter((id) => covered.has(id));
}

/**
 * The spaces one connector joins, whether it is `ambiguous`, and the rooms its opening
 * `straddles` — the ONE answer every access surface reads (`describe().doors[]`/
 * `openings[]` `between`, `describe().access`, circulation, lint reachability,
 * `suggestTopology`).
 *
 *  - A run a demolished wall leaves open: the two rooms it was found by.
 *  - A door on a stair landing: {@link landingConnection}.
 *  - No host wall: {@link doorConnections}, `ambiguous` when 3+ rooms touch its point.
 *  - A host, ≤2 rooms touching: the room on each face of the host wall
 *    ({@link faceConnection}) — never the centre point's edge touch alone, which hands an
 *    exterior door on a T-junction or beside a partition's end to the two rooms inside.
 *    A face's room counts only if the point touches it. When the faces do not name two
 *    different spaces, {@link doorConnections}' answer.
 *  - A host, 3+ rooms touching at the original tolerance: resolved by `policy` ({@link AmbiguityPolicy}); when that
 *    cannot decide it keeps {@link doorConnections}' pair for display and is `ambiguous`.
 *
 * `straddles` ({@link AccessEdge.straddles}) is present only for a hosted connector whose
 * clear span on a face covers more than one room.
 */
export function connectorConnection(
  c: Pick<AccessConnector, "at" | "host" | "_foot" | "openRun"> & { width?: number },
  roomRects: Map<string, RoomBox>,
  tol: number,
  policy: AmbiguityPolicy = "probe",
): { between: string[]; ambiguous: boolean; straddles?: string[] } {
  if (c.openRun) return { between: [...c.openRun.between], ambiguous: false };
  if (c._foot) return landingConnection(c, c._foot, roomRects, roomsAtPoint(c.at, roomRects, openingReach(c, tol)));
  // Count contacts at the original tolerance. A third edge within half a thick wall
  // must not send an otherwise decided pair through the ambiguity policy.
  const { touching, reached } = roomsAtOpening(c, roomRects, tol);
  const faces = connectorFaces(c, roomRects);
  const hostCategory = c.host?.category ?? "";
  // A connector that is not ON its host — a free `door at` far from every wall is still
  // given the nearest segment — has no faces of its own: it keeps the edge-touch answer and
  // straddles nothing. (The 3+-room policy probes it as it always has.)
  const onHost = isOnHost(c);
  let between: string[];
  let ambiguous = false;
  if (touching.length < 3) {
    // Only extend a missing contact. Keep the edge fallback for a shallow room:
    // the full-thickness probe can land a whole room beyond the actual face.
    between =
      (faces && onHost && faceConnection(faces, hostCategory, (id) => reached.includes(id), roomRects)) ||
      doorConnections(c, roomRects, tol, touching.length < 2 ? reached : touching);
  } else {
    const probed = faces && policy === "probe" ? probeConnection(faces, hostCategory, roomRects) : null;
    between = probed ?? doorConnections(c, roomRects, tol, touching);
    ambiguous = probed === null;
  }
  const straddles = faces && onHost ? straddledRooms(faces, roomRects) : undefined;
  return straddles ? { between, ambiguous, straddles } : { between, ambiguous };
}

/** Is the connector ON its host wall? A free `door at` far from every wall is still given the
 *  nearest segment. The tolerance is `hostInfoForWalls`' own on-wall test. */
export function isOnHost(c: Pick<AccessConnector, "at" | "host">): boolean {
  return c.host !== null && distPointToWallSegment(c.at, c.host) <= onWallReach(c.host.thickness);
}

/** An opening can reach a room drawn to its host's face. A nearest segment assigned
 *  to a distant free opening gives it no extra reach. Room adjacency keeps its own tolerance. */
export function openingReach(c: Pick<AccessConnector, "at" | "host">, tol: number): number {
  const half = (c.host?.thickness ?? 0) / 2;
  return half > tol && isOnHost(c) ? half : tol;
}

type HostedPoint = Pick<AccessConnector, "at" | "host">;
type OpenSides = { tol: number; plus: boolean; minus: boolean };

// The per-room checks ask about the same wall faces once per room. Remember
// just two flags per opening on this storey, never a room-by-opening table.
const sides = new WeakMap<Map<string, RoomBox>, WeakMap<HostedPoint, OpenSides>>();

/** Stop at the first floor. The full-thickness probe may have stepped clean
 *  over a shallow room drawn to the centreline into the room beyond it. */
function openSides(c: HostedPoint, rooms: Map<string, RoomBox>, tol: number): OpenSides {
  let memo = sides.get(rooms);
  if (!memo) {
    memo = new WeakMap();
    sides.set(rooms, memo);
  }
  const known = memo.get(c);
  if (known?.tol === tol) return known;
  const probe = wallFaceProbes(c.host!, c.at, tol);
  const open = { tol, plus: true, minus: true };
  for (const box of rooms.values()) {
    if (open.plus && pointInRoomBox(probe.plus, box)) open.plus = false;
    if (open.minus && pointInRoomBox(probe.minus, box)) open.minus = false;
    if (!open.plus && !open.minus) break;
  }
  memo.set(c, open);
  return open;
}

/** Keep the usual edge test first. Spend any extra reach across the wall only:
 *  moving the test point along the normal keeps a neighbouring room along the run
 *  out of reach. The clearance grid uses the same point and its usual search radius. */
export function openingContact(
  c: HostedPoint,
  box: RoomBox,
  rooms: Map<string, RoomBox>,
  tol: number,
): Point | undefined {
  if (pointOnRoomEdge(c.at, box, tol)) return c.at;
  const { at, host } = c;
  if (!host || host.thickness < 2 * tol) return undefined;
  // Reject distant boxes before computing the normal or walking another ring.
  const d = host.thickness;
  if (at.x < box.x - d || at.x > box.x + box.w + d || at.y < box.y - d || at.y > box.y + box.h + d) return undefined;
  const extra = openingReach(c, tol) - tol;
  if (extra === 0 && (!box.edges || !isOnHost(c))) return undefined;
  const { plus, minus } = wallFaceProbes(host, at, extra);
  // At a face even the sag of a single chord matters. Use the authored curve here.
  const atEdge = (p: Point): boolean =>
    box.edges
      ? box.edges.some(
          (e) => (e.t === "arc" ? distPointToArc(p, e.arc) : distPointToWallSegment(p, e)) <= tol + VERTEX_EPS,
        )
      : pointOnRoomEdge(p, box, tol + VERTEX_EPS);
  if (atEdge(plus) && openSides(c, rooms, tol).plus) return plus;
  if (atEdge(minus) && openSides(c, rooms, tol).minus) return minus;
  return undefined;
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
