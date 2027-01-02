/**
 * Connector (door / opening / window) helpers of the analysis layer: which rooms a
 * connector joins, the wall faces it opens onto, and which room a window serves.
 *
 * Invariant: imports no value from `ir.ts`, `parser.ts` or `analyze.ts` (types only), so
 * the opening schedule can read these without a runtime import cycle
 * (`test/no-value-cycles.test.ts`). Pure and deterministic; charges the step meter: none.
 * `analyze.ts` re-exports everything here, so existing importers are untouched.
 */

import { translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import type { RDoor } from "../ir.js";
import {
  distPointToSegment,
  distPointToWallSegment,
  emptyBounds,
  extendBounds,
  mul,
  normal,
  onWallReach,
  segmentDirAt,
  sub,
  unit,
  wallFaceProbes,
  type WallSegment,
} from "../geometry.js";
import { polygonEdges, VERTEX_EPS } from "../geometry/polygon.js";
import {
  type Arc,
  arcContainsRay,
  arcExtremes,
  arcLength,
  arcOffset,
  arcParamAt,
  arcPointAt,
  distPointToArc,
} from "../geometry/arc.js";
import { cross2, dot2, lineCircleParams, lineLineParams, subArc } from "../geometry/intersect.js";
import { type Edge, loopWinding } from "../geometry/band.js";
import { crossPoints } from "../geometry/joinery.js";
import type { RoomBox } from "./rooms.js";
import { edgeRoomPoints, edgeRoomProbes } from "../vertical.js";
import {
  DEFAULT_TOL,
  doorConnections,
  EXTERIOR_NODE,
  floorEdges,
  pointInRoomBox,
  roomRing,
  roomsAtPoint,
  wallReach,
} from "./rooms.js";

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
 *  - `"probe"` asks the connector's HOST WALL: which room lies on each side
 *    of its centreline at the probe point ({@link wallFaceProbes}, {@link pointInRoomBox})?
 *    A missed probe can still identify one end contact on a thick wall
 *    ({@link faceConnection}). An empty side of an exterior wall gives {@link EXTERIOR_NODE}.
 *    When the faces resolve to two different spaces, the connector joins them. When either face cannot be decided —
 *    the probe lies on a room boundary (in two floors at once), or in no floor behind a
 *    non-exterior host — the edge is `ambiguous` and joins nothing. Every surface uses
 *    it: `describe().access`, Plan JSON, circulation, lint reachability,
 *    `suggestTopology` and the intent channel's `reachable`
 *    (`test/access-policy.test.ts` is the agreement law).
 *  - `"drop"` joins nothing: every such connector is `ambiguous`. The reference the
 *    probe degrades to when it cannot decide.
 *
 * With two or fewer contacts both policies read the two faces. On a thick
 * wall a centre in a gap splitting a face cannot decide the connection.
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
  /** A door's kind when it is not hinged ({@link RDoor.doorKind}); a `double`,
   *  `sliding` or `glazed_sliding` door passes through one leaf (`activeLeafWidth`). */
  doorKind?: string;
  /** The sizes a door writes of its own ({@link RDoor.leaf}, {@link RDoor.clearOpening}). */
  leaf?: number;
  clearOpening?: number;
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

/** What one side of a connector's host wall holds at {@link faceProbe} distance. Exported
 *  for `W_CONNECTOR_AMBIGUOUS`, which names the rooms on each side from this reading. */
export interface FaceReading {
  /** True arc lengths can differ by a few ulps on a shared radius. */
  curved?: true;
  /** Rooms whose floor holds the CENTRE probe (closed bounds), in `roomRects` order. */
  holders: string[];
  /** Every room covering a positive length (mm) of the face's clear span — the path
   *  jamb probe → centre probe → jamb probe — in `roomRects` order. */
  cover: Array<{ id: string; mm: number }>;
}

/** The crossings split a line or an arc into spans with constant floor membership.
 * Add to the running length in path order, including across consecutive legs. */
function coveredLength(cuts: number[], length: number, inside: (t: number) => boolean, total = 0): number {
  cuts.sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1]!;
    const b = cuts[i]!;
    if (b > a && inside((a + b) / 2)) total += (b - a) * length;
  }
  return total;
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
    const leg = sub(path[k + 1]!, p);
    const len2 = dot2(leg, leg);
    if (len2 === 0) continue;
    pay?.(2 * ring.length);
    const cuts = [0, 1];
    for (const [u, v] of polygonEdges(ring)) {
      const edge = sub(v, u);
      const offset = sub(u, p);
      const den = cross2(leg, edge);
      const side = cross2(offset, leg);
      if (den !== 0) {
        const t = cross2(offset, edge) / den;
        const s = side / den;
        if (t > 0 && t < 1 && s >= 0 && s <= 1) cuts.push(t);
      } else if (side === 0) {
        // Collinear with the leg: its two ends are where the floor may start or stop.
        for (const e of [u, v]) {
          const t = dot2(sub(e, p), leg) / len2;
          if (t > 0 && t < 1) cuts.push(t);
        }
      }
    }
    pay?.(cuts.length * ring.length);
    total = coveredLength(cuts, Math.sqrt(len2), (t) => pointInRoomBox(translated(p, leg, t), box), total);
  }
  return total;
}

