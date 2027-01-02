/**
 * `door [id=] [<kind>] at (x,y) width N [wall ref] [hinge <side>] [swing <dir>]
 *  [slide <dir>] [open <0..1>] [lift standard|high <mm>|vertical] [leaf <mm>] [clear opening <mm>] [head <mm>] [reveal <face> <mm>] [frame <mm>] [on <stair>.landing [<n>]]` — opening + leaf + swing arc, or (for a non-hinged
 *  kind) opening + panels/track/cavity. The clauses after the placement come in any order
 *  (`src/clause-order.ts`). A re-printed statement (a fix, the hinge-flipped text) is built once
 *  per parse node and key per {@link ResolveCtx} (per wall set for the off-wall fix). A fix is
 *  charged to the step meter by its source length only where its diagnostic fires, a node's first
 *  build of each fix free; the hinge-flipped text is never charged.
 */

import { faceProbe, firstFloor, isOnHost, onFace, openingSides } from "../analyze/connectors.js";
import { writtenGapOf } from "../written-faces.js";
import { DEFAULT_TOL, pointOnRoomEdge, type RoomBox, roomBox, roomRing } from "../analyze/rooms.js";
import { charge } from "../analyze/ring-charge.js";
import { translated } from "../algebra/coordinates.js";
import { doorwayJambs, readDoorwayWidth } from "./curved-jambs.js";
import { noteIdUse, pendRefSpan } from "../id-spans.js";
import type { DoorNode, Point } from "../ast.js";
import type { Span } from "../diagnostics.js";
import { evaluateIn } from "../evaluator.js";
import type { ElementDef, ParseCtx, RenderCtx, ResolveCtx, TransformCtx } from "../registry.js";
import type { CadPart, SceneNode } from "../scene.js";
import type { RDoor, RRoom } from "../ir.js";
import { chargeSteps, type Expr, type Value } from "../expr.js";
import type { DoorSwing, WallSegment } from "../geometry.js";
import { cadTurnOf, doorLeafPen, weightWidth } from "../scene.js";
import {
  add,
  distPointToWallSegment,
  doorLeaves,
  mul,
  normal,
  segmentDirAt,
  sub,
  tangentDoorLeaves,
  onWallReach,
} from "../geometry.js";
import { settledPoint, standingPoint } from "../geometry/band.js";
import { pointInPolygon, pointOnPolygonEdge, RING_READS_PER_STEP, VERTEX_EPS } from "../geometry/polygon.js";
import { roomCurveCount } from "../geometry/room-ring.js";
import { costedOverlapIndex, type GridBox } from "../geometry/grid-index.js";
import { gridBox } from "../label-placement.js";
import type { DoorClauseName, DoorKind, DoorSwingDir, RevealClauseWord } from "../grammar/tokens.js";
import type { DoorSwingBuilding } from "../grammar/tokens.js";
import {
  DOOR_ENUMS,
  DOOR_HINGE_NEAR,
  DOOR_KIND_CLAUSES,
  DOOR_KINDS,
  DOOR_LIFTS,
  REVEAL_CLAUSE_WORDS,
  takesFrame,
  DOOR_SLIDE_BOTH_KINDS,
  DOOR_SWING_BUILDING,
} from "../grammar/tokens.js";
import {
  eatEnumValue,
  percentOf,
  leadOf,
  parseAttachTarget,
  placedBy,
  resolveOpeningLead,
  strayWallClause,
  wallClause,
} from "../attach.js";
import {
  doorKindClauseFix,
  doorOpenRangeFix,
  emitOpening,
  fixesFrom,
  noteOpeningLines,
  offWallFix,
  settleOffWall,
  openingWidthFix,
  ownStatement,
} from "../fix-producers.js";
import { frameJambs, overheadPanel, panelReach, panelsIn, renderDoorPanels } from "./door-panels.js";
import { placedReveal, resolveReveal, type RevealClauses, revealClauses, revealInOrder } from "./reveal.js";
import { openingCover, passageCover } from "./glyph-lib.js";
import {
  DOOR_HEAD,
  heightsInOrder,
  type OpeningHeightClauses,
  openingHeightClauses,
  resolveOpeningHeights,
} from "../datum.js";
import { idAfterKind, isClause, kindClause, missingClause, parseIdWithSpan, readClauses } from "../clause-order.js";
import { notePointSnap, noteWidth, noteSquare, parseSnapLength } from "../ir/silent-accepts.js";
import { fmtMessage, MODEL_RANGE_MM } from "../num-format.js";
import { landingClause, landingNote, settleLanding } from "./door-landing.js";
import { canAttach, offWallHint, reprint } from "./reprint.js";
import { pushAll } from "../many.js";

/**
 * The words `set door(…)` reads, by key: the only `set` defaults a door applies. The parser holds
 * a bare-word `set` value to this table (`ElementDef.setWords`, `W_SET_VALUE_WORD`), and the
 * resolver reads the same two keys from it, so the warning and the behaviour cannot disagree.
 */
const DOOR_SET_WORDS = { hinge: DOOR_ENUMS.hinge, swing: DOOR_ENUMS.swing } as const;

/** Read an enum override from the active `set` defaults, if valid. */
function enumDefault<T extends string>(
  defaults: ReadonlyMap<string, Value> | undefined,
  key: string,
  allowed: readonly T[],
): T | undefined {
  const v = defaults?.get(key);
  return v && v.t === "str" && (allowed as readonly string[]).includes(v.v) ? (v.v as T) : undefined;
}

/**
 * Choose the internal `in|out` value so a `swing into <room>` door opens toward
 * that room. The leaf sweeps to the wall's `+normal` side when `in` and `-normal`
 * when `out` (see {@link doorSwing}). Returns `undefined` (after a
 * `W_SWING_ROOM_NOT_ADJACENT` warning) when the room does not border the host wall,
 * so the caller falls back to the default.
 *
 * Two questions, and both are asked of the room's own FLOOR, not of its bounding box:
 *
 * - **Does the room border this wall?** — the door point must lie on the room's
 *   perimeter. A rectangle's perimeter is its four sides; a `polygon`/`circle` room's
 *   is its ring ({@link RRoom.poly}, which a circle also carries).
 * - **Which side is the room on?** A room with a ring is read from the wall's drawn faces
 *   ({@link shapedSides}) where the far reading can be wrong ({@link unsettled}), a rectangle on an arc by {@link openingSides}. A rectangle can also
 *   use its centre when both probes agree. Straight rectangles keep the centre test.
 */
function swingInto(
  roomId: string,
  at: Point,
  host: WallSegment | null,
  rooms: readonly RRoom[],
  ctx: ResolveCtx,
  id: string,
  span: Span | undefined,
): "in" | "out" | undefined {
  const notAdjacent = (): undefined => {
    ctx.diag({
      severity: "warning",
      message: `Door "${id}" swings into "${roomId}", which does not border its wall — using the default swing`,
      code: "W_SWING_ROOM_NOT_ADJACENT",
      span,
    });
    return undefined;
  };
  const room = rooms.find((r) => r.id === roomId);
  if (!room || !host || room._unplaced) return notAdjacent();
  const box = roomBox(room);
  const tol = onWallReach(host.thickness);
  if (room.poly || host.arc) {
    // On a curve use the distance to the nearest point on the ring,
    // including a rectangle's corner, as for a polygon.
    if (!pointOnPolygonEdge(at, roomRing(box), tol)) return notAdjacent();
    const met = metFloor(host, rooms, [room]);
    const far = openingSides(host, at, (p, exact) => onFace(p, box, exact), true, undefined, undefined, met);
    const { plus, minus } =
      room.poly && unsettled(host, at, far, [room], rooms)
        ? shapedSides(host, at, (p) => onFace(p, box, true, charge), new Map([[roomId, box]]), met)
        : far;
    if (plus !== minus) return plus ? "in" : "out";
    if (room.poly) return notAdjacent();
  } else if (!pointOnRoomEdge(at, box, tol)) return notAdjacent();
  // A rectangle can break a tie with its centre. Use the tangent's
  // normal here too, since a major arc can face away from its chord.
  const n = normal(segmentDirAt(host, at));
  const dot = (box.x + box.w / 2 - at.x) * n.x + (box.y + box.h / 2 - at.y) * n.y;
  if (dot === 0) return notAdjacent();
  return dot > 0 ? "in" : "out";
}

