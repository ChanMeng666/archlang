// The predictions come from the two references and the printed fixture tables.
import { compile, describe, planToJson } from "../dist/index.js";
import { read } from "./docs.mjs";
import { isDeepStrictEqual as same } from "node:util";
let seed = 38;
const queue = [];
const add = (group, body, want = true, measure) => queue.push({ group, body, want, measure });
const src = (b) => 'plan "P" { ' + b + " }";
const room = "room id=a at (0,0) size 4000x4000";
const wall = "wall id=w exterior thickness 200 { (0,0) (8000,0) } ";
const shell = "wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close } ";
const box = (f) => [f?.width, f?.height];
let rows = 0,
  names = 0;
for (const row of read("docs/furniture.md").split("\n")) {
  const c = row.split("|").map((s) => s.trim());
  if (!c[2]?.includes("public/catalogue/") || !c[1]?.startsWith("\x60")) continue;
  rows++;
  const dim = c[4]
    .match(/(\d+) × (\d+)/)
    ?.slice(1)
    .map(Number);
  for (const [, kind] of c[1].matchAll(/\x60([^\x60]+)\x60/g)) {
    names++;
    for (const [prefix, place, expected] of [
      ["", "at (0,0)", dim],
      ["", "at (0,0) rotate 90", dim?.slice().reverse()],
      [room + " ", "in a centered", dim],
      [wall, "against wall w side left", dim],
      [room + " ", "against a.top", dim],
      ["", "at (0,0) size 800x600 rotate 90", [800, 600]],
    ]) {
      add(
        "fixture",
        prefix + "furniture " + kind + " " + place,
        expected ?? "E_FURN_SIZE",
        expected ? (j) => box(j.furniture[0]) : undefined,
      );
    }
  }
}
for (const [x, n] of Object.entries({
  3: 3,
  "3mm": 3,
  "3cm": 30,
  "3m": 3000,
  "3.5m": 3500,
  "40cm": 400,
  "3.333m": 3333,
  "0.0005m": 0.5,
  "12ft": 3658,
  "6in": 152,
  "12ft6in": 3810,
  "1in": 25,
  "1ft1in": 330,
  "0.5in": 13,
  "3 * 1in": 75,
  "3in": 76,
  "-1in": -25,
  "-0.5in": -13,
  "2.5in": 64,
  "-2.5in": -64,
}))
  add("units", "room at (" + x + ",0) size 1mx1m", n, (j) => j.rooms[0].x);
for (const [s, x] of [
  ["3mx4m", [3000, 4000]],
  ["3.5mx4200", [3500, 4200]],
  ["30cmx40cm", [300, 400]],
  ["12ftx6in", [3658, 152]],
])
  add("units", "room at (0,0) size " + s, x, (j) => box(j.rooms[0]));
for (const x of ["3 m", "3meters", "3m²"]) add("units", "room at (" + x + ",0) size 1mx1m", false);
for (const x of [0, 24, 25, 26, 74, 75, 76])
  add(
    "grid",
    "grid 50 room at (" + x + ",-" + x + ") size 1mx1m",
    [Math.round(x / 50) * 50, 0 - Math.round(x / 50) * 50],
    (j) => [j.rooms[0].x || 0, j.rooms[0].y || 0],
  );
for (const b of ["", "units mm ", "grid 0 "])
  add("grid", b + "room at (17,0) size 1mx1m", ["mm", 17], (j) => [j.units, j.rooms[0].x]);
for (const [b, pass] of [
  ["units cm", false],
  ["site {}", "E_SITE_NO_STREET"],
  ["site { street west } site { street east }", "E_SITE_DUP"],
  ["site { datum 500 }", false],
  ["level 1 {} level 1 {}", false],
  ["level 1.5 {}", false],
  ["let x = if true { 3 }", false],
  ["let a = b let b = 1", false],
  ["grid 33554433", "E_OUT_OF_RANGE"],
])
  add("settings", b + " " + room, pass);
add("site", "site { street east } " + room, ["E", "W", "S", "north"], (_, d) => [
  d.site.street,
  d.site.back,
  d.site.equator_side,
  d.site.hemisphere,
]);
for (const b of ["hemisphere south", "ground 0", 'datum 10 "A"'])
  add("site", "site { " + b + " } " + room, false, (_, d) => Object.hasOwn(d, "site"));
for (const [paper, x] of [
  ["A0", 28220],
  ["A4", 112977],
])
  for (const n of [x, x + 1, 0])
    add(
      "physical",
      "paper " + paper + " scale 1:" + n + " " + room,
      n === x ? true : n ? "E_OUT_OF_RANGE" : "E_NON_FINITE",
    );
for (const [x, n] of [
  [-33554432, 67108864],
  [-33554433, 20],
  [33554431, 1],
  [33554432, 1],
])
  add(
    "model",
    "room at (" + x + ",0) size " + n + "x1000",
    x >= -33554432 && x + n <= 33554432 ? true : "E_OUT_OF_RANGE",
  );