/** Parameter of a station on a wall arc, clipped to its ends. */
function arcStation(arc: Arc, at: Point, along: number): number {
  const len = arcLength(arc);
  return len === 0 ? 0 : Math.min(1, Math.max(0, arcParamAt(arc, at) + along / len));
}

/** The point `along` mm from `at` along the host run: on the arc itself for a curved host
 *  (clamped to its ends), along the chord direction for a straight one. */
export function alongHost(host: NonNullable<AccessConnector["host"]>, at: Point, along: number): Point {
  if (host.arc) return arcPointAt(host.arc, arcStation(host.arc, at, along));
  return translated(at, unit(sub(host.b, host.a)), along);
}

/** Only an opening on its wall can reach the two faces at the given tolerance. */
export function thickHost(c: HostedPoint, tol: number) {
  return c.host && c.host.thickness >= 2 * tol && isOnHost(c) ? c.host : null;
}

/** A full thickness can skip a shallow room. A near probe goes past the face by the same slack an opening
 * reaches it with ({@link openingReach}). Take both the distance and the
 * exact host arc from the same eligibility check, once for both faces. */
export function faceProbe(c: HostedPoint, tol: number | "beyond") {
  const host = tol === "beyond" ? null : thickHost(c, tol);
  const far = Math.max(c.host!.thickness, 1);
  return { dist: host ? host.thickness / 2 + 1 + slopeSlack(host) : far, arc: host?.arc, exact: !!host, far };
}

/**
 * A drawing counts floor at either distance independently on each side.
 * A swing needs one direction: keep a decisive near reading, otherwise
 * use the far pair. A schedule returns room order plus one, zero for no
 * floor. Direction does not establish contact across a gap.
 * `met` reads the same floor for a room drawn off the face its written lengths
 * meet (`src/written-faces.ts`): it stands beside the wall as one drawn there does.
 */
export function openingSides<T>(
  host: WallSegment,
  at: Point,
  floor: (p: Point, exact: boolean) => T,
  swing = false,
  tol = DEFAULT_TOL,
  beyond?: number,
  met?: (p: (gap: number) => Point) => T,
) {
  const { dist, exact, far } = faceProbe({ host, at }, tol);
  const n = normal(segmentDirAt(host, at));
  const read = (d: number) => floor(translated(at, n, d), exact);
  const on = (side: 1 | -1) => met?.((gap) => translated(at, n, side * (host.thickness / 2 + 1 + gap)));
  const d = beyond ?? far;
  if (exact) {
    const near = (side: 1 | -1): T => {
      const drawn = read(side * dist);
      return drawn || (on(side) ?? drawn);
    };
    const plus = near(1);
    const minus = near(-1);
    if (!swing) return { n, plus: plus || read(d), minus: minus || read(-d) };
    if (!!plus !== !!minus) return { n, plus, minus };
  }
  return { n, plus: read(d), minus: read(-d) };
}

