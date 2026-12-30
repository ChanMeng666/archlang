/**
 * The floor a door or doorway needs, for `lint()`.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { Point } from "../ast.js";
import { type Arc, arcTangentAt } from "./arc.js";
import { rectsOverlap } from "./rect.js";
import type { BBox, OpeningBlock } from "./rect.js";

interface Passage {
  at: Point;
  width: number;
  host?: { a: Point; b: Point; thickness?: number; arc?: Arc } | null;
}

/** The span is along the local tangent. A horizontal chord can have a vertical tangent or neither axis. */
function spanAxis({ host, at }: Passage): "x" | "y" | null {
  if (!host) return null;
  const t = host.arc && arcTangentAt(host.arc, at);
  const horiz = t ? Math.abs(t.y) < 1e-9 : host.a.y === host.b.y;
  const vert = t ? Math.abs(t.x) < 1e-9 : host.a.x === host.b.x;
  return horiz === vert ? null : horiz ? "x" : "y";
}

/**
 * The clear-landing rectangle straddling a door or cased opening on an axis-aligned tangent
 * to its wall — the straight walk-through approach, `depth` mm on each side, measured from the
 * wall's FACE on that side (plan-soundness PS2.54): jamb to jamb along the wall, and across it
 * from `depth` past one face to `depth` past the other, the wall's own body between. A person
 * standing in a doorway stands past the face, so the face is the datum, as it is for
 * `W_LEAF_ACROSS_DOORWAY`'s approach; a host with no `thickness` reads as a line. Null when the
 * opening has no host or the host is angled. Shared by the `W_DOORWAY_BLOCKED` lint rule, the
 * placement check behind every quoted position, `finish`'s furnish stage and the repair
 * corrector, so what repair clears and furnish keeps clear is exactly what lint flags.
 */
export function doorLandingRect(d: Passage, depth: number): BBox | null {
  const axis = spanAxis(d);
  if (!axis) return null;
  const halfW = d.width / 2;
  const reach = depth + (d.host!.thickness ?? 0) / 2;
  return axis === "x"
    ? { x: d.at.x - halfW, y: d.at.y - reach, w: d.width, h: reach * 2 }
    : { x: d.at.x - reach, y: d.at.y - halfW, w: reach * 2, h: d.width };
}

/**
 * A doorway's width (mm): the widest cased opening judged as a door is (plan-soundness PS2.11e,
 * the coordinator's ruling on PR #283), and the clear stretch a wider one must keep: a broad
 * doorway's width.
 */
export const DOORWAY_WIDTH_MM = 1200;

/**
 * Is a cased opening blocked by the footprints `rects` (plan-soundness PS2.11e)? An opening up to
 * a doorway's width ({@link DOORWAY_WIDTH_MM}) is judged as a door is: any piece in its landing
 * blocks it. A wider one, an open-plan join or the full shared edge `open between` derives, is
 * blocked only when the pieces in its landing leave no doorway's width of it clear: the longest
 * stretch of its span (along the wall, jamb to jamb) that none of them covers, each read where it
 * stands across the span. `null` when the opening has no landing (no host, or an angled one).
 * Shared by `W_DOORWAY_BLOCKED`, the placement check and the repair corrector, so what each clears
 * is what the rule reads.
 */
export function openingBlock(o: Passage, depth: number, rects: readonly BBox[]): OpeningBlock | null {
  const landing = doorLandingRect(o, depth);
  if (!landing) return null;
  const inside: number[] = [];
  rects.forEach((r, i) => {
    if (rectsOverlap(landing, r)) inside.push(i);
  });
  const horiz = spanAxis(o) === "x";
  const lo = (horiz ? o.at.x : o.at.y) - o.width / 2;
  const hi = lo + o.width;
  const covers = inside
    .map((i) => {
      const r = rects[i]!;
      const a = horiz ? r.x : r.y;
      const b = a + (horiz ? r.w : r.h);
      return [Math.max(lo, a), Math.min(hi, b)] as [number, number];
    })
    .filter(([a, b]) => b > a)
    .sort((p, q) => p[0] - q[0]);
  let stretch = 0;
  let at = lo;
  for (const [a, b] of covers) {
    stretch = Math.max(stretch, a - at);
    at = Math.max(at, b);
  }
  stretch = Math.max(stretch, hi - at);
  const blocked = inside.length > 0 && (o.width <= DOORWAY_WIDTH_MM || stretch < DOORWAY_WIDTH_MM);
  return { landing, inside, stretch, blocked };
}
