/**
 * The edits that put an opening on a wall, held to what stands in the way besides `keepOuts` (RM9.704): a wall
 * whose end stands against the run on its cap, a curve that passes it part-way along (`./wall-bodies.ts`), and a
 * column in front of a door or doorway, one a placed component draws included. Where another wall meets the
 * host between its ends, a position past the wall's end is moved to one of several rooms, which a person
 * confirms. An off-wall edit also has to show that its wall is the one meant (RM9.915). A position the refusal of a relational opening offers is held to the
 * same walls and columns (RM9.951, {@link obstacles}).
 *
 * It is marked free of side effects, so a page whose chunk only names this file's importers leaves it out.
 *
 * Every compile has these but the playground page's own outside its editor, which takes `EDIT_ADVICE`
 * (`./publish-fixes.ts`): it leaves every place to review. The page offers no edit there, and the prompt it copies for
 * an assistant carries the catalogue's advice, never an edit. The editor's compile loads these with `lint`.
 */

import { difference, distanceBetween, pointAt } from "./algebra/coordinates.js";
import { connectorConnection, connectorFaces } from "./analyze/connectors.js";
import { DEFAULT_TOL, pointInRoomBox, pointOnRoomEdge, roomBox, type RoomBox } from "./analyze/rooms.js";
import type { Point } from "./ast.js";
import {
  attachPosFix,
  type Doorway,
  type Meant,
  type PositionFix,
  UNCHECKED,
  type WallChecks,
} from "./attach-pos-fix.js";
import { DIAGNOSTIC_STEPS, tryChargeAdvice } from "./expr.js";
import { distPointToWallSegment, segmentDirAt, segmentLength, segmentsOfWall, type WallSegment } from "./geometry.js";
import { arcSteps, arcTessellate } from "./geometry/arc.js";
import { wallEndFaces } from "./geometry/free-ends.js";
import { cross2, dot2, sub2 } from "./geometry/intersect.js";
import { DOORWAY_WIDTH_MM } from "./geometry/rect.js";
import { rectRing } from "./geometry/polygon.js";
import { alongHost, clearAt, straightRun, type Stretch } from "./host-spot.js";
import type { RColumn, RDoor, ROpening, RRoom, RWall, RWindow } from "./ir.js";
import {
  activeLeafWidth,
  FLUSH_MM,
  JUNCTION_EPS,
  type JunctionSpan,
  MEET_TOL_MM,
  openBoundaryIds,
  PARALLEL_SIN,
  requiredOpeningNib,
  standingJunctionSpans,
  unitOf,
} from "./opening-junctions.js";
import { pairReads } from "./lint/pair-steps.js";
import { sortSteps } from "./room-tiling.js";
import { type EditAdvice, publishFixes } from "./publish-fixes.js";
import { resolveAllUnmemoisedWith } from "./resolve-unmemoised.js";
import {
  bodyReads,
  DOORWAY_LANDING_MM,
  junctionWallKey,
  ringIn,
  type WallBody,
  wallBodies,
  wallBodySpans,
} from "./wall-bodies.js";

/** A read of `n` plain comparisons, as `lint` counts it. A small one is covered by the diagnostic's fixed charge. */
const pay = (n: number): boolean => pairReads(n) <= DIAGNOSTIC_STEPS || tryChargeAdvice(pairReads(n));

/** {@link pay} of a count of steps. */
const afford = (steps: number): boolean => steps <= DIAGNOSTIC_STEPS || tryChargeAdvice(steps);

/** What the edits of one group of walls share: it is read once, however many openings want a place. */
interface Group {
  segs: number;
  voided: ReadonlySet<string>;
  list: readonly WallBody[];
  /** {@link isCapped} of an end, by the wall and the end. */
  caps: Map<string, boolean>;
}

const GROUPS = new WeakMap<readonly RWall[], Group>();

/** The group's ends and curves, or null past the allowance. */
function groupOf(walls: readonly RWall[], all: readonly WallSegment[]): Group | null {
  const had = GROUPS.get(walls);
  if (had?.segs === all.length) return had;
  if (!pay(4 * all.length)) return null;
  const voided = openBoundaryIds(walls);
  const closed = new Set(walls.filter((w) => w.closed).map((w) => w.id));
  const list = wallBodies(all, voided, (id) => !closed.has(id));
  const group: Group = { segs: all.length, voided, list, caps: new Map() };
  GROUPS.set(walls, group);
  return group;
}

