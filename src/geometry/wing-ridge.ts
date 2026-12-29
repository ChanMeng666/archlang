/**
 * Where a wing's ridge can run over attic floor outside the rooms (RM9.666).
 * Read a section of the standing exterior walls on the ridge's line, from the main ridge out
 * towards the wing. The two roofs give the line and its end. The walls on THIS floor say how
 * much can show. No evidence, no extension. Openings leave a wall's two faces in place.
 *
 * Keep the room reading separate. A pair of piers, a gable end or a possible court can
 * limit extra ink without saying that the floor a room already covers is outside.
 *
 * Called under the overlay's step meter. Prepay the per-point lists and sorts, then charge
 * a possible court's boundary comparison before reading either ring again.
 */
import { chargeSteps } from "../expr.js";
import { hasClosingSegment } from "../geometry.js";
import type { RWall } from "../ir.js";
import { pointInPolygon } from "./polygon.js";

type Span = [number, number];

export interface WingFloor {
  spans: Span[];
  /** Only a proven exclusion can take anything away from a room. */
  outside?: Span;
}

interface Section {
  start: number;
  end: number;
  wall: RWall;
}

/** Both rings are rectilinear. A point inside plus no boundary contact proves strict nesting. */
function inside(inner: RWall, outer: RWall): boolean {
  const a = inner.points;
  const b = outer.points;
  chargeSteps(3 * b.length + a.length * b.length);
  if (!pointInPolygon(a[0]!.x, a[0]!.y, b)) return false;
  for (let i = 0; i < a.length; i++) {
    const p = a[i]!;
    const q = a[(i + 1) % a.length]!;
    for (let j = 0; j < b.length; j++) {
      const r = b[j]!;
      const s = b[(j + 1) % b.length]!;
      if (
        Math.min(p.x, q.x) <= Math.max(r.x, s.x) &&
        Math.min(r.x, s.x) <= Math.max(p.x, q.x) &&
        Math.min(p.y, q.y) <= Math.max(r.y, s.y) &&
        Math.min(r.y, s.y) <= Math.max(p.y, q.y)
      )
        return false;
    }
  }
  return true;
}

