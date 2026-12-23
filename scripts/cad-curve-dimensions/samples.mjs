// RM9.370. Isolated AC1015 controls for this fixed set of plans only.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compile, toDxf } from "../../src/index.js";
import { dxfPairs, dxfRecords, dxfSection, groupOf } from "../../test/helpers/dxf.js";

const dir = process.argv[2];
if (!dir) throw new Error("Supply a new output directory");
mkdirSync(dir);
const write = (file, data) => writeFileSync(join(dir, file), data, { flag: "wx" });
const sha = (data) => createHash("sha256").update(data).digest("hex");
const point = (row, n) => [Number(groupOf(row, n)), Number(groupOf(row, n + 10))];
const close = ([x, y], [a, b]) => Math.hypot(x - a, y - b) < 0.0002;
const kind = (row) => Number(groupOf(row, 70)) & 7;
const classes = (row) => row.pairs.filter(([n]) => n === 100).map(([, v]) => v);
const linear = ["AcDbAlignedDimension", "AcDbRotatedDimension"];
const native = { 4: "AcDbRadialDimension", 3: "AcDbDiametricDimension" };
const text = (row) => groupOf(row, 1).replaceAll("\\U+03C6", "φ");

function plans() {
  // Halfway between the first two spokes (1,0) and (3/5,4/5) in DXF coordinates.
  const x = 8000 / Math.sqrt(5);
  const source = readFileSync("examples/library.arch", "utf8");
  const targets = [
    [4, [25000, -16000], [25000 + 2 * x, -16000 + x], "R8000"],
    [3, [17000, -16000], [33000, -16000], "φ16000"],
  ];
  return [
    { name: "library", source, targets, count: 68 },
    pair("plain"),
    pair("mirror", "mirror x"),
    pair("turn", "rotate 90"),
    pair("fraction", "", "8000.25", "16000.5", 8000.25),
    pair("feet", "", "10ft6in", "6400", 3200),
  ];
}

function pair(name, frame = "", radius = "8000", chord = "16000", r = 8000) {
  const custom = name === "turn";
  const source = `plan "${name}" {
  units mm
  component bay() {
    wall id=w partition thickness 200 { (0,0) arc (${chord},0) radius ${radius} }
    room id=c circle at (30000,0) radius ${radius}
    dim radius w${custom ? ' text "Arc A"' : ""}
    dim diameter c${custom ? ' text "Span B"' : ""}
  }
  place bay() as a at (0,0)${frame && " " + frame}
  dim (0,20000)->(8000,20000) offset 0 text "R8000"
  dim (0,24000)->(16000,24000) offset 0 text "φ16000"
}
`;
  // The CCW semicircle runs below the chord on screen. DXF has Y up.
  const at = (x, y) => {
    if (frame === "mirror x") return [-x, -y];
    if (frame === "rotate 90") return [-y, -x];
    return [x, -y];
  };
  const targets = [
    [4, at(r, 0), at(r, r), custom ? "Arc A" : "R" + r],
    [3, at(30000 - r, 0), at(30000 + r, 0), custom ? "Span B" : "φ" + 2 * r],
    [0, [0, -20000], [8000, -20000], "R8000"],
    [0, [0, -24000], [16000, -24000], "φ16000"],
  ];
  return { source, targets, name, count: 4 };
}

function identify(rows, [type, a, b, label]) {
  const hits = rows.filter((row) => close(point(row, 13), a) && close(point(row, 14), b));
  assert.equal(hits.length, 1, JSON.stringify({ a, b, hits: hits.length }));
  const row = hits[0];
  assert.equal(text(row), label);
  return { handle: groupOf(row, 5), block: groupOf(row, 2), type, a, b, label };
}

