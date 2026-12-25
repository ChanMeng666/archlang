/**
 * Plane geometry for the open-data converter (`dataset/convert/`). Pure functions over
 * millimetre points in ArchLang's page frame (+x right, +y DOWN). Nothing here touches the
 * core: the converter is repo tooling and the core gains no dependency from it.
 *
 * A ring is an open list of vertices (the closing edge is implicit). {@link orient} makes every
 * ring run clockwise AS SEEN ON THE PAGE, so the outward normal of an edge with direction
 * `(dx, dy)` is `(dy, -dx)`.
 */

export interface Pt {
  x: number;
  y: number;
}
export type Ring = Pt[];
export interface Seg {
  a: Pt;
  b: Pt;
}

export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Pt, b: Pt): number => a.x * b.x + a.y * b.y;
export const cross = (a: Pt, b: Pt): number => a.x * b.y - a.y * b.x;
export const len = (a: Pt): number => Math.hypot(a.x, a.y);
export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export function unit(a: Pt): Pt {
  const l = len(a);
  return l === 0 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
}
/** Outward normal of a clockwise-on-page ring's edge direction. */
export const outward = (d: Pt): Pt => ({ x: d.y, y: -d.x });

/** Twice the signed area: positive for a ring that runs clockwise on the page (+y down). */
export function area2(ring: Ring): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    s += p.x * q.y - q.x * p.y;
  }
  return s;
}
export const ringArea = (ring: Ring): number => Math.abs(area2(ring)) / 2;

/** The ring running clockwise on the page (a copy when it has to be reversed). */
export function orient(ring: Ring): Ring {
  return area2(ring) < 0 ? [...ring].reverse() : ring;
}

/**
 * Drop repeated points (closer than `eps`) and points collinear with their neighbours (nearer
 * than `eps` to the line through them, and lying between them). Returns fewer than three points
 * for a ring that has no area.
 */
export function cleanRing(ring: Ring, eps = 0.5): Ring {
  let pts: Ring = [];
  for (const p of ring) {
    if (pts.length === 0 || dist(pts[pts.length - 1]!, p) > eps) pts.push(p);
  }
  while (pts.length > 1 && dist(pts[0]!, pts[pts.length - 1]!) <= eps) pts.pop();
  for (let changed = true; changed && pts.length >= 3; ) {
    changed = false;
    const out: Ring = [];
    for (let i = 0; i < pts.length; i++) {
      const prev = out.length > 0 ? out[out.length - 1]! : pts[(i - 1 + pts.length) % pts.length]!;
      const cur = pts[i]!;
      const next = pts[(i + 1) % pts.length]!;
      const d = sub(next, prev);
      const l = len(d);
      // A spike (next back at prev) and a point on the straight line between its neighbours both go.
      const off = l <= eps ? 0 : Math.abs(cross(d, sub(cur, prev))) / l;
      const along = l <= eps ? 0 : dot(d, sub(cur, prev)) / l;
      if (l <= eps || (off <= eps && along >= -eps && along <= l + eps)) {
        changed = true;
        continue;
      }
      out.push(cur);
    }
    pts = out;
  }
  return pts;
}

/** Proper or touching intersection of two closed segments that share no endpoint index. */
function segsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(sub(b, a), sub(c, a));
  const d2 = cross(sub(b, a), sub(d, a));
  const d3 = cross(sub(d, c), sub(a, c));
  const d4 = cross(sub(d, c), sub(b, c));
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const on = (p: Pt, q: Pt, r: Pt, dd: number): boolean =>
    dd === 0 &&
    Math.min(p.x, q.x) <= r.x &&
    r.x <= Math.max(p.x, q.x) &&
    Math.min(p.y, q.y) <= r.y &&
    r.y <= Math.max(p.y, q.y);
  return on(a, b, c, d1) || on(a, b, d, d2) || on(c, d, a, d3) || on(c, d, b, d4);
}

/** A simple ring: no two non-adjacent edges meet. O(n²) in the vertex count. */
export function isSimple(ring: Ring): boolean {
  const n = ring.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segsCross(ring[i]!, ring[(i + 1) % n]!, ring[j]!, ring[(j + 1) % n]!)) return false;
    }
  }
  return true;
}

/** Even-odd point-in-ring; a point exactly on the boundary may read either way. */
export function pointInRing(p: Pt, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function distPointSeg(p: Pt, a: Pt, b: Pt): number {
  const d = sub(b, a);
  const l2 = dot(d, d);
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), d) / l2));
  return dist(p, add(a, mul(d, t)));
}

/** Smallest distance between the boundaries of two rings (0 when they cross). O(n·m). */
export function ringDistance(r1: Ring, r2: Ring): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < r1.length; i++) {
    const a = r1[i]!;
    const b = r1[(i + 1) % r1.length]!;
    for (let j = 0; j < r2.length; j++) {
      const c = r2[j]!;
      const d = r2[(j + 1) % r2.length]!;
      if (segsCross(a, b, c, d)) return 0;
      best = Math.min(best, distPointSeg(a, c, d), distPointSeg(b, c, d), distPointSeg(c, a, b), distPointSeg(d, a, b));
    }
  }
  return best;
}

/** Parameter `s` where the line `o + s·n` (|n| = 1) meets segment a–b, or null. */
export function lineHitsSeg(o: Pt, n: Pt, a: Pt, b: Pt): number | null {
  const e = sub(b, a);
  const den = cross(n, e);
  if (Math.abs(den) < 1e-12) return null;
  const ao = sub(a, o);
  const s = cross(ao, e) / den;
  const u = cross(ao, n) / den;
  return u >= 0 && u <= 1 ? s : null;
}

/**
 * The stretches of the line `o + s·n` that lie inside a ring, as sorted `[from, to]` pairs
 * (even-odd over the crossings; a vertex hit twice cancels itself).
 */
export function lineInsideRing(o: Pt, n: Pt, ring: Ring): [number, number][] {
  const hits: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    // Half-open in the across-line coordinate, so a crossing at a shared vertex counts once.
    const sa = cross(n, sub(a, o));
    const sb = cross(n, sub(b, o));
    if (sa > 0 === sb > 0) continue;
    const s = lineHitsSegUnbounded(o, n, a, b);
    if (s !== null) hits.push(s);
  }
  hits.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) out.push([hits[i]!, hits[i + 1]!]);
  return out;
}

function lineHitsSegUnbounded(o: Pt, n: Pt, a: Pt, b: Pt): number | null {
  const e = sub(b, a);
  const den = cross(n, e);
  if (Math.abs(den) < 1e-12) return null;
  return cross(sub(a, o), e) / den;
}

/** Union of intervals, joining any two closer than `gap`. */
export function mergeIntervals(iv: [number, number][], gap: number): [number, number][] {
  const sorted = [...iv].sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + gap) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Intersection of two infinite lines given as point + direction, or null when parallel. */
export function lineLine(p: Pt, d: Pt, q: Pt, e: Pt): Pt | null {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-9 * len(d) * len(e)) return null;
  const t = cross(sub(q, p), e) / den;
  return add(p, mul(d, t));
}

/** Centre of the circle through three points, or null when they are collinear. */
export function circumcentre(a: Pt, b: Pt, c: Pt): Pt | null {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  return {
    x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d,
    y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d,
  };
}

export function median(values: number[]): number {
  const s = [...values].sort((p, q) => p - q);
  return s[Math.floor(s.length / 2)] ?? 0;
}
