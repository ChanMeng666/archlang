import { readFileSync } from "node:fs";
import { compile, describe, lint, roofValleys, dormeredSurfaces, resolvePlan } from "../dist/index.js";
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
  // Integral input points and rotation matrices with denominator 100. Emit the
  // exact decimal coordinates, including when two roof edges must be parallel.
  const [A, B, C, D] = [a, b, c, d].map((k) => Math.round(100 * k));
  const xy = ([x, y]) => [(A * x + B * y + 100 * u) / 100, (C * x + D * y + 100 * v) / 100];
  const back = ({ x, y }) => [a * (x - u) + c * (y - v), b * (x - u) + d * (y - v)];
  return { tag, xy, back, side: b === 1 ? "left" : b === -1 ? "right" : d === 1 ? "up" : "down", axis: a ? "x" : "y" };
}
const angles = [
  ["angle", 0.8, -0.6, 0.6, 0.8, 0, 0],
  ["other", 0.96, 0.28, -0.28, 0.96, -6000, 2000],
  ["reflect", 0.8, 0.6, 0.6, -0.8, 50000, 20000],
];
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
  const j = near(a[0], b[0], 0.011) ? 0 : 1,
    k = 1 - j;
  if (!near(a[j], b[j], 0.011)) return false;
  let lo = Math.min(a[k], b[k]);
  const hi = Math.max(a[k], b[k]);
  const spans = lines
    .filter(([s, p, q]) => s === t && near(p[j], a[j], 0.011) && near(q[j], a[j], 0.011))
    .map(([, p, q]) => [Math.min(p[k], q[k]), Math.max(p[k], q[k])])
    .sort((u, v) => u[0] - v[0]);
  for (const [x, y] of spans) if (x <= lo + 0.011) lo = Math.max(lo, y);
  return lo >= hi - 0.011;
}
// Lining patches in this corpus are convex. Recover the height from xyz
// coordinates by barycentric interpolation, independently of the plane oracle.
function heightOf({ ring, z }, x, y) {
  const [a, b] = ring[0];
  for (let i = 2; i < ring.length; i++) {
    const [p, q] = ring[i - 1],
      [r, s] = ring[i];
    const det = (p - a) * (s - b) - (q - b) * (r - a);
    if (Math.abs(det) < 1e-7) continue;
    const u = ((x - a) * (s - b) - (y - b) * (r - a)) / det;
    const v = ((p - a) * (y - b) - (q - b) * (x - a)) / det;
    if (u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9) return z[0] + u * (z[i - 1] - z[0]) + v * (z[i] - z[0]);
  }
  return undefined;
}
let points = 0;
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
  const all = dormeredSurfaces(r);
  const faces = all.filter((s) => s.kind === "roof");
  const ceilings = all.filter((s) => s.kind === "ceiling").map((s) => ({ ring: s.ring.map(back), z: s.z }));
  for (const [x, y, z] of m.probes) {
    points++;
    const read = ceilings.map((face) => heightOf(face, x, y)).filter((v) => v !== undefined);
    if (z === -1 ? read.length : !read.length || read.some((v) => !near(v, z))) fail("point", [x, y, z, read]);
  }
  if (m.crest) {
    if (!faces.some((s) => s.ridge && samePoints(s.ridge.map(back), m.crest)))
      fail("ridgeEnds", [m.crest, faces.map((f) => f.ridge)]);
    const spans = roofNodes.filter((p) => p.t === "line").map((p) => [back(p.a), back(p.b)]);
    if (!m.gable && !spans.some((line) => samePoints(line, m.crest))) fail("ridgeStroke", [m.crest, spans]);
    if (m.gable) {
      const ends = spans.flat().map((p) => p[0]);
      if (!near(Math.min(...ends), m.t / 2) || !near(Math.max(...ends), m.w - m.t / 2)) fail("ridgeTrim", ends);
    }
  }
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
  const designs = m.gable || m.mode === "mono" ? frames : [...frames, ...angles];
  for (const frame of designs) {
    const tr = transform(frame),
      id = name + "-" + tr.tag;
    if (process.argv[2] && !id.startsWith(process.argv[2])) continue;
    const src = plan(m, tr);
    if (id === process.argv[2]) console.log(src);
    const diff = audit(m, tr, src);
    if (id === process.argv[2])
      console.log(
        JSON.stringify({
          expected: {
            area: m.area,
            ridgeY: m.gable ? m.ridge : undefined,
            eaves: [m.e, m.f],
            bands: m.bands,
            lines: m.lines,
            head: m.head,
            sill: m.sill,
          },
        }),
      );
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
console.log(JSON.stringify({ count, failed, points, stats, problems, examples, groups }, null, 2));

// Focused cases and controls. Transform only the syntax used by these files.
// Convert the room to its four vertices before transforming the dimensioned box.
function move(text, { xy, axis, side }) {
  return text
    .replace("at (3000,200) size 2000x1400", "polygon (3000,200) (5000,200) (5000,1600) (3000,1600)")
    .replace(/\((\d+),(\d+)\)/g, (_, x, y) => "(" + xy([Number(x), Number(y)]) + ")")
    .replace(/ridge ([xy])/g, (_, dir) => "ridge " + (dir === "x" ? axis : axis === "y" ? "x" : "y"))
    .replace("dormer up 2500 5500", () => {
      const [lo, hi] = [2500, 5500].map((x) => xy([x, 0])[axis === "x" ? 0 : 1]).sort((x, y) => x - y);
      return "dormer " + side + " " + lo + " " + (hi < 0 ? "(" + hi + ")" : hi);
    });
}
const read = (name) => readFileSync(new URL(name + ".arch", import.meta.url), "utf8");
function simple(roof, window) {
  const walls = "(0,0) (8000,0) (8000,6000) (0,6000)";
  return [
    'plan "Hall" {',
    "  units mm",
    "  wall id=a exterior thickness 200 { " + walls + " close }",
    "  roof " + roof,
    ...(window ? ["  roof_window at " + window + " width 800 length 1000"] : []),
    "}",
  ].join("\n");
}
const pitched = "overhang 200 ridge x pitch 45 eaves 1200";
const samples = {
  decimalOriginal: read("polygon"),
  decimalShift: read("shifted"),
  checkFlat: simple("overhang 200 eaves 2450"),
  checkPolygon: simple("polygon (0,0) (8000,0) (8000,6000) (0,6000) eaves 2450"),
  checkHost: simple("overhang 200 eaves 2450", "(4000,1000)"),
  checkRidge: simple(pitched, "(4000,2900)"),
  checkHip: simple("overhang 200 edges eave eave eave eave pitch 45 eaves 1200", "(1200,1200)"),
  checkDormer: simple(pitched + " dormer up 2500 5500 eaves 2100 pitch 10", "(4000,500)"),
  checkParallel: simple(pitched + " dormer up 2500 5500 eaves 2100 pitch 45"),
  unequal: read("unequal"),
  shallow: read("unequal").replace("21/20", "1.02"),
  thin: read("thin"),
  listed: read("listed"),
  valley: read("valley"),
  away: read("valley").replace("(3000,5000)", "(1200,4500)"),
  attic: read("attic"),
  lined: read("attic").replace("1500 dormer", "1500 ceiling 1400 dormer"),
};
const focus = {};
for (const [name, source] of Object.entries(samples)) {
  const decimal = name.startsWith("decimal");
  for (const frame of decimal ? frames.slice(0, 1) : frames) {
    const tr = transform(frame),
      id = name + "-" + tr.tag;
    if (process.argv[2] && !id.startsWith(process.argv[2])) continue;
    const src = tr.tag === "base" ? source : move(source, tr);
    const c = compile(src, { overlays: ["headroom"] }),
      d = describe(src, { facts: ["headroom", "quantities"] }),
      r = resolvePlan(src);
    const errors = c.diagnostics.filter((x) => x.severity === "error").map((x) => x.code);
    const warnings = c.diagnostics.filter((x) => x.severity === "warning").map((x) => x.code);
    const lintCodes = lint(src).map((x) => x.code);
    const upper = d.levels?.[1]?.headroom?.rooms[0];
    const atValley =
      r.ir &&
      roofValleys(r.ir).meetings.some((m) =>
        m.valleys.some(({ line }) => {
          const [[x, y], [u, v]] = line.map(tr.back);
          return near(x + y, 8000) && near(u + v, 8000) && Math.min(x, u) < 3000 && Math.max(x, u) > 3000;
        }),
      );
    const ok = d.ok && !errors.length;
    const levelRoof = r.ir?.elements.find((e) => e.kind === "roof");
    const flatOK =
      ok &&
      levelRoof?.eaves === 2450 &&
      !levelRoof.surfaces &&
      !c.scene?.nodes.some((n) => n.layerName === "A-ROOF" && n.prim.t === "line");
    const refused = (code) => errors.includes(code) && !d.ok && d.diagnostics.some((x) => x.code === code);
    const offset = name === "decimalShift" ? 0.3 : 0;
    const crest = [
      [840 + offset, 2880],
      [8520 + offset, 640],
    ];
    const ridges = levelRoof?.surfaces?.map((s) => s.ridge?.map(tr.back));
    const hasCrest = ok && ridges?.length === 2 && ridges.every((ridge) => ridge && samePoints(ridge, crest));
    const expected = {
      decimalOriginal: hasCrest,
      decimalShift: hasCrest,
      checkFlat: flatOK,
      checkPolygon: flatOK,
      checkHost: refused("E_ROOF_WINDOW_HOST"),
      checkRidge: refused("E_ROOF_WINDOW_FACE"),
      checkHip: refused("E_ROOF_WINDOW_FACE"),
      checkDormer: refused("E_ROOF_WINDOW_FACE"),
      checkParallel: refused("E_ROOF_DORMER"),
      unequal: ok,
      shallow: ok,
      thin: errors.includes("E_ROOF_CEILING"),
      listed: errors.includes("E_ROOF_CEILING"),
      valley: errors.includes("E_ROOF_WINDOW_FACE"),
      away: ok && !!d.roof_windows?.length,
      attic: ok && !c.diagnostics.some((x) => x.message.includes("no lining of that roof rises")),
      lined: ok && upper?.bands?.under_1_m2 === 0.93 && upper.lines.some((x) => x.threshold_mm === 1000),
    }[name];
    if (name === "valley" && ok && !atValley) throw Error("Expected a joined valley for " + id);
    if (id === process.argv[2])
      console.log(src, JSON.stringify({ errors, warnings, lintCodes, upper, atValley, ridges, expected }));
    focus[name] ??= { plans: 0, affected: 0 };
    focus[name].plans++;
    count++;
    if (!expected) {
      focus[name].affected++;
      failed++;
    }
  }
}
console.log(JSON.stringify({ overall: { count, failed }, focus }, null, 2));
