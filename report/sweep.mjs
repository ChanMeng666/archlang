import { compile, describe, lint, dormeredSurfaces, resolvePlan } from "../dist/index.js";
import { cases } from "./planes.mjs";

const frames = [
  ["base", 1, 0, 0, 1, 0, 0],
  ["turn", 0, -1, 1, 0, 0, 0],
  ["mirror", -1, 0, 0, 1, 14000, 0],
  ["shift", 1, 0, 0, 1, -13700, 25600],
  ["flip", 1, 0, 0, -1, 0, 14000],
  ["turn3", 0, 1, -1, 0, 0, 0],
];
function transform([tag, a, b, c, d, u, v]) {
  const xy = ([x, y]) => [a * x + b * y + u, c * x + d * y + v];
  const back = ({ x, y }) => [a * (x - u) + c * (y - v), b * (x - u) + d * (y - v)];
  return { tag, xy, back, side: b === 1 ? "left" : b === -1 ? "right" : d === 1 ? "up" : "down", axis: a ? "x" : "y" };
}
const opposite = { left: "right", right: "left", up: "down", down: "up" };
function plan(m, { xy, side, axis }) {
  const pt = (p) => "(" + xy(p) + ")",
    pts = (r) => r.map(pt).join(" ");
  const word = ([x, y], i) => {
    const [u, v] = m.walls[(i + 1) % m.walls.length];
    if (y === v && (y === 0 || (!m.mono && y === m.h))) return "eave";
    if (m.hip && x === u && (x === 0 || x === m.w)) return "eave";
    return i % 2 ? "verge" : "wall";
  };
  let roof = m.poly ? "polygon " + pts(m.outline) : "overhang " + m.over + (m.gable ? " verge " + m.verge : "");
  roof += m.gable
    ? " ridge " + axis
    : m.mode === "mono"
      ? " rise " + opposite[side]
      : " edges " + m.walls.map(word).join(" ");
  roof += " pitch " + m.p + " eaves " + m.e;
  if (m.lined) {
    roof += " ceiling " + m.knee;
    if (m.slope) roof += " slope 7/10";
    if (m.flat) roof += " flat " + m.flat;
  }
  if (m.q !== m.p) roof += " " + opposite[side] + " pitch " + m.q + " eaves " + m.f;
  if (m.dorm) {
    const [lo, hi] = [m.A, m.B].map((x) => xy([x, 0])[axis === "x" ? 0 : 1]).sort((a, b) => a - b);
    roof +=
      " dormer " +
      side +
      " " +
      lo +
      " " +
      (hi < 0 ? "(" + hi + ")" : hi) +
      " eaves " +
      m.de +
      " pitch 10" +
      (m.bare ? "" : " ceiling " + m.dc);
  }
  return [
    'plan "Hall" {',
    "  units mm",
    "  wall id=a exterior thickness " + m.t + " { " + pts(m.walls) + " close }",
    "  room id=r polygon " + pts(m.walls),
    "  window at " + pt([m.dorm ? m.w / 2 : 2000, 0]) + " width 600 sill 300 head 1500",
    "  roof " + roof,
    "  roof_window at " + pt(m.win) + " width " + m.width + " length " + m.length,
    "}",
  ].join("\n");
}
const near = (a, b, tol = 1e-5) => Math.abs(a - b) <= tol;
const samePoints = (P, Q) => P.length === Q.length && P.every(([x, y]) => Q.some(([u, v]) => near(x, u) && near(y, v)));
// Magnitude of the oriented area vector works on a concave planar ring too.
function surfaceArea({ ring, z }) {
  let x = 0,
    y = 0,
    h = 0;
  ring.forEach((p, i) => {
    const j = (i + 1) % ring.length,
      q = ring[j];
    x += p.y * z[j] - q.y * z[i];
    y += q.x * z[i] - p.x * z[j];
    h += p.x * q.y - p.y * q.x;
  });
  return Math.hypot(x, y, h) / 2e6;
}
// Compare sets of segments, permitting fragmentation at a patch edge. Drawn
// strokes can have gaps for text. Each must still lie on the predicted set.
function contains(lines, [t, a, b]) {
  const j = near(a[0], b[0]) ? 0 : 1,
    k = 1 - j;
  if (!near(a[j], b[j])) return false;
  let lo = Math.min(a[k], b[k]);
  const hi = Math.max(a[k], b[k]);
  const spans = lines
    .filter(([s, p, q]) => s === t && near(p[j], a[j], 0.011) && near(q[j], a[j], 0.011))
    .map(([, p, q]) => [Math.min(p[k], q[k]), Math.max(p[k], q[k])])
    .sort((u, v) => u[0] - v[0]);
  for (const [x, y] of spans) if (x <= lo + 0.011) lo = Math.max(lo, y);
  return lo >= hi - 0.011;
}
function audit(m, tr, src) {
  const back = tr.back,
    differences = {},
    fail = (key, value) => {
      differences[key] ??= value;
    };
  const result = resolvePlan(src),
    c = compile(src, { overlays: ["headroom"] });
  const d = describe(src, { facts: ["headroom", "quantities"] }),
    codes = lint(src).map((x) => x.code);
  if (!result.ir || !d.ok || c.errors.length) return { refused: d.diagnostics.map((x) => x.code + ": " + x.message) };
  const r = result.ir.elements.find((x) => x.kind === "roof");
  const roofNodes = c.scene.nodes.filter((n) => n.layerName === "A-ROOF").map((n) => n.prim);
  const polygons = roofNodes.filter((p) => p.t === "polygon").map((p) => p.pts.map(back));
  if (!samePoints(r.ring.map(back), m.outline) || !polygons.some((p) => samePoints(p, m.outline)))
    fail("outline", r.ring);
  const faces = dormeredSurfaces(r).filter((s) => s.kind === "roof");
  const actual = faces.reduce((sum, s) => sum + surfaceArea(s), 0);
  if (!near(actual, m.area, 1e-6)) fail("area", [actual, m.area]);
  for (const face of faces) {
    const dorm = m.dorm && near(face.datum.z, m.de);
    face.ring.map(back).forEach(([x, y], i) => {
      const z = dorm ? m.de + m.sd * (y + m.t / 2) : m.roof(x, y);
      if (!near(face.z[i], z)) fail("z", [x, y, face.z[i], z]);
    });
    if (![m.e, m.f, m.de].includes(face.datum.z)) fail("eave", face.datum);
  }
  if (m.gable) {
    const lines = roofNodes.filter((p) => p.t === "line");
    if (!lines.length || lines.some((p) => [p.a, p.b].some((q) => !near(back(q)[1], m.ridge))))
      fail("ridgeDrawing", lines);
    for (const s of r.surfaces.filter((s) => s.kind === "roof"))
      if (!s.ridge || s.ridge.some((p) => !near(back(p)[1], m.ridge))) fail("ridge", s.ridge ?? null);
  }
  if (m.dorm && r.dormers[0].valley.some((p) => !near(back(p)[1], m.valley))) fail("valley", r.dormers[0].valley);
  const win = d.roof_windows?.[0];
  if (!polygons.some((p) => samePoints(p, m.windowCorners))) fail("windowDrawing", polygons.at(-1));
  if (!near(win?.head, m.head, 0.00501) || !near(win?.sill, m.sill, 0.00501)) fail("window", [win, m.head, m.sill]);
  const h = d.headroom.rooms[0];
  if (m.poly) {
    if (h.omitted !== "no-lining" || !c.diagnostics.some((x) => x.code === "W_HEADROOM_NOT_DRAWN")) fail("omission", h);
  } else {
    const b = [h.uncovered_m2 ?? 0, h.bands?.under_1_m2, h.bands?.from_1_to_2_m2, h.bands?.from_2_m2];
    if (
      b.some((x, i) => !near(x, m.bands[i], 0.005001)) ||
      !near(
        h.floor_m2,
        m.bands.slice(1).reduce((x, y) => x + y),
        0.005001,
      )
    )
      fail("bands", [b, m.bands, h.floor_m2]);
  }
  const lines = (h.lines ?? []).map((s) => [s.threshold_mm, back(s.from), back(s.to)]);
  for (const seg of m.lines) if (!contains(lines, seg)) fail("missing", seg);
  for (const seg of lines) if (!contains(m.lines, seg)) fail("extra", seg);
  const strokes = c.scene.nodes
    .filter((n) => n.layerName === "A-CLNG-HGHT" && n.prim.t === "line" && ["center", "hidden"].includes(n.lineType))
    .map((n) => [n.lineType === "center" ? 1000 : 2000, back(n.prim.a), back(n.prim.b)]);
  for (const seg of strokes) if (!contains(m.lines, seg)) fail("drawing", seg);
  for (const t of [1000, 2000])
    if (m.lines.some((s) => s[0] === t) && !strokes.some((s) => s[0] === t)) fail("absentHeight", t);
  for (const [code, expected] of [
    ["W_OPENING_ABOVE_ROOF", !m.dorm],
    ["W_OPENING_ABOVE_LINING", m.lined && !m.dorm],
  ])
    if (codes.includes(code) !== expected) fail("lint", [code, expected, codes]);
  return differences;
}
const stats = {},
  problems = {},
  examples = {},
  groups = {};
let count = 0,
  failed = 0;
for (const m of cases()) {
  const name = [m.shape, m.batch, m.mode].join("-");
  for (const frame of frames) {
    const tr = transform(frame),
      id = name + "-" + tr.tag;
    if (process.argv[2] && !id.startsWith(process.argv[2])) continue;
    const src = plan(m, tr);
    if (id === process.argv[2]) console.log(src);
    const diff = audit(m, tr, src);
    stats[m.shape] ??= { count: 0, failed: 0 };
    const row = stats[m.shape];
    row.count++;
    count++;
    if (Object.keys(diff).length) {
      failed++;
      row.failed++;
      groups[name] ??= [];
      groups[name].push(tr.tag);
      for (const k of Object.keys(diff)) {
        problems[k] = (problems[k] ?? 0) + 1;
        examples[k] ??= { id, value: diff[k] };
      }
      if (process.argv[2]) console.log(id, JSON.stringify(diff));
    }
  }
}
console.log(JSON.stringify({ count, failed, stats, problems, examples, groups }, null, 2));
