/**
 * Change-of-level lines for rooms at different floors. Charges the step meter only when
 * a room wrote `floor_offset`.
 */

import type { Point } from "./ast.js";
import { chargeSteps } from "./expr.js";
import { floorOffsetOf } from "./floor-offset.js";
import { roomRing } from "./geometry/room-ring.js";
import type { RRoom, ResolvedPlan } from "./ir/types.js";
import type { RenderSizes, SceneNode } from "./scene.js";
import { weightWidth } from "./scene.js";
import type { Theme } from "./theme.js";

const TOL = 200;

/** Overlap of two nearly collinear segments, within {@link TOL} mm. */
function overlap(a0: Point, a1: Point, b0: Point, b1: Point): [Point, Point] | undefined {
  const dx = a1.x - a0.x;
  const dy = a1.y - a0.y;
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) return;
  const ux = dx / len;
  const uy = dy / len;
  const bl = Math.hypot(b1.x - b0.x, b1.y - b0.y);
  if (!(bl > 0)) return;
  if (Math.abs(ux * ((b1.y - b0.y) / bl) - uy * ((b1.x - b0.x) / bl)) > 0.02) return;
  if (Math.abs((b0.x - a0.x) * uy - (b0.y - a0.y) * ux) > TOL) return;
  const proj = (p: Point): number => (p.x - a0.x) * ux + (p.y - a0.y) * uy;
  const lo = Math.max(0, Math.min(proj(b0), proj(b1)));
  const hi = Math.min(len, Math.max(proj(b0), proj(b1)));
  if (hi - lo < 1) return;
  return [
    { x: a0.x + ux * lo, y: a0.y + uy * lo },
    { x: a0.x + ux * hi, y: a0.y + uy * hi },
  ];
}

/**
 * Change-of-level lines: one thin line on each shared edge of two rooms at different
 * floors. A passage on that edge is covered by the same line. No number is printed.
 */
export function levelChangeNodes(ir: ResolvedPlan, theme: Theme, sizes: RenderSizes): SceneNode[] {
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room" && !e._unplaced);
  if (!rooms.some((r) => r.floorOffset !== undefined)) return [];
  chargeSteps(rooms.length * rooms.length);
  const nodes: SceneNode[] = [];
  const paint = { fill: "none" as const, stroke: theme.annotation, width: weightWidth("thin", sizes) };
  for (let i = 0; i < rooms.length; i++) {
    const a = rooms[i]!;
    const ar = roomRing(a);
    for (let j = i + 1; j < rooms.length; j++) {
      const b = rooms[j]!;
      if (floorOffsetOf(a) === floorOffsetOf(b)) continue;
      const br = roomRing(b);
      for (let p = 0; p < ar.length; p++) {
        const a0 = ar[p]!;
        const a1 = ar[(p + 1) % ar.length]!;
        for (let q = 0; q < br.length; q++) {
          const hit = overlap(a0, a1, br[q]!, br[(q + 1) % br.length]!);
          if (hit)
            nodes.push({ layer: "openings", prim: { t: "line", a: hit[0], b: hit[1] }, lineWeight: "thin", paint });
        }
      }
    }
  }
  return nodes;
}