for (const v of [0, 1, 45, 89, 90])
  add(
    "roof",
    shell.replaceAll("5000", "2000") + "roof overhang 400 ridge x pitch " + v + " eaves 1250 ceiling 1100",
    v === 0 || v === 90 ? "E_ROOF_PITCH" : true,
  );
for (const [k, allowed] of Object.entries({
  hinged: "hinge swing",
  double: "swing",
  sliding: "slide open",
  pocket: "slide open",
  glazed_sliding: "slide open",
  barn: "slide swing open",
  bifold: "slide swing open",
  garage: "lift",
})) {
  const door = wall + "door " + k + " on w at center width 1200 ";
  for (const clause of ["hinge right", "swing out", "slide right", "open 0.3", "lift vertical"])
    add("door", door + clause, allowed.split(" ").includes(clause.split(" ")[0]) ? true : "E_DOOR_KIND_CLAUSE");
  if (allowed.includes("open"))
    for (const ratio of [-0.01, 0, 1, 1.01]) add("door", door + "open " + ratio, ratio >= 0 && ratio <= 1);
}
for (const k of ["", "casement", "tilt_turn", "tilt", "sliding", "fixed"]) {
  const w = wall + "window " + k + " on w at center width 900";
  add("window", w, true, (j) => !Object.hasOwn(j.openings[0], "hinge"));
  add("window", w + " hinge right", ["casement", "tilt_turn"].includes(k) ? true : "E_WINDOW_KIND_CLAUSE");
}
const high = wall.replace("200 {", "200 height 2800 {");
add(
  "height",
  high + "door on w at 1000 width 900 window on w at 4000 width 900 opening on w at 6000 width 900",
  [3000, "left", "in", 2100, 900, 2100, 2800],
  (j, d) => [
    d.heights.storey_height,
    j.openings[0].hinge,
    j.openings[0].swing,
    d.doors[0].head,
    d.windows[0].sill,
    d.windows[0].head,
    d.openings[0].head,
  ],
);
const tall = wall.replace("200 {", "200 height 100000 {");
for (const n of [-1, 0, 1, 100000, 100001]) {
  for (const b of [
    "height " + n + " " + room,
    wall.replace("200 {", "200 height " + n + " {"),
    "level 1 height " + n + " { " + room + " }",
    tall + "door on w at center width 900 head " + n,
    tall + "opening on w at center width 900 head " + n,
    tall + "window on w at center width 900 sill 0 head " + n,
  ])
    add("height", b, n > 0 && n <= 100000 ? true : "E_HEIGHT_RANGE");
}
for (const n of [-1, 0, 2099, 2100, 2101])
  add(
    "height",
    wall + "window on w at center width 900 sill " + n,
    n < 0 ? "E_HEIGHT_RANGE" : n >= 2100 ? "E_SILL_ABOVE_HEAD" : true,
  );
for (const k of ["stair", "escalator", "elevator"])
  for (const dir of ["", " dir up", " dir down"])
    add("vertical", k + " at (0,0) size 1200x4000" + dir, k === "elevator" ? !dir : !!dir);
for (const n of [0, 1, 1200, 1201])
  add("vertical", "stair at (0,0) size 1200x4000 dir up width " + n, n > 0 && n <= 1200);
for (const [a, b] of [
  [room, "units mm grid 0 " + room],
  ["paper A4 " + room, "paper A4 landscape " + room],
  ["dims auto " + shell, "dims auto all " + shell],
  ["dim (0,0)->(3000,0)", "dim (0,0)->(3000,0) offset 300"],
  ["fence { (0,0) (3000,0) }", "fence picket { (0,0) (3000,0) }"],
  [wall, wall.replace("200 {", "200 material poche {")],
  [wall, wall.replace("200 {", "200 material poche scale 1 angle 0 {")],
  [room, room + " route ped (0,0) (7000,5000)"],
  [room + " room right-of a size 2000x2000", room + " room right-of a align top gap 0 size 2000x2000"],
  [room + " room below a size 2000x2000", room + " room below a align left gap 0 size 2000x2000"],
  [room + " furniture wc in a anchor left", room + " furniture wc in a anchor left inset 0"],
  [wall + "furniture wc against wall w side left", wall + "furniture wc against wall w offset 4000 side left"],
  ["stair at (0,0) size 1200x4000 dir up", "stair at (0,0) size 1200x4000 dir up width 1200"],
  [wall + "door on w at center width 900", wall + "door hinged on w at center width 900 hinge left swing in"],
  ...["sliding", "pocket", "glazed_sliding", "barn", "bifold"].map((k) => {
    const d = wall + "door " + k + " on w at center width 1200";
    return [d, d + " slide left open 0.5"];
  }),
]) {
  add("svg-default", a, true, (_j, _d, r) => {
    const control = compile(src(b));
    return !!control.svg && r.svg === control.svg;
  });
}
for (const [i, w] of [
  [1.9, 3500],
  [-0.9, 3000],
  [2.9, 4000],
  [-1, null],
  [3, null],
]) {
  add(
    "index",
    "let widths = [3000,3500,4000] room at (0,0) size widths[" + i + "] x 4000",
    w ?? false,
    w ? (j) => j.rooms[0].width : undefined,
  );
}
add("index", "for i in 0..3 { column at (i * 1000,0) size 300x300 }", 3, (j) => j.columns?.length);
for (const option of ["slab", "clear"])
  for (const n of [-1, 0, 1, 100000, 100001])
    add("datum", "level 1 " + option + " " + n + " { " + room + " }", n > 0 && n <= 100000 ? true : "E_HEIGHT_RANGE");
