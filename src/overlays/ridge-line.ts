/**
 * What the `headroom` overlay draws of one ridge (cards RM9.305 and RM9.344, owner ruling RM-D362): the line from inner
 * wall face to inner wall face, broken where a text or a stair's drawing stands. `src/overlays/headroom.ts` finds the
 * ridge itself and keeps it whole wherever it only has to keep clear of it.
 *
 * An end moves only at a wall that crosses the ridge, more across it than along it: a wall running with the ridge, its
 * square ends included, never takes a piece away. Doors and windows do not open a way through: the wall is read uncut.
 * - An end in a wall's thickness stops at that wall's face on the ridge's side.
 * - A roof that follows a wall ring is read against that ring alone, and its ends past the ring stop at the ring's inner
 *   face. An end where a wing meets a main roof is no eaves end and stays; a link between two houses has two.
 * - A `polygon` roof names no ring, so an end in the air counts as an eaves end only within {@link MAX_EAVES_MM} of an
 *   exterior wall with another one between that wall and the ridge's far end, and only outside every room and every
 *   other standing roof's outline. Further out it may roof a carport, and inside it runs into the house: it stays.
 *
 * Bounded: every wall, face, obstacle and sort is charged through `spend` before it is read. Past it the answer is
 * `undefined`, and the caller draws the ridge whole.
 */

import { followsWalls } from "../roof-support.js";
import type { Point } from "../ast.js";
import type { ResolvedPlan, RRoof, RRoom, RWall } from "../ir.js";
import { type Arc, arcContainsRay } from "../geometry/arc.js";
import { type BandFaces, PointInterner, wallBand } from "../geometry/band.js";
import { pointInPolygon } from "../geometry/polygon.js";
import { roomRing } from "../geometry/room-ring.js";
import type { WingFront } from "../geometry/wing-ridge.js";
import { standingRoof } from "../elements/standing-roof.js";
import { STAIR_LAYER } from "../elements/vertical-glyphs.js";
import { symbolExtent, textBox } from "../text-layout.js";
import type { SceneNode } from "../scene.js";

/** The furthest an end of a `polygon` roof's ridge may stand off the wall it is taken to oversail. */
export const MAX_EAVES_MM = 1500;

/** The shortest piece drawn. */
const MIN_PIECE_MM = 0.01;
/** Beside text, an end shorter than a centimetre reads as a dot. */
const END_MARK_MM = 10;

export interface Ridge {
  a: Point;
  b: Point;
  /** The roof, on its own storey only. */
  own?: RRoof;
  /** Whether each end is where a wing's ridge meets a main roof. */
  meets?: { a: boolean; b: boolean };
}

type Span = [number, number];
type Axis = "x" | "y";
type Face = { t: "line"; a: Point; b: Point } | { t: "arc"; arc: Arc };
/** A stretch of the line inside a wall, and whether the wall may carry the roof's eaves. */
interface Solid {
  span: Span;
  eaves: boolean;
}
type Spend = (n: number) => boolean;

/**
 * Cuts the ridges of one storey: its walls and what is drawn on its page are read once for all of them. A piece between
 * two gaps that is shorter than `dash`, one dash of the line, would read as a stray mark between two texts, and is left out.
 */
