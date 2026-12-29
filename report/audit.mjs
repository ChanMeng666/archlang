// From the repository root after npm ci && npm run build:
// node --import tsx report/audit.mjs [group number]
// Use the built public API and the very same grouping function the diff CLI uses.
import {
  compile,
  definition,
  describe,
  edit,
  impact,
  planToJson,
  planJsonToArch,
  renameOutcome,
} from "../dist/index.js";
import { diffReport } from "../src/diff-report.ts";
import { isDeepStrictEqual as same } from "node:util";
import { SEED, groups } from "./groups.mjs";
import { band, drawing, net, point } from "./geometry.mjs";

const ids = new Map(),
  examples = new Map(),
  notes = new Map();
const affected = new Set();
let group,
  stage,
  count = 0;
const single = process.argv[2];
function record(map, tag) {
  if (!map.has(tag)) map.set(tag, new Set());
  map.get(tag).add(group);
}
function check(tag, got, want) {
  if (same(got, want)) return;
  affected.add(group);
  record(ids, tag);
  if (!examples.has(tag)) examples.set(tag, { group, stage, got, want });
}
const byId = (a, id) => a.find((r) => r.id === id);
const ordered = (a) => a.map((x) => JSON.stringify(x)).sort();
const area = (n) => Math.round(n / 10000) / 100;
const holeName = (h) => (h.id.includes("|") ? "opening between " + h.key.split("").join(" and ") : h.id);
const wallName = (s, e) =>
  e.key
    ? 'the partition between "' + [...e.key].map(s.id).join('" and "') + '"'
    : "the exterior wall derived from the rooms";
const wallCount = (v) => 1 + v.edges.filter((e) => e.key).length;