/** Past a wall's drawn face by more than the vertex tolerance, so floor that only ends there is not past it. */
const PAST_FACE = 2 * VERTEX_EPS;

/**
 * Can the wall's drawn faces still change the side {@link openingSides} gave beside a room with a ring? Yes where
 * it found no one side. A thick wall is read at its faces there already. A thin one is read only past them, so
 * yes too where there is floor of `some` of the group's `rooms` at the face on the other side. That question is asked of every door the far
 * reading settles, so its reads are added up over the group and paid for before they are made
 * ({@link payShare}).
 */
function unsettled(
  host: WallSegment,
  at: Point,
  { n, plus, minus }: { n: Point; plus: boolean; minus: boolean },
  some: readonly RRoom[],
  rooms: readonly RRoom[],
): boolean {
  if (!isOnHost({ at, host })) return false;
  if (!plus && !minus) return true;
  if (host.thickness >= 2 * DEFAULT_TOL) return false;
  if (plus && minus) return true;
  const p = translated(at, n, (plus ? -1 : 1) * faceProbe({ host, at }, 0).dist);
  payShare(rooms, some.length);
  return some.some((r) => {
    const { x, y } = r.at;
    if (r._unplaced || p.x < x || p.x > x + r.size.w || p.y < y || p.y > y + r.size.h) return false;
    payShare(rooms, 2 * roomCurveCount(r));
    return onFace(p, roomBox(r));
  });
}

/** What the doors of a group have read in {@link unsettled}, and whether any of its rooms has a ring. */
const shares = new WeakMap<readonly RRoom[], { reads: number; ring: boolean }>();
/** The ring reads a group's doors make there before any is charged: a fixed amount for a whole group. */
const FREE_READS = 256;

function shareOf(rooms: readonly RRoom[]): { reads: number; ring: boolean } {
  let share = shares.get(rooms);
  if (!share) {
    share = { reads: rooms.length, ring: false };
    shares.set(rooms, share);
    chargeSteps(stepsPast(share.reads));
    share.ring = rooms.some((r) => r.poly);
  }
  return share;
}

/** The whole steps `reads` of them cost, past the free ones. */
const stepsPast = (reads: number): number => Math.floor(Math.max(0, reads - FREE_READS) / RING_READS_PER_STEP);

/** Charge `more` reads of a group's rooms before they are made: past the free ones, each step as it fills. */
function payShare(rooms: readonly RRoom[], more: number): void {
  const share = shareOf(rooms);
  const before = stepsPast(share.reads);
  share.reads += more;
  chargeSteps(stepsPast(share.reads) - before);
}

/** The first floor past each drawn face of `host`, as far out as {@link openingSides} reads. */
function pastFaces(host: WallSegment, at: Point, boxes: Map<string, RoomBox>): { plus: boolean; minus: boolean } {
  const n = normal(segmentDirAt(host, at));
  const from = host.thickness / 2 + PAST_FACE;
  const to = Math.max(host.thickness, 1);
  const past = (dir: Point): boolean => {
    // Floor at the start is asked of the true edges: a curved room's chords can leave the face out.
    const start = translated(at, dir, from);
    for (const box of boxes.values()) if (onFace(start, box, true, charge)) return true;
    return firstFloor(at, dir, boxes, from, to, undefined, charge).distance <= to;
  };
  return { plus: past(n), minus: past(mul(n, -1)) };
}

/**
 * The sides of `host` with floor, where a room with a ring stands by the door. The wall is read at its drawn
 * faces whatever its thickness (tolerance zero), as a thick one always is. Where neither that nor the
 * far reading finds one side, a room too shallow to reach the far point, or drawn just off the face, is
 * found by its own edges between the two ({@link pastFaces}).
 */
function shapedSides(
  host: WallSegment,
  at: Point,
  floor: (p: Point) => boolean,
  boxes: Map<string, RoomBox>,
  met: ReturnType<typeof metFloor>,
): { plus: boolean; minus: boolean } {
  const sides = openingSides(host, at, floor, true, 0, undefined, met);
  return sides.plus || sides.minus ? sides : pastFaces(host, at, boxes);
}

/** Floor of one of `some` of the group's `rooms` past the gap it is drawn off the host's face, where
 * the written lengths meet (RM9.945). Absent on a plan in millimetres, and for a thin wall, where no gap is
 * recorded (`src/analyze/written-contacts.ts`): it is read as drawn, whatever unit the plan is written in. */
function metFloor(host: WallSegment, rooms: readonly RRoom[], some: readonly RRoom[]) {
  const gapOf = writtenGapOf(rooms);
  if (!gapOf || host.thickness < 2 * DEFAULT_TOL) return undefined;
  return (at: (gap: number) => Point): boolean => {
    charge(some.length);
    return some.some((r) => {
      const gap = r._unplaced ? undefined : gapOf(r, host);
      return gap !== undefined && onFace(at(gap), roomBox(r), true, charge);
    });
  };
}

/** The floor of a group's rooms: whether a point is on any, and which rooms' boxes meet a box. */
interface GroupFloor {
  on: (p: Point) => boolean;
  near: (box: GridBox) => number[];
  boxes: readonly RoomBox[];
}

// Resolution finishes the group's rooms before its doors. Share one index
// for that room array, with the same lifetime as the group.
const floors = new WeakMap<readonly RRoom[], GroupFloor>();

function groupFloor(rooms: readonly RRoom[]): GroupFloor {
  let floor = floors.get(rooms);
  if (!floor) {
    charge(2 * rooms.length);
    const boxes = rooms.map(roomBox);
    const near = costedOverlapIndex(
      boxes.map((b, i) => (rooms[i]!._unplaced ? null : gridBox(b))),
      charge,
    );
    const on = ({ x, y }: Point): boolean => {
      const e = VERTEX_EPS;
      return near({ minX: x - e, minY: y - e, maxX: x + e, maxY: y + e }).some((i) =>
        onFace({ x, y }, boxes[i]!, true, charge),
      );
    };
    floor = { on, near, boxes };
    floors.set(rooms, floor);
  }
  return floor;
}

/** {@link shapedSides} over the whole group, where a room with a ring has floor beside the door. Rectangles
 * alone keep the reading of {@link floorSides}, and so their drawings. */
function shapedFloorSides(at: Point, host: WallSegment, rooms: readonly RRoom[]) {
  const { on, near, boxes } = groupFloor(rooms);
  const reach = Math.max(host.thickness, 1);
  const beside = near({ minX: at.x - reach, minY: at.y - reach, maxX: at.x + reach, maxY: at.y + reach });
  const only = (some: number[]) => new Map(some.map((i) => [String(i), boxes[i]!]));
  const shaped = pastFaces(host, at, only(beside.filter((i) => rooms[i]!.poly)));
  if (!shaped.plus && !shaped.minus) return undefined;
  return shapedSides(host, at, on, only(beside), metFloor(host, rooms, rooms));
}

