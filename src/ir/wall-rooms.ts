/**
 * Resolve the room requests of one storey. Each group claims its local floors in
 * one subdivision, after its walls but before its openings. Recheck placed rooms
 * against the final standing bands. Only the optional measurement path imports
 * the subdivision, so an ordinary embed does not load it.
 *
 * @budget Prepay the entry, wall and claim lists, each copied point and
 * comparison. The geometry helper charges its walks to the same step meter.
 */
import type { Point, RoomNode } from "../ast.js";
import type { Diagnostic, Span } from "../diagnostics.js";
import { diag } from "../diag.js";
import { boardsWithinBound, floorOf, labelOutsideDiag } from "../elements/room.js";
import { chargeSteps, type DatumReader, POISON, stepSite } from "../expr.js";
import { tp } from "../frame.js";
import { pointInPolygon } from "../geometry/polygon.js";
import {
  MAX_ROOM_WALL_EDGES,
  overlapsWallFloor,
  localWallRooms,
  roomsFromWalls,
  type RoomsFromWalls,
  type WallRoom,
} from "../geometry/room-from-walls.js";
import { roomRing } from "../geometry/room-ring.js";
import { wordSpanOf } from "../id-spans.js";
import { fmt4, MODEL_RANGE_MM } from "../num-format.js";
import type { ResolveCtx } from "../registry.js";
import { prematureDatum, splitDatum } from "../room-datums.js";
import { type Entry, stampProvenance } from "./expand.js";
import type { ResolveGroup } from "./groups.js";
import { wallEndsOf, wallRoomSource } from "./side-tables.js";
import type { RRoom, RWall, ResolvedElement } from "./types.js";

type Request = Entry & { node: RoomNode & { seed: NonNullable<RoomNode["seed"]> } };
type Claim = { entry: Request; point: Point; shape?: WallRoom };
type Local = ReturnType<typeof localWallRooms>;

const site = (e: Request) => stepSite(e.node.seed.span, e.file, e.frame);
const problem = (e: Entry, d: Diagnostic) => stampProvenance(d, e.frame, e.file);
function dependency(e: Request, span?: Span, point = false): Diagnostic {
  chargeSteps(256);
  const message = point
    ? "The point must be independent of room measurements."
    : "This room is known only after the walls have been resolved.";
  return diag("E_ROOM_WALL_DEPENDENCY", message, span, {
    relatedSpans: [{ span: e.node.seed.clauseSpan, message: "Room requested here", file: e.file }],
    hints: [
      point
        ? "Use coordinates or a binding independent of rooms."
        : "Give the wall explicit points or give the room an independent shape.",
    ],
  });
}