function shape(v) {
  const { source, rooms, edges, id, holes } = v;
  const c = compile(source);
  const d = describe(source, { facts: ["walls", "depends"] });
  const { json } = planToJson(source);
  const ok = c.errors.length === 0 && d.ok && !!json;
  check("valid", ok || c.diagnostics, true);
  if (!ok) return;
  const svg = drawing(c.svg);
  check("floor polygons", ordered(svg.floors), ordered(Object.values(rooms)));
  check("room count", [d.rooms.length, json.rooms.length], [Object.keys(rooms).length, Object.keys(rooms).length]);
  check("Plan JSON statement", [json.walls, json.walls_from_rooms], [[], v.stmt]);
  const actual = [];
  for (const w of d.walls) {
    const ps = w.points;
    for (let i = 0; i < ps.length - (w.closed ? 0 : 1); i++) {
      const a = ps[i],
        b = ps[(i + 1) % ps.length],
        vert = +(a.x === b.x);
      const [line, lo] = vert ? [a.x, a.y] : [a.y, a.x],
        hi = vert ? b.y : b.x;
      actual.push([vert, line, Math.min(lo, hi), Math.max(lo, hi), w.thickness, w.between ?? [], w.category]);
    }
  }
  check(
    "walls",
    ordered(actual),
    ordered(edges.map((e) => [e.v, e.line, e.lo, e.hi, e.t, [...e.key].map(id), e.key ? "partition" : "exterior"])),
  );
  check("derived count", d.derived_walls.length, wallCount(v));
  const stamps = [];
  for (const [key, box] of Object.entries(rooms)) {
    const [x, y, X, Y] = box,
      r = byId(d.rooms, id(key)),
      p = byId(json.rooms, id(key));
    check("room placement", r?.bbox, { x, y, w: X - x, h: Y - y });
    check("room area", r?.area_m2, area((X - x) * (Y - y)));
    check("net", r?.net_area_m2, area(net(box, edges)));
    check("Plan JSON room", [p?.x, p?.y, p?.width, p?.height], [x, y, X - x, Y - y]);
    const neighbor = edges
      .filter((e) => e.key.includes(key))
      .map((e) => id(e.key.replace(key, "")))
      .sort();
    check("adjacency", [...r.adjacent].sort(), neighbor);
    // Only compare the printed measure on straight, constant-thickness runs.
    // The offset second row after a grid resize can have wall caps on it.
    if (!v.grid || stage !== "width") {
      const inset = (vert, k, lo, hi) => {
        const ts = edges.filter((e) => e.v === vert && e.line === k && e.hi > lo && e.lo < hi).map((e) => e.t);
        return new Set(ts).size === 1 ? ts[0] / 2 : NaN;
      };
      const w = X - x - inset(1, x, y, Y) - inset(1, X, y, Y),
        h = Y - y - inset(0, y, x, X) - inset(0, Y, x, X);
      if (Number.isFinite(w + h) && !holes.some((o) => o.whole && o.key.includes(key)))
        stamps.push(w + " × " + h + " mm");
    }
  }
  if (!v.grid || stage !== "width") check("clear stamps", svg.stamps.sort(), stamps.sort());
  const desk = json.furniture[0];
  check("desk", [desk.room, desk.centered, desk.x, desk.y, desk.width, desk.height], [v.name, true, ...v.desk]);
  check("desk ownership", d.furniture[0].room, v.name);
  check(
    "desk svg",
    svg.desk.includes("M " + (v.desk[0] + 6) + "," + v.desk[1] + " L " + (v.desk[0] + 794) + "," + v.desk[1]),
    true,
  );
  check("doors and cuts", ordered(svg.cuts), ordered(holes.filter((h) => h.kind !== "window").map((h) => band(h))));
  check("explicit openings", json.openings.length, holes.filter((h) => !h.derived).length);
  for (const h of holes) {
    const row = byId(d[h.kind + "s"], h.id);
    check("width", row?.width, h.w);
    if (h.key) check("spaces", row?.between?.slice().sort(), [...h.key].map(id).sort());
    if (h.derived) {
      const w = byId(d.walls, [...h.key].join("|"));
      check("whole", w?.open, h.whole ? { whole: true } : {});
    } else {
      const p = byId(json.openings, h.id);
      check("Plan JSON cut", [p?.kind, p?.x, p?.y, p?.width, p?.relation], [h.kind, ...h.xy, h.w, h.relation]);
      if (h.key) check("between centre", row?.centreline_at, { x: h.xy[0], y: h.xy[1] });
    }
    if (h.kind === "window") {
      const [x, y, X, Y] = svg.glass[0];
      check("window svg", [(x + X) / 2, (y + Y) / 2, h.v ? Y - y : X - x], [...h.xy, h.w]);
      check("window room", row?.room, "b");
    }
    // Sample inside the gap and 5 mm on both sides of each non-flush jamb.
    for (const k of [h.lo + 5, (h.lo + h.hi) / 2, h.hi - 5])
      check("filled gap", svg.solid(...point(h.v, h.line, k)), false);
    if (!h.whole) for (const k of [h.lo - 5, h.hi + 5]) check("absent pier", svg.solid(...point(h.v, h.line, k)), true);
  }
  for (const e of edges) {
    // Verify wall faces on the actual fill at a station away from all cuts and junctions.
    const station = [400, 700, 1300, 1700]
      .map((k) => k + e.lo)
      .find(
        (k) => k < e.hi - 350 && !holes.some((h) => h.line === e.line && h.v === e.v && h.lo - 10 < k && k < h.hi + 10),
      );
    if (station === undefined) continue;
    for (const sign of [-1, 1])
      for (const step of [-2, 2])
        check("wall ink", svg.solid(...point(e.v, e.line + sign * (e.t / 2 + step), station)), step < 0);
  }
  const back = planJsonToArch(json);
  if (!back.source) check("import", back.diagnostics, []);
  else {
    const second = describe(back.source, { facts: ["walls"] });
    for (const k of ["walls", "rooms", "openings", "doors", "windows", "furniture"])
      check("round trip " + k, second[k], d[k]);
    const b = drawing(compile(back.source).svg);
    check(
      "round trip SVG",
      [b.floors, b.cuts, b.glass, b.stamps.sort(), b.desk],
      [svg.floors, svg.cuts, svg.glass, svg.stamps.sort(), svg.desk],
    );
  }
  const deps = byId(d.depends.elements, "b");
  check("dependency", deps?.on, [v.name]);
}
function compare(a, b, renaming) {
  const im = impact(a.source, b.source, renaming ? {} : { lock: ["b", "p", "q", "u", "f"] });
  const diff = diffReport(a.source, b.source);
  check("comparison", [im.ok, diff.ok], [true, true]);
  if (!im.ok || !diff.ok) return;
  const groups = ["rooms", "walls", "openings", "furniture"];
  const rows = groups.flatMap((g) => diff[g].changed);
  const summary = (r) => [r.name, r.kind, r.change, r.detail, r.area_m2, r.net_area_m2];
  check("impact vs diff", ordered(im.changed.map(summary)), ordered(rows.map(summary)));
  const after = [Object.keys(b.rooms).length, wallCount(b), b.holes.length, 1];
  for (const [i, g] of groups.entries()) {
    const { unchanged, changed } = diff[g];
    check("diff " + g + " count", unchanged, after[i] - changed.filter((r) => r.change !== "removed").length);
  }
  if (renaming) {
    const result = renameOutcome(a.source, a.source.indexOf("id=" + a.name) + 3, "z");
    if (result?.edits) {
      let src = a.source;
      for (const e of [...result.edits].sort((u, v) => v.span.start - u.span.start))
        src = src.slice(0, e.span.start) + e.newText + src.slice(e.span.end);
      check("rename patch", src, b.source);
    } else {
      const at = a.source.indexOf("on " + a.name + ".top") + 3;
      const start = a.source.indexOf("id=" + a.name) + 3;
      check("definition", definition(a.source, at), { start, end: start + a.name.length });
      check("rename refused", result?.refused, "edits");
    }
    // ID-based additions/removals and changed references are legitimate here.
    check(
      "rename rooms",
      ordered(diff.rooms.changed.map((c) => [c.name, c.change])),
      ordered([
        [a.name, "removed"],
        ["z", "added"],
      ]),
    );
    check("rename wall", diff.walls.changed, []);
    check(
      "rename motion",
      rows.filter((c) => ["moved", "resized", "reshaped", "rethickened"].includes(c.change)),
      [],
    );
    check(
      "rename openings",
      ordered(diff.openings.changed.map((c) => [c.id, c.change])),
      ordered([
        ["p", "rehosted"],
        ["q", "rehosted"],
      ]),
    );
    check(
      "rename furniture",
      diff.furniture.changed.map((c) => [c.id, c.change]),
      [["f", "changed"]],
    );
    return;
  }
  const e = edit(a.source, a.source, { room: a.name, old: String(a.w), set: "size.w=" + b.w });
  check("edit", e.ok || e.reason, true);
  if (e.ok) {
    check("edit patch", [e.source, e.before_mm, e.after_mm], [b.source, a.w, b.w]);
    check("edit impact", e.impact.changed, im.changed);
  }
  const expected = [];
  const move = (name, dx) => {
    if (dx) expected.push([name, "moved", "moved " + dx + " mm right"]);
  };
  const change = (name, what) => expected.push([name, what, null]);
  change(a.name, "resized");
  for (const [key, box] of Object.entries(b.rooms)) {
    const dx = box[0] - a.rooms[key][0];
    move(b.id(key), dx);
    const row = byId(im.changed, b.id(key));
    const before = area(net(a.rooms[key], a.edges)),
      after = area(net(box, b.edges));
    if (!row) {
      if (before !== after) record(notes, "net only");
      continue;
    }
    check("impact area", row.net_area_m2, { before, after, delta: Math.round((after - before) * 100) / 100 });
    if (dx) check("root", row.root, "edited");
  }
  change("the exterior wall derived from the rooms", "resized");
  for (const w of b.edges.filter((e) => e.key)) {
    const old = a.edges.find((e) => e.key === w.key);
    const name = wallName(b, w);
    if (!old) change(name, "added");
    else if (old.hi - old.lo !== w.hi - w.lo) change(name, "resized");
    else move(name, w.v ? w.line - old.line : w.lo - old.lo);
  }
  for (const h of b.holes) {
    const u = byId(a.holes, h.id);
    if (u.w !== h.w) change(holeName(h), "resized");
    else move(holeName(h), h.xy[0] - u.xy[0]);
  }
  move("f", b.desk[0] - a.desk[0]);
  const actual = im.changed.map((r) => [r.name, r.change, r.change === "moved" ? r.detail : null]);
  check("changed set", ordered(actual), ordered(expected));
  check(
    "lock",
    im.lock.violations.map((c) => c.id).sort(),
    expected
      .map(([name]) => name)
      .filter((name) => ["b", "p", "q", "u", "f"].includes(name))
      .sort(),
  );
  check(
    "held moved",
    im.held.filter((r) => expected.some(([name]) => name === r.name)),
    [],
  );
}

