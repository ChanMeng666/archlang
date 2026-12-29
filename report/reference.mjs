// Independent numerical reference. Coordinates in sheet mm. No compiler geometry.
export const N = 65536;
export const polar = (cx, cy, r, t) => [cx + r * Math.cos(t), cy + r * Math.sin(t)];
export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export function path(fn, n = N) {
  return Array.from({ length: n + 1 }, (_, i) => fn(i / n));
}
export function measure(poly) {
  let twice = 0,
    perimeter = 0;
  const [x, y] = poly[0];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    twice += (a[0] - x) * (b[1] - y) - (a[1] - y) * (b[0] - x);
    perimeter += dist(a, b);
  }
  return [Math.abs(twice) / 2e6, perimeter];
}
function side(a, b, p) {
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
}
// Count proper crossings. Witnesses avoid tangencies and interior vertex hits.
export function crossings(curve, tail) {
  let hits = 0;
  const legs = [curve.at(-1), ...tail, curve[0]];
  for (let i = 1; i < legs.length; i++) {
    const a = legs[i - 1],
      b = legs[i];
    for (let j = 1; j < curve.length; j++) {
      const c = curve[j - 1],
        d = curve[j];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) hits++;
    }
  }
  return hits;
}
// Even-odd membership for a point away from the boundary.
export function inside([x, y], poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i],
      [c, d] = poly[j];
    if (b > y !== d > y && x < a + ((y - b) * (c - a)) / (d - b)) hit = !hit;
  }
  return hit;
}
export const point = (p) => [p.x, p.y];
export const round = (x) => Number(x.toFixed(3));
export function swingError(arc, hinge, closed, tip) {
  // Compare corresponding points through an entire quarter turn, including both ends.
  const sign = arc.sweep ? 1 : -1;
  let max = dist(point(arc.center), hinge);
  for (let i = 0; i <= 1024; i++) {
    const a = (i * Math.PI) / 2048,
      c = Math.cos(a),
      s = Math.sin(a);
    const drawn = polar(
      arc.center.x,
      arc.center.y,
      arc.r,
      Math.atan2(arc.start.y - arc.center.y, arc.start.x - arc.center.x) + sign * a,
    );
    const wanted = hinge.map((h, k) => h + c * (tip[k] - h) + s * (closed[k] - h));
    max = Math.max(max, dist(drawn, wanted));
  }
  return Math.max(max, dist(point(arc.end), closed));
}
