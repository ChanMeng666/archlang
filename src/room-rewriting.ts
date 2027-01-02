/**
 * A polygon room's fingerprint for impact, relabels and locks (PS0.22).
 * The same boundary can start anywhere, run either way and repeat or subdivide an edge.
 * The step meter reserves one pass over the tessellation and seven over the exact vertices.
 * diffPlans uses its own, coarser simplification for classifying visible changes.
 */

import type { Point } from "./ast.js";
import { fromLowest, sameCoordinate } from "./diff-shape.js";
import { chargeSteps } from "./expr.js";
import { edgeEnd, edgeStart } from "./geometry/band.js";
import { distPointToSegment, polygonSignedArea2 } from "./geometry/polygon.js";
import type { RRoom } from "./ir.js";

type Vertex = Point & { center?: Point; r?: number; clockwise?: boolean };

const repeated = (p: Point, q: Point) => sameCoordinate(Math.hypot(p.x - q.x, p.y - q.y), 0);
const onEdge = (p: Point, a: Point, b: Point) => sameCoordinate(distPointToSegment(p, a, b), 0);

/** Neighbours only nominate possible straight runs. Before dropping anything, prove
 *  that every original point in a run lies on the FINAL segment, including across
 *  the closing edge. Keep a failed run intact. The runs are disjoint, so no
 *  change of endpoint can force repeated scans of a growing prefix. */
function simplified(ring: Vertex[]): Vertex[] {
  const n = ring.length;
  const arcEnd = (i: number) => ring[i]!.center !== undefined || ring[(i + n - 1) % n]!.center !== undefined;
  const distinct: number[] = [];
  for (let i = 0; i < n; i++) {
    const last = distinct.at(-1);
    if (last === undefined || arcEnd(i) || !repeated(ring[i]!, ring[last]!)) distinct.push(i);
  }
  const last = distinct.at(-1);
  if (last !== undefined && !arcEnd(last) && repeated(ring[last]!, ring[0]!)) distinct.pop();

  const corners = distinct.filter((i, k) => {
    if (arcEnd(i)) return true;
    const prev = distinct[(k + distinct.length - 1) % distinct.length]!;
    const next = distinct[(k + 1) % distinct.length]!;
    return !onEdge(ring[i]!, ring[prev]!, ring[next]!);
  });
  if (corners.length < 3 && !corners.some(arcEnd)) return ring;

  const out: Vertex[] = [];
  for (let k = 0; k < corners.length; k++) {
    const a = corners[k]!;
    const b = corners[k + 1] ?? corners[0]! + n;
    let end = a + 1;
    for (let j = a + 1; j < b; j++) {
      if (!onEdge(ring[j % n]!, ring[a]!, ring[b % n]!)) {
        end = b;
        break;
      }
    }
    for (let i = a; i < end; i++) out.push(ring[i % n]!);
  }
  return out;
}

/** `floor_offset 0` is the floor a room stands on without the clause (RM9.1100), so it is as if not written. */
export function roomAsRewritten(written: RRoom) {
  const room = written.floorOffset === 0 ? { ...written, floorOffset: undefined } : written;
  if (!room.poly || room.circle) return room;
  // The exact boundary determines the bounds. Their drift can compound two
  // small endpoint errors, so compare the independent coordinates only.
  const { poly, edges, at: _at, size: _size, ...fields } = room;
  const count = edges?.length ?? poly.length;
  // Winding, then vertices, distinct indices, corners, verification, output
  // (including a failed run), lowest vertex and rotation. Pay before allocation.
  chargeSteps(poly.length + 7 * count);
  const reverse = polygonSignedArea2(poly) < 0;
  const ring: Vertex[] = [];
  for (let i = 0; i < count; i++) {
    const k = reverse ? count - 1 - i : i;
    const edge = edges?.[k];
    const { x, y } = edge ? (reverse ? edgeEnd(edge) : edgeStart(edge)) : poly[k]!;
    // Carry every arc on its own outgoing vertex in the chosen winding.
    // Both ends are mandatory corners even when the chord is tiny.
    if (edge?.t === "arc") {
      const { center, r, sweep } = edge.arc;
      ring.push({ x, y, center, r, clockwise: sweep > 0 !== reverse });
    } else ring.push({ x, y });
  }
  return { ...fields, poly: fromLowest(simplified(ring)) };
}
