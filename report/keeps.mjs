import assert from "node:assert/strict";
import { describe, validateIntent } from "../dist/index.js";
import { cli, counter, random, plan } from "./common.mjs";
const rand = random(2303),
  counts = counter(),
  delta = () => rand(3) - 1;
function rows(s) {
  const r = describe(s);
  assert(r.ok && r.keeps, s + "\n" + r.diagnostics.map((d) => d.message));
  assert.equal(
    r.diagnostics.filter((d) => d.code === "W_KEEP_VIOLATED").length,
    r.keeps.filter((k) => k.grade === "hard" && !k.holds).length,
  );
  return r.keeps;
}
function check(s, expected) {
  const got = rows(s).map((k) => [k.holds, k.residual_mm]);
  assert.deepEqual(got, expected, s);
  counts.add(s);
}
const eq = (n) => [n === 0, n];
for (let i = 0; i < 128; i++) {
  const w = 3000 + i,
    h = 3400 + rand(300),
    x = delta(),
    dw = delta(),
    dh = delta(),
    off = delta();
  const s = plan(
    [
      "axes { x at 0, 5000 y at 0, 4000 }",
      "room id=a at (0,0) size " + w + "x" + h,
      "room id=b at (" + x + ",5000) size " + (w + dw) + "x" + (h + dh),
      "wall id=p partition thickness 100 { (" + x + ",0) (" + x + ",3500) }",
      "keep align a.left b.left soft",
      "keep equal width a b advisory",
      "keep equal depth a b",
      "keep offset b.left from a.left " + off,
      "keep fixed b.cx at " + w / 2,
      "keep on axis 1 p",
    ].join("\n"),
  );
  check(s, [x, dw, dh, x - off, x + dw / 2, x].map(eq));
  const t = plan(
    "level 0 { room id=a at (0,0) size " +
      w +
      "x" +
      h +
      " }\n" +
      "level 1 { room id=a at (" +
      x +
      ",0) size " +
      w +
      "x" +
      h +
      " }\nkeep stacked a on levels 0 1",
  );
  check(t, [eq(x)]);
  const thick = 100 + rand(151),
    clear = w - thick,
    target = clear + delta();
  const u = plan(
    "room id=a at (0,0) size " +
      w +
      "x" +
      h +
      "\n" +
      "walls from rooms exterior " +
      thick +
      " partition 100\nkeep min clear a " +
      target,
  );
  check(u, [[clear >= target, clear - target]]);
  const r = validateIntent(u, { roomDimensions: [{ room: "a", clearSpanMm: { min: target, source: "clear" } }] });
  assert.equal(r.ok, clear >= target, u);
  assert.equal(r.measures[0].measured[0], clear);
}
// The 10 m square lot has 100,000,000 mm². Outer area in mm² divided by
// 100 gives millionths. Pick odd heights and widths ending in 50.
for (let i = 0; i < 600; i++) {
  const w = 2050 + 100 * rand(40),
    h = 2001 + 2 * i,
    y = 700 + rand(1200),
    x = 1000;
  const back = y + h - 200,
    right = x + w - 200;
  const limit = Math.floor((w * h) / 100),
    measured = Math.floor((w * h + 50) / 100);
  const s = plan(
    [
      "site { street north boundary (0,0) (10000,0) (10000,10000) (0,10000) }",
      "wall exterior thickness 200 { (1000," +
        y +
        ") (" +
        right +
        "," +
        y +
        ") (" +
        right +
        "," +
        back +
        ") (1000," +
        back +
        ") close }",
      "keep site coverage max " + limit / 1e4 + "% hard",
      "keep site far max " + limit / 1e6 + " hard",
      "keep site setback front " + (y - 100) + ".0005 hard",
    ].join("\n"),
  );
  const [a, b, c] = rows(s);
  assert(a.limit === limit / 1e6 && b.limit === a.limit && !a.unknown && !b.unknown);
  assert.equal(c.measured_mm, y - 100);
  assert.equal(measured, limit + 1);
  counts.add(
    s,
    [a, b].some((r) => r.holds || r.measured !== measured / 1e6) && "F",
    (c.holds || c.residual_mm !== -0.001) && "G",
  );
}
for (let i = 0; i < 256; i++) {
  // Use integers in 0.0001 mm units to write a requirement 5 units below the edge.
  const x = rand(5000),
    w = 20001 + i;
  const s = plan(
    "room id=a at (" +
      x / 10 +
      ",0) size " +
      w / 10 +
      "x3000\n" +
      "keep fixed a.right at " +
      ((x + w) * 1000 - 5) / 10000,
  );
  const [k] = rows(s);
  counts.add(s, (k.holds || k.residual_mm !== 0.001) && "H");
}
for (let i = 0; i < 64; i++) {
  const w = 2400 + i,
    half = 1 + rand(4);
  const s = plan(
    "room id=a at (0,0) size " + w + ".0004x3000\n" + "keep min clear a " + (w * 10000 + 4 + half) / 10000,
  );
  // Short by 0.0001..0.0004 mm, so the single rounded residual is zero.
  const [k] = rows(s);
  counts.add(s, !k.holds && "I");
}
console.log(counts.result());
for (const f of ["ratio", "setback", "fixed", "clear"]) {
  const r = cli("validate report/" + f + ".arch --strict");
  console.log(
    f,
    r.ok,
    r.diagnostics.map((d) => d.code),
    JSON.stringify(r.keeps),
  );
}