/** Only needed for a floor written as separate paths with exactly two crossings. */
function pairedEnds(walls: readonly RWall[]): boolean {
  chargeSteps(9 * walls.length); // One visit, two endpoint counts and up to two map entries per wall.
  const ends = new Map<string, number>();
  for (const w of walls) {
    if (w.category !== "exterior") continue;
    for (const p of [w.points[0]!, w.points[w.points.length - 1]!]) {
      const key = `${p.x},${p.y}`;
      ends.set(key, (ends.get(key) ?? 0) + 1);
    }
  }
  for (const n of ends.values()) if (n !== 2) return false;
  return true;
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
  const sections: Section[] = [];
  const sides: [[number, ...Span][], [number, ...Span][]] = [[], []];
  const fronts = new Map<number, { hands: number; half: number }>();
  let closedWalls = 0;
  let crossings = 0;
  let before = 0;
  let onLine: Span | undefined;
  let multiple = false;
  let front: { x: number; y: number; t: number; half: number } | undefined;
  let sloping = false;
  let outside: Span | undefined;
  // A loose wall stops the extension on the side away from the main ridge.
  const stop = (u: number, v: number): void => {
    if (u <= main) lo = Math.max(lo, v);
    if (v >= main) hi = Math.min(hi, u);
  };
  chargeSteps(2 * walls.length);
  let count = 0;
  for (const w of walls) if (w.category === "exterior") count += w.points.length;
  // Per point: visits and list entries, plus the crossing, flank, section and final span sorts.
  chargeSteps(count * (12 + 4 * Math.ceil(Math.log2(count + 1))));
  for (const w of walls) {
    if (w.category !== "exterior") continue;
    if (w.arcs) return undefined;
    const closed = hasClosingSegment(w);
    const half = w.thickness / 2;
    const hits: number[] = [];
    const points = w.points;
    if (closed) closedWalls++;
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
        if (Math.abs(x) <= half) {
          stop(span[0] - half, span[1] + half);
          // A ridge directly down an exterior wall does not stand on the room's floor.
          if (closed && x === 0) {
            multiple ||= !!onLine;
            onLine = span;
          }
        } else if (!closed) sides[x < 0 ? 0 : 1].push([x, ...span]);
        continue;
      }
      // A lone sloping front has two known offsets only well away from its ends.
      if (u !== v) {
        if (sloping || points.length !== 2 || Math.abs(v - u) > y - x || x >= -half || y <= half) return undefined;
        sloping = true;
      }
      const t = u - (x * (v - u)) / (y - x);
      const h = half * Math.hypot(1, (v - u) / (y - x));
      if (closed) {
        if (x <= 0 && y > 0) hits.push(t);
      } else if (x <= 0 && y >= 0) {
        stop(t - h, t + h);
        if (y > 0) {
          crossings++;
          if (t < main) before++;
        }
        if (x < 0 && y > 0 && u === v) front = { x, y, t, half };
      } else {
        // Remember both hands and the greatest thickness, independent of declaration order.
        const side = fronts.get(t);
        fronts.set(t, { hands: (side?.hands ?? 0) | (y < 0 ? 1 : 2), half: Math.max(h, side?.half ?? 0) });
      }
    }
    hits.sort((a, b) => a - b);
    for (let k = 1; k < hits.length; k += 2) sections.push({ start: hits[k - 1]!, end: hits[k]!, wall: w });
  }

  // With every end joined in pairs and one crossing on either side, the section
  // itself closes the floor. The two shoulders of a T are not a front across it.
  if (sloping && (closedWalls > 0 || crossings !== 1)) return undefined;
  if (closedWalls === 1 && !multiple) outside = onLine;
  const floor = (): WingFloor => ({ spans: hi > lo ? [[lo, hi]] : [], outside });
  if (lo >= hi) return floor();
  if (!closedWalls && crossings === 2 && before === 1 && pairedEnds(walls)) return floor();
  for (const [t, { hands, half }] of fronts) if (hands === 3) stop(t - half, t + half);

  // Join neighbouring floors on their shared wall line BEFORE moving the two
  // exposed ends in by half a wall. A detached ring is not a hole in this floor.
  sections.sort((a, b) => a.start - b.start || b.end - a.end);
  const courts: Span[] = [];
  let shell: Span | undefined;
  let previous: Section | undefined;
  let start = 0;
  for (const s of sections) {
    if (previous && s.start < previous.end) {
      if (s.end >= previous.end || s.start === previous.start || !inside(s.wall, previous.wall)) return undefined;
      const half = s.wall.thickness / 2;
      courts.push([s.start - half, s.end + half]);
      continue;
    }
    if (s.start !== previous?.end) start = s.start + s.wall.thickness / 2;
    const end = s.end - s.wall.thickness / 2;
    if (start < main && main < end) shell = [start, end];
    previous = s;
  }
  // A real front can also limit a room when it joins both gables, or when
  // both its returns reach the same exterior wall, enclosing a loggia.
  const barrier = crossings === 1 ? front : undefined;
  if (!shell) {
    // Only continuous gables on both sides certify a run. A stub past a gap adds nothing.
    let full = !closedWalls;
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
        if (barrier) full &&= barrier.x <= x && x <= barrier.y && start <= barrier.t && barrier.t <= end;
        lo = Math.max(lo, start);
        hi = Math.min(hi, end);
      }
      if (!found) return undefined;
    }
    if (full && barrier)
      outside = barrier.t < main ? [-Infinity, barrier.t + barrier.half] : [barrier.t - barrier.half, Infinity];
    for (const s of sections) stop(s.start - s.wall.thickness / 2, s.end + s.wall.thickness / 2);
    return floor();
  }
  if (barrier && !outside && closedWalls === 1 && sections.length === 1) {
    const { x, y, t, half } = barrier;
    const { start, end, wall } = sections[0]!;
    const edge = t < main ? start : end;
    const a = Math.min(edge, t);
    const b = Math.max(edge, t);
    // A short loose wall inside the ring is insufficient. Check both returns
    // and the actual segment at their feet, including when written separately.
    if (
      t > start &&
      t < end &&
      sides.every((side, i) => side.some(([d, u, v]) => d === (i === 0 ? x : y) && u === a && v === b))
    ) {
      chargeSteps(wall.points.length);
      const acrossBoth = wall.points.some((p, i, points) => {
        const q = points[(i + 1) % points.length]!;
        return (
          p[along] === edge &&
          q[along] === edge &&
          Math.min(p[across], q[across]) <= at + x &&
          Math.max(p[across], q[across]) >= at + y
        );
      });
      if (acrossBoth) outside = t < main ? [edge, t + half] : [t - half, edge];
    }
  }
  lo = Math.max(lo, shell[0]);
  hi = Math.min(hi, shell[1]);
  const out: Span[] = [];
  for (const [u, v] of courts) {
    if (lo < Math.min(u, hi)) out.push([lo, Math.min(u, hi)]);
    lo = Math.max(lo, v);
  }
  if (lo < hi) out.push([lo, hi]);
  return { spans: out, outside };
}