export function ridgeCutter(
  ir: ResolvedPlan,
  nodes: readonly SceneNode[],
  dash: number,
  spend: Spend,
): (ridge: Ridge, front?: WingFront) => [Point, Point][] | undefined {
  const faces = new Map<RWall, BandFaces>();
  type Obstacle = { ring: Point[]; text: boolean };
  let obstacles: Obstacle[] | undefined;
  let byId: Map<string, RWall> | undefined;
  let covers: { of?: RRoof; ring: readonly Point[] }[] | undefined;
  /** Whether a room of the storey or a standing roof other than `own` reaches the point, their edges included. */
  const covered = (p: Point, own: RRoof): boolean | undefined => {
    if (!covers) {
      if (!spend(ir.elements.length)) return undefined;
      covers = ir.elements.flatMap((e): { of?: RRoof; ring: readonly Point[] }[] =>
        e.kind === "room" ? [{ ring: roomRing(e as RRoom) }] : standingRoof(e) ? [{ of: e, ring: e.ring }] : [],
      );
    }
    for (const { of, ring } of covers) {
      if (of === own) continue;
      if (!spend(1 + 2 * ring.length)) return undefined;
      if (pointInPolygon(p.x, p.y, ring)) return true;
    }
    return false;
  };
  /** Where the ridge's line runs through the wall, by the two long faces it crosses. */
  const crossings = (wall: RWall, along: Axis, at: number): Span[] | undefined => {
    let f = faces.get(wall);
    if (!f) {
      if (!spend(wall.points.length)) return undefined;
      f = {};
      wallBand(wall, new PointInterner(), f);
      faces.set(wall, f);
    }
    const [plus, minus] = [f.plus ?? [], f.minus ?? []] as (readonly Face[])[];
    if (!spend(1 + 2 * plus!.length)) return undefined;
    const hits = (face: Face | undefined): number[] => (face ? faceHits(face, along, at) : []);
    return plus!.flatMap((face, i) =>
      hits(face).flatMap((p): Span[] => {
        // At a corner the mitre can leave the other face to the segment beside this one.
        const own = hits(minus![i]);
        const other = own.length ? own : [i - 1, i + 1].flatMap((j) => hits(minus!.at(j % minus!.length)));
        if (!other.length) return [];
        const m = other.reduce((u, v) => (Math.abs(v - p) < Math.abs(u - p) ? v : u));
        return [[Math.min(p, m), Math.max(p, m)]];
      }),
    );
  };
  return (ridge, front) => {
    const { a, b, own } = ridge;
    // Planes stand on an axis-aligned rectangle, so a ridge runs along x or y.
    const along: Axis = a.y === b.y ? "x" : "y";
    const across: Axis = along === "x" ? "y" : "x";
    const at = a[across];
    if (at !== b[across]) return undefined;
    const reverse = a[along] > b[along];
    const [lo, hi] = reverse ? [b[along], a[along]] : [a[along], b[along]];
    const trimLo = front && front.outer < front.inner && lo < front.inner;
    const trimHi = front && front.outer > front.inner && hi > front.inner;

    const follows = own && followsWalls(own);
    let walls: readonly RWall[] = ir.walls;
    if (follows) {
      if (!byId) {
        if (!spend(ir.walls.length)) return undefined;
        byId = new Map(ir.walls.map((w) => [w.id, w]));
      }
      if (own._wallRing && !spend(own._wallRing.ids.length)) return undefined;
      walls = (own._wallRing?.ids ?? [own._follows!]).flatMap((id) => byId!.get(id) ?? []);
    }
    if (!spend(1 + walls.length)) return undefined;
    const solid: Solid[] = [];
    for (const wall of walls) {
      const spans = crossings(wall, along, at);
      if (!spans) return undefined;
      const eaves = own !== undefined && (follows || wall.category === "exterior");
      for (const span of spans) solid.push({ span, eaves });
    }
    if (!spend(sortCost(solid.length))) return undefined;
    /** Where the line shows from `end` on, `sign` its direction: the far end is the near one of the line read backwards. */
    const shown = (end: Point, far: Point, sign: 1 | -1): number | undefined => {
      const spans = sign > 0 ? solid : solid.map(({ span: [u, v], eaves }) => ({ span: [-v, -u] as Span, eaves }));
      const [t, stop] = [sign * end[along], sign * far[along]];
      // Start at the known wing face, then walk across any adjoining walls.
      if (front && (sign > 0 ? trimLo : trimHi)) return sign * endAt(sign * front.inner, stop, spans, true);
      const cut = endAt(t, stop, spans, !follows);
      if (cut === t) return end[along];
      const back = (v: number): number => (sign > 0 ? v : 0 - v);
      if (!own || follows) return back(cut);
      const inside = covered(end, own);
      if (inside === undefined) return undefined;
      const noEaves = spans.map(({ span }) => ({ span, eaves: false }));
      return back(inside ? endAt(t, stop, noEaves, true) : cut);
    };
    const { meets } = ridge;
    const atA = meets?.a ? a[along] : shown(a, b, reverse ? -1 : 1);
    const atB = meets?.b ? b[along] : shown(b, a, reverse ? 1 : -1);
    if (atA === undefined || atB === undefined) return undefined;
    let [start, end] = reverse ? [atB, atA] : [atA, atB];
    // A ridge that lies in a wall from end to end has no inner face to stop at.
    if (!(end - start >= MIN_PIECE_MM)) {
      // A shortened room can end inside the adjoining wall. Restoring
      // that run would replace the visible wing with a line in the wall.
      if (trimLo || trimHi) return [];
      [start, end] = [lo, hi];
    }

    if (!obstacles) {
      if (!spend(nodes.length)) return undefined;
      // A stair's pieces stay apart, so a turning stair never masks the floor inside its turn.
      obstacles = nodes.flatMap<Obstacle>(({ layerName, prim }) =>
        prim.t === "text"
          ? [{ ring: textBox(prim, symbolExtent(prim).w).rect, text: true }]
          : layerName === STAIR_LAYER && prim.t === "polygon"
            ? [{ ring: prim.pts, text: false }]
            : [],
      );
    }
    const gaps: Span[] = [];
    let firstText = Infinity;
    let lastText = -Infinity;
    for (const { ring, text } of obstacles) {
      if (!spend(ring.length)) return undefined;
      const gap = gapOf(ring, along, across, at);
      if (!gap || gap[1] <= start || gap[0] >= end) continue;
      gaps.push(gap);
      if (text) {
        firstText = Math.min(firstText, gap[0]);
        lastText = Math.max(lastText, gap[1]);
      }
    }
    if (!spend(sortCost(gaps.length))) return undefined;
    gaps.sort((p, q) => p[0] - q[0]);
    const pieces: [Point, Point][] = [];
    const point = (t: number): Point => (along === "x" ? { x: t, y: at } : { x: at, y: t });
    const segment = (lo: number, hi: number): [Point, Point] =>
      reverse ? [point(hi), point(lo)] : [point(lo), point(hi)];
    let longest: Span | undefined;
    let from = start;
    for (const [u, v] of [...gaps, [end, end] as Span]) {
      const length = u - from;
      const between = from > start && u < end;
      const byText = u === firstText || from === lastText;
      if (length >= (between ? dash : byText ? END_MARK_MM : MIN_PIECE_MM)) pieces.push(segment(from, u));
      else if (!between && byText && length >= MIN_PIECE_MM) {
        // A clipped tip is not a short ridge, even in a room-only fallback.
        const tip = (trimLo && from === start) || (trimHi && u === end);
        if (!tip && (!longest || length > longest[1] - longest[0])) longest = [from, u];
      }
      from = Math.max(from, v);
    }
    // Keep a visible end of a short ridge, never a sub-dash between gaps.
    if (!pieces.length && longest) pieces.push(segment(...longest));
    return pieces;
  };
}

