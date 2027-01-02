/**
 * The free floor behind the stools of a seated island: `seating … clear behind <mm>`, which `describe()` reports and
 * `W_FURN_CLEAR_FRONT` judges. From each stool's outer face a strip as wide as the stool runs straight out from the
 * seated side, and the nearest thing inside any of them sets the figure.
 *
 * The other declared zones follow the plan's axes (`measureClear`, `./furniture-relation.js`). These follow the side,
 * so everything near the row is first written in the side's own frame, x along it and y outward.
 */

import type { Point } from "./ast.js";
import { footprintOutline } from "./drawn-runs.js";
import { type Arc, arcContainsRay, arcTangentAt } from "./geometry/arc.js";
import type { BBox } from "./geometry/rect.js";
import { pointInPolygon, polygonBounds, RING_READS_PER_STEP, rectRing } from "./geometry/polygon.js";
import type { DoorSwing } from "./geometry.js";
import { seatingOf } from "./elements/seating.js";
import {
  type DeclaredObstacle,
  type DeclaredWorld,
  SWING_STEPS,
  swingStandoff,
  wallBody,
} from "./furniture-relation.js";
import type { RFurniture } from "./ir.js";
import type { StoreyAllowance } from "./lint/storey-allowance.js";
import { STOOL_MM } from "./stool-limits.js";

/** How far inside a strip's edges a thing must reach to stand in it, in mm: what only touches the strip, along a
 *  side turned any way, leaves it clear. */
const TOUCH_MM = 1e-3;

/** The reads one side of an outline costs beside one strip: four clipping edges, and a crossing test. */
const SIDE_READS = 6;

/** The steps `reads` plain comparisons cost. */
const stepsOf = (reads: number): number => Math.ceil(reads / RING_READS_PER_STEP);

/** What a curved wall costs beside one strip, in steps: two circles against three lines, and the two ends. */
const CURVE_STEPS = 8;

/** Names a thing by what it is and its id, so that of two as near the same one is named however the plan is turned,
 *  mirrored or its outlines are written. */
const rankOf = (o: DeclaredObstacle): string => {
  switch (o.kind) {
    case "furniture":
      return `0 ${o.piece.category} ${o.piece.id}`;
    case "wall":
      return `1 ${o.seg.wallId} ${o.seg.index}`;
    case "swing":
      return `2 ${o.door.id}`;
    case "column":
      return `3 ${o.column.id}`;
  }
};

type Near = { o: DeclaredObstacle } & ({ ring: Point[] } | { swing: DoorSwing } | { arc: Arc; half: number });

/** How far past the strip's face the floor of an outline, in the strip's frame, comes inside `box`, or `null`. The least
 *  point of the two's shared floor is on the outline or, where the face itself is covered, on the face. */
function outlineStandoff(ring: readonly Point[], box: BBox): number | null {
  let least = pointInPolygon(box.x + box.w / 2, box.y, ring) ? 0 : Infinity;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    // The part of the side inside the box, as a stretch of its length.
    let [from, to] = [0, 1];
    for (const [at, by, lo, hi] of [
      [a.x, b.x - a.x, box.x, box.x + box.w],
      [a.y, b.y - a.y, box.y, box.y + box.h],
    ] as const) {
      if (by === 0) {
        if (at < lo || at > hi) return;
        continue;
      }
      const [p, q] = [(lo - at) / by, (hi - at) / by];
      from = Math.max(from, Math.min(p, q));
      to = Math.min(to, Math.max(p, q));
    }
    if (from <= to) least = Math.min(least, a.y + (b.y - a.y) * (b.y < a.y ? to : from) - box.y);
  });
  return least === Infinity ? null : Math.max(0, least);
}

/** How far past the strip's face the body of a curved wall comes inside `box`, or `null`: the circles of its two faces
 *  are met exactly, never by chords. `own` and `at` go to the frame `box` is in and back. Its square ends are outlines. */
function curveStandoff(
  arc: Arc,
  half: number,
  box: BBox,
  own: (p: Point) => Point,
  at: (x: number, y: number) => Point,
): number | null {
  const c = own(arc.center);
  const right = box.x + box.w;
  const points: Point[] = [
    { x: box.x, y: box.y },
    { x: right, y: box.y },
  ];
  for (const r of [arc.r - half, arc.r + half]) {
    if (r <= 0) continue;
    points.push({ x: c.x, y: c.y - r }, { x: c.x, y: c.y + r });
    for (const x of [box.x, right]) {
      const k = Math.sqrt(r * r - (x - c.x) ** 2);
      points.push({ x, y: c.y - k }, { x, y: c.y + k });
    }
    const k = Math.sqrt(r * r - (box.y - c.y) ** 2);
    points.push({ x: c.x - k, y: box.y }, { x: c.x + k, y: box.y });
  }
  let least = Infinity;
  for (const p of points) {
    // A root of a negative number is no point, and fails here.
    if (!(p.x >= box.x && p.x <= right && p.y >= box.y && p.y <= box.y + box.h)) continue;
    if (Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - arc.r) > half + 1e-6) continue;
    if (arcContainsRay(arc, at(p.x, p.y))) least = Math.min(least, p.y - box.y);
  }
  return least === Infinity ? null : least;
}

