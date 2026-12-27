// Run from the repository root after npm ci and npm run build.
// No network, fixture writes or product internals. Optional argument prints a case by number.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual as same } from "node:util";
import Ajv2020 from "ajv/dist/2020.js";
import { checkGraph, compile, describe, lint, planFromJson, planJsonToArch, planToJson } from "../dist/index.js";

const schema = JSON.parse(readFileSync(new URL("../schemas/plan.schema.json", import.meta.url)));
const valid = new Ajv2020({ strict: false, allErrors: true }).compile(schema);
const wire = (v) => JSON.parse(JSON.stringify(v));
const codes = (ds) => ds.map((d) => d.code);
const normLint = (src) => lint(src).map(({ span, fixes, relatedSpans, ...d }) => d);
const seed = 0x04aced;
let state = seed;
function next(n) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
}
const pick = (items) => items[next(items.length)];
const sizes = () => 3200 + 200 * next(13);
const variants = ["", "客厅", "Hall", "卧室", "书房", "入口", "浴室", "A & B"];
const summary = new Map();
const seen = new Set();
const target = process.argv[2] && Number(process.argv[2]);
let number = 0;
function run(family, input, probe) {
  number++;
  if (target && number !== target) return;
  const raw = typeof input === "string" ? input : JSON.stringify(input);
  if (seen.has(raw)) throw Error("Duplicate generated input " + number);
  seen.add(raw);
  if (!summary.has(family)) summary.set(family, { inputs: 0, differences: {} });
  const group = summary.get(family);
  group.inputs++;
  const touched = new Set();
  if (target) console.log(raw);
  function expect(ok, what, detail) {
    if (ok) return;
    if (target) console.log(what, JSON.stringify(detail));
    if (touched.has(what)) return;
    touched.add(what);
    const diff = (group.differences[what] ??= { count: 0, first: number });
    diff.count++;
  }
  try {
    probe(expect);
  } catch (e) {
    expect(false, "threw " + e.name, e.message);
  }
}

// A rectangle is described by its four corners. Reflect them, then apply repeated
// quarter turns in screen coordinates. Neither step calls ArchLang geometry.
function box(x, y, w, h, [tx, ty, q, m] = [0, 0, 0, ""]) {
  const corners = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ].map(([a, b]) => {
    if (m === "x") a = -a;
    if (m === "y") b = -b;
    for (let k = 0; k < q; k++) [a, b] = [-b, a];
    return [tx + a, ty + b];
  });
  const xs = corners.map(([a]) => a),
    ys = corners.map(([, b]) => b);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  return [left, top, Math.max(...xs) - left, Math.max(...ys) - top];
}
const rect = (r) => [r.x, r.y, r.width, r.height];
function unit(w, h, label, turn, mirror, door = "door") {
  return `walls from rooms exterior 200 partition 100
room id=a at (0,0) size ${w}x${h} label "${label}"
room id=b at (${w},0) size ${w}x${h} label "卧室" uses bedroom
${door} id=d between a and b at center width 900
window id=v on b.top at center width 1000 sill 0 head 2100
furniture id=f desk in a centered size 1200x600 label "" rotate ${turn}${mirror ? " mirror" : ""}
`;
}
function geometry(expect, doc, w, h, label, mirror, prefix = "", frame) {
  const find = (key, id) => doc[key].find((r) => r.id === prefix + id);
  const a = find("rooms", "a"),
    b = find("rooms", "b"),
    f = find("furniture", "f");
  expect(a?.label === label && b?.label === "卧室", "labels", [a, b]);
  expect(a && b && same(rect(a), box(0, 0, w, h, frame)) && same(rect(b), box(w, 0, w, h, frame)), "room coordinates", [
    a,
    b,
  ]);
  expect(a?.area === (w * h) / 1e6 && b?.area === (w * h) / 1e6, "areas", [a, b]);
  expect(f && same(rect(f), box(w / 2 - 600, h / 2 - 300, 1200, 600, frame)), "desk position", f);
  expect(Boolean(f?.mirror) === (mirror !== Boolean(frame?.[3])), "desk mirror", f);
  expect(find("openings", "v")?.sill === 0, "zero sill", doc.openings);
  const door = find("openings", "d");
  expect(door && same([door.x, door.y], box(w, h / 2, 0, 0, frame).slice(0, 2)), "door position", door);
  expect(
    same(doc.input_graph?.[prefix + "a"], [prefix + "b"]) && same(doc.input_graph?.[prefix + "b"], [prefix + "a"]),
    "neighbours",
    doc.input_graph,
  );
}

