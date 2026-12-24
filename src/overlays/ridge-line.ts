/**
 * What the `headroom` overlay draws of one ridge (cards RM9.305 and RM9.344, owner ruling RM-D362): the line from inner
 * wall face to inner wall face, broken where a text or a stair's drawing stands. `src/overlays/headroom.ts` finds the
 * ridge itself and keeps it whole wherever it only has to keep clear of it.
 *
 * An end moves only at a wall that crosses the ridge, more across it than along it: a wall running with the ridge, its
 * square ends included, never takes a piece away. Doors and windows do not open a way through: the wall is read uncut.
 * - An end in a wall's thickness stops at that wall's face on the ridge's side.
 * - A roof that follows a wall ring is read against that ring alone, and its ends past the ring stop at the ring's inner
 *   face. An end where a wing meets the main roof is no eaves end and stays.
 * - A `polygon` roof names no ring, so an end in the air counts as an eaves end only within {@link MAX_EAVES_MM} of an
 *   exterior wall with another one beyond it. Any further out it may roof a carport, and it stays.
 *
 * Bounded: every wall, face, obstacle and sort is charged through `spend` before it is read. Past it the answer is
 * `undefined`, and the caller draws the ridge whole.
 */

import type { Point } from "../ast.js";
import type { ResolvedPlan, RWall } from "../ir.js";
import { type Arc, arcContainsRay } from "../geometry/arc.js";
import { type BandFaces, PointInterner, wallBand } from "../geometry/band.js";
import { drawnView } from "../ir/sheet.js";
import { STAIR_LAYER } from "../elements/vertical-glyphs.js";
import { symbolExtent, textBox } from "../text-layout.js";
import type { SceneNode } from "../scene.js";

/** The furthest an end of a `polygon` roof's ridge may stand off the wall it is taken to oversail. */
export const MAX_EAVES_MM = 1500;

/** The shortest piece drawn. */
const MIN_PIECE_MM = 0.01;

export interface Ridge {
  a: Point;
  b: Point;
  /** On its roof's own storey: the wall ring it follows, or none for a `polygon` roof. Absent on a storey above. */
  own?: { follows?: string };
  /** The end (`a` or `b`) where a wing's ridge meets the main roof. */
  meets?: "a" | "b";
}

type Span = [number, number];
type Axis = "x" | "y";
type Face = { t: "line"; a: Point; b: Point } | { t: "arc"; arc: Arc };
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
): (ridge: Ridge) => [Point, Point][] | undefined {
  const faces = new Map<RWall, BandFaces>();
  let obstacles: Point[][] | undefined;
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
  return (ridge) => {
    const { a, b, own } = ridge;
    // Planes stand on an axis-aligned rectangle, so a ridge runs along x or y.
    const along: Axis = a.y === b.y ? "x" : "y";
    const across: Axis = along === "x" ? "y" : "x";
    const at = a[across];
    if (at !== b[across]) return undefined;
    const reverse = a[along] > b[along];
    const [lo, hi] = reverse ? [b[along], a[along]] : [a[along], b[along]];

    const follows = own?.follows;
    // A roof coming out may follow a ring that is coming out too, which only the drawn walls hold.
    const walls = follows === undefined ? ir.walls : drawnView(ir).walls.filter((w) => w.id === follows);
    if (!spend(1 + ir.walls.length)) return undefined;
    const solid: { span: Span; eaves: boolean }[] = [];
    for (const wall of walls) {
      const spans = crossings(wall, along, at);
      if (!spans) return undefined;
      const eaves = own !== undefined && (follows !== undefined || wall.category === "exterior");
      for (const span of spans) solid.push({ span, eaves });
    }
    if (!spend(sortCost(solid.length))) return undefined;
    const reach = follows === undefined ? MAX_EAVES_MM : Infinity;
    const free = ridge.meets && (ridge.meets === "a") !== reverse ? "lo" : ridge.meets ? "hi" : undefined;
    let start = free === "lo" ? lo : endAt(lo, hi, solid, reach);
    // The far end is the near one of the line read backwards.
    const back = solid.map(({ span: [u, v], eaves }) => ({ span: [-v, -u] as Span, eaves }));
    let end = free === "hi" ? hi : -endAt(-hi, -lo, back, reach);
    // A ridge that lies in a wall from end to end has no inner face to stop at.
    if (!(end - start >= MIN_PIECE_MM)) [start, end] = [lo, hi];

    if (!obstacles) {
      if (!spend(nodes.length)) return undefined;
      // A stair's pieces stay apart, so a turning stair never masks the floor inside its turn.
      obstacles = nodes.flatMap(({ layerName, prim }) =>
        prim.t === "text"
          ? [textBox(prim, symbolExtent(prim).w).rect]
          : layerName === STAIR_LAYER && prim.t === "polygon"
            ? [prim.pts]
            : [],
      );
    }
    const gaps: Span[] = [];
    for (const ring of obstacles) {
      if (!spend(ring.length)) return undefined;
      const gap = gapOf(ring, along, across, at);
      if (gap && gap[1] > start && gap[0] < end) gaps.push(gap);
    }
    if (!spend(sortCost(gaps.length))) return undefined;
    gaps.sort((p, q) => p[0] - q[0]);
    const pieces: [Point, Point][] = [];
    const point = (t: number): Point => (along === "x" ? { x: t, y: at } : { x: at, y: t });
    let from = start;
    for (const [u, v] of [...gaps, [end, end]]) {
      const between = from > start && u! < end;
      if (u! - from >= (between ? dash : MIN_PIECE_MM))
        pieces.push(reverse ? [point(u!), point(from)] : [point(from), point(u!)]);
      from = Math.max(from, v!);
    }
    return pieces;
  };
}

const sortCost = (n: number): number => n * (2 + Math.ceil(Math.log2(n + 1)));

/**
 * Where a line from `end` on to `far` starts to show: past the walls `end` stands in, or, when it stands in the
 * air, past the first wall it oversails, given another before `far`, and any wall built against that one.
 */
function endAt(end: number, far: number, solid: { span: Span; eaves: boolean }[], reach: number): number {
  let t = end;
  solid.sort((p, q) => p.span[0] - q.span[0]);
  if (!solid.some(({ span: [u, v] }) => u <= t && t <= v)) {
    const ahead = solid.filter((s) => s.eaves && s.span[0] > t && s.span[0] <= far);
    const first = ahead[0]?.span;
    if (first && first[0] - t <= reach && ahead.some(({ span }) => span[0] > first[1])) t = first[1];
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
