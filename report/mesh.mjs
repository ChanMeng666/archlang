// Independent measurements on Mesh3D arrays. No triangulator, geometry or check helpers.
import assert from "node:assert/strict";

export function vertices(shell) {
  const a = shell.positions;
  assert.equal(a.length % 3, 0);
  assert(a.every(Number.isSafeInteger));
  return Array.from({ length: a.length / 3 }, (_, i) => a.slice(i * 3, i * 3 + 3));
}
export function span(values) {
  return values.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
}
export function bounds(node) {
  const ps = node.shells.flatMap(vertices);
  return [0, 1, 2].map((i) => span(ps.map((p) => p[i] / 1000)));
}
const diff = (a, b) => a.map((v, i) => v - b[i]);
const cross = ([x, y, z], [u, v, w]) => [y * w - z * v, z * u - x * w, x * v - y * u];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Exact doubled area vectors and 6 * signed volume in integer micrometres.
// Connect by geometric edges, including vertices repeated for separate face normals.
export function inspect(shell) {
  const pts = vertices(shell).map((p) => p.map(BigInt));
  const names = pts.map((p) => p.join(","));
  const edges = new Map(),
    parents = [],
    terms = [];
  let flat = 0;
  function root(i) {
    while (parents[i] !== i) i = parents[i] = parents[parents[i]];
    return i;
  }
  const ix = shell.indices;
  assert(ix.length && ix.length % 3 === 0);
  for (let i = 0; i < ix.length; i += 3) {
    const t = i / 3,
      ids = ix.slice(i, i + 3);
    parents.push(t);
    const [a, b, c] = ids.map((j) => pts[j]);
    const normal = cross(diff(b, a), diff(c, a));
    if (normal.every((x) => x === 0n)) flat++;
    terms.push(dot(a, normal));
    for (let k = 0; k < 3; k++) {
      const u = names[ids[k]],
        v = names[ids[(k + 1) % 3]];
      const key = u < v ? u + "/" + v : v + "/" + u;
      if (!edges.has(key)) edges.set(key, { first: t, count: 0, net: 0 });
      const e = edges.get(key);
      parents[root(t)] = root(e.first);
      e.count++;
      e.net += u < v ? 1 : -1;
    }
  }
  const sums = new Map();
  for (const [i, v] of terms.entries()) sums.set(root(i), (sums.get(root(i)) ?? 0n) + v);
  const components = Array.from(sums.values());
  return {
    triangles: ix.length / 3,
    flat,
    badEdges: [...edges.values()].filter((e) => e.count !== 2 || e.net !== 0).length,
    nonpositive: components.filter((v) => v <= 0n).length,
    volume: Number(components.reduce((a, b) => a + b, 0n)) / 6e9,
  };
}
const memo = new WeakMap();
export function measure(s) {
  if (!memo.has(s)) memo.set(s, inspect(s));
  return memo.get(s);
}
export const volume = (n) => n.shells.reduce((a, s) => a + measure(s).volume, 0);
export const round = (v) => Math.round(v * 1000) / 1000;

// Intersections of a line parallel to axis with triangle interiors (mm).
// Other coordinates are supplied in cyclic order, e.g. z,x for a vertical line.
// Keep shells separate so adjoining solids can be distinguished from overlaps.
export function hits(n, axis, u, v) {
  return n.shells
    .map((s) => {
      const p = vertices(s).map((a) => [1, 2, 0].map((k) => a[(axis + k) % 3] / 1000));
      const out = [];
      for (let i = 0; i < s.indices.length; i += 3) {
        const [a, b, c] = s.indices.slice(i, i + 3).map((j) => p[j]);
        const [x, y, z] = diff(b, a),
          [r, t, w] = diff(c, a);
        const det = x * t - y * r;
        if (Math.abs(det) < 1e-12) continue;
        const h = ((u - a[0]) * t - (v - a[1]) * r) / det;
        const k = ((v - a[1]) * x - (u - a[0]) * y) / det;
        if (h >= -1e-9 && k >= -1e-9 && h + k <= 1 + 1e-9) out.push(round(a[2] + h * z + k * w));
      }
      return [...new Set(out)].sort((a, b) => a - b);
    })
    .filter((a) => a.length);
}
export const vertical = (n, x, y) => hits(n, 1, y, x);