// Change only the two identified records. Keep flags, handles, group 1 and the entire BLOCKS section.
function copy(data, targets, revert) {
  const rows = dxfRecords(dxfPairs(data));
  for (const row of rows) {
    if (row.type !== "DIMENSION") continue;
    const target = targets.find((t) => t.handle === groupOf(row, 5));
    if (!target?.type) continue;
    const p = row.pairs;
    const tag = p.find(([n]) => n === 70);
    if (revert) {
      if (target.type === revert) tag[1] = String(Number(tag[1]) & ~7);
      continue;
    }
    tag[1] = String(Number(tag[1]) | target.type);
    for (const n of [10, 20]) p.find(([code]) => code === n)[1] = groupOf(row, n + 3);
    const start = p.findIndex(([n, v]) => n === 100 && v === "AcDbAlignedDimension");
    assert.ok(start >= 0);
    const [x, y] = point(row, 14);
    p.splice(start, p.length - start, [100, native[target.type]], [15, String(x)], [25, String(y)], [40, "0"]);
  }
  const lines = rows.map((r) => [0, r.type, ...r.pairs.flat()].join("\n"));
  return lines.join("\n") + "\n";
}

function dimensions(data) {
  return dxfRecords(dxfSection(data, "ENTITIES")).filter((row) => row.type === "DIMENSION");
}

function probe({ name, source, targets, count }) {
  const { scene, diagnostics } = compile(source);
  assert.ok(scene, JSON.stringify(diagnostics));
  const original = toDxf(scene, { roomAreas: true });
  assert.ok(original.length < 1_000_000, "Expected a small ASCII sample");
  const rows = dimensions(original);
  assert.deepEqual(dimensions(toDxf(scene)), rows);
  assert.equal(rows.length, count);
  const refs = targets.map((t) => identify(rows, t));
  assert.equal(new Set(refs.map((t) => t.block)).size, refs.length);
  const sample = copy(original, refs);
  write(name + ".arch", source);
  const files = { original, native: sample, revert4: copy(sample, refs, 4), revert3: copy(sample, refs, 3) };
  const runs = {};
  const nativeLines = sample.split("\n");
  for (const [mode, data] of Object.entries(files)) {
    write(`${name}-${mode}.dxf`, data);
    assert.deepEqual(dxfSection(data, "BLOCKS"), dxfSection(original, "BLOCKS"));
    const dims = dimensions(data);
    assert.equal(dims.length, count);
    if (mode.startsWith("revert")) {
      const changed = data.split("\n").filter((line, i) => line !== nativeLines[i]);
      assert.deepEqual(changed, ["160"]);
    }
    const mismatches = [];
    for (const [i, row] of dims.entries()) {
      if (!refs.some((t) => t.type && t.handle === groupOf(row, 5))) assert.deepEqual(row, rows[i]);
    }
    const records = refs.map(({ handle, block, type, a, b, label }) => {
      const row = dims.find((d) => groupOf(d, 5) === handle);
      const expected = mode === "original" ? 0 : type;
      const actual = kind(row);
      assert.equal(Number(groupOf(row, 70)), 160 + actual);
      if (actual !== expected) {
        assert.equal(actual, 0);
        mismatches.push(expected);
      }
      assert.equal(groupOf(row, 8), "A-ANNO-DIMS");
      assert.equal(groupOf(row, 2), block);
      assert.equal(text(row), label);
      assert.ok(close(point(row, expected ? 10 : 13), a) && close(point(row, expected ? 15 : 14), b));
      const subclasses = classes(row);
      const tail = expected ? [native[expected]] : linear;
      assert.deepEqual(subclasses, ["AcDbEntity", "AcDbDimension", ...tail]);
      return { handle, code70: Number(groupOf(row, 70)), actual, subclasses, override: groupOf(row, 1) };
    });
    assert.deepEqual(mismatches, mode.startsWith("revert") ? [Number(mode.at(-1))] : []);
    runs[mode] = { sha256: sha(data), records, mismatches };
  }
  return { name, sourceSha256: sha(source), count, refs, runs };
}

const comparison = { node: process.version, cases: plans().map(probe) };
write("records.json", JSON.stringify(comparison, null, 2));
console.log("Wrote", comparison.cases.length, "comparisons to", dir);
