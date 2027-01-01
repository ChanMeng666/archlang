// Independent measurements. Mesh: reads only key / positions / indices of a Mesh3D. Plan: reads the drawn SVG
// and describe(). Nothing here calls the 3D package's geometry helpers.
import * as core from "../dist/index.js";
import { adaptPlan, buildMesh } from "../packages/archlang-3d/dist/index.js";

export { core };
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Both readings of one source. */
export function read(src, world) {
  const opt = world ? { world } : {};
  const c = core.compile(src, opt);
  const errors = c.diagnostics.filter((d) => d.severity === "error");
  if (errors.length) return { errors };
  const d = core.describe(src, { ...opt, facts: ["stairs", "quantities", "walls"] });
  const a = adaptPlan(src, opt);
  if (!a.ok) return { refusal: a.refusal };
  const mesh = buildMesh(a.scene);
  const nodes = mesh.nodes.map(readNode);
  const posed = buildMesh(a.scene, { doors: "plan" }).nodes.filter((n) => /\/door:/.test(n.key)).map(readNode);
  const r = core.resolvePlan(src, opt);
  const levels = r.levels?.length
    ? r.levels.map((l, i) => ({ level: l.level, ir: l.ir, d: d.levels[i], svg: c.pages[i].svg }))
    : [{ level: nodes[0].level, ir: r.ir, d, svg: c.svg }];
  for (const l of levels) {
    l.z = l.d.heights?.elevation ?? 3000 * levels.indexOf(l);
    l.H = l.d.heights?.storey_height ?? 3000;
    l.nodes = nodes.filter((n) => n.level === l.level);
  }
  const low = Math.min(...levels.map((l) => l.z));
  for (const l of levels) l.z -= low;
  return { d, levels, nodes, posed, src, mesh, warnings: a.warnings, diagnostics: c.diagnostics };
}

/** mm, as [x, y(plan), up]. */
function readNode(n) {
  const shells = n.shells.map((s) => {
    const t = [];
    const v = (i) => [s.positions[3 * i] / 1000, s.positions[3 * i + 2] / 1000, s.positions[3 * i + 1] / 1000];
    for (let i = 0; i < s.indices.length; i += 3) t.push([v(s.indices[i]), v(s.indices[i + 1]), v(s.indices[i + 2])]);
    return { t, box: boxOf(t.flat()), slot: s.slot };
  });
  const [, kind, id, part] = /^L-?\d+\/([^:]+):([^:]*)(?::(.*))?$/.exec(n.key) ?? [];
  return { key: n.key, level: n.level, kind, id: decodeURIComponent(id ?? ""), part, shells, box: boxOf(shells.flatMap((s) => [s.box.slice(0, 3), s.box.slice(3)])) };
}
export function boxOf(ps) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const p of ps) for (let i = 0; i < 3; i++) { if (p[i] < b[i]) b[i] = p[i]; if (p[i] > b[i + 3]) b[i + 3] = p[i]; }
  return b;
}

/** Solid intervals of one line through the shells. axis: the direction the line runs in. */
export function ray(shells, axis, p) {
  const [u, v] = [0, 1, 2].filter((i) => i !== axis);
  const out = [];
  for (const s of shells) {
    if (p[u] < s.box[u] || p[u] > s.box[u + 3] || p[v] < s.box[v] || p[v] > s.box[v + 3]) continue;
    const hits = [];
    for (const [a, b, c] of s.t) {
      const d = (b[u] - a[u]) * (c[v] - a[v]) - (b[v] - a[v]) * (c[u] - a[u]);
      if (d === 0) continue;
      const w1 = ((p[u] - a[u]) * (c[v] - a[v]) - (p[v] - a[v]) * (c[u] - a[u])) / d;
      const w2 = ((b[u] - a[u]) * (p[v] - a[v]) - (b[v] - a[v]) * (p[u] - a[u])) / d;
      if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
      hits.push([a[axis] + w1 * (b[axis] - a[axis]) + w2 * (c[axis] - a[axis]), Math.sign(d)]);
    }
    hits.sort((x, y) => x[0] - y[0]);
    let n = 0, from = 0;
    const turn = Math.sign(hits[0]?.[1] ?? 1);
    for (const [at, sg] of hits) { if (n === 0) from = at; n += sg * turn; if (n === 0 && at - from > 1e-6) out.push([from, at]); }
  }
  return union(out);
}
export function union(iv, join = 0.01) {
  iv = iv.slice().sort((a, b) => a[0] - b[0]);
  const o = [];
  for (const [a, b] of iv) o.length && a <= o.at(-1)[1] + join ? (o.at(-1)[1] = Math.max(o.at(-1)[1], b)) : o.push([a, b]);
  return o;
}
export const same = (a, b, tol = 1.5) => a.length === b.length && a.every((x, i) => Math.abs(x[0] - b[i][0]) <= tol && Math.abs(x[1] - b[i][1]) <= tol);

