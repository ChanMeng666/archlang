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
function access(d, svg, warnings) {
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