/**
 * Is this end of a wall drawn with its square cap? The answer `./ir/side-tables.ts` holds is not settled while a
 * group resolves, so it is asked here, of the ends whose cap could reach `host` and the walls that touch them.
 * Past the allowance an end counts as capped: the place is then refused, never offered wrongly.
 */
function isCapped(
  { s }: WallBody,
  end: "a" | "b",
  host: WallSegment,
  walls: readonly RWall[],
  { segs, caps }: Group,
): boolean {
  const p = s[end];
  if (distPointToWallSegment(p, host) > host.thickness + s.thickness + MEET_TOL_MM) return false;
  const key = `${s.wallId}|${end}`;
  const had = caps.get(key);
  if (had !== undefined) return had;
  if (!tryChargeAdvice(segs)) return true;
  const near = walls.filter(
    (w) =>
      w.status !== "demolish" &&
      segmentsOfWall(w).some(
        (o) => o.wallId === s.wallId || distPointToWallSegment(p, o) <= (o.thickness + s.thickness) / 2 + MEET_TOL_MM,
      ),
  );
  const n = near.reduce((k, w) => k + segmentsOfWall(w).length, 0);
  const own = near.findIndex((w) => w.id === s.wallId);
  const capped =
    near.length === 1 || !tryChargeAdvice(n * n) || !wallEndFaces(near)?.[own]?.[end === "a" ? "start" : "end"];
  caps.set(key, capped);
  return capped;
}

/** How far a door's leaf comes out of the wall, at its most (`./elements/door-panels.ts`): a hinged leaf its width, a
 *  folded one its half, a garage door's panel as deep as it is drawn with no `lift`. A panel that slides stays by the wall. */
function reachOf(o: Doorway): number {
  if (!o.doorKind || o.doorKind === "double") return activeLeafWidth(o);
  if (o.doorKind === "bifold") return o.width / 2;
  return o.doorKind === "garage" ? Math.min(o.width / 2, 1200) : 0;
}

/** A wall segment's centreline as straight pieces. */
const pieces = (s: WallSegment): readonly Point[] => (s.arc ? arcTessellate(s.arc) : [s.a, s.b]);

/** Where `s` meets `host`: an end of it that stands against the host, or a crossing of the centrelines. */
function contacts(s: WallSegment, host: WallSegment, line: readonly Point[], reach: number): Point[] {
  const met = [s.a, s.b].filter((p) => distPointToWallSegment(p, host) <= reach);
  const other = pieces(s);
  for (let i = 1; i < line.length; i++)
    for (let j = 1; j < other.length; j++) {
      const [p, q, o] = [line[i - 1]!, line[i]!, other[j - 1]!];
      const [d, e] = [sub2(q, p), sub2(other[j]!, o)];
      const den = cross2(d, e);
      if (den === 0) continue;
      const [t, u] = [cross2(sub2(o, p), e) / den, cross2(sub2(o, p), d) / den];
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) met.push(pointAt(p.x + d.x * t, p.y + d.y * t));
    }
  return met;
}

/** {@link WallChecks.choice} of a wall, by how many segments its group had: one read for all the openings on it. */
const CHOICES = new WeakMap<RWall, { of: number; note: string }>();

/**
 * Does a straight wall's centreline reach a face of `host`'s line, or run along it? Then `wallBodySpans` leaves its
 * ends to `junctionSpans`, and nothing has to ask whether they are drawn square ({@link isCapped}).
 */
function readOn(host: WallSegment, s: WallSegment): boolean {
  const u = unitOf(difference(host.b, host.a));
  const way = unitOf(difference(s.b, s.a));
  if (!u || !way) return false;
  const sin = cross2(u, way);
  if (Math.abs(sin) < PARALLEL_SIN) return true;
  const y = cross2(u, difference(s.a, host.a));
  return [-host.thickness / 2, host.thickness / 2].some((c) => {
    const t = (c - y) / sin;
    return t >= -MEET_TOL_MM && t <= segmentLength(s) + MEET_TOL_MM;
  });
}

