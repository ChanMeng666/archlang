// Run from the root with node report/sweep.mjs. Add a case number to print just that input.
import { isDeepStrictEqual } from "node:util";
import { describe, describeLevel, compile } from "../dist/index.js";
import { area, rect, vertices, strip, net, pair, cents, cell } from "./oracle.mjs";

let state = 0x03c0ffee;
function rand(n) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return Math.floor((state * n) / 4294967296);
}
const label = (i) => ["卧室", "", "北厅", "Study"][i % 4];
const row = (id, gross, clear, name = "", zone) => ({ id, name: name || id, a: cents(gross), n: cents(clear), zone });
const poly = (id, p, name) => "room id=" + id + " polygon " + vertices(p) + ' label "' + name + '"';
const wall = ([a, b, t]) => "wall partition thickness " + t + " { " + vertices([a, b]) + " }";
const sum = (rows, k) => rows.reduce((s, r) => s + r[k], 0);
const source = (b) => 'plan "审查" {\nschedule rooms\n' + b + "\n}";
const totals = (rows) => [sum(rows, "a"), sum(rows, "n")];
const texts = (c) => [...c.svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
const counts = new Map(),
  seen = new Set();
let index = 0,
  checks = 0,
  bad = 0,
  drawn = 0,
  calls = 0,
  th = 0;
const requested = Number(process.argv[2]);
function run(kind, b, expected, extra = {}) {
  index++;
  const src = source(b);
  if (requested && requested !== index) return;
  if (seen.has(src)) throw Error("Duplicate source " + index);
  seen.add(src);
  const stats = counts.get(kind) ?? { inputs: 0, mismatches: 0 };
  stats.inputs++;
  counts.set(kind, stats);
  const failures = [];
  function eq(key, actual, want) {
    checks++;
    if (!isDeepStrictEqual(actual, want)) failures.push({ key, actual, want });
  }
  function level(d, spec, tag) {
    const { rows, total = totals(rows), gia } = spec;
    eq(
      tag + " counts",
      [d.totals.rooms, d.totals.doors, d.totals.windows],
      [rows.length, spec.doors ?? 0, spec.windows ?? 0],
    );
    eq(
      tag + " rooms",
      d.rooms.map((r) => [r.id, r.area_m2, r.net_area_m2]),
      rows.map((r) => [r.id, r.a / 100, r.n / 100]),
    );
    eq(
      tag + " totals",
      [d.totals.floor_area_m2, d.totals.net_floor_area_m2],
      total.map((v) => v / 100),
    );
    if (gia !== undefined) eq(tag + " GIA", d.totals.gross_internal_area_m2, gia / 100);
    eq(
      tag + " schedule",
      d.schedule,
      (spec.ordered ?? rows).map((r, i) => ({
        no: String(i + 1).padStart(Math.max(2, String(rows.length).length), "0"),
        id: r.id,
        name: r.name,
        area_m2: r.a / 100,
        net_area_m2: r.n / 100,
        ...(r.zone ? { zone: r.zone } : {}),
      })),
    );
    if (spec.surfaces) {
      eq("outdoor area", d.totals.outdoor_area_m2, spec.outdoorTotal / 100);
      eq("outdoor rows", d.schedule_outdoor, spec.surfaces);
    }
    if (spec.fixtures) eq("fixtures", d.schedule_fixtures, spec.fixtures);
    if (spec.zones)
      eq(
        "zones",
        d.zones?.map((z) => [z.path, z.room_count, z.floor_area_m2]),
        spec.zones,
      );
  }
  try {
    calls++;
    const d = describe(src);
    eq("ok", d.ok, true);
    eq("overlap pairs", d.diagnostics.filter((x) => x.code === "W_ROOM_OVERLAP").length, extra.overlaps ?? 0);
    if (!d.ok) failures.push(d.diagnostics.map((x) => x.code));
    else {
      level(d, expected, "top");
      if (extra.levels) {
        eq(
          "level order",
          d.levels?.map((l) => l.level),
          [1, 2],
        );
        extra.levels.forEach((s, i) => {
          level(d.levels[i], s, "level " + (i + 1));
          const selected = describeLevel(d, i + 1);
          level(selected, s, "selected " + (i + 1));
          eq("selected building total", selected.totals.floor_area_all_levels_m2, undefined);
        });
        eq(
          "building floor",
          d.totals.floor_area_all_levels_m2,
          extra.levels.reduce((s, l) => s + sum(l.rows, "a"), 0) / 100,
        );
        eq(
          "building GIA",
          d.totals.gross_internal_area_all_levels_m2,
          extra.levels.reduce((s, l) => s + l.gia, 0) / 100,
        );
      }
      // An independent output path. Expected text comes solely from the input model.
      drawn++;
      const c = compile(src, { noCache: true });
      eq(
        "compile",
        c.diagnostics.filter((x) => x.severity === "error").map((x) => x.code),
        [],
      );
      const t = texts(c);
      const a = t.indexOf("ROOM SCHEDULE") + 5;
      const cells = [];
      let no = 0;
      for (const group of expected.groups ?? [{ rows: expected.rows }]) {
        if (group.title) cells.push(group.title);
        for (const r of group.rows) cells.push(String(++no).padStart(2, "0"), r.name, cell(r.a), cell(r.n));
        if (group.title) cells.push("SUBTOTAL", ...(group.total ?? totals(group.rows)).map(cell));
      }
      cells.push("TOTAL", ...(expected.total ?? totals(expected.rows)).map(cell));
      eq("SVG room cells", t.slice(a, a + cells.length), cells);
      if (expected.groundCells) {
        const j = t.indexOf("OUTDOOR SCHEDULE") + 4;
        eq("SVG outdoor cells", t.slice(j, j + expected.groundCells.length), expected.groundCells);
      }
      if (expected.fixtureCells) {
        const j = t.indexOf("FIXTURE SCHEDULE") + 5;
        eq("SVG fixture cells", t.slice(j, j + expected.fixtureCells.length), expected.fixtureCells);
      }
    }
  } catch (e) {
    th++;
    failures.push(String(e.stack));
  }
  if (failures.length) {
    bad++;
    stats.mismatches++;
    stats.first ??= index;
  }
  if (requested) console.log(src, JSON.stringify(failures, null, 2));
  else if (failures.length) console.log(index, kind, JSON.stringify(failures[0]));
}

// A skewed quadrilateral. Two diagonals cross far from all ends.
// Rotate and reflect the authored source using a placed component, keeping local expectations.
const turns = [
  "",
  " rotate 90",
  " rotate 180",
  " rotate 270",
  " mirror x",
  " mirror y",
  " rotate 90 mirror x",
  " rotate 90 mirror y",
];
for (let i = 0; i < 480; i++) {
  const w = 3000 + rand(4000),
    h = 3000 + rand(4000),
    k = rand(1100) - 550;
  const p = [
    [0, 0],
    [w, k],
    [w - rand(500), h],
    [rand(500), h - rand(400)],
  ];
  const walls = [[[-1200, 100], [w + 1200, h - rand(400)], 90 + rand(200)]];
  if (i % 3) walls.push([[-1200, h], [w + 1200, rand(400)], 90 + rand(200)]);
  const bands = walls.map((args) => strip(...args));
  const floor = net(p, bands);
  run(
    "skew",
    `component unit() {
${poly("a", p, label(i))}
${walls.map(wall).join("\n")}
column at (1000,1000) size 300x300
}
place unit() as pod at (1200,-300) ${turns[i % 8]}`,
    { rows: [row("pod.a", area(p), floor, label(i), "pod")] },
  );
}

// Two overlapping convex rooms with a diagonal strip, alternately in the same or separate zones.
for (let i = 0; i < 400; i++) {
  const w = 3000 + rand(2000),
    h = 3000 + rand(2400),
    k = rand(400);
  const a = [
    [0, 0],
    [w, k],
    [w - 250, h],
    [0, h],
  ];
  const b = rect(700 + rand(1000), 800, w, h);
  const line = [[-1000, 500], [w + 2800, h + 300], 80 + rand(200)];
  const bands = [strip(...line)];
  const total = pair(a, b, bands).map(cents);
  const same = i % 2 === 0;
  const rows = [
    row("a", area(a), net(a, bands), label(i), "z"),
    row("b", area(b), net(b, bands), "", same ? "z" : undefined),
  ];
  const groups = same
    ? [{ rows, total, title: "东区" }]
    : [
        { rows: rows.slice(0, 1), title: "东区" },
        { rows: rows.slice(1), title: "(no zone)" },
      ];
  run(
    "overlap",
    `zone z "东区" {
${poly("a", a, label(i))}
${same ? "" : "}"}
${poly("b", b, "")}
${same ? "}" : ""}
${wall(line)}`,
    { rows, total, groups, zones: [["z", same ? 2 : 1, (same ? total[0] : rows[0].a) / 100]] },
    { overlaps: 1 },
  );
}

// Circular segment cut off by a line x = u on a disk. An equal-radius lens is two such caps.
function cap(r, u) {
  if (u >= r) return 0;
  if (u <= -r) return Math.PI * r * r;
  return r * r * Math.acos(u / r) - u * Math.sqrt(r * r - u * u);
}
for (let i = 0; i < 240; i++) {
  const r = 1500 + rand(5000),
    t = 2 * (30 + rand(150)),
    disk = Math.PI * r * r;
  const d = 100 + rand(r);
  run(
    "circle pair",
    `room id=a circle at (0,0) radius ${r}
room id=b circle at (${d},0) radius ${r}`,
    { rows: ["a", "b"].map((id) => row(id, disk, disk)), total: Array(2).fill(cents(2 * (disk - cap(r, d / 2)))) },
    { overlaps: 1 },
  );
  const x = i % 3 === 0 ? r + t / 2 : i % 3 === 1 ? r - t / 2 : rand(r);
  run(
    "circle strip",
    `room id=a circle at (0,0) radius ${r}
${wall([[x, -r - 500], [x, r + 500], t])}`,
    { rows: [row("a", disk, disk - cap(r, x - t / 2) + cap(r, x + t / 2))] },
  );
  const inner = Math.PI * (r - t / 2) ** 2;
  const arc = `(-${r},0) arc (${r},0) radius ${r} ccw`;
  run(
    "round shell",
    `room id=a circle at (0,0) radius ${r}
wall exterior thickness ${t} { ${arc} arc (-${r},0) radius ${r} ccw }
column at (0,0) size 200x300`,
    { rows: [row("a", disk, inner)], gia: cents(inner) },
  );
  const h = 800 + rand(3000);
  run(
    "arc edge",
    `component unit() {
room id=a polygon ${arc} (${r},-${h}) (-${r},-${h})
wall partition thickness ${t} { ${arc} }
}
place unit() as pod at (0,0) ${turns[i % 8]}`,
    { rows: [row("pod.a", disk / 2 + 2 * r * h, inner / 2 + 2 * r * h, "", "pod")] },
  );
}

// Exterior rectangle around four rooms, one inner exterior ring. A partition ring still
// takes floor from rooms, but contributes to the building's GIA.
for (let i = 0; i < 240; i++) {
  const w = 8000 + rand(2000),
    h = 8000 + rand(2000);
  const m = 2500,
    q = w - 2 * m,
    l = h - 2 * m,
    t = 200,
    f = t / 2;
  const shell = i % 2 ? "exterior" : "partition";
  const rows = ["a", "b"].map((id) => row(id, w * m, (w - t) * (m - f) - (q + t) * f));
  for (const id of ["c", "d"]) rows.push(row(id, m * l, (m - t) * l));
  const patio = cents(q * l);
  run(
    "courtyard",
    `schedule outdoor
room id=a at (0,0) size ${w}x${m}
room id=b at (0,${h - m}) size ${w}x${m}
room id=c at (0,${m}) size ${m}x${l}
room id=d at (${w - m},${m}) size ${m}x${l}
wall exterior thickness 200 { ${vertices(rect(0, 0, w, h))} close }
wall ${shell} thickness 200 { ${vertices(rect(m, m, q, l))} close }
outdoor id=yard patio polygon ${vertices(rect(m, m, q, l))} label "天井"
outdoor lawn at (0,${h + 500}) size 2000x1000`,
    {
      rows,
      gia: cents((w - t) * (h - t) - (i % 2 ? (q + t) * (l + t) : 0)),
      surfaces: [{ id: "yard", name: "天井", kind: "patio", area_m2: patio / 100 }],
      outdoorTotal: patio + 200,
      groundCells: ["天井", "patio", cell(patio), "TOTAL", cell(patio)],
    },
  );
}

// Repeated instance, explicit group vs loose group, shared labels, family aliases and blank labels.
for (let i = 0; i < 160; i++) {
  const w = 2500 + rand(1000),
    h = 3000 + rand(1000),
    clear = w * (h - 50);
  const rows = [row("east.a", w * h, clear, "卧室", "east"), row("west.a", w * h, clear, "卧室", "z.west")];
  const groups = [
    { title: "西区", rows: [rows[1]] },
    { title: "(no zone)", rows: [rows[0]] },
  ];
  run(
    "two placements",
    `schedule fixtures
schedule outdoor
component unit() {
room id=a at (0,0) size ${w}x${h} label "卧室"
wall partition thickness 100 { (0,0) (${w},0) }
furniture wc in a centered
furniture toilet in a centered label ""
outdoor id=p patio at (500,${h}) size 500x1000 label ""
}
place unit() as east at (12000,0) ${turns[i % 8]}
zone z "西区" { place unit() as west at (0,0) }`,
    {
      rows,
      groups,
      ordered: [rows[1], rows[0]],
      outdoorTotal: 100,
      zones: ["east", "z", "z.west"].map((z) => [z, 1, rows[0].a / 100]),
      surfaces: ["west", "east"].map((id) => ({
        id: id + ".p",
        name: id + ".p",
        kind: "patio",
        area_m2: 0.5,
        zone: id === "west" ? "z.west" : "east",
      })),
      fixtures: rows.map((r) => ({ room: r.id, family: "wc", count: 2 })),
      fixtureCells: ["卧室 (east.a)", "wc", "-", "2", "卧室 (west.a)", "wc", "-", "2", "TOTAL", "4"],
    },
  );
}

// Level declaration order differs from elevation order. The doors and windows do not cut net bands.
for (let i = 0; i < 160; i++) {
  const parts = [1, 2].map((j) => {
    const w = 3500 + rand(3000),
      h = 3500 + rand(3000),
      t = j * 100;
    const inside = (w - t) * (h - t);
    return {
      code: `level ${j} {
room id=a at (0,0) size ${w}x${h} label "${label(i + j)}"
wall id=s exterior thickness ${t} { ${vertices(rect(0, 0, w, h))} close }
${j === 1 ? "door at (1500,0) width 850 wall s" : "window at (1500,0) width 1200 wall s"}
}`,
      rows: [row("a", w * h, inside, label(i + j))],
      gia: cents(inside),
      doors: 2 - j,
      windows: j - 1,
    };
  });
  run("two levels", parts[1].code + "\n" + parts[0].code, parts[0], { levels: parts });
}

// Exact 1 mm and adjacent 0.001 mm overlap depths. Work in thousandths of a mm.
for (let i = 0; i < 120; i++) {
  const x = 100 * ((i % 10) + 1),
    w = 4000000 + x;
  const depth = [999, 1000, 1001][Math.floor(i / 10) % 3],
    h = 12000 + 2000 * Math.floor(i / 30);
  const b = x + w - depth;
  const rows = [row("a", (w * h) / 1000, (w * h) / 1000), row("b", 4000 * h, 4000 * h)];
  const union = cents(((w + 4000000 - depth) * h) / 1000);
  run(
    "1 mm",
    `room id=a at (${x / 1000},0) size ${w / 1000}x${h}
room id=b at (${b / 1000},0) size 4000x${h}`,
    { rows, total: depth > 1000 ? [union, union] : totals(rows) },
    { overlaps: +(depth > 1000) },
  );
}
for (let i = 0; i < 150; i++) {
  const h = 1005 + i * 10;
  run("0.005 m²", "room id=a at (0,0) size 1000x" + h, { rows: [row("a", h * 1000, h * 1000)] });
}
for (let i = 0; i < 20; i++) {
  const x = 33000000,
    w = 1005 + 10 * i,
    p = rect(x, x, w + 0.001, 999.999);
  const exact = ((1000 * w + 1) * 999999) / 1000000;
  run("translated", poly("a", p, ""), { rows: [row("a", exact, exact)] });
}
for (const gap of [0, 0.001, 0.005, 0.01, 0.014, 0.015, 0.016, 0.02, 0.1, 1]) {
  const p = rect(0, 0, 4000, 4000),
    line = [[0, 4050 - gap], [4000, 4050 - gap], 100];
  run("thin strip", "room id=a at (0,0) size 4000x4000\n" + wall(line), {
    rows: [row("a", area(p), net(p, [strip(...line)]))],
  });
}
for (let k = 0; k <= 12; k++) {
  const p = [
    [0, 0],
    [4000, k],
    [4000, 4000 + k],
    [0, 4000],
  ];
  const line = [[0, 3950], [4000, 3950 + k], 100];
  for (const turn of turns)
    run(
      "parallel",
      `component unit() {
${poly("a", p, "")}
${wall(line)}
}
place unit() as pod at (0,0) ${turn}`,
      { rows: [row("pod.a", area(p), net(p, [strip(...line)]), "", "pod")] },
    );
}

// True-circle overlap cut by a standing annulus. All distances are chosen for
// two proper intersections at each of the three radii.
function lens(r, s, d) {
  const x = (d * d + r * r - s * s) / (2 * d);
  return cap(r, x) + cap(s, d - x);
}
for (let i = 0; i < 320; i++) {
  const r = 2000 + rand(5000),
    s = 1300 + rand(1500),
    d = r + rand(1000) - 500;
  const t = 2 * (50 + rand(150)),
    inner = r - t / 2,
    outer = r + t / 2;
  const a = Math.PI * r * r,
    b = Math.PI * s * s,
    clear = Math.PI * inner * inner;
  const outside = b - lens(outer, s, d);
  run(
    "annulus union",
    `room id=a circle at (0,0) radius ${r}
room id=b circle at (${d},0) radius ${s}
wall partition thickness ${t} { (-${r},0) arc (${r},0) radius ${r} ccw arc (-${r},0) radius ${r} ccw }`,
    {
      rows: [row("a", a, clear), row("b", b, outside + lens(inner, s, d))],
      total: [cents(a + b - lens(r, s, d)), cents(clear + outside)],
    },
    { overlaps: 1 },
  );
}

// Exact 100 mm tiles. Count a tile once for the floor and once for each group owning it.
// All rectangles share the middle of the plan. Some are duplicated deliberately.
for (let i = 0; i < 220; i++) {
  const z = ["东区", "西区"];
  const boxes = Array.from({ length: 4 + rand(5) }, () => [rand(22), rand(18), 30 + rand(25), 26 + rand(20)]);
  if (i % 2) boxes[1] = boxes[0];
  function tally(indices) {
    let a = 0,
      n = 0;
    for (let x = 0; x < 55; x++)
      for (let y = 0; y < 46; y++) {
        if (
          !indices.some((j) => {
            const [x0, y0, x1, y1] = boxes[j];
            return x0 <= x && x < x1 && y0 <= y && y < y1;
          })
        )
          continue;
        a++;
        if (x !== 25 && x !== 26 && y !== 20 && y !== 21) n++;
      }
    return [a, n];
  }
  const code = [],
    rows = [],
    groups = [],
    zones = [];
  for (const g of [0, 1]) {
    const members = boxes.map((_, j) => j).filter((j) => j % 2 === g);
    code.push("zone z" + g + ' "' + z[g] + '" {');
    const subset = [];
    for (const j of members) {
      const [x, y, u, v] = boxes[j];
      code.push(`room id=r${j} at (${100 * x},${100 * y}) size ${100 * (u - x)}x${100 * (v - y)}`);
      const [a, n] = tally([j]);
      subset.push(row("r" + j, a * 10000, n * 10000, "", "z" + g));
    }
    code.push("}");
    const total = tally(members);
    groups.push({ title: z[g], rows: subset, total });
    zones.push(["z" + g, members.length, total[0] / 100]);
    rows.push(...subset);
  }
  code.push(
    "wall partition thickness 200 { (2600,-500) (2600,5000) }",
    "wall partition thickness 200 { (-500,2100) (6000,2100) }",
    "wall partition thickness 100 status demolish { (0,1000) (6000,1000) }",
  );
  run(
    "tile union",
    code.join("\n"),
    { rows, groups, zones, total: tally([...boxes.keys()]) },
    { overlaps: (boxes.length * (boxes.length - 1)) / 2 },
  );
}

// A courtyard ring derived by walls from rooms. Centrelines and wall faces lie on a 50 mm grid.
for (let i = 0; i < 96; i++) {
  const w = 8000 + (i % 12) * 200,
    h = 8000 + Math.floor(i / 12) * 200;
  const q = w - 5000,
    l = h - 5000;
  const top = (w - 200) * 2400 - (q + 200) * 100 - 2 * 2300 * 50;
  const rows = [
    row("a", w * 2500, top),
    row("b", w * 2500, top),
    row("c", 2500 * l, 2300 * (l - 100)),
    row("d", 2500 * l, 2300 * (l - 100)),
  ];
  run(
    "derived court",
    `room id=a at (0,0) size ${w}x2500
room id=b at (0,${h - 2500}) size ${w}x2500
room id=c at (0,2500) size 2500x${l}
room id=d at (${w - 2500},2500) size 2500x${l}
outdoor id=yard patio at (2500,2500) size ${q}x${l}
walls from rooms exterior 200 partition 100`,
    { rows, gia: cents((w - 200) * (h - 200) - (q + 200) * (l + 200)) },
  );
}

for (const gap of [0, 0.001, 0.005, 0.01, 0.014, 0.015, 0.016, 0.02, 0.1, 1]) {
  const r = 2050 - gap;
  const floor = (radius) => 4000000 + (Math.PI * radius * radius) / 2;
  run(
    "thin arc",
    `room id=a polygon (-2000,0) arc (2000,0) radius 2000 ccw (2000,-1000) (-2000,-1000)
wall partition thickness 100 { (-${r},0) arc (${r},0) radius ${r} ccw }`,
    { rows: [row("a", floor(2000), floor(2000 - gap))] },
  );
}
if (!seen.size) throw Error("No such case");
console.log("Peak RSS (KiB, Linux)", process.resourceUsage().maxRSS);
console.table(Object.fromEntries(counts));
console.log({
  distinct: seen.size,
  describeCalls: calls,
  compileCalls: drawn,
  checks,
  mismatchingInputs: bad,
  caught: th,
});
