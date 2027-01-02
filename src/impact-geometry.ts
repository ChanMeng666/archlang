/** Movement phrases and geometry comparisons shared by impact and its lock.
 *  The step meter pays for the segments and jambs before the comparison walks them. */
import { followsWalls } from "./roof-support.js";
import { CLEAR_ZONES } from "./ast.js";
import type { Point } from "./ast.js";
import type { WallChange } from "./diff.js";
import { chargeSteps } from "./expr.js";
import { type WallSegment, hasClosingSegment, segmentLength, segmentsOfWall } from "./geometry.js";
import { roomCurveCount, roomEdges } from "./geometry/room-ring.js";
import { ownSizes, sizesChange } from "./door-sizes.js";
import { revealChange, revealText } from "./elements/reveal.js";
import type { RClearAllow, RDoor, ResolvedElement, RFurniture, ROpening, RRoom, RWall, RWindow } from "./ir.js";
import {
  allowKey,
  backText,
  faceDetail,
  facesFloor,
  keyOf,
  sameCoordinate,
  sameFingerprint,
  seatedEdge,
  drainText,
  seatingText,
  sectionsText,
} from "./id-deltas.js";
import { mmNumber } from "./keep-mm.js";
import { keepHalfOf } from "./keep-summary.js";
import type { LockViolation } from "./lock.js";
import { fmt3, fmtHalfLattice, fmtMessage, roundAway } from "./num-format.js";
import { roomAsRewritten } from "./room-rewriting.js";
import { isVertical, type RVertical, tailEdge } from "./vertical.js";
import { jambs } from "./analyze/symmetry.js";

export const mm = (v: number): string => `${roundAway(v)} mm`;

export function offsetPhrase(o: { dx: number; dy: number }): string {
  const parts: string[] = [];
  if (Math.abs(o.dx) >= 0.5) parts.push(`${mm(Math.abs(o.dx))} ${o.dx > 0 ? "right" : "left"}`);
  if (Math.abs(o.dy) >= 0.5) parts.push(`${mm(Math.abs(o.dy))} ${o.dy > 0 ? "down" : "up"}`);
  return parts.length > 0 ? parts.join(", ") : "less than 1 mm";
}

export function wallDetail(w: Omit<WallChange, "name" | "category">): string {
  const thick =
    w.thicknessBeforeMm !== undefined && w.thicknessAfterMm !== undefined
      ? `thickness ${mm(w.thicknessBeforeMm)} → ${mm(w.thicknessAfterMm)}`
      : "";
  if (w.change === "moved") return `moved ${offsetPhrase(w.offset!)}${thick ? `; ${thick}` : ""}`;
  if (w.change === "resized")
    return `resized (${mm(w.lengthBeforeMm!)} → ${mm(w.lengthAfterMm!)} long${thick ? `; ${thick}` : ""})`;
  if (w.change === "rethickened") return thick;
  return w.change;
}

type Change = Pick<LockViolation, "change" | "detail" | "kind">;
type Segment = Pick<WallSegment, "a" | "b" | "arc">;

// Like impact's contact lines, put each coordinate on the sign-symmetric 0.001 mm
// lattice independently. Compare integer translations, never raw floating-point deltas.
const delta = (a: number, b: number) => (sameCoordinate(a, b) ? 0 : keepHalfOf(b) - keepHalfOf(a));
const measure = (v: number) => `${fmtHalfLattice(keepHalfOf(v))} mm`;
const offset = (a: Point, b: Point) => ({ dx: delta(a.x, b.x), dy: delta(a.y, b.y) });

function segments(e: RRoom | RWall): Segment[] {
  if (e.kind === "wall") return segmentsOfWall(e);
  return roomEdges(e).map((edge) => (edge.t === "line" ? edge : { a: edge.arc.a, b: edge.arc.b, arc: edge.arc }));
}

/** A single translation of every ordered segment. Endpoints, centre, radius and sweep
 * direction determine a circular arc, without comparing angles near their wrap point. */