for (const grade of ["", "hard", "soft", "advisory"]) {
  add("keep", room + " keep fixed a.left at 0 " + grade, grade || "hard", (_, d) => d.keeps[0].grade);
  add(
    "keep",
    "site { boundary (-500,-500) (5000,-500) (5000,5000) (-500,5000) } " +
      room +
      " walls from rooms exterior 200 partition 100 keep site coverage max 80% " +
      grade,
    grade || "advisory",
    (_, d) => d.keeps[0].grade,
  );
}
for (const [stmt, ok] of [
  ["room at (0,0)", false],
  ["room size 3000x3000", false],
  ["room at (0,0) clear 3000x3000", false],
  ["room at (0,0) clear 3000x3000 walls from rooms exterior 200 partition 100", true],
  ["wall exterior { (0,0) (3000,0) }", false],
  ["fence { (0,0) }", false],
  ["column at (0,0)", false],
  ["void at (0,0)", false],
  ["door at (0,0)", false],
  ["window at (0,0)", false],
  ["opening at (0,0)", false],
  ["window on w width 900", false],
  ["window at (300,0) width 600", true],
  ["wall exterior thickness 200 { (0,0) arc (1000,0) radius 499 }", "E_ARC_RADIUS"],
  ["wall exterior thickness 200 { (0,0) arc (1000,0) radius 500 }", true],
])
  add("required", wall + stmt, ok);
for (const tail of ["as unit at (0,0)", "as unit", "at (0,0)", ""])
  add("place", "component unit() { " + room + " } place unit() " + tail, tail === "as unit at (0,0)");
for (const side of ["left", "right"])
  add("wall-side", wall + "furniture wc against wall w side " + side, [3800, side === "left" ? 100 : -800], (j) => [
    j.furniture[0].x,
    j.furniture[0].y,
  ]);
for (const x of [0, 50, 100])
  add("position", wall + "window on w at " + x + "% width 900", x * 80, (j) => j.openings[0].x);
for (const mat of ["poche", "concrete", "brick", "insulation", "tile", "none", "unknown"])
  add("material", wall.replace("200 {", "200 material " + mat + " {"), mat === "unknown", (_j, _d, r) =>
    r.diagnostics.some((d) => d.code === "W_UNKNOWN_MATERIAL"),
  );
for (const use of [
  "living",
  "kitchen",
  "dining",
  "bedroom",
  "bath",
  "wc",
  "hall",
  "circulation",
  "storage",
  "utility",
  "office",
  "entry",
  "garage",
])
  add("uses", room + " uses " + use, [use], (_, d) => d.rooms[0].uses);
for (const s of [
  "level 1 { " + room + " } level 2 { " + room + " }",
  "level -1 { " + room + " } level 0 { " + room + " }",
])
  add("level", s, 2, (_j, _d, r) => r.pages.length);
// Shuffle for repeatable execution order. Every row is executed.
for (let i = queue.length - 1; i > 0; i--) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const j = seed % (i + 1);
  [queue[i], queue[j]] = [queue[j], queue[i]];
}
let failed = 0;
const groups = {};
for (const { group, body, want, measure } of queue) {
  const s = src(body);
  const r = compile(s, { noCache: true });
  const errors = r.diagnostics.filter((d) => d.severity === "error").map((d) => d.code);
  const got = errors.length
    ? measure
      ? errors
      : want === false
        ? false
        : errors.includes(want)
          ? want
          : errors
    : measure
      ? measure(planToJson(s).json, group === "fixture" ? null : describe(s), r)
      : true;
  groups[group] = (groups[group] ?? 0) + 1;
  if (!same(got, want)) failed++;
  if (!same(got, want) || process.argv.includes("--all"))
    console.log(JSON.stringify({ group, body, want, got, errors }));
}
console.error({ rows, names, groups, cases: queue.length, failed });
if (failed) process.exitCode = 1;
