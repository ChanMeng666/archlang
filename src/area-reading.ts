/** Measure floor areas for lint and intent limits and choose the precision quoted in messages.
 * Pure. Charges the step meter for the ring and its curved edges. */
import type { RoomSummary } from "./describe.js";
import { chargeSteps } from "./expr.js";
import { edgeStart } from "./geometry/band.js";
import type { RoomShape } from "./geometry/room-ring.js";
import { measurementTick } from "./measurement-grid.js";
import { type Dec, decAdd, decOf, decSub, fmt2, roundAway } from "./num-format.js";

export const decMul = (a: Dec, b: Dec): Dec => ({ units: a.units * b.units, scale: a.scale + b.scale });

// Remove placement noise near the measurement grid. Keep finer dimensions
// in decimal because even a small change to a short side can cross a limit.
function offset(mm: number, origin: number, extent: number): Dec {
  const d = mm - origin;
  const q = measurementTick(d);
  const noise = 2 * Number.EPSILON * Math.max(Math.abs(mm), Math.abs(origin), Math.abs(d));
  // A component carries its original span through placement. Two distinct
  // short sides can produce the same pair of translated coordinates.
  const span = d < 0 ? -extent : extent;
  if (span !== d && Math.abs(d - span) <= noise) return decOf(span);
  if (Math.abs(d - q / 1e6) <= noise) return { units: BigInt(q), scale: 6 };
  return decSub(decOf(mm), decOf(origin));
}

// Circular segments already use floating-point sweeps. Read their chord
// polygon in local coordinates at the finest decimal scale with safe integer
// differences across the model, so placement noise cannot tip a half mm².
const chordOffset = (mm: number, origin: number): Dec => ({
  units: BigInt(roundAway((mm - origin) * 1e8)),
  scale: 8,
});

const segment = (a: { r: number; sweep: number }) => (a.r * a.r * (a.sweep - Math.sin(a.sweep))) / 2;

/** Unrounded outline for limits. A summary keeps the original vertices and
 * signed arcs, so JSON, a placed room and a room found from walls need no
 * separate decision rules. Use the chord polygon plus its circular segments. */
export function floorMeasureMm2(room: RoomShape | RoomSummary): Dec {
  const summary = "floor_polygon" in room;
  const circle = summary ? room.floor_circle : room.circle;
  if (circle) return decOf(Math.PI * circle.r * circle.r);
  if (!summary && !room.edges && !room.poly) return decMul(decOf(room.size.w), decOf(room.size.h));
  const ring = summary ? room.floor_polygon : (room.edges ?? room.poly!);
  if (!ring.length) return decOf(0);
  const arcs = summary ? room.floor_arcs : undefined;
  chargeSteps(ring.length + (arcs?.length ?? 0));
  // Take triangles from one vertex. The closing edge contributes zero.
  const first = ring[0]!;
  const origin = "t" in first ? edgeStart(first) : first;
  const size = summary ? room.bbox : room.size;
  const local = (summary ? arcs : room.edges) ? chordOffset : offset;
  let twice = decOf(0);
  let bulge = 0;
  let x = twice;
  let y = twice;
  for (const e of ring) {
    const p = "t" in e ? edgeStart(e) : e;
    const u = local(p.x, origin.x, size.w);
    const v = local(p.y, origin.y, size.h);
    twice = decAdd(twice, decSub(decMul(x, v), decMul(y, u)));
    x = u;
    y = v;
    if ("t" in e && e.t === "arc") bulge += segment(e.arc);
  }
  if (arcs) for (const a of arcs) bulge += segment(a);
  const chords = { units: twice.units * 5n, scale: twice.scale + 1 };
  const area = bulge ? decAdd(chords, decOf(bulge)) : chords;
  return area.units < 0n ? { ...area, units: -area.units } : area;
}

/** Round a non-negative area once, with a half mm² going up. */
export function wholeMm2(area: Dec): number {
  const scale = 10n ** BigInt(area.scale);
  return Number((2n * area.units + scale) / (2n * scale));
}

/** Show the measurement if the displayed hundredths would hide its distance from a
 * limit or contradict the verdict. A total may be a sum of printed rows. */
export function areaNeedsPrecision(printed: number, measured: number, min: number, max = Infinity): boolean {
  return (
    (printed >= min && printed <= max) !== (measured >= min && measured <= max) ||
    printed === Number(fmt2(min)) ||
    printed === Number(fmt2(max))
  );
}