/** Plan area of the upward faces of shells. */
export const topArea = (shells) =>
  shells.reduce((s, h) => s + h.t.reduce((q, [a, b, c]) => {
    const d = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    return q + Math.max(0, Math.sign(h.up ??= sense(h)) * d);
  }, 0), 0);
function sense(h) { // the winding seen from above of the highest horizontal-ish face
  let best = -Infinity, s = 1;
  for (const [a, b, c] of h.t) {
    const d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const z = Math.min(a[2], b[2], c[2]);
    if (Math.abs(d) > 1e-6 && z > best) { best = z; s = Math.sign(d); }
  }
  return s;
}

// ---- the drawing ----
const nums = (s) => (s.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? []).map(Number);
/** Filled rings of the wall layer: solid wall on the page, arcs flattened here to 0.2 mm. */
export function wallRings(svg, demolished = false) {
  const g = layer(svg, "A-WALL").replace(/<path [^>]*>/g, (m) => (/stroke-dasharray/.test(m) === demolished ? m : ""));
  const paths = [];
  const all = [...g.matchAll(/<path d="([^"]*)"[^>]*?fill="([^"]*)"[^>]*>/g)];
  // The outline carries true arcs; the hatch under it is a coarser chord ring.
  const lines = all.filter((m) => m[2] === "none" && m[1].includes("Z"));
  if (lines.length) return lines.map((m) => ({ rings: pathRings(m[1]), rule: "evenodd", fill: "outline" }));
  for (const m of all)
    if (m[2] !== "none") paths.push({ rings: pathRings(m[1]), rule: /fill-rule="(\w+)"/.exec(m[0])?.[1] ?? "nonzero", fill: m[2] });
  return paths;
}
export function pathRings(d) {
  const rings = [];
  let r;
  for (const [, c, rest] of d.matchAll(/([MLAZ])([^MLAZ]*)/g)) {
    const n = nums(rest);
    if (c === "M") rings.push((r = [[n[0], n[1]]]));
    else if (c === "L") for (let i = 0; i < n.length; i += 2) r.push([n[i], n[i + 1]]);
    else if (c === "A") for (let i = 0; i < n.length; i += 7) r.push(...arc(r.at(-1), n.slice(i, i + 7)));
  }
  return rings;
}
function arc([x0, y0], [rad, , , large, sweep, x1, y1]) {
  const h = Math.hypot(x1 - x0, y1 - y0) / 2;
  const R = Math.max(rad, h);
  const k = Math.sqrt(R * R - h * h) * (large === sweep ? -1 : 1);
  const [cx, cy] = [(x0 + x1) / 2 - (k * (y1 - y0)) / 2 / h, (y0 + y1) / 2 + (k * (x1 - x0)) / 2 / h];
  const from = Math.atan2(y0 - cy, x0 - cx);
  let turn = Math.atan2(y1 - cy, x1 - cx) - from;
  if (sweep && turn < 0) turn += 2 * Math.PI;
  if (!sweep && turn > 0) turn -= 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(turn) / (2 * Math.acos(1 - 0.2 / R))));
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? [x1, y1] : [cx + R * Math.cos(from + (turn * (i + 1)) / n), cy + R * Math.sin(from + (turn * (i + 1)) / n)]));
}
export function layer(svg, id) { return svg.split(`<g id="${id}"`)[1]?.split("</g>")[0] ?? ""; }
export function inRings(p, { rings, rule }) {
  let w = 0, k = 0;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[j], b = r[i];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) { k++; w += b[1] > a[1] ? 1 : -1; }
  }
  return rule === "evenodd" ? k % 2 === 1 : w !== 0;
}
export const inPaths = (p, paths) => paths.some((q) => inRings(p, q));
export function edgeDistance(p, paths) {
  let m = Infinity;
  for (const q of paths) for (const r of q.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) m = Math.min(m, segDistance(p, r[j], r[i]));
  return m;
}
export function segDistance(p, a, b) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
