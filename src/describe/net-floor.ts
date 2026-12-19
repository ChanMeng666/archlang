/**
 * Net floor rings for the public describe entry. The playground's compile entry
 * uses the small summary directly and never asks for these edges. The storey
 * net-area meter pays for the inputs, the perimeter walk, then the chain walk.
 */
import { describe as summarize, type DescribeOptions, type SceneSummary } from "../describe.js";
import type { NetAreaAdmit, NetAreaBand } from "../analyze/net-area.js";
import { quantityFacts, roomNetPerimeter, type RoomQuantity } from "../analyze/quantities.js";
import { type Edge, loopArea, PointInterner, reverseEdge } from "../geometry/band.js";
import { subArc } from "../geometry/intersect.js";
import { chainLoops, keyMemo } from "../geometry/joinery.js";
import { roomCurveCount } from "../geometry/room-ring.js";
import type { ResolvedPlan, RRoom } from "../ir.js";

/** Produce the semantic summary of source. With quantities and netFloorRings,
 * each measured floor retains its directed line and circular arc boundaries. */
export function describe(source: string, opts: DescribeOptions = {}): SceneSummary {
  return summarize(source, opts, opts.netFloorRings ? withRings : undefined);
}

function withRings(ir: ResolvedPlan, wastePct?: number) {
  return quantityFacts(ir, wastePct, undefined, netFloor);
}

function netFloor(
  room: RRoom,
  bands: readonly NetAreaBand[],
  admit: NetAreaAdmit,
  net: number,
): Pick<RoomQuantity, "net_floor_rings" | "net_floor_rings_omitted"> | undefined {
  if (!admit(1 + roomCurveCount(room) + bands.length)) return undefined;
  for (const band of bands) {
    if (!admit(band.loops.length)) return undefined;
    for (const loop of band.loops) if (!admit(loop.length)) return undefined;
  }
  const points = new PointInterner();
  const edges: Edge[] = [];
  const perimeter = roomNetPerimeter(room, bands, admit, (p, c) => {
    // Retain the exact split endpoints, detached from the memoised wall bands.
    const a = points.get({ ...p.p0 });
    const b = points.get({ ...p.p1 });
    const edge: Edge =
      c.t === "line"
        ? { t: "line", a, b }
        : { t: "arc", arc: { ...subArc(c.arc, p.t0, p.t1), a, b, center: { ...c.arc.center } } };
    // Two faces can cross this edge within the interner's tolerance of each other. The sliver
    // between them has no length, and would chain as a ring of its own. Only a full circle
    // really starts and ends at one point.
    if (a === b && (edge.t === "line" || Math.abs(edge.arc.sweep) < Math.PI)) return;
    edges.push(p.side === 1 ? edge : reverseEdge(edge));
  });
  // At a pinch point the chainer may inspect every remaining outgoing edge.
  // This bound covers that scan, the key sort and the final area read.
  if (perimeter === undefined || !admit(edges.length * (edges.length + 2))) return undefined;
  const chains = chainLoops(edges, keyMemo());
  const rings = chains.map((c) => c.edges);
  const area = rings.reduce((sum, ring) => sum + loopArea(ring), 0);
  if (chains.some((c) => !c.closed) || !(Math.abs(area - net) <= 1e-9 * net + 1e-3))
    return { net_floor_rings_omitted: "inconsistent" };
  return { net_floor_rings: rings };
}