const text = (p: Point) => `(${fmt4(p.x)},${fmt4(p.y)})`;
function refused(
  r: Extract<RoomsFromWalls, { ok: false }>,
  claims: Claim[],
  walls: RWall[],
  origins: Map<ResolvedElement, Entry>,
): Diagnostic {
  chargeSteps(640);
  const { entry: e, point } = claims[r.seed ?? 0]!;
  const span = e.node.seed.span;
  const wall = r.wall === undefined ? undefined : walls[r.wall];
  const origin = wall && origins.get(wall);
  const atWall = wall?.span;
  const relatedSpans = atWall ? [{ span: atWall, message: "Wall here", file: wall?._file }] : undefined;
  switch (r.reason) {
    case "range":
      return problem(
        origin ?? e,
        diag("E_OUT_OF_RANGE", "The wall or room is outside the model range.", atWall ?? span),
      );
    case "limit":
      return problem(
        origin ?? e,
        diag(
          "E_ROOM_WALL_LIMIT",
          `The wall bands and axes need at least ${r.edges} edges. The limit is ${MAX_ROOM_WALL_EDGES}.`,
          atWall ?? span,
          { hints: ["Simplify the walls or give the room an explicit shape."] },
        ),
      );
    case "wall":
      return problem(
        e,
        diag("E_ROOM_SEED_WALL", `The point ${text(point)} touches a wall or lies inside it.`, span, {
          relatedSpans,
          hints: ["Put the point strictly on the room floor, away from the walls."],
        }),
      );
    case "outside":
      return problem(
        e,
        diag("E_ROOM_NOT_ENCLOSED", `The outside is reachable from ${text(point)}.`, span, {
          hints: ["Check that the walls meet all the way around the room."],
        }),
      );
    case "duplicate": {
      const first = claims[r.first!]!;
      return problem(
        e,
        diag(
          "E_ROOM_SEED_DUPLICATE",
          `The points ${text(first.point)} and ${text(point)} are in the same room.`,
          span,
          {
            relatedSpans: [{ span: first.entry.node.seed.span, file: first.entry.file, message: "First point here" }],
            hints: ["Check for a missing divider or keep just one point in this room."],
          },
        ),
      );
    }
    case "arc":
    case "slanted": {
      const n = origin?.node;
      const arcs = n?.kind === "wall" ? n.arcs : undefined;
      chargeSteps(arcs?.length ?? 0);
      const where = r.reason === "arc" ? arcs?.find(Boolean)?.span : undefined;
      return problem(
        origin ?? e,
        diag(
          "E_ROOM_WALL_SHAPE",
          "Rooms from points need horizontal and vertical standing walls throughout this storey.",
          where ?? atWall ?? span,
          { hints: ["Use straight horizontal or vertical runs, or draw explicit rooms."] },
        ),
      );
    }
    default: {
      const message =
        r.reason === "hole"
          ? "The room would wrap around a courtyard or another room."
          : r.reason === "off-lattice"
            ? "A coordinate or wall offset cannot be represented in half micrometres."
            : "The walls do not give this point one simple centreline outline.";
      return problem(
        e,
        diag("E_ROOM_WALL_SHAPE", message, span, {
          relatedSpans,
          hints: ["Check the wall joints or draw an explicit room polygon."],
        }),
      );
    }
  }
}

function conflict(c: Claim, shape: WallRoom, elements: ResolvedElement[], selected: Set<ResolvedElement>) {
  chargeSteps(elements.length);
  for (const other of elements) {
    if ((other.kind !== "room" && other.kind !== "outdoor" && other.kind !== "void") || selected.has(other)) continue;
    const { x, y } = other.at,
      { w, h } = other.size;
    if (x >= shape.at.x + shape.size.w || x + w <= shape.at.x || y >= shape.at.y + shape.size.h || y + h <= shape.at.y)
      continue;
    chargeSteps(12 * (other.poly?.length ?? 4));
    const ring = roomRing(other);
    const overlap =
      other.kind === "void"
        ? pointInPolygon(c.point.x, c.point.y, ring, 0)
        : other.kind === "room" && (other.edges || other.circle)
          ? undefined
          : overlapsWallFloor(shape, ring);
    if (overlap === false) continue;
    chargeSteps(400);
    const span = c.entry.node.seed.span;
    const relatedSpans = other.span
      ? [{ span: other.span, file: other._file, message: "Other shape here" }]
      : undefined;
    if (overlap === undefined)
      return diag("E_ROOM_WALL_SHAPE", "Cannot check the floor against a slanted or curved shape.", span, {
        relatedSpans,
        hints: ["Draw an explicit room polygon."],
      });
    if (other.kind === "room")
      return diag("E_ROOM_SEED_DUPLICATE", "This floor overlaps an explicitly drawn room.", span, {
        relatedSpans,
        hints: ["Check for a missing divider or keep just one room."],
      });
    return diag(
      "E_ROOM_SEED_OUTSIDE",
      other.kind === "void" ? "The room point is on or inside a void." : "The selected floor includes outdoor ground.",
      span,
      { relatedSpans, hints: ["Put the point on indoor floor and leave any courtyard unseeded."] },
    );
  }
}