/** The walls that stand in `host` and that `junctionSpans` does not read, by the spans `lint` reports them at. */
function bodySpans(host: WallSegment, all: readonly WallSegment[], walls: readonly RWall[]): JunctionSpan[] | null {
  const group = groupOf(walls, all);
  if (!group) return null;
  if (host.arc || group.list.length === 0) return [];
  if (!pay(bodyReads(group.list))) return null;
  const near = group.list.flatMap((b): WallBody[] => {
    // The host itself is not in its own way.
    if (
      b.s.wallId === host.wallId &&
      !b.s.arc &&
      distPointToWallSegment(b.s.a, host) + distPointToWallSegment(b.s.b, host) <= MEET_TOL_MM
    )
      return [];
    if (!b.s.arc && readOn(host, b.s)) return [];
    const cap = {
      a: b.cap.a && isCapped(b, "a", host, walls, group),
      b: b.cap.b && isCapped(b, "b", host, walls, group),
    };
    return b.s.arc || cap.a || cap.b ? [{ ...b, cap }] : [];
  });
  if (near.length === 0) return [];
  return wallBodySpans(host, near, standingJunctionSpans(host, all, group.voided)).filter((j) => j.foot !== undefined);
}

/** {@link JunctionSpan}s as stretches of `host`, each with the wall a jamb needs beside it. */
const stretchesOf = (host: WallSegment, spans: readonly JunctionSpan[], flush: boolean): Stretch[] =>
  spans.map(({ lo, hi, nib = requiredOpeningNib(host.thickness) }) => {
    const strip: Stretch = { lo: lo - nib, hi: hi + nib };
    // A cased opening can use the wall's face as its jamb, as `keepOuts` has it.
    if (flush)
      strip.allows = (c, half) => {
        const gap = Math.max(lo - c - half, c - half - hi);
        return gap >= -JUNCTION_EPS && gap <= FLUSH_MM;
      };
    return strip;
  });

/** What stands in `host` besides what `keepOuts` reads: {@link WallChecks.bodies} without the vertices. */
function standing(
  host: WallSegment,
  all: readonly WallSegment[],
  walls: readonly RWall[],
  flush = false,
): Stretch[] | null {
  const spans = bodySpans(host, all, walls);
  return spans && stretchesOf(host, spans, flush);
}

/** How far from a wall's centreline a door's or a doorway's clear depth reaches: its landing, and a leaf that swings. */
const depthOf = (o: Doorway, host: WallSegment): number =>
  Math.max(DOORWAY_LANDING_MM, o.kind === "door" ? reachOf(o) : 0) + host.thickness / 2;

/**
 * The columns that stand before a straight wall, on either side of it, along the direction `u` from `from`. Which way
 * a leaf swings is not settled yet, so a column on the side it does not swing to counts as far out too.
 *
 * A cased opening wider than a doorway is blocked only where no doorway's width of it stays clear
 * (`openingBlock`, `./geometry/door-rects.ts`). So the columns with less than that between them stand as one, which
 * the opening may reach past by what it has to spare: a stretch grown smaller by that at each end, its ends crossed
 * where a column is narrower than that.
 */
function columnSpans(
  o: Doorway,
  from: Point,
  u: Point,
  host: WallSegment,
  columns: readonly RColumn[],
): JunctionSpan[] {
  // One that only touches the depth is clear of it.
  const depth = depthOf(o, host) - JUNCTION_EPS;
  const spans = columns.flatMap((c): JunctionSpan[] => {
    const ring = rectRing({ ...c.at, ...c.size }).map((p) => {
      const d = difference(p, from);
      return pointAt(dot2(d, u), cross2(u, d));
    });
    const span = ringIn(ring, depth);
    return span ? [{ ...span, wall: host, nib: 0 }] : [];
  });
  const spare = o.kind === "opening" ? o.width - DOORWAY_WIDTH_MM : 0;
  if (spare <= 0) return spans;
  const joined: JunctionSpan[] = [];
  for (const j of spans.sort((p, q) => p.lo - q.lo)) {
    const last = joined.at(-1);
    if (last && j.lo - last.hi < DOORWAY_WIDTH_MM) last.hi = Math.max(last.hi, j.hi);
    else joined.push(j);
  }
  return joined.map((j) => ({ ...j, lo: j.lo + spare, hi: j.hi - spare }));
}