/**
 * The sides of `host` where a rectangle too shallow for any probe past the wall has its floor: its depth
 * on the normal through the door, from the side the door is on, as `swing into` judges one. Read only
 * where no floor was found on either side, and only of a room that ends short of that probe (RM9.1066).
 */
function shallowSides(at: Point, host: WallSegment, rooms: readonly RRoom[]): { plus: boolean; minus: boolean } {
  const sides = { plus: false, minus: false };
  const reach = onWallReach(host.thickness);
  const n = normal(segmentDirAt(host, at));
  const { near, boxes } = groupFloor(rooms);
  for (const i of near({ minX: at.x - reach, minY: at.y - reach, maxX: at.x + reach, maxY: at.y + reach })) {
    const box = boxes[i]!;
    if (rooms[i]!.poly || !pointOnRoomEdge(at, box, reach)) continue;
    let [lo, hi] = [-Infinity, Infinity];
    for (const [p, d, from, size] of [
      [at.x, n.x, box.x, box.w],
      [at.y, n.y, box.y, box.h],
    ] as const) {
      // Along the wall the door must stand before the room itself, not beside its end.
      if (Math.abs(d) < VERTEX_EPS) {
        if (p < from || p > from + size) hi = -Infinity;
        continue;
      }
      const [a, b] = [(from - p) / d, (from + size - p) / d];
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
    }
    // A room that reaches as far as the probe was read there, or stands off the wall: not this reading's.
    if (Math.max(-lo, hi) >= host.thickness) continue;
    if (hi - lo <= VERTEX_EPS || Math.abs(lo + hi) <= VERTEX_EPS) continue;
    if (lo + hi > 0) sides.plus = true;
    else sides.minus = true;
  }
  return sides;
}

/**
 * Floor on +normal is "in", on -normal "out". Ask every room's own
 * shape, including a concave ring. A garage panel needs the same
 * answer as a building swing, but only an explicit swing needs to
 * distinguish both sides, neither side and no host in a diagnostic.
 */
function floorSides(
  at: Point,
  host: WallSegment | null,
  rooms: readonly RRoom[],
): "in" | "out" | "both" | "none" | "nohost" {
  if (!host) return "nohost";
  const far = openingSides(
    host,
    at,
    (p, exact) => {
      if (exact) return groupFloor(rooms).on(p);
      // Keep the thin-wall scan on the resolved ring or rectangle itself.
      const { x, y } = p;
      return rooms.some((r) => {
        if (r._unplaced) return false;
        if (r.poly) return pointInPolygon(x, y, r.poly);
        return x >= r.at.x && x <= r.at.x + r.size.w && y >= r.at.y && y <= r.at.y + r.size.h;
      });
    },
    true,
    undefined,
    undefined,
    metFloor(host, rooms, rooms),
  );
  const shaped = shareOf(rooms).ring && unsettled(host, at, far, rooms, rooms);
  let { plus, minus } = (shaped && shapedFloorSides(at, host, rooms)) || far;
  if (!plus && !minus) ({ plus, minus } = shallowSides(at, host, rooms));
  return plus ? (minus ? "both" : "in") : minus ? "out" : "none";
}

/**
 * Choose the internal `in|out` value for `swing inward|outward`: `inward` is the face of the host
 * wall that has floor ({@link floorSides}, the probe a `garage` door's side comes from),
 * `outward` the other. The result is exactly the wall-relative word an author who knew the
 * wall's drawn direction would have written, so everything downstream (the drawing,
 * `describe()`, `lint()`, a `place` frame's reflection) sees that twin and nothing else.
 *
 * A host with floor on both faces or on neither has no building side, and guessing one would
 * put a leaf where the author did not mean it: `E_SWING_SIDE` on the word's own span, and the
 * caller falls back to the default swing (the error is what tells the author).
 */
function swingBuilding(
  word: DoorSwingBuilding | undefined,
  at: Point,
  host: WallSegment | null,
  rooms: readonly RRoom[],
  ctx: ResolveCtx,
  id: string,
  span: Span | undefined,
): "in" | "out" | undefined {
  const side = floorSides(at, host, rooms);
  if (side === "in" || side === "out") {
    if (word !== "outward") return side;
    return side === "in" ? "out" : "in";
  }
  // With no explicit word a garage panel just keeps its default.
  if (!word) return undefined;
  const why =
    side === "both"
      ? "its wall has floor on both faces"
      : side === "none"
        ? "its wall has floor on neither face (no room borders the doorway)"
        : "it has no host wall";
  ctx.diag({
    severity: "error",
    message: `Door "${id}" swings ${word}, but ${why}, so there is no inside to swing ${word === "inward" ? "towards" : "away from"}`,
    code: "E_SWING_SIDE",
    span,
    hints: [
      side === "both"
        ? "Name the room the leaf opens into: `swing into <room>`."
        : side === "nohost"
          ? "Put the door on a wall (`on <wall> at <pos>`, or `at (x,y)` on one), then name its side."
          : `Use \`swing into <room>\` with a room that borders this wall, or the wall-relative \`swing ${DOOR_ENUMS.swing.join("|")}\`.`,
    ],
  });
  return undefined;
}

/**
 * The side a door whose panel reads the building without a word (a `garage`'s, a `glazed_sliding`
 * pair's inner track) turns to on `host`, the wall found for it after its component was placed
 * (`src/ir/late-host.ts`). Its component had no wall to read one from. `undefined` for every other
 * door, and where the wall has floor on both faces or neither: the door then keeps what it has.
 */
export function unwrittenSide(
  door: RDoor,
  host: WallSegment,
  rooms: readonly RRoom[],
  ctx: ResolveCtx,
): "in" | "out" | undefined {
  if (door.doorKind !== "garage" && !(door.doorKind === "glazed_sliding" && door.slide === "both")) return undefined;
  return swingBuilding(undefined, settledPoint(door.at, host, false) ?? door.at, host, rooms, ctx, door.id, undefined);
}

/** `open` when the author writes none — the drawn rest position of a sliding-family panel. */
const DEFAULT_OPEN = 0.5;

/**
 * How thick an open hinged leaf is DRAWN, mm: a real interior leaf is 35–45 mm, and every
 * door block in a CAD library draws it as a slab of about that, not as a line.
 */
const LEAF_SLAB_MM = 40;
/**
 * The slab's ceiling as a fraction of the door width, so a narrow door never draws a
 * leaf that reads as a wall: 54 mm on a 900 mm door, 36 mm on a 600 mm cupboard door.
 * It is the ceiling, so it wins over the floor below.
 */
const LEAF_SLAB_MAX_FRACTION = 0.06;

/**
 * The thickness an open hinged leaf is drawn at: {@link LEAF_SLAB_MM}, but never thinner
 * than TWO leaf pens — the stroke is centred on each long edge, so that is what leaves one
 * pen of white between them and keeps the slab reading as a slab rather than as one fat
 * line once a 1:100 sheet (or a large unscaled drawing) widens the pen — and never thicker
 * than {@link LEAF_SLAB_MAX_FRACTION} of the door's width.
 */
export function leafSlabThickness(width: number, leafPen: number): number {
  return Math.min(Math.max(LEAF_SLAB_MM, 2 * leafPen), LEAF_SLAB_MAX_FRACTION * width);
}