function translation(a: Segment[], b: Segment[]): { dx: number; dy: number } | undefined {
  if (a.length !== b.length) return undefined;
  if (!a.length) return { dx: 0, dy: 0 };
  const { dx, dy } = offset(a[0]!.a, b[0]!.a);
  const follows = (p: Point, q: Point) => delta(p.x, q.x) === dx && delta(p.y, q.y) === dy;
  for (let i = 0; i < a.length; i++) {
    const p = a[i]!;
    const q = b[i]!;
    if (!follows(p.a, q.a) || !follows(p.b, q.b)) return undefined;
    if (p.arc && q.arc) {
      if (
        !follows(p.arc.center, q.arc.center) ||
        delta(p.arc.r, q.arc.r) ||
        Math.sign(p.arc.sweep) !== Math.sign(q.arc.sweep)
      )
        return undefined;
    } else if (p.arc || q.arc) return undefined;
  }
  return { dx: mmNumber(dx), dy: mmNumber(dy) };
}

/** When the overall length reads the same, name the vertex or arc that changed. */
function shapeDetail(a: Segment[], b: Segment[]): string {
  if (a.length !== b.length) return `segments ${a.length} → ${b.length}`;
  for (let i = 0; i < a.length; i++) {
    const p = a[i]!;
    const q = b[i]!;
    if (p.arc && q.arc && delta(p.arc.r, q.arc.r)) return `arc radius ${measure(p.arc.r)} → ${measure(q.arc.r)}`;
    for (const [u, v] of [
      [p.a, q.a],
      [p.b, q.b],
    ] as const) {
      const { dx, dy } = offset(u, v);
      if (dx || dy) return `vertex moved ${offsetPhrase({ dx: mmNumber(dx), dy: mmNumber(dy) })}`;
    }
  }
  return "curvature changed";
}

/** What `mirror` did to an element, or nothing. */
const mirrorDetail = (a: { _mirror?: true }, b: { _mirror?: true }): string[] =>
  a._mirror === b._mirror ? [] : [b._mirror ? "mirrored" : "no longer mirrored"];

/** A piece's written `clear` zones, where it changed. Compared as it is printed, on the 0.001 mm
 *  lattice: `0.3` and `0.1 + 0.2` are one clearance. */
function clearDetail(a: RFurniture, b: RFurniture): string {
  const said = (v: number | undefined): string => (v === undefined ? "none" : `${fmt3(v)} mm`);
  const allowed = (list: readonly RClearAllow[] | undefined): string =>
    (list ?? []).map((x) => ` allow ${x.kind}${x.within === undefined ? "" : ` within ${fmt3(x.within)} mm`}`).join("");
  const corners = (f: RFurniture): string => (f._clear?.corners ? `yes${allowed(f._clear.cornersAllow)}` : "none");
  const parts = CLEAR_ZONES.flatMap((side) => {
    const [was, is] = [said(a._clear?.[side]), said(b._clear?.[side])];
    const [had, has] = [a._clear?.[`${side}Allow`], b._clear?.[`${side}Allow`]];
    return was === is && allowKey(had) === allowKey(has)
      ? []
      : [`clear ${side} ${was}${allowed(had)} → ${is}${allowed(has)}`];
  });
  const key = (f: RFurniture): string | false => f._clear?.corners === true && allowKey(f._clear.cornersAllow);
  if (key(a) !== key(b)) parts.push(`clear corners ${corners(a)} → ${corners(b)}`);
  return parts.join(", ");
}

/** A piece's `seating`, where it changed. */
function seatingDetail(a: RFurniture, b: RFurniture): string {
  const [was, is] = [seatingText(a), seatingText(b)];
  if (was !== is) return `seating ${was} → ${is}`;
  return seatedEdge(a) !== seatedEdge(b) ? "seated at another edge" : "";
}

/** A piece's back line, where it changed: the way it faces and its depth, then the points that moved by more than
 *  `shift`, which the row already gives. */
function backDetail(a: RFurniture, b: RFurniture, shift?: { dx: number; dy: number }): string {
  const [was, is] = [backText(a), backText(b)];
  const said = was === is ? [] : [`back line ${was} → ${is}`];
  // One straight segment is a rectangle, whose place and size have rows of their own.
  if (a._back && b._back && (a.poly || b.poly)) {
    const moved = pointsMoved(a._back.points, b._back.points, shift ?? { dx: 0, dy: 0 });
    if (moved) said.push(`${said.length ? "" : "back line "}${moved}`);
  }
  return said.join(", ");
}

/** The points of a back line that are not where `shift` takes them, before and after; the whole line where their number
 *  changed. Written from its other end, it is the same line. At most six points a side. */