const obstacles: NonNullable<PositionFix["obstacles"]> = {
  // The host is read with the whole straight run it is part of: a wall past a vertex, or past a joint where another
  // wall carries its line on, stands too near a jamb on this side of it all the same.
  walls(host, all, walls) {
    if (host.arc || !pay(7 * all.length)) return host.arc ? [] : null;
    const voided = openBoundaryIds(walls);
    const { run, offset, owns } = straightRun(host, all, voided);
    const spans = bodySpans(run, all, walls);
    if (!spans) return null;
    const len = segmentLength(host);
    const need = requiredOpeningNib(host.thickness);
    const mine = (j: JunctionSpan): JunctionSpan => ({ ...j, lo: j.lo - offset, hi: j.hi - offset });
    // What is out of reach of every jamb on the host would only lengthen the search.
    const near = (j: JunctionSpan): boolean => j.lo < len + need && j.hi > -need;
    const out = spans.map(mine).filter(near);
    if (run !== host) {
      if (!pay(14 * all.length)) return null;
      // The refusal reads the walls that touch the host itself, and of a curve only the foot it stands there on.
      const read = new Set(standingJunctionSpans(host, all, voided).map(junctionWallKey));
      for (const j of standingJunctionSpans(run, all, voided).map(mine))
        if (near(j) && !owns(j.wall) && !read.has(junctionWallKey(j))) out.push(j);
    }
    return out;
  },
  columns(o, host, seen) {
    const u = unitOf(difference(host.b, host.a));
    if (o.kind === "window" || host.arc || !u) return [];
    const columns = seen(pay);
    if (!columns || !pay(8 * columns.length)) return null;
    if (o.width > DOORWAY_WIDTH_MM && !afford(sortSteps(columns.length))) return null;
    const len = segmentLength(host);
    return columnSpans(o, host.a, u, host, columns).filter(
      (j) => Math.min(j.lo, j.hi) < len && Math.max(j.lo, j.hi) > 0,
    );
  },
};

const CHECKS: WallChecks = {
  bodies(host, all, walls, panel) {
    const found = standing(host, all, walls);
    if (!found || host.arc || !(panel.a > 0 || panel.b > 0)) return found;
    // `W_POCKET_RUN` takes a vertex on a straight run for the end of the panel's space.
    const len = segmentLength(host);
    const stops = all.flatMap((s): Stretch[] => {
      const v = s.wallId === host.wallId && !s.arc ? alongHost(host, s.a) : undefined;
      return v !== undefined && v > MEET_TOL_MM && v < len - MEET_TOL_MM ? [{ lo: v - panel.b, hi: v + panel.a }] : [];
    });
    return [...found, ...stops];
  },
  choice(wall, segs, all) {
    const had = CHOICES.get(wall);
    if (had?.of === all.length) return had.note;
    const others = all.filter((s) => s.wallId !== wall.id && s.thickness > 0);
    const count = (of: readonly WallSegment[]) => of.reduce((n, s) => n + (s.arc ? arcSteps(s.arc) : 1), 0);
    if (!pay(8 * count(segs) * count(others))) return ", not checked for a wall that meets this one";
    // A wall that returns to its start has no end: what meets it there meets it between rooms too.
    const [a, b] = [segs[0]!.a, segs.at(-1)!.b];
    const ends = distanceBetween(a, b) <= MEET_TOL_MM ? [] : [a, b];
    const meets = segs.some((host) => {
      const line = pieces(host);
      return others.some((s) => {
        const reach = (host.thickness + s.thickness) / 2 + MEET_TOL_MM;
        return contacts(s, host, line, reach).some((p) => ends.every((e) => distanceBetween(p, e) > reach));
      });
    });
    const note = meets ? ". Another wall meets this one, so check that it is in the right room" : "";
    CHOICES.set(wall, { of: all.length, note });
    return note;
  },
  front(o, at, run, seen) {
    if (o.kind === "window") return "";
    const columns = seen?.(pay);
    // The stretches of a wide opening are sorted.
    const reads = o.width > DOORWAY_WIDTH_MM ? sortSteps : (n: number) => n;
    if (!columns || !afford(reads(columns.length))) return UNCHECKED;
    const half = o.width / 2 - JUNCTION_EPS;
    return columnSpans(o, at, segmentDirAt(run, at), run, columns).some((j) => j.lo < half && j.hi > -half)
      ? ", where a column stands in front of it"
      : "";
  },
};

/** Advice steps {@link wallIsMeant} is charged for a room's corner: first whether the point is in the room or on
 *  its edge, then, for an edit that still stands, the reads of both faces of the wall at three stations. */
const POINT_STEPS = 2;
const FACE_STEPS = 6;

/** The rooms whose bounding box comes within `reach` of `p`, each corner of theirs charged `steps`. None when they
 *  cannot be paid for. The caller has paid for the list. */
function boxesNear(rooms: readonly RRoom[], p: Point, reach: number, steps: number): Map<string, RoomBox> | undefined {
  const boxes = new Map<string, RoomBox>();
  let corners = 0;
  for (const r of rooms) {
    const { at, size } = r;
    if (p.x < at.x - reach || p.x > at.x + size.w + reach || p.y < at.y - reach || p.y > at.y + size.h + reach)
      continue;
    boxes.set(r.id, roomBox(r));
    corners += r.poly?.length ?? 4;
  }
  return afford(steps * corners) ? boxes : undefined;
}