/** A room's 7.5 degree chords can miss a probe only 1 mm past a curved face. */
export function faceArc(arc: Arc, at: Point, from: number, to: number, side: "minus" | "plus", dist: number): Arc {
  const span = subArc(arc, arcStation(arc, at, from), arcStation(arc, at, to));
  const inward = (side === "plus") === arc.sweep > 0;
  return arcOffset(span, inward ? -dist : dist);
}

const edgeDistance = (p: Point, e: Edge) =>
  e.t === "line" ? distPointToSegment(p, e.a, e.b) : distPointToArc(p, e.arc);

/** Winding counts the interior. A shared boundary belongs to both floors. */
export function onFace(p: Point, box: RoomBox, exact = true, pay?: (reads: number) => void): boolean {
  pay?.(exact && box.edges ? 2 * box.edges.length : (box.poly?.length ?? 4));
  return exact && box.edges
    ? loopWinding(box.edges, p) !== 0 || box.edges.some((e) => edgeDistance(p, e) <= VERTEX_EPS)
    : pointInRoomBox(p, box);
}

/** Cut the probe at actual line/circle or circle/circle crossings. An
 * overlapping room arc contributes its endpoints. No chord sampling. */
export function arcLengthInRoom(arc: Arc, box: RoomBox, pay?: (reads: number) => void): number {
  const length = arcLength(arc);
  if (!length) return 0;
  // A coincident arc can contribute four endpoints. Pay before building the edge and cut lists.
  const edges = box.edges?.length ?? box.poly?.length ?? 4;
  pay?.(5 * edges);
  const cuts = [0, 1];
  const probe: Edge = { t: "arc", arc };
  for (const edge of floorEdges(box)) {
    for (const p of crossPoints(probe, edge)) {
      if (edgeDistance(p, edge) > VERTEX_EPS) continue;
      const t = arcParamAt(arc, p);
      if (t > 0 && t < 1) cuts.push(t);
    }
  }
  // Exact membership can read the boundary again after the winding test.
  pay?.(cuts.length * (box.edges ? 2 * edges : edges));
  return coveredLength(cuts, length, (t) => onFace(arcPointAt(arc, t), box));
}

/**
 * The two sides of a connector's host wall, `[minus, plus]` ({@link wallFaceProbes}),
 * sampled at the centre and just inside both jambs ({@link JAMB_PROBE_INSET_MM}).
 * On a thick wall all three stations stand 1 mm past the face. Elsewhere they stand
 * one wall thickness from the centreline. The `"beyond"` reading keeps that
 * longer distance for hints and for curved windows whose near faces are both empty.
 * A proposed opening (the `insertText` from suggest) defaults to that distance
 * to catch a floor across a gap. Actual connections always pass their tolerance.
 * It never extends a door's reach. `null` without a host.
 *
 * A room whose bounding box, grown by the probe distance, misses the probe path's box is
 * skipped before its shape is asked: a room's box holds its whole floor, so this only
 * FILTERS candidates — every answer still comes from the shape. `pay` is told of the reads of each
 * room, and of each ring, before they are made.
 */
