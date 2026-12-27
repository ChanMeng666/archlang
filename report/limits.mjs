// A bounded set of positive and negative controls. No temp files or test runner.
import assert from "node:assert/strict";
import { compile, describe, toDxf } from "../dist/index.js";

function exportPlan(body, error) {
  const src = 'plan "p" { ' + body + " }";
  const c = compile(src);
  assert.deepEqual(
    c.diagnostics.map((d) => d.code),
    error ? [error] : [],
  );
  if (error) {
    assert(!c.scene);
    return;
  }
  const dxf = toDxf(c.scene, { roomAreas: true });
  const facts = describe(src);
  assert(facts.ok);
  return { dxf, facts, svg: c.svg };
}

// 50 mm grid, exact ties of either sign and a door width on the half-step.
const snapped = exportPlan(
  "grid 50 wall id=w exterior thickness 200 { (-25,0) (4025,0) } door on w at center width 925",
);
assert.equal(snapped.facts.doors[0].width, 950);
assert.match(snapped.dxf, /\nDOOR-HINGED-950\n10\n2000\n20\n0\n/);
for (const x of [-50, 1525, 2475, 4050]) {
  assert(snapped.dxf.includes("\n10\n" + x + "\n20\n100\n"));
}
const wall = "wall id=w exterior thickness 200 { (0,0) (4000,0) } door on w at center width ";
exportPlan(wall + "0", "E_DOOR_WIDTH");
assert.equal(exportPlan(wall + "4000").facts.doors[0].width, 4000);
const arc = "wall exterior thickness 200 { (0,0) arc (4000,0) radius ";
exportPlan(arc + "1999.999 }", "E_ARC_RADIUS");
assert.match(exportPlan(arc + "2000 }").dxf, /\n40\n2100\n100\nAcDbArc\n/);
assert.match(exportPlan(arc + "33554332 }").dxf, /\n40\n33554432\n100\nAcDbArc\n/);
exportPlan(arc + "33554433 }", "E_OUT_OF_RANGE");
exportPlan("wall exterior thickness 200 { (0,0) arc (0.0001,0) radius 0.001 }");

// DXF numeric fields remain decimal-point values. A translated dimension and the SVG use commas.
const comma = exportPlan(
  'sheet text { decimal "," } room id=r at (0,0) size 6000x2500 label "中文" dim (0,0)->(2000.5,0)',
);
assert.match(comma.dxf, /\n14\n2000\.5\n/);
assert.match(comma.dxf, /\n1\n2000,5\n/);
assert(comma.svg.includes(">2000,5</text>"));

// Require multiple XDATA records, including a break inside the escaped label.
const label = "中文".repeat(32);
const long = exportPlan('room id=r at (0,0) size 6000x2500 label "' + label + '"');
const chunks = [...long.dxf.split("\n1001\nARCHLANG")[1].matchAll(/\n1000\n([^\n]+)/g)].map((m) => m[1]);
assert(chunks.length > 1 && chunks.every((s) => Buffer.byteLength(s) <= 255));
assert.deepEqual(JSON.parse(chunks.join("")), ["r", label]);
assert.equal(long.facts.rooms[0].label, label);

const unit =
  'component u() { room id=r at (0,0) size 5000x3000 label "书房" wall id=w partition thickness 180 { (0,0) (5000,0) } door on w at center width 3ft dim (0,0)->(5000,0) }';
const placements = Array.from(
  { length: 256 },
  (_, i) =>
    "place u() as a" +
    i +
    " at (" +
    (i % 16) * 13000 +
    "," +
    Math.floor(i / 16) * 13000 +
    ") rotate " +
    (i % 4) * 90 +
    (i % 2 ? " mirror y" : ""),
);
const batch = exportPlan(unit + " " + placements.join(" "));
assert.equal(batch.facts.rooms.length, 256);
assert.equal(batch.facts.doors.length, 256);
assert(batch.facts.doors.every((d) => d.width === 914));
for (const type of ["INSERT", "LWPOLYLINE", "DIMENSION"]) {
  assert.equal(batch.dxf.split("\n0\n" + type + "\n").length - 1, 256);
}
console.log(
  "Controls passed. 256 placements,",
  batch.dxf.length,
  "ASCII DXF bytes. Node peak RSS (KiB)",
  process.resourceUsage().maxRSS,
);
