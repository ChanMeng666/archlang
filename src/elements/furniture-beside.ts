/**
 * Where along a wall a piece refused by `against wall` would stand beside its room: what the hint of that one
 * refusal (`E_FURN_AGAINST`, `src/elements/furniture.ts`) works out. In a file of its own because the playground
 * loads it with the opening reader (EMBED-SLIM7, `src/opening-measure.ts`), as it does `src/opening-refusals.ts`.
 *
 * Step meter: each scan is charged to the advice allowance (`tryChargeAdvice`) before it runs.
 */
import { determinant, innerProduct, pointAt, translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { tryChargeAdvice } from "../expr.js";
import {
  add,
  length,
  mul,
  normal,
  segmentLength,
  segmentPointAlong,
  segmentsOfWall,
  sub,
  unit,
  type WallSegment,
} from "../geometry.js";
import { clipHalfPlane, pointInPolygon } from "../geometry/polygon.js";
import { alongHost, type Standing, type Stretch } from "../host-spot.js";
import type { RRoom } from "../ir.js";
import { maxOf, minOf } from "../many.js";
import { JUNCTION_EPS, openBoundaryIds, sameSeg } from "../opening-junctions.js";
import type { ResolveCtx } from "../registry.js";

/** Where {@link besideRoom} would stand a piece: `side` only where both faces are in the room. */
interface Beside {
  offset: number;
  side?: "left" | "right";
}

/** Straight pieces a curved wall is read as by {@link wallIn}, each widened by how far the curve leaves it. */
const ARC_PIECES = 32;

/**
 * The stretch of the line `o + t·d` along which the body of `s` stands between `n0` and `n1` off it
 * (`n` its normal), or nothing: the straight body cut to that strip, a curve piece by piece.
 */
function wallIn(s: WallSegment, o: Point, d: Point, n: Point, n0: number, n1: number): Stretch[] {
  const out: Stretch[] = [];
  const pieces = s.arc ? ARC_PIECES : 1;
  const run = segmentLength(s);
  const half = s.thickness / 2 + (s.arc ? s.arc.r * (1 - Math.cos(s.arc.sweep / (2 * pieces))) : 0);
  for (let i = 0; i < pieces; i++) {
    const a = s.arc ? segmentPointAlong(s, (run * i) / pieces) : s.a;
    const b = s.arc ? segmentPointAlong(s, (run * (i + 1)) / pieces) : s.b;
    if (a.x === b.x && a.y === b.y) continue;
    const m = mul(normal(unit(sub(b, a))), half);
    const off = (p: Point): number => (p.x - o.x) * n.x + (p.y - o.y) * n.y;
    const body = clipHalfPlane(
      clipHalfPlane([add(a, m), add(b, m), sub(b, m), sub(a, m)], (p) => off(p) - n0),
      (p) => n1 - off(p),
    );
    if (body.length === 0) continue;
    const ts = body.map((p) => (p.x - o.x) * d.x + (p.y - o.y) * d.y);
    out.push({ lo: minOf(ts), hi: maxOf(ts) });
  }
  return out;
}

/**
 * The middle of the longest stretch of `seg` that `room` lies beside and that takes a piece `along` by
 * `depth`, or `undefined` when there is none (RM9.564). Each face is judged by itself, as the resolver
 * judges a side: `room` holds the piece's centre and its front, and no wall stands in the strip the
 * piece takes along that face, wherever it meets the segment or does not. The `openings` in the segment
 * are left out on both faces. A stretch with the room on one side only comes first; where both faces are
 * in it, the side has to be written too. Other pieces and columns are not looked at. Only for the
 * refusal's hint: each scan is charged to the advice allowance, and `"unread"` says it had no room.
 */
export function besideRoom(
  seg: WallSegment,
  room: RRoom,
  along: number,
  depth: number,
  ctx: ResolveCtx,
  openings: readonly Standing[],
): Beside | undefined | "unread" {
  const { x, y } = room.at;
  const { w, h } = room.size;
  const ring = room.poly ?? [{ x, y }, pointAt(x + w, y), pointAt(x + w, y + h), pointAt(x, y + h)];
  if (!tryChargeAdvice(ctx.walls.length)) return "unread";
  let pieces = 1;
  for (const wall of ctx.walls) pieces += wall.points.length * (wall.arcs ? ARC_PIECES : 1);
  if (!tryChargeAdvice(8 * pieces + openings.length)) return "unread";
  const len = length(sub(seg.b, seg.a));
  const d = unit(sub(seg.b, seg.a));
  const voided = openBoundaryIds(ctx.walls);
  const bodies = ctx.walls
    .filter((wall) => !voided.has(wall.id))
    .flatMap((wall) => segmentsOfWall(wall))
    .filter((s) => !sameSeg(s, seg));
  const cutOut: Stretch[] = [];
  for (const o of openings) {
    const at = alongHost(seg, o.at, seg.thickness / 2);
    const u = o.host && unit(sub(o.host.b, o.host.a));
    // Of an opening in another wall on this line too, which is cut through both; never of one across it.
    if (at !== undefined && u && Math.abs(innerProduct(d, u)) > 0.5)
      cutOut.push({ lo: at - o.width / 2, hi: at + o.width / 2 });
  }
  const face = seg.thickness / 2;
  const line = (side: 1 | -1, out: number): Point => translated(seg.a, normal(d), side * out);
  let best: (Stretch & { side: 1 | -1; both: boolean }) | undefined;
  for (const side of [1, -1] as const) {
    const n = mul(normal(d), side);
    const taken = [
      ...cutOut,
      ...bodies.flatMap((s) => wallIn(s, seg.a, d, n, face + JUNCTION_EPS, face + depth - JUNCTION_EPS)),
    ];
    // The piece's centre, 1 mm short of its front (or it would stand in the wall opposite), and where its
    // centre would be behind the other face.
    const rows = [
      line(side, face + depth / 2),
      line(side, face + depth - 1),
      line(side === 1 ? -1 : 1, face + depth / 2),
    ];
    // Where the outline, a wall or an opening cuts a row: between two neighbours nothing changes.
    const cuts = [0, len, ...taken.flatMap((j) => [j.lo, j.hi])];
    for (const row of rows)
      for (let i = 0; i < ring.length; i++) {
        const p = sub(ring[i]!, row);
        const q = sub(ring[(i + 1) % ring.length]!, row);
        const [pf, qf] = [determinant(d, p), determinant(d, q)];
        const [pt, qt] = [innerProduct(d, p), innerProduct(d, q)];
        if (pf !== qf && Math.min(pf, qf) <= 0 && Math.max(pf, qf) >= 0) cuts.push(pt + ((qt - pt) * pf) / (pf - qf));
      }
    const stops = [...new Set(cuts.filter((t) => t >= 0 && t <= len))].sort((p, q) => p - q);
    if (!tryChargeAdvice(stops.length * (3 * ring.length + taken.length + 1))) return "unread";
    let cur: NonNullable<typeof best> | undefined;
    for (let i = 1; i < stops.length; i++) {
      const [lo, hi] = [stops[i - 1]!, stops[i]!];
      const mid = (lo + hi) / 2;
      const [centre, front, behind] = rows.map((row) => {
        const p = translated(row, d, mid);
        return pointInPolygon(p.x, p.y, ring);
      });
      if (!centre || !front || taken.some((j) => j.lo < mid && mid < j.hi)) {
        cur = undefined;
        continue;
      }
      // A cut where nothing changed (a corner of the outline on the row) does not end the stretch.
      if (cur && cur.both === behind) cur.hi = hi;
      else cur = { lo, hi, side, both: behind === true };
      if (cur.hi - cur.lo < along) continue;
      const wins = !best || (cur.both === best.both ? cur.hi - cur.lo > best.hi - best.lo : best.both);
      if (wins) best = { ...cur };
    }
  }
  if (!best) return undefined;
  const mid = (best.lo + best.hi) / 2;
  const whole = Math.round(mid);
  const offset = whole - along / 2 >= best.lo && whole + along / 2 <= best.hi ? whole : mid;
  return best.both ? { offset, side: best.side === 1 ? "left" : "right" } : { offset };
}