export function connectorFaces(
  c: Pick<AccessConnector, "at" | "host"> & { width?: number; openRun?: unknown },
  roomRects: Map<string, RoomBox>,
  pay?: (reads: number) => void,
  tol: number | "beyond" = "insertText" in c ? "beyond" : DEFAULT_TOL,
): [FaceReading, FaceReading] | null {
  const host = c.host;
  if (!host) return null;
  const { dist, arc: curve } = faceProbe(c, c.openRun ? "beyond" : tol);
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
    const arc = curve && faceArc(curve, c.at, -half, half, side, dist);
    pay?.(2 * roomRects.size + probes.length);
    const path = probes.map((p) => p[side]);
    const bounds = emptyBounds();
    for (const p of arc ? arcExtremes(arc) : path) extendBounds(bounds, p.x, p.y);
    const { minX, maxX, minY, maxY } = bounds;
    const holders: string[] = [];
    const cover: FaceReading["cover"] = [];
    for (const [id, box] of roomRects) {
      if (box.x > maxX + dist || box.x + box.w < minX - dist || box.y > maxY + dist || box.y + box.h < minY - dist)
        continue;
      if (onFace(mid, box, !!arc, pay)) holders.push(id);
      const mm = arc ? arcLengthInRoom(arc, box, pay) : pathLengthInRoom(path, box, pay);
      if (mm > 0) cover.push({ id, mm });
    }
    return arc ? { holders, cover, curved: true } : { holders, cover };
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
 * The two spaces a hosted connector joins, read off its host wall's
 * faces, or `null` when they do not name two different spaces. A face whose centre probe
 * is on one floor names that room. Just past a room end on a thick wall, the only
 * room covering the clear span counts if it touches at the original tolerance.
 * An empty side of an exterior host gives {@link EXTERIOR_NODE}. On a shared boundary take the room covering
 * more of that face's clear span — a measured length, ties to `roomRects` order.
 *
 * A face's room counts only when the connector's point `touches` it
 * ({@link EXTERIOR_NODE} always counts). Even a probe just past the face can land beyond a
 * shallow floor. Such a face decides nothing. A run a demolished wall leaves open is read here too
 * (`src/analyze/demolished-runs.ts`), which asks more of it first: one room alone on each face.
 */
export function faceConnection(
  faces: [FaceReading, FaceReading],
  hostCategory: string,
  touches: (id: string) => boolean,
  roomRects: Map<string, RoomBox>,
  endContacts?: readonly string[],
): [string, string] | null {
  const off = hostCategory === "exterior" ? EXTERIOR_NODE : undefined;
  const rooms = faces.map((f) => roomOfFace(f, endContacts));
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
  tol: number,
  roomRects: Map<string, RoomBox>,
  touching: readonly string[],
  pay?: (reads: number) => void,
): { between: string[]; ambiguous: boolean; straddles?: string[] } {
  const room = footRoom(foot, roomRects);
  const faces = connectorFaces(c, roomRects, pay, tol);
  let far: string | undefined;
  let straddles: string[] | undefined;
  if (c.host && faces) {
    const face = faces[landingOnPlus(c.at, c.host, foot) ? 0 : 1];
    const best = roomOfFace(face);
    // A landing's far room can touch the true arc between vertices of its chordal ring.
    if (
      best !== undefined &&
      (touching.includes(best) ||
        (c.host.arc && openingFloors(c, roomRects, tol).some((h) => h.box === roomRects.get(best))))
    )
      far = best;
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
export function landingOnPlus(at: Point, host: NonNullable<AccessConnector["host"]>, { landing }: StairFoot): boolean {
  const { n } = wallFaceProbes(host, at, 1);
  return dot2(sub(landing, at), n) > 0;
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
    for (const [id, box] of roomRects) if (pointInRoomBox(p, box)) return id;
  }
  return undefined;
}

/** The room a face's centre probe is on, the one covering most of the clear span where a boundary two
 *  floors share is there (ties to `roomRects` order). Only a thick-wall connection
 *  can supply a lone end contact in place of a missing centre. */
export function roomOfFace(f: FaceReading, endContacts?: readonly string[]): string | undefined {
  if (!f.holders.length && f.cover.length === 1) {
    const { id } = f.cover[0]!;
    return endContacts?.includes(id) ? id : undefined;
  }
  const mm = (id: string): number => f.cover.find((x) => x.id === id)?.mm ?? 0;
  return f.holders.reduce<string | undefined>(
    (a, b) => (a === undefined || mm(b) > mm(a) + (f.curved ? VERTEX_EPS : 0) ? b : a),
    undefined,
  );
}

/**
 * The faces of a straight wall with the rooms shallower than the probe's own distance put back: where no floor
 * holds a face's centre, the first floor the normal meets before the probe among `touching`, leaving out the
 * rooms of the other face. Otherwise a closet no deeper than its exterior wall is thick would read as the
 * outside, whatever deeper room stands beside it.
 */
export function withShallowRooms(
  c: HostedPoint,
  faces: [FaceReading, FaceReading],
  touching: readonly string[],
  roomRects: Map<string, RoomBox>,
  tol: number,
  pay?: (reads: number) => void,
): [FaceReading, FaceReading] {
  if (!c.host || c.host.arc) return faces;
  const { n } = wallFaceProbes(c.host, c.at, 1);
  const read = (i: 0 | 1): FaceReading => {
    const [face, other] = [faces[i], faces[1 - i]!];
    if (face.holders.length > 0) return face;
    const near = touching
      .filter((id) => !other.holders.includes(id) && other.cover.every((x) => x.id !== id))
      .map((id) => {
        const only = new Map([[id, roomRects.get(id)!]]);
        const dir = mul(n, i === 0 ? -1 : 1);
        return { id, d: firstFloor(c.at, dir, only, 1, faceProbe(c, tol).dist, undefined, pay).distance };
      });
    const first = near.reduce((d, x) => Math.min(d, x.d), Infinity);
    if (first === Infinity) return face;
    return { holders: near.filter((x) => x.d <= first + VERTEX_EPS).map((x) => x.id), cover: face.cover };
  };
  return [read(0), read(1)];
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
 *    A face's room counts only if the point touches it, and a room shallower than the probe is
 *    found before it ({@link withShallowRooms}). When the faces do not name two
 *    different spaces, use the near floors for a thick host and edge contacts otherwise.
 *  - A host, 3+ rooms touching at the original tolerance: resolved by `policy` ({@link AmbiguityPolicy}); when that
 *    cannot decide the edge is `ambiguous`. On a thick host a split face with its centre in a gap is ambiguous too.
 *
 * `straddles` ({@link AccessEdge.straddles}) is present only for a hosted connector whose
 * clear span on a face covers more than one room.
 */
export function connectorConnection(
  c: Pick<AccessConnector, "at" | "host" | "_foot" | "openRun"> & { width?: number },
  roomRects: Map<string, RoomBox>,
  tol: number,
  policy: AmbiguityPolicy = "probe",
  pay?: (reads: number) => void,
  /** Reuse the face reading when the caller also needs the unoccupied side for daylight. */
  measuredFaces?: [FaceReading, FaceReading],
): { between: string[]; ambiguous: boolean; straddles?: string[] } {
  if (c.openRun) return { between: [...c.openRun.between], ambiguous: false };
  if (c._foot) {
    const contacts = roomsAtPoint(c.at, roomRects, openingReach(c, tol));
    return landingConnection(c, c._foot, tol, roomRects, contacts, pay);
  }
  // Count contacts at the original tolerance. A third edge within half a thick wall
  // must not send an otherwise decided pair through the ambiguity policy.
  const touching = roomsAtPoint(c.at, roomRects, tol);
  const faces = measuredFaces ?? connectorFaces(c, roomRects, pay, tol);
  // A connector that is not ON its host — a free `door at` far from every wall is still
  // given the nearest segment — has no faces of its own: it keeps the edge-touch answer and
  // straddles nothing. (The 3+-room policy probes it as it always has.)
  const onHost = isOnHost(c);
  const straddles = faces && onHost ? straddledRooms(faces, roomRects) : undefined;
  const hits = openingFloors(c, roomRects, tol);
  // On a shared radius let the span choose a room only when the actual
  // contact belongs to it. Fallback contacts still need a unique floor.
  const onNormal = (id: string, shared = false) => {
    const box = roomRects.get(id)!;
    return hits.some((h) => (h.box ? h.box === box : shared && h.point && onFace(h.point, box, true, pay)));
  };
  // Only the thick-wall probes can override edge contacts at a gap.
  // Keep straddles for reporting on every wall.
  const thickStraddle = hits.length && straddles;
  const sides = faces && onHost ? withShallowRooms(c, faces, touching, roomRects, tol, pay) : faces;
  const split = thickStraddle && sides!.some((f) => f.cover.length > 1 && !f.holders.length);
  const many = touching.length >= 3;
  // The 3+ policy requires unique centre probes, even on a boundary.
  // With fewer original contacts the clear span can break a boundary tie.
  const pair =
    !split &&
    sides &&
    (many ? policy === "probe" && sides.every((f) => f.holders.length <= 1) : onHost) &&
    faceConnection(
      sides,
      c.host!.category,
      (id) => many || touching.includes(id) || onNormal(id, !!c.host?.arc),
      roomRects,
      hits.length ? touching : undefined,
    );
  const ambiguous = !pair && !!(many || thickStraddle);
  let between: string[];
  if (pair) between = pair;
  else {
    // A normal can miss just past a room end. Keep a lone edge contact
    // then, but never take two rooms that may be on the same side.
    let ids = hits.length ? [...roomRects.keys()].filter((id) => onNormal(id)) : touching;
    if (!ids.length && touching.length === 1) ids = touching;
    between = split ? ids : doorConnections(c, roomRects, tol, ids);
  }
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
  const host = thickHost(c, tol);
  return host ? wallReach(host.thickness, tol) + slopeSlack(host) : tol;
}

/** On a sloping wall the points of the wall and of a room drawn to its face are each rounded to a whole
 *  millimetre, half a diagonal at most, so the two can stand a diagonal further apart than they were meant to.
 *  Square to the page a whole-millimetre edge is exact. */
export const slopeSlack = ({ a, b, arc }: NonNullable<AccessConnector["host"]>): number =>
  arc || Math.abs(a.x - b.x) <= VERTEX_EPS || Math.abs(a.y - b.y) <= VERTEX_EPS ? 0 : Math.SQRT2;

type HostedPoint = Pick<AccessConnector, "at" | "host">;
type FloorHit = { distance: number; box?: RoomBox; point?: Point };

/** First floor along a unit normal, starting at `start` mm. A shared
 *  boundary has a distance but no unique room. Intersect the actual
 *  edges so a short room between the two ends of the probe still counts. */
export function firstFloor(
  at: Point,
  n: Point,
  rooms: Map<string, RoomBox>,
  start: number,
  end: number,
  skip?: RoomBox,
  pay?: (reads: number) => void,
): FloorHit {
  pay?.(rooms.size);
  const p = translated(at, n, start);
  let hit: FloorHit = { distance: Infinity };
  for (const box of rooms.values()) {
    if (box === skip) continue;
    const limit = Math.min(end, hit.distance + VERTEX_EPS);
    if (at.x < box.x - limit || at.x > box.x + box.w + limit || at.y < box.y - limit || at.y > box.y + box.h + limit)
      continue;
    let d = Infinity;
    const take = (s: number) => {
      if (s >= start - VERTEX_EPS && s <= limit && s < d) d = s;
    };
    pay?.(3 * (box.poly?.length ?? 4));
    if (pointInRoomBox(p, box)) d = start;
    else {
      // Curved rooms already carry the exact edges. A straight ring
      // and a rectangle use the same closed edge traversal.
      for (const e of floorEdges(box)) {
        if (e.t === "line") {
          const t = lineLineParams(at, n, e.a, sub(e.b, e.a));
          if (t && t.u >= 0 && t.u <= 1) take(t.s);
        } else {
          const arc = e.arc;
          for (const s of lineCircleParams(at, n, arc.center, arc.r))
            if (arcContainsRay(arc, translated(at, n, s))) take(s);
        }
      }
    }
    if (d < hit.distance - VERTEX_EPS) hit = { distance: d, box, point: translated(at, n, d) };
    else if (d < Infinity) hit = { distance: Math.min(d, hit.distance), point: hit.point };
  }
  return hit;
}

/** At most one contact on either side. Keep the original edge rule on
 *  thin walls and off-host openings. At exactly twice the tolerance
 *  the authored arc can still meet a face between tessellation points. */
export function openingFloors(c: HostedPoint, rooms: Map<string, RoomBox>, tol: number): FloorHit[] {
  const host = thickHost(c, tol);
  if (!host) return [];
  const reach = openingReach(c, tol);
  const { n } = wallFaceProbes(host, c.at, reach);
  const hits = [n, mul(n, -1)].map((dir) => firstFloor(c.at, dir, rooms, tol, reach));
  // An opening entirely inside one floor has not found a new perimeter.
  return hits[0]!.box && hits[0]!.box === hits[1]!.box ? [] : hits;
}
