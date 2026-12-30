import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, resolvePlan, validateIntent } from "../dist/index.js";
import { roomAreaMm2 } from "../src/geometry/room-ring.ts";
import { sample, random, counts } from "./probe.mjs";
const rng = random(4502);
function check(source, cap, cli) {
  sample(source);
  const s = describe(source);
  assert.ok(s.ok, source);
  const measured = roomAreaMm2(resolvePlan(source).ir.elements.find((x) => x.kind === "room"));
  const result = validateIntent(source, { totalAreaM2: { max: cap, source: "limit" } }).assertions[0];
  assert.equal(result.predicate.kind, "total-area");
  if (cli) {
    const p = spawnSync(
      process.execPath,
      ["dist/cli.js", "validate", "-", "--json", "--intent", "report/" + cli + ".json"],
      { input: source, encoding: "utf8" },
    );
    console.log(source, {
      measured,
      printed: s.rooms[0].area_m2,
      pass: result.pass,
      exit: p.status,
      detail: result.detail,
    });
    assert.equal(p.status, result.pass ? 0 : 2, p.stderr || p.stdout.slice(0, 300));
    assert.equal(p.stdout.includes("E_INTENT_TOTAL_AREA"), !result.pass);
  }
  return { pass: result.pass, printed: s.rooms[0].area_m2, measured };
}
const rect = [],
  curve = [];
const samples = new Set([8235000]);
while (samples.size < 161) samples.add(8195000 + 10000 * rng(720));
for (const mm2 of samples) {
  const w = 3906.25,
    h = mm2 / w;
  // 390625 hundredths by an integer number of hundredths, checked without floating products.
  assert.equal(390625n * BigInt(Math.round(100 * h)), BigInt(mm2) * 10000n);
  const cap = (mm2 - 5000) / 1e6;
  for (const form of [`at (0,0) size ${w}x${h}`, `polygon (0,0) (${w},0) (${w},${h}) (0,${h})`]) {
    const r = check('plan "P" {grid 0 room ' + form + "}", cap, mm2 === 8235000 ? "rect" : null);
    const wrong = r.printed !== (mm2 + 5000) / 1e6;
    assert.equal(wrong, r.pass);
    rect.push(wrong);
  }
}
const shapes = new Map([[531, 20002]]);
// Target cases within 0.04 mm² of a tie. Keep a margin of 0.0001 mm² for the reference.
while (shapes.size < 81) {
  const r = 500 + rng(2600),
    tenths = 20000 + rng(10);
  const m = (Math.PI * r * r) / 2 + (r * tenths) / 10;
  const d = Math.abs((m % 1) - 0.5);
  if (d >= 0.0001 && d < 0.04) shapes.set(r, tenths);
}
for (const [r, t] of shapes) {
  const mm2 = (Math.PI * r * r) / 2 + (r * t) / 10,
    limit = Math.floor(mm2) / 1e6;
  for (const z of [0, r === 531 ? 10000000 : 10000000 + rng(18000001)]) {
    const p =
      'plan "P" {grid 0 room polygon (' +
      z +
      "," +
      z +
      ") arc (" +
      (z + 2 * r) +
      "," +
      z +
      ") radius " +
      r +
      " cw (" +
      z +
      "," +
      (z * 10 + t) / 10 +
      ")}";
    const a = check(p, limit, r === 531 ? "arc" : null);
    assert.equal(Math.round(a.measured), Math.round(mm2));
    assert.equal(a.printed, Math.round(mm2 / 10000) / 100);
    curve.push(a.pass !== Math.round(mm2) <= Math.floor(mm2));
  }
}
counts("M1", rect);
counts("M2", curve);
console.log(
  "wrong by form (size, polygon, local arc, moved arc)",
  ...[rect, curve].flatMap((a) => [0, 1].map((k) => a.filter((x, i) => x && i % 2 === k).length)),
);