// Compare the emitted source against direct public drawing, description and lint paths.
// A level with an elevator has its own independently written, single-page control.
function back(expect, doc, control) {
  const payload = wire(doc);
  expect(valid(payload), "schema", valid.errors);
  const r = planFromJson(payload);
  expect(r.source !== undefined && r.ast && r.diagnostics.length === 0, "read", r.diagnostics);
  if (!r.source || !r.ast) return;
  const direct = compile(control),
    after = compile(r.source);
  expect(!direct.errors.length && !after.errors.length, "compile", [direct.errors, after.errors]);
  if (direct.errors.length || after.errors.length) return;
  expect(direct.svg === after.svg, "SVG", r.source);
  const a = describe(control),
    b = describe(r.source);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (["diagnostics", "ok", "freedom"].includes(k)) continue;
    expect(same(a[k], b[k]), "fact " + k, [a[k], b[k]]);
  }
  const l = normLint(control),
    m = normLint(r.source);
  expect(same(l, m), "lint", [l, m]);
}
function single(family, input, inspect = () => {}, loss = []) {
  run(family, input, (expect) => {
    const p = planToJson(input);
    expect(p.json && !p.diagnostics.some((d) => d.severity === "error"), "export", p.diagnostics);
    if (!p.json) return;
    expect(
      same(
        (p.dropped ?? []).map((x) => x.clause),
        loss,
      ),
      "loss report",
      p.dropped,
    );
    inspect(expect, p.json);
    back(expect, p.json, input);
  });
}

for (let i = 0; i < 512; i++) {
  const w = sizes(),
    h = sizes(),
    label = pick(variants),
    mirror = i % 2 === 0;
  const body = unit(w, h, label, 90 * (i % 4), mirror, pick(["door", "opening"]));
  const input = `plan "户型${i}" {
grid ${pick([0, 10, 50, 100])}
north ${pick(["up", "left", "right", "down", 45, 315])}
${i % 3 ? "paper A3" : "dims auto rooms clear"}
${body}}`;
  single("grouped", input, (expect, j) => {
    geometry(expect, j, w, h, label, mirror);
    expect(j.total_area === (2 * w * h) / 1e6 && j.room_count === 2, "totals", j.total_area);
    expect(checkGraph(input, { a: ["b"] }).ok, "graph");
  });
}
for (let i = 0; i < 432; i++) {
  const w = sizes(),
    h = sizes(),
    label = pick(variants),
    mirror = Boolean(next(2));
  const frames = [i % 12, Math.floor(i / 12) % 12].map((k, n) => [
    n * 30000,
    -2000,
    k % 4,
    ["", "x", "y"][Math.floor(k / 4)],
  ]);
  const place = frames
    .map(([x, y, q, m], n) => `place c() as u${n} at (${x},${y}) rotate ${q * 90}${m ? " mirror " + m : ""}`)
    .join("\n");
  const input = `plan "双户${i}" {
component c() {
${unit(w, h, label, 90 * next(4), mirror)}}
${place}
}`;
  single("two placements", input, (expect, j) => {
    frames.forEach((f, n) => geometry(expect, j, w, h, label, mirror, "u" + n + ".", f));
    expect(j.components?.length === 1 && j.instances?.length === 2, "instances");
    expect(checkGraph(input, { "u0.a": ["u0.b"], "u1.a": ["u1.b"] }).ok, "graph");
  });
}
for (let i = 0; i < 144; i++) {
  const name = "楼" + i;
  const floors = [1, 2].map((level) => {
    const w = sizes(),
      h = sizes(),
      label = pick(variants);
    const body = unit(w, h, label, 90 * next(4), false);
    return { level, w, h, label, body };
  });
  const x = 300 + next(600),
    y = 300 + next(600);
  const input = `plan "${name}" {
${floors
  .slice()
  .reverse()
  .map(
    ({ level, body }) => `level ${level} "第${level}层" {
${body}elevator id=l at (${x},${y}) size 1600x1600
}`,
  )
  .join("\n")}
}`;
  run("two storeys", input, (expect) => {
    const p = planToJson(input);
    expect(
      same(
        p.pages?.map((v) => v.level),
        [1, 2],
      ),
      "levels",
      p.diagnostics,
    );
    expect(
      same(
        p.dropped?.map((d) => [d.level, d.clause, d.count]),
        [
          [1, "level", 1],
          [1, "elevator", 1],
          [2, "level", 1],
          [2, "elevator", 1],
        ],
      ),
      "loss report",
      p.dropped,
    );
    if (!p.pages) return;
    const { w, h, label } = floors[0];
    geometry(expect, p.json, w, h, label, false);
    for (const { level, w, h, label, body } of floors) {
      const page = p.pages[level - 1].json;
      geometry(expect, page, w, h, label, false);
      expect(
        same(page.verticals?.[0].footprint, [
          [
            { x, y },
            { x: x + 1600, y },
            { x: x + 1600, y: y + 1600 },
            { x, y: y + 1600 },
          ],
        ]),
        "lift footprint",
        page.verticals,
      );
      back(expect, page, `plan "${name}" {\n${body}}`);
    }
    const intent = { "L1/a": ["L1/b", "L2/a"], "L2/a": ["L2/b"] };
    const graph = checkGraph(input, intent);
    expect(graph.ok, "graph", graph);
  });
}