function roomOf(e: Request, shape: WallRoom, ctx: ResolveCtx): RRoom {
  const n = e.node;
  const labelAt = n.labelAt && ctx.snapPt(ctx.evalPt(n.labelAt));
  chargeSteps(12 + (shape.poly?.length ?? 4));
  if (labelAt && !pointInPolygon(labelAt.x, labelAt.y, roomRing(shape)))
    ctx.diag(labelOutsideDiag(ctx.id, labelAt, n.labelAtSpan ?? n.span));
  return boardsWithinBound(
    {
      kind: "room",
      id: e.id,
      at: shape.at,
      size: shape.size,
      ...(shape.poly && { poly: shape.poly }),
      ...(labelAt && { labelAt, _labelAtSpan: n.labelAtSpan }),
      label: n.label !== undefined ? ctx.evalStr(n.label) : undefined,
      ...(n.uses && { uses: n.uses }),
      ...floorOf(n, ctx),
      span: n.span,
    },
    n,
    ctx,
  );
}

// The subdivision has already removed collinear stations. Placement only
// changes traversal, start vertex and the last few binary digits.
function matches(room: RRoom, shape: WallRoom) {
  chargeSteps(8 * ((room.poly?.length ?? 4) + (shape.poly?.length ?? 4)));
  const a = roomRing(room),
    b = roomRing(shape);
  if (a.length !== b.length) return false;
  const same = (p: Point, q: Point) =>
    Math.abs(p.x - q.x) <= Number.EPSILON * MODEL_RANGE_MM && Math.abs(p.y - q.y) <= Number.EPSILON * MODEL_RANGE_MM;
  const start = b.findIndex((p) => same(p, a[0]!));
  if (start < 0) return false;
  const dir = same(b[(start + 1) % b.length]!, a[1]!) ? 1 : -1;
  return a.every((p, i) => same(p, b[(start + b.length + dir * i) % b.length]!));
}