function pointsMoved(was: readonly Point[], is: readonly Point[], { dx, dy }: { dx: number; dy: number }): string {
  const at = (p: Point): string => `(${fmt3(p.x)},${fmt3(p.y)})`;
  const list = (ps: readonly Point[]): string => ps.map(at).join(" ");
  if (was.length !== is.length) return `points ${list(was)} → ${list(is)}`;
  const against = (to: readonly Point[]): string[] =>
    was.flatMap((p, i) => {
      const q = to[i]!;
      return sameCoordinate(p.x + dx, q.x) && sameCoordinate(p.y + dy, q.y) ? [] : [`${at(p)} → ${at(q)}`];
    });
  const [forth, back] = [against(is), against([...is].reverse())];
  const moved = back.length < forth.length ? back : forth;
  return moved.length ? `point${moved.length > 1 ? "s" : ""} ${moved.join(", ")}` : "";
}

/** What a `moved` or `resized` row leaves out of a worktop that turns a corner: its depth and the points that moved.
 *  A rectangle's row gives its size, which says both. */
export const bentDetail = (
  a: ResolvedElement | undefined,
  b: ResolvedElement | undefined,
  shift?: { dx: number; dy: number },
): string[] =>
  a?.kind === "furniture" && b?.kind === "furniture" && (a._back || b._back) && (a.poly || b.poly)
    ? [backDetail(a, b, shift)].filter((d) => d !== "")
    : [];

/** A tall cabinet's `sections`, where they changed. */
function sectionsDetail(a: RFurniture, b: RFurniture): string {
  const [was, is] = [sectionsText(a), sectionsText(b)];
  return was === is ? "" : `sections ${was} → ${is}`;
}

/** A shower's `drain channel`, where it changed. */
function drainDetail(a: RFurniture, b: RFurniture): string {
  const [was, is] = [drainText(a), drainText(b)];
  return was === is ? "" : `drain ${was} → ${is}`;
}

/** A piece's written `clear`, `seating`, `drain`, `back`, `sections` and `facing`, where they changed. */
export const pieceDetail = (a: RFurniture, b: RFurniture): string =>
  [
    clearDetail(a, b),
    seatingDetail(a, b),
    drainDetail(a, b),
    backDetail(a, b),
    sectionsDetail(a, b),
    a._facing === b._facing ? "" : `facing ${a._facing ?? "none"} → ${b._facing ?? "none"}`,
  ]
    .filter((p) => p !== "")
    .join("; ");

const entryDetail = (a: RVertical, b: RVertical): string[] =>
  tailEdge(a) === tailEdge(b) ? [] : [`entry ${tailEdge(a)} → ${tailEdge(b)}`];

/** Whether something is so, where that changed. */
const nowDetail = (was: boolean, is: boolean, yes: string, no: string): string[] => (was === is ? [] : [is ? yes : no]);

/** A `head` or `sill` that is written now, or no longer, or another. */
function writtenDetail(word: string, a: number | undefined, b: number | undefined): string[] {
  const [was, is] = [a, b].map((v) => (v === undefined ? undefined : `${fmt3(v)} mm`));
  if (was === is) return [];
  return [is === undefined ? `${word} no longer written` : was ? `${word} ${was} → ${is}` : `${word} written (${is})`];
}

/** Where a window's frame stands in its wall, where its clauses changed. */
export function revealDetail(a: ResolvedElement | undefined, b: ResolvedElement | undefined): string[] {
  const [was, is] = [a, b].map((w) => (w?.kind === "window" && w._reveal ? revealText(w._reveal) : "none"));
  return was === is ? [] : [revealChange(was!, is!)];
}

/** A door's own `leaf` and `clear opening`, where they changed. */
export function sizesDetail(a: ResolvedElement | undefined, b: ResolvedElement | undefined): string[] {
  const [was, is] = [a, b].map((d) => ownSizes(d?.kind === "door" ? d : undefined));
  return was === is ? [] : [sizesChange(was!, is!)];
}