/**
 * The open leaf as a closed slab, built from the swing's own points ({@link doorSwing}'s, on a
 * curved host hung on a jamb of the cut), so the slab can never disagree with the sector
 * `W_SWING_OBSTRUCTED`, `repair()` and the symmetry probe read.
 *
 * `[hinge, leafEnd, tip, heel]`: the first edge IS the swing's open-leaf radius (the line the
 * leaf used to be drawn as), and the thickness `t` is laid off toward the FAR jamb — the
 * inside of the quarter-disc, which is where a leaf's thickness sits when it stands open
 * against its hinge jamb. The fourth corner `heel` is on the closed-leaf radius; the third,
 * `tip`, is put ON the swing circle (`√(r² − t²)` along the leaf, `t` across), so every
 * corner lies in the closed sector and the drawn leaf never pokes past the arc it sweeps.
 * The tip edge is therefore a chord of that circle, a fraction of a millimetre off square.
 */
function leafSlab(s: DoorSwing, t: number): Point[] {
  const r = s.radius;
  // Unit vectors along the open leaf and along the closed one, read off the swing's own
  // points (both radii are exactly `r` long by construction). A zero-width door (already
  // `E_DOOR_WIDTH`) collapses to its hinge rather than dividing by zero.
  const k = r === 0 ? 0 : 1 / r;
  const out = mul(sub(s.leafEnd, s.hinge), k);
  const across = mul(sub(s.farJamb, s.hinge), k);
  const reach = Math.sqrt(Math.max(r * r - t * t, 0));
  return [s.hinge, s.leafEnd, translated(add(s.hinge, mul(out, reach)), across, t), translated(s.hinge, across, t)];
}

/** The slab lies inside its quarter-disc. An axis extreme is strictly inside the swing
 *  precisely when both radii project to the same side of the hinge on that axis. */
function swingMeasures({ hinge, leafEnd, farJamb, radius }: DoorSwing): number[] {
  const values = [hinge.x, hinge.y, leafEnd.x, leafEnd.y, farJamb.x, farJamb.y];
  for (const axis of ["x", "y"] as const) {
    const h = hinge[axis];
    if (leafEnd[axis] > h && farJamb[axis] > h) values.push(h + radius);
    if (leafEnd[axis] < h && farJamb[axis] < h) values.push(h - radius);
  }
  return values;
}

/**
 * What `lift` says of a `garage` door whose `head` is `head` as written (absent when it writes none, or a refused
 * one), or `undefined` after an `E_DOOR_LIFT`. The default head is an assumption, and a depth drawn from it would
 * look measured, so the two values that reach into the room need a written one.
 */
function resolveLift(n: DoorNode, head: number | undefined, id: string, ctx: ResolveCtx): RDoor["lift"] {
  const kind = n.lift;
  if (!kind) return undefined;
  const refuse = (why: string, hint: string): undefined => {
    ctx.diag({
      severity: "error",
      message: `Door "${id}" has \`lift ${kind}\`, ${why}`,
      code: "E_DOOR_LIFT",
      span: n.liftSpan ?? n.span,
      hints: [hint],
    });
    return undefined;
  };
  const high = n.liftHigh === undefined ? 0 : evaluateIn(ctx, n.liftHigh);
  if (n.liftHigh !== undefined && !(high > 0))
    return refuse(
      `but its length is ${fmtMessage(high)} mm: it must be more than 0`,
      "Write how far the panel goes up above the head, or `lift standard` for one that turns level at the head.",
    );
  if (n.head === undefined) {
    if (kind === "vertical") return { kind, depth: 0 };
    return refuse("but no `head`", "Write `head <mm>` or `lift vertical`.");
  }
  // A refused `head` has its own error.
  if (head === undefined) return undefined;
  if (high >= head)
    return refuse(
      `but its length of ${fmtMessage(high)} mm is not below the door's \`head\` of ${fmtMessage(head)} mm`,
      "Write a length below the `head`, or `lift vertical` for a panel that goes straight up the wall.",
    );
  const rises = kind === "vertical" ? head : high;
  return { kind, rises, depth: head - rises };
}

/**
 * `leaf` and `clear opening` as numbers, each present only where it is written, taken by the kind and
 * possible: a leaf no wider than the doorway (a `double` door's two together), and a clear opening no wider
 * than the leaf (the two, on a `double` door: it is the width with both open). A refused one is `E_DOOR_LEAF` and left out. Neither goes to the grid: they are a maker's
 * sizes, and `width` is what the wall is drawn to.
 */
