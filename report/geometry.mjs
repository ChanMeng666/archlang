import assert from "node:assert/strict";
import { describe } from "../dist/index.js";
import { mark, meter, totals } from "./check.mjs";
const wet = [
  [5980, 390],
  [5998, 0],
].map(([x, y]) => {
  const overlap = 6000 - Math.hypot(x, y);
  assert(overlap > 1);
  console.log("Diameter of common disc at midpoint (mm)", overlap);
  return `plan "P" {
  level 0 {
    room id=a circle at (0,0) radius 3000 uses bath
    room id=c at (-7000,0) size 3000x3000 uses living
  }
  level 1 { room id=b circle at (${x},${y}) radius 3000 uses bath }
}`;
});
const results = wet.map((s) => meter(s, "generic", ["R20"]));
assert.deepEqual(
  results.map((r) => [r.R20.measured.num, r.uncapped, r.score]),
  [
    [0, 0.3333, 0.3333],
    [2, 0.6667, 0.5],
  ],
);
assert.deepEqual(results[0].validity, results[1].validity);
mark("G1", ...wet);
const shapes = [
  "circle at (3000,3000) radius 3000",
  "polygon (0,3000) arc (6000,3000) radius 3000 cw arc (0,3000) radius 3000 cw",
];
const round = shapes.map((shape) => `plan "P" { room id=a ${shape} uses bedroom }`);
assert.deepEqual(
  round.map((s) => {
    const { area_m2, bbox, floor_arcs } = describe(s).rooms[0];
    console.log({ area_m2, bbox, floor_arcs });
    const t = meter(s, "generic", ["R18"]);
    return [area_m2, t.R18.score, t.score];
  }),
  [
    [28.27, null, 0.5],
    [28.27, 0.2435, 0.3109],
  ],
);
mark("G2", ...round);
const jamb = (y, h, station, w) => `plan "P" {
  grid 0
  room id=a at (0,${y}) size 3000x${h} uses living
  room id=b at (3000,${y}) size 3000x${h} uses hall
  walls from rooms exterior 200 partition 100
  door between a and b at ${station} width ${w}
}`;
const shifted = [
  [0, "start"],
  [0.0006, "start"],
  [0.0006, "end"],
].map(([y, f]) => jamb(y, 3000, `1050.0006 from ${f}`, 900));
function read(s) {
  const t = meter(s, "generic", ["R16"]);
  return [t.R16.score, t.uncapped, t.score];
}
const fail = [0, 0.3333, 0.3333],
  pass = [1, 0.6667, 0.5];
assert.deepEqual(shifted.map(read), [fail, pass, fail]);
mark("G3", ...shifted);
const widths = [900, 899.999, 899.998].map((w) => jamb(0, 2100, "center", w));
assert.deepEqual(widths.map(read), [pass, pass, fail]);
mark("G3", widths[1]);
totals();