export function wallRooms(entries: Entry[], origins: Map<ResolvedElement, Entry>, expansion: Diagnostic[]) {
  chargeSteps(3 * entries.length);
  const requests = entries.filter((e): e is Request => e.node.kind === "room" && !!e.node.seed);
  const selected = new Map<Entry, Claim>();
  // The final domain and AF3 sweeps may lose a wall after local selection.
  // Keep enclosure reports provisional until the storey has all its inputs.
  const provisional: Diagnostic[] = [];
  const standingWall = (e: Entry) => e.node.kind === "wall" && e.node.status !== "demolish";
  const unavailable = (e: Entry) =>
    standingWall(e) &&
    (e.poisoned ||
      !e.resolved ||
      (e.resolved.kind === "wall" && (!e.resolved.points.length || e.resolved.thickness <= 0)));
  let root: Local | undefined;
  const group = (grp: ResolveGroup, rooms: RRoom[], reports: Diagnostic[]) => {
    if (grp.frame) chargeSteps(grp.frame.prefix.length + 1);
    const prefix = grp.frame ? grp.frame.prefix + "." : "";
    const pending = new Map<string, Request>();
    const own: Request[] = [];
    // Include the prefix comparison even for siblings with a long common name.
    chargeSteps((4 + prefix.length) * requests.length);
    for (const e of requests) {
      const frame = e.frame?.prefix;
      if (e.frame === grp.frame) {
        own.push(e);
        pending.set(e.id, e);
      } else if (frame?.startsWith(prefix)) {
        chargeSteps(2 * frame.length + e.id.length + 2);
        pending.set(frame.slice(prefix.length) + "." + e.id, e);
      }
    }
    if (!pending.size) return;
    const first = pending.values().next().value!;
    site(first);
    let failed = false;
    const fail = (e: Entry, d: Diagnostic) => {
      if (!failed) reports.push(problem(e, d));
      failed = true;
    };
    chargeSteps(3 * grp.entries.length + 3 * rooms.length);

    const inherited = rooms.length;
    // The second pass appends our rooms. Restore the group's source order
    // before any opening can choose between two touching rooms.
    const restoreOrder = () => {
      if (!own.length) return;
      chargeSteps(4 * rooms.length + 2 * grp.entries.length);
      const byId = new Map<string, RRoom>();
      for (let i = inherited; i < rooms.length; i++) byId.set(rooms[i]!.id, rooms[i]!);
      let i = inherited;
      for (const e of grp.entries) {
        if (e.node.kind !== "room") continue;
        const r = byId.get(e.id);
        if (r) rooms[i++] = r;
      }
    };
    chargeSteps(expansion.length);
    for (const d of expansion) {
      if (d.code !== "E_DATUM_BEFORE_ROOMS" || !d.span || d.instance !== grp.frame?.prefix) continue;
      const name = prematureDatum.get(d.span);
      if (!name) continue;
      chargeSteps(name.length + 1);
      const target = pending.get(splitDatum(name)!.room);
      if (target) {
        Object.assign(d, dependency(target, d.span));
        failed = true;
      }
    }
    const early = (rs: RRoom[]) => {
      chargeSteps(2 * rs.length);
      return rs.filter((r) => !pending.has(r.id));
    };
    const blocked = new Set<Entry>();
    for (const e of grp.entries) {
      const n = e.node;
      if (own.length && n.kind === "walls") fail(e, dependency(first, n.span));
      if (n.kind === "wall" && n.relation) {
        const rel = n.relation;
        chargeSteps(rel.kind === "between" ? 2 : rel.rooms.length);
        const names = rel.kind === "between" ? [rel.a, rel.b] : rel.rooms;
        const ref = names.find((r) => pending.has(r.id));
        if (ref || own.length) {
          // The early table deliberately omits these rooms. Do not ask the
          // ordinary wall resolver to look them up and report unknown ids.
          blocked.add(e);
          fail(e, dependency(ref ? pending.get(ref.id)! : first, ref?.span ?? rel.span));
        }
      }
      if (n.kind === "room" && n.rel) {
        const target = pending.get(n.rel.ref);
        if (target) fail(e, dependency(target, wordSpanOf(n.rel) ?? n.span));
      }
    }
    let reading: Request | undefined;
    const reader =
      (read: DatumReader): DatumReader =>
      (name, span, report) => {
        chargeSteps(1 + name.length);
        const datum = splitDatum(name);
        const target = datum && (reading ?? pending.get(datum.room));
        if (!target) return read(name, span, report);
        if (!failed) report(dependency(target, span, !!reading));
        failed = true;
        return POISON; // error value: E_ROOM_WALL_DEPENDENCY
      };
    const points: Claim[] = [];
    const read = (e: Entry, ctx: ResolveCtx) => {
      const entry = e as Request;
      site(entry);
      chargeSteps(6);
      reading = entry;
      const point = ctx.snapPt(ctx.evalPt(entry.node.seed.point));
      reading = undefined;
      points.push({ entry, point });
      if (!(Math.abs(point.x) <= MODEL_RANGE_MM && Math.abs(point.y) <= MODEL_RANGE_MM))
        fail(entry, diag("E_OUT_OF_RANGE", "The room point is outside the model range.", entry.node.seed.span));
    };
    const measure = (walls: RWall[]) => {
      chargeSteps(points.length);
      if (!own.length || failed || points.some((c) => c.entry.poisoned)) return;
      site(own[0]!);
      // The general short-wall flag includes demolished walls. Only the
      // standing walls of this group are inputs to its local measurement.
      chargeSteps(grp.entries.length);
      if (grp.entries.some(unavailable)) return;
      chargeSteps(3 * walls.length + 6 * points.length);
      // A group must enclose its own rooms without help from another instance.
      const standing = walls.filter((w) => w.status !== "demolish" && !w._instance);
      // The root is already in plan coordinates. Leave a bad wall to the
      // number-domain check, without constructing an arrangement from it.
      if (!grp.frame) {
        for (const w of standing) {
          chargeSteps(w.points.length);
          if (w.points.some((p) => Math.abs(p.x) > MODEL_RANGE_MM || Math.abs(p.y) > MODEL_RANGE_MM)) return;
        }
      }
      const local = localWallRooms(
        standing,
        points.map((c) => c.point),
      );
      if (!grp.frame) root = local;
      const r = local.result;
      if (!r.ok) {
        provisional.push(refused(r, points, standing, origins));
        return;
      }
      for (const [i, c] of points.entries()) {
        c.shape = r.rooms[i]!;
        selected.set(c.entry, c);
      }
    };
    return {
      early,
      blocked,
      restoreOrder,
      reader,
      read,
      measure,
      own,
      room: (e: Entry, ctx: ResolveCtx) => {
        const c = selected.get(e);
        return c ? roomOf(c.entry, c.shape!, ctx) : undefined;
      },
    };
  };

  function withdraw(poisoned: Set<ResolvedElement>, outside: Set<ResolvedElement>, dropped: Set<Entry>) {
    if (!selected.size && !provisional.length) return;
    chargeSteps(entries.length);
    const missing = entries.some(
      (e) =>
        unavailable(e) ||
        ((e.node.kind === "walls" || standingWall(e)) &&
          (dropped.has(e) || (e.resolved && (outside.has(e.resolved) || poisoned.has(e.resolved))))),
    );
    if (!missing) return;
    chargeSteps(selected.size);
    for (const e of selected.keys()) if (e.resolved) poisoned.add(e.resolved);
    selected.clear();
    provisional.length = 0;
  }

  function verify(walls: RWall[], elements: ResolvedElement[], reports: Diagnostic[]) {
    chargeSteps(provisional.length);
    for (const d of provisional) reports.push(d);
    if (provisional.length || !selected.size) return;
    chargeSteps(12 * requests.length + 4 * walls.length + elements.length);
    const claims: Claim[] = [];
    const present = new Set(elements);
    for (const entry of requests) {
      const c = selected.get(entry);
      if (c && entry.resolved && present.has(entry.resolved))
        claims.push({ entry, point: entry.frame ? tp(entry.frame, c.point) : c.point });
    }
    if (!claims.length) return;
    site(claims[0]!.entry);
    const standing = walls.filter((w) => w.status !== "demolish");
    const ends = standing.map((w) => wallEndsOf(w));
    const same =
      root && claims.length === selected.size && claims.every((c) => !c.entry.frame) && root.unchanged(standing, ends);
    const result = same
      ? root!.result
      : roomsFromWalls(
          standing,
          claims.map((c) => c.point),
          ends,
        );
    if (!result.ok) {
      reports.push(refused(result, claims, standing, origins));
      return;
    }
    chargeSteps(3 * claims.length);
    const inferred = new Set(claims.map((c) => c.entry.resolved!));
    for (const [i, c] of claims.entries()) {
      const e = c.entry;
      site(e);
      const room = e.resolved as RRoom;
      const shape = result.rooms[i]!;
      const clash = conflict(c, shape, elements, inferred);
      if (clash) {
        reports.push(problem(e, clash));
        return;
      }
      if (!matches(room, shape)) {
        reports.push(
          problem(
            e,
            diag("E_ROOM_WALL_SHAPE", "The final walls change this room's outline.", e.node.seed.span, {
              hints: ["Check the placed walls or draw an explicit room polygon."],
            }),
          ),
        );
        return;
      }
      chargeSteps(3 * shape.walls.length + 2);
      wallRoomSource.set(room, { point: c.point, walls: shape.walls.map((i) => standing[i]!.id) });
    }
  }
  return { group, withdraw, verify };
}
