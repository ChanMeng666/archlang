/**
 * Resolve the room requests of one storey. Each group claims its local floors in
 * one subdivision, after its walls but before its openings. Recheck placed rooms
 * against the final standing bands. Only the optional measurement path imports
 * the subdivision, so an ordinary embed does not load it.
 *
 * @budget Prepay the entry, wall and claim lists, each copied point and
 * comparison. The geometry helper meters its own walks on this same meter.
 */
import type { Point, RoomNode } from "../ast.js";
import type { Diagnostic, Span } from "../diagnostics.js";
import { diag } from "../diag.js";
import { boardsWithinBound, floorOf, labelOutsideDiag } from "../elements/room.js";
import { chargeSteps, type DatumReader, POISON, stepSite } from "../expr.js";
import { tp } from "../frame.js";
import { pointInPolygon } from "../geometry/polygon.js";
import { localWallRooms, roomsFromWalls, type RoomsFromWalls, type WallRoom } from "../geometry/room-from-walls.js";
import { roomRing } from "../geometry/room-ring.js";
import { wordSpanOf } from "../id-spans.js";
import { MODEL_RANGE_MM } from "../num-format.js";
import type { ResolveCtx } from "../registry.js";
import { splitDatum } from "../room-datums.js";
import { type Entry, stampProvenance } from "./expand.js";
import type { ResolveGroup } from "./groups.js";
import { wallEndsOf } from "./side-tables.js";
import type { RRoom, RWall, ResolvedElement } from "./types.js";

type Request = Entry & { node: RoomNode & { seed: NonNullable<RoomNode["seed"]> } };
type Claim = { entry: Request; point: Point; shape?: WallRoom };
type Local = ReturnType<typeof localWallRooms>;

const site = (e: Request) => stepSite(e.node.seed.span, e.file, e.frame);
const problem = (e: Entry, d: Diagnostic) => stampProvenance(d, e.frame, e.file);
function dependency(e: Request, span?: Span): Diagnostic {
  chargeSteps(256);
  return diag("E_ROOM_WALL_DEPENDENCY", "This room is known only after the walls have been resolved.", span, {
    relatedSpans: [{ span: e.node.seed.clauseSpan, message: "Room requested here", file: e.file }],
    hints: ["Give the wall explicit points or give the room an independent shape."],
  });
}

function refused(r: Extract<RoomsFromWalls, { ok: false }>, claims: Claim[], walls: RWall[]): Diagnostic {
  chargeSteps(256);
  const e = claims[r.seed ?? 0]!.entry;
  if (r.wall !== undefined) chargeSteps(walls.length);
  return problem(e, diag("E_ROOM_WALL_SHAPE", "The walls do not define a single room.", e.node.seed.span));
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

export function wallRooms(entries: Entry[]) {
  chargeSteps(3 * entries.length);
  const requests = entries.filter((e): e is Request => e.node.kind === "room" && !!e.node.seed);
  const selected = new Map<Entry, Claim>();
  let root: Local | undefined;
  const group = (grp: ResolveGroup, rooms: RRoom[], reports: Diagnostic[]) => {
    const prefix = grp.frame ? grp.frame.prefix + "." : "";
    const pending = new Map<string, Request>();
    const own: Request[] = [];
    chargeSteps(4 * requests.length);
    for (const e of requests) {
      const frame = e.frame?.prefix;
      if (e.frame === grp.frame) {
        own.push(e);
        pending.set(e.id, e);
      } else if (frame?.startsWith(prefix)) {
        chargeSteps(frame.length + e.id.length + 2);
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

    const early = (rs: RRoom[]) => {
      chargeSteps(2 * rs.length);
      return rs.filter((r) => !pending.has(r.id));
    };
    for (const e of grp.entries) {
      const n = e.node;
      if (own.length && (n.kind === "walls" || (n.kind === "wall" && n.relation))) {
        fail(e, dependency(first, n.kind === "walls" ? n.span : n.relation?.span));
      }
      if (n.kind === "room" && n.rel) {
        const target = pending.get(n.rel.ref);
        if (target) fail(e, dependency(target, wordSpanOf(n.rel) ?? n.span));
      }
    }
    const reader =
      (read: DatumReader): DatumReader =>
      (name, span, report) => {
        chargeSteps(1 + name.length);
        const datum = splitDatum(name);
        const target = datum && pending.get(datum.room);
        if (!target) return read(name, span, report);
        if (!failed) report(dependency(target, span));
        failed = true;
        return POISON;
      };
    const points: Claim[] = [];
    const read = (e: Entry, ctx: ResolveCtx) => {
      const entry = e as Request;
      site(entry);
      chargeSteps(6);
      const point = ctx.snapPt(ctx.evalPt(entry.node.seed.point));
      points.push({ entry, point });
      if (!(Math.abs(point.x) <= MODEL_RANGE_MM && Math.abs(point.y) <= MODEL_RANGE_MM))
        fail(entry, diag("E_OUT_OF_RANGE", "The room point is outside the model range.", entry.node.seed.span));
    };
    const measure = (walls: RWall[]) => {
      chargeSteps(points.length);
      if (!own.length || failed || points.some((c) => c.entry.poisoned)) return;
      site(own[0]!);
      chargeSteps(3 * walls.length + 6 * points.length);
      // A group must enclose its own rooms without help from another instance.
      const standing = walls.filter((w) => w.status !== "demolish" && !w._instance);
      const local = localWallRooms(
        standing,
        points.map((c) => c.point),
      );
      if (!grp.frame) root = local;
      const r = local.result;
      if (!r.ok) {
        reports.push(refused(r, points, standing));
        return;
      }
      for (const [i, c] of points.entries()) {
        c.shape = r.rooms[i]!;
        selected.set(c.entry, c);
      }
    };
    return {
      early,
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

  function verify(walls: RWall[], elements: ResolvedElement[], reports: Diagnostic[]) {
    if (!selected.size) return;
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
      reports.push(refused(result, claims, standing));
      return;
    }
    for (const [i, c] of claims.entries()) {
      const e = c.entry;
      site(e);
      const room = e.resolved as RRoom;
      const shape = result.rooms[i]!;
      if (!matches(room, shape)) {
        reports.push(
          problem(e, diag("E_ROOM_WALL_SHAPE", "The final walls change this room's outline.", e.node.seed.span)),
        );
        return;
      }
    }
  }
  return { group, verify };
}
