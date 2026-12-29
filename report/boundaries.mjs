// Targeted strata separate from the ordinary integer layouts. Arithmetic
// for both threshold tests stays in integer tenths of a millimetre.
import { compile, describe, planToJson } from "../dist/index.js";
import { drawing } from "./geometry.mjs";
import { deepStrictEqual as eq } from "node:assert";

const seed = 0x190abcde;
let state = seed,
  index = 0;
const pick = (...xs) => {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return xs[(state >>> 8) % xs.length];
};
const single = process.argv[2];
const sources = new Set();
const failures = new Map(),
  bad = new Set();
function test(type, src, run) {
  const n = index++;
  eq(sources.has(src), false, src);
  sources.add(src);
  if (single !== undefined && String(n) !== single) return;
  const c = compile(src);
  if (single !== undefined) console.log(type, src, c.diagnostics);
  const fail = (tag) => {
    if (!failures.has(tag)) failures.set(tag, []);
    failures.get(tag).push(n);
    bad.add(n);
  };
  run(c, fail);
}
const codes = (c) => c.diagnostics.filter((e) => e.severity === "error").map((e) => e.code);
const plan = (lines) => 'plan "Pair" {\n  ' + lines.join("\n  ") + "\n}\n";
const base = "walls from rooms exterior 200 partition 100";
const dec = (n) => String(n / 10);
const size = (w, h, rot) => (rot ? h + "x" + w : w + "x" + h);
const at = (x, y, rot) => (rot ? "(" + y + "," + x + ")" : "(" + x + "," + y + ")");
for (let i = 0; i < 48; i++) {
  const rot = i % 2 === 1;
  const y = pick(4500, 5400, 6000, 7100, 8000, 12500, -9000);
  const width = pick(3000, 3500, 4000) + i * 10;
  const h = pick(2800, 3000, 3200, 4200) * 10 + pick(1, 2, 3, 4, 5, 6, 7, 8, 9);
  const ext = pick(160, 200, 240);
  const clear = h - 10 * ext;
  const form = (origin, w) =>
    plan([
      "room id=a at " + at(0, origin, rot) + " size " + size(width, dec(h), rot),
      "room id=b " + (rot ? "below" : "right-of") + " a size " + size(width, dec(h), rot),
      "walls from rooms exterior " +
        ext +
        " partition 100 { open between a and b" +
        (w ? " width " + dec(w) : "") +
        " }",
    ]);
  const source = form(y, clear);
  test("equal width", source, (c, fail) => {
    // 0.1 mm wider really is too large. 0.1 mm narrower fits.
    eq(codes(compile(form(y, clear + 1))), ["E_WALL_BETWEEN_WIDTH"]);
    eq(codes(compile(form(y, clear - 1))), []);
    const control = compile(form(y));
    eq(codes(control), []);
    if (c.errors.length) {
      eq(codes(c), ["E_WALL_BETWEEN_WIDTH"]);
      fail("rejected exact opening");
      return;
    }
    const wall = describe(source, { facts: ["walls"] }).walls.find((w) => w.open);
    if (wall.open.whole !== true) fail("missed whole");
    eq(planToJson(source).json.walls_from_rooms.open[0].width, clear / 10);
    eq(drawing(c.svg).cuts, drawing(control.svg).cuts);
  });

  const t = pick(100, 120, 150, 180) * 10 + pick(1, 2, 3, 4, 5, 6, 7, 8, 9);
  const delta = pick(2500, 2900, 3300, 3900);
  const stagger = (q) =>
    plan([
      "room id=a at (0,0) size " + size(width, dec(delta * 10 + t), rot),
      "room id=b at " + at(width, delta, rot) + " size 3000x3000",
      base + " { between a and b thickness " + dec(q) + " }",
    ]);
  test("equal thickness", stagger(t), (c, fail) => {
    eq(codes(compile(stagger(t + 1))), ["E_PARTITION_TOO_SHORT"]);
    eq(codes(compile(stagger(t - 1))), []);
    if (c.errors.length) {
      eq(codes(c), ["E_PARTITION_TOO_SHORT"]);
      fail("rejected equal partition");
    }
  });
  // The two walls on the narrow axis differ. Add both half-thicknesses
  // before snapping. Both this and the long dimension already land on grid.
  const g = pick(400, 500, 600, 800, 1000),
    p = pick(100, 120, 140);
  const units = i % 4 < 2 ? 1 : 2;
  const tape = units * g - (g + p) / 2,
    length = pick(4, 5, 6) * g;
  const pair = (clause) =>
    plan([
      "grid " + g,
      "room id=a at (" + i * g + ",0) " + clause,
      "room id=b " + (rot ? "below" : "right-of") + " a size " + size(5 * g, length, rot),
      "walls from rooms exterior " + g + " partition " + p,
    ]);
  const asSize = pair("size " + size(units * g, length, rot));
  const asClear = pair("clear " + size(tape, length - g, rot));
  test("positive tape", asClear, (c, fail) => {
    const control = compile(asSize);
    eq(codes(control), []);
    if (c.errors.length) {
      eq(codes(c), ["E_ROOM_SIZE"]);
      fail("rejected positive clear");
    } else eq(c.svg, control.svg);
  });
  // Negative controls for false positives. Each failed source must be
  // rejected for the specific reason given, even if more diagnostics follow.
  const gap = pick(150, 300, 500);
  const first = "room id=a at (0,0) size " + size(width, 3000, rot);
  const rel = "room id=b " + (rot ? "below" : "right-of") + " a ";
  const [tail, code] = [
    ["gap " + gap + " size 3000x3000", "E_ROOMS_NOT_TILING"],
    ["gap -" + gap + " size 3000x3000", "E_ROOMS_OVERLAP"],
    ["clear 2800x2800 faces " + (rot ? "top" : "left") + " exterior", "E_ROOM_CLEAR_EDGE"],
    ["clear 2850x2850 faces top partition faces top partition", "E_ROOM_CLEAR"],
  ][(i >> 1) % 4];
  test("refusal", plan([first, rel + tail, base]), (c, fail) => {
    if (!codes(c).includes(code)) fail("missing " + code);
  });
}
console.log({ seed, groups: single === undefined ? index : 1, affected: bad.size });
for (const [k, ns] of failures) console.log(k, ns.length, ns.join(","));
