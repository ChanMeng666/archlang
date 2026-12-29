/**
 * Where a wing's ridge can run over attic floor outside the rooms (RM9.666).
 * Read a section of the standing exterior walls on the ridge's line, from the main ridge out
 * towards the wing. The two roofs give the line and its end. The walls on THIS floor say how
 * much can show. No evidence, no extension. Openings leave a wall's two faces in place.
 *
 * A closed wall gives pairs of crossings. Start inside one such pair and leave out the other
 * rings (courts), including their wall thickness. Failing that, two open gables must flank the
 * line all the way back to the main ridge. In either case stop at the first loose front, even
 * across a gap. A return into a ring can be a loggia. Its open walls never cancel in pairs.
 *
 * Called under the overlay's step meter. One scan and sorts of at most two entries per segment,
 * including the stretches passed back for the caller's interval union.
 */
import { chargeSteps } from "../expr.js";
import { hasClosingSegment } from "../geometry.js";
import type { RWall } from "../ir.js";

type Span = [number, number];

/** With no proof keep the room reading. With a wall across it even a room outline
 * cannot carry the ridge past that wall. Bare gable ends only limit extra ink. */
export interface WingFloor {
  spans: Span[];
  bounded: boolean;
}

export function wingFloor(
  walls: readonly RWall[],
  along: "x" | "y",
  at: number,
  main: number,
  lo: number,
  hi: number,
): WingFloor | undefined {
  const across = along === "x" ? "y" : "x";
  const courts: Span[] = [];
  let shell: Span | undefined;
  const sides: [[number, ...Span][], [number, ...Span][]] = [[], []];
  const fronts = new Map<number, { left: boolean; half: number }>();
  let bounded = false;
  // A loose wall stands between the house and everything on its far side.
  const stop = (u: number, v: number): void => {
    if (u <= main && v > lo) {
      lo = v;
      bounded = true;
    }
    if (v >= main && u < hi) {
      hi = u;
      bounded = true;
    }
  };
  chargeSteps(2 * walls.length);
  let count = 0;
  for (const w of walls) if (w.category === "exterior") count += w.points.length;
  // Per point: visits and list entries, plus the crossing, flank, court and final span sorts.
  chargeSteps(count * (12 + 4 * Math.ceil(Math.log2(count + 1))));
  for (const w of walls) {
    if (w.category !== "exterior") continue;
    if (w.arcs) return undefined;
    const closed = hasClosingSegment(w);
    const half = w.thickness / 2;
    const hits: Span[] = [];
    const points = w.points;
    for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
      const p = points[i]!;
      const q = points[(i + 1) % points.length]!;
      const [a, b] = p[across] < q[across] ? [p, q] : [q, p];
      const x = a[across] - at;
      const y = b[across] - at;
      const u = a[along];
      const v = b[along];
      if (x === y) {
        const span: Span = [Math.min(u, v), Math.max(u, v)];
        if (Math.abs(x) <= half) stop(span[0] - half, span[1] + half);
        else if (!closed) sides[x < 0 ? 0 : 1].push([x, ...span]);
        continue;
      }
      // A lone sloping front has two known offsets only well away from its ends.
      // A glancing face, a mitre or an arc needs more evidence than this section gives.
      if (u !== v && (points.length !== 2 || Math.abs(v - u) > y - x || x >= -half || y <= half)) return undefined;
      const t = u - (x * (v - u)) / (y - x);
      const h = half * Math.hypot(1, (v - u) / (y - x));
      if (closed) {
        // Half-open so an extra vertex in a straight run counts only once.
        if (x <= 0 && y > 0) hits.push([t - h, t + h]);
      } else if (x <= 0 && y >= 0) stop(t - h, t + h);
      else {
        // A front may have a gap across the ridge. A lone pier to one side proves nothing.
        const side = fronts.get(t);
        const width = Math.max(h, side?.half ?? 0);
        if (side && side.left !== y < 0) stop(t - width, t + width);
        fronts.set(t, { left: y < 0, half: width });
      }
    }
    hits.sort((a, b) => a[0] - b[0]);
    for (let k = 1; k < hits.length; k += 2) {
      const a = hits[k - 1]!;
      const b = hits[k]!;
      if (a[0] <= main && main <= b[1]) {
        if (shell || a[1] >= main || b[0] <= main) return undefined;
        shell = [a[1], b[0]];
      } else courts.push([a[0], b[1]]);
    }
  }
  if (lo >= hi) return { spans: [], bounded: true };
  if (!shell) {
    // Only continuous gables on both sides certify a run. A stub past a gap adds nothing.
    for (const side of sides) {
      side.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      let found = false;
      for (let i = 0; i < side.length; i++) {
        const [x, start, last] = side[i]!;
        let end = last;
        while (side[i + 1]?.[0] === x && side[i + 1]![1] <= end) end = Math.max(end, side[++i]![2]);
        if (start > main || end < main) continue;
        if (found) return undefined;
        found = true;
        lo = Math.max(lo, start);
        hi = Math.min(hi, end);
      }
      if (!found) return undefined;
    }
    for (const [u, v] of courts) stop(u, v);
    return { spans: hi > lo ? [[lo, hi]] : [], bounded };
  }
  lo = Math.max(lo, shell[0]);
  hi = Math.min(hi, shell[1]);
  const out: Span[] = [];
  courts.sort((a, b) => a[0] - b[0]);
  for (const [u, v] of courts) {
    if (lo < Math.min(u, hi)) out.push([lo, Math.min(u, hi)]);
    lo = Math.max(lo, v);
  }
  if (lo < hi) out.push([lo, hi]);
  return { spans: out, bounded: true };
}