/** What changed of a door's own sizes and of the fields `writtenAside` (`src/id-deltas.ts`) adds to an element's key. */
export function asideDetail(a: ResolvedElement, b: ResolvedElement): string {
  const parts = (): string[] => {
    if (a.kind === "furniture" && b.kind === "furniture") return [...mirrorDetail(a, b), pieceDetail(a, b)];
    if (a.kind === "stair" && b.kind === "stair") return [...entryDetail(a, b), ...mirrorDetail(a, b)];
    if (isVertical(a) && isVertical(b)) return entryDetail(a, b);
    if (a.kind === "dim" && b.kind === "dim")
      return [
        ...nowDetail(!!a._curve, !!b._curve, "now measures a curve", "no longer measures a curve"),
        ...(a.offset === 0 && b.offset === 0 ? mirrorDetail(a, b) : []),
      ];
    if (a.kind === "roof" && b.kind === "roof")
      return nowDetail(followsWalls(a), followsWalls(b), "now follows a wall", "no longer follows a wall");
    if (a.kind === "route" && b.kind === "route")
      return nowDetail(!!a._shown, !!b._shown, "now shown", "no longer shown");
    if (a.kind === "door" && b.kind === "door")
      return [faceDetail(a, b) ?? "", ...writtenDetail("head", a._head, b._head), ...sizesDetail(a, b)];
    if (a.kind === "opening" && b.kind === "opening") return writtenDetail("head", a._head, b._head);
    if (a.kind === "window" && b.kind === "window") {
      const [p, q] = [a._corner?.at, b._corner?.at];
      const sill = (w: typeof a): number | undefined => (w._sillAuthored ? w.sill : undefined);
      return [
        ...(p && q
          ? nowDetail(false, !sameCoordinate(p.x, q.x) || !sameCoordinate(p.y, q.y), "runs to another corner", "")
          : nowDetail(!!p, !!q, "runs to a corner", "no longer runs to a corner")),
        ...writtenDetail("sill", sill(a), sill(b)),
        ...writtenDetail("head", a._head, b._head),
        ...revealDetail(a, b),
      ];
    }
    return [];
  };
  return parts()
    .filter((p) => p !== "")
    .join("; ");
}

/** What a wall is drawn as, where it changed: its material, and the scale and angle of its hatch, each number
 *  compared as it prints, so the last bit of a sum is no change. Empty when nothing did. */
export function hatchDetail(a: RWall, b: RWall): string {
  const said = (what: string, p: string | number, q: string | number) => {
    const [was, now] = [p, q].map((v) => (typeof v === "number" ? fmtMessage(v) : v));
    return was === now ? [] : [`${what} ${was} → ${now}`];
  };
  return [
    ...said("material", a.material, b.material),
    ...said("hatch scale", a.hatchScale, b.hatchScale),
    ...said("hatch angle", a.hatchAngle, b.hatchAngle),
  ].join("; ");
}

/** What a wall is said to be, where it changed (RM9.491): its category, `status`, the side `retaining`
 *  names and whether `load_bearing` is written (an annotation, RM9.63). A wall with no `status` is `existing`. Empty when nothing did. */
export function wallWordsDetail(a: RWall, b: RWall): string {
  const said = (what: string, p: string, q: string) => (p === q ? [] : [`${what} ${p} → ${q}`]);
  return [
    ...said("category", a.category, b.category),
    ...said("status", a.status ?? "existing", b.status ?? "existing"),
    ...said("retaining", a.retaining ?? "none", b.retaining ?? "none"),
    ...said("load_bearing", a.loadBearing ? "written" : "none", b.loadBearing ? "written" : "none"),
  ].join("; ");
}

function boundaryChange(a: RWall | RRoom, b: RWall | RRoom): Change | undefined {
  // Reserve both segment walks and the possible length measurements before allocating.
  const size = (e: RWall | RRoom) => (e.kind === "wall" ? e.points.length : roomCurveCount(e));
  chargeSteps(1 + 6 * (size(a) + size(b)));
  const before = segments(a);
  const after = segments(b);
  const shift = translation(before, after);
  const kind = b.kind;
  if (a.kind === "wall" && b.kind === "wall") {
    const height = delta(a.height, b.height) ? `height ${measure(a.height)} → ${measure(b.height)}` : "";
    const beside = [height, hatchDetail(a, b), wallWordsDetail(a, b)].filter((x) => x !== "").join("; ");
    const thick = delta(a.thickness, b.thickness)
      ? { thicknessBeforeMm: a.thickness, thicknessAfterMm: b.thickness }
      : undefined;
    const change =
      !shift || hasClosingSegment(a) !== hasClosingSegment(b)
        ? "resized"
        : shift.dx || shift.dy
          ? "moved"
          : thick
            ? "rethickened"
            : undefined;
    if (!change) return beside ? { kind, change: height ? "resized" : "changed", detail: beside } : undefined;
    const length = (edges: Segment[]) => edges.reduce((sum, edge) => sum + segmentLength(edge), 0);
    const lengths = change === "resized" ? { lengthBeforeMm: length(before), lengthAfterMm: length(after) } : undefined;
    let detail = wallDetail({ change, ...(shift ? { offset: shift } : {}), ...lengths, ...thick });
    if (lengths && mm(lengths.lengthBeforeMm) === mm(lengths.lengthAfterMm))
      detail += `; ${shapeDetail(before, after)}`;
    return { kind, change, detail: beside ? `${detail}; ${beside}` : detail };
  }
  // The same ring written another way (PS0.22) has other segments in order and is the same room.
  if (!shift && a.kind === "room" && b.kind === "room") {
    const [p, q] = [roomAsRewritten(a), roomAsRewritten(b)];
    if (
      p.poly &&
      q.poly &&
      !p.circle &&
      !q.circle &&
      sameFingerprint(keyOf({ kind, poly: p.poly }), keyOf({ kind, poly: q.poly }))
    )
      return undefined;
  }
  if (!shift) return { kind, change: "resized", detail: shapeDetail(before, after) };
  if (shift.dx || shift.dy) return { kind, change: "moved", detail: `moved ${offsetPhrase(shift)}` };
  return undefined;
}

