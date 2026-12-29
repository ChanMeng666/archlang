import { drawView } from "@chanmeng666/archlang-3d";
import { houses, seed } from "./houses.mjs";
import { solids, slice, roof } from "./model.mjs";
import { sheet } from "./svg.mjs";

const sorted = (a) => [...new Set(a)].sort((a, b) => a - b);
const midpoints = (a) => a.slice(1).map((v, i) => (v + a[i]) / 2);
const round = (a) => +a.toFixed(2);
function nearest(row, u) {
  let hit;
  for (const b of row)
    if (b.a < u && u < b.c && (!hit || b.depth < hit.depth || (hit.depth === b.depth && b.cls < hit.cls))) hit = b;
  return hit;
}

function boundary(a, b) {
  if (a?.cut || b?.cut) {
    if (a?.cut && b?.cut && a.cls === b.cls) return;
    return (a?.cut && a.cls === 0) || (b?.cut && b.cls === 0) ? "cut" : "cut-secondary";
  }
  if (!a || !b) return a || b ? "outline" : undefined;
  if (a.cls !== b.cls || Math.abs(a.depth - b.depth) > 0.1) return "edge";
}

const count = Number(process.argv[2] || 12),
  filter = process.argv[3],
  selection = process.argv[4];
const stats = {
  seed,
  sheets: 0,
  elevations: 0,
  sections: 0,
  affected: 0,
  openings: 0,
  visible: 0,
  hidden: 0,
  checks: 0,
  flags: {},
};
function audit(h, v, boxes, svg) {
  const { scale, ground, paths, marks } = sheet(svg),
    { sign, span } = v;
  const right = v.normal ? -sign : sign;
  const origin = right > 0 ? paths.axes[0][0] : paths.axes.at(-1)[0];
  const eps = scale * 0.0011 + 0.02;
  const x = (u) => (u - origin) * scale * right,
    z = (y) => (ground - y) * scale;
  const lines = ["edge", "outline", "cut-secondary", "cut"].flatMap((kind) =>
    (paths[kind] || []).map(([u, y, w, t]) => ({ a: x(u), b: z(y), c: x(w), d: z(t), kind })),
  );
  const issues = new Map();
  function fail(key, ...args) {
    if (!issues.has(key)) issues.set(key, args);
  }
  const close = (u, w) => Math.abs(u - w) <= eps;
  const between = (u, a, c) => u >= Math.min(a, c) - eps && u <= Math.max(a, c) + eps;
  if (!svg.includes('data-look="' + ["down", "left", "up", "right"][v.j] + '"')) fail("look");
  const dims = paths.storeys.filter(([a, , c]) => a === c);
  const ticks = paths.levels.filter(([u]) => u === paths.levels[0][0]).map((l) => z(l[1]));
  const labels = marks
    .filter((m) => /^[±+-]\d+\.\d{3} /.test(m))
    .map((m) => Math.round(1000 * Number(m.split(" ")[0].replace("±", ""))));
  for (const [i, l] of h.levels.entries()) {
    const dim = dims[i];
    if (!dim || !close(z(dim[1]), l.z) || !close(z(dim[3]), l.z + l.H) || !marks.includes(String(l.H)))
      fail("height", i, dim, marks.slice(0, 6));
    if (!close(ticks[i], l.z) || labels[i] !== l.z) fail("level", i, ticks, labels);
  }
  const r = roof(h, v);
  if (Math.abs(labels.at(-1) - r.peak) > 0.501 || !close(ticks.at(-1), r.peak)) fail("peak", r.peak, labels, ticks);
  function heightsAt(u) {
    return lines.flatMap(({ a, b, c, d, kind }) =>
      a !== c && between(u, a, c) ? [{ value: b + ((u - a) * (d - b)) / (c - a), kind }] : [],
    );
  }
  const samples = sorted([
    r.lo,
    r.hi,
    span / 2,
    -100,
    100,
    span - 100,
    span + 100,
    ...lines.filter((l) => l.b > h.levels.at(-1).z + 2400).flatMap((l) => [l.a, l.c]),
  ]);
  for (const u of [...samples, ...midpoints(samples)]) {
    if (!between(u, r.lo, r.hi)) continue;
    const seen = heightsAt(u),
      actual = Math.max(...seen.map((s) => s.value));
    if (Math.abs(r.top(u) - actual) > eps * 2) fail("silhouette", round(u), round(r.top(u)), round(actual));
    if (r.cut) {
      if (!seen.some((s) => s.kind === "cut" && Math.abs(s.value - r.cut(u)) < eps * 2))
        fail("roof cut", round(u), round(r.cut(u)), seen.slice(-4));
      if (
        u < -100 - eps ||
        u > span + 100 + eps ||
        (u > 100 + eps && u < span - 100 - eps && v.at > 100 && v.at < v.size - 100)
      ) {
        if (!seen.some((s) => s.kind === "cut" && Math.abs(s.value - r.cut(u) + 150) < eps * 2))
          fail("soffit", round(u), round(r.cut(u) - 150), seen.slice(-4));
      }
    }
  }
  if (v.name.startsWith("Exit") || v.name.startsWith("Far") || v.name.startsWith("Core")) {
    const u = span / 2;
    const hits = heightsAt(u).filter((s) => s.kind === "cut" && Math.abs(s.value - r.cut(u) + 150) < eps);
    if (hits.length) fail("joint", round(u), round(hits[0].value), hits.length);
  }
  const visible = new Set(),
    bounds = new Map();
  // Recover structural fill by horizontal intersections with the final SVG polygons.
  const d = svg.match(/class="poche" d="([^"]+)"/)?.[1] || "";
  const fill = d
    .split("M")
    .slice(1)
    .map((s) => {
      const [a, b, c, d, e, f, g, i] = s
        .slice(0, -1)
        .split(/[ HVL]/)
        .map(Number);
      const points = s.includes("H")
        ? [
            [a, b],
            [c, b],
            [c, d],
            [e, d],
          ]
        : [
            [a, b],
            [c, d],
            [e, f],
            [g, i],
          ];
      return points.map(([u, y]) => [x(u), z(y)]);
    });
  function filled(y) {
    return fill.flatMap((points) => {
      const us = [];
      for (const [i, [a, b]] of points.entries()) {
        const [c, d] = points[(i + 1) % 4];
        if (b > y !== d > y) us.push(a + ((c - a) * (y - b)) / (d - b));
      }
      return us.length === 2 ? [[Math.min(...us), Math.max(...us)]] : [];
    });
  }
  function checkRows(z0, z1) {
    const row = slice(h, v, boxes, (z0 + z1) / 2);
    const us = sorted(row.flatMap((b) => [b.a, b.c]));
    const vertical = lines.filter((l) => l.a === l.c && between((z0 + z1) / 2, l.b, l.d));
    const hits = midpoints(us).map((u) => nearest(row, u));
    const areas = filled((z0 + z1) / 2);
    for (const [i, b] of hits.entries()) {
      const point = (us[i] + us[i + 1]) / 2;
      if (
        areas.some(([a, c]) => between(point, a, c)) !== Boolean(b?.cut && b.cls === 0) &&
        us[i + 1] - us[i] > eps * 6
      )
        fail("fill", round(point), round((z0 + z1) / 2), b?.id, b?.cut);
      if (!b?.id) continue;
      visible.add(b.id);
      const [a, c, y, t] = bounds.get(b.id) || [Infinity, -Infinity, Infinity, -Infinity];
      bounds.set(b.id, [Math.min(a, us[i]), Math.max(c, us[i + 1]), Math.min(y, z0), Math.max(t, z1)]);
    }
    const expected = [];
    for (const [i, u] of us.entries()) {
      const l = hits[i - 1],
        w = hits[i],
        kind = boundary(l, w);
      if (!kind) continue;
      // A side view may meet the underside of the stairs at a sloping line.
      const moving = (l?.id === "stairs" || w?.id === "stairs") && v.normal === 0;
      expected.push(u);
      const actual = vertical.find((a) => close(a.a, u));
      stats.checks++;
      if (moving) {
        if (
          !lines.some(
            (a) =>
              a.b !== a.d &&
              between((z0 + z1) / 2, a.b, a.d) &&
              Math.abs(a.a + (((z0 + z1) / 2 - a.b) * (a.c - a.a)) / (a.d - a.b) - u) < eps * 3,
          )
        )
          fail("stair edge", round(u), round((z0 + z1) / 2), kind);
      } else if (!actual || actual.kind !== kind)
        fail("vertical", round(u), round((z0 + z1) / 2), kind, actual?.kind, l?.id, w?.id);
    }
    for (const a of vertical)
      if (!expected.some((u) => close(u, a.a)))
        fail("extra vertical", round(a.a), round((z0 + z1) / 2), a.kind, nearest(row, a.a)?.id);
  }
  function checkHorizontal(y) {
    const before = slice(h, v, boxes, y - 0.01),
      after = slice(h, v, boxes, y + 0.01);
    const horizontal = lines.filter((l) => l.b === l.d && close(l.b, y));
    const us = sorted([...before, ...after].flatMap((b) => [b.a, b.c]).concat(horizontal.flatMap((l) => [l.a, l.c])));
    for (let i = 1; i < us.length; i++) {
      if (us[i] - us[i - 1] < eps * 4) continue;
      const u = (us[i] + us[i - 1]) / 2;
      const p = nearest(before, u),
        q = nearest(after, u);
      const kind = boundary(p, q);
      const a = horizontal.find((l) => between(u, l.a, l.c));
      stats.checks++;
      if (p?.id === "stairs" && q?.id === "stairs" && p.cut === q.cut && !a && Math.abs(p.depth - q.depth) < 0.5)
        continue;
      if (kind !== a?.kind) fail("horizontal", round(u), round(y), kind, a?.kind, p?.id, q?.id);
    }
  }
  const expectedZ = sorted([
    ...boxes.flatMap((b) => [b.z, b.t]),
    ...(v.normal === 1 && v.at !== undefined ? [(((4520 - h.Y(v.at)) / 280) * h.levels[0].H) / 15 - 150] : []),
    ...Array.from({ length: 15 }, (_, i) => (i * h.levels[0].H) / 15),
    ...h.levels.flatMap((l) => [l.z, l.z + 2400]),
  ]);
  const zs = sorted([
    ...expectedZ,
    ...lines.flatMap((l) => [l.b, l.d]).filter((y) => !expectedZ.some((v) => close(y, v))),
  ]);
  for (const l of h.levels) {
    // Every opening and all its trim lie in this interval, below even the lowest eave.
    const band = zs.filter((y) => y >= l.z && y <= l.z + 2400);
    for (let i = 1; i < band.length; i++) if (band[i] - band[i - 1] > 4 * eps) checkRows(band[i - 1], band[i]);
    for (const y of band) if (y > l.z + eps) checkHorizontal(y);
    for (const o of l.openings) {
      stats.openings++;
      if (selection) {
        const b = bounds.get(o.id);
        const x0 = (right > 0 ? o.c : span - o.c) - o.w / 2;
        console.log(
          o.id,
          o.type,
          "front position, size",
          o.side % 2 === v.j % 2 ? [x0, l.z + o.sill, o.w, o.head - o.sill] : "end on",
          "visible incl. trim",
          b ? [right > 0 ? b[0] : span - b[1], b[2], b[1] - b[0], b[3] - b[2]].map(round) : "none",
        );
      }
      if (visible.has(o.id)) stats.visible++;
      else stats.hidden++;
    }
  }
  return issues;
}
// Test the inspector on altered copies of the first north elevation, in memory only.
if (process.argv[2] === "controls") {
  const h = houses(1).next().value,
    v = h.views[0],
    boxes = solids(h);
  const { svg } = drawView(h.src, v.ask);
  if (audit(h, v, boxes, svg).size) throw Error("control sheet already has discrepancies");
  const cases = [
    ["remove exposed window jamb", "M67.213 115.834V89.434", "", "vertical"],
    ["lower window head by 100", "M67.213 89.434H95.213", "M67.213 91.434H95.213", "horizontal"],
    ["show hidden door behind fence", "M197.213 93.434V87.434", "M197.213 129.434V87.434", "extra vertical"],
    ["raise one ridge endpoint", "L133.213 38.316", "L133.213 36.316", "silhouette"],
    ["shorten storey dimension", "M38.213 129.434V73.434", "M38.213 129.434V75.434", "height"],
    ["use opposite view", 'data-look="down"', 'data-look="up"', "look"],
  ];
  for (const [name, from, to, key] of cases) {
    if (!svg.includes(from)) throw Error("control token absent: " + from);
    const issues = audit(h, v, boxes, svg.replace(from, to));
    if (!issues.has(key)) throw Error("undetected: " + name);
    console.log(name, "detected", issues.get(key));
  }
  process.exit(0);
}

for (const h of houses(count)) {
  if (filter && h.id !== filter) continue;
  if (selection === "source") {
    process.stdout.write(h.src);
    process.exit(0);
  }
  const boxes = solids(h);
  for (const v of h.views) {
    if (selection && v.name !== selection) continue;
    const r = drawView(h.src, v.ask);
    if (!r.ok) throw Error(JSON.stringify([h.id, v.name, r.refusal]));
    stats.sheets++;
    stats[v.ask.kind + "s"]++;
    const issues = audit(h, v, boxes, r.svg);
    if (issues.size) stats.affected++;
    for (const [key, args] of issues) {
      stats.flags[key] = (stats.flags[key] || 0) + 1;
      if (filter || stats.flags[key] <= 12) console.log(h.id, v.name, key, ...args);
    }
  }
}
if (!stats.sheets) throw Error("No matching plan or view");
console.log(JSON.stringify(stats));