function resolveLeaf(
  n: DoorNode,
  allowed: (typeof DOOR_KIND_CLAUSES)[DoorKind],
  width: number,
  written: number,
  id: string,
  ctx: ResolveCtx,
): Pick<RDoor, "leaf" | "clearOpening"> {
  // A doorway with no width has its own error, and no leaf could fit it.
  if (!(width > 0)) return {};
  const pair = n.doorKind === "double";
  const mm = (v: number): string => `${fmtMessage(v)} mm`;
  const read = (
    clause: "leaf" | "clear opening",
    value: Expr | undefined,
    span: Span | undefined,
    most: number,
    past: string,
  ): number | undefined => {
    if (value === undefined || !allowed[clause]) return undefined;
    const v = evaluateIn(ctx, value);
    if (v > 0 && v <= most + VERTEX_EPS) {
      noteWidth(ctx, "Door", value, v, v, span, clause);
      return Math.min(v, most);
    }
    ctx.diag({
      severity: "error",
      message: `Door "${id}" has \`${clause} ${fmtMessage(v)}\`, ${v > most ? past : "which must be more than 0"}`,
      code: "E_DOOR_LEAF",
      span: span ?? n.span,
      hints: [
        clause === "leaf"
          ? `\`width\` is the hole in the wall and \`leaf\` ${pair ? "one of the two leaves" : "the door"} in it: write ${mm(most)} or less, or leave \`leaf\` out to fill the hole.`
          : `Write what is left to walk through${pair ? " with both leaves open" : " with the door open"}, ${mm(most)} or less, or leave it out to have it estimated.`,
      ],
    });
    return undefined;
  };
  const each = pair ? width / 2 : width;
  // A width the grid moved is a number nobody wrote: say where it comes from.
  const snapped = width === written ? "" : `, which \`grid ${fmtMessage(ctx.grid)}\` makes of ${mm(written)}`;
  const itsWidth = `its \`width\` of ${mm(width)}${snapped}`;
  const leaf = read("leaf", n.leaf, n.leafSpan, each, `${pair ? "and two of them are " : ""}wider than ${itsWidth}`);
  const clearOpening = read(
    "clear opening",
    n.clearOpening,
    n.clearOpeningSpan,
    leaf === undefined ? width : pair ? 2 * leaf : leaf,
    `wider than ${leaf === undefined ? itsWidth : pair ? `its two leaves of ${mm(leaf)} together` : `its \`leaf\` of ${mm(leaf)}`}`,
  );
  return { ...(leaf !== undefined ? { leaf } : {}), ...(clearOpening !== undefined ? { clearOpening } : {}) };
}

/** Clamp `v` into `[0,1]`. */
const clamp01 = (v: number): number => Math.min(Math.max(v, 0), 1);

/**
 * A door's drawing: its leaves are the model's (`doorLeaves`, on a curved host hung on the cut's
 * jambs) and, on a curved host, its cover is the cut's sector (`openingCover`). When not `curved`,
 * the rectangle and the leaves swung along the tangent (`tangentDoorLeaves`): what the annotation
 * passes read for a door on a curve (`annotationFootprint`, card ARC-W1), frozen there (card ARC1c).
 */
function drawDoor(dr: RDoor, ctx: RenderCtx, curved: boolean): SceneNode[] {
  const seg = dr.host;
  if (!seg) return [];
  const { theme, sizes } = ctx;
  // On a CURVED host the cover is the cut's annular sector (`openingCover`) and each leaf
  // hangs on one of its jambs (`doorLeaves`). The direction is the tangent at the doorway,
  // which a non-hinged kind's panels read.
  const d = segmentDirAt(seg, dr.at);
  const nodes: SceneNode[] = [];
  nodes.push({
    layer: "doors",
    // On a curve, the cut's own annular sector (`openingCover`): its jambs are the leaves' hinges.
    prim: passageCover(seg, dr, d, curved),
    paint: { fill: "none" },
  });
  for (const pts of frameJambs(dr, d, curved))
    nodes.push({
      layer: "doors",
      prim: { t: "polygon", pts },
      paint: { fill: theme.opening, stroke: theme.wallStroke, width: sizes.thin },
    });
  // A NON-HINGED kind draws panels/tracks/cavity in the reveal instead of a leaf and
  // arc, and `doorSwing` returns null for it — so the hinged branch below is the
  // EXISTING code, unmoved and unrewritten, and a plan that names no kind emits the
  // same primitives in the same order it always did.
  if (dr.doorKind !== undefined && dr.doorKind !== "double") {
    const [at, thickness] = panelsIn(dr, d, seg.thickness);
    pushAll(nodes, renderDoorPanels(at, { theme, sizes, dir: d, thickness }));
    return nodes;
  }
  // Leaf + minor-arc geometry is shared with the swing-clearance lint rule: one leaf for a
  // hinged door, two (each half the width, one per jamb) for a `double` one, drawn alike.
  for (const swing of curved ? doorLeaves(dr) : tangentDoorLeaves(dr)) {
    // The open leaf is a SLAB (see `leafSlab`), filled with the page colour so the floor
    // tint does not read through it, and stroked at the leaf pen.
    const leafPen = doorLeafPen(sizes);
    nodes.push({
      layer: "doors",
      prim: { t: "polygon", pts: leafSlab(swing, leafSlabThickness(swing.radius, leafPen)) },
      paint: { fill: theme.opening, stroke: theme.doorLeaf, width: leafPen },
    });
    // The swing is a SOLID fine line. A dash means above the cut plane or hidden (an
    // `upper_cabinet`, a `roof`, a garage door's overhead projection), and the path a
    // leaf sweeps at floor level is neither. The named weight carries the pen ramp to
    // the SVG serializer, `paint.width` the same number to the PDF one.
    nodes.push({
      layer: "doors",
      prim: {
        t: "arc",
        center: swing.hinge,
        r: swing.radius,
        start: swing.leafEnd,
        end: swing.farJamb,
        sweep: swing.sweep,
      },
      paint: { fill: "none", stroke: theme.doorLeaf, width: weightWidth("extraThin", sizes) },
      lineWeight: "extraThin",
    });
  }
  return nodes;
}

export const door: ElementDef = {
  kind: "door",
  keyword: "door",
  setWords: DOOR_SET_WORDS,

  parse(ctx: ParseCtx): DoorNode {
    const kw = ctx.eatKeyword("door");
    const lead = parseIdWithSpan(ctx);
    // A bare KIND word may lead, after any `id=` — the shipped `room polygon` /
    // `room circle` / `dim faces` shape. Unambiguous by construction: the only other
    // legal leads here are `at` and `on` (see `parseAttachTarget`), neither of which
    // is a kind, so a lookahead against the closed table decides it with no backtrack.
    // An `id=` may follow the kind word too (`door double id=d1 …`), and the kind may instead
    // come among the clauses after the placement (`kindClause`, backlog EV.8).
    let doorKind = DOOR_KINDS.find((k) => ctx.isKeyword(k));
    const kindTok = doorKind ? ctx.next() : undefined;
    const id = doorKind ? idAfterKind(ctx, "door", lead.id, lead.idSpan) : lead.id;
    const { at, atSpan, attach, between } = parseAttachTarget(ctx, true);
    // The clauses after the placement, in any order, each once (`src/clause-order.ts`). Each
    // writes its own slot and the node is laid out after, in the order the grammar used to
    // require, so a door written in that order has the tree, keys in order, it always had.
    let width: DoorNode["width"] | undefined;
    const wall: Pick<DoorNode, "wall"> = {};
    const hinge: Pick<DoorNode, "hinge" | "hingeNear"> = {};
    const swing: Pick<DoorNode, "swingInto" | "swingBuilding" | "swingBuildingSpan" | "swing"> = {};
    const slide: Pick<DoorNode, "slide" | "slideSpan"> = {};
    const open: Pick<DoorNode, "open"> = {};
    const lift: Pick<DoorNode, "lift" | "liftHigh" | "liftSpan"> = {};
    const leaf: Pick<DoorNode, "leaf" | "leafSpan"> = {};
    const clear: Pick<DoorNode, "clearOpening" | "clearOpeningSpan"> = {};
    const landing: Pick<DoorNode, "landing"> = {};
    const heights: OpeningHeightClauses = {};
    const reveal: RevealClauses = {};
    // `slide left|right` — which way the panel travels. Its UTF-16 span (or the zero-width point
    // where one could be inserted: the end of the placement or of `width`, `wall`, `hinge` or
    // `swing`, whichever is latest) is recorded so `W_POCKET_RUN`'s reverse-slide fix can
    // rewrite exactly that clause. Same shape as `FurnitureNode.rotateSpan`, with one
    // difference: it is recorded ONLY on a door that names a kind or writes `slide`, so a plan
    // that uses none of this feature has a byte-identical `arch ast --json` too, not merely a
    // byte-identical drawing.
    let slideAt = ctx.peek(-1).end;
    const before = (): void => {
      slideAt = Math.max(slideAt, ctx.peek(-1).end);
    };
    readClauses(ctx, "door", [
      kindClause(ctx, "door", DOOR_KINDS, kindTok, (k) => (doorKind = k)),
      {
        word: "width",
        rank: 1,
        required: true,
        read(keep) {
          ctx.next();
          const v = readDoorwayWidth(ctx, parseSnapLength);
          if (!keep) return;
          width = v;
          before();
        },
      },
      ...(at
        ? [
            wallClause(ctx, 2, (ref) => {
              wall.wall = ref;
              before();
            }),
          ]
        : [strayWallClause(ctx, "door", placedBy(attach, between), [...DOOR_KINDS, "on"])]),
      landingClause(ctx, 2, (on) => {
        landing.landing = on;
        before();
      }),
      {
        word: "hinge",
        rank: 3,
        read(keep) {
          ctx.next();
          // `hinge near start|end` fixes the hinge to a wall vertex; `hinge left|right`
          // is relative to the wall's traversal direction (the older form).
          const h: typeof hinge = {};
          if (ctx.isKeyword("near")) {
            ctx.next();
            h.hingeNear = eatEnumValue(ctx, DOOR_HINGE_NEAR, "hinge near");
          } else {
            h.hinge = eatEnumValue(ctx, DOOR_ENUMS.hinge, "hinge");
          }
          if (!keep) return;
          Object.assign(hinge, h);
          before();
        },
      },
      {
        word: "swing",
        rank: 4,
        read(keep) {
          ctx.next();
          // `swing into <room>` picks in/out toward that room; `swing inward|outward` toward or
          // away from the building's floor; `swing in|out` is explicit, relative to the wall.
          const s: typeof swing = {};
          if (ctx.isKeyword("into")) {
            ctx.next();
            const into = ctx.eatIdent();
            pendRefSpan("swingInto", into);
            s.swingInto = into.value;
          } else {
            // One read and one message for every bare word, so the refusal names all four.
            const word = ctx.peek();
            const v = eatEnumValue(ctx, [...DOOR_ENUMS.swing, ...DOOR_SWING_BUILDING], "swing", {
              form: "`into <room>`",
              word: "into",
            });
            if ((DOOR_SWING_BUILDING as readonly string[]).includes(v)) {
              s.swingBuilding = v as DoorSwingBuilding;
              s.swingBuildingSpan = { start: word.start, end: word.end };
            } else {
              s.swing = v as DoorSwingDir;
            }
          }
          if (!keep) return;
          Object.assign(swing, s);
          before();
        },
      },
      {
        word: "slide",
        rank: 5,
        read(keep) {
          const slideKw = ctx.next();
          const v = eatEnumValue(ctx, DOOR_ENUMS.slide, "slide");
          if (!keep) return;
          slide.slide = v;
          slide.slideSpan = { start: slideKw.start, end: ctx.peek(-1).end };
        },
      },
      {
        word: "open",
        rank: 6,
        read(keep) {
          ctx.next();
          const v = ctx.parseExpr();
          if (keep) open.open = v;
        },
      },
      {
        word: "lift",
        rank: 6,
        // On the line only, never before `=` or `(`, so a component or a binding named `lift` stays one. It is
        // looked for (AF4) on a `garage` door alone, the kind that takes it; on any other, only the whole clause
        // (`lift standard`) is read, to be refused by name, and a `lift` alone is the name it was.
        // A plugin's element named `lift` keeps its statement, as one named `verge` does beside a roof.
        at: () =>
          !ctx.isStatementStart("lift") &&
          (doorKind === "garage" ||
            (ctx.peek().value === "lift" && (DOOR_LIFTS as readonly string[]).includes(ctx.peek(1).value))) &&
          isClause(ctx, "lift"),
        read(keep) {
          const { start } = ctx.next();
          const l: typeof lift = { lift: eatEnumValue(ctx, DOOR_LIFTS, "lift") };
          if (l.lift === "high") {
            const t = ctx.peek();
            const end = ctx.peek(-1);
            // `high` at the end of the line, or before the next clause (`lift high head 3500`).
            if (t.line !== end.line || t.type === "rcurly" || (t.type === "ident" && ctx.peek(1).type === "number"))
              ctx.failAt("Expected a length in mm after `lift high`: how far the panel goes up above the head", {
                start,
                end: end.end,
              });
            l.liftHigh = ctx.parseExpr();
          }
          if (!keep) return;
          Object.assign(lift, l);
          lift.liftSpan = { start, end: ctx.peek(-1).end };
        },
      },
      {
        word: "leaf",
        rank: 7,
        // On the line only, never before `=` or `(`, so a binding or a component named `leaf` stays one.
        at: () => !ctx.isStatementStart("leaf") && isClause(ctx, "leaf"),
        read(keep) {
          const { start } = ctx.next();
          const v = parseSnapLength(ctx);
          if (keep) Object.assign(leaf, { leaf: v, leafSpan: { start, end: ctx.peek(-1).end } });
        },
      },
      {
        word: "clear",
        rank: 7,
        at: () => !ctx.isStatementStart("clear") && isClause(ctx, "clear"),
        read(keep) {
          const { start } = ctx.next();
          if (!ctx.isKeyword("opening"))
            ctx.fail("Expected `opening` after `clear` (`clear opening <mm>`, what the door leaves to walk through)");
          ctx.next();
          const v = parseSnapLength(ctx);
          if (keep) Object.assign(clear, { clearOpening: v, clearOpeningSpan: { start, end: ctx.peek(-1).end } });
        },
      },
      // The vertical datum: `head` only, last in the old order.
      ...openingHeightClauses(ctx, heights, { sill: false }, 8),
      ...revealClauses(ctx, reveal, 9),
    ]);
    if (width === undefined) missingClause(ctx, { what: "door", id, start: kw.start }, "width", "width <mm>");
    const node: DoorNode = {
      kind: "door",
      id,
      ...(doorKind ? { doorKind } : {}),
      width,
      line: kw.line,
      ...(at ? { at } : {}),
      ...(atSpan ? { atSpan } : {}),
      ...(attach ? { attach } : {}),
      ...(between ? { between } : {}),
    };
    Object.assign(node, wall, landing, hinge, swing);
    if (slide.slideSpan) Object.assign(node, slide);
    // A `double` door slides nothing, so it records no insertion point for one.
    else if (doorKind !== undefined && doorKind !== "double") node.slideSpan = { start: slideAt, end: slideAt };
    Object.assign(node, open, lift, leaf, clear, heightsInOrder(heights), revealInOrder(reveal));
    return noteOpeningLines(node, ctx.peek(-1).line);
  },

  idPrefix: () => "door",

  resolve(node, ctx: ResolveCtx): RDoor {
    const n = node as DoorNode;
    noteIdUse("wall", n.wall, n, "wall");
    noteIdUse("room", n.swingInto, n, "swingInto");
    const id = ctx.id;
    const wv = evaluateIn(ctx, n.width);
    noteSquare(ctx, `Door "${id}"`, "a door's width", n.width, wv, n.span);
    const width = ctx.snap(wv) || wv;
    noteWidth(ctx, "Door", n.width, wv, width, n.span);
    if (width <= 0) {
      ctx.diag({
        severity: "error",
        message: `Door "${id}" must have a positive width`,
        code: "E_DOOR_WIDTH",
        span: n.span,
        ...fixesFrom(reprint(ctx, n, "width", "width", () => openingWidthFix(n))),
      });
    }
    // Position + host: either walk the attached wall, or the classic point + nearest
    // wall (with the off-wall check kept for the point form only).
    let at: Point;
    let host: WallSegment | null;
    const sizes = resolveLeaf(n, DOOR_KIND_CLAUSES[n.doorKind ?? "hinged"], width, wv, id, ctx);
    const lead = resolveOpeningLead(n, "door", width, ctx, `Door "${id}"`, wv, {
      ...(n.doorKind !== undefined ? { doorKind: n.doorKind } : {}),
      ...sizes,
    });
    if (lead) {
      at = lead.at;
      host = lead.host;
    } else {
      const written = ctx.evalPt(n.at!);
      at = ctx.snapPt(written);
      notePointSnap(ctx, "Door", "at", written, at, n.atSpan ?? n.span);
      host = ctx.hostSegment(at, n.wall);
      offWallFix(ctx, n, at, percentOf, reprint, canAttach, offWallHint, DOOR_HEAD);
    }
    // —— Kind, and the clauses it does and does not accept ——
    // `hinged` is dropped: an omitted kind word and an explicit `door hinged …` must be
    // indistinguishable from here down, which is what keeps a kind-free plan's bytes
    // (and its `describe`/`lint`/Plan JSON payloads) independent of door kinds.
    const named: DoorKind = n.doorKind ?? "hinged";
    const doorKind = named === "hinged" ? undefined : named;
    const allowed = DOOR_KIND_CLAUSES[named];
    const written: ReadonlyArray<readonly [DoorClauseName, boolean]> = [
      ["hinge", n.hinge !== undefined || n.hingeNear !== undefined],
      ["swing", n.swing !== undefined || n.swingInto !== undefined || n.swingBuilding !== undefined],
      ["slide", n.slide !== undefined],
      ["open", n.open !== undefined],
      ["lift", n.lift !== undefined],
      ["leaf", n.leaf !== undefined],
      ["clear opening", n.clearOpening !== undefined],
    ];
    const refuse = (clauses: readonly (DoorClauseName | RevealClauseWord)[], takes: (k: DoorKind) => boolean): void => {
      const clause = clauses.join("` or `");
      const alternatives = DOOR_KINDS.filter(takes);
      ctx.diag({
        severity: "error",
        message: `Door "${id}" is a "${named}" door, which has no \`${clause}\` clause`,
        code: "E_DOOR_KIND_CLAUSE",
        span: n.span,
        hints: [
          `Delete the \`${clauses.join("` and `")}\` ${clauses[1] ? "clauses" : "clause"} — the fix does exactly that.`,
          alternatives.length > 0
            ? `Or make it one of the kinds that takes it: ${alternatives.map((k) => `\`${k}\``).join(", ")}.`
            : `No door kind takes \`${clause}\`.`,
        ],
        ...fixesFrom(reprint(ctx, n, "clause", `clause:${clause}`, () => doorKindClauseFix(n, clauses))),
      });
    };
    for (const [clause, present] of written)
      if (present && !allowed[clause]) refuse([clause], (k) => DOOR_KIND_CLAUSES[k][clause]);
    const framed = REVEAL_CLAUSE_WORDS.filter((w) => n[w] !== undefined);
    if (framed.length > 0 && !takesFrame(named)) refuse(framed, takesFrame);
    // `slide both` parts two leaves from the middle (card RM9.144): a `barn` pair (on a face) and a
    // `pocket` pair (in the wall) past the jambs, the middle two of a `glazed_sliding` door's four
    // panels over the outer two. `sliding` and `bifold` do not take it.
    // The kind is the author's choice, so there is no machine fix; the door draws as `slide left`.
    const slideBoth = n.slide === "both" && (DOOR_SLIDE_BOTH_KINDS as readonly string[]).includes(named);
    if (n.slide === "both" && !slideBoth && allowed.slide) {
      const end = n.slideSpan?.end;
      ctx.diag({
        severity: "error",
        message: `Door "${id}" is a "${named}" door, which has no \`slide both\` clause`,
        code: "E_DOOR_KIND_CLAUSE",
        span: end !== undefined ? { start: end - "both".length, end } : n.span,
        hints: [
          `Or make it one of the kinds that takes it: ${DOOR_SLIDE_BOTH_KINDS.map((k) => `\`${k}\``).join(", ")}.`,
        ],
      });
    }
    // The sliding family is drawn as a straight panel on a straight track, and a
    // pocket is a straight cavity — none of that survives on a curved reveal. Refuse
    // with a code rather than draw a straight panel across an arc (§10's explicit
    // stage-1 decision: decide, never let it fall out silently). A HINGED leaf does
    // survive: it is straight, hung on a jamb of the cut and closing along the chord to the other,
    // and its swing is measured where it is drawn (`doorSwing`, card ARC1b).
    // A `double` door's two leaves survive as a hinged leaf does (`doorLeaves`), so it is not refused.
    if (doorKind !== undefined && doorKind !== "double" && host?.arc) {
      ctx.diag({
        severity: "error",
        message: `Door "${id}" is a "${named}" door on a curved wall — its panel and track are straight`,
        code: "E_DOOR_KIND_CURVED",
        span: n.span,
        hints: [
          "Use the default hinged door here (delete the kind word) — its leaf hangs on a jamb of the curved opening, and its swing is measured where it is drawn.",
          "Or move the door onto one of the wall's straight runs.",
        ],
      });
    }
    // `open` is a DRAWING fact and nothing else reads it, so an impossible value is
    // reported (with the clamped value as a fix) rather than silently clamped — the
    // shipped `E_ARC_RADIUS` pattern.
    const openRaw = n.open !== undefined ? evaluateIn(ctx, n.open) : undefined;
    if (openRaw !== undefined && !(openRaw >= 0 && openRaw <= 1)) {
      const clamped = Number.isNaN(openRaw) ? 0 : clamp01(openRaw);
      ctx.diag({
        severity: "error",
        message: `Door "${id}" has \`open ${fmtMessage(openRaw)}\`, which is outside the 0–1 range a panel can travel`,
        code: "E_DOOR_OPEN_RANGE",
        span: n.span,
        hints: [`Use a fraction in [0,1] — \`open ${clamped}\` is the nearest legal value.`],
        ...fixesFrom(
          ownStatement(ctx, [n.open])
            ? reprint(ctx, n, "open", `open:${clamped}`, () => doorOpenRangeFix(n, clamped))
            : null,
        ),
      });
    }
    // The drawn fraction after the diagnostic above: an out-of-range value still has to
    // draw something, and the nearest legal position is the honest choice (the error is
    // what tells the author; the drawing never silently accepts the impossible value).
    const open = openRaw === undefined || Number.isNaN(openRaw) ? DEFAULT_OPEN : clamp01(openRaw);
    // Precedence: explicit attribute > derived (`near`/`into`) > `set door(...)` > hard default.
    const hingeNear = n.hingeNear ? (n.hingeNear === "start" ? "left" : "right") : undefined;
    const hinge = n.hinge ?? hingeNear ?? enumDefault(ctx.defaults, "hinge", DOOR_SET_WORDS.hinge) ?? "left";
    // A refused placement (`lead.host` null, always after an error) has no wall to read a side
    // of, and that error is the whole story. A door with no host by position still hears this.
    // The side is read where the door will stand, on its wall's line (`settleOnLine`, `src/ir/groups.ts`).
    const stands = (host && settledPoint(at, host, lead !== undefined && lead !== null)) ?? at;
    const intoSwing =
      n.swingInto && lead?.host !== null ? swingInto(n.swingInto, stands, host, ctx.rooms, ctx, id, n.span) : undefined;
    // `swing inward|outward` sits at the same derived tier as `swing into`: a measurement of where
    // the floor is, resolved to the wall-relative word it means. Not on a kind that takes no
    // `swing` (that is `E_DOOR_KIND_CLAUSE` above, and a second error would only repeat it), nor
    // on a refused placement, for the same reason `swing into` is not.
    // A garage has no swing clause. It uses the same floor direction to
    // park its panel inside, keeping the default if no face wins. So does a
    // `glazed_sliding` pair, whose moving panels run on the inner track.
    const word = allowed.swing && lead?.host !== null ? n.swingBuilding : undefined;
    const buildingSwing =
      word || named === "garage" || (named === "glazed_sliding" && slideBoth && lead?.host !== null)
        ? swingBuilding(word, stands, host, ctx.rooms, ctx, id, n.swingBuildingSpan ?? n.span)
        : undefined;
    const swing =
      n.swing ?? intoSwing ?? buildingSwing ?? enumDefault(ctx.defaults, "swing", DOOR_SET_WORDS.swing) ?? "in";
    // Pre-emit the hinge-flipped statement for `W_SWING_OBSTRUCTED`'s fix: lint sees
    // only the IR, and re-emitting here keeps the authored placement/width expressions
    // (rather than baking in resolved numbers). Internal field — no Scene, no bytes.
    const flipHinge = hinge === "left" ? "right" : "left";
    const flipText =
      n.span && named !== "double"
        ? reprint(ctx, n, undefined, `flip:${flipHinge}`, () => emitOpening("door", n, { hinge: flipHinge }))
        : undefined;
    // The vertical datum. Only the head is authorable: a door's sill is the floor, or the
    // landing it stands on, which `settle` reads off the stair.
    const { sill: _, ...heads } = resolveOpeningHeights(
      ctx,
      `Door "${id}"`,
      n,
      { sill: 0, head: DOOR_HEAD },
      host,
      n.span,
      n.landing !== undefined,
      lead?.unplaced,
    );
    const lift = allowed.lift ? resolveLift(n, heads._head, id, ctx) : undefined;
    const door: RDoor = {
      ...(doorKind === undefined || doorKind === "double"
        ? doorwayJambs(host, width, ctx, n, { ...(doorKind ? { doorKind } : {}), ...sizes })
        : {}),
      kind: "door",
      id,
      at,
      width,
      hinge,
      swing,
      host,
      ...(!lead &&
      n.wall !== undefined &&
      n.wall !== "partition" &&
      host &&
      distPointToWallSegment(at, host) > onWallReach(host.thickness)
        ? { _hostNamed: true as const }
        : {}),
      ...heads,
      span: n.span,
      ...(flipText ? { _flipHingeText: flipText } : {}),
      ...(n.swingBuilding && allowed.swing ? { _swingBuilding: n.swingBuilding } : {}),
      ...lead?.measured,
      ...lead?.attached,
      ...(lead?.relation ? { _placement: "relational" as const, _relation: lead.relation } : {}),
      ...(lead?.host ? leadOf(n, lead.relation !== undefined) : {}),
      // Everything below is present ONLY on a non-hinged door, so a plan that names
      // no kind produces exactly the IR (and therefore exactly the bytes, exactly the
      // `describe()` payload and exactly the Plan JSON) as if door kinds did not exist.
      // A `double` door carries its kind alone: it has two hinged leaves and nothing that slides.
      ...(doorKind === "double"
        ? { doorKind }
        : doorKind !== undefined
          ? {
              doorKind,
              slide: n.slide === "both" && !slideBoth ? "left" : (n.slide ?? "left"),
              open,
              ...(lift ? { lift } : {}),
              ...(n.slideSpan ? { _slideSpan: n.slideSpan } : {}),
            }
          : {}),
      ...sizes,
      ...(takesFrame(named) ? resolveReveal(n, ctx) : {}),
      // A refused placement has said why; the door then stands nowhere.
      ...(n.landing && lead?.host !== null ? { _landing: landingNote(n.landing, host, ctx) } : {}),
    };
    return door;
  },

  settle(el, own, diag) {
    settleLanding(el, own, diag);
    settleOffWall(el, own);
  },

  /** Nothing, but for the overhead panel of a door that writes `lift`: as deep as its `head`, so it can pass the wall opposite. */
  bounds(resolved): Point[] {
    const d = resolved as RDoor;
    if (!d.lift || !d.host) return [];
    // The range check reads this before the door is put on its wall's line, and the page after.
    const at = standingPoint(d);
    return overheadPanel({ ...d, at }, segmentDirAt(d.host, at), d.host.thickness) ?? [];
  },
  /** Check the written centre first. The drawing stands on the wall line, even though
   *  the range check runs before settleOnLine. Keep these extents out of page sizing. */
  measures(resolved): number[] {
    const d = resolved as RDoor;
    const values = [d.at.x, d.at.y, d.width];
    if (d.leaf !== undefined) values.push(d.leaf);
    if (d.clearOpening !== undefined) values.push(d.clearOpening);
    if (d.lift) values.push(d.lift.rises ?? 0, d.lift.depth);
    if (!d.host || !values.every((v) => Math.abs(v) <= MODEL_RANGE_MM)) return values;
    const at = standingPoint(d);
    const t = d.host.thickness;
    // A frame's place in the wall is read after this: the doorway's leaves are measured at both faces.
    const placed = (d._reveal ? [t / 2, -t / 2] : [0]).map((off) => ({
      ...d,
      at,
      _reveal: d._reveal && { ...d._reveal, off },
    }));
    if (d.doorKind === undefined || d.doorKind === "hinged" || d.doorKind === "double")
      return [...values, ...placed.flatMap(doorLeaves).flatMap(swingMeasures)];
    const dir = segmentDirAt(d.host, at);
    const drawn = placed.flatMap((p) => panelReach(panelsIn(p, dir, t)[0], dir, t));
    return [...values, ...drawn.flatMap((p) => [p.x, p.y])];
  },

  /**
   * Opening cover + leaf slab + swing arc. The swing geometry (hinge, leaf,
   * far jamb, minor-arc orientation) is computed **once**, by `doorSwing` — every backend
   * (SVG, DXF, PDF) serializes the same `arc` primitive rather than re-deriving it.
   */
  /** At most 5 primitives (the drawing budget, `MAX_DRAW_UNITS`): the opening cover, then a leaf slab and its swing arc (two of each for a `double` door), or at most four panel strokes for a sliding, barn, bifold, pocket, garage or glazed sliding door; 7 for a `slide both` pair (a pocket pair's four cavity lines and two leaves), 9 for a glazed one (four panels, and a shaft and a head for each of two arrows). A written `frame` adds its two jambs. */
  drawCost(resolved) {
    const { slide, doorKind, _reveal } = resolved as RDoor;
    return (slide !== "both" ? 5 : doorKind === "glazed_sliding" ? 9 : 7) + (_reveal?.drawn ? 2 : 0);
  },

  render(resolved, ctx: RenderCtx): SceneNode[] {
    return drawDoor(resolved as RDoor, ctx, true);
  },
  /** On a curve, the tangent drawing with the leaves swung along the tangent (`tangentDoorLeaves`):
   *  what the label, tag and north-arrow passes read (card ARC-W1), frozen there until card ARC1c. */
  annotationFootprint(resolved, ctx: RenderCtx): SceneNode[] | undefined {
    const dr = resolved as RDoor;
    return dr.host && openingCover(dr.host, dr.at, dr.width, dr.jambs) ? drawDoor(dr, ctx, false) : undefined;
  },
  /** A block at the door's centre, in the frame of its wall. Each kind is a door, `glazed_sliding` too. */
  cadPart(resolved): CadPart | undefined {
    const dr = resolved as RDoor;
    if (!dr.host) return undefined;
    const name = `DOOR-${dr.doorKind ?? "hinged"}-${dr.width}${dr.leaf === undefined ? "" : `-${dr.leaf}`}`;
    return { t: "block", name, at: dr.at, turn: cadTurnOf(segmentDirAt(dr.host, dr.at)) };
  },
  /**
   * The frame's action on a door (`frame.ts`'s `transformElement` calls this). A reflection
   * flips `swing` (measured off the wall normal) and records `_mirror` (XORed, as a fixture's
   * is), which the track choice of a `sliding` or `glazed_sliding` door reads; `hinge` and
   * `slide` ride the traversal.
   */
  transform(resolved, t: TransformCtx): RDoor {
    const el = resolved as RDoor;
    const { id, reflected } = t;
    const out: RDoor = {
      ...el,
      id,
      at: t.point(el.at),
      host: el.host ? t.segment(el.host) : null,
      swing: reflected ? (el.swing === "in" ? "out" : "in") : el.swing,
      ...(el._reveal ? { _reveal: placedReveal(el._reveal, t.nsId) } : {}),
      ...(el.on ? { on: { ...el.on, stair: t.nsId(el.on.stair) } } : {}),
      ...(el._foot
        ? {
            _foot: {
              ...t.rect(el._foot.at, el._foot.size),
              edge: t.side(el._foot.edge),
              width: el._foot.width,
              landing: t.point(el._foot.landing),
              ...(el._foot.walled !== undefined ? { walled: el._foot.walled } : {}),
            },
          }
        : {}),
    };
    if (reflected !== (el._mirror === true)) out._mirror = true;
    else delete out._mirror;
    return out;
  },
};