/** What a title says when the author, not the geometry, has to say which wall was meant. */
const WHICH_WALL = ", if that is the wall you meant";

/**
 * Does the source show that an opening written at `from`, off every wall, belongs on the wall it would land on
 * at `at` (RM9.915)? The nearest wall alone shows nothing: the opening's own wall may have been moved or deleted,
 * and how far away it is cannot tell a slip of the pen from that. Two things do:
 *
 * - its `wall <ref>` matches this one wall, by id or as the only wall of its category; or
 * - it stands on the boundary of exactly two rooms, and the wall divides the same two.
 *
 * Either way every room `from` stands in or on must be one the opening joins once attached, so it never leaves
 * its room, and an opening between two rooms never becomes one to the outside. Two such rooms must be what the
 * wall's two faces show. Where a face shows no floor, or the floors of two rooms, what the opening joins is read
 * off the edges near it, which a wall across the end of a missing partition touches too. `rooms` holds those of
 * placed components. Out of steps, or in a
 * component that holds no room, nothing is shown.
 */
function wallIsMeant(
  o: RDoor | RWindow | ROpening,
  at: Point,
  run: WallSegment,
  walls: readonly RWall[],
  { ref, rooms, placed }: Meant,
): boolean {
  // A placed component does not see the rooms around it, so one with none of its own cannot say what was joined.
  if (placed && !rooms.length) return false;
  if (!afford((ref ? walls.length : 0) + 2 * rooms.length)) return false;
  const named =
    !!ref && walls.filter((w) => w.status !== "demolish" && (w.id === ref || w.category === ref)).length === 1;
  const from = boxesNear(rooms, o.at, DEFAULT_TOL, POINT_STEPS);
  if (!from) return false;
  let edges = 0;
  const near: string[] = [];
  for (const [id, box] of from) {
    const on = pointOnRoomEdge(o.at, box, DEFAULT_TOL);
    if (on) edges++;
    if (on || pointInRoomBox(o.at, box)) near.push(id);
  }
  if (near.length > 2 || (!named && (edges !== 2 || near.length !== 2))) return false;
  // Further than the opening's own width and the wall's reach, a room's floor and edges are not read.
  const boxes = boxesNear(rooms, at, o.width + run.thickness + DEFAULT_TOL, FACE_STEPS);
  if (!boxes) return false;
  const c = { at, host: run, width: o.width };
  const faces = connectorFaces(c, boxes, undefined, DEFAULT_TOL);
  if (!faces || faces.some((f) => f.cover.length > 1)) return false;
  if (near.length === 2 && !faces.every((f) => f.cover.length === 1 && near.includes(f.cover[0]!.id))) return false;
  const { between, ambiguous } = connectorConnection(c, boxes, DEFAULT_TOL, "probe", undefined, faces);
  return !ambiguous && near.every((id) => between.includes(id));
}

/** The search with every place checked; `isMeant` says whether the source shows which wall an opening belongs on. */
const checkedBy = (key: string, isMeant: typeof wallIsMeant, unread?: PositionFix): PositionFix =>
  Object.assign((...[f, others, columns]: Parameters<PositionFix>) => attachPosFix(f, others, columns, CHECKS), {
    key,
    unread,
    obstacles,
    stands: ((o, at, half, run, all, walls, columns, meant) => {
      const bodies = standing(run, all, walls, o.kind === "opening");
      if (!bodies) return UNCHECKED;
      const c = alongHost(run, at);
      if (!run.arc && (c === undefined || !clearAt(c, half, bodies))) return null;
      const leaf: Doorway = { kind: o.kind, width: o.width, ...(o.kind === "door" ? { doorKind: o.doorKind } : {}) };
      const front = CHECKS.front(leaf, at, run, columns);
      return !meant || isMeant(o, at, run, walls, meant) ? front : front + WHICH_WALL;
    }) satisfies PositionFix["stands"],
  });

const checked: PositionFix = /* @__PURE__ */ checkedBy(
  "",
  wallIsMeant,
  /* @__PURE__ */ checkedBy("|unread", () => false),
);

/** `EDIT_ADVICE` with every place it offers checked. */
export const WALL_ADVICE: EditAdvice = { attachPosFix: checked, publishFixes, resolveAllUnmemoisedWith };
