import clipper from "clipper2-wasm";
import { box } from "./generate.mjs";
import { synthDims } from "../src/scene-build.ts";
import { adaptPlan, buildMesh } from "../packages/archlang-3d/src/index.ts";
const c = await clipper();
const unit = 10000;
function paths(rings, positive) {
  const ps = new c.Paths64();
  for (const r of rings) {
    let p = c.MakePath64(r.flatMap((a) => a.map((x) => Math.round(x * unit))));
    if (positive && c.AreaPath64(p) < 0) {
      const q = c.ReversePath64(p);
      p.delete();
      p = q;
    }
    ps.push_back(p);
    p.delete();
  }
  return ps;
}
function clip(a, b, op, positive = true) {
  const x = paths(a, positive),
    y = paths(b, positive),
    out = op(x, y, c.FillRule.NonZero);
  const result = Math.abs(c.AreaPaths64(out)) / unit ** 2;
  x.delete();
  y.delete();
  out.delete();
  return result;
}
function half(r, R, n) {
  return Array.from({ length: n + 1 }, (_, i) => [
    r - R * Math.cos((Math.PI * i) / n),
    -R * Math.sin((Math.PI * i) / n),
  ]);
}
export function net(m, n = 2048) {
  const bands = m.bands.slice();
  if (m.cross) {
    const { cx, cy, r, t } = m.cross;
    bands.push([...half(r, r + t / 2, n), ...half(r, r - t / 2, n).reverse()].map(([x, y]) => [x + cx - r, y + cy]));
  }
  const r = m.arc;
  if (r) {
    const t = m.walls[0].t / 2;
    bands.push([...half(r, r + t, n), ...half(r, r - t, n).reverse()]);
  }
  return m.rooms.map((room) => {
    const ring = room.arc ? [...half(r, r, n), ...room.points.slice(2)] : room.points;
    return clip([ring], bands, c.Difference64);
  });
}
const near = (a, b, tol = 1e-5) => Math.abs(a - b) <= tol;
const sum = (ns) => ns.reduce((a, b) => a + b, 0);
export function chains(ir, scene, mode) {
  const groups = new Map();
  const laid = synthDims({ ...ir, autoDims: mode }, scene.sizes).dims;
  for (const { from: a, to: b, offset, witness } of laid) {
    if (!witness) continue;
    const h = a.y === b.y,
      side = h ? (a.x < b.x ? "S" : "N") : a.y < b.y ? "W" : "E";
    const k = side + ":" + offset;
    if (!groups.has(k)) groups.set(k, { side, h, offset, ticks: [], mm: [] });
    const q = groups.get(k),
      l = h ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
    const len = Math.hypot(a.x - b.x, a.y - b.y);
    if (!q.ticks.length) q.ticks.push(l);
    if (!near(q.ticks.at(-1), l)) q.gap = true;
    q.mm.push(len);
    q.ticks.push(l + len);
  }
  const out = [...groups.values()];
  for (const q of out) {
    const slot = out
      .filter((p) => p.side === q.side)
      .sort((a, b) => b.offset - a.offset)
      .indexOf(q);
    q.type = mode === "all" ? ["overall", "rooms", "openings"][slot] : mode;
    q.sum = sum(q.mm);
  }
  return out;
}
export function checkDims(m, tr, ir, scene, flag) {
  const [x, y, X, Y] = box(m.rooms.flatMap((r) => r.points.map(tr)));
  // A D-shaped room measures to the crown. A straight room under a bay
  // ends at its chord. Neither takes the radius leader into a linear chain.
  const outline = m.arc
    ? [
        [-m.walls[3].t / 2, m.rooms[0].arc ? -m.arc : 0],
        [m.arc * 2 + m.walls[1].t / 2, m.walls[1].b[1] + m.walls[2].t / 2],
      ]
    : m.outer;
  const [l, t, r, b] = box(outline.map(tr));
  let count = 0;
  const invariant = [];
  for (const mode of ["all", "walls", "rooms", "overall"]) {
    const rows = chains(ir, scene, mode);
    count += rows.length;
    // Opposite reading conventions can drop top/right. Compare the two
    // overall lengths, all walls chains and all opening chains as multisets.
    for (const q of rows)
      if (mode === "walls" || mode === "overall" || q.type === "openings")
        invariant.push(q.type + ":" + q.sum.toFixed(3));
    for (const q of rows) {
      const room = q.type === "rooms";
      const want = room ? (q.h ? X - x : Y - y) : q.h ? r - l : b - t;
      if (q.gap || !near(q.sum, want, 0.001)) flag("span." + m.family, [mode, q.side, q.type, q.sum, want]);
    }
    if (mode === "walls" && !m.arc && m.family !== "bevel" && rows.length !== 4)
      flag("wallSides." + m.family, rows.length);
    if (mode === "all") {
      for (const o of m.ops) {
        if (o.wall === "p" || (o.kind === "window" && (m.arc || m.family === "bevel"))) continue;
        const el = ir.elements.find((e) => e.id === o.id),
          w = m.walls.find((w) => w.id === o.wall);
        const horizontal = tr(w.a)[1] === tr(w.b)[1];
        const mid = horizontal ? el.at.x : el.at.y;
        if (
          !rows.some(
            (q) =>
              q.type === "openings" &&
              q.h === horizontal &&
              [-1, 1].every((z) => q.ticks.some((a) => near(a, mid + (z * o.width) / 2, 0.001))),
          )
        )
          flag("noJamb." + m.family, o.id);
      }
    }
  }
  return { count, invariant: invariant.sort() };
}
function inside([x, y], ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[j],
      [u, v] = ring[i];
    if (b > y !== v > y && x < a + ((u - a) * (y - b)) / (v - b)) hit = !hit;
  }
  return hit;
}
// Cut actual wall triangles at 1.2 m. The preview stores [x,z,y] in micrometres.
// Intersect a horizontal ray with the resulting line segments.
function section(nodes) {
  const rows = [];
  for (const node of nodes.filter((n) => n.kind === "wall"))
    for (const shell of node.shells) {
      const { indices, positions: v } = shell;
      for (let i = 0; i < indices.length; i += 3) {
        const seg = [];
        for (let j = 0; j < 3; j++) {
          const a = indices[i + j] * 3,
            b = indices[i + ((j + 1) % 3)] * 3;
          const z = 1200000;
          if (v[a + 1] > z === v[b + 1] > z) continue;
          const k = (z - v[a + 1]) / (v[b + 1] - v[a + 1]);
          seg.push([0, 2].map((u) => (v[a + u] + k * (v[b + u] - v[a + u])) / 1000));
        }
        if (seg.length) rows.push(seg);
      }
    }
  return ([x, y]) =>
    rows.reduce((hit, [[a, b], [u, v]]) => hit !== (b > y !== v > y && x < a + ((u - a) * (y - b)) / (v - b)), false);
}
export function spatial(m, tr, s, ir, scene, flag) {
  const a = adaptPlan(s);
  if (!a.ok) {
    flag("refused", a.refusal);
    return 0;
  }
  const lvl = a.scene.levels[0],
    mesh = buildMesh(a.scene);
  const rings = scene.nodes
    .filter((n) => n.layer === "wallFill" && n.prim.t === "hatch")
    .flatMap((n) => n.prim.region.map((r) => r.map((p) => [p.x, p.y])));
  if (!rings.length || !lvl.walls.some((w) => w.body.length)) throw Error("missing wall geometry");
  // Core hatch loops use even-odd fill. Normalise the winding by nesting.
  function wind(rs) {
    return rs.map((r) => {
      const depth = rs.filter((t) => t !== r && inside(r[0], t)).length;
      const area = sum(r.map(([x, y], i) => x * r.at(i - 1)[1] - y * r.at(i - 1)[0]));
      return (depth % 2 === 0) === area < 0 ? r : r.slice().reverse();
    });
  }
  // 3D pieces are disjoint, with holes explicitly labelled.
  const woundBody = lvl.walls.flatMap((w) =>
    w.body.flatMap((p) => wind([p.outer, ...(p.holes ?? [])].map((r) => r.map(([x, y]) => [x / 1000, y / 1000])))),
  );
  const diff = clip(wind(rings), woundBody, c.Xor64, false);
  if (diff > 50) flag("xor." + m.family, Math.round(diff));
  const mask = section(mesh.nodes);
  let n = 0;
  function check([x, y]) {
    // Avoid a ray lying on an axial edge.
    const p = [x + 0.011, y + 0.017];
    const flat = rings.reduce((k, r) => k !== inside(p, r), false);
    if (mask(p) !== flat) flag("slice." + m.family, [p, flat]);
    n++;
  }
  for (const o of m.ops) {
    const e = ir.elements.find((e) => e.id === o.id);
    const g = lvl.openings.find((p) => p.id === o.id);
    if (
      !g ||
      g.host !== e.host.wallId ||
      g.width !== o.width * 1000 ||
      !near(g.centre[0] / 1000, e.at.x, 0.002) ||
      !near(g.centre[1] / 1000, e.at.y, 0.002)
    )
      flag("host3d." + m.family, o.id);
    const w = m.walls.find((w) => w.id === o.wall);
    const [x, y] = tr(w.a),
      [u, v] = tr(w.b),
      len = Math.hypot(u - x, v - y);
    for (const d of [0, o.width / 2 + 65, -o.width / 2 - 65])
      check([e.at.x + (d * (u - x)) / len, e.at.y + (d * (v - y)) / len]);
  }
  for (const w of m.walls) {
    for (const k of [0.15, 0.48, 0.85]) {
      const [x, y] = w.a,
        [u, v] = w.b;
      check(
        tr(w.arc ? half(w.arc, w.arc, 100)[k * 100].map((q, i) => q + w.a[i]) : [x + k * (u - x), y + k * (v - y)]),
      );
    }
  }
  if (m.posts.length) {
    const col = mesh.nodes.find((n) => n.kind === "column" && n.id === "c");
    const pts = col?.shells.flatMap((h) =>
      h.positions.flatMap((z, i, v) => (i % 3 === 0 ? [[z / 1000, v[i + 2] / 1000]] : [])),
    );
    if (!pts || String(box(pts)) !== String(box(m.posts[0].map(tr)))) flag("column3d", pts);
  }
  return n;
}