const opening = (e: ResolvedElement) => e.kind === "door" || e.kind === "window" || e.kind === "opening";
const samePoint = (a: Point, b: Point) => delta(a.x, b.x) === 0 && delta(a.y, b.y) === 0;

/** What depends on traversal when the jambs exchange places, as in symmetry's doorRec and windowRec. */
function reversalDetail(e: RDoor | ROpening | RWindow): string | undefined {
  if (e.kind === "opening") return undefined;
  if (e.kind === "window") return e.hinge === undefined ? undefined : "hinge changed sides";
  if (e.doorKind === "garage") return e.lift?.depth === 0 ? undefined : "overhead projection changed sides";
  if (e.doorKind === "double") return "swing changed sides";
  if (e.slide === "both") return e.doorKind === "pocket" ? undefined : "panels changed sides";
  if (e.doorKind === undefined || e.doorKind === "hinged") return "hinge changed sides";
  return "panel changed sides";
}

/** @internal Only the facts the ordinary change rows can miss. */
export function geometryChange(a: ResolvedElement, b: ResolvedElement): Change | undefined {
  const kind = b.kind;
  const changed = (detail: string): Change => ({ kind, change: "changed", detail });
  if (a.kind !== b.kind) return changed(`kind ${a.kind} → ${b.kind}`);
  if ((a.kind === "wall" || a.kind === "room") && (b.kind === "wall" || b.kind === "room")) return boundaryChange(a, b);
  if (isVertical(a) && isVertical(b)) {
    const [entry] = entryDetail(a, b);
    if (entry) return changed(entry);
  }
  // A stair that ends on winders can turn the other way on the same pieces, boarded where it was.
  if (a.kind === "stair" && b.kind === "stair") {
    const [p, q] = [a.landings?.at(-1)?.exit, b.landings?.at(-1)?.exit];
    if (p && q && p !== q) return changed(`arrival ${p} → ${q}`);
  }
  if (a.kind === "furniture" && b.kind === "furniture") {
    const [mirrored] = mirrorDetail(a, b);
    if (mirrored) return changed(mirrored);
  }
  if (opening(a) && opening(b)) {
    // A host may turn about a stationary centre. Only compare the opening's own jambs,
    // so extending or thickening the wall alone still leaves its openings alone.
    chargeSteps(4);
    const p = jambs(a.at, a.width, a.host, a.kind === "window" && !!a._corner, a.jambs);
    const q = jambs(b.at, b.width, b.host, b.kind === "window" && !!b._corner, b.jambs);
    if (p.length !== q.length) return changed("host changed");
    for (let i = 0; i < p.length; i++) {
      const { dx, dy } = offset(p[i]!, q[i]!);
      if (!dx && !dy) continue;
      // Reversing the host can swap the order of two stationary jambs.
      if (p.length === 2 && samePoint(p[0]!, q[1]!) && samePoint(p[1]!, q[0]!)) {
        const faced = a.kind === "door" && b.kind === "door" && facesFloor(a) && facesFloor(b);
        const detail = faced ? faceDetail(a, b) : (reversalDetail(b) ?? reversalDetail(a));
        return detail ? changed(detail) : undefined;
      }
      return changed(`jamb moved ${offsetPhrase({ dx: mmNumber(dx), dy: mmNumber(dy) })}`);
    }
    // The jambs stand, and the floor is on the other side of the wall.
    const face = a.kind === "door" && b.kind === "door" ? faceDetail(a, b) : undefined;
    if (face) return changed(face);
  }
  return undefined;
}