/** The square ends of a curved wall's body: its thickness, and half of it on past each end of the curve. */
function curveEnds(arc: Arc, half: number): Point[][] {
  return [arc.a, arc.b].map((p, i) => {
    const t = arcTangentAt(arc, p);
    const on = i === 0 ? -half : half;
    const corner = (side: number, past: number): Point => ({
      x: p.x - t.y * side + t.x * past,
      y: p.y + t.x * side + t.y * past,
    });
    return [corner(half, 0), corner(-half, 0), corner(-half, on), corner(half, on)];
  });
}

/** The free depth behind the stools of `f`, at most what its clause asks for, and the nearest thing that set it;
 *  `null` when `pairs` is short, and `undefined` with no `clear behind`. The island's own stools never count. */
export function measureBehind(
  f: RFurniture,
  world: DeclaredWorld,
  pairs: Pick<StoreyAllowance, "take">,
): { measured: number; by: DeclaredObstacle | null } | null | undefined {
  const depth = f._seating?.behind;
  if (depth === undefined) return undefined;
  const { from, along, out, length, centres } = seatingOf(f)!;
  const at = (x: number, y: number): Point => ({
    x: from.x + along.x * x + out.x * y,
    y: from.y + along.y * x + out.y * y,
  });
  const own = (p: Point): Point => {
    const [x, y] = [p.x - from.x, p.y - from.y];
    return { x: x * along.x + y * along.y, y: x * out.x + y * out.y };
  };
  const far = STOOL_MM + depth;
  const row = polygonBounds([at(0, STOOL_MM), at(length, STOOL_MM), at(length, far), at(0, far)]);
  // `rectsOverlap` lets a millimetre go by, which here is a millimetre of the floor asked for.
  const beside = (b: BBox): boolean =>
    b.x < row.x + row.w && b.x + b.w > row.x && b.y < row.y + row.h && b.y + b.h > row.y;
  const things = world.furniture.length + world.segments.length + world.swings.length + world.columns.length;
  if (!pairs.take(stepsOf(things))) return null;
  const near: Near[] = [];
  /** Keep what `ring` may stand in, paid by its corners before it is copied. */
  const keep = (o: DeclaredObstacle, ring: readonly Point[]): boolean => {
    if (!beside(polygonBounds(ring))) return true;
    if (!pairs.take(ring.length)) return false;
    near.push({ o, ring: ring.map(own) });
    return true;
  };
  for (const piece of world.furniture) {
    if (piece === f || piece._seat?.of === f) continue;
    const box = { x: piece.at.x, y: piece.at.y, w: piece.size.w, h: piece.size.h };
    if (beside(box) && !keep({ kind: "furniture", piece }, footprintOutline(piece) ?? rectRing(box))) return null;
  }
  for (const seg of world.segments) {
    const o: DeclaredObstacle = { kind: "wall", seg };
    const { arc } = seg;
    if (!arc) {
      const body = wallBody(seg);
      if (body && !keep(o, body)) return null;
      continue;
    }
    const half = seg.thickness / 2;
    const reach = arc.r + 2 * half;
    if (!beside({ x: arc.center.x - reach, y: arc.center.y - reach, w: 2 * reach, h: 2 * reach })) continue;
    if (!pairs.take(1) || !curveEnds(arc, half).every((ring) => keep(o, ring))) return null;
    near.push({ o, arc, half });
  }
  for (const column of world.columns) {
    const { at: p, size } = column;
    if (!keep({ kind: "column", column }, rectRing({ x: p.x, y: p.y, w: size.w, h: size.h }))) return null;
  }
  for (const { door, swing } of world.swings) {
    const { hinge, radius } = swing;
    if (!beside({ x: hinge.x - radius, y: hinge.y - radius, w: 2 * radius, h: 2 * radius })) continue;
    if (!pairs.take(1)) return null;
    const turned = { ...swing, hinge: own(hinge), farJamb: own(swing.farJamb), leafEnd: own(swing.leafEnd) };
    near.push({ o: { kind: "swing", door }, swing: turned });
  }
  let measured = depth;
  let by: DeclaredObstacle | null = null;
  const half = STOOL_MM / 2 - TOUCH_MM;
  for (const centre of near.length > 0 ? centres : []) {
    const { x } = own(centre);
    const strip = { face: STOOL_MM + TOUCH_MM, u: { x: 0, y: 1 } as const, lo: x - half, hi: x + half };
    const box = { x: strip.lo, y: strip.face, w: 2 * half, h: depth - 2 * TOUCH_MM };
    for (const n of near) {
      let found: number | null;
      if ("ring" in n) {
        if (!pairs.take(stepsOf(SIDE_READS * n.ring.length))) return null;
        found = outlineStandoff(n.ring, box);
      } else if ("swing" in n) {
        if (!pairs.take(SWING_STEPS)) return null;
        found = swingStandoff({ ...strip, depth: box.h }, n.swing);
      } else {
        if (!pairs.take(CURVE_STEPS)) return null;
        found = curveStandoff(n.arc, n.half, box, own, at);
      }
      if (found === null) continue;
      // What reaches the face itself leaves nothing.
      const free = found > TOUCH_MM ? found + TOUCH_MM : 0;
      if (free >= depth || free > measured + TOUCH_MM) continue;
      // Turned, the same depth reads a hair off: as near is as near.
      if (by === null || free < measured - TOUCH_MM || rankOf(n.o) < rankOf(by)) by = n.o;
      measured = Math.min(measured, free);
    }
  }
  return { measured, by };
}
