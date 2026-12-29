// Run from the repository root after npm run build. No network, writes or external packages.
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { compile, describe, lint } from "../dist/index.js";

const cases = new Map();
const sources = new Set();
const plan = (body) => 'plan "P" {\n  units mm\n  ' + body.split("\n").join("\n  ") + "\n}\n";
function add(name, source, read, want, issue, rejected = false) {
  assert(!cases.has(name) && !sources.has(source), "Duplicate " + name);
  sources.add(source);
  cases.set(name, { source, read, want, issue, rejected });
}

const yard = (more) =>
  plan(`wall id=w exterior thickness 200 { (0,0) (4000,0) }
room id=r at (0,-3000) size 4000x3000
door id=d on w at 2000 width 900
outdoor id=a lawn at (0,0) size 4000x3000
outdoor paving at (0,3000) size 4000x1000
${more}`);
const fence = "fence { (0,0) (0,3000) (4000,3000) (4000,0) }";
const split = (n) => "fence { (0,0) (0,3000) (1800,3000) }\nfence { (" + (1800 + n) + ",3000) (4000,3000) (4000,0) }";
const patch = "at (1800,2600) size 500x800";
function access(d, _svg, warnings) {
  const e = d.access.edges[0];
  return [e.exterior, e.closedGround ?? null, d.access.entrances, warnings.includes("W_NO_ENTRANCE")];
}
const open = [true, null, ["d"], false];
const closed = [false, "a", [], true];
add("sealed", yard(fence), access, closed);
for (const y of [1798, 1799, 2400, 2998, 2999, 3000, 3001, 3002]) {
  add(
    "gate-" + y,
    yard(fence + "\nfurniture garden_gate at (1400," + y + ") size 1200x1200"),
    access,
    Math.abs(y - 3000) <= 1 ? open : closed,
    "F1",
  );
}
for (const gap of [500, 599, 600, 601]) add("gap-" + gap, yard(split(gap)), access, gap < 600 ? closed : open);
for (const layers of ["water", "deck", "water deck", "deck water"]) {
  const more = layers
    .split(" ")
    .map((k) => "\noutdoor " + k + " " + patch)
    .join("");
  add(layers.replace(" ", "-"), yard(split(500) + more), access, closed, "F2");
}

const court = (cover) =>
  plan(`schedule outdoor
room polygon (0,0) (5000,0) (5000,1000) (1000,1000) (1000,4000) (5000,4000) (5000,5000) (0,5000)
room at (4000,1000) size 1000x3000
${cover}
walls from rooms exterior 200 partition 100`);
const halfA = "outdoor id=a deck polygon (1000,1000) (4000,1000) (1000,4000)";
const halfB = "outdoor id=b water polygon (1000,4000) (4000,1000) (4000,4000)";
const cover = "outdoor id=a deck at (1000,1000) size 3000x3000";
function tiling(d, svg) {
  if (!d.ok) return d.diagnostics.map((x) => x.code);
  return [
    d.totals.floor_area_m2,
    d.totals.outdoor_area_m2,
    d.schedule_outdoor.map((o) => o.area_m2),
    /TOTAL<\/text>/.test(svg),
  ];
}
add("court", court(cover), tiling, [16, 9, [9], true]);
add("triangles", plan("schedule outdoor\n" + halfA + "\n" + halfB), tiling, [0, 9, [4.5, 4.5], true]);
add("court-split", court(halfA + "\n" + halfB), tiling, [16, 9, [4.5, 4.5], true], "F3", true);
add("court-short", court(cover.replace("3000x", "2999x")), tiling, ["E_ROOMS_NOT_TILING"], null, true);
add("court-overlap", court(cover + "\noutdoor id=b water at (2000,2000) size 1000x1000"), tiling, [
  16,
  10,
  [9, 1],
  true,
]);

const labels = (svg) => [...svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
const areaRead = (d, svg) => {
  const ts = labels(svg);
  return [
    d.outdoor[0].area_m2,
    d.totals.outdoor_area_m2,
    d.schedule_outdoor[0].area_m2,
    ts[ts.indexOf("TOTAL") - 1],
    ts[ts.indexOf("TOTAL") + 1],
    ts.find((t) => t.endsWith(" m²")),
  ];
};
for (const [id, w, h, y] of [
  ["row", 3125, 10256, 0],
  ["stamp", 1000, 19500, 1002],
]) {
  // Quantities in tenths of a mm. No binary fractional product is used for expectations.
  const tenths = w * h;
  const a = Math.floor((tenths + 50000) / 100000) / 100;
  const stamp = Math.floor((tenths + 500000) / 1000000) / 10;
  const want = [a, a, a, a.toFixed(2), a.toFixed(2), stamp.toFixed(1) + " m²"];
  for (const [type, shape] of [
    ["rect", `at (0,${y / 10}) size ${w}x${h / 10}`],
    ["ring", `polygon (0,${y / 10}) (${w},${y / 10}) (${w},${(y + h) / 10}) (0,${(y + h) / 10})`],
  ]) {
    add(id + "-" + type, plan(`schedule outdoor\noutdoor paving ${shape} label "A"`), areaRead, want, "F4");
  }
}

for (const t of [0, 100, 499, 500, 600]) {
  const far = t ? "\nwall partition thickness " + t + " { (9000,0) (10000,0) }" : "";
  add(
    "reach-" + t,
    plan(
      "wall id=w exterior thickness 100 { (0,0) (4000,0) }\ndoor on w at 2000 width 900\noutdoor balcony at (0,500) size 4000x1500" +
        far,
    ),
    (_d, _svg, codes) => codes.filter((x) => x === "W_BALCONY_NO_DOOR"),
    ["W_BALCONY_NO_DOOR"],
    "F5",
  );
}

const [arg, id] = process.argv.slice(2);
if (arg === "--arch") {
  assert(cases.has(id), "No such plan " + id);
  process.stdout.write(cases.get(id).source);
} else {
  const selected = arg ? [[arg, cases.get(arg)]] : [...cases];
  const failures = {};
  for (const [name, entry] of selected) {
    assert(entry, "No such plan " + name);
    const { source, read, want, issue, rejected } = entry;
    const d = describe(source);
    const c = compile(source);
    assert.equal(d.ok, !rejected, name + " " + JSON.stringify(d.diagnostics));
    assert.equal(Boolean(c.svg), !rejected, name + " " + JSON.stringify(c.diagnostics));
    const warnings = lint(source).map((x) => x.code);
    const got = read(d, c.svg, warnings, c);
    const mismatch = !isDeepStrictEqual(got, want);
    if (arg || mismatch) console.log(name, JSON.stringify(got), "expected", JSON.stringify(want));
    if (mismatch) {
      assert(issue, "Unexpected control failure " + name);
      failures[issue] = (failures[issue] ?? 0) + 1;
    }
  }
  const count = Object.values(failures).reduce((a, b) => a + b, 0);
  console.log(JSON.stringify({ plans: selected.length, affected: count, failures }));
}
