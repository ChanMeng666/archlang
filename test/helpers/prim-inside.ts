/**
 * Is a point painted by a filled `region` or `path` primitive? By winding number, each arc of a
 * path walked finely along the arc itself, so a point between a chord and its arc is read rightly.
 */
import type { ScenePrim } from "../../src/index.js";

type Pt = { x: number; y: number };

/** The loops of a filled primitive as closed polylines; an arc becomes steps of at most 0.25°. */
export function loopsOfPrim(prim: ScenePrim): Pt[][] {
  if (prim.t === "region") return prim.loops.map((l) => [...l]);
  if (prim.t !== "path") return [];
  return prim.loops.map((lp) => {
    const pts: Pt[] = [lp.start];
    let from: Pt = lp.start;
    for (const e of lp.edges) {
      if (e.t === "arc") {
        // `sweep` is the SVG flag: 1 turns by a growing angle in the drawing's y-down frame. A path's
        // arcs are minor pieces, so the turn is under half a circle.
        const a0 = Math.atan2(from.y - e.center.y, from.x - e.center.x);
        const a1 = Math.atan2(e.to.y - e.center.y, e.to.x - e.center.x);
        const full = 2 * Math.PI;
        const turn = e.sweep === 1 ? (((a1 - a0) % full) + full) % full : -((((a0 - a1) % full) + full) % full);
        const steps = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 720)));
        for (let i = 1; i < steps; i++) {
          const a = a0 + (turn * i) / steps;
          pts.push({ x: e.center.x + e.r * Math.cos(a), y: e.center.y + e.r * Math.sin(a) });
        }
      }
      pts.push(e.to);
      from = e.to;
    }
    return pts;
  });
}

/** The winding number of the primitive's loops about `p`: 0 is unpainted under the nonzero rule. */
export function windingAt(prim: ScenePrim, p: Pt): number {
  let w = 0;
  for (const loop of loopsOfPrim(prim)) {
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i]!;
      const b = loop[(i + 1) % loop.length]!;
      const side = (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y);
      if (a.y <= p.y) {
        if (b.y > p.y && side > 0) w++;
      } else if (b.y <= p.y && side < 0) w--;
    }
  }
  return w;
}

export const paints = (prim: ScenePrim, p: Pt): boolean => windingAt(prim, p) !== 0;