const sortCost = (n: number): number => n * (2 + Math.ceil(Math.log2(n + 1)));

/**
 * Where a line from `end` on to `far` starts to show: past the walls `end` stands in, or, when it stands in the
 * air, past the first wall it oversails and any wall built against that one. With `unnamed`, the roof names no ring:
 * that wall must stand within {@link MAX_EAVES_MM} and another before `far`.
 */
function endAt(end: number, far: number, solid: Solid[], unnamed: boolean): number {
  let t = end;
  solid.sort((p, q) => p.span[0] - q.span[0]);
  if (!solid.some(({ span: [u, v] }) => u <= t && t <= v)) {
    const ahead = solid.filter((s) => s.eaves && s.span[0] > t && s.span[0] <= far);
    const first = ahead[0]?.span;
    if (first && (!unnamed || (first[0] - t <= MAX_EAVES_MM && ahead.some(({ span }) => span[0] > first[1]))))
      t = first[1];
  }
  for (const { span } of solid) if (span[0] <= t && t < span[1]) t = span[1];
  return t;
}

/** Where the line crosses a long face that runs more across it than along it. A face's start counts, its end does not. */
function faceHits(face: Face, along: Axis, at: number): number[] {
  const across: Axis = along === "x" ? "y" : "x";
  if (face.t === "line") {
    const { a, b } = face;
    if (a[across] > at === b[across] > at) return [];
    const [run, rise] = [b[along] - a[along], b[across] - a[across]];
    return Math.abs(run) <= Math.abs(rise) ? [a[along] + ((at - a[across]) * run) / rise] : [];
  }
  const { center, r } = face.arc;
  const off = at - center[across];
  const half = Math.sqrt(Math.max(0, r * r - off * off));
  if (!(half > 0) || half < Math.abs(off)) return [];
  return [center[along] - half, center[along] + half].filter((t) =>
    arcContainsRay(face.arc, along === "x" ? { x: t, y: at } : { x: at, y: t }),
  );
}

/** The stretch of the line inside a convex ring; none where it only runs along a side. */
function gapOf(ring: readonly Point[], along: Axis, across: Axis, at: number): Span | undefined {
  let [lo, hi, below, above] = [Infinity, -Infinity, false, false];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    if (p[across] < at) below = true;
    if (p[across] > at) above = true;
    if (p[across] > at === q[across] > at) return;
    const t = p[along] + ((at - p[across]) * (q[along] - p[along])) / (q[across] - p[across]);
    lo = Math.min(lo, t);
    hi = Math.max(hi, t);
  });
  return below && above ? [lo, hi] : undefined;
}