for (let i = 0; i < 96; i++) {
  const w = sizes(),
    h = sizes();
  const room = `room id=r at (0,0) size ${w}x${h} label ""`;
  const scale = i % 2 ? `1:${25 + next(80)}.5` : `1.5:${50 + next(90)}`;
  single("fractional scales", `plan "纸${i}" {\npaper A4\nscale ${scale}\n${room}\n}`);
  const hyphen = pick(["right-of", "left-of", "top-left", "bottom-right"]);
  const [c, id] = i % 2 ? [hyphen, "west"] : ["c", hyphen];
  single("compound names", `plan "楼栋${i}" {\ncomponent ${c}() { ${room} }\nplace ${c}() as ${id} at (0,0)\n}`);
  const edge = i % 2 ? -33554432 : 33554432 - w;
  single(
    "model boundary",
    `plan "边界${i}" {\nheight 100000\nroom id=a at (${edge},0) size ${w}x${h}\n}`,
    (expect, j) => expect(j.rooms[0].x === edge && j.storey_height === 100000, "limits", j.rooms[0]),
  );
  const dir = pick(["cw", "ccw"]);
  single(
    "semicircles",
    `plan "弧${i}" {
room id=a polygon (0,0) arc (${w},0) radius ${w / 2} ${dir} label "半圆"
}`,
    (expect, j) => {
      const area = Math.round((Math.PI * w * w) / 80000) / 100;
      expect(j.rooms[0]?.area === area, "area", [j.rooms[0]?.area, area]);
    },
  );
}
for (let i = 0; i < 128; i++) {
  const w = sizes(),
    h = sizes(),
    label = pick(variants);
  const clauses = ["accTitle", "accDescr", "schedule rooms", "legend", "label at"];
  const input = `plan "损失${i}" {
accTitle "底层"
accDescr "图纸"
schedule rooms
legend
room id=r at (0,0) size ${w}x${h} label "${label}" at (1200,1300)
}`;
  run("declared losses", input, (expect) => {
    const p = planToJson(input);
    expect(p.json && valid(wire(p.json)), "export", p.diagnostics);
    expect(same(p.dropped?.map((d) => d.clause).sort(), clauses.sort()), "loss list", p.dropped);
    expect(
      p.dropped?.every((d) => d.count === 1) && p.dropped.find((d) => d.clause === "label at")?.ids[0] === "r",
      "loss details",
      p.dropped,
    );
    if (p.json) back(expect, p.json, `plan "损失${i}" {\nroom id=r at (0,0) size ${w}x${h} label "${label}"\n}`);
  });
}