// A second, independent rename targets one endpoint of an open pair.
// The generated language subset has no other uses of the lowercase word b or c.
function renameEndpoint(a) {
  const key = a.holes[0].key[0];
  const src = a.source.replaceAll(new RegExp("\\b" + key + "\\b", "g"), "z");
  const result = renameOutcome(a.source, a.source.indexOf("id=" + key + " ") + 3, "z");
  let applied = a.source;
  for (const e of [...(result?.edits ?? [])].sort((u, v) => v.span.start - u.span.start))
    applied = applied.slice(0, e.span.start) + e.newText + applied.slice(e.span.end);
  check("endpoint patch", applied, src);
  const im = impact(a.source, src),
    diff = diffReport(a.source, src);
  check("endpoint comparison", [im.ok, diff.ok], [true, true]);
  if (!im.ok || !diff.ok) return;
  check("diff walls count", diff.walls.unchanged, wallCount(a));
  check("endpoint walls", diff.walls.changed, []);
  const rows = im.changed.map((r) => [r.kind, r.change, r.name]);
  const expected = [
    ["room", "removed", key],
    ["room", "added", "z"],
  ];
  if (key === "b") expected.push(["opening", "rehosted", "p"], ["window", "rehosted", "u"]);
  if (!a.labels) {
    const h = a.holes[0];
    const name = h.id.includes("|") ? "opening between z and " + h.key[1] : h.id;
    expected.push(["opening", "rehosted", name]);
  }
  check("endpoint changes", ordered(rows), ordered(expected));
  const ds = [...diff.rooms.changed, ...diff.openings.changed, ...diff.furniture.changed, ...diff.walls.changed];
  check("endpoint diff", ordered(ds.map((r) => [r.kind, r.change, r.name])), ordered(rows));
  const d = drawing(compile(src).svg);
  check("endpoint cuts", ordered(d.cuts), ordered(a.holes.filter((h) => h.kind !== "window").map((h) => band(h))));
  const pairs = a.stmt.open.map((o) => o.between.map((id) => (id === key ? "z" : id)));
  check(
    "endpoint export",
    planToJson(src).json.walls_from_rooms.open.map((o) => o.between),
    pairs,
  );
}

for (const [base, wide, renamed] of groups()) {
  if (single !== undefined && single !== String(base.i)) continue;
  group = base.i;
  if (single !== undefined) console.log(base.source, wide.source, renamed.source);
  for (const [key, v] of [
    ["base", base],
    ["width", wide],
    ["rename", renamed],
  ]) {
    stage = key;
    shape(v);
    if (v !== base) compare(base, v, v === renamed);
  }
  stage = "pair rename";
  renameEndpoint(base);
  count++;
}
console.log({ seed: SEED, groups: count, affected: affected.size });
for (const [tag, set] of ids)
  console.log(tag, set.size, [...set].join(","), JSON.stringify(examples.get(tag)).slice(0, 1500));
for (const [tag, set] of notes) console.log("Review separately", tag, set.size);