// Start from complete schema-valid hand-written documents. Change one consumed
// field per negative case. The schema and the offending path are independent oracles.
const fields = [
  "walls/0/closed",
  "furniture/0/centered",
  "scale",
  "furniture/0/rotate",
  "rooms/0/width",
  "walls/0/thickness",
  "rooms/0/label",
  "furniture/0/mirror",
  "openings/0/width",
  "openings/0/kind",
  "walls/0/points/1/x",
  "north/deg",
  "storey_height",
  "openings/0/sill",
  "openings/0/head",
  "furniture/0/clear_front",
];
for (let i = 0; i < 1280; i++) {
  const w = sizes(),
    h = sizes();
  const p = {
    version: 1,
    plan: "导入" + i,
    units: "mm",
    scale: "1:50",
    north: { deg: 45 },
    storey_height: 100000,
    rooms: [{ id: "r", x: 0, y: 0, width: w, height: h, label: pick(variants) }],
    walls: [
      {
        id: "w",
        category: "exterior",
        points: [
          { x: 0, y: 0 },
          { x: w, y: 0 },
          { x: w, y: h },
        ],
        thickness: 200,
        closed: false,
      },
    ],
    openings: [{ kind: "window", id: "v", x: w / 2, y: 0, width: 1000, sill: 0, head: 2100 }],
    furniture: [
      {
        id: "f",
        category: "desk",
        room: "r",
        x: 250,
        y: 250,
        centered: false,
        rotate: 90,
        mirror: true,
        clear_front: 600,
      },
    ],
  };
  if (!valid(p)) throw Error(JSON.stringify(valid.errors));
  const path = fields[i % fields.length],
    parts = path.split("/"),
    key = parts.pop();
  const row = parts.reduce((o, k) => o[k], p);
  const bad =
    key === "rotate"
      ? pick([45, 89, 91, 360])
      : key === "scale"
        ? pick(["1/50", "auto", 100, "", false, {}])
        : typeof row[key] === "boolean"
          ? pick(["false", "true", null, 0, 1, {}, []])
          : typeof row[key] === "string"
            ? pick([42, null, [], true])
            : pick(["0", null, [], true]);
  row[key] = bad;
  run("bad /" + path, p, (expect) => {
    const payload = wire(p);
    expect(!valid(payload), "unexpected schema acceptance", bad);
    for (const read of [planJsonToArch, planFromJson]) {
      const r = read(payload);
      expect(
        !r.source &&
          !r.ast &&
          r.diagnostics.some(
            (d) =>
              d.severity === "error" &&
              d.code.startsWith("E_JSON_") &&
              d.message.includes("/" + (path === "north/deg" ? "north" : path) + ":"),
          ),
        "missing refusal",
        r.diagnostics,
      );
    }
  });
}
for (let i = 0; i < 96; i++) {
  const d = [0, 1, -0.001, 1.001][i % 4];
  const p = {
    plan: "推拉门" + i,
    rooms: [],
    furniture: [],
    walls: [
      {
        points: [
          { x: 0, y: 0 },
          { x: sizes(), y: 0 },
        ],
      },
    ],
    openings: [{ kind: "door", door_kind: "sliding", x: 1600, y: 0, width: 900, open: d }],
  };
  run("open boundaries", p, (expect) => {
    const ok = d >= 0 && d <= 1;
    const r = planFromJson(p);
    expect(valid(p) === ok && Boolean(r.source) === ok, "range", r.diagnostics);
    if (ok) expect(!compile(r.source).errors.length && r.source.includes("open " + d), "endpoint", r.source);
    else
      expect(
        r.diagnostics.some((e) => e.message.includes("/openings/0/open:")),
        "path",
        r.diagnostics,
      );
  });
}
for (const n of [124, 125, 126, 1000, 10000]) {
  const p = { plan: "错误", walls: [], openings: [], furniture: [], rooms: Array.from({ length: n }, () => ({})) };
  run("diagnostic cap", p, (expect) => {
    const r = planFromJson(p),
      c = codes(r.diagnostics);
    expect(
      !r.source && c.length === Math.min(501, n * 4) && (c.at(-1) === "E_DIAGNOSTIC_LIMIT") === n * 4 > 500,
      "cap",
      [n, c.length, c.at(-1)],
    );
  });
}

for (let i = 0; i < 128; i++) {
  const turn = (i % 4) * 90;
  const w = sizes(),
    h = sizes();
  const input = `plan "转向${i}" {
walls from rooms exterior 200 partition 100
room id=r at (0,0) size ${w}x${h}
furniture id=f wc in r anchor bottom size 400x700 rotate ${turn}
}`;
  single("bottom anchor", input, (expect, j) => {
    expect(same(rect(j.furniture[0]), [w / 2 - 200, h - 700, 400, 700]), "anchor position", j.furniture[0]);
  });
}
for (let i = 0; i < 96; i++) {
  const grid = [50, 100, 200][i % 3];
  const length = sizes();
  const input = `plan "贴墙${i}" {
grid ${grid}
wall id=w exterior thickness 200 { (0,0) (${length},0) }
furniture id=m mirror against wall w offset 1600 side left
}`;
  single(
    "mirror grid " + grid,
    input,
    (expect, j) => {
      const f = j.furniture[0];
      expect(
        f.width === grid * Math.floor(900 / grid + 0.5) && f.height === grid * Math.floor(50 / grid + 0.5),
        "snap",
        f,
      );
    },
    grid === 50 ? [] : ["snap warnings"],
  );
}
for (let i = 0; i < 96; i++) {
  const w = sizes(),
    turn = next(4),
    m = pick(["x", "y"]);
  const input = `plan "变体${i}" {
component c(w) {
walls from rooms exterior 200 partition 100
room id=r at (0,0) size w x 3000 label ""
window id=v on r.top at center width 800
}
place c(${w}) as a at (0,0)
place c(${w + 400}) as b at (16000,0) rotate ${turn * 90} mirror ${m}
}`;
  single(
    "two arguments",
    input,
    (expect, j) => {
      expect(j.components[0].variants?.length === 1 && j.instances[1].variant === 1, "variant", j.instances);
      expect(same(rect(j.rooms[1]), box(0, 0, w + 400, 3000, [16000, 0, turn, m])), "variant rectangle", j.rooms[1]);
    },
    ["component arguments"],
  );
}
console.log("seed", seed, "unique inputs", seen.size);
for (const [key, v] of summary) console.log(key, JSON.stringify(v));
